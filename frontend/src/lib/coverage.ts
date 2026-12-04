import type { DatasetInfo } from '../api/types'
import { formatIsoDate } from './format'

export interface Coverage {
  first: string
  last: string
  side: string
  timezone: string
  provider: string
}

/** Overall data range across timeframes, taken from the API (never hardcoded). Null when no coverage is known. */
export function datasetCoverage(d: DatasetInfo | null): Coverage | null {
  if (!d) return null
  const covs = Object.values(d.timeframes).filter((c): c is NonNullable<typeof c> => !!c)
  if (covs.length === 0) return null
  const first = covs.map((c) => c.first).reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a))
  const last = covs.map((c) => c.last).reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a))
  return { first, last, side: d.price_side.toUpperCase(), timezone: d.timezone, provider: d.source.provider }
}

export function coverageLabel(c: Coverage | null): string {
  if (!c) return 'Data range unavailable'
  return `Data ${formatIsoDate(c.first)} → ${formatIsoDate(c.last)} · ${c.side} · ${c.timezone} · ${c.provider}`
}
