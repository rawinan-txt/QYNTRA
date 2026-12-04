import type { ReportSummary, ResearchKind, Timeframe } from '../api/types'
import { formatParams } from './researchFormat'
import { REPORT_KIND_LABEL } from './reports'

export type LibrarySort = 'newest' | 'oldest'

export interface LibraryFilters {
  query: string
  kind: ResearchKind | 'all'
  timeframe: Timeframe | 'all'
  strategy: string | 'all'
  sort: LibrarySort
}

export const DEFAULT_FILTERS: LibraryFilters = { query: '', kind: 'all', timeframe: 'all', strategy: 'all', sort: 'newest' }

/** Lower-cased searchable text of a report: id, kind, strategy, timeframe, objective and parameter values. */
export function searchText(r: ReportSummary): string {
  const params = r.headline.params ? formatParams(r.headline.params) : ''
  return [r.id, r.kind, REPORT_KIND_LABEL[r.kind], r.strategy_id, r.timeframe, r.objective, r.symbol, params].join(' ').toLowerCase()
}

/** Every whitespace-separated term must appear (AND). Empty query matches everything. */
export function matchesQuery(r: ReportSummary, query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return true
  const text = searchText(r)
  return terms.every((t) => text.includes(t))
}

export function sortReports(reports: readonly ReportSummary[], sort: LibrarySort): ReportSummary[] {
  const dir = sort === 'newest' ? -1 : 1
  return [...reports].sort((a, b) => {
    const d = Date.parse(a.created_at) - Date.parse(b.created_at)
    return (Number.isNaN(d) ? a.created_at.localeCompare(b.created_at) : d) * dir || a.id.localeCompare(b.id)
  })
}

export function filterReports(reports: readonly ReportSummary[], f: LibraryFilters): ReportSummary[] {
  const kept = reports.filter(
    (r) =>
      (f.kind === 'all' || r.kind === f.kind) &&
      (f.timeframe === 'all' || r.timeframe === f.timeframe) &&
      (f.strategy === 'all' || r.strategy_id === f.strategy) &&
      matchesQuery(r, f.query),
  )
  return sortReports(kept, f.sort)
}

export interface Facets {
  strategies: string[]
  timeframes: Timeframe[]
  kinds: ResearchKind[]
}

/** Filter options that actually exist in the saved reports. */
export function facetsOf(reports: readonly ReportSummary[]): Facets {
  const uniq = <T,>(xs: T[]) => Array.from(new Set(xs))
  return {
    strategies: uniq(reports.map((r) => r.strategy_id)).sort(),
    timeframes: uniq(reports.map((r) => r.timeframe)).sort(),
    kinds: uniq(reports.map((r) => r.kind)).sort(),
  }
}

export function isFiltered(f: LibraryFilters): boolean {
  return f.query.trim() !== '' || f.kind !== 'all' || f.timeframe !== 'all' || f.strategy !== 'all'
}
