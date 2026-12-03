import type { GridSpec, ParamSpec } from '../api/types'
import { checkConstraint, parseNumber } from './backtestForm'

/** Grid inputs are strings so users can type freely. */
export interface GridInput {
  start: string
  stop: string
  step: string
}

export const round6 = (v: number): number => Math.round(v * 1e6) / 1e6

/** Upper bound on values per parameter that we are willing to enumerate client-side. */
const MAX_VALUES_PER_PARAM = 100_000
/** Do not enumerate combinations beyond this many raw combinations when counting valid ones. */
export const ENUMERATION_CAP = 200_000

/**
 * RESEARCH.md §3: values `start + k·step ≤ stop + 1e-9`, floats rounded to 6 dp.
 * Returns [] for unusable input (step <= 0, start > stop, too many values).
 */
export function gridValues(start: number, stop: number, step: number): number[] {
  if (![start, stop, step].every(Number.isFinite) || step <= 0 || start > stop) return []
  if ((stop - start) / step > MAX_VALUES_PER_PARAM) return []
  const out: number[] = []
  for (let k = 0; start + k * step <= stop + 1e-9; k++) out.push(round6(start + k * step))
  return out
}

export interface ParsedGrid {
  values: number[]
  error: string | null
}

/** Validate one parameter's range against its ParamSpec and generate its values. */
export function parseParamGrid(spec: ParamSpec, g: GridInput): ParsedGrid {
  const start = parseNumber(g.start)
  const stop = parseNumber(g.stop)
  const step = parseNumber(g.step)
  const fail = (error: string): ParsedGrid => ({ values: [], error })
  if (start === null || stop === null || step === null) return fail('Start, stop and step must be numbers')
  if (step <= 0) return fail('Step must be > 0')
  if (start > stop) return fail('Start must be ≤ stop')
  if (spec.type === 'int' && !(Number.isInteger(start) && Number.isInteger(step))) {
    return fail('Integer parameter: start and step must be whole numbers')
  }
  if (start < spec.min || stop > spec.max) return fail(`Values must be within ${spec.min}–${spec.max}`)
  const values = gridValues(start, stop, step)
  if (values.length === 0) return fail('Too many values in this range')
  // For int params a whole-number start/step always yields whole numbers; keep a guard anyway.
  if (spec.type === 'int' && values.some((v) => !Number.isInteger(v))) return fail('Integer parameter')
  return { values, error: null }
}

export interface ComboCount {
  raw: number
  /** Combinations satisfying all constraints; null when raw exceeds ENUMERATION_CAP (not enumerated). */
  valid: number | null
}

/** Cartesian product size and number of combinations satisfying every constraint chain. */
export function countCombinations(
  order: readonly string[],
  values: Record<string, readonly number[]>,
  constraints: readonly string[],
): ComboCount {
  const lens = order.map((n) => values[n]?.length ?? 0)
  const raw = order.length === 0 || lens.some((l) => l === 0) ? 0 : lens.reduce((a, b) => a * b, 1)
  if (raw === 0) return { raw: 0, valid: 0 }
  if (raw > ENUMERATION_CAP) return { raw, valid: null }
  if (constraints.length === 0) return { raw, valid: raw }
  let valid = 0
  const idx = order.map(() => 0)
  const cur: Record<string, number | null> = {}
  for (let n = 0; n < raw; n++) {
    order.forEach((name, i) => {
      cur[name] = values[name]![idx[i]!]!
    })
    if (constraints.every((c) => checkConstraint(c, cur) === null)) valid++
    // odometer increment, last parameter fastest (lexicographic order)
    for (let i = idx.length - 1; i >= 0; i--) {
      idx[i]!++
      if (idx[i]! < lens[i]!) break
      idx[i] = 0
    }
  }
  return { raw, valid }
}

export function gridInputFromSpec(g: GridSpec): GridInput {
  return { start: String(g.start), stop: String(g.stop), step: String(g.step) }
}

/** Default grid for a strategy: server default grid when present, otherwise the param default fixed. */
export function defaultGridInputs(
  params: readonly ParamSpec[],
  serverGrid: Record<string, GridSpec> | undefined,
): Record<string, GridInput> {
  const out: Record<string, GridInput> = {}
  for (const p of params) {
    const g = serverGrid?.[p.name]
    out[p.name] = g ? gridInputFromSpec(g) : { start: String(p.default), stop: String(p.default), step: String(p.step) }
  }
  return out
}
