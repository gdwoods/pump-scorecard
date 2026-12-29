export type HistoricalRisk = 'High' | 'Medium' | 'Low';

export type HistoricalSnapshot = {
  ticker: string;
  trade_date: string;
  market_cap_m: number | null;
  ev_m: number | null;
  float_m: number | null;
  outstanding_shares_m: number | null;
  est_cash_per_share: number | null;
  institutional_ownership_pct: number | null;
  short_interest_pct: number | null;
  sector: string | null;
  industry: string | null;
  country: string | null;
  exchange: string | null;
  overall_dilution_risk: HistoricalRisk | null;
  offering_ability: HistoricalRisk | null;
  overhead_supply: HistoricalRisk | null;
  historical_dilution: HistoricalRisk | null;
  cash_need: HistoricalRisk | null;
  cash_position_months: number | null;
  droppiness: number | null;
};

export type HistoricalField = Exclude<keyof HistoricalSnapshot, 'ticker' | 'trade_date'>;

export type HistoricalColumn = {
  field: HistoricalField;
  header: string;
  kind: 'number' | 'text' | 'risk';
};

/** Sheet columns AA-AR, in sheet order. */
export const HISTORICAL_COLUMNS: readonly HistoricalColumn[] = [
  { field: 'market_cap_m', header: 'Mkt Cap (M)', kind: 'number' },
  { field: 'ev_m', header: 'EV (M)', kind: 'number' },
  { field: 'float_m', header: 'Float (M)', kind: 'number' },
  { field: 'outstanding_shares_m', header: 'Outstanding Shares (M)', kind: 'number' },
  { field: 'est_cash_per_share', header: 'Est Cash/share', kind: 'number' },
  { field: 'institutional_ownership_pct', header: 'Institutional Ownership%', kind: 'number' },
  { field: 'short_interest_pct', header: 'Short Interest%', kind: 'number' },
  { field: 'sector', header: 'Sector', kind: 'text' },
  { field: 'industry', header: 'Industry', kind: 'text' },
  { field: 'country', header: 'Country', kind: 'text' },
  { field: 'exchange', header: 'Exchange', kind: 'text' },
  { field: 'overall_dilution_risk', header: 'Overall Dilution Risk', kind: 'risk' },
  { field: 'offering_ability', header: 'Offering Ability', kind: 'risk' },
  { field: 'overhead_supply', header: 'Overhead Supply', kind: 'risk' },
  { field: 'historical_dilution', header: 'Historical Dilution', kind: 'risk' },
  { field: 'cash_need', header: 'Cash Need', kind: 'risk' },
  { field: 'cash_position_months', header: 'Cash Position (Months)', kind: 'number' },
  { field: 'droppiness', header: 'Droppiness', kind: 'number' },
];

export const HISTORICAL_TICKER_PATTERN = /^[A-Z0-9.\-]{1,10}$/;

export type HistoricalPayload = {
  ticker: string;
  status: 'ok' | 'empty' | 'unavailable';
  snapshots: HistoricalSnapshot[];
};
