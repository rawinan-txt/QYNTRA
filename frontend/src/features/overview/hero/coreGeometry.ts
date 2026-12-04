/**
 * Geometry for the decorative "Market Intelligence Core" hero: a (2,3) torus-knot particle field plus a sparse
 * halo. Deterministic (seeded PRNG) and entirely abstract — it is not derived from any market data.
 * Layout per particle (7 floats): x, y, z, seed, hue (0..1 along the knot), size, alpha.
 */
export const STRIDE = 7

/** mulberry32: small deterministic PRNG. */
export function prng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Particle budget from canvas CSS area (more pixels, more points), clamped for low-power safety. */
export function particleCount(cssWidth: number, cssHeight: number): number {
  const area = Math.max(0, cssWidth) * Math.max(0, cssHeight)
  return Math.round(Math.min(10000, Math.max(3500, area / 45)))
}

/** Point on a (p,q) torus knot, radius ~1. */
function knot(t: number, p = 2, q = 3): [number, number, number] {
  const r = 0.62 + 0.26 * Math.cos(q * t)
  return [r * Math.cos(p * t), r * Math.sin(p * t), 0.26 * Math.sin(q * t)]
}

export function buildCore(count: number, seed = 7): Float32Array {
  const rnd = prng(seed)
  const n = Math.max(0, Math.floor(count))
  const halo = Math.floor(n * 0.12)
  const out = new Float32Array(n * STRIDE)
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE
    if (i < n - halo) {
      // Knot body: points scattered in a soft tube around the curve (gaussian-ish radius).
      const t = rnd() * Math.PI * 2
      const [x, y, z] = knot(t)
      const g = (rnd() + rnd() + rnd()) / 3 - 0.5 // roughly normal in [-0.5, 0.5]
      const rad = 0.16 * g * 2
      const ang = rnd() * Math.PI * 2
      out[o] = x + rad * Math.cos(ang)
      out[o + 1] = y + rad * Math.sin(ang)
      out[o + 2] = z + rad * Math.cos(ang * 1.7)
      out[o + 4] = t / (Math.PI * 2)
      out[o + 5] = 1.2 + rnd() * 1.6
      out[o + 6] = 0.35 + rnd() * 0.5
    } else {
      // Halo: a flattened ring of faint dust, slightly larger points for depth.
      const ang = rnd() * Math.PI * 2
      const rad = 1.05 + rnd() * 0.35
      out[o] = rad * Math.cos(ang)
      out[o + 1] = rad * Math.sin(ang)
      out[o + 2] = (rnd() - 0.5) * 0.18
      out[o + 4] = ang / (Math.PI * 2)
      out[o + 5] = 1.0 + rnd() * 2.6
      out[o + 6] = 0.12 + rnd() * 0.22
    }
    out[o + 3] = rnd()
  }
  return out
}
