import { NextRequest, NextResponse } from 'next/server';
import { syncHistoricalSnapshots } from '@/lib/historical/sync';

export const runtime = 'nodejs';
export const maxDuration = 60;

function authorized(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) return req.headers.get('authorization') === `Bearer ${cronSecret}`;
  return process.env.NODE_ENV !== 'production';
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const result = await syncHistoricalSnapshots();
    console.log('[cron/historical-sync]', result);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error('[cron/historical-sync]', error);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}

export const POST = GET;
