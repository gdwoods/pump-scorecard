import { supabaseTickerConfig } from '../fast/tickerChangeStore';
import { HISTORICAL_COLUMNS, type HistoricalSnapshot } from './types';

const TABLE = 'historical_snapshots';
const READ_TIMEOUT_MS = 4000;
const WRITE_TIMEOUT_MS = 20000;
const PAGE_SIZE = 1000;
const BATCH_SIZE = 500;

const SELECT = ['ticker', 'trade_date', ...HISTORICAL_COLUMNS.map((c) => c.field)].join(',');

export type SnapshotKey = Pick<HistoricalSnapshot, 'ticker' | 'trade_date'>;

export type HistoricalStore = {
  listKeys: () => Promise<SnapshotKey[]>;
  upsert: (snapshots: HistoricalSnapshot[], syncedAt: string) => Promise<void>;
  deleteSyncedBefore: (syncedAt: string) => Promise<void>;
};

function config() {
  const cfg = supabaseTickerConfig();
  if (!cfg?.serviceKey) return null;
  return { url: cfg.url, key: cfg.serviceKey };
}

async function request(
  path: string,
  init: { method?: string; body?: unknown; prefer?: string; timeout: number }
): Promise<Response> {
  const cfg = config();
  if (!cfg) throw new Error('Supabase is not configured (SUPABASE_URL and SUPABASE_SECRET_KEY)');
  const headers: Record<string, string> = {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    Accept: 'application/json',
  };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.prefer) headers.Prefer = init.prefer;
  const res = await fetch(`${cfg.url}/rest/v1/${TABLE}?${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
    signal: AbortSignal.timeout(init.timeout),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw new Error(`Supabase ${TABLE} ${init.method ?? 'GET'} failed (${res.status}): ${detail}`);
  }
  return res;
}

export async function readHistoricalSnapshots(ticker: string): Promise<HistoricalSnapshot[]> {
  const res = await request(
    `ticker=eq.${encodeURIComponent(ticker)}&select=${SELECT}&order=trade_date.desc&limit=${PAGE_SIZE}`,
    { timeout: READ_TIMEOUT_MS }
  );
  return (await res.json()) as HistoricalSnapshot[];
}

export const supabaseHistoricalStore: HistoricalStore = {
  async listKeys() {
    const keys: SnapshotKey[] = [];
    for (;;) {
      const res = await request(
        `select=ticker,trade_date&order=ticker.asc,trade_date.asc&limit=${PAGE_SIZE}&offset=${keys.length}`,
        { timeout: WRITE_TIMEOUT_MS }
      );
      const page = (await res.json()) as SnapshotKey[];
      if (!page.length) return keys;
      keys.push(...page);
    }
  },

  async upsert(snapshots, syncedAt) {
    for (let i = 0; i < snapshots.length; i += BATCH_SIZE) {
      await request('on_conflict=ticker,trade_date', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: snapshots.slice(i, i + BATCH_SIZE).map((s) => ({ ...s, synced_at: syncedAt })),
        timeout: WRITE_TIMEOUT_MS,
      });
    }
  },

  async deleteSyncedBefore(syncedAt) {
    await request(`synced_at=lt.${encodeURIComponent(syncedAt)}`, {
      method: 'DELETE',
      prefer: 'return=minimal',
      timeout: WRITE_TIMEOUT_MS,
    });
  },
};
