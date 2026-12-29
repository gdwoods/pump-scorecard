/** @jest-environment node */
import { parseCsv, parseHistoricalSheet, parseSheetDate } from '../lib/historical/parseSheet';
import type { HistoricalStore, SnapshotKey } from '../lib/historical/store';
import { findSheetGid, syncHistoricalSnapshots } from '../lib/historical/sync';
import { HISTORICAL_COLUMNS } from '../lib/historical/types';

const HEADERS = ['Side', 'Entry date', 'Ticker', 'Company Name', 'Net PL', ...HISTORICAL_COLUMNS.map((c) => c.header)];

function quote(value: string) {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function sheet(rows: Record<string, string>[], headers = HEADERS): string {
  const lines = [['', 'SHORT SELLING LOG'], headers, ...rows.map((r) => headers.map((h) => r[h] ?? ''))];
  return lines.map((line) => line.map(quote).join(',')).join('\r\n');
}

function row(ticker: string, date: string, values: Record<string, string> = {}) {
  return { Side: 'S', 'Entry date': date, Ticker: ticker, 'Company Name': 'Acme, Inc.', 'Net PL': ' $ 10.00 ', ...values };
}

describe('historical sheet parsing', () => {
  it('parses quoted CSV cells', () => {
    expect(parseCsv('a,"b,c","d""e"\n1,"x\ny",3')).toEqual([
      ['a', 'b,c', 'd"e'],
      ['1', 'x\ny', '3'],
    ]);
  });

  it('parses sheet dates and rejects impossible ones', () => {
    expect(parseSheetDate('11/2/26')).toBe('2026-11-02');
    expect(parseSheetDate('2/30/26')).toBeNull();
  });

  it('keeps only the snapshot columns', () => {
    const { snapshots } = parseHistoricalSheet(
      sheet([row('abcd', '11/2/26', { 'Mkt Cap (M)': '1,234.5', 'Est Cash/share': '-0.22', 'Overall Dilution Risk': 'h', Droppiness: '88' })])
    );
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({
      ticker: 'ABCD',
      trade_date: '2026-11-02',
      market_cap_m: 1234.5,
      est_cash_per_share: -0.22,
      overall_dilution_risk: 'High',
      droppiness: 88,
      ev_m: null,
    });
    expect(Object.keys(snapshots[0])).toHaveLength(HISTORICAL_COLUMNS.length + 2);
  });

  it('merges same-day rows, keeping the first value and filling blanks', () => {
    const parsed = parseHistoricalSheet(
      sheet([
        row('ABCD', '1/2/26', { 'Mkt Cap (M)': '10' }),
        row('ABCD', '1/2/26', { 'Mkt Cap (M)': '12', Droppiness: '70' }),
        row('EFGH', '1/2/26', { Sector: 'Healthcare' }),
        row('EFGH', '1/2/26', { Sector: 'Healthcare' }),
      ])
    );
    expect(parsed.snapshots).toHaveLength(2);
    expect(parsed.snapshots[0]).toMatchObject({ market_cap_m: 10, droppiness: 70 });
    expect(parsed.conflictDays).toBe(1);
  });

  it('drops malformed values and blank days', () => {
    const parsed = parseHistoricalSheet(
      sheet([row('ABCD', '1/2/26', { 'EV (M)': '370..5', Sector: 'Technology' }), row('EFGH', '1/2/26')])
    );
    expect(parsed.snapshots).toHaveLength(1);
    expect(parsed.snapshots[0].ev_m).toBeNull();
    expect(parsed.invalidValues).toEqual(['row 3 EV (M): 370..5']);
  });

  it('fails when an expected column is missing', () => {
    expect(() => parseHistoricalSheet(sheet([], HEADERS.filter((h) => h !== 'Droppiness')))).toThrow(
      'Missing sheet column: Droppiness'
    );
  });

  it('finds the tab gid', () => {
    const html = 'items.push({name: "Other", pageUrl: "x?headers\\x3dtrue&gid=1"}); items.push({name: "Short Selling Log", pageUrl: "x?headers\\x3dtrue&gid=42"});';
    expect(findSheetGid(html, 'Short Selling Log')).toBe('42');
  });
});

describe('historical sync', () => {
  const rows = Array.from({ length: 20 }, (_, i) => row(`T${i}`, '1/2/26', { Droppiness: '50' }));
  const keys = (n: number, prefix = 'T'): SnapshotKey[] =>
    Array.from({ length: n }, (_, i) => ({ ticker: `${prefix}${i}`, trade_date: '2026-01-02' }));

  function fakeStore(existing: SnapshotKey[]) {
    return {
      listKeys: jest.fn(async () => existing),
      upsert: jest.fn(async () => undefined),
      deleteSyncedBefore: jest.fn(async () => undefined),
    } satisfies HistoricalStore;
  }

  it('upserts and removes rows no longer in the sheet', async () => {
    const store = fakeStore([...keys(20), ...keys(1, 'OLD')]);
    const result = await syncHistoricalSnapshots({ fetchCsv: async () => sheet(rows), store });
    expect(result).toMatchObject({ snapshots: 20, removed: 1, added: 0 });
    expect(store.upsert).toHaveBeenCalledTimes(1);
    expect(store.deleteSyncedBefore).toHaveBeenCalledTimes(1);
  });

  it('does not write on a dry run', async () => {
    const store = fakeStore([]);
    const result = await syncHistoricalSnapshots({ dryRun: true, fetchCsv: async () => sheet(rows), store });
    expect(result.added).toBe(20);
    expect(store.upsert).not.toHaveBeenCalled();
  });

  it('refuses an empty sheet, unreadable dates, or a large removal', async () => {
    const store = fakeStore(keys(20));
    await expect(syncHistoricalSnapshots({ fetchCsv: async () => sheet([]), store })).rejects.toThrow('no snapshots');
    await expect(
      syncHistoricalSnapshots({
        fetchCsv: async () => sheet([...rows, row('X', 'soon', { Droppiness: '1' }), row('Y', 'soon', { Droppiness: '1' })]),
        store,
      })
    ).rejects.toThrow('unreadable');
    await expect(syncHistoricalSnapshots({ fetchCsv: async () => sheet(rows.slice(0, 10)), store })).rejects.toThrow(
      'would remove 10 of 20'
    );
    expect(store.upsert).not.toHaveBeenCalled();
    expect(store.deleteSyncedBefore).not.toHaveBeenCalled();
  });

  it('does not delete when an upsert fails', async () => {
    const store = fakeStore([...keys(20), ...keys(1, 'OLD')]);
    store.upsert.mockRejectedValueOnce(new Error('boom'));
    await expect(syncHistoricalSnapshots({ fetchCsv: async () => sheet(rows), store })).rejects.toThrow('boom');
    expect(store.deleteSyncedBefore).not.toHaveBeenCalled();
  });
});
