// scripts/sync-historical.ts — copy the Short Selling Log snapshots into Supabase.
// Usage: npm run sync:historical [-- --dry-run]
import { existsSync } from 'node:fs';
import { syncHistoricalSnapshots } from '../lib/historical/sync';

async function main() {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local');
  const result = await syncHistoricalSnapshots({ dryRun: process.argv.includes('--dry-run') });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
