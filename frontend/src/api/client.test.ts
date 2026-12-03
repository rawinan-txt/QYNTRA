import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, isAbortError } from './client'

// Test fixtures only; responses are hand-written, not market data.
function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

describe('api.ohlc', () => {
  it('requests the contract URL and returns the parsed body', async () => {
    const body = { symbol: 'XAUUSD', timeframe: 'H4', count: 0, truncated: false, candles: [] }
    const fn = mockFetch(async () => json(body))
    const res = await api.ohlc('XAUUSD', 'H4', 5000)
    expect(res).toEqual(body)
    expect(fn.mock.calls[0]![0]).toBe('/api/v1/ohlc?symbol=XAUUSD&timeframe=H4&limit=5000')
  })

  it('parses the contract error shape', async () => {
    mockFetch(async () => json({ error: { code: 'NO_DATA', message: 'Not ingested' } }, 404))
    const err = await api.ohlc('XAUUSD', 'H1').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ code: 'NO_DATA', message: 'Not ingested', status: 404 })
  })

  it('falls back to UNKNOWN for non-contract error bodies', async () => {
    mockFetch(async () => new Response('<html>oops</html>', { status: 502 }))
    const err = await api.ohlc('XAUUSD', 'H1').catch((e: unknown) => e)
    expect(err).toMatchObject({ code: 'UNKNOWN', status: 502 })
  })

  it('maps network failures to a NETWORK error', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    const err = (await api.ohlc('XAUUSD', 'H1').catch((e: unknown) => e)) as ApiError
    expect(err.code).toBe('NETWORK')
    expect(err.isNetwork).toBe(true)
  })

  it('propagates aborts untouched so callers can ignore stale requests', async () => {
    mockFetch(async () => {
      throw new DOMException('aborted', 'AbortError')
    })
    const err = await api.ohlc('XAUUSD', 'H1').catch((e: unknown) => e)
    expect(isAbortError(err)).toBe(true)
  })
})

describe('other endpoints', () => {
  it('unwraps instruments', async () => {
    mockFetch(async () => json({ instruments: [{ symbol: 'XAUUSD' }] }))
    expect(await api.instruments()).toEqual([{ symbol: 'XAUUSD' }])
  })
  it('requests dataset by symbol', async () => {
    const fn = mockFetch(async () => json({ symbol: 'XAUUSD' }))
    await api.dataset('XAUUSD')
    expect(fn.mock.calls[0]![0]).toBe('/api/v1/datasets/XAUUSD')
  })
})

describe('backtesting endpoints', () => {
  const req = {
    symbol: 'XAUUSD',
    timeframe: 'H4',
    start: null,
    end: null,
    strategy: { id: 'ema_cross', params: { fast: 20, slow: 50 } },
    direction: 'both',
    initial_capital: 10000,
    sizing: { mode: 'fixed_lots', lots: 0.1, risk_percent: 1, percent: 100, max_leverage: 100 },
    costs: { spread: 0.3, slippage: 0.1, commission_per_lot: 3.5 },
    risk: { stop_loss: null, take_profit: null },
  } as const

  it('unwraps strategies from GET /strategies', async () => {
    const fn = mockFetch(async () => json({ strategies: [{ id: 'ema_cross' }] }))
    expect(await api.strategies()).toEqual([{ id: 'ema_cross' }])
    expect(fn.mock.calls[0]![0]).toBe('/api/v1/strategies')
  })

  it('POSTs the JSON body to /backtests and returns the parsed result', async () => {
    const fn = mockFetch(async () => json({ id: 'bt_1', trades: [] }))
    const res = await api.runBacktest(req)
    expect(res).toEqual({ id: 'bt_1', trades: [] })
    const [url, init] = fn.mock.calls[0]!
    expect(url).toBe('/api/v1/backtests')
    expect(init?.method).toBe('POST')
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    expect(JSON.parse(init?.body as string)).toEqual(req)
  })

  it.each(['INVALID_STRATEGY', 'INVALID_PARAMS', 'INSUFFICIENT_DATA'] as const)('maps %s errors', async (code) => {
    mockFetch(async () => json({ error: { code, message: `msg ${code}` } }, 400))
    const err = await api.runBacktest(req).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ code, message: `msg ${code}`, status: 400 })
  })

  it('maps network failure on POST and propagates aborts', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(await api.runBacktest(req).catch((e: unknown) => e)).toMatchObject({ code: 'NETWORK' })
    mockFetch(async () => {
      throw new DOMException('aborted', 'AbortError')
    })
    expect(isAbortError(await api.runBacktest(req).catch((e: unknown) => e))).toBe(true)
  })

  it('adds start/end to ohlc only when given', async () => {
    const fn = mockFetch(async () => json({ candles: [] }))
    await api.ohlc('XAUUSD', 'H4', 20000, undefined, { start: '2024-01-01T00:00:00Z', end: null })
    expect(fn.mock.calls[0]![0]).toBe(
      '/api/v1/ohlc?symbol=XAUUSD&timeframe=H4&limit=20000&start=2024-01-01T00%3A00%3A00Z',
    )
  })
})
