import { NextRequest, NextResponse } from 'next/server';
import { readTickerSnapshots } from '@/lib/historical/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TICKER_RE = /^[A-Z0-9.\-^]{1,10}$/;

export async function GET(req: NextRequest) {
  const ticker = (req.nextUrl.searchParams.get('ticker') ?? '').trim().toUpperCase();
  if (!ticker || !TICKER_RE.test(ticker)) {
    return NextResponse.json({ error: 'Invalid ticker' }, { status: 400 });
  }

  try {
    const snapshots = await readTickerSnapshots(ticker);
    if (snapshots == null) {
      return NextResponse.json({ ticker, snapshots: [] });
    }
    return NextResponse.json({ ticker, snapshots });
  } catch {
    return NextResponse.json({ ticker, snapshots: [] });
  }
}
