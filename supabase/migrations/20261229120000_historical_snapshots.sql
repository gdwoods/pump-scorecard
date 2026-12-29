-- DilutionTracker and Droppiness snapshots from the Short Selling Log.
-- One row per ticker per entry date. No prices, quantities, P&L, outcomes, or company names.
-- Reads and writes go through the service role only.

create table if not exists public.historical_snapshots (
  ticker text not null,
  trade_date date not null,
  market_cap numeric,
  enterprise_value numeric,
  float_shares numeric,
  outstanding_shares numeric,
  cash_per_share numeric,
  institutional_ownership numeric,
  short_interest numeric,
  sector text,
  industry text,
  country text,
  exchange text,
  overall_dilution_risk text,
  offering_ability text,
  overhead_supply text,
  historical_dilution text,
  cash_need text,
  cash_position_months numeric,
  droppiness numeric,
  synced_at timestamptz not null default now(),
  primary key (ticker, trade_date),
  constraint historical_snapshots_symbol check (ticker ~ '^[A-Z0-9.\-^]{1,10}$'),
  constraint historical_snapshots_overall_dilution_risk check (
    overall_dilution_risk is null or overall_dilution_risk in ('High', 'Medium', 'Low')
  ),
  constraint historical_snapshots_offering_ability check (
    offering_ability is null or offering_ability in ('High', 'Medium', 'Low')
  ),
  constraint historical_snapshots_overhead_supply check (
    overhead_supply is null or overhead_supply in ('High', 'Medium', 'Low')
  ),
  constraint historical_snapshots_historical_dilution check (
    historical_dilution is null or historical_dilution in ('High', 'Medium', 'Low')
  ),
  constraint historical_snapshots_cash_need check (
    cash_need is null or cash_need in ('High', 'Medium', 'Low')
  )
);

create index if not exists historical_snapshots_ticker_date_idx
  on public.historical_snapshots (ticker, trade_date desc);

alter table public.historical_snapshots enable row level security;

revoke all on public.historical_snapshots from public, anon, authenticated;
grant select, insert, update, delete on public.historical_snapshots to service_role;
