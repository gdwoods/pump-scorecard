# Setting NEXT_PUBLIC_BASE_URL in Vercel

## Quick Steps

1. **Go to Vercel Dashboard**: https://vercel.com/dashboard
2. **Select your project** (short-check)
3. **Go to Settings** → **Environment Variables**
4. **Add new variable**:
   - **Key**: `NEXT_PUBLIC_BASE_URL`
   - **Value**: Your production domain (see below)
   - **Environments**: Select all (Production, Preview, Development)
5. **Redeploy** your project

## Finding Your Production Domain

### Option 1: Check Vercel Dashboard
- Go to **Settings** → **Domains**
- Your production domain will be listed (e.g., `short-check.vercel.app`)
- Use the full URL: `https://short-check.vercel.app`

### Option 2: Check Recent Deployments
- Go to **Deployments** tab
- Click on the latest production deployment
- The URL shown is your production domain

### Option 3: Custom Domain
- If you have a custom domain configured (e.g., `shortcheck.com`)
- Use that instead: `https://shortcheck.com`

## Example Values

✅ **Correct formats:**
- `https://short-check.vercel.app`
- `https://shortcheck.com`
- `https://www.shortcheck.com`

❌ **Wrong formats:**
- `short-check.vercel.app` (missing `https://`)
- `http://short-check.vercel.app` (use `https://` not `http://`)

## After Setting

Once you set this and redeploy:
- New share links will point to your production domain
- Share links will be publicly accessible (no Vercel login required)
- Works in incognito/private browsing mode

## Other Required Environment Variables

Add these in Vercel → Project → Settings → Environment Variables (all envs):

- `ASKEDGAR_API_KEY` — AskEdgar ticker-change history and the pump-tracker card (server-only). **Name must match exactly.** Also accepted: `ASK_EDGAR_API_KEY`, `ASKEDGAR_KEY`, `ASK_EDGAR_KEY`. Enable **Production** (and Preview if you want it there). **Redeploy** after saving—new env vars are not picked up by old deployments.
- `DILUTIONTRACKER_API_KEY` — DilutionTracker cash runway, reverse splits, company profile, and articles (server-only). Header `x-api-key`. Same Production and Preview requirement, and the same redeploy rule.
- `SUPABASE_URL` and `SUPABASE_ANON_KEY` — read the shared ticker-change history. `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) writes AskEdgar results back and is required for the Historical card. See [`docs/CONTEXT_OVERLAYS.md`](docs/CONTEXT_OVERLAYS.md).
- `HISTORICAL_SHEET_ID` — Google Sheet ID for the daily `/api/cron/historical-sync` job (server-only). That cron also requires `CRON_SECRET`.
- `GOOGLE_CLOUD_VISION_API_KEY` — Google Cloud Vision OCR
- `FINNHUB_API_KEY` — external news (score + Recent News card)
- `NEXT_PUBLIC_BASE_URL` — your production domain (no path)

### Ask Edgar key “not found” on Vercel

1. Confirm the variable is on the **same Vercel project** that serves your live URL. If `pump-scorecard.*` redirects to `short-check.vercel.app`, the env vars must be on the **short-check** project.
2. Open `https://YOUR_DOMAIN/api/debug-env` and check `askEdgar.effectiveKeySet` and `askEdgar.whichVarsHaveValue`.
3. No quotes around the value in the Vercel UI unless they are part of the secret (normally paste the raw key only).
4. Trigger a new deployment after changing variables (Redeploy from the Deployments tab).

Additional server-side variables:

- `GROQ_API_KEY` — AI thesis synthesis (`/api/ai-thesis`)
- `DROPPINESS_WATCHLIST` — comma-separated tickers seeded by `/api/cron/droppiness` (optional)
- `CRON_SECRET` — auth header for cron routes (droppiness, nexus-warm, wire-news, historical-sync)
- `NEXUS_API_KEY` — shared secret for partner `GET /api/nexus/[ticker]` (`x-api-key` header)
- `NEXUS_PARTNER_TICKERS` — optional comma-separated tickers for daily nexus warm cron (e.g. Rob’s gainer watchlist)
- `NEXUS_RATE_LIMIT_PER_DAY` — optional per-key daily cap (default `2000`)
- `NEXUS_CACHE_TTL_DAYS` — optional KV TTL in days (default `180`)
- `NEXUS_SEC_THROTTLE_MS` — optional delay between SEC filing fetches (default `250`)
- Vercel KV credentials (choose whichever pair your account provides):
  - `KV_REST_API_REDIS_URL` and `KV_REST_API_REDIS_TOKEN`
  - or `KV_REST_API_URL` and `KV_REST_API_TOKEN`

Notes:
- In local dev, share storage uses in‑memory cache and resets on reloads.
- Preview deployments may require Vercel auth; use production domain for public share links.

## Troubleshooting

**Still seeing login page?**
- Verify the environment variable is set correctly
- Make sure you redeployed after adding it
- Check that you're using the production domain (not a preview URL)
- Check Vercel logs to see what URL is being generated

