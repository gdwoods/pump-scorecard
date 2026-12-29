import { parseShortSellingLog, snapshotKey } from './parseSheet';
import {
  deleteSnapshotKeys,
  historicalStoreConfig,
  readAllSnapshotKeys,
  upsertSnapshots,
} from './store';
import type { ParseIssue, ParseReport } from './types';

export const HISTORICAL_SHEET_TAB = 'Short Selling Log';
export const MAX_DELETE_RATIO = 0.1;

export type SyncResult = {
  ok: boolean;
  dryRun: boolean;
  parsedRows: number;
  existingRows: number;
  upserted: number;
  deleted: number;
  skippedBlankDays: number;
  disagreementDays: number;
  malformedNumbers: number;
  issues: ParseIssue[];
  error?: string;
};

export type SyncDeps = {
  downloadCsv?: (sheetId: string) => Promise<string>;
  readKeys?: () => Promise<Array<{ ticker: string; tradeDate: string }>>;
  upsert?: typeof upsertSnapshots;
  remove?: typeof deleteSnapshotKeys;
  now?: () => Date;
};

function sheetCsvUrl(sheetId: string): string {
  const params = new URLSearchParams({
    tqx: 'out:csv',
    sheet: HISTORICAL_SHEET_TAB,
  });
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?${params.toString()}`;
}

export async function downloadShortSellingLog(sheetId: string): Promise<string> {
  const res = await fetch(sheetCsvUrl(sheetId), {
    cache: 'no-store',
    redirect: 'follow',
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`Sheet download failed (${res.status})`);
  }
  const text = await res.text();
  if (!text.trim()) {
    throw new Error('Sheet download returned no rows');
  }
  if (/<!DOCTYPE html>|<html/i.test(text.slice(0, 200))) {
    throw new Error('Sheet download failed');
  }
  return text;
}

function summarize(report: ParseReport, extra: Omit<SyncResult, 'parsedRows' | 'skippedBlankDays' | 'disagreementDays' | 'malformedNumbers' | 'issues'>): SyncResult {
  return {
    ...extra,
    parsedRows: report.snapshots.length,
    skippedBlankDays: report.skippedBlankDays,
    disagreementDays: report.disagreementDays,
    malformedNumbers: report.issues.filter((issue) => issue.kind === 'malformed_number').length,
    issues: report.issues,
  };
}

export async function syncHistoricalSnapshots(
  options: { dryRun?: boolean; sheetId?: string } = {},
  deps: SyncDeps = {}
): Promise<SyncResult> {
  const dryRun = Boolean(options.dryRun);
  const sheetId = (options.sheetId ?? process.env.HISTORICAL_SHEET_ID ?? '').trim();
  const downloadCsv = deps.downloadCsv ?? downloadShortSellingLog;
  const readKeys = deps.readKeys ?? readAllSnapshotKeys;
  const upsert = deps.upsert ?? upsertSnapshots;
  const remove = deps.remove ?? deleteSnapshotKeys;
  const now = deps.now ?? (() => new Date());

  const empty = (error: string, existingRows = 0): SyncResult => ({
    ok: false,
    dryRun,
    parsedRows: 0,
    existingRows,
    upserted: 0,
    deleted: 0,
    skippedBlankDays: 0,
    disagreementDays: 0,
    malformedNumbers: 0,
    issues: [],
    error,
  });

  if (!sheetId) return empty('HISTORICAL_SHEET_ID is not set');
  if (!dryRun && !historicalStoreConfig() && !deps.upsert) {
    return empty('Historical snapshot store is not configured');
  }

  let csv: string;
  try {
    csv = await downloadCsv(sheetId);
  } catch (err) {
    return empty(err instanceof Error ? err.message : 'Sheet download failed');
  }

  let report: ParseReport;
  try {
    report = parseShortSellingLog(csv);
  } catch (err) {
    return empty(err instanceof Error ? err.message : 'Sheet parse failed');
  }

  if (!report.snapshots.length) {
    return empty('Sheet download returned no rows');
  }

  let existing: Array<{ ticker: string; tradeDate: string }> = [];
  try {
    existing = await readKeys();
  } catch (err) {
    if (!dryRun) {
      return empty(err instanceof Error ? err.message : 'Failed to read existing snapshots');
    }
  }

  const incoming = new Set(report.snapshots.map(snapshotKey));
  const toDelete = existing.filter((row) => !incoming.has(`${row.ticker}|${row.tradeDate}`));
  if (existing.length > 0 && toDelete.length / existing.length > MAX_DELETE_RATIO) {
    return summarize(report, {
      ok: false,
      dryRun,
      existingRows: existing.length,
      upserted: 0,
      deleted: 0,
      error: `Refusing to delete ${toDelete.length} of ${existing.length} existing rows`,
    });
  }

  if (dryRun) {
    return summarize(report, {
      ok: true,
      dryRun: true,
      existingRows: existing.length,
      upserted: report.snapshots.length,
      deleted: toDelete.length,
    });
  }

  const syncedAt = now().toISOString();
  try {
    await upsert(report.snapshots, syncedAt);
    if (toDelete.length) await remove(toDelete);
  } catch (err) {
    return summarize(report, {
      ok: false,
      dryRun: false,
      existingRows: existing.length,
      upserted: 0,
      deleted: 0,
      error: err instanceof Error ? err.message : 'Historical snapshot write failed',
    });
  }

  return summarize(report, {
    ok: true,
    dryRun: false,
    existingRows: existing.length,
    upserted: report.snapshots.length,
    deleted: toDelete.length,
  });
}
