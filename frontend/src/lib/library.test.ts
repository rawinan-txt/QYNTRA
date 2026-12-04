import { describe, expect, it } from 'vitest'
import type { ReportSummary } from '../api/types'
import { activeFilters, DEFAULT_FILTERS, facetsOf, filterReports, isFiltered, librarySummary, matchesQuery, sortReports, withoutFilter } from './library'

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

describe('librarySummary / activeFilters', () => {
  it('counts saved results by kind, warnings and strategy', () => {
    const W = mk('w4', { warnings: 2 })
    expect(librarySummary([A, B, C, W])).toEqual({ total: 4, optimize: 3, walkForward: 1, withWarnings: 1, strategies: 2 })
    expect(librarySummary([])).toEqual({ total: 0, optimize: 0, walkForward: 0, withWarnings: 0, strategies: 0 })
  })
  it('lists active filters as chips and removes one at a time', () => {
    const f = { ...DEFAULT_FILTERS, query: ' ema ', kind: 'walk_forward' as const, strategy: 'sma_cross' }
    const chips = activeFilters(f, (id) => (id === 'sma_cross' ? 'SMA Crossover' : id))
    expect(chips).toEqual([
      { key: 'query', label: 'Search: ema' },
      { key: 'kind', label: 'Kind: Walk-forward' },
      { key: 'strategy', label: 'Strategy: SMA Crossover' },
    ])
    expect(activeFilters(DEFAULT_FILTERS)).toEqual([])
    expect(withoutFilter(f, 'kind').kind).toBe('all')
    expect(withoutFilter(f, 'kind').query).toBe(' ema ')
  })
})
