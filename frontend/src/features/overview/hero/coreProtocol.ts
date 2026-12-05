import type { HeroQuality } from './coinMath'

/** Messages between GoldenCore (UI thread) and coreWorker (renders on an OffscreenCanvas). */
export type ToWorker =
  | { type: 'init'; canvas: OffscreenCanvas; width: number; height: number; dpr: number; quality: HeroQuality }
  | { type: 'resize'; width: number; height: number; dpr: number }
  | { type: 'animate'; on: boolean }
  | { type: 'pointer'; x: number; y: number; inside: boolean }
  | { type: 'dispose' }

export type FromWorker = { type: 'ready'; initMs: number } | { type: 'failed' }
