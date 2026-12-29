// AskEdgar calculated conversion prices.
// GET https://eapi.askedgar.io/v1/dilution-data-advanced
// Full Short Check only. Context — it does not change the verdict.
//
// Only calculation_basis "current" is a price a holder could use today.
// Other bases are scenarios. Share counts assume the whole balance converts
// and are not safe to add together.
//
// The price moves with recent trading, so a hit is cached for 3 days, not 30.
// AskEdgar also counts this endpoint against a rolling 24-hour company cap.

import { unstable_cache } from 'next/cache';

export const CONVERSION_PRICES_URL = 'https://eapi.askedgar.io/v1/dilution-data-advanced';

/** Stable order. AskEdgar treats a different query string as a different request. */
export const CONVERSION_PRICE_FIELDS = [
  'ticker',
  'derivative_type',
  'filed_at',
  'calculated_conversion_price',
  'calculated_conversion_shares',
  'calculation_basis',
  'calculation_note',
  'prices_through',
  'floor_price',
  'show_in_play',
] as const;

export const CONVERSION_PRICE_CACHE_SECONDS = 3 * 24 * 60 * 60;
const SUCCESS_TTL_MS = CONVERSION_PRICE_CACHE_SECONDS * 1000;
const ERROR_TTL_MS = 2 * 60 * 1000;
const PAGE_LIMIT = 25;
const TICKER_RE = /^[A-Z0-9.\-^]{1,6}$/;

const KEY_ENV_VARS = [
  'ASKEDGAR_API_KEY',
  'ASK_EDGAR_API_KEY',
  'ASKEDGAR_KEY',
  'ASK_EDGAR_KEY',
] as const;

export type ConversionPriceUnavailableReason =
  | 'no_api_key'
  | 'auth'
  | 'credits'
  | 'forbidden'
  | 'invalid_ticker'
  | 'rate_limit'
  | 'company_limit'
  | 'error';

export type ConversionRow = {
  derivativeType: string | null;
  filedAt: string | null;
  price: number | null;
  shares: number | null;
  basis: string;
  note: string | null;
  pricesThrough: string | null;
  floorPrice: number | null;
  inPlay: boolean;
};

export type ConversionPrices =
  | {
      status: 'ok';
      ticker: string;
      current: ConversionRow[];
      scenarios: ConversionRow[];
      /** AskEdgar had another page. Those rows are not loaded. */
      truncated: boolean;
    }
  | { status: 'none'; ticker: string }
  | { status: 'unavailable'; ticker: string; reason: ConversionPriceUnavailableReason };

type MemEntry = { expires: number; value: ConversionPrices };
const mem = new Map<string, MemEntry>();
let creditsBlockedUntil = 0;

export function resetConversionPriceCacheForTests(): void {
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

export function conversionPricesUnavailable(
  ticker: string,
  reason: ConversionPriceUnavailableReason
): ConversionPrices {
  return { status: 'unavailable', ticker: ticker.trim().toUpperCase(), reason };
}

function asNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return value;
}

function asShares(value: unknown): number | null {
  const n = asNumber(value);
  return n == null ? null : Math.round(n);
}

function asDate(value: unknown): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value ?? '').trim());
  return match ? match[1] : null;
}

function asText(value: unknown): string | null {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text ? text : null;
}

function rowFrom(raw: Record<string, unknown>): ConversionRow | null {
  const basis = asText(raw.calculation_basis);
  if (!basis || basis.toLowerCase() === 'not calculated') return null;
  const price = asNumber(raw.calculated_conversion_price);
  const shares = asShares(raw.calculated_conversion_shares);
  if (price == null && shares == null) return null;
  return {
    derivativeType: asText(raw.derivative_type),
    filedAt: asDate(raw.filed_at),
    price,
    shares,
    basis,
    note: asText(raw.calculation_note),
    pricesThrough: asDate(raw.prices_through),
    floorPrice: asNumber(raw.floor_price),
    inPlay: raw.show_in_play === true,
  };
}

/** Map a 200 body. Throws when the body is not a results list, so a bad payload is not cached. */
export function parseConversionPrices(json: unknown, ticker: string): ConversionPrices {
  const root = json as { results?: unknown; has_more?: unknown };
  if (!root || !Array.isArray(root.results)) {
    throw new Error('askedgar conversion-prices unexpected payload');
  }
  const rows = root.results
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map(rowFrom)
    .filter((row): row is ConversionRow => row != null);

  if (rows.length === 0) return { status: 'none', ticker };

  const current = rows.filter((row) => row.basis.toLowerCase() === 'current');
  const scenarios = rows.filter((row) => row.basis.toLowerCase() !== 'current');
  return {
    status: 'ok',
    ticker,
    current,
    scenarios,
    truncated: root.has_more === true,
  };
}

class ConversionPriceRequestError extends Error {
  constructor(
    readonly status: number,
    readonly reason: ConversionPriceUnavailableReason = 'error'
  ) {
    super(`askedgar conversion-prices ${status}`);
    this.name = 'ConversionPriceRequestError';
  }
}

function remember(ticker: string, value: ConversionPrices, ttlMs: number): ConversionPrices {
  mem.set(ticker, { expires: Date.now() + ttlMs, value });
  return value;
}

async function errorReason(res: Response): Promise<ConversionPriceUnavailableReason> {
  if (res.status === 401) return 'auth';
  if (res.status === 402) return 'credits';
  if (res.status === 403) return 'forbidden';
  if (res.status === 422) return 'invalid_ticker';
  if (res.status === 429) {
    const body = await res.json().catch(() => null);
    const blob = JSON.stringify(body ?? '').toLowerCase();
    return blob.includes('advanced_company_limit') ? 'company_limit' : 'rate_limit';
  }
  return 'error';
}

/** Throws on transient failures so unstable_cache does not store them. */
async function fetchConversionPricesFromNetwork(ticker: string): Promise<ConversionPrices> {
  if (Date.now() < creditsBlockedUntil) throw new ConversionPriceRequestError(402, 'credits');

  const key = askEdgarApiKey();
  if (!key) throw new Error('askedgar-no-api-key');

  const params = new URLSearchParams({
    ticker,
    fields: CONVERSION_PRICE_FIELDS.join(','),
    limit: String(PAGE_LIMIT),
  });
  const res = await fetch(`${CONVERSION_PRICES_URL}?${params.toString()}`, {
    headers: { 'API-KEY': key, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    const reason = await errorReason(res);
    if (reason === 'credits') creditsBlockedUntil = Date.now() + ERROR_TTL_MS;
    throw new ConversionPriceRequestError(res.status, reason);
  }

  return parseConversionPrices(await res.json(), ticker);
}

const loadCachedConversionPrices = unstable_cache(
  fetchConversionPricesFromNetwork,
  ['askedgar-conversion-prices-v1'],
  { revalidate: CONVERSION_PRICE_CACHE_SECONDS }
);

function isMissingIncrementalCache(err: unknown): boolean {
  return err instanceof Error && err.message.includes('incrementalCache missing');
}

function fromRequestError(ticker: string, err: unknown): ConversionPrices | null {
  if (err instanceof Error && err.message === 'askedgar-no-api-key') {
    return remember(ticker, conversionPricesUnavailable(ticker, 'no_api_key'), ERROR_TTL_MS);
  }
  if (err instanceof ConversionPriceRequestError) {
    return remember(ticker, conversionPricesUnavailable(ticker, err.reason), ERROR_TTL_MS);
  }
  return null;
}

export async function fetchConversionPrices(ticker: string): Promise<ConversionPrices> {
  const symbol = ticker.trim().toUpperCase();
  if (!TICKER_RE.test(symbol)) return conversionPricesUnavailable(symbol, 'invalid_ticker');

  const cached = mem.get(symbol);
  if (cached && cached.expires > Date.now()) return cached.value;

  try {
    const value = await loadCachedConversionPrices(symbol).catch((err: unknown) => {
      if (isMissingIncrementalCache(err)) return fetchConversionPricesFromNetwork(symbol);
      throw err;
    });
    return remember(symbol, value, SUCCESS_TTL_MS);
  } catch (err) {
    const mapped = fromRequestError(symbol, err);
    if (mapped) return mapped;
    return remember(symbol, conversionPricesUnavailable(symbol, 'error'), ERROR_TTL_MS);
  }
}
