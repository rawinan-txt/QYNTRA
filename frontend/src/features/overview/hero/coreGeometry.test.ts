import { describe, expect, it } from 'vitest'
import { buildCore, particleCount, prng, STRIDE } from './coreGeometry'

describe('hero geometry', () => {
  it('prng is deterministic and in [0,1)', () => {
    const a = prng(1), b = prng(1)
    for (let i = 0; i < 100; i++) { const x = a(); expect(x).toBe(b()); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1) }
  })
  it('particle budget is clamped', () => {
    expect(particleCount(0, 0)).toBe(3500)
    expect(particleCount(10000, 10000)).toBe(10000)
    expect(particleCount(700, 400)).toBe(6222)
  })
  it('builds a deterministic, bounded, finite field', () => {
    const raw = buildCore(3000, 7)
    const f = (k: number) => raw[k] ?? Number.NaN
    expect(raw.length).toBe(3000 * STRIDE)
    expect(Array.from(buildCore(3000, 7).slice(0, 50))).toEqual(Array.from(raw.slice(0, 50)))
    for (let i = 0; i < 3000; i++) {
      const o = i * STRIDE
      const r = Math.hypot(f(o), f(o + 1), f(o + 2))
      expect(Number.isFinite(r)).toBe(true)
      expect(r).toBeLessThan(1.6)
      expect(f(o + 3)).toBeGreaterThanOrEqual(0); expect(f(o + 3)).toBeLessThan(1)
      expect(f(o + 4)).toBeGreaterThanOrEqual(0); expect(f(o + 4)).toBeLessThanOrEqual(1)
      expect(f(o + 5)).toBeGreaterThan(0); expect(f(o + 6)).toBeGreaterThan(0); expect(f(o + 6)).toBeLessThanOrEqual(1)
    }
  })
  it('handles empty and fractional counts', () => {
    expect(buildCore(0).length).toBe(0)
    expect(buildCore(10.9).length).toBe(10 * STRIDE)
  })
})
