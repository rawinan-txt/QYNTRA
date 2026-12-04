import { describe, expect, it } from 'vitest'
import type { DatasetInfo, JobSummary, PaperSessionSummary } from '../api/types'
import { coverageRange, lastCandleIso, recentJobs, recentSessions, resumableSession } from './overview'

// Synthetic fixtures for tests only.
const ds = { timeframes: { 'H1': { count: 1, first: '2023-01-01T00:00:00Z', last: '2026-11-30T21:00:00Z' }, 'D1': { count: 1, first: '2023-01-01T00:00:00Z', last: '2026-11-30T00:00:00Z' } } } as unknown as DatasetInfo
const sess = (id: string, status: PaperSessionSummary['status'], updated_at: string) => ({ id, status, updated_at }) as PaperSessionSummary

describe('overview selectors', () => {
  it('finds the latest candle time across timeframes', () => {
    expect(lastCandleIso(ds)).toBe('2026-11-30T21:00:00Z')
    expect(lastCandleIso(null)).toBeNull()
    expect(lastCandleIso({ timeframes: {} } as unknown as DatasetInfo)).toBeNull()
  })
  it('orders recent sessions and picks the active one to resume', () => {
    const s = [sess('old', 'active', '2026-01-01T00:00:00Z'), sess('fin', 'finished', '2026-03-01T00:00:00Z'), sess('new', 'active', '2026-02-01T00:00:00Z')]
    expect(recentSessions(s, 2).map((x) => x.id)).toEqual(['fin', 'new'])
    expect(resumableSession(s)?.id).toBe('new')
    expect(resumableSession([sess('f', 'finished', '2026-01-01T00:00:00Z')])).toBeNull()
  })
  it('orders recent jobs', () => {
    const j = [{ id: 'a', created_at: '2026-01-01T00:00:00Z' }, { id: 'b', created_at: '2026-02-01T00:00:00Z' }] as JobSummary[]
    expect(recentJobs(j).map((x) => x.id)).toEqual(['b', 'a'])
  })
})

describe('coverageRange', () => {
  it('spans the earliest first and latest last candle', () => {
    const d = { timeframes: { H1: { count: 1, first: '2023-01-02T23:00:00Z', last: '2026-09-30T23:00:00Z' }, D1: { count: 1, first: '2023-01-02T00:00:00Z', last: '2026-09-30T00:00:00Z' } } } as unknown as DatasetInfo
    expect(coverageRange(d)).toEqual({ first: '2023-01-02T00:00:00Z', last: '2026-09-30T23:00:00Z' })
  })
  it('is null without usable timeframes', () => {
    expect(coverageRange(null)).toBeNull()
    expect(coverageRange({ timeframes: {} } as unknown as DatasetInfo)).toBeNull()
  })
})
