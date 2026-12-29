# Context overlays

Extra context on Short Check and the fast verdict. These calls sit beside the Framework 3.0 walk-aways. Only DilutionTracker cash runway can change a verdict, and only as a fallback when Polygon and Finnhub have no runway.

## AskEdgar ticker changes

`GET https://eapi.askedgar.io/v1/ticker-changes`

Past symbol changes for the ticker being scanned. Shown on the fast verdict as `Ticker chg` and in the text block. A recorded change is a flag, not a walk-away.

Lookup order:

1. In-process cache
2. Supabase `ticker_change_events` / `ticker_change_lookups` (reads need `SUPABASE_URL` and `SUPABASE_ANON_KEY`)
3. AskEdgar, only when this app has never stored that symbol

AskEdgar results are written back when `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` is set. Successful histories are cached for 7 days. A 402 stops further AskEdgar calls for 2 minutes. Code: `lib/fast/fetchTickerChanges.ts`, `lib/fast/tickerChangeStore.ts`.

## DilutionTracker cash runway

`GET https://api.dilutiontracker.com/v2/cash-position/{ticker}`

Auth header `x-api-key` from `DILUTIONTRACKER_API_KEY`. On the complimentary plan this costs one of 100 distinct tickers per calendar month. A repeat of a ticker already used that month does not add another lookup. Results are cached for 24 hours. Quota, rate-limit, and upstream errors are not cached.

Walk-away runway still prefers Polygon, then Finnhub. DilutionTracker `monthsCashRunway` is used only when that value is missing. The number is capped at 100, and 100 means 100 months or more, including companies that are not burning cash. A value of 18 months or more is `NO_TRADE` / `W9:runway`, the same rule as any other runway source.

The fast verdict also keeps the DilutionTracker figure as display context (`Runway (DilutionTracker)` on the card, `Runway  DilutionTracker …` in the text block) even when Polygon or Finnhub supplied the walk-away number. Code: `lib/dilutiontracker/`, `lib/fast/evaluate.ts`.

## DilutionTracker reverse splits

`GET https://api.dilutiontracker.com/v2/splits/{ticker}`

Uncapped on the complimentary plan. Cached 24 hours. Forward splits (ratio below 1) are dropped. Upcoming and shareholder-approved reverse splits are a fallback in Capital Pressure after EDGAR text and Polygon reference splits. An existing EDGAR or Polygon result is left unchanged. The source is labeled `dilutiontracker`. Code: `lib/capitalPressure/upcomingReverseSplit.ts`.

## DilutionTracker company profile and articles

Both are uncapped on the complimentary plan and are attached to `GET /api/scan/[ticker]` as `dilutionTracker`:

| Field | Endpoint | Cache |
|---|---|---|
| `profile` | `/v2/company/profile/{ticker}` | 24 hours |
| `developments` | `/v2/major-developments/{ticker}` | 6 hours |

The company card renders on the screenshot Short Check path, under the badge grid. It shows name, sector, industry, exchange, country, a short description, and up to three "Our Take" articles. It hides when both are empty. A ticker with no profile is a 400 and is treated as not found. Quick ticker analysis does not show this card.

## AskEdgar pump tracker

`GET https://eapi.askedgar.io/v1/pump-and-dump-tracker`

One ticker per Short Check scan. The request asks only for the fields the card shows (`fields` plus `limit=1`), because AskEdgar bills by bytes returned. A narrow lookup is about half a cent. A hit and a miss are cached for 30 days. Credit and rate-limit failures are not stored in that cache.

The card sits under the ticker line on quick analysis and under the operating-nexus note on a screenshot check. It shows:

- **Promotion** — high: recorded coordinated-promotion evidence; medium: old or inconclusive; low: none found. A description, date, and source link appear when AskEdgar sent them.
- **Underwriter** — high: a flagged underwriter was on the IPO; medium: a flagged underwriter was involved in another role; low: none. Flagged means AskEdgar has linked that firm to other pump-and-dump names.
- **Liquidations** — a liquidation is one session that closed down 70% or more from the prior close. High is 2 or more, medium is 1, low is 0.
- Underwriter names, the flagged-underwriter mark, lockup expiration, and the reverse-split count. The count does not include ratio or date.

Hover the dotted labels for the same explanations. A missing row means the name is not on AskEdgar's curated list, not that the name is clean. The card does not change the fast verdict or the Short Check score. Code: `lib/askedgar/pumpTracker.ts`, `components/short-check/PumpTrackerCard.tsx`.

## AskEdgar calculated conversion prices

`GET https://eapi.askedgar.io/v1/dilution-data-advanced`

One ticker per Short Check scan, on the quick-analysis path and the screenshot path. Not on the fast verdict. The request asks only for the calculated-price fields, with `limit=25`. A hit or a miss is cached for 3 days, because the price is built from recent trading prices. Credit, rate-limit, and the rolling 24-hour company-cap responses are not stored in that cache.

Rows with `calculation_basis` of `current` are listed under **Available today**. Any other basis is listed under **Scenarios**. A basis of `only on default` does not mean the company is in default. `not calculated` rows are dropped. Share counts are shown per instrument and are not added together. If AskEdgar has another page, the card says so and does not load it.

This endpoint is priced higher than the pump tracker and, on retail plans, counts toward a cap of 50 distinct companies per rolling 24 hours, shared with offerings-advanced. Looking up a company already inside that window does not count again. Code: `lib/askedgar/conversionPrices.ts`, `components/short-check/ConversionPricesCard.tsx`.

## Keys

| Variable | Used for |
|---|---|
| `ASKEDGAR_API_KEY` | Ticker changes, the pump tracker, and calculated conversion prices. Also accepted: `ASK_EDGAR_API_KEY`, `ASKEDGAR_KEY`, `ASK_EDGAR_KEY`. Header `API-KEY`. |
| `DILUTIONTRACKER_API_KEY` | Cash runway, reverse splits, company profile, articles. Header `x-api-key`. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Read ticker-change history |
| `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` | Write ticker-change history back |

Without a key, that source is skipped. The rest of the scan still runs.
