jest.mock('next/cache', () => {
  const store = new Map<string, unknown>();
  (globalThis as { __conversionDurable?: Map<string, unknown> }).__conversionDurable = store;
  return {
    unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>, keyParts: string[]) =>
      async (...args: unknown[]) => {
        const map = (globalThis as { __conversionDurable?: Map<string, unknown> })
          .__conversionDurable!;
        const key = JSON.stringify([keyParts, args]);
        if (map.has(key)) return map.get(key);
        const value = await fn(...args);
        map.set(key, value);
        return value;
      },
  };
});

import {
  CONVERSION_PRICE_CACHE_SECONDS,
  CONVERSION_PRICE_FIELDS,
  fetchConversionPrices,
  parseConversionPrices,
  resetConversionPriceCacheForTests,
} from '../lib/askedgar/conversionPrices';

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
  resetConversionPriceCacheForTests();
  (globalThis as { __conversionDurable?: Map<string, unknown> }).__conversionDurable?.clear();
  process.env.ASKEDGAR_API_KEY = 'test-key';
  global.fetch = jest.fn();
});

afterAll(() => {
  if (ORIGINAL_KEY == null) delete process.env.ASKEDGAR_API_KEY;
  else process.env.ASKEDGAR_API_KEY = ORIGINAL_KEY;
});

describe('AskEdgar calculated conversion prices', () => {
  it('caches a result for 3 days', () => {
    expect(CONVERSION_PRICE_CACHE_SECONDS).toBe(3 * 24 * 60 * 60);
  });

  it('splits a price available today from a default scenario and drops an uncalculated row', () => {
    const parsed = parseConversionPrices(
      {
        has_more: true,
        results: [
          {
            derivative_type: 'convertible_debt',
            filed_at: '2026-01-15T00:00:00.000Z',
            calculated_conversion_price: 0.42,
            calculated_conversion_shares: 1000000.4,
            calculation_basis: 'current',
            calculation_note: '  80% of VWAP  ',
            prices_through: '2026-12-18',
            floor_price: 0.1,
            show_in_play: true,
          },
          {
            derivative_type: 'convertible_preferred',
            calculated_conversion_price: 0.05,
            calculated_conversion_shares: 500,
            calculation_basis: 'only on default',
            prices_through: '2026-12-18',
          },
          {
            derivative_type: 'warrant',
            calculation_basis: 'not calculated',
            calculated_conversion_price: null,
            calculated_conversion_shares: null,
          },
        ],
      },
      'MEDS'
    );
    expect(parsed.status).toBe('ok');
    if (parsed.status !== 'ok') return;
    expect(parsed.truncated).toBe(true);
    expect(parsed.current).toEqual([
      expect.objectContaining({
        derivativeType: 'convertible_debt',
        filedAt: '2026-01-15',
        price: 0.42,
        shares: 1000000,
        basis: 'current',
        note: '80% of VWAP',
        pricesThrough: '2026-12-18',
        floorPrice: 0.1,
        inPlay: true,
      }),
    ]);
    expect(parsed.scenarios).toHaveLength(1);
    expect(parsed.scenarios[0].basis).toBe('only on default');
    expect(parsed.current.reduce((sum, row) => sum + (row.shares ?? 0), 0)).not.toBe(
      (parsed.current[0].shares ?? 0) + (parsed.scenarios[0].shares ?? 0)
    );
  });

  it('treats an empty results list as none', () => {
    expect(parseConversionPrices({ results: [] }, 'MEDS')).toEqual({
      status: 'none',
      ticker: 'MEDS',
    });
  });

  it('refuses a body that is not a results list', () => {
    expect(() => parseConversionPrices({ ticker: 'MEDS' }, 'MEDS')).toThrow(/unexpected payload/);
  });

  it('does not call AskEdgar when no key is set', async () => {
    delete process.env.ASKEDGAR_API_KEY;
    const result = await fetchConversionPrices('MEDS');
    expect(result).toEqual({ status: 'unavailable', ticker: 'MEDS', reason: 'no_api_key' });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('requests the calculated fields and sends the API key', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce(
      jsonResponse(200, {
        results: [
          {
            derivative_type: 'convertible_debt',
            calculated_conversion_price: 1,
            calculated_conversion_shares: 10,
            calculation_basis: 'current',
          },
        ],
      })
    );
    const result = await fetchConversionPrices('meds');
    expect(result.status).toBe('ok');
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    const parsed = new URL(url as string);
    expect(parsed.origin + parsed.pathname).toBe(
      'https://eapi.askedgar.io/v1/dilution-data-advanced'
    );
    expect(parsed.searchParams.get('ticker')).toBe('MEDS');
    expect(parsed.searchParams.get('limit')).toBe('25');
    expect(parsed.searchParams.get('fields')?.split(',')).toEqual([...CONVERSION_PRICE_FIELDS]);
    expect(parsed.searchParams.get('fields')).toContain('calculation_basis');
    expect((init as RequestInit).headers).toMatchObject({ 'API-KEY': 'test-key' });
  });

  it('caches a hit so a repeat scan does not call AskEdgar again', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      jsonResponse(200, { results: [] })
    );
    await fetchConversionPrices('MEDS');
    await fetchConversionPrices('MEDS');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('does not cache a credit rejection or a company-cap rejection', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(jsonResponse(402, { error: 'insufficient_credits' }))
      .mockResolvedValueOnce(jsonResponse(429, { error: { code: 'advanced_company_limit' } }));
    expect(await fetchConversionPrices('MEDS')).toMatchObject({ status: 'unavailable', reason: 'credits' });
    resetConversionPriceCacheForTests();
    expect(await fetchConversionPrices('MEDS')).toMatchObject({
      status: 'unavailable',
      reason: 'company_limit',
    });
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});
