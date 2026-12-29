import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  MissingHeaderError,
  normalizeRiskRating,
  parseRecordedNumber,
  parseShortSellingLog,
} from '../lib/historical/parseSheet';
import { syncHistoricalSnapshots } from '../lib/historical/sync';
import type { HistoricalSnapshot } from '../lib/historical/types';

const FIXTURE = readFileSync(
  resolve(__dirname, 'fixtures/historical/short-selling-log.csv'),
  'utf8'
);

function snapshot(overrides: Partial<HistoricalSnapshot> = {}): HistoricalSnapshot {
  return {
    ticker: 'TEST',
    tradeDate: '2026-01-01',
    marketCap: 10,
    enterpriseValue: 9,
    floatShares: 3,
    outstandingShares: 8,
    cashPerShare: 0.2,
    institutionalOwnership: 4,
    shortInterest: 6,
    sector: 'Technology',
    industry: 'Software',
    country: 'Canada',
    exchange: 'NYSE',
    overallDilutionRisk: 'Medium',
    offeringAbility: 'Low',
    overheadSupply: 'Low',
    historicalDilution: 'Medium',
    cashNeed: 'Low',
    cashPositionMonths: 12,
    droppiness: 40,
    ...overrides,
  };
}

describe('historical snapshot CSV parsing', () => {
  it('maps headers, keeps one snapshot per ticker per day, and ignores trade fields', () => {
    const report = parseShortSellingLog(FIXTURE);
    const bdrx = report.snapshots.filter((row) => row.ticker === 'BDRX');
    expect(bdrx.map((row) => row.tradeDate)).toEqual([
      '2026-03-05',
      '2026-03-01',
      '2026-02-15',
      '2026-02-01',
      '2026-01-20',
      '2026-01-10',
      '2025-12-01',
    ]);
    expect(report.snapshots.some((row) => 'companyName' in row)).toBe(false);
    expect(JSON.stringify(report.snapshots)).not.toMatch(/Example Bio|Single Day Co|Short Price/);
  });

  it('lets the first same-day row win and later rows fill blanks', () => {
    const report = parseShortSellingLog(FIXTURE);
    const firstDay = report.snapshots.find(
      (row) => row.ticker === 'BDRX' && row.tradeDate === '2026-03-01'
    );
    expect(firstDay?.marketCap).toBe(45.2);
    expect(firstDay?.offeringAbility).toBe('High');

    const filled = report.snapshots.find(
      (row) => row.ticker === 'BDRX' && row.tradeDate === '2026-03-05'
    );
    expect(filled?.marketCap).toBe(39.5);
    expect(filled?.sector).toBe('Healthcare');
    expect(report.disagreementDays).toBe(1);
  });

  it('stores malformed numbers as empty and reports them', () => {
    expect(parseRecordedNumber('370..5')).toEqual({ value: null, malformed: true });
    const report = parseShortSellingLog(FIXTURE);
    const malformed = report.snapshots.find((row) => row.ticker === 'MALF');
    expect(malformed?.marketCap).toBeNull();
    expect(malformed?.enterpriseValue).toBe(9);
    expect(report.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'malformed_number',
          ticker: 'MALF',
          field: 'marketCap',
          value: '370..5',
        }),
      ])
    );
  });

  it('normalizes a stray h to High and skips days with every snapshot cell blank', () => {
    expect(normalizeRiskRating('h')).toEqual({ value: 'High', unknown: false });
    const report = parseShortSellingLog(FIXTURE);
    expect(report.snapshots.some((row) => row.ticker === 'BLNK')).toBe(false);
    expect(report.skippedBlankDays).toBeGreaterThanOrEqual(1);
    const longRow = report.snapshots.find(
      (row) => row.ticker === 'BDRX' && row.tradeDate === '2026-02-15'
    );
    expect(longRow?.droppiness).toBe(68);
  });

  it('aborts when an expected header is missing', () => {
    const csv = 'Entry date,Ticker,Mkt Cap (M)\n2026-03-01,BDRX,45.2\n';
    expect(() => parseShortSellingLog(csv)).toThrow(MissingHeaderError);
  });
});

describe('historical snapshot sync safeguards', () => {
  const csvFor = (rows: HistoricalSnapshot[]) => {
    const header =
      'Entry date,Ticker,Mkt Cap (M),EV (M),Float (M),Outstanding Shares (M),Est Cash/share,Institutional Ownership%,Short Interest%,Sector,Industry,Country,Exchange,Overall Dilution Risk,Offering Ability,Overhead Supply,Historical Dilution,Cash Need,Cash Position (Months),Droppiness';
    const lines = rows.map((row) =>
      [
        row.tradeDate,
        row.ticker,
        row.marketCap,
        row.enterpriseValue,
        row.floatShares,
        row.outstandingShares,
        row.cashPerShare,
        row.institutionalOwnership,
        row.shortInterest,
        row.sector,
        row.industry,
        row.country,
        row.exchange,
        row.overallDilutionRisk,
        row.offeringAbility,
        row.overheadSupply,
        row.historicalDilution,
        row.cashNeed,
        row.cashPositionMonths,
        row.droppiness,
      ].join(',')
    );
    return [header, ...lines].join('\n');
  };

  it('refuses to write when the download fails', async () => {
    const upsert = jest.fn();
    const result = await syncHistoricalSnapshots(
      { sheetId: 'fixture-sheet' },
      {
        downloadCsv: async () => {
          throw new Error('Sheet download failed (503)');
        },
        readKeys: async () => [],
        upsert,
        remove: jest.fn(),
      }
    );
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/download failed/i);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('refuses to write when the sheet returns no snapshot rows', async () => {
    const upsert = jest.fn();
    const result = await syncHistoricalSnapshots(
      { sheetId: 'fixture-sheet' },
      {
        downloadCsv: async () =>
          'Entry date,Ticker,Mkt Cap (M),EV (M),Float (M),Outstanding Shares (M),Est Cash/share,Institutional Ownership%,Short Interest%,Sector,Industry,Country,Exchange,Overall Dilution Risk,Offering Ability,Overhead Supply,Historical Dilution,Cash Need,Cash Position (Months),Droppiness\n',
        readKeys: async () => [],
        upsert,
        remove: jest.fn(),
      }
    );
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/no rows/i);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('refuses to delete more than 10% of existing rows', async () => {
    const upsert = jest.fn();
    const remove = jest.fn();
    const incoming = [snapshot({ ticker: 'KEEP', tradeDate: '2026-03-01' })];
    const existing = [
      { ticker: 'KEEP', tradeDate: '2026-03-01' },
      { ticker: 'GONE', tradeDate: '2026-02-01' },
      { ticker: 'GONE', tradeDate: '2026-02-02' },
    ];
    const result = await syncHistoricalSnapshots(
      { sheetId: 'fixture-sheet' },
      {
        downloadCsv: async () => csvFor(incoming),
        readKeys: async () => existing,
        upsert,
        remove,
      }
    );
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/Refusing to delete/);
    expect(upsert).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('upserts parsed rows and deletes a small stale set', async () => {
    const upsert = jest.fn(async () => undefined);
    const remove = jest.fn(async () => undefined);
    const incoming = Array.from({ length: 10 }, (_, index) =>
      snapshot({ ticker: 'KEEP', tradeDate: `2026-03-${String(index + 1).padStart(2, '0')}` })
    );
    const existing = [
      ...incoming.map((row) => ({ ticker: row.ticker, tradeDate: row.tradeDate })),
      { ticker: 'OLD', tradeDate: '2026-01-01' },
    ];
    const result = await syncHistoricalSnapshots(
      { sheetId: 'fixture-sheet' },
      {
        downloadCsv: async () => csvFor(incoming),
        readKeys: async () => existing,
        upsert,
        remove,
        now: () => new Date('2026-03-11T00:00:00.000Z'),
      }
    );
    expect(result.ok).toBe(true);
    expect(result.upserted).toBe(10);
    expect(result.deleted).toBe(1);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith([{ ticker: 'OLD', tradeDate: '2026-01-01' }]);
  });
});
