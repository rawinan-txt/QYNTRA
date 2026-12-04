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

export interface LibrarySummary {
  total: number
  optimize: number
  walkForward: number
  withWarnings: number
  strategies: number
}

/** Counts shown above the saved-result list (all saved results, not the filtered view). */
export function librarySummary(reports: readonly ReportSummary[]): LibrarySummary {
  return {
    total: reports.length,
    optimize: reports.filter((r) => r.kind === 'optimize').length,
    walkForward: reports.filter((r) => r.kind === 'walk_forward').length,
    withWarnings: reports.filter((r) => r.warnings > 0).length,
    strategies: new Set(reports.map((r) => r.strategy_id)).size,
  }
}

export type FilterKey = 'query' | 'kind' | 'timeframe' | 'strategy'

/** The filters currently narrowing the list, as removable chips. `strategyName` maps an id to its display name. */
export function activeFilters(f: LibraryFilters, strategyName: (id: string) => string = (id) => id): { key: FilterKey; label: string }[] {
  const out: { key: FilterKey; label: string }[] = []
  if (f.query.trim() !== '') out.push({ key: 'query', label: `Search: ${f.query.trim()}` })
  if (f.kind !== 'all') out.push({ key: 'kind', label: `Kind: ${REPORT_KIND_LABEL[f.kind]}` })
  if (f.timeframe !== 'all') out.push({ key: 'timeframe', label: `Timeframe: ${f.timeframe}` })
  if (f.strategy !== 'all') out.push({ key: 'strategy', label: `Strategy: ${strategyName(f.strategy)}` })
  return out
}

/** Filters with one key reset to its default. */
export function withoutFilter(f: LibraryFilters, key: FilterKey): LibraryFilters {
  return { ...f, [key]: DEFAULT_FILTERS[key] }
}
