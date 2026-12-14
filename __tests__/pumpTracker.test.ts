jest.mock('next/cache', () => {
  const store = new Map<string, unknown>();
  (globalThis as { __pumpTrackerDurable?: Map<string, unknown> }).__pumpTrackerDurable = store;
  return {
    unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>, keyParts: string[]) =>
      async (...args: unknown[]) => {
        const map = (globalThis as { __pumpTrackerDurable?: Map<string, unknown> })
          .__pumpTrackerDurable!;
        const key = JSON.stringify([keyParts, args]);
        if (map.has(key)) return map.get(key);
        const value = await fn(...args);
        map.set(key, value);
        return value;
      },
  };
});

import {
  PUMP_TRACKER_CACHE_SECONDS,
  PUMP_TRACKER_FIELDS,
  fetchPumpTracker,
  parsePumpTrackerPayload,
  resetPumpTrackerCacheForTests,
} from '../lib/askedgar/pumpTracker';

const ORIGINAL_KEY = process.env.ASKEDGAR_API_KEY;

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    headers: { get: () => null },
  } as unknown as Response;
}

beforeEach(() => {
  resetPumpTrackerCacheForTests();
  (globalThis as { __pumpTrackerDurable?: Map<string, unknown> }).__pumpTrackerDurable?.clear();
  process.env.ASKEDGAR_API_KEY = 'test-key';
  global.fetch = jest.fn();
});

afterAll(() => {
  if (ORIGINAL_KEY == null) delete process.env.ASKEDGAR_API_KEY;
  else process.env.ASKEDGAR_API_KEY = ORIGINAL_KEY;
});

describe('AskEdgar pump tracker', () => {
  it('caches results for 30 days', () => {
    expect(PUMP_TRACKER_CACHE_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it('parses a tracked row and drops a non-http source link', () => {
    const parsed = parsePumpTrackerPayload(
      {
        results: [
          {
            ticker: 'meds',
            scam_risk: 'HIGH',
            scam_description: '  Coordinated   posts ',
            last_post_date: '2026-03-01T00:00:00.000Z',
            relevant_url: 'javascript:alert(1)',
            underwriter_risk: 'medium',
            known_underwriter: true,
            known_ipo_underwriter: false,
            underwriters: 'Example LLC',
            liquidation_history: 'low',
            number_liquidations: 0,
            last_liquidation_date: null,
            lock_up_expiration: '2026-12-01',
            num_splits: 2.4,
          },
        ],
      },
      'MEDS'
    );
    expect(parsed).toMatchObject({
      status: 'tracked',
      ticker: 'MEDS',
      scamRisk: 'high',
      scamDescription: 'Coordinated posts',
      lastPostDate: '2026-03-01',
      relevantUrl: null,
      underwriterRisk: 'medium',
      knownUnderwriter: true,
      knownIpoUnderwriter: false,
      liquidationHistory: 'low',
      numberLiquidations: 0,
      lockUpExpiration: '2026-12-01',
      numSplits: 2,
    });
  });

  it('treats an empty results list as not tracked', () => {
    expect(parsePumpTrackerPayload({ results: [] }, 'MEDS')).toEqual({
      status: 'not_tracked',
      ticker: 'MEDS',
    });
  });

  it('refuses a body that is not a results list', () => {
    expect(() => parsePumpTrackerPayload({ ticker: 'MEDS' }, 'MEDS')).toThrow(/unexpected payload/);
  });

  it('does not call AskEdgar when no key is set', async () => {
    delete process.env.ASKEDGAR_API_KEY;
    const result = await fetchPumpTracker('MEDS');
    expect(result).toEqual({ status: 'unavailable', ticker: 'MEDS', reason: 'no_api_key' });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('requests only the billed fields and sends the API key', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce(
      jsonResponse(200, { results: [{ ticker: 'MEDS', scam_risk: 'low' }] })
    );
    const result = await fetchPumpTracker('meds');
    expect(result.status).toBe('tracked');
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    const parsed = new URL(url as string);
    expect(parsed.origin + parsed.pathname).toBe(
      'https://eapi.askedgar.io/v1/pump-and-dump-tracker'
    );
    expect(parsed.searchParams.get('ticker')).toBe('MEDS');
    expect(parsed.searchParams.get('limit')).toBe('1');
    expect(parsed.searchParams.get('fields')?.split(',')).toEqual([...PUMP_TRACKER_FIELDS]);
    expect((init as RequestInit).headers).toMatchObject({ 'API-KEY': 'test-key' });
  });

  it('caches a hit and a miss so a repeat scan does not call AskEdgar again', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(jsonResponse(200, { results: [{ ticker: 'MEDS', scam_risk: 'high' }] }))
      .mockResolvedValueOnce(jsonResponse(200, { results: [] }));
    await fetchPumpTracker('MEDS');
    await fetchPumpTracker('MEDS');
    await fetchPumpTracker('ZZZZ');
    await fetchPumpTracker('ZZZZ');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('does not cache a credit rejection', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(jsonResponse(402, { error: 'insufficient_credits' }));
    expect(await fetchPumpTracker('MEDS')).toMatchObject({ status: 'unavailable', reason: 'credits' });
    resetPumpTrackerCacheForTests();
    expect(await fetchPumpTracker('MEDS')).toMatchObject({ status: 'unavailable', reason: 'credits' });
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});
