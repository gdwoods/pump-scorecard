export const RISK_RATINGS = ['High', 'Medium', 'Low'] as const;
export type RiskRating = (typeof RISK_RATINGS)[number];

export type HistoricalSnapshot = {
  ticker: string;
  tradeDate: string;
  marketCap: number | null;
  enterpriseValue: number | null;
  floatShares: number | null;
  outstandingShares: number | null;
  cashPerShare: number | null;
  institutionalOwnership: number | null;
  shortInterest: number | null;
  sector: string | null;
  industry: string | null;
  country: string | null;
  exchange: string | null;
  overallDilutionRisk: RiskRating | null;
  offeringAbility: RiskRating | null;
  overheadSupply: RiskRating | null;
  historicalDilution: RiskRating | null;
  cashNeed: RiskRating | null;
  cashPositionMonths: number | null;
  droppiness: number | null;
};

export type HistoricalSnapshotRow = {
  ticker: string;
  trade_date: string;
  market_cap: number | null;
  enterprise_value: number | null;
  float_shares: number | null;
  outstanding_shares: number | null;
  cash_per_share: number | null;
  institutional_ownership: number | null;
  short_interest: number | null;
  sector: string | null;
  industry: string | null;
  country: string | null;
  exchange: string | null;
  overall_dilution_risk: RiskRating | null;
  offering_ability: RiskRating | null;
  overhead_supply: RiskRating | null;
  historical_dilution: RiskRating | null;
  cash_need: RiskRating | null;
  cash_position_months: number | null;
  droppiness: number | null;
  synced_at?: string;
};

export type ParseIssue = {
  kind: 'malformed_number' | 'unknown_rating' | 'bad_date' | 'bad_ticker';
  ticker?: string;
  tradeDate?: string;
  field: string;
  value: string;
};

export type ParseReport = {
  snapshots: HistoricalSnapshot[];
  skippedBlankDays: number;
  skippedRows: number;
  disagreementDays: number;
  issues: ParseIssue[];
};

export const SNAPSHOT_VALUE_KEYS = [
  'marketCap',
  'enterpriseValue',
  'floatShares',
  'outstandingShares',
  'cashPerShare',
  'institutionalOwnership',
  'shortInterest',
  'sector',
  'industry',
  'country',
  'exchange',
  'overallDilutionRisk',
  'offeringAbility',
  'overheadSupply',
  'historicalDilution',
  'cashNeed',
  'cashPositionMonths',
  'droppiness',
] as const;

export type SnapshotValueKey = (typeof SNAPSHOT_VALUE_KEYS)[number];
