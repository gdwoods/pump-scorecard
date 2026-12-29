import { parseHistoricalSheet } from './parseSheet';
import { supabaseHistoricalStore, type HistoricalStore } from './store';

const SHEET_TAB = 'Short Selling Log';
const FETCH_TIMEOUT_MS = 30000;
const MAX_REMOVAL_RATIO = 0.1;
const MAX_SKIPPED_RATIO = 0.05;

export type HistoricalSyncResult = {
  dryRun: boolean;
  sourceRows: number;
  snapshots: number;
  tickers: number;
  conflictDays: number;
  invalidValueCount: number;
  invalidValues: string[];
  skippedRowCount: number;
  existing: number;
  added: number;
  removed: number;
};

async function fetchText(url: string, label: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch {
    throw new Error(`Could not download the ${label}`);
  }
  if (!res.ok) throw new Error(`Could not download the ${label} (${res.status})`);
  return res.text();
}

/** Find the tab's gid in the sheet's public HTML view. */
export function findSheetGid(html: string, tab: string): string | null {
  const pattern = /name: "((?:[^"\\]|\\.)*)", pageUrl: "[^"]*gid=(\d+)/g;
  for (const match of html.matchAll(pattern)) {
    if (match[1].replace(/\\(.)/g, '$1') === tab) return match[2];
  }
  return null;
}

export async function fetchHistoricalSheetCsv(): Promise<string> {
  const sheetId = process.env.HISTORICAL_SHEET_ID?.trim();
  if (!sheetId) throw new Error('HISTORICAL_SHEET_ID is not set');
  if (!/^[A-Za-z0-9_-]+$/.test(sheetId)) throw new Error('HISTORICAL_SHEET_ID is not a valid sheet ID');

  const base = `https://docs.google.com/spreadsheets/d/${sheetId}`;
  const gid = findSheetGid(await fetchText(`${base}/htmlview`, 'sheet'), SHEET_TAB);
  if (!gid) throw new Error(`Could not find the "${SHEET_TAB}" tab. Check that the sheet is viewable by link.`);

  const csv = await fetchText(`${base}/export?format=csv&gid=${gid}`, 'sheet export');
  if (/^\s*</.test(csv)) throw new Error('The sheet export was not CSV. Check that the sheet is viewable by link.');
  return csv;
}

export async function syncHistoricalSnapshots(
  options: { dryRun?: boolean; fetchCsv?: () => Promise<string>; store?: HistoricalStore } = {}
): Promise<HistoricalSyncResult> {
  const store = options.store ?? supabaseHistoricalStore;
  const csv = await (options.fetchCsv ?? fetchHistoricalSheetCsv)();
  const parsed = parseHistoricalSheet(csv);
  const { snapshots } = parsed;

  if (!snapshots.length) throw new Error('The sheet produced no snapshots; nothing was changed');
  if (parsed.skippedRows.length > parsed.sourceRows * MAX_SKIPPED_RATIO) {
    throw new Error(
      `${parsed.skippedRows.length} of ${parsed.sourceRows} rows had an unreadable ticker or date; nothing was changed`
    );
  }

  const key = (s: { ticker: string; trade_date: string }) => `${s.ticker}|${s.trade_date}`;
  const existing = new Set((await store.listKeys()).map(key));
  const incoming = new Set(snapshots.map(key));
  const removed = [...existing].filter((k) => !incoming.has(k)).length;
  const added = [...incoming].filter((k) => !existing.has(k)).length;

  if (existing.size && removed > existing.size * MAX_REMOVAL_RATIO) {
    throw new Error(
      `Sync would remove ${removed} of ${existing.size} stored snapshots; nothing was changed`
    );
  }

  if (!options.dryRun) {
    const syncedAt = new Date().toISOString();
    await store.upsert(snapshots, syncedAt);
    if (removed) await store.deleteSyncedBefore(syncedAt);
  }

  return {
    dryRun: Boolean(options.dryRun),
    sourceRows: parsed.sourceRows,
    snapshots: snapshots.length,
    tickers: new Set(snapshots.map((s) => s.ticker)).size,
    conflictDays: parsed.conflictDays,
    invalidValueCount: parsed.invalidValues.length,
    invalidValues: parsed.invalidValues.slice(0, 20),
    skippedRowCount: parsed.skippedRows.length,
    existing: existing.size,
    added,
    removed,
  };
}
