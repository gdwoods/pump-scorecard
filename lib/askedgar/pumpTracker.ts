// AskEdgar pump-and-dump tracker. GET https://eapi.askedgar.io/v1/pump-and-dump-tracker
// Full Short Check only. Context for the ticker being scanned — it does not
// change the verdict. A ticker absent from the tracker is "not tracked",
// which is not the same as a clean bill of health.
//
// AskEdgar bills by bytes returned, so the request asks only for the fields
// the card shows. Hits and misses are cached for 30 days. Credit, auth, and
// rate-limit failures are not cached beyond a short in-process cooldown.

import { unstable_cache } from 'next/cache';

export const PUMP_TRACKER_URL = 'https://eapi.askedgar.io/v1/pump-and-dump-tracker';

/** Stable order. AskEdgar treats a different query string as a different request. */
export const PUMP_TRACKER_FIELDS = [
  'ticker',
  'scam_risk',
  'scam_description',
  'last_post_date',
  'relevant_url',
  'underwriter_risk',
  'known_underwriter',
  'known_ipo_underwriter',
  'underwriters',
  'liquidation_history',
  'number_liquidations',
  'last_liquidation_date',
  'lock_up_expiration',
  'num_splits',
] as const;

export const PUMP_TRACKER_CACHE_SECONDS = 30 * 24 * 60 * 60;
const SUCCESS_TTL_MS = PUMP_TRACKER_CACHE_SECONDS * 1000;
const ERROR_TTL_MS = 2 * 60 * 1000;
const TICKER_RE = /^[A-Z0-9.\-^]{1,6}$/;

const KEY_ENV_VARS = [
  'ASKEDGAR_API_KEY',
  'ASK_EDGAR_API_KEY',
  'ASKEDGAR_KEY',
  'ASK_EDGAR_KEY',
] as const;

export type PumpRisk = 'high' | 'medium' | 'low';

export type PumpTrackerUnavailableReason =
  | 'no_api_key'
  | 'auth'
  | 'credits'
  | 'forbidden'
  | 'invalid_ticker'
  | 'rate_limit'
  | 'error';

export type PumpTrackerTracked = {
  status: 'tracked';
  ticker: string;
  scamRisk: PumpRisk | null;
  scamDescription: string | null;
  lastPostDate: string | null;
  relevantUrl: string | null;
  underwriterRisk: PumpRisk | null;
  knownUnderwriter: boolean | null;
  knownIpoUnderwriter: boolean | null;
  underwriters: string | null;
  liquidationHistory: PumpRisk | null;
  numberLiquidations: number | null;
  lastLiquidationDate: string | null;
  lockUpExpiration: string | null;
  numSplits: number | null;
};

export type PumpTracker =
  | PumpTrackerTracked
  | { status: 'not_tracked'; ticker: string }
  | { status: 'unavailable'; ticker: string; reason: PumpTrackerUnavailableReason };

type MemEntry = { expires: number; value: PumpTracker };
const mem = new Map<string, MemEntry>();
let creditsBlockedUntil = 0;

export function resetPumpTrackerCacheForTests(): void {
  mem.clear();
  creditsBlockedUntil = 0;
}

function askEdgarApiKey(): string | null {
  for (const name of KEY_ENV_VARS) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return null;
}

export function pumpTrackerUnavailable(
  ticker: string,
  reason: PumpTrackerUnavailableReason
): PumpTracker {
  return { status: 'unavailable', ticker: ticker.trim().toUpperCase(), reason };
}

function asRisk(value: unknown): PumpRisk | null {
  const text = String(value ?? '').trim().toLowerCase();
  return text === 'high' || text === 'medium' || text === 'low' ? text : null;
}

function asDate(value: unknown): string | null {
  const text = String(value ?? '').trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  return match ? match[1] : null;
}

function asText(value: unknown): string | null {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text ? text : null;
}

function asCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.round(value));
}

function asBool(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function asUrl(value: unknown): string | null {
  const text = String(value ?? '').trim();
  return /^https?:\/\//i.test(text) ? text : null;
}

/** Map a 200 body. Throws when the body is not a results list, so a bad payload is not cached. */
export function parsePumpTrackerPayload(json: unknown, ticker: string): PumpTracker {
  const root = json as { results?: unknown };
  if (!root || !Array.isArray(root.results)) {
    throw new Error('askedgar pump-tracker unexpected payload');
  }
  const row = root.results[0] as Record<string, unknown> | undefined;
  if (!row) return { status: 'not_tracked', ticker };

  return {
    status: 'tracked',
    ticker: String(row.ticker ?? ticker).trim().toUpperCase() || ticker,
    scamRisk: asRisk(row.scam_risk),
    scamDescription: asText(row.scam_description),
    lastPostDate: asDate(row.last_post_date),
    relevantUrl: asUrl(row.relevant_url),
    underwriterRisk: asRisk(row.underwriter_risk),
    knownUnderwriter: asBool(row.known_underwriter),
    knownIpoUnderwriter: asBool(row.known_ipo_underwriter),
    underwriters: asText(row.underwriters),
    liquidationHistory: asRisk(row.liquidation_history),
    numberLiquidations: asCount(row.number_liquidations),
    lastLiquidationDate: asDate(row.last_liquidation_date),
    lockUpExpiration: asDate(row.lock_up_expiration),
    numSplits: asCount(row.num_splits),
  };
}

class PumpTrackerRequestError extends Error {
  constructor(readonly status: number) {
    super(`askedgar pump-tracker ${status}`);
    this.name = 'PumpTrackerRequestError';
  }
}

function unavailableForStatus(status: number, ticker: string): PumpTracker | null {
  if (status === 401) return pumpTrackerUnavailable(ticker, 'auth');
  if (status === 402) return pumpTrackerUnavailable(ticker, 'credits');
  if (status === 403) return pumpTrackerUnavailable(ticker, 'forbidden');
  if (status === 422) return pumpTrackerUnavailable(ticker, 'invalid_ticker');
  if (status === 429) return pumpTrackerUnavailable(ticker, 'rate_limit');
  return null;
}

function remember(ticker: string, value: PumpTracker, ttlMs: number): PumpTracker {
  mem.set(ticker, { expires: Date.now() + ttlMs, value });
  return value;
}

/** Throws on transient failures so unstable_cache does not store them. */
async function fetchPumpTrackerFromNetwork(ticker: string): Promise<PumpTracker> {
  if (Date.now() < creditsBlockedUntil) throw new PumpTrackerRequestError(402);

  const key = askEdgarApiKey();
  if (!key) throw new Error('askedgar-no-api-key');

  const params = new URLSearchParams({
    ticker,
    fields: PUMP_TRACKER_FIELDS.join(','),
    limit: '1',
  });
  const res = await fetch(`${PUMP_TRACKER_URL}?${params.toString()}`, {
    headers: { 'API-KEY': key, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(4000),
  });

  if (res.status === 402) {
    creditsBlockedUntil = Date.now() + ERROR_TTL_MS;
    throw new PumpTrackerRequestError(402);
  }
  if (!res.ok) throw new PumpTrackerRequestError(res.status);

  return parsePumpTrackerPayload(await res.json(), ticker);
}

const loadCachedPumpTracker = unstable_cache(
  fetchPumpTrackerFromNetwork,
  ['askedgar-pump-tracker-v1'],
  { revalidate: PUMP_TRACKER_CACHE_SECONDS }
);

function isMissingIncrementalCache(err: unknown): boolean {
  return err instanceof Error && err.message.includes('incrementalCache missing');
}

function fromRequestError(ticker: string, err: unknown): PumpTracker | null {
  if (err instanceof Error && err.message === 'askedgar-no-api-key') {
    return remember(ticker, pumpTrackerUnavailable(ticker, 'no_api_key'), ERROR_TTL_MS);
  }
  if (err instanceof PumpTrackerRequestError) {
    const mapped = unavailableForStatus(err.status, ticker);
    if (mapped) return remember(ticker, mapped, ERROR_TTL_MS);
  }
  return null;
}

export async function fetchPumpTracker(ticker: string): Promise<PumpTracker> {
  const symbol = ticker.trim().toUpperCase();
  if (!TICKER_RE.test(symbol)) return pumpTrackerUnavailable(symbol, 'invalid_ticker');

  const cached = mem.get(symbol);
  if (cached && cached.expires > Date.now()) return cached.value;

  try {
    const value = await loadCachedPumpTracker(symbol).catch((err: unknown) => {
      if (isMissingIncrementalCache(err)) return fetchPumpTrackerFromNetwork(symbol);
      throw err;
    });
    return remember(symbol, value, SUCCESS_TTL_MS);
  } catch (err) {
    const mapped = fromRequestError(symbol, err);
    if (mapped) return mapped;
    return remember(symbol, pumpTrackerUnavailable(symbol, 'error'), ERROR_TTL_MS);
  }
}
