import { describe, expect, it } from 'vitest'
import type { OptimizeResult, SegmentMetrics, WalkForwardResult, Window } from '../api/types'
import { buildConclusions, regimeNote } from './researchConclusions'

// Hand-written fixtures, not market data.
const win = (change: number | null): Window => ({ start_index: 0, end_index: 1, bars: 10, first: '2023-01-01T00:00:00Z', last: '2023-02-01T00:00:00Z', underlying_change_pct: change })
const seg = (over: Partial<SegmentMetrics> = {}): SegmentMetrics => ({
  bars: 10, first: '2023-01-01T00:00:00Z', last: '2023-02-01T00:00:00Z', final_equity: 10000, total_return_pct: 5,
  annual_return_pct: 5, sharpe_ratio: 1, max_drawdown_pct: -3, total_trades: 10, win_rate_pct: 50, profit_factor: 1.2,
  exposure_pct: 40, stopped_out: false, ...over,
})
const optimize = (over: Partial<OptimizeResult> = {}): OptimizeResult =>
  ({
    kind: 'optimize',
    split: { train: win(10), validation: win(5), test: win(8), max_warmup_bars: 0 },
    selected: { params: { fast: 10 }, train_rank: 1, strategy: { id: 'x', params: { fast: 10 } } },
    comparison: { train: seg(), validation: seg(), test: seg() },
    degradation: { sharpe_retention_test: 0.9 },
    stability: { n_trials: 20, spearman_train_validation: 0.6, neighbor_stability: 0.9, pct_profitable_train: 50, pct_profitable_validation: 50, selected_train_rank: 1 },
    holdout_reuse_count: 0,
    warnings: [],
    ...over,
  }) as unknown as OptimizeResult

describe('regimeNote', () => {
  it('flags opposite signs and large gaps, not small ones', () => {
    expect(regimeNote(win(10), win(-5), 'train', 'test')?.key).toBe('regime')
    expect(regimeNote(win(5), win(30), 'train', 'test')?.key).toBe('regime')
    expect(regimeNote(win(5), win(12), 'train', 'test')).toBeNull()
    expect(regimeNote(win(null), win(12), 'train', 'test')).toBeNull()
  })
})

describe('optimize conclusions', () => {
  it('reports no selection without evaluating the test', () => {
    const c = buildConclusions(optimize({ selected: null }))
    expect(c[0]).toMatchObject({ key: 'no-selection', severity: 'warn' })
  })
  it('marks a drop out of sample as danger and uses cautious wording otherwise', () => {
    const bad = buildConclusions(optimize({ comparison: { train: seg(), validation: seg(), test: seg({ total_return_pct: -4 }) } }))
    expect(bad[0]).toMatchObject({ key: 'test-vs-train', severity: 'danger' })
    const ok = buildConclusions(optimize())
    expect(ok[0]).toMatchObject({ key: 'test-vs-train', severity: 'info' })
    expect(ok[0]!.text).toMatch(/does not show/)
    expect(JSON.stringify(ok)).not.toMatch(/profitable strategy/i)
  })
  it('adds stability warnings and a holdout-reuse note only when the backend did not', () => {
    const c = buildConclusions(optimize({ stability: { n_trials: 200, spearman_train_validation: 0.05, neighbor_stability: 0.2, pct_profitable_train: null, pct_profitable_validation: null, selected_train_rank: 1 }, holdout_reuse_count: 2 }))
    expect(c.map((x) => x.key)).toEqual(expect.arrayContaining(['rank-correlation', 'neighbour', 'trials', 'holdout-reuse']))
    const dup = buildConclusions(optimize({ holdout_reuse_count: 2, warnings: ['The holdout segment was reused 2 times'] }))
    expect(dup.map((x) => x.key)).not.toContain('holdout-reuse')
  })
})

describe('walk-forward conclusions', () => {
  const wf = (over: Partial<WalkForwardResult['aggregate']> = {}): WalkForwardResult =>
    ({
      kind: 'walk_forward',
      region: win(10),
      holdout: win(10),
      oos: { equity: [], metrics: seg() },
      aggregate: { mean_train_sharpe: 1, mean_test_sharpe: 0.5, profitable_folds: 4, total_folds: 5, walk_forward_efficiency: 0.8, distinct_param_sets: 2, param_ranges: {}, ...over },
      warnings: [],
    }) as unknown as WalkForwardResult
  it('summarises efficiency and out-of-sample result', () => {
    const c = buildConclusions(wf())
    expect(c.map((x) => x.key)).toEqual(['efficiency', 'oos'])
  })
  it('flags low efficiency, few profitable folds and unstable parameters', () => {
    const c = buildConclusions(wf({ walk_forward_efficiency: 0.1, profitable_folds: 1, distinct_param_sets: 5 }))
    expect(c.find((x) => x.key === 'efficiency')?.severity).toBe('danger')
    expect(c.map((x) => x.key)).toEqual(expect.arrayContaining(['folds', 'unstable']))
  })
})
