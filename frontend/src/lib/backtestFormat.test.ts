import { describe, expect, it } from 'vitest'
import type { BacktestMetrics, Trade } from '../api/types'
import {
  buildMetricCards,
  DASH,
  exitReasonLabel,
  formatPlainPct,
  formatRatio,
  formatSignedPct,
  formatSignedUsd,
  formatUsd,
  sortTrades,
  splitMetricCards,
  toneOf,
} from './backtestFormat'

// Hand-written fixtures, not market data.
const metrics: BacktestMetrics = {
  initial_capital: 10000, final_equity: 11234.56, net_profit_usd: 1234.56, total_return_pct: 12.3456,
  cagr_pct: 3.1, sharpe_ratio: 0.82, max_drawdown_pct: -8.25, max_drawdown_usd: 912.4,
  total_trades: 42, winning_trades: 18, losing_trades: 24, win_rate_pct: 42.86, profit_factor: 1.35,
  avg_trade_usd: 29.39, avg_win_usd: 210.1, avg_loss_usd: -106.2, largest_win_usd: 640, largest_loss_usd: -300.5,
  total_commission_usd: 29.4, exposure_pct: 61.2, skipped_entries: 0, capped_entries: 0, stopped_out: false,
}

describe('formatters', () => {
  it('formats USD with sign handling and null as dash', () => {
    expect(formatUsd(1234.5)).toBe('$1,234.50')
    expect(formatUsd(-12.3)).toBe('-$12.30')
    expect(formatUsd(null)).toBe(DASH)
    expect(formatUsd(Number.NaN)).toBe(DASH)
    expect(formatSignedUsd(5)).toBe('+$5.00')
    expect(formatSignedUsd(-5)).toBe('-$5.00')
    expect(formatSignedUsd(0)).toBe('$0.00')
    expect(formatSignedUsd(undefined)).toBe(DASH)
  })
  it('formats percents and ratios', () => {
    expect(formatPlainPct(42.857)).toBe('42.86%')
    expect(formatPlainPct(null)).toBe(DASH)
    expect(formatSignedPct(12.3456)).toBe('+12.35%')
    expect(formatSignedPct(-8.25)).toBe('-8.25%')
    expect(formatSignedPct(null)).toBe(DASH)
    expect(formatRatio(1.349)).toBe('1.35')
    expect(formatRatio(null)).toBe(DASH)
  })
  it('tones', () => {
    expect(toneOf(1)).toBe('up')
    expect(toneOf(-1)).toBe('down')
    expect(toneOf(0)).toBe('neutral')
    expect(toneOf(null)).toBe('neutral')
  })
  it('labels exit reasons, falling back to the raw value', () => {
    expect(exitReasonLabel('stop_loss')).toBe('Stop loss')
    expect(exitReasonLabel('weird')).toBe('weird')
  })
})

describe('buildMetricCards', () => {
  it('builds all cards with formatted values', () => {
    const cards = Object.fromEntries(buildMetricCards(metrics).map((c) => [c.key, c]))
    expect(cards.total_return).toMatchObject({ value: '+12.35%', tone: 'up' })
    expect(cards.final_equity!.value).toBe('$11,234.56')
    expect(cards.max_dd).toMatchObject({ value: '-8.25%', tone: 'down', hint: '-$912.40' })
    expect(cards.win_rate).toMatchObject({ value: '42.86%', hint: '18W / 24L' })
    expect(cards.trades!.value).toBe('42')
    expect(cards.commission!.value).toBe('$29.40')
    expect(cards.exposure!.value).toBe('61.20%')
  })
  it('shows dashes for null metrics', () => {
    const cards = Object.fromEntries(
      buildMetricCards({
        ...metrics, cagr_pct: null, sharpe_ratio: null, win_rate_pct: null, profit_factor: null,
        avg_trade_usd: null, total_trades: 0, skipped_entries: 2,
      }).map((c) => [c.key, c]),
    )
    for (const k of ['cagr', 'sharpe', 'win_rate', 'profit_factor', 'avg_trade']) expect(cards[k]!.value).toBe(DASH)
    expect(cards.trades).toMatchObject({ value: '0', hint: '2 skipped' })
  })
})

describe('sortTrades', () => {
  const mk = (id: number, over: Partial<Trade>): Trade => ({
    id, side: 'long', lots: 0.1, qty_oz: 10, signal_t: null, entry_t: id * 100, entry_price: 1,
    exit_t: id * 100 + 50, exit_price: 2, exit_reason: 'signal', stop_loss: null, take_profit: null,
    gross_pnl: 0, commission: 0, net_pnl: 0, return_pct: 0, bars_held: 1, ...over,
  })
  const trades = [mk(1, { net_pnl: 5 }), mk(2, { net_pnl: -3, side: 'short' }), mk(3, { net_pnl: 5 })]
  it('sorts numerically both ways, stable on ties, without mutating', () => {
    expect(sortTrades(trades, 'net_pnl', 'desc').map((t) => t.id)).toEqual([1, 3, 2])
    expect(sortTrades(trades, 'net_pnl', 'asc').map((t) => t.id)).toEqual([2, 1, 3])
    expect(trades.map((t) => t.id)).toEqual([1, 2, 3])
  })
  it('sorts strings', () => {
    expect(sortTrades(trades, 'side', 'asc').map((t) => t.id)).toEqual([1, 3, 2])
  })
})

describe('splitMetricCards', () => {
  it('puts return, drawdown, Sharpe and trades first and keeps every other card', () => {
    const cards = buildMetricCards(metrics)
    const { headline, secondary } = splitMetricCards(cards)
    expect(headline.map((c) => c.key)).toEqual(['total_return', 'max_dd', 'sharpe', 'trades'])
    expect(secondary.map((c) => c.key)).not.toContain('total_return')
    expect(headline.length + secondary.length).toBe(cards.length)
  })
})
