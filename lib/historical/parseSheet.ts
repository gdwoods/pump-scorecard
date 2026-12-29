import {
  SNAPSHOT_VALUE_KEYS,
  type HistoricalSnapshot,
  type ParseIssue,
  type ParseReport,
  type RiskRating,
  type SnapshotValueKey,
} from './types';

const HEADER_ALIASES: Record<string, string[]> = {
  tradeDate: ['entry date', 'date', 'trade date'],
  ticker: ['ticker', 'symbol'],
  marketCap: ['mkt cap (m)', 'mkt cap', 'market cap (m)', 'market cap'],
  enterpriseValue: ['ev (m)', 'ev', 'enterprise value (m)', 'enterprise value'],
  floatShares: ['float (m)', 'float'],
  outstandingShares: [
    'outstanding shares (m)',
    'outstanding shares',
    'o/s (m)',
    'shares outstanding (m)',
  ],
  cashPerShare: ['est cash/share', 'est. cash/share', 'estimated cash per share', 'cash/share'],
  institutionalOwnership: [
    'institutional ownership%',
    'institutional ownership',
    'inst own%',
    'inst own',
  ],
  shortInterest: ['short interest%', 'short interest', 'si%'],
  sector: ['sector'],
  industry: ['industry'],
  country: ['country'],
  exchange: ['exchange'],
  overallDilutionRisk: ['overall dilution risk', 'overall risk'],
  offeringAbility: ['offering ability'],
  overheadSupply: ['overhead supply'],
  historicalDilution: ['historical dilution', 'historical'],
  cashNeed: ['cash need'],
  cashPositionMonths: ['cash position (months)', 'cash position', 'cash months'],
  droppiness: ['droppiness', 'droppiness score'],
};

const REQUIRED_FIELDS = Object.keys(HEADER_ALIASES);

const NUMERIC_FIELDS = new Set<SnapshotValueKey>([
  'marketCap',
  'enterpriseValue',
  'floatShares',
  'outstandingShares',
  'cashPerShare',
  'institutionalOwnership',
  'shortInterest',
  'cashPositionMonths',
  'droppiness',
]);

const RATING_FIELDS = new Set<SnapshotValueKey>([
  'overallDilutionRisk',
  'offeringAbility',
  'overheadSupply',
  'historicalDilution',
  'cashNeed',
]);

export class MissingHeaderError extends Error {
  missing: string[];
  constructor(missing: string[]) {
    super(`Short Selling Log is missing expected headers: ${missing.join(', ')}`);
    this.name = 'MissingHeaderError';
    this.missing = missing;
  }
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const input = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ',') {
      row.push(cell);
      cell = '';
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== '')) rows.push(row);
  return rows;
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function findHeaderRow(rows: string[][]): { index: number; columns: Record<string, number> } {
  const limit = Math.min(rows.length, 12);
  for (let i = 0; i < limit; i++) {
    const headers = rows[i].map(normalizeHeader);
    const columns: Record<string, number> = {};
    for (const field of REQUIRED_FIELDS) {
      const aliases = HEADER_ALIASES[field];
      const idx = headers.findIndex((header) => aliases.includes(header));
      if (idx >= 0) columns[field] = idx;
    }
    if (columns.ticker != null && columns.tradeDate != null) {
      const missing = REQUIRED_FIELDS.filter((field) => columns[field] == null);
      if (missing.length) throw new MissingHeaderError(missing);
      return { index: i, columns };
    }
  }
  throw new MissingHeaderError(REQUIRED_FIELDS);
}

function cell(row: string[], index: number | undefined): string {
  if (index == null) return '';
  return (row[index] ?? '').trim();
}

export function parseTradeDate(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

  const mdy = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const month = mdy[1].padStart(2, '0');
    const day = mdy[2].padStart(2, '0');
    return `${mdy[3]}-${month}-${day}`;
  }

  const named = Date.parse(value);
  if (!Number.isFinite(named)) return null;
  const date = new Date(named);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseTicker(raw: string): string | null {
  const ticker = raw.trim().toUpperCase();
  if (!ticker) return null;
  if (!/^[A-Z0-9.\-^]{1,10}$/.test(ticker)) return null;
  return ticker;
}

export function parseRecordedNumber(raw: string): { value: number | null; malformed: boolean } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '—' || /^n\/?a$/i.test(trimmed)) {
    return { value: null, malformed: false };
  }
  const cleaned = trimmed.replace(/[$,%\s]/g, '').replace(/^\((.*)\)$/, '-$1');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { value: null, malformed: true };
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return { value: null, malformed: true };
  return { value, malformed: false };
}

export function normalizeRiskRating(raw: string): { value: RiskRating | null; unknown: boolean } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '—') return { value: null, unknown: false };
  const lower = trimmed.toLowerCase();
  if (lower === 'h' || lower === 'high') return { value: 'High', unknown: false };
  if (lower === 'm' || lower === 'med' || lower === 'medium') return { value: 'Medium', unknown: false };
  if (lower === 'l' || lower === 'low') return { value: 'Low', unknown: false };
  return { value: null, unknown: true };
}

function emptySnapshot(ticker: string, tradeDate: string): HistoricalSnapshot {
  return {
    ticker,
    tradeDate,
    marketCap: null,
    enterpriseValue: null,
    floatShares: null,
    outstandingShares: null,
    cashPerShare: null,
    institutionalOwnership: null,
    shortInterest: null,
    sector: null,
    industry: null,
    country: null,
    exchange: null,
    overallDilutionRisk: null,
    offeringAbility: null,
    overheadSupply: null,
    historicalDilution: null,
    cashNeed: null,
    cashPositionMonths: null,
    droppiness: null,
  };
}

function isBlankSnapshot(snapshot: HistoricalSnapshot): boolean {
  return SNAPSHOT_VALUE_KEYS.every((key) => snapshot[key] == null);
}

function valuesDisagree(a: HistoricalSnapshot, b: HistoricalSnapshot): boolean {
  return SNAPSHOT_VALUE_KEYS.some((key) => {
    if (a[key] == null || b[key] == null) return false;
    return a[key] !== b[key];
  });
}

function fillBlanks(base: HistoricalSnapshot, extra: HistoricalSnapshot): HistoricalSnapshot {
  const next = { ...base };
  for (const key of SNAPSHOT_VALUE_KEYS) {
    if (next[key] == null && extra[key] != null) {
      (next[key] as HistoricalSnapshot[typeof key]) = extra[key];
    }
  }
  return next;
}

function parseRow(
  row: string[],
  columns: Record<string, number>,
  issues: ParseIssue[]
): HistoricalSnapshot | null {
  const tickerRaw = cell(row, columns.ticker);
  const dateRaw = cell(row, columns.tradeDate);
  if (!tickerRaw && !dateRaw) return null;

  const ticker = parseTicker(tickerRaw);
  const tradeDate = parseTradeDate(dateRaw);
  if (!ticker) {
    if (tickerRaw) issues.push({ kind: 'bad_ticker', field: 'ticker', value: tickerRaw });
    return null;
  }
  if (!tradeDate) {
    if (dateRaw) issues.push({ kind: 'bad_date', ticker, field: 'tradeDate', value: dateRaw });
    return null;
  }

  const snapshot = emptySnapshot(ticker, tradeDate);
  for (const key of SNAPSHOT_VALUE_KEYS) {
    const raw = cell(row, columns[key]);
    if (!raw) continue;
    if (NUMERIC_FIELDS.has(key)) {
      const parsed = parseRecordedNumber(raw);
      if (parsed.malformed) {
        issues.push({ kind: 'malformed_number', ticker, tradeDate, field: key, value: raw });
        continue;
      }
      (snapshot[key] as number | null) = parsed.value;
      continue;
    }
    if (RATING_FIELDS.has(key)) {
      const parsed = normalizeRiskRating(raw);
      if (parsed.unknown) {
        issues.push({ kind: 'unknown_rating', ticker, tradeDate, field: key, value: raw });
        continue;
      }
      (snapshot[key] as RiskRating | null) = parsed.value;
      continue;
    }
    (snapshot[key] as string | null) = raw;
  }
  return snapshot;
}

export function parseShortSellingLog(csv: string): ParseReport {
  const rows = parseCsv(csv);
  if (!rows.length) {
    return {
      snapshots: [],
      skippedBlankDays: 0,
      skippedRows: 0,
      disagreementDays: 0,
      issues: [],
    };
  }

  const { index, columns } = findHeaderRow(rows);
  const issues: ParseIssue[] = [];
  const merged = new Map<string, HistoricalSnapshot>();
  const disagreed = new Set<string>();
  let skippedBlankDays = 0;
  let skippedRows = 0;

  for (const row of rows.slice(index + 1)) {
    const snapshot = parseRow(row, columns, issues);
    if (!snapshot) {
      skippedRows++;
      continue;
    }
    if (isBlankSnapshot(snapshot)) {
      skippedBlankDays++;
      continue;
    }
    const key = `${snapshot.ticker}|${snapshot.tradeDate}`;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, snapshot);
      continue;
    }
    if (valuesDisagree(existing, snapshot)) disagreed.add(key);
    merged.set(key, fillBlanks(existing, snapshot));
  }

  const snapshots = [...merged.values()].sort((a, b) => {
    const date = b.tradeDate.localeCompare(a.tradeDate);
    if (date) return date;
    return a.ticker.localeCompare(b.ticker);
  });

  return {
    snapshots,
    skippedBlankDays,
    skippedRows,
    disagreementDays: disagreed.size,
    issues,
  };
}

export function snapshotKey(snapshot: Pick<HistoricalSnapshot, 'ticker' | 'tradeDate'>): string {
  return `${snapshot.ticker}|${snapshot.tradeDate}`;
}
