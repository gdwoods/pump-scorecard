import {
  HISTORICAL_COLUMNS,
  HISTORICAL_TICKER_PATTERN,
  type HistoricalRisk,
  type HistoricalSnapshot,
} from './types';

export type ParsedHistoricalSheet = {
  snapshots: HistoricalSnapshot[];
  sourceRows: number;
  conflictDays: number;
  invalidValues: string[];
  skippedRows: string[];
};

/** RFC 4180 CSV parser that keeps quoted commas, quotes, and newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (quoted) throw new Error('CSV ended inside a quoted cell');
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function parseSheetDate(raw: string): string | null {
  const value = raw.trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  let year: number, month: number, day: number;
  if (us) {
    month = Number(us[1]);
    day = Number(us[2]);
    year = us[3].length === 2 ? 2000 + Number(us[3]) : Number(us[3]);
  } else if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

export function parseSheetNumber(raw: string): number | null {
  const value = raw.trim().replace(/^(-?)\$/, '$1').replace(/%$/, '');
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(value) || !/\d/.test(value)) return null;
  const n = Number(value.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function parseSheetRisk(raw: string): HistoricalRisk | null {
  switch (raw.trim().toLowerCase()) {
    case 'high':
    case 'h':
      return 'High';
    case 'medium':
    case 'med':
    case 'm':
      return 'Medium';
    case 'low':
    case 'l':
      return 'Low';
    default:
      return null;
  }
}

const normalizeHeader = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

export function parseHistoricalSheet(csv: string): ParsedHistoricalSheet {
  const rows = parseCsv(csv);
  const headerIndex = rows
    .slice(0, 10)
    .findIndex((row) => row.some((cell) => normalizeHeader(cell) === 'ticker'));
  if (headerIndex < 0) throw new Error('Could not find the header row with a Ticker column');

  const headers = rows[headerIndex].map(normalizeHeader);
  const indexOf = (header: string) => {
    const index = headers.indexOf(normalizeHeader(header));
    if (index < 0) throw new Error(`Missing sheet column: ${header}`);
    return index;
  };
  const tickerIndex = indexOf('Ticker');
  const dateIndex = indexOf('Entry date');
  const columns = HISTORICAL_COLUMNS.map((column) => ({ ...column, index: indexOf(column.header) }));

  const byKey = new Map<string, HistoricalSnapshot>();
  const conflicts = new Set<string>();
  const invalidValues: string[] = [];
  const skippedRows: string[] = [];
  let sourceRows = 0;

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    const ticker = (row[tickerIndex] ?? '').trim().toUpperCase();
    if (!ticker) continue;
    sourceRows++;

    const tradeDate = parseSheetDate(row[dateIndex] ?? '');
    if (!HISTORICAL_TICKER_PATTERN.test(ticker) || !tradeDate) {
      skippedRows.push(`row ${r + 1}`);
      continue;
    }

    const values: Record<string, number | string | null> = {};
    let hasValue = false;
    for (const column of columns) {
      const raw = (row[column.index] ?? '').trim();
      let value: number | string | null = null;
      if (raw) {
        value =
          column.kind === 'number'
            ? parseSheetNumber(raw)
            : column.kind === 'risk'
              ? parseSheetRisk(raw)
              : raw;
        if (value === null) invalidValues.push(`row ${r + 1} ${column.header}: ${raw}`);
        else hasValue = true;
      }
      values[column.field] = value;
    }
    if (!hasValue) continue;

    const key = `${ticker}|${tradeDate}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ticker, trade_date: tradeDate, ...values } as HistoricalSnapshot);
      continue;
    }
    const target = existing as Record<string, number | string | null>;
    for (const { field } of columns) {
      const next = values[field];
      if (next === null) continue;
      if (target[field] === null) target[field] = next;
      else if (target[field] !== next) conflicts.add(key);
    }
  }

  return {
    snapshots: [...byKey.values()],
    sourceRows,
    conflictDays: conflicts.size,
    invalidValues,
    skippedRows,
  };
}
