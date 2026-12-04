import { describe, expect, it } from 'vitest'
import type { ReportSummary } from '../api/types'
import { previewMetrics, resultTitle, warningNotes } from './libraryPreview'

const head = { params: null, test_sharpe: null, test_return_pct: null, holdout_reuse_count: null, profitable_folds: null, total_folds: null, mean_test_sharpe: null }
// Synthetic metadata for tests only.
const mk = (over: Partial<ReportSummary> = {}, headline: Partial<ReportSummary['headline']> = {}): ReportSummary => ({
  id: 'r1', kind: 'optimize', created_at: '2026-03-04T10:30:00Z', symbol: 'XAUUSD', timeframe: 'H4', strategy_id: 'ema_cross',
  objective: 'sharpe_ratio', data_first: '2023-01-01T00:00:00Z', data_last: '2026-01-01T00:00:00Z',
  headline: { ...head, ...headline }, warnings: 0, ...over,
})
const STRATS = [{ id: 'ema_cross', name: 'EMA Crossover' }]

describe('resultTitle', () => {
  it('leads with the human strategy name, kind and timeframe', () => {
    const t = resultTitle(mk(), STRATS)
    expect(t.title).toBe('EMA Crossover · Optimize · H4')
    expect(t.subtitle).toBe('2026-03-04 10:30 UTC · objective sharpe ratio')
  })
  it('falls back to a tidy id when strategies are unavailable', () => {
    expect(resultTitle(mk({ strategy_id: 'rsi_reversion', kind: 'walk_forward' }), null).title).toBe('Rsi reversion · Walk-forward · H4')
  })
})

describe('previewMetrics', () => {
  it('optimize: test return and Sharpe with sign tone, reuse count when present', () => {
    const m = previewMetrics(mk({}, { test_return_pct: -2.5, test_sharpe: 0.4, holdout_reuse_count: 2 }))
    expect(m.map((x) => x.key)).toEqual(['test_return', 'test_sharpe', 'reuse'])
    expect(m[0]).toMatchObject({ value: '-2.50%', tone: 'down' })
    expect(m[1]!.tone).toBe('up')
  })
  it('shows dashes for absent numbers instead of inventing them', () => {
    const m = previewMetrics(mk({}, {}))
    expect(m.map((x) => x.key)).toEqual(['test_return', 'test_sharpe'])
    expect(m[0]!.value).toBe('—')
  })
  it('walk-forward: folds and mean test Sharpe', () => {
    const m = previewMetrics(mk({ kind: 'walk_forward' }, { profitable_folds: 3, total_folds: 5, mean_test_sharpe: 0.2 }))
    expect(m.map((x) => x.value)).toEqual(['3 / 5', '0.20'])
  })
})

describe('warningNotes', () => {
  it('has no notes for a clean result', () => {
    expect(warningNotes(mk({}, { test_sharpe: 0.5, holdout_reuse_count: 0 }))).toEqual([])
  })
  it('explains the warning count without inventing individual warnings', () => {
    const n = warningNotes(mk({ warnings: 1 }))
    expect(n).toHaveLength(1)
    expect(n[0]!.title).toBe('1 warning recorded')
    expect(n[0]!.text).toMatch(/Open the result/)
    expect(warningNotes(mk({ warnings: 3 }))[0]!.title).toBe('3 warnings recorded')
  })
  it('explains holdout reuse', () => {
    const n = warningNotes(mk({}, { holdout_reuse_count: 3, test_sharpe: 1 }))
    expect(n.map((x) => x.key)).toEqual(['holdout-reuse'])
    expect(n[0]!.text).toMatch(/3 earlier experiments/)
    expect(warningNotes(mk({}, { holdout_reuse_count: 1, test_sharpe: 1 }))[0]!.text).toMatch(/1 earlier experiment\b/)
  })
  it('flags a non-positive test Sharpe on optimize only', () => {
    expect(warningNotes(mk({}, { test_sharpe: -0.1 })).map((x) => x.key)).toEqual(['test-sharpe'])
    expect(warningNotes(mk({ kind: 'walk_forward' }, { test_sharpe: -0.1 }))).toEqual([])
  })
  it('flags walk-forward with fewer than half the folds profitable', () => {
    expect(warningNotes(mk({ kind: 'walk_forward' }, { profitable_folds: 2, total_folds: 5 })).map((x) => x.key)).toEqual(['few-folds'])
    expect(warningNotes(mk({ kind: 'walk_forward' }, { profitable_folds: 3, total_folds: 6 }))).toEqual([])
  })
})
