import { describe, expect, it } from 'vitest'
import type { Candle, Trade } from '../api/types'
import { exitShape, filterMarkers, MARKER_DOWN, MARKER_LABEL_MAX_BARS, MARKER_UP, markersForZoom, tradesToMarkers } from './chartMarkers'
import { toDrawdownSeries, toEquitySeries } from './equityData'

// Hand-written fixtures, not market data.
const candles: Candle[] = [100, 200, 300, 400].map((t) => ({ t, o: 1, h: 2, l: 0.5, c: 1.5, v: 1 }))
const trade = (over: Partial<Trade>): Trade => ({
  id: 1, side: 'long', lots: 0.1, qty_oz: 10, signal_t: 100, entry_t: 200, entry_price: 1,
  exit_t: 300, exit_price: 2, exit_reason: 'signal', stop_loss: null, take_profit: null,
  gross_pnl: 10, commission: 0, net_pnl: 10, return_pct: 1, bars_held: 1, ...over,
})

describe('tradesToMarkers', () => {
  it('maps a winning long to Buy arrow below bar and an exit circle above bar', () => {
    const m = tradesToMarkers([trade({})], candles)
    expect(m).toHaveLength(2)
    expect(m[0]).toMatchObject({ time: 200, position: 'belowBar', shape: 'arrowUp', text: 'Buy', color: MARKER_UP })
    expect(m[1]).toMatchObject({ time: 300, position: 'aboveBar', shape: 'circle', text: 'Exit', color: MARKER_UP })
  })
  it('maps a losing short stopped out to Sell arrow above bar and SL exit below bar', () => {
    const m = tradesToMarkers([trade({ side: 'short', net_pnl: -5, exit_reason: 'stop_loss' })], candles)
    expect(m[0]).toMatchObject({ position: 'aboveBar', shape: 'arrowDown', text: 'Sell', color: MARKER_DOWN })
    expect(m[1]).toMatchObject({ position: 'belowBar', text: 'SL', color: MARKER_DOWN, shape: 'square' })
  })
  it('uses larger entry arrows than exit markers and a distinct shape for losing exits', () => {
    const [entry, exit] = tradesToMarkers([trade({})], candles)
    expect(entry!.size).toBeGreaterThan(exit!.size!)
    expect(exitShape(-0.01)).toBe('square')
    expect(exitShape(0)).toBe('circle')
    expect(exitShape(5)).toBe('circle')
  })
  it('labels take profit and end of data exits', () => {
    expect(tradesToMarkers([trade({ exit_reason: 'take_profit' })], candles)[1]!.text).toBe('TP')
    expect(tradesToMarkers([trade({ exit_reason: 'end_of_data' })], candles)[1]!.text).toBe('End')
  })
  it('keeps labels when zoomed in and drops them (shrinking shapes) when zoomed out', () => {
    const ms = tradesToMarkers([trade({})], candles)
    expect(markersForZoom(ms, null)).toEqual(ms)
    expect(markersForZoom(ms, MARKER_LABEL_MAX_BARS)).toEqual(ms)
    const out = markersForZoom(ms, MARKER_LABEL_MAX_BARS + 1)
    expect(out.every((m) => m.text === undefined)).toBe(true)
    expect(out.map((m) => m.time)).toEqual(ms.map((m) => m.time))
    expect(out[0]!.size).toBeLessThan(ms[0]!.size!)
    expect(ms[0]!.text).toBe('Buy') // input not mutated
  })
  it('drops markers outside the loaded candle range', () => {
    const m = tradesToMarkers([trade({ entry_t: 50, exit_t: 300 })], candles)
    expect(m.map((x) => x.time)).toEqual([300])
    expect(tradesToMarkers([trade({ entry_t: 5000, exit_t: 6000 })], candles)).toEqual([])
  })
  it('returns markers sorted ascending by time', () => {
    const m = tradesToMarkers(
      [trade({ id: 2, entry_t: 300, exit_t: 400 }), trade({ id: 1, entry_t: 100, exit_t: 200 })],
      candles,
    )
    const times = m.map((x) => x.time as number)
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })
  it('handles empty inputs', () => {
    expect(tradesToMarkers([], candles)).toEqual([])
    expect(tradesToMarkers([trade({})], [])).toEqual([])
  })
})

describe('filterMarkers', () => {
  const ms = tradesToMarkers([trade({})], candles)
  it('keeps everything for all and nothing for none', () => {
    expect(filterMarkers(ms, 'all')).toEqual(ms)
    expect(filterMarkers(ms, 'none')).toEqual([])
  })
  it('keeps only entries or only exits without mutating the input', () => {
    expect(filterMarkers(ms, 'entries').map((m) => m.text)).toEqual(['Buy'])
    expect(filterMarkers(ms, 'exits').map((m) => m.text)).toEqual(['Exit'])
    expect(ms).toHaveLength(2)
  })
})

describe('equity series', () => {
  const pts = [
    { t: 100, equity: 10000, drawdown_pct: 0 },
    { t: 200, equity: 9900, drawdown_pct: -1 },
  ]
  it('maps equity and drawdown', () => {
    expect(toEquitySeries(pts)).toEqual([{ time: 100, value: 10000 }, { time: 200, value: 9900 }])
    expect(toDrawdownSeries(pts)).toEqual([{ time: 100, value: 0 }, { time: 200, value: -1 }])
  })
})
