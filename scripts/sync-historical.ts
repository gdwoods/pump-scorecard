/**
 * Sync DilutionTracker / Droppiness snapshots from the Short Selling Log.
 *
 * Usage:
 *   npm run sync:historical
 *   npm run sync:historical -- --dry-run
 *
 * Requires HISTORICAL_SHEET_ID plus Supabase URL and service key.
 * The sheet ID and row data are never printed.
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { syncHistoricalSnapshots } from '../lib/historical/sync';

function loadEnvFile(path: string) {
  try {
    const text = readFileSync(path, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] == null) process.env[key] = value;
    }
  } catch {
    // Local env files are optional.
  }
}

loadEnvFile(resolve(process.cwd(), '.env.local'));
loadEnvFile(resolve(process.cwd(), '.env'));

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const result = await syncHistoricalSnapshots({ dryRun });
  const summary = {
    ok: result.ok,
    dryRun: result.dryRun,
    parsedRows: result.parsedRows,
    existingRows: result.existingRows,
    upserted: result.upserted,
    deleted: result.deleted,
    skippedBlankDays: result.skippedBlankDays,
    disagreementDays: result.disagreementDays,
    malformedNumbers: result.malformedNumbers,
    issueCount: result.issues.length,
    error: result.error,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (!result.ok) process.exitCode = 1;
}

main().catch(() => {
  console.error('Historical sync failed');
  process.exitCode = 1;
});
