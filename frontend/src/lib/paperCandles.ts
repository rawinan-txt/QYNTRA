import type { Candle } from '../api/types'

/**
 * Merge revealed candles: result is ascending by `t`, unique per `t` (incoming wins on duplicates).
 * Never drops candles that were already revealed. Inputs are not mutated.
 */
export function mergeCandles(existing: readonly Candle[], incoming: readonly Candle[]): Candle[] {
  if (incoming.length === 0) return existing as Candle[]
  const last = existing[existing.length - 1]
  // Fast path: strictly newer candles appended in order.
  if (!last || incoming[0]!.t > last.t) {
    let ascending = true
    for (let i = 1; i < incoming.length; i++) if (incoming[i]!.t <= incoming[i - 1]!.t) ascending = false
    if (ascending) return [...existing, ...incoming]
  }
  const byT = new Map<number, Candle>()
  for (const c of existing) byT.set(c.t, c)
  for (const c of incoming) byT.set(c.t, c)
  return [...byT.values()].sort((a, b) => a.t - b.t)
}

const TF_SECONDS = { H1: 3600, H4: 14400, D1: 86400 } as const

/** Seconds covered by one candle of the timeframe. */
export function timeframeSeconds(tf: keyof typeof TF_SECONDS): number {
  return TF_SECONDS[tf]
}
