import type { CandlestickData, UTCTimestamp } from 'lightweight-charts'
import type { Candle } from '../api/types'

/** Map API candles to lightweight-charts data. `t` is epoch seconds UTC, passed through unchanged. */
export function toChartData(candles: readonly Candle[]): CandlestickData<UTCTimestamp>[] {
  return candles.map((c) => ({
    time: c.t as UTCTimestamp,
    open: c.o,
    high: c.h,
    low: c.l,
    close: c.c,
  }))
}

/** Number of most recent bars shown by default after load / reset, per timeframe. */
export const DEFAULT_VISIBLE_BARS = { H1: 160, H4: 140, D1: 160 } as const

/** Minimum on-screen width per bar for the initial view. Narrower bars blend wicks into grey on phones. */
export const MIN_BAR_PX = 6

/** Initial number of visible bars: the timeframe default, reduced on narrow screens (never below 30). */
export function initialVisibleBars(defaultBars: number, widthPx: number): number {
  if (!widthPx || widthPx <= 0) return defaultBars
  return Math.max(30, Math.min(defaultBars, Math.floor(widthPx / MIN_BAR_PX)))
}
