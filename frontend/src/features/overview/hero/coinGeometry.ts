/**
 * Geometry for the Golden Particle Core hero: an original coin built as a lathe (surface of revolution) and a
 * deterministic gold-dust orbit. Entirely decorative: nothing here is derived from market data.
 *
 * Coin space: axis along +y, radius 1. The profile has a recessed field, a raised rim with an inner wall, an
 * elliptical outer bevel and a straight edge, mirrored for the back. Fine engraving (emblem, beads, dial ticks,
 * edge reeding) is added per pixel in the shader, so the mesh stays small.
 */

/** Per coin vertex: x, y, z, nx, ny, nz, part (0 = front face, 1 = edge and bevels, 2 = back face). */
export const COIN_STRIDE = 7
/** Per dust point: base angle, orbit radius, height, angular speed, size, seed, trail position (0 = head). */
export const DUST_STRIDE = 7

export const FIELD_RADIUS = 0.84
export const HALF_THICKNESS = 0.082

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

type ProfilePoint = { r: number; y: number; nr: number; ny: number; part: number }
/** A run of profile points that share smooth normals; runs meet at hard creases. */
type Run = ProfilePoint[]

/** Half profile (front), from the centre outwards and down to the equator of the edge. */
function frontRuns(): Run[] {
  const field = 0.06, rimTop = HALF_THICKNESS, rimIn = 0.865, rimOut = 0.95, edgeTop = 0.05
  const runs: Run[] = []
  // Recessed field (flat, normal up). Several rings so interpolation stays well conditioned.
  runs.push([0, 0.3, 0.6, FIELD_RADIUS].map((r) => ({ r, y: field, nr: 0, ny: 1, part: 0 })))
  // Inner wall of the raised rim (sloped, catches light as a thin bright line).
  const wr = rimIn - FIELD_RADIUS, wy = rimTop - field, wl = Math.hypot(wr, wy)
  runs.push([{ r: FIELD_RADIUS, y: field }, { r: rimIn, y: rimTop }].map((p) => ({ ...p, nr: -wy / wl, ny: wr / wl, part: 0 })))
  // Flat rim top.
  runs.push([rimIn, rimOut].map((r) => ({ r, y: rimTop, nr: 0, ny: 1, part: 0 })))
  // Elliptical bevel from rim top to the edge, smooth normals.
  const rx = 1 - rimOut, ry = rimTop - edgeTop, bevel: Run = []
  for (let i = 0; i <= 8; i++) {
    const th = (Math.PI / 2) * (1 - i / 8)
    const nr = Math.cos(th) / rx, ny = Math.sin(th) / ry, l = Math.hypot(nr, ny)
    bevel.push({ r: rimOut + rx * Math.cos(th), y: edgeTop + ry * Math.sin(th), nr: nr / l, ny: ny / l, part: 1 })
  }
  runs.push(bevel)
  // Straight edge down to the equator.
  runs.push([edgeTop, 0].map((y) => ({ r: 1, y, nr: 1, ny: 0, part: 1 })))
  return runs
}

/** Full profile: front runs, then the mirrored back runs (edge continues to the back field). */
export function coinProfile(): Run[] {
  const front = frontRuns()
  const back = front.map((run) => run.map((p) => ({ ...p, y: -p.y, ny: -p.ny, part: p.part === 0 ? 2 : p.part })).reverse()).reverse()
  return [...front, ...back]
}

export interface CoinMesh { vertices: Float32Array; indices: Uint16Array }

/** Revolve the profile around +y. `segments` angular steps (seam duplicated so the mesh closes cleanly). */
export function buildCoin(segments = 160): CoinMesh {
  const seg = Math.max(8, Math.floor(segments))
  const runs = coinProfile()
  const verts: number[] = []
  const idx: number[] = []
  let base = 0
  for (const run of runs) {
    const ring = seg + 1
    for (const p of run) {
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a)
        verts.push(p.r * c, p.y, p.r * sn, p.nr * c, p.ny, p.nr * sn, p.part)
      }
    }
    for (let i = 0; i < run.length - 1; i++) {
      for (let s = 0; s < seg; s++) {
        const a = base + i * ring + s, b = a + ring
        idx.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
    base += run.length * ring
  }
  if (base > 65535) throw new Error('coin mesh exceeds 16-bit indices')
  return { vertices: new Float32Array(verts), indices: new Uint16Array(idx) }
}

/** Dust budget per quality tier (heads; each orbit particle also draws `trail` fading copies). */
export function dustCount(quality: 'high' | 'low'): { heads: number; trail: number } {
  return quality === 'high' ? { heads: 640, trail: 6 } : { heads: 340, trail: 4 }
}

/**
 * Gold dust: most particles orbit in a thin ring just outside the coin (with short trails), a few drift
 * loosely farther out (no trail). Deterministic for a given seed.
 */
export function buildDust(heads: number, trail: number, seed = 11): Float32Array {
  const rnd = prng(seed)
  const n = Math.max(0, Math.floor(heads))
  const t = Math.max(1, Math.floor(trail))
  const loose = Math.floor(n * 0.16)
  const ringN = n - loose
  const out = new Float32Array((ringN * t + loose) * DUST_STRIDE)
  let o = 0
  const put = (a0: number, rad: number, y: number, speed: number, size: number, s: number, tr: number) => {
    out[o] = a0; out[o + 1] = rad; out[o + 2] = y; out[o + 3] = speed; out[o + 4] = size; out[o + 5] = s; out[o + 6] = tr
    o += DUST_STRIDE
  }
  for (let i = 0; i < ringN; i++) {
    const g = (rnd() + rnd() + rnd()) / 3 - 0.5 // roughly normal, [-0.5, 0.5]
    const a0 = rnd() * Math.PI * 2
    const rad = 1.24 + rnd() * 0.42 + g * 0.08
    const y = g * 0.11
    const speed = 0.1 + rnd() * 0.12
    const size = 1.2 + rnd() * rnd() * rnd() * 5.5
    const s = rnd()
    for (let k = 0; k < t; k++) put(a0, rad, y, speed, size, s, k / t)
  }
  for (let i = 0; i < loose; i++) {
    const a0 = rnd() * Math.PI * 2
    const rad = 1.15 + rnd() * 1.1
    const y = (rnd() - 0.5) * 1.1
    put(a0, rad, y, 0.025 + rnd() * 0.05, 1.0 + rnd() * 2.2, rnd(), 0)
  }
  return out
}
