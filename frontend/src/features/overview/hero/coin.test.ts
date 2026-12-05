import { describe, expect, it } from 'vitest'
import { buildCoin, buildDust, coinProfile, COIN_STRIDE, DUST_STRIDE, dustCount, HALF_THICKNESS, prng } from './coinGeometry'
import { apply3, damp, dprFor, easeOutCubic, fitScale, mul3, perspective, pickQuality, rotX, rotY, spinAngle } from './coinMath'

const close = (a: number, b: number, eps = 1e-5) => expect(Math.abs(a - b)).toBeLessThan(eps)

describe('coin math', () => {
  it('rotations are orthonormal and compose', () => {
    const m = mul3(rotX(0.3), rotY(1.1))
    const v = apply3(m, [0.2, -0.5, 0.9])
    close(Math.hypot(...v), Math.hypot(0.2, -0.5, 0.9))
    // rotX(90°) turns the coin axis (+y) toward the camera (+z).
    const z = apply3(rotX(Math.PI / 2), [0, 1, 0])
    close(z[0], 0); close(z[1], 0); close(z[2], 1)
  })
  it('perspective maps the near/far planes to clip -1/+1', () => {
    const p = perspective(0.8, 1.5, 0.5, 20)
    const ndc = (z: number) => (p[10]! * z + p[14]!) / (p[11]! * z)
    close(ndc(-0.5), -1); close(ndc(-20), 1)
  })
  it('spin always moves forward and lingers on faces', () => {
    let prev = spinAngle(0)
    for (let t = 0.05; t < 60; t += 0.05) { const s = spinAngle(t); expect(s).toBeGreaterThan(prev); prev = s }
    const rate = (phi: number) => (spinAngle((phi + 0.5 + 1e-3) / 0.22) - spinAngle((phi + 0.5) / 0.22)) / (1e-3 / 0.22)
    expect(rate(0)).toBeLessThan(rate(Math.PI / 2)) // face-on slower than edge-on
  })
  it('damp is frame-rate independent', () => {
    let a = 0; for (let i = 0; i < 10; i++) a = damp(a, 1, 3, 0.01)
    close(a, damp(0, 1, 3, 0.1), 1e-6)
    expect(damp(0.4, 1, 3, 0)).toBe(0.4)
  })
  it('easing and fit are bounded', () => {
    expect(easeOutCubic(-1)).toBe(0); expect(easeOutCubic(2)).toBe(1)
    expect(fitScale(2, 0.45, 5.4)).toBeGreaterThan(fitScale(0.6, 0.45, 5.4)) // narrow stages shrink the coin
  })
  it('quality tier and DPR cap', () => {
    expect(pickQuality({ cores: 16, memoryGb: 16 })).toBe('high')
    expect(pickQuality({ cores: 4 })).toBe('low')
    expect(pickQuality({ memoryGb: 2 })).toBe('low')
    expect(pickQuality({ cores: 12, saveData: true })).toBe('low')
    expect(pickQuality({})).toBe('high')
    expect(dprFor('high', 3)).toBe(1.5); expect(dprFor('low', 3)).toBe(1); expect(dprFor('high', 0)).toBe(1)
  })
})

describe('coin geometry', () => {
  it('profile is closed: front centre to back centre through the edge', () => {
    const runs = coinProfile()
    const first = runs[0]![0]!, lastRun = runs[runs.length - 1]!, last = lastRun[lastRun.length - 1]!
    expect(first.r).toBe(0); expect(last.r).toBe(0)
    expect(first.y).toBeGreaterThan(0); close(last.y, -first.y)
    for (const run of runs) for (const p of run) { close(Math.hypot(p.nr, p.ny), 1); expect(Math.abs(p.y)).toBeLessThanOrEqual(HALF_THICKNESS + 1e-9) }
    // Consecutive runs meet (no cracks).
    for (let i = 1; i < runs.length; i++) {
      const a = runs[i - 1]![runs[i - 1]!.length - 1]!, b = runs[i]![0]!
      close(a.r, b.r); close(a.y, b.y)
    }
  })
  it('mesh is finite, bounded and indexable with 16-bit indices', () => {
    const { vertices, indices } = buildCoin(160)
    const n = vertices.length / COIN_STRIDE
    expect(Number.isInteger(n)).toBe(true)
    expect(n).toBeLessThan(65536)
    expect(indices.length % 3).toBe(0)
    for (const i of indices) expect(i).toBeLessThan(n)
    for (let i = 0; i < n; i++) {
      const o = i * COIN_STRIDE
      expect(Math.hypot(vertices[o]!, vertices[o + 2]!)).toBeLessThanOrEqual(1 + 1e-6)
      close(Math.hypot(vertices[o + 3]!, vertices[o + 4]!, vertices[o + 5]!), 1, 1e-4)
      expect([0, 1, 2]).toContain(vertices[o + 6])
    }
  })
  it('dust is deterministic, finite and outside the coin', () => {
    const { heads, trail } = dustCount('high')
    const d = buildDust(heads, trail, 11)
    expect(Array.from(buildDust(heads, trail, 11).slice(0, 70))).toEqual(Array.from(d.slice(0, 70)))
    const loose = Math.floor(heads * 0.16)
    expect(d.length / DUST_STRIDE).toBe((heads - loose) * trail + loose)
    for (let o = 0; o < d.length; o += DUST_STRIDE) {
      expect(d[o + 1]!).toBeGreaterThan(1.05) // orbit radius clears the coin
      expect(d[o + 3]!).toBeGreaterThan(0); expect(d[o + 3]!).toBeLessThan(0.3) // slow, deliberate motion
      expect(d[o + 6]!).toBeGreaterThanOrEqual(0); expect(d[o + 6]!).toBeLessThan(1)
      for (let k = 0; k < DUST_STRIDE; k++) expect(Number.isFinite(d[o + k]!)).toBe(true)
    }
    expect(dustCount('low').heads).toBeLessThan(heads)
  })
  it('prng is deterministic and in [0,1)', () => {
    const a = prng(1), b = prng(1)
    for (let i = 0; i < 50; i++) { const x = a(); expect(x).toBe(b()); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1) }
  })
})
