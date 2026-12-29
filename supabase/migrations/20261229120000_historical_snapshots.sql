-- DilutionTracker and Droppiness snapshots recorded on past trade dates.
-- Filled by lib/historical/sync.ts from the Short Selling Log sheet.
-- Server-only: no anon or authenticated access.

create table if not exists public.historical_snapshots (
  ticker text not null,
  trade_date date not null,
  market_cap_m numeric,
  ev_m numeric,
  float_m numeric,
  outstanding_shares_m numeric,
  est_cash_per_share numeric,
  institutional_ownership_pct numeric,
  short_interest_pct numeric,
  sector text,
  industry text,
  country text,
  exchange text,
  overall_dilution_risk text check (overall_dilution_risk in ('High', 'Medium', 'Low')),
  offering_ability text check (offering_ability in ('High', 'Medium', 'Low')),
  overhead_supply text check (overhead_supply in ('High', 'Medium', 'Low')),
  historical_dilution text check (historical_dilution in ('High', 'Medium', 'Low')),
  cash_need text check (cash_need in ('High', 'Medium', 'Low')),
  cash_position_months numeric,
  droppiness numeric,
  synced_at timestamptz not null default now(),
  primary key (ticker, trade_date),
  constraint historical_snapshots_symbol check (ticker ~ '^[A-Z0-9.\-]{1,10}$')
);

create index if not exists historical_snapshots_synced_at_idx
  on public.historical_snapshots (synced_at);

alter table public.historical_snapshots enable row level security;

revoke all on public.historical_snapshots from anon, authenticated;
grant select, insert, update, delete on public.historical_snapshots to service_role;
