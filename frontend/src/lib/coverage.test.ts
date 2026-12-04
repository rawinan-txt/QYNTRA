import { describe, expect, it } from 'vitest'
import type { DatasetInfo } from '../api/types'
import { coverageLabel, datasetCoverage } from './coverage'

const info = {
  symbol: 'XAUUSD', price_side: 'bid', timezone: 'UTC',
  source: { provider: 'Dukascopy' },
  timeframes: {
    H1: { first: '2023-01-02T23:00:00Z', last: '2026-09-30T20:00:00Z', count: 1 },
    D1: { first: '2023-01-02T00:00:00Z', last: '2026-09-30T00:00:00Z', count: 1 },
  },
} as unknown as DatasetInfo

describe('datasetCoverage', () => {
  it('takes min first / max last across timeframes', () => {
    const c = datasetCoverage(info)!
    expect(c.first).toBe('2023-01-02T00:00:00Z')
    expect(c.last).toBe('2026-09-30T20:00:00Z')
    expect(coverageLabel(c)).toBe('Data 2023-01-02 → 2026-09-30 · BID · UTC · Dukascopy')
  })
  it('is null (and labelled unavailable) without data', () => {
    expect(datasetCoverage(null)).toBeNull()
    expect(datasetCoverage({ ...info, timeframes: {} })).toBeNull()
    expect(coverageLabel(null)).toBe('Data range unavailable')
  })
})
