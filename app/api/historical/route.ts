import { NextRequest, NextResponse } from 'next/server';
import { readHistoricalSnapshots } from '@/lib/historical/store';
import { HISTORICAL_TICKER_PATTERN, type HistoricalPayload } from '@/lib/historical/types';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const ticker = req.nextUrl.searchParams.get('ticker')?.trim().toUpperCase() || '';
  if (!HISTORICAL_TICKER_PATTERN.test(ticker)) {
    return NextResponse.json({ error: 'Invalid ticker' }, { status: 400 });
  }

  try {
    const snapshots = await readHistoricalSnapshots(ticker);
    const payload: HistoricalPayload = {
      ticker,
      status: snapshots.length ? 'ok' : 'empty',
      snapshots,
    };
    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'public, max-age=300, s-maxage=300' },
    });
  } catch (err) {
    console.warn('historical route failed', err instanceof Error ? err.message : err);
    const payload: HistoricalPayload = { ticker, status: 'unavailable', snapshots: [] };
    return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  }
}
