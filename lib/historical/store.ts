import { supabaseTickerConfig } from '@/lib/fast/tickerChangeStore';
import type { HistoricalSnapshot, HistoricalSnapshotRow, RiskRating } from './types';

const PAGE_SIZE = 1000;
const WRITE_BATCH = 200;
const STORE_TIMEOUT_MS = 20_000;

export type HistoricalStoreConfig = {
  url: string;
  serviceKey: string;
};

export function historicalStoreConfig(): HistoricalStoreConfig | null {
  const cfg = supabaseTickerConfig();
  if (!cfg?.serviceKey) return null;
  return { url: cfg.url, serviceKey: cfg.serviceKey };
}

function authHeaders(key: string, extra?: Record<string, string>): HeadersInit {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    Accept: 'application/json',
    ...extra,
  };
}

export function snapshotToRow(snapshot: HistoricalSnapshot, syncedAt: string): HistoricalSnapshotRow {
  return {
    ticker: snapshot.ticker,
    trade_date: snapshot.tradeDate,
    market_cap: snapshot.marketCap,
    enterprise_value: snapshot.enterpriseValue,
    float_shares: snapshot.floatShares,
    outstanding_shares: snapshot.outstandingShares,
    cash_per_share: snapshot.cashPerShare,
    institutional_ownership: snapshot.institutionalOwnership,
    short_interest: snapshot.shortInterest,
    sector: snapshot.sector,
    industry: snapshot.industry,
    country: snapshot.country,
    exchange: snapshot.exchange,
    overall_dilution_risk: snapshot.overallDilutionRisk,
    offering_ability: snapshot.offeringAbility,
    overhead_supply: snapshot.overheadSupply,
    historical_dilution: snapshot.historicalDilution,
    cash_need: snapshot.cashNeed,
    cash_position_months: snapshot.cashPositionMonths,
    droppiness: snapshot.droppiness,
    synced_at: syncedAt,
  };
}

function asRating(value: unknown): RiskRating | null {
  return value === 'High' || value === 'Medium' || value === 'Low' ? value : null;
}

function asNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function asText(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

export function rowToSnapshot(row: HistoricalSnapshotRow): HistoricalSnapshot {
  return {
    ticker: String(row.ticker).toUpperCase(),
    tradeDate: String(row.trade_date).slice(0, 10),
    marketCap: asNumber(row.market_cap),
    enterpriseValue: asNumber(row.enterprise_value),
    floatShares: asNumber(row.float_shares),
    outstandingShares: asNumber(row.outstanding_shares),
    cashPerShare: asNumber(row.cash_per_share),
    institutionalOwnership: asNumber(row.institutional_ownership),
    shortInterest: asNumber(row.short_interest),
    sector: asText(row.sector),
    industry: asText(row.industry),
    country: asText(row.country),
    exchange: asText(row.exchange),
    overallDilutionRisk: asRating(row.overall_dilution_risk),
    offeringAbility: asRating(row.offering_ability),
    overheadSupply: asRating(row.overhead_supply),
    historicalDilution: asRating(row.historical_dilution),
    cashNeed: asRating(row.cash_need),
    cashPositionMonths: asNumber(row.cash_position_months),
    droppiness: asNumber(row.droppiness),
  };
}

async function supabaseFetch(
  cfg: HistoricalStoreConfig,
  path: string,
  init?: RequestInit
): Promise<Response> {
  return fetch(`${cfg.url}/rest/v1/${path}`, {
    ...init,
    headers: {
      ...authHeaders(cfg.serviceKey, init?.headers as Record<string, string> | undefined),
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
  });
}

export async function readTickerSnapshots(ticker: string): Promise<HistoricalSnapshot[] | null> {
  const cfg = historicalStoreConfig();
  if (!cfg) return null;
  const symbol = ticker.trim().toUpperCase();
  const snapshots: HistoricalSnapshot[] = [];
  let offset = 0;

  while (true) {
    const res = await supabaseFetch(
      cfg,
      `historical_snapshots?ticker=eq.${encodeURIComponent(symbol)}&select=*&order=trade_date.desc`,
      {
        headers: {
          Range: `${offset}-${offset + PAGE_SIZE - 1}`,
          Prefer: 'count=exact',
        },
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as HistoricalSnapshotRow[];
    if (!Array.isArray(rows) || rows.length === 0) break;
    snapshots.push(...rows.map(rowToSnapshot));
    if (rows.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return snapshots;
}

export async function readAllSnapshotKeys(): Promise<Array<{ ticker: string; tradeDate: string }>> {
  const cfg = historicalStoreConfig();
  if (!cfg) throw new Error('Historical snapshot store is not configured');
  const keys: Array<{ ticker: string; tradeDate: string }> = [];
  let offset = 0;

  while (true) {
    const res = await supabaseFetch(
      cfg,
      'historical_snapshots?select=ticker,trade_date&order=ticker.asc,trade_date.asc',
      {
        headers: {
          Range: `${offset}-${offset + PAGE_SIZE - 1}`,
          Prefer: 'count=exact',
        },
      }
    );
    if (!res.ok) {
      throw new Error(`Failed to read historical snapshot keys (${res.status})`);
    }
    const rows = (await res.json()) as Array<{ ticker: string; trade_date: string }>;
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const row of rows) {
      keys.push({
        ticker: String(row.ticker).toUpperCase(),
        tradeDate: String(row.trade_date).slice(0, 10),
      });
    }
    if (rows.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return keys;
}

export async function upsertSnapshots(snapshots: HistoricalSnapshot[], syncedAt: string): Promise<void> {
  const cfg = historicalStoreConfig();
  if (!cfg) throw new Error('Historical snapshot store is not configured');

  for (let i = 0; i < snapshots.length; i += WRITE_BATCH) {
    const batch = snapshots.slice(i, i + WRITE_BATCH).map((snapshot) => snapshotToRow(snapshot, syncedAt));
    const res = await supabaseFetch(cfg, 'historical_snapshots?on_conflict=ticker,trade_date', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(batch),
    });
    if (!res.ok) {
      throw new Error(`Failed to upsert historical snapshots (${res.status})`);
    }
  }
}

export async function deleteSnapshotKeys(
  keys: Array<{ ticker: string; tradeDate: string }>
): Promise<void> {
  const cfg = historicalStoreConfig();
  if (!cfg) throw new Error('Historical snapshot store is not configured');

  for (const key of keys) {
    const res = await supabaseFetch(
      cfg,
      `historical_snapshots?ticker=eq.${encodeURIComponent(key.ticker)}&trade_date=eq.${encodeURIComponent(key.tradeDate)}`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } }
    );
    if (!res.ok) {
      throw new Error(`Failed to delete a historical snapshot (${res.status})`);
    }
  }
}
