import { NextRequest, NextResponse } from 'next/server';
import { syncHistoricalSnapshots } from '@/lib/historical/sync';

export const runtime = 'nodejs';
export const maxDuration = 60;

function authorized(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization');
  if (cronSecret) {
    return auth === `Bearer ${cronSecret}`;
  }
  if (process.env.NODE_ENV !== 'production') return true;
  const ua = req.headers.get('user-agent') || '';
  return ua.includes('vercel-cron');
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const started = Date.now();
  try {
    const result = await syncHistoricalSnapshots();
    return NextResponse.json(
      {
        ok: result.ok,
        elapsedMs: Date.now() - started,
        parsedRows: result.parsedRows,
        existingRows: result.existingRows,
        upserted: result.upserted,
        deleted: result.deleted,
        skippedBlankDays: result.skippedBlankDays,
        disagreementDays: result.disagreementDays,
        malformedNumbers: result.malformedNumbers,
        error: result.error,
      },
      { status: result.ok ? 200 : 500 }
    );
  } catch (err) {
    console.error('[cron/historical-sync] failed');
    return NextResponse.json(
      {
        ok: false,
        elapsedMs: Date.now() - started,
        error: err instanceof Error ? err.message : 'Historical sync failed',
      },
      { status: 500 }
    );
  }
}

export const POST = GET;
