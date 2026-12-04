/** Messages between MarketCore (UI thread) and coreWorker (renders on an OffscreenCanvas). */
export type ToWorker =
  | { type: 'init'; canvas: OffscreenCanvas; width: number; height: number; dpr: number }
  | { type: 'resize'; width: number; height: number; dpr: number }
  | { type: 'animate'; on: boolean }
  | { type: 'dispose' }

export type FromWorker = { type: 'ready' } | { type: 'failed' }
