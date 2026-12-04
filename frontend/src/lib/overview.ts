import type { DatasetInfo, JobSummary, PaperSessionSummary, ReportSummary } from '../api/types'

/** Latest candle open time known to the dataset (max `last` across timeframes), as ISO string; null if none. */
export function lastCandleIso(d: DatasetInfo | null): string | null {
  if (!d) return null
  const lasts = Object.values(d.timeframes)
    .filter((c): c is NonNullable<typeof c> => !!c)
    .map((c) => c.last)
    .filter((s) => !Number.isNaN(Date.parse(s)))
  if (lasts.length === 0) return null
  return lasts.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a))
}

const byDateDesc = <T,>(get: (x: T) => string) => (a: T, b: T) => Date.parse(get(b)) - Date.parse(get(a))

export function recentReports(reports: readonly ReportSummary[], n = 5): ReportSummary[] {
  return [...reports].sort(byDateDesc((r) => r.created_at)).slice(0, n)
}

export function recentJobs(jobs: readonly JobSummary[], n = 5): JobSummary[] {
  return [...jobs].sort(byDateDesc((j) => j.created_at)).slice(0, n)
}

/** Sessions, most recently updated first. */
export function recentSessions(sessions: readonly PaperSessionSummary[], n = 5): PaperSessionSummary[] {
  return [...sessions].sort(byDateDesc((s) => s.updated_at)).slice(0, n)
}

/** The session to offer for "Resume": the most recently updated one that is still active. */
export function resumableSession(sessions: readonly PaperSessionSummary[]): PaperSessionSummary | null {
  return recentSessions(sessions.filter((s) => s.status === 'active'), 1)[0] ?? null
}

export function isRunning(j: Pick<JobSummary, 'status'>): boolean {
  return j.status === 'queued' || j.status === 'running'
}

/** Earliest first candle and latest last candle across timeframes (ISO strings), or null when unknown. */
export function coverageRange(d: DatasetInfo | null): { first: string; last: string } | null {
  if (!d) return null
  const cs = Object.values(d.timeframes).filter((c): c is NonNullable<typeof c> => !!c && !Number.isNaN(Date.parse(c.first)) && !Number.isNaN(Date.parse(c.last)))
  if (cs.length === 0) return null
  const first = cs.map((c) => c.first).reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a))
  const last = cs.map((c) => c.last).reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a))
  return { first, last }
}
