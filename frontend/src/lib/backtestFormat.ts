import type { BacktestMetrics, ExitReason, Trade } from '../api/types'
import { formatInt, formatPercent, formatPrice } from './format'

export const DASH = '—'
export const DISCLAIMER = 'Historical simulation. Past performance does not guarantee future results.'

export type Tone = 'up' | 'down' | 'neutral'

export function toneOf(v: number | null | undefined): Tone {
  if (v === null || v === undefined || v === 0) return 'neutral'
  return v > 0 ? 'up' : 'down'
}

const bad = (v: number | null | undefined): v is null | undefined =>
  v === null || v === undefined || !Number.isFinite(v)

/** "$1,234.56"; negatives "-$12.30"; null/NaN -> "—". */
export function formatUsd(v: number | null | undefined, digits = 2): string {
  if (bad(v)) return DASH
  return `${v < 0 ? '-' : ''}$${formatPrice(Math.abs(v), digits)}`
}

/** Signed USD, e.g. "+$12.30". */
export function formatSignedUsd(v: number | null | undefined, digits = 2): string {
  if (bad(v)) return DASH
  return `${v > 0 ? '+' : v < 0 ? '-' : ''}$${formatPrice(Math.abs(v), digits)}`
}

/** Unsigned percent "42.86%"; null -> "—". */
export function formatPlainPct(v: number | null | undefined, digits = 2): string {
  if (bad(v)) return DASH
  return `${formatPrice(v, digits)}%`
}

export function formatSignedPct(v: number | null | undefined, digits = 2): string {
  if (bad(v)) return DASH
  return formatPercent(v, digits)
}

export function formatRatio(v: number | null | undefined, digits = 2): string {
  if (bad(v)) return DASH
  return formatPrice(v, digits)
}

export interface MetricCard {
  key: string
  label: string
  value: string
  tone: Tone
  hint?: string
}

export function buildMetricCards(m: BacktestMetrics): MetricCard[] {
  const cards: MetricCard[] = [
    { key: 'total_return', label: 'Total return', value: formatSignedPct(m.total_return_pct), tone: toneOf(m.total_return_pct) },
    { key: 'final_equity', label: 'Final equity', value: formatUsd(m.final_equity), tone: 'neutral', hint: `from ${formatUsd(m.initial_capital)}` },
    { key: 'net_profit', label: 'Net profit', value: formatSignedUsd(m.net_profit_usd), tone: toneOf(m.net_profit_usd) },
    { key: 'cagr', label: 'CAGR', value: formatSignedPct(m.cagr_pct), tone: toneOf(m.cagr_pct) },
    { key: 'sharpe', label: 'Sharpe ratio', value: formatRatio(m.sharpe_ratio), tone: 'neutral' },
    { key: 'max_dd', label: 'Max drawdown', value: formatSignedPct(m.max_drawdown_pct), tone: toneOf(m.max_drawdown_pct), hint: formatUsd(-Math.abs(m.max_drawdown_usd)) },
    { key: 'win_rate', label: 'Win rate', value: formatPlainPct(m.win_rate_pct), tone: 'neutral', hint: `${formatInt(m.winning_trades)}W / ${formatInt(m.losing_trades)}L` },
    { key: 'profit_factor', label: 'Profit factor', value: formatRatio(m.profit_factor), tone: 'neutral' },
    { key: 'trades', label: 'Trades', value: formatInt(m.total_trades), tone: 'neutral', hint: m.skipped_entries > 0 ? `${formatInt(m.skipped_entries)} skipped` : undefined },
    { key: 'avg_trade', label: 'Avg trade', value: formatSignedUsd(m.avg_trade_usd), tone: toneOf(m.avg_trade_usd) },
    { key: 'exposure', label: 'Exposure', value: formatPlainPct(m.exposure_pct), tone: 'neutral', hint: 'time in market' },
    { key: 'commission', label: 'Commission', value: formatUsd(m.total_commission_usd), tone: 'neutral', hint: 'total paid' },
  ]
  if ((m.capped_entries ?? 0) > 0) {
    cards.push({
      key: 'capped',
      label: 'Capped entries',
      value: formatInt(m.capped_entries),
      tone: 'neutral',
      hint: 'size limited by leverage / lots cap',
    })
  }
  return cards
}

/** Headline metrics shown large; everything else is secondary. */
export const HEADLINE_METRIC_KEYS = ['total_return', 'max_dd', 'sharpe', 'trades'] as const

/** Split cards into the four headline metrics (fixed order) and the rest (original order). Display only. */
export function splitMetricCards(cards: readonly MetricCard[]): { headline: MetricCard[]; secondary: MetricCard[] } {
  const headline = HEADLINE_METRIC_KEYS.map((k) => cards.find((c) => c.key === k)).filter((c): c is MetricCard => !!c)
  const secondary = cards.filter((c) => !(HEADLINE_METRIC_KEYS as readonly string[]).includes(c.key))
  return { headline, secondary }
}

export const EXIT_REASON_LABEL: Record<ExitReason, string> = {
  signal: 'Signal',
  stop_loss: 'Stop loss',
  take_profit: 'Take profit',
  end_of_data: 'End of data',
  stop_out: 'Stop-out',
}

/** Short label for chart markers. */
export const EXIT_REASON_SHORT: Record<ExitReason, string> = {
  signal: 'Exit',
  stop_loss: 'SL',
  take_profit: 'TP',
  end_of_data: 'End',
  stop_out: 'Stop-out',
}

export function exitReasonLabel(r: string): string {
  return EXIT_REASON_LABEL[r as ExitReason] ?? r
}

export type TradeSortKey =
  | 'entry_t'
  | 'exit_t'
  | 'side'
  | 'entry_price'
  | 'exit_price'
  | 'lots'
  | 'exit_reason'
  | 'net_pnl'
export type SortDir = 'asc' | 'desc'

/** Returns a new sorted array (stable; ties keep original order). */
export function sortTrades(trades: readonly Trade[], key: TradeSortKey, dir: SortDir): Trade[] {
  const sign = dir === 'asc' ? 1 : -1
  return trades
    .map((t, i) => [t, i] as const)
    .sort(([a, ia], [b, ib]) => {
      const av = a[key]
      const bv = b[key]
      const c = typeof av === 'string' ? av.localeCompare(bv as string) : (av as number) - (bv as number)
      return c !== 0 ? c * sign : ia - ib
    })
    .map(([t]) => t)
}
