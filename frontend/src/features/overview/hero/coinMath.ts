/**
 * Small, dependency-free math for the Golden Particle Core (column-major matrices, as WebGL expects).
 * Pure functions only, so they are unit-tested without a GPU.
 */
export type Mat3 = Float32Array
export type Mat4 = Float32Array

export function perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2)
  const nf = 1 / (near - far)
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0])
}

export function rotX(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a)
  return new Float32Array([1, 0, 0, 0, c, s, 0, -s, c])
}
export function rotY(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a)
  return new Float32Array([c, 0, -s, 0, 1, 0, s, 0, c])
}
export function rotZ(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a)
  return new Float32Array([c, s, 0, -s, c, 0, 0, 0, 1])
}

/** a × b for column-major 3×3 matrices. */
export function mul3(a: Mat3, b: Mat3): Mat3 {
  const o = new Float32Array(9)
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 3; r++)
      o[c * 3 + r] = a[r]! * b[c * 3]! + a[3 + r]! * b[c * 3 + 1]! + a[6 + r]! * b[c * 3 + 2]!
  return o
}

export function apply3(m: Mat3, v: [number, number, number]): [number, number, number] {
  return [m[0]! * v[0] + m[3]! * v[1] + m[6]! * v[2], m[1]! * v[0] + m[4]! * v[1] + m[7]! * v[2], m[2]! * v[0] + m[5]! * v[1] + m[8]! * v[2]]
}

/**
 * Coin spin angle (radians) at animation time t. The coin lingers when a face is toward the viewer and moves faster
 * through the edge-on pose: d(spin)/dt = speed · (1 − 0.7·cos 2φ), always positive (never reverses, never jerks).
 */
export function spinAngle(t: number, speed = 0.22, offset = -0.5): number {
  const phi = t * speed + offset
  return phi - 0.35 * Math.sin(2 * phi)
}

/** Frame-rate independent exponential approach of `current` toward `target`. */
export function damp(current: number, target: number, rate: number, dt: number): number {
  return target + (current - target) * Math.exp(-rate * Math.max(0, dt))
}

export function easeOutCubic(x: number): number {
  const c = Math.min(1, Math.max(0, x))
  return 1 - (1 - c) ** 3
}

/** Uniform scale so the coin (radius 1) and its dust ring fit the viewport with margin, for a camera at distance d. */
export function fitScale(aspect: number, fovY: number, distance: number): number {
  const halfH = distance * Math.tan(fovY / 2)
  const halfW = halfH * aspect
  return Math.min(halfH / 1.4, halfW / 1.9)
}

export type HeroQuality = 'high' | 'low'

/** Picks the render tier from coarse device hints (no fingerprinting, no network). */
export function pickQuality(hints: { cores?: number; memoryGb?: number; saveData?: boolean }): HeroQuality {
  if (hints.saveData) return 'low'
  if (hints.cores !== undefined && hints.cores <= 4) return 'low'
  if (hints.memoryGb !== undefined && hints.memoryGb <= 4) return 'low'
  return 'high'
}

/** Device-pixel-ratio cap per tier: GPU cost grows with the square of the ratio. */
export function dprFor(quality: HeroQuality, ratio: number): number {
  return Math.min(quality === 'high' ? 1.5 : 1, Math.max(1, ratio || 1))
}
