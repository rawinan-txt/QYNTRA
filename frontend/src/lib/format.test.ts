import { describe, expect, it } from 'vitest'
import {
  candleChange, direction, formatIsoUtc, formatPercent, formatPrice, formatSigned, formatUtc, lastChange,
} from './format'

// Test fixtures: hand-written candles, not market data.
describe('formatUtc', () => {
  it('formats epoch seconds as UTC', () => {
    expect(formatUtc(1764684000)).toBe('2025-12-02 14:00 UTC')
    expect(formatUtc(0)).toBe('1970-01-01 00:00 UTC')
  })
  it('formats ISO strings', () => {
    expect(formatIsoUtc('2026-12-03T13:55:12Z')).toBe('2026-12-03 13:55 UTC')
    expect(formatIsoUtc('garbage')).toBe('garbage')
  })
})

describe('price/percent formatting', () => {
  it('uses fixed decimals and grouping', () => {
    expect(formatPrice(4201.1)).toBe('4,201.10')
    expect(formatPrice(4201.115, 3)).toBe('4,201.115')
  })
  it('signs values', () => {
    expect(formatSigned(12.3)).toBe('+12.30')
    expect(formatSigned(-4)).toBe('-4.00')
    expect(formatSigned(0)).toBe('0.00')
    expect(formatPercent(0.289)).toBe('+0.29%')
    expect(formatPercent(-1.5)).toBe('-1.50%')
  })
})

describe('change computation', () => {
  it('candleChange is close vs open', () => {
    const c = candleChange({ o: 100, c: 101 })
    expect(c.abs).toBeCloseTo(1)
    expect(c.pct).toBeCloseTo(1)
    expect(candleChange({ o: 0, c: 1 }).pct).toBe(0)
  })
  it('lastChange is last close vs previous close', () => {
    const base = { o: 0, h: 0, l: 0, v: 0 }
    const ch = lastChange([{ ...base, t: 1, c: 200 }, { ...base, t: 2, c: 190 }])
    expect(ch?.abs).toBeCloseTo(-10)
    expect(ch?.pct).toBeCloseTo(-5)
    expect(lastChange([{ ...base, t: 1, c: 1 }])).toBeNull()
  })
  it('direction', () => {
    expect(direction(1)).toBe('up')
    expect(direction(-1)).toBe('down')
    expect(direction(0)).toBe('flat')
  })
})
