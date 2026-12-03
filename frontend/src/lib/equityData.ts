import type { AreaData, UTCTimestamp } from 'lightweight-charts'
import type { EquityPoint } from '../api/types'

export function toEquitySeries(points: readonly EquityPoint[]): AreaData<UTCTimestamp>[] {
  return points.map((p) => ({ time: p.t as UTCTimestamp, value: p.equity }))
}

/** Drawdown values are <= 0 (percent). */
export function toDrawdownSeries(points: readonly EquityPoint[]): AreaData<UTCTimestamp>[] {
  return points.map((p) => ({ time: p.t as UTCTimestamp, value: p.drawdown_pct }))
}
