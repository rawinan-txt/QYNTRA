import { describe, expect, it } from 'vitest'
import type { ReportSummary } from '../api/types'
import { headlineItems, reportDataRange, reportTitle } from './reports'

// Hand-written fixtures from the contract example, not market data.
const base: ReportSummary = {
  id: 'rj_184ee571', kind: 'optimize', created_at: '2026-12-03T17:00:00Z', symbol: 'XAUUSD', timeframe: 'H4',
  strategy_id: 'ema_cross', objective: 'sharpe', data_first: '2023-01-02T20:00:00Z', data_last: '2026-09-30T20:00:00Z',
  headline: { params: { fast: 15, slow: 20 }, test_sharpe: 1.083, test_return_pct: 12.3, holdout_reuse_count: 2, profitable_folds: null, total_folds: null, mean_test_sharpe: null },
  warnings: 2,
}

describe('report headline', () => {
  it('formats optimize headline numbers only at display time', () => {
    const items = headlineItems(base)
    expect(items.map((i) => i.label)).toEqual(['Params', 'Test Sharpe', 'Test return', 'Test reuse'])
    expect(items[0]!.value).toContain('fast')
    expect(items[1]!.value).toBe('1.08')
    expect(items[2]!.value).toBe('+12.30%')
    expect(items[3]!.value).toBe('2')
  })
  it('walk-forward: shows folds and mean test Sharpe, params vary by fold when null', () => {
    const wf: ReportSummary = { ...base, kind: 'walk_forward', headline: { params: null, test_sharpe: null, test_return_pct: null, holdout_reuse_count: null, profitable_folds: 4, total_folds: 6, mean_test_sharpe: 0.31 } }
    const items = headlineItems(wf)
    expect(items.map((i) => i.value)).toEqual(['varies by fold', '4 / 6', '0.31'])
  })
  it('renders dashes for missing values instead of inventing them', () => {
    const items = headlineItems({ ...base, headline: { ...base.headline, params: null, test_sharpe: null, test_return_pct: null, holdout_reuse_count: null } })
    expect(items.map((i) => i.value)).toEqual(['—', '—', '—'])
  })
  it('title and data range come from the summary', () => {
    expect(reportTitle(base)).toBe('Optimize · ema_cross · H4')
    expect(reportDataRange(base)).toBe('2023-01-02 → 2026-09-30')
  })
})
