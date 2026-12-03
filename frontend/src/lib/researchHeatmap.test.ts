import { describe, expect, it } from 'vitest'
import type { Candidate, SegmentMetrics } from '../api/types'
import { aggregateHeatmap, cellKey, divergingColor, maxAbsOf, sortCandidates } from './researchHeatmap'

const seg = (over: Partial<SegmentMetrics> = {}): SegmentMetrics => ({
  bars: 100, first: '', last: '', final_equity: 1, total_return_pct: 1, annual_return_pct: 1, sharpe_ratio: 1,
  max_drawdown_pct: -1, total_trades: 10, win_rate_pct: 50, profit_factor: 1, exposure_pct: 1, stopped_out: false,
  ...over,
})
// Hand-written fixtures, not market data.
const cand = (params: Record<string, number>, over: Partial<Candidate> = {}): Candidate => ({
  params, train: seg(), validation: seg(), train_score: 0.5, validation_score: 0.2, train_eligible: true,
  validation_eligible: true, train_rank: 1, finalist: false, selected: false, ...over,
})

describe('aggregateHeatmap', () => {
  const cands = [
    cand({ a: 1, b: 10, c: 1 }, { train_score: 0.1 }),
    cand({ a: 1, b: 10, c: 2 }, { train_score: 0.9 }), // best over c for (1,10)
    cand({ a: 2, b: 10, c: 1 }, { train_score: -0.3 }),
    cand({ a: 2, b: 20, c: 1 }, { train_score: 0.7, train_eligible: false }), // ineligible -> null
    cand({ a: 1, b: 20, c: 1 }, { train_score: null }),
  ]
  it('aggregates by best score over unshown params and builds sorted axes', () => {
    const h = aggregateHeatmap(cands, 'a', 'b', 'train')
    expect(h.xs).toEqual([1, 2])
    expect(h.ys).toEqual([10, 20])
    expect(h.cells.get(cellKey(1, 10))).toMatchObject({ score: 0.9, count: 2, params: { a: 1, b: 10, c: 2 } })
    expect(h.cells.get(cellKey(2, 10))!.score).toBe(-0.3)
    expect(h.min).toBe(-0.3)
    expect(h.max).toBe(0.9)
    expect(maxAbsOf(h)).toBe(0.9)
  })
  it('gives null for ineligible and undefined scores but keeps the cell', () => {
    const h = aggregateHeatmap(cands, 'a', 'b', 'train')
    expect(h.cells.get(cellKey(2, 20))).toMatchObject({ score: null, count: 1 })
    expect(h.cells.get(cellKey(1, 20))!.score).toBeNull()
  })
  it('uses validation scores and eligibility when asked', () => {
    const h = aggregateHeatmap(
      [cand({ a: 1 }, { validation_score: 0.4 }), cand({ a: 2 }, { validation_score: 0.8, validation_eligible: false })],
      'a',
      null,
      'validation',
    )
    expect(h.ys).toEqual([null])
    expect(h.cells.get(cellKey(1, null))!.score).toBe(0.4)
    expect(h.cells.get(cellKey(2, null))!.score).toBeNull()
  })
  it('marks the cell containing the selected candidate and reports its params', () => {
    const h = aggregateHeatmap(
      [cand({ a: 1, b: 1 }, { train_score: 0.9 }), cand({ a: 1, b: 2 }, { train_score: 0.1, selected: true })],
      'a',
      null,
      'train',
    )
    const cell = h.cells.get(cellKey(1, null))!
    expect(cell.selected).toBe(true)
    expect(cell.params).toEqual({ a: 1, b: 2 })
  })
  it('handles empty input', () => {
    const h = aggregateHeatmap([], 'a', 'b', 'train')
    expect(h.xs).toEqual([])
    expect(h.min).toBeNull()
    expect(maxAbsOf(h)).toBe(0)
  })
})

describe('divergingColor', () => {
  it('is neutral at 0, teal-ish for positive, red-ish for negative, clamped', () => {
    expect(divergingColor(0, 1)).toBe('rgb(34, 42, 51)')
    expect(divergingColor(1, 1)).toBe('rgb(38, 166, 154)')
    expect(divergingColor(5, 1)).toBe('rgb(38, 166, 154)')
    expect(divergingColor(-1, 1)).toBe('rgb(239, 83, 80)')
    expect(divergingColor(1, 0)).toBe('rgb(34, 42, 51)')
  })
})

describe('sortCandidates', () => {
  const list = [
    cand({ a: 1 }, { train_rank: 2, train_score: 0.2 }),
    cand({ a: 2 }, { train_rank: null, train_score: null }),
    cand({ a: 3 }, { train_rank: 1, train_score: 0.9 }),
  ]
  it('sorts by rank asc with nulls last', () => {
    expect(sortCandidates(list, 'train_rank', 'asc').map((c) => c.params.a)).toEqual([3, 1, 2])
  })
  it('keeps nulls last when descending', () => {
    expect(sortCandidates(list, 'train_score', 'desc').map((c) => c.params.a)).toEqual([3, 1, 2])
    expect(sortCandidates(list, 'train_score', 'asc').map((c) => c.params.a)).toEqual([1, 3, 2])
  })
  it('does not mutate the input', () => {
    sortCandidates(list, 'train_rank', 'asc')
    expect(list.map((c) => c.params.a)).toEqual([1, 2, 3])
  })
})
