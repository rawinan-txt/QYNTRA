import type { SeriesMarker, UTCTimestamp } from 'lightweight-charts'
import type { Candle, Trade } from '../api/types'
import { EXIT_REASON_SHORT } from './backtestFormat'
import { THEME } from './theme'

export const MARKER_UP = THEME.up
export const MARKER_DOWN = THEME.down
export const MARKER_NEUTRAL = THEME.muted

/** Display-only marker filter: which of the trade markers are drawn. */
export type MarkerFilter = 'all' | 'entries' | 'exits' | 'none'

/** Filter markers by kind (ids are `entry-N` / `exit-N`). Pure; never changes the underlying trades. */
export function filterMarkers(
  markers: readonly SeriesMarker<UTCTimestamp>[],
  filter: MarkerFilter,
): SeriesMarker<UTCTimestamp>[] {
  if (filter === 'all') return [...markers]
  if (filter === 'none') return []
  const prefix = filter === 'entries' ? 'entry-' : 'exit-'
  return markers.filter((m) => (m.id ?? '').startsWith(prefix))
}
/** Marker size multipliers: entries are the primary event, exits secondary but still legible. */
export const ENTRY_MARKER_SIZE = 1.4
export const EXIT_MARKER_SIZE = 1

/** Winning exits are circles, losing exits are squares, so the outcome does not rely on colour alone. */
export function exitShape(netPnl: number): 'circle' | 'square' {
  return netPnl < 0 ? 'square' : 'circle'
}

/** Above this many visible bars, marker labels overlap into noise, so only the shapes are drawn. */
export const MARKER_LABEL_MAX_BARS = 250

/**
 * Declutter markers for the current zoom: when many bars are visible, drop the text labels and shrink the shapes.
 * Display only: the underlying trades and marker times are unchanged.
 */
export function markersForZoom(
  markers: readonly SeriesMarker<UTCTimestamp>[],
  visibleBars: number | null,
): SeriesMarker<UTCTimestamp>[] {
  if (visibleBars === null || visibleBars <= MARKER_LABEL_MAX_BARS) return [...markers]
  return markers.map((m) => ({ ...m, text: undefined, size: (m.size ?? 1) * 0.7 }))
}

/**
 * Map trades to chart markers.
 * Entries: long = up arrow below bar "Buy"; short = down arrow above bar "Sell".
 * Exits: circle (win/flat) or square (loss) labelled with the exit reason, coloured by net P&L.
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
        size: ENTRY_MARKER_SIZE,
        color: long ? MARKER_UP : MARKER_DOWN,
        text: long ? 'Buy' : 'Sell',
      })
    }
    if (times.has(t.exit_t)) {
      out.push({
        id: `exit-${t.id}`,
        time: t.exit_t as UTCTimestamp,
        position: long ? 'aboveBar' : 'belowBar',
        shape: exitShape(t.net_pnl),
        size: EXIT_MARKER_SIZE,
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
