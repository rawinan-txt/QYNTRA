import { describe, expect, it } from 'vitest'
import type { OptimizeResult, ResearchResult, SegmentMetrics, WalkForwardResult } from '../api/types'
import {
  comparisonRows,
  deltaTone,
  foldBars,
  formatDelta,
  formatParams,
  formatRange,
  formatScore,
  formatWindow,
  researchHeadline,
  SEGMENTS,
  stabilityRows,
} from './researchFormat'
import { THEME } from './theme'

const seg = (over: Partial<SegmentMetrics> = {}): SegmentMetrics => ({
  bars: 3596, first: '2023-01-02T20:00:00Z', last: '2025-03-14T16:00:00Z', final_equity: 11250.4,
  total_return_pct: 12.504, annual_return_pct: 5.77, sharpe_ratio: 0.61, max_drawdown_pct: -18.2,
  total_trades: 64, win_rate_pct: 34.38, profit_factor: 1.21, exposure_pct: 96.1, stopped_out: false, ...over,
})
type Stab = Pick<OptimizeResult, 'stability' | 'degradation'>
const stab = (s: Partial<Stab['stability']> = {}, d: Partial<Stab['degradation']> = {}): Stab => ({
  stability: {
    n_trials: 97, spearman_train_validation: 0.12, pct_profitable_train: 41.2, pct_profitable_validation: 30.9,
    neighbor_stability: 0.64, selected_train_rank: 1, ...s,
  },
  degradation: {
    sharpe_val_minus_train: -0.49, sharpe_test_minus_train: -0.7, annual_return_val_minus_train: -3.1,
    annual_return_test_minus_train: -6.2, max_dd_test_minus_train: -4.4, sharpe_retention_test: 0.23, ...d,
  },
})

describe('formatting', () => {
  it('formats params, scores, ranges', () => {
    expect(formatParams({ fast: 10, slow: 60 })).toBe('fast=10, slow=60')
    expect(formatParams(null)).toBe('—')
    expect(formatParams({})).toBe('—')
    expect(formatScore(0.9123)).toBe('0.912')
    expect(formatScore(null)).toBe('—')
    expect(formatRange('2023-01-02T20:00:00Z', '2025-03-14T16:00:00Z')).toBe('2023-01-02 → 2025-03-14')
    expect(formatWindow({ first: '2023-01-02T20:00:00Z', last: '2025-03-14T16:00:00Z', bars: 3596 })).toBe(
      '2023-01-02 → 2025-03-14 (3,596 bars)',
    )
  })
  it('formats signed degradation and tones', () => {
    expect(formatDelta(-0.49, 'ratio')).toBe('-0.490')
    expect(formatDelta(0.2, 'ratio')).toBe('+0.200')
    expect(formatDelta(-3.1, 'pp')).toBe('-3.10%')
    expect(formatDelta(null, 'pp')).toBe('—')
    expect(deltaTone(-1)).toBe('down')
    expect(deltaTone(1)).toBe('up')
    expect(deltaTone(null)).toBe('neutral')
  })
})

describe('stabilityRows', () => {
  const byKey = (s: Stab) => Object.fromEntries(stabilityRows(s).map((r) => [r.key, r]))
  it('flags weak rank correlation, fragile neighbours, low retention and many trials', () => {
    const r = byKey(stab())
    expect(r.spearman).toMatchObject({ value: '0.12', tone: 'down' })
    expect(r.neighbor).toMatchObject({ value: '0.64', tone: 'neutral' })
    expect(r.retention).toMatchObject({ value: '0.23', tone: 'down' })
    expect(r.n_trials!.tone).toBe('neutral')
    expect(r.selected_rank!.value).toBe('#1')
    expect(byKey(stab({ n_trials: 500 })).n_trials!.tone).toBe('down')
    expect(byKey(stab({ neighbor_stability: 0.3 })).neighbor!.tone).toBe('down')
    expect(byKey(stab({ neighbor_stability: 0.9 })).neighbor!.tone).toBe('up')
  })
  it('handles nulls with dashes and explanatory notes', () => {
    const r = byKey(
      stab(
        { spearman_train_validation: null, neighbor_stability: null, selected_train_rank: null },
        { sharpe_retention_test: null },
      ),
    )
    expect(r.spearman).toMatchObject({ value: '—', tone: 'neutral' })
    expect(r.spearman!.note).toMatch(/at least 5/)
    expect(r.neighbor!.value).toBe('—')
    expect(r.retention!.value).toBe('—')
    expect(r.selected_rank!.value).toBe('—')
  })
})

describe('comparisonRows', () => {
  it('builds rows for three segments', () => {
    const rows = Object.fromEntries(
      comparisonRows(seg(), seg({ sharpe_ratio: 0.2 }), seg({ sharpe_ratio: null, stopped_out: true })).map((r) => [r.key, r]),
    )
    expect(rows.sharpe!.cells).toEqual(['0.61', '0.20', '—'])
    expect(rows.stop!.cells).toEqual(['no', 'no', 'YES'])
    expect(rows.trades!.cells[0]).toBe('64')
    expect(rows.dd!.cells[0]).toBe('-18.20%')
  })
  it('adds a buy & hold benchmark row when windows are given', () => {
    const w = { start_index: 0, end_index: 1, bars: 1, first: '', last: '', underlying_change_pct: 4.5 }
    const rows = Object.fromEntries(comparisonRows(seg(), seg(), null, [w, { ...w, underlying_change_pct: -2 }, null]).map((r) => [r.key, r]))
    expect(rows.benchmark!.cells).toEqual(['+4.50%', '-2.00%', '—'])
  })
  it('shows dashes when the test segment is absent (selected = null)', () => {
    const rows = Object.fromEntries(comparisonRows(seg(), seg(), null).map((r) => [r.key, r]))
    for (const row of Object.values(rows)) expect(row.cells[2]).toBe('—')
  })
})

describe('foldBars', () => {
  const f = (index: number, train: number | null, test: number | null, skipped = false) => ({
    index,
    skipped,
    train_metrics: train === null ? null : { total_return_pct: train },
    test_metrics: test === null ? null : { total_return_pct: test },
  })
  it('scales bars to the largest absolute return and keeps the sign in the value', () => {
    const bars = foldBars([f(0, 10, -20), f(1, 5, 20)])
    expect(bars[0]).toMatchObject({ train: 10, test: -20, trainWidth: 50, testWidth: 100 })
    expect(bars[1]!.testWidth).toBe(100)
  })
  it('handles skipped folds and all-zero input', () => {
    const bars = foldBars([f(0, null, null, true), f(1, 0, 0)])
    expect(bars[0]).toMatchObject({ skipped: true, train: null, test: null, trainWidth: 0, testWidth: 0 })
    expect(bars[1]!.testWidth).toBe(0)
    expect(foldBars([])).toEqual([])
  })
})

describe('SEGMENTS', () => {
  it('labels and colours the three segments from the chart series', () => {
    expect(SEGMENTS.train.label).toBe('In-sample (train)')
    expect(SEGMENTS.validation.label).toBe('Validation')
    expect(SEGMENTS.test.label).toBe('Out-of-sample (test)')
    expect([SEGMENTS.train.color, SEGMENTS.validation.color, SEGMENTS.test.color]).toEqual([THEME.series[0], THEME.series[1], THEME.series[2]])
  })
})

describe('researchHeadline', () => {
  const optimize = (over: Partial<OptimizeResult> = {}) =>
    ({
      kind: 'optimize',
      selected: { params: { fast: 10, slow: 60 }, train_rank: 2, strategy: { id: 'ema_cross', params: { fast: 10, slow: 60 } } },
      comparison: { train: seg({ sharpe_ratio: 1.2 }), validation: seg(), test: seg({ total_return_pct: -3.2, sharpe_ratio: -0.2 }) },
      degradation: stab().degradation,
      stability: stab().stability,
      ...over,
    }) as unknown as ResearchResult

  it('summarises an optimize result with the out-of-sample numbers first', () => {
    const h = researchHeadline(optimize())
    expect(h.title).toBe('Selected fast=10, slow=60')
    expect(h.items.map((i) => i.key)).toEqual(['test_return', 'test_sharpe', 'retention', 'trials'])
    expect(h.items[0]).toMatchObject({ value: '-3.20%', tone: 'down' })
    expect(h.items[1]!.hint).toBe('Train 1.20')
    expect(h.items[2]!.value).toBe('0.23')
  })

  it('does not invent a test number when the test segment was not evaluated', () => {
    const h = researchHeadline(optimize({ selected: null }))
    expect(h.title).toMatch(/not evaluated/)
    expect(h.items).toHaveLength(1)
    const h2 = researchHeadline(optimize({ comparison: { train: seg(), validation: seg(), test: null } }))
    expect(h2.items[0]!.value).toBe('—')
  })

  it('summarises walk-forward out-of-sample results', () => {
    const wf = {
      kind: 'walk_forward',
      aggregate: { total_folds: 5, profitable_folds: 3, walk_forward_efficiency: 0.4, mean_train_sharpe: 1, mean_test_sharpe: 0.2, distinct_param_sets: 4 },
      oos: { metrics: seg({ total_return_pct: 4.5, sharpe_ratio: 0.3 }) },
    } as unknown as WalkForwardResult
    const h = researchHeadline(wf)
    expect(h.title).toBe('Walk-forward, 5 folds, out-of-sample')
    expect(h.items.map((i) => i.key)).toEqual(['oos_return', 'oos_sharpe', 'efficiency', 'folds'])
    expect(h.items[3]!.value).toBe('3 / 5')
  })
})
