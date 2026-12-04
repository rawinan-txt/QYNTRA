import { describe, expect, it } from 'vitest'
import type { ReportSummary } from '../api/types'
import { DEFAULT_FILTERS, facetsOf, filterReports, isFiltered, matchesQuery, sortReports } from './library'

const head = { params: null, test_sharpe: null, test_return_pct: null, holdout_reuse_count: null, profitable_folds: null, total_folds: null, mean_test_sharpe: null }
// Synthetic metadata for tests only.
const mk = (id: string, over: Partial<ReportSummary> = {}): ReportSummary => ({
  id, kind: 'optimize', created_at: '2026-01-02T00:00:00Z', symbol: 'XAUUSD', timeframe: 'H1', strategy_id: 'sma_cross',
  objective: 'sharpe', data_first: '2023-01-01T00:00:00Z', data_last: '2026-01-01T00:00:00Z', headline: { ...head, params: { fast: 10, slow: 50 } }, warnings: 0, ...over,
})
const A = mk('a1', { created_at: '2026-01-01T00:00:00Z' })
const B = mk('b2', { kind: 'walk_forward', timeframe: 'H4', strategy_id: 'rsi_revert', created_at: '2026-03-01T00:00:00Z', headline: head })
const C = mk('c3', { timeframe: 'H4', created_at: '2026-02-01T00:00:00Z' })

describe('library filtering', () => {
  it('sorts by date', () => {
    expect(sortReports([A, B, C], 'newest').map((r) => r.id)).toEqual(['b2', 'c3', 'a1'])
    expect(sortReports([A, B, C], 'oldest').map((r) => r.id)).toEqual(['a1', 'c3', 'b2'])
  })
  it('searches id, strategy and params text with AND semantics', () => {
    expect(matchesQuery(A, 'sma')).toBe(true)
    expect(matchesQuery(A, 'fast=10')).toBe(true)
    expect(matchesQuery(A, 'sma rsi')).toBe(false)
    expect(matchesQuery(B, 'walk')).toBe(true)
    expect(matchesQuery(A, '  ')).toBe(true)
    expect(matchesQuery(A, 'A1')).toBe(true)
  })
  it('combines filters', () => {
    expect(filterReports([A, B, C], { ...DEFAULT_FILTERS, timeframe: 'H4' }).map((r) => r.id)).toEqual(['b2', 'c3'])
    expect(filterReports([A, B, C], { ...DEFAULT_FILTERS, kind: 'walk_forward' }).map((r) => r.id)).toEqual(['b2'])
    expect(filterReports([A, B, C], { ...DEFAULT_FILTERS, strategy: 'sma_cross', timeframe: 'H4' }).map((r) => r.id)).toEqual(['c3'])
    expect(filterReports([A, B, C], { ...DEFAULT_FILTERS, query: 'zzz' })).toEqual([])
  })
  it('derives facets and filtered flag', () => {
    expect(facetsOf([A, B, C])).toEqual({ strategies: ['rsi_revert', 'sma_cross'], timeframes: ['H1', 'H4'], kinds: ['optimize', 'walk_forward'] })
    expect(isFiltered(DEFAULT_FILTERS)).toBe(false)
    expect(isFiltered({ ...DEFAULT_FILTERS, query: 'x' })).toBe(true)
  })
})
