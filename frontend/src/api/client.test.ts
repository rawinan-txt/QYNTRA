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
