import type { Candidate } from '../api/types'

export type HeatMetric = 'train' | 'validation'

export interface HeatCell {
  x: number
  y: number | null
  /** Best eligible score among candidates in this cell; null when none. */
  score: number | null
  /** Params of the best-scoring candidate (or of the selected one if present). */
  params: Record<string, number> | null
  count: number
  selected: boolean
}

export interface Heatmap {
  xs: number[]
  /** Single [null] row when only one parameter is shown. */
  ys: (number | null)[]
  cells: Map<string, HeatCell>
  min: number | null
  max: number | null
}

export const cellKey = (x: number, y: number | null): string => `${x}|${y ?? ''}`

function scoreOf(c: Candidate, metric: HeatMetric): number | null {
  if (metric === 'train') return c.train_eligible ? c.train_score : null
  return c.validation_eligible ? c.validation_score : null
}

const asc = (a: number, b: number) => a - b

/**
 * Aggregate candidates onto an X (and optional Y) parameter grid.
 * With more parameters than shown, each cell takes the BEST eligible score over the others.
 * Ineligible / undefined scores give null cells (rendered hatched).
 */
export function aggregateHeatmap(
  candidates: readonly Candidate[],
  xParam: string,
  yParam: string | null,
  metric: HeatMetric,
): Heatmap {
  const xs = [...new Set(candidates.map((c) => c.params[xParam]).filter((v): v is number => v !== undefined))].sort(asc)
  const ys: (number | null)[] = yParam
    ? [...new Set(candidates.map((c) => c.params[yParam]).filter((v): v is number => v !== undefined))].sort(asc)
    : [null]
  const cells = new Map<string, HeatCell>()
  let min: number | null = null
  let max: number | null = null
  for (const c of candidates) {
    const x = c.params[xParam]
    const y = yParam ? (c.params[yParam] ?? null) : null
    if (x === undefined || (yParam && y === null)) continue
    const key = cellKey(x, y)
    const cell = cells.get(key) ?? { x, y, score: null, params: null, count: 0, selected: false }
    cell.count++
    const s = scoreOf(c, metric)
    if (s !== null && (cell.score === null || s > cell.score)) {
      cell.score = s
      if (!cell.selected) cell.params = c.params
    }
    if (c.selected) {
      cell.selected = true
      cell.params = c.params
    }
    cells.set(key, cell)
  }
  for (const cell of cells.values()) {
    if (cell.score === null) continue
    min = min === null ? cell.score : Math.min(min, cell.score)
    max = max === null ? cell.score : Math.max(max, cell.score)
  }
  return { xs, ys, cells, min, max }
}

/**
 * Diverging colour: negative -> red, 0 -> neutral dark, positive -> green (same up/down semantics as P&L everywhere). Symmetric around 0,
 * scaled by `maxAbs`. Returns an `rgb()` string.
 */
export function divergingColor(value: number, maxAbs: number): string {
  const neutral = [27, 38, 56] // THEME.surface2
  const pos = [34, 197, 94] // THEME.up
  const neg = [239, 68, 68] // THEME.down
  const t = maxAbs > 0 ? Math.min(1, Math.abs(value) / maxAbs) : 0
  const target = value >= 0 ? pos : neg
  const rgb = neutral.map((n, i) => Math.round(n + (target[i]! - n) * t))
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`
}

export function maxAbsOf(h: Heatmap): number {
  return Math.max(Math.abs(h.min ?? 0), Math.abs(h.max ?? 0))
}

export type CandidateSortKey = 'train_rank' | 'train_score' | 'validation_score' | 'train_ret' | 'val_ret' | 'train_trades' | 'val_trades'
export type CandidateSortDir = 'asc' | 'desc'

function candValue(c: Candidate, key: CandidateSortKey): number | null {
  switch (key) {
    case 'train_rank': return c.train_rank
    case 'train_score': return c.train_score
    case 'validation_score': return c.validation_score
    case 'train_ret': return c.train.total_return_pct
    case 'val_ret': return c.validation.total_return_pct
    case 'train_trades': return c.train.total_trades
    case 'val_trades': return c.validation.total_trades
  }
}

/** Stable sort; null values always sort last regardless of direction. */
export function sortCandidates(
  cands: readonly Candidate[],
  key: CandidateSortKey,
  dir: CandidateSortDir,
): Candidate[] {
  const sign = dir === 'asc' ? 1 : -1
  return cands
    .map((c, i) => [c, i] as const)
    .sort(([a, ia], [b, ib]) => {
      const av = candValue(a, key)
      const bv = candValue(b, key)
      if (av === null && bv === null) return ia - ib
      if (av === null) return 1
      if (bv === null) return -1
      return av !== bv ? (av - bv) * sign : ia - ib
    })
    .map(([c]) => c)
}
