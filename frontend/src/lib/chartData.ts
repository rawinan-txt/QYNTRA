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
