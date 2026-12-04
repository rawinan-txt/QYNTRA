import type { PaperAccount, PaperExitReason, PaperStatus, Timeframe } from '../api/types'
import { DASH, formatPlainPct, formatUsd, type Tone } from './backtestFormat'
import { formatUtc } from './format'
import { timeframeSeconds } from './paperCandles'

export const PAPER_DISCLAIMER =
  'Simulated · historical replay. No live prices, no broker connection, no real orders or money. Simulated fills are idealised; paper results do not predict real trading results.'

export const PAPER_ASSUMPTIONS: string[] = [
  'BID-only history with a constant modelled spread (ASK = BID + spread).',
  'Fills always succeed at the modelled price: no liquidity limits or partial fills.',
  'Market and close orders fill at the next candle open (never at the price you saw).',
  'The intrabar path is unknown: if SL and TP are both touched in one candle, SL is assumed first; stop-out is evaluated after SL/TP.',
  'Margin is fixed at the entry price. No swap or financing.',
  'Market orders only (no pending limit/stop entry orders). One instrument.',
  'Commission is charged per lot per side; spread and slippage are already inside the fill prices.',
]

export const STATUS_LABEL: Record<PaperStatus, string> = {
  active: 'Active',
  finished: 'Finished',
  blown: 'Blown',
}

export const STATUS_TONE: Record<PaperStatus, 'up' | 'neutral' | 'down'> = {
  active: 'up',
  finished: 'neutral',
  blown: 'down',
}

export const EXIT_LABEL: Record<PaperExitReason, string> = {
  manual: 'Manual',
  stop_loss: 'Stop loss',
  take_profit: 'Take profit',
  stop_out: 'Stop-out',
  session_end: 'Session end',
}

/** "after close of the 2025-03-03 14:00 UTC candle". */
export function replayLabel(t: number): string {
  return `after close of the ${formatUtc(t)} candle`
}

/** Close time of the candle that opened at `t`. */
export function candleCloseTime(t: number, tf: Timeframe): number {
  return t + timeframeSeconds(tf)
}

export function formatMarginLevel(v: number | null): string {
  return v === null ? DASH : formatPlainPct(v, 1)
}

export type AccountWarning = { level: 'warn' | 'danger'; text: string }

/** Margin-call and blown warnings for the dashboard. */
export function accountWarnings(account: PaperAccount, status: PaperStatus): AccountWarning[] {
  const out: AccountWarning[] = []
  if (status === 'blown') {
    out.push({
      level: 'danger',
      text: 'Account blown: equity fell to the stop-out level and all positions were liquidated. Reset or delete the session to continue.',
    })
  }
  if (account.margin_call && status === 'active') {
    out.push({
      level: 'warn',
      text: `Margin call: margin level ${formatMarginLevel(account.margin_level_pct)} is below 100%. A stop-out liquidates all positions at the stop-out level.`,
    })
  }
  if (account.adjustments > 0) {
    out.push({
      level: 'warn',
      text: `Negative-balance protection restored ${formatUsd(account.adjustments)} (simulation never goes below zero).`,
    })
  }
  return out
}

export function pnlTone(v: number | null | undefined): Tone {
  if (v === null || v === undefined || v === 0) return 'neutral'
  return v > 0 ? 'up' : 'down'
}

export interface MarginState {
  /** Text label so the state never relies on colour alone. */
  label: string
  tone: 'neutral' | 'warn' | 'down'
}

/** Margin-level headline state for the account panel. Display only; the thresholds come from the backend flags. */
export function marginState(account: Pick<PaperAccount, 'margin_call' | 'margin_level_pct'>, status: PaperStatus): MarginState {
  if (status === 'blown') return { label: 'Stopped out', tone: 'down' }
  if (account.margin_call) return { label: 'Margin call', tone: 'warn' }
  if (account.margin_level_pct === null) return { label: 'No open positions', tone: 'neutral' }
  return { label: 'Within limits', tone: 'neutral' }
}

export type JournalFilter = 'all' | 'wins' | 'losses'
export type JournalOrder = 'newest' | 'oldest'

/** Journal rows: filter by outcome, then order by exit time (ties by id). Pure; never mutates the input. */
export function journalRows<T extends { id: number; exit_t: number; net_pnl: number }>(
  trades: readonly T[],
  filter: JournalFilter,
  order: JournalOrder,
): T[] {
  const keep = (t: T) => (filter === 'wins' ? t.net_pnl > 0 : filter === 'losses' ? t.net_pnl < 0 : true)
  const dir = order === 'newest' ? -1 : 1
  return trades.filter(keep).sort((a, b) => dir * (a.exit_t - b.exit_t || a.id - b.id))
}
