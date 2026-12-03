import { describe, expect, it } from 'vitest'
import type { ParamSpec, StrategyInfo } from '../api/types'
import { countCombinations, defaultGridInputs, gridValues, parseParamGrid } from './researchGrid'

// Fixtures mirror the contract's /strategies and /research/config examples (not market data).
const fast: ParamSpec = { name: 'fast', label: 'Fast', type: 'int', default: 20, min: 2, max: 500, step: 1 }
const slow: ParamSpec = { name: 'slow', label: 'Slow', type: 'int', default: 50, min: 3, max: 1000, step: 1 }
const oversold: ParamSpec = { name: 'oversold', label: 'OS', type: 'float', default: 30, min: 1, max: 49, step: 1 }
const EMA: Pick<StrategyInfo, 'constraints'> = { constraints: ['fast < slow'] }

describe('gridValues (RESEARCH.md §3)', () => {
  it('is inclusive of stop and ascending', () => {
    expect(gridValues(5, 50, 5)).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50])
    expect(gridValues(20, 200, 20)).toHaveLength(10)
  })
  it('handles float accumulation and rounds to 6 dp', () => {
    expect(gridValues(0.1, 0.5, 0.1)).toEqual([0.1, 0.2, 0.3, 0.4, 0.5])
    expect(gridValues(0, 0.3, 0.1)).toEqual([0, 0.1, 0.2, 0.3])
    expect(gridValues(0, 1, 1 / 3)).toEqual([0, 0.333333, 0.666667, 1])
  })
  it('allows a fixed value (start == stop)', () => {
    expect(gridValues(50, 50, 1)).toEqual([50])
  })
  it('returns [] for unusable input', () => {
    expect(gridValues(10, 5, 1)).toEqual([])
    expect(gridValues(1, 5, 0)).toEqual([])
    expect(gridValues(1, 5, -1)).toEqual([])
    expect(gridValues(0, 1e9, 1)).toEqual([])
    expect(gridValues(Number.NaN, 5, 1)).toEqual([])
  })
})

describe('parseParamGrid', () => {
  it('accepts valid ranges', () => {
    expect(parseParamGrid(fast, { start: '5', stop: '15', step: '5' })).toEqual({ values: [5, 10, 15], error: null })
  })
  it('rejects non-numeric, step <= 0 and start > stop', () => {
    expect(parseParamGrid(fast, { start: '', stop: '5', step: '1' }).error).toMatch(/numbers/)
    expect(parseParamGrid(fast, { start: '5', stop: '10', step: '0' }).error).toMatch(/> 0/)
    expect(parseParamGrid(fast, { start: '10', stop: '5', step: '1' }).error).toMatch(/≤ stop/)
  })
  it('requires whole numbers for int params', () => {
    expect(parseParamGrid(fast, { start: '2.5', stop: '10', step: '1' }).error).toMatch(/whole/)
    expect(parseParamGrid(fast, { start: '2', stop: '10', step: '0.5' }).error).toMatch(/whole/)
    expect(parseParamGrid(oversold, { start: '2.5', stop: '10', step: '0.5' }).error).toBeNull()
  })
  it('enforces ParamSpec bounds', () => {
    expect(parseParamGrid(fast, { start: '1', stop: '10', step: '1' }).error).toMatch(/2–500/)
    expect(parseParamGrid(fast, { start: '2', stop: '501', step: '1' }).error).toMatch(/2–500/)
  })
})

describe('countCombinations', () => {
  it('matches the default ema_cross grid: raw 100, valid 90 (fast < slow)', () => {
    const values = { fast: gridValues(5, 50, 5), slow: gridValues(20, 200, 20) }
    expect(countCombinations(['fast', 'slow'], values, EMA.constraints)).toEqual({ raw: 100, valid: 90 })
  })
  it('matches the default rsi grid: 48 combinations all valid', () => {
    const values = {
      period: gridValues(7, 21, 7),
      oversold: gridValues(20, 35, 5),
      overbought: gridValues(65, 80, 5),
      exit_level: gridValues(50, 50, 1),
    }
    const c = ['oversold < exit_level < overbought']
    expect(countCombinations(['period', 'oversold', 'overbought', 'exit_level'], values, c)).toEqual({ raw: 48, valid: 48 })
  })
  it('filters chain violations', () => {
    const values = { oversold: [30], exit_level: [20, 50, 80], overbought: [70] }
    expect(
      countCombinations(['oversold', 'exit_level', 'overbought'], values, ['oversold < exit_level < overbought']),
    ).toEqual({ raw: 3, valid: 1 })
  })
  it('returns zero for empty value lists and no params', () => {
    expect(countCombinations(['fast', 'slow'], { fast: [], slow: [1] }, [])).toEqual({ raw: 0, valid: 0 })
    expect(countCombinations([], {}, [])).toEqual({ raw: 0, valid: 0 })
  })
  it('does not enumerate beyond the cap', () => {
    const big = Array.from({ length: 1000 }, (_, i) => i)
    expect(countCombinations(['a', 'b'], { a: big, b: big }, ['a < b'])).toEqual({ raw: 1_000_000, valid: null })
    expect(countCombinations(['a', 'b'], { a: [1, 2], b: [3, 4] }, [])).toEqual({ raw: 4, valid: 4 })
  })
})

describe('defaultGridInputs', () => {
  it('uses the server grid, else the fixed param default', () => {
    const g = defaultGridInputs([fast, slow], { fast: { start: 5, stop: 50, step: 5 } })
    expect(g.fast).toEqual({ start: '5', stop: '50', step: '5' })
    expect(g.slow).toEqual({ start: '50', stop: '50', step: '1' })
  })
})
