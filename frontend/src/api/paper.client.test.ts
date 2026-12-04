import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, paperApi } from './client'

// Test fixtures only; responses are hand-written, not market data.
function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

const call = (fn: ReturnType<typeof mockFetch>, i = 0) => {
  const [url, init] = fn.mock.calls[i]!
  return { url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(init.body as string) : undefined }
}

describe('paperApi endpoints', () => {
  it('lists and unwraps sessions', async () => {
    const fn = mockFetch(async () => json({ sessions: [{ id: 'ps_1' }] }))
    expect(await paperApi.sessions()).toEqual([{ id: 'ps_1' }])
    expect(call(fn)).toMatchObject({ url: '/api/v1/paper/sessions', method: 'GET' })
  })
  it('creates a session with POST and unwraps it', async () => {
    const fn = mockFetch(async () => json({ session: { id: 'ps_1' } }, 201))
    expect(await paperApi.createSession({ start: '2025-03-03T00:00:00Z', timeframe: 'H1' })).toEqual({ id: 'ps_1' })
    expect(call(fn)).toEqual({
      url: '/api/v1/paper/sessions',
      method: 'POST',
      body: { start: '2025-03-03T00:00:00Z', timeframe: 'H1' },
    })
  })
  it('gets / deletes a session with an encoded id', async () => {
    const fn = mockFetch(async (_u, init) => json(init?.method === 'DELETE' ? { deleted: true } : { session: { id: 'a b' } }))
    await paperApi.session('a b')
    expect(await paperApi.deleteSession('a b')).toEqual({ deleted: true })
    expect(call(fn, 0).url).toBe('/api/v1/paper/sessions/a%20b')
    expect(call(fn, 1)).toMatchObject({ url: '/api/v1/paper/sessions/a%20b', method: 'DELETE' })
  })
  it('requests candles with limit and optional before_t', async () => {
    const fn = mockFetch(async () => json({ candles: [], cursor: {} }))
    await paperApi.candles('ps_1')
    await paperApi.candles('ps_1', 500, 1740960000)
    expect(call(fn, 0).url).toBe('/api/v1/paper/sessions/ps_1/candles?limit=1000')
    expect(call(fn, 1).url).toBe('/api/v1/paper/sessions/ps_1/candles?limit=500&before_t=1740960000')
  })
  it('advances with a steps body', async () => {
    const fn = mockFetch(async () => json({ candles: [], events: [], session: {} }))
    await paperApi.advance('ps_1', 4)
    expect(call(fn)).toEqual({ url: '/api/v1/paper/sessions/ps_1/advance', method: 'POST', body: { steps: 4 } })
  })
  it('places and cancels orders', async () => {
    const fn = mockFetch(async () => json({ order: { id: 7 }, session: {} }, 201))
    await paperApi.placeOrder('ps_1', { side: 'buy', lots: 0.1, stop_loss: 2800, take_profit: null })
    await paperApi.cancelOrder('ps_1', 7)
    expect(call(fn, 0)).toEqual({
      url: '/api/v1/paper/sessions/ps_1/orders',
      method: 'POST',
      body: { side: 'buy', lots: 0.1, stop_loss: 2800, take_profit: null },
    })
    expect(call(fn, 1)).toMatchObject({ url: '/api/v1/paper/sessions/ps_1/orders/7', method: 'DELETE' })
  })
  it('closes a position and modifies SL/TP with PATCH', async () => {
    const fn = mockFetch(async () => json({ order: {}, position: {}, session: {} }))
    await paperApi.closePosition('ps_1', 3)
    await paperApi.modifyPosition('ps_1', 3, { stop_loss: null, take_profit: 2900 })
    expect(call(fn, 0)).toMatchObject({ url: '/api/v1/paper/sessions/ps_1/positions/3/close', method: 'POST' })
    expect(call(fn, 1)).toEqual({
      url: '/api/v1/paper/sessions/ps_1/positions/3',
      method: 'PATCH',
      body: { stop_loss: null, take_profit: 2900 },
    })
  })
  it('reads trades, events, equity and PATCHes trade notes', async () => {
    const fn = mockFetch(async (url, init) => {
      if (init?.method === 'PATCH') return json({ trade: { id: 1, notes: 'n' } })
      if (url.includes('/trades')) return json({ trades: [{ id: 1 }] })
      if (url.includes('/events')) return json({ events: [] })
      return json({ points: [{ t: 1, balance: 1, equity: 1 }] })
    })
    expect(await paperApi.trades('ps_1')).toEqual([{ id: 1 }])
    expect(await paperApi.events('ps_1', 50)).toEqual([])
    expect(await paperApi.equity('ps_1')).toHaveLength(1)
    expect(await paperApi.updateTradeNotes('ps_1', 1, 'n')).toEqual({ id: 1, notes: 'n' })
    expect(call(fn, 1).url).toBe('/api/v1/paper/sessions/ps_1/events?limit=50')
    expect(call(fn, 3)).toEqual({ url: '/api/v1/paper/sessions/ps_1/trades/1', method: 'PATCH', body: { notes: 'n' } })
  })
  it('finishes and resets (unwrapping reset)', async () => {
    const fn = mockFetch(async () => json({ session: { id: 'ps_1' }, events: [] }))
    expect(await paperApi.finish('ps_1')).toEqual({ session: { id: 'ps_1' }, events: [] })
    expect(await paperApi.reset('ps_1')).toEqual({ id: 'ps_1' })
    expect(call(fn, 0)).toMatchObject({ url: '/api/v1/paper/sessions/ps_1/finish', method: 'POST' })
    expect(call(fn, 1)).toMatchObject({ url: '/api/v1/paper/sessions/ps_1/reset', method: 'POST' })
  })
})

describe('paper error mapping', () => {
  it.each([
    ['SESSION_NOT_FOUND', 404],
    ['ORDER_NOT_FOUND', 404],
    ['POSITION_NOT_FOUND', 404],
    ['TRADE_NOT_FOUND', 404],
    ['SESSION_NOT_ACTIVE', 409],
    ['END_OF_DATA', 409],
    ['LIMIT_REACHED', 409],
    ['INVALID_ORDER', 400],
  ] as const)('maps %s', async (code, status) => {
    mockFetch(async () => json({ error: { code, message: `m ${code}` } }, status))
    const err = await paperApi.advance('ps_1').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ code, message: `m ${code}`, status })
  })
  it('maps network failures', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(await paperApi.sessions().catch((e: unknown) => e)).toMatchObject({ code: 'NETWORK' })
  })
})

describe('no-leak rule: paper layer never requests /ohlc', () => {
  it('no paper endpoint touches /ohlc', async () => {
    const fn = mockFetch(async () =>
      json({ sessions: [], session: {}, candles: [], cursor: {}, events: [], order: {}, position: {}, trades: [], trade: {}, points: [], deleted: true }),
    )
    await paperApi.sessions()
    await paperApi.createSession({ start: 'x' })
    await paperApi.session('a')
    await paperApi.deleteSession('a')
    await paperApi.candles('a')
    await paperApi.advance('a')
    await paperApi.placeOrder('a', { side: 'sell', lots: 1 })
    await paperApi.cancelOrder('a', 1)
    await paperApi.closePosition('a', 1)
    await paperApi.modifyPosition('a', 1, {})
    await paperApi.trades('a')
    await paperApi.updateTradeNotes('a', 1, '')
    await paperApi.events('a')
    await paperApi.equity('a')
    await paperApi.finish('a')
    await paperApi.reset('a')
    expect(fn.mock.calls.length).toBe(16)
    for (const [url] of fn.mock.calls) {
      expect(url).toContain('/api/v1/paper/')
      expect(url).not.toContain('/ohlc')
    }
  })

  it('paper source files do not reference /ohlc, api.ohlc or the terminal market-data hook', () => {
    const files = import.meta.glob(['../features/paper/**/*.{ts,tsx}', '../lib/paper*.ts', '!../lib/paper*.test.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>
    expect(Object.keys(files).length).toBeGreaterThan(8)
    for (const [path, src] of Object.entries(files)) {
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      expect(code, path).not.toMatch(/api\.ohlc|\/ohlc|useMarketData/)
    }
  })
})
