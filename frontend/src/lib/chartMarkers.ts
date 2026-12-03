import type { SeriesMarker, UTCTimestamp } from 'lightweight-charts'
import type { Candle, Trade } from '../api/types'
import { EXIT_REASON_SHORT } from './backtestFormat'

export const MARKER_UP = '#26a69a'
export const MARKER_DOWN = '#ef5350'
export const MARKER_NEUTRAL = '#8a94a1'

/**
 * Map trades to chart markers.
 * Entries: long = up arrow below bar "Buy"; short = down arrow above bar "Sell".
 * Exits: small circle labelled with the exit reason, coloured by net P&L.
 * Markers whose time is not a loaded candle open are dropped. Output is sorted by time (required by the chart).
 */
export function tradesToMarkers(
  trades: readonly Trade[],
  candles: readonly Candle[],
): SeriesMarker<UTCTimestamp>[] {
  if (trades.length === 0 || candles.length === 0) return []
  const times = new Set(candles.map((c) => c.t))
  const out: SeriesMarker<UTCTimestamp>[] = []
  for (const t of trades) {
    const long = t.side === 'long'
    if (times.has(t.entry_t)) {
      out.push({
        id: `entry-${t.id}`,
        time: t.entry_t as UTCTimestamp,
        position: long ? 'belowBar' : 'aboveBar',
        shape: long ? 'arrowUp' : 'arrowDown',
        color: long ? MARKER_UP : MARKER_DOWN,
        text: long ? 'Buy' : 'Sell',
      })
    }
    if (times.has(t.exit_t)) {
      out.push({
        id: `exit-${t.id}`,
        time: t.exit_t as UTCTimestamp,
        position: long ? 'aboveBar' : 'belowBar',
        shape: 'circle',
        size: 0.6,
        color: t.net_pnl > 0 ? MARKER_UP : t.net_pnl < 0 ? MARKER_DOWN : MARKER_NEUTRAL,
        text: EXIT_REASON_SHORT[t.exit_reason] ?? 'Exit',
      })
    }
  }
  // Stable sort by time; original order (entry before exit) kept on ties.
  return out
    .map((m, i) => [m, i] as const)
    .sort(([a, ia], [b, ib]) => (a.time as number) - (b.time as number) || ia - ib)
    .map(([m]) => m)
}
