import type { SeriesMarker, UTCTimestamp } from 'lightweight-charts'
import type { Candle, PaperPosition, PaperTrade } from '../api/types'
import { ENTRY_MARKER_SIZE, EXIT_MARKER_SIZE, exitShape, MARKER_DOWN, MARKER_NEUTRAL, MARKER_UP } from './chartMarkers'
import { THEME } from './theme'

const EXIT_TEXT: Record<PaperTrade['exit_reason'], string> = {
  manual: 'Exit',
  stop_loss: 'SL',
  take_profit: 'TP',
  stop_out: 'Stop-out',
  session_end: 'End',
}

/**
 * Entry/exit markers for closed trades plus entry markers for open positions.
 * Only candles that exist in `candles` (i.e. revealed) get a marker. Sorted ascending by time.
 */
export function paperMarkers(
  trades: readonly PaperTrade[],
  positions: readonly PaperPosition[],
  candles: readonly Candle[],
): SeriesMarker<UTCTimestamp>[] {
  const times = new Set(candles.map((c) => c.t))
  const out: SeriesMarker<UTCTimestamp>[] = []
  const entry = (id: string, t: number, long: boolean) => {
    if (!times.has(t)) return
    out.push({
      id,
      time: t as UTCTimestamp,
      position: long ? 'belowBar' : 'aboveBar',
      shape: long ? 'arrowUp' : 'arrowDown',
      size: ENTRY_MARKER_SIZE,
      color: long ? MARKER_UP : MARKER_DOWN,
      text: long ? 'Buy' : 'Sell',
    })
  }
  for (const tr of trades) {
    const long = tr.side === 'long'
    entry(`te-${tr.id}`, tr.entry_t, long)
    if (times.has(tr.exit_t)) {
      out.push({
        id: `tx-${tr.id}`,
        time: tr.exit_t as UTCTimestamp,
        position: long ? 'aboveBar' : 'belowBar',
        shape: exitShape(tr.net_pnl),
        size: EXIT_MARKER_SIZE,
        color: tr.net_pnl > 0 ? MARKER_UP : tr.net_pnl < 0 ? MARKER_DOWN : MARKER_NEUTRAL,
        text: EXIT_TEXT[tr.exit_reason] ?? 'Exit',
      })
    }
  }
  for (const p of positions) entry(`pe-${p.id}`, p.entry_t, p.side === 'long')
  return out
    .map((m, i) => [m, i] as const)
    .sort(([a, ia], [b, ib]) => (a.time as number) - (b.time as number) || ia - ib)
    .map(([m]) => m)
}

export interface PriceLineSpec {
  key: string
  price: number
  color: string
  title: string
  dashed: boolean
}

/** Entry, SL and TP price lines for open positions. */
export function positionPriceLines(positions: readonly PaperPosition[]): PriceLineSpec[] {
  const lines: PriceLineSpec[] = []
  for (const p of positions) {
    const tag = `#${p.id} ${p.side === 'long' ? 'Long' : 'Short'}`
    lines.push({ key: `e-${p.id}`, price: p.entry_price, color: THEME.primary, title: `${tag} entry`, dashed: false })
    if (p.stop_loss !== null) lines.push({ key: `s-${p.id}`, price: p.stop_loss, color: MARKER_DOWN, title: `${tag} SL`, dashed: true })
    if (p.take_profit !== null) lines.push({ key: `t-${p.id}`, price: p.take_profit, color: MARKER_UP, title: `${tag} TP`, dashed: true })
  }
  return lines
}
