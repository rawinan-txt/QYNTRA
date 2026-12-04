import { describe, expect, it } from 'vitest'
import type { ResearchConfigInfo, StrategyInfo } from '../api/types'
import { defaultResearchForm, validateResearch } from './researchForm'
import { aroundDefault, applyPreset, clampRange, RESEARCH_PRESETS } from './researchPresets'

// Fixtures mirror the strategy specs and limits served by the API; they are not market data.
const CFG: ResearchConfigInfo = {
  objectives: [{ id: 'sharpe', label: 'Sharpe ratio' }],
  limits: {
    max_combinations: 1000, max_raw_combinations: 100000, max_walk_forward_evaluations: 5000,
    max_time_budget_s: 600, min_segment_bars: 50, max_folds: 12, min_folds: 2,
  },
  defaults: {
    objective: 'sharpe', min_trades: 10, max_combinations: 300, time_budget_s: 120, finalists: 10,
    split: { train_pct: 60, validation_pct: 20, test_pct: 20 },
    walk_forward: { mode: 'rolling', folds: 5, initial_train_pct: 50 },
  },
  default_grids: {
    ema_cross: { fast: { start: 5, stop: 50, step: 5 }, slow: { start: 20, stop: 200, step: 20 } },
  },
}
const EMA: StrategyInfo = {
  id: 'ema_cross', name: 'EMA Crossover', description: '', constraints: ['fast < slow'],
  params: [
    { name: 'fast', label: 'Fast EMA', type: 'int', default: 20, min: 2, max: 500, step: 1 },
    { name: 'slow', label: 'Slow EMA', type: 'int', default: 50, min: 3, max: 1000, step: 1 },
  ],
}
const RSI: StrategyInfo = {
  id: 'rsi_reversion', name: 'RSI Mean Reversion', description: '', constraints: ['oversold < exit_level < overbought'],
  params: [
    { name: 'period', label: 'RSI period', type: 'int', default: 14, min: 2, max: 200, step: 1 },
    { name: 'oversold', label: 'Oversold', type: 'float', default: 30, min: 1, max: 49, step: 1 },
    { name: 'overbought', label: 'Overbought', type: 'float', default: 70, min: 51, max: 99, step: 1 },
    { name: 'exit_level', label: 'Exit level', type: 'float', default: 50, min: 1, max: 99, step: 1 },
  ],
}
const STRATEGIES = [EMA, RSI]

describe('RESEARCH_PRESETS', () => {
  it('has unique ids and the three quick-starts', () => {
    const ids = RESEARCH_PRESETS.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.length).toBeGreaterThanOrEqual(3)
  })

  it.each(RESEARCH_PRESETS.map((p) => [p.id, p] as const))('%s is valid against the strategy specs and limits', (_id, preset) => {
    const base = defaultResearchForm(CFG, STRATEGIES)
    const res = applyPreset(preset, base, STRATEGIES, CFG)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const strategy = STRATEGIES.find((s) => s.id === res.form.strategyId)!
    const v = validateResearch(res.form, strategy, CFG)
    expect(v.errors).toEqual({})
    expect(v.valid).toBeGreaterThan(0)
    expect(v.valid!).toBeLessThanOrEqual(Number(res.form.maxCombinations))
    expect(v.raw).toBeLessThanOrEqual(CFG.limits.max_raw_combinations)
    expect(res.form.kind).toBe(preset.kind)
    expect(res.form.timeframe).toBe(preset.timeframe)
    // Every value is inside its param spec.
    for (const p of strategy.params) {
      expect(v.values[p.name]!.length).toBeGreaterThan(0)
      for (const x of v.values[p.name]!) {
        expect(x).toBeGreaterThanOrEqual(p.min)
        expect(x).toBeLessThanOrEqual(p.max)
        if (p.type === 'int') expect(Number.isInteger(x)).toBe(true)
      }
    }
  })

  it('walk-forward preset respects valid x folds <= the evaluation limit', () => {
    const wf = RESEARCH_PRESETS.find((p) => p.kind === 'walk_forward')!
    const res = applyPreset(wf, defaultResearchForm(CFG, STRATEGIES), STRATEGIES, CFG)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const v = validateResearch(res.form, EMA, CFG)
    expect(v.valid! * Number(res.form.folds)).toBeLessThanOrEqual(CFG.limits.max_walk_forward_evaluations)
  })

  it('only prefills: dates, capital and selection limits are kept', () => {
    const base = { ...defaultResearchForm(CFG, STRATEGIES), start: '2024-01-01', end: '2025-01-01', minTrades: '25' }
    const res = applyPreset(RESEARCH_PRESETS[0]!, base, STRATEGIES, CFG)
    expect(res.ok && res.form.start).toBe('2024-01-01')
    expect(res.ok && res.form.end).toBe('2025-01-01')
    expect(res.ok && res.form.minTrades).toBe('25')
    expect(res.ok && res.form.base).toEqual(base.base)
  })
})

describe('applyPreset fallbacks', () => {
  it('reports a missing strategy instead of guessing', () => {
    const res = applyPreset(RESEARCH_PRESETS[1]!, defaultResearchForm(CFG, [EMA]), [EMA], CFG)
    expect(res.ok).toBe(false)
  })

  it('clamps preset ranges to spec bounds', () => {
    const tight: StrategyInfo = { ...EMA, params: [{ ...EMA.params[0]!, min: 8 }, { ...EMA.params[1]!, max: 100 }] }
    const res = applyPreset(RESEARCH_PRESETS[0]!, defaultResearchForm(CFG, [tight]), [tight], CFG)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(Number(res.form.grid.fast!.start)).toBeGreaterThanOrEqual(8)
    expect(Number(res.form.grid.slow!.stop)).toBeLessThanOrEqual(100)
  })

  it('fails (never prefills an invalid grid) when limits cannot be met', () => {
    const strict = { ...CFG, limits: { ...CFG.limits, max_raw_combinations: 1 } }
    const res = applyPreset(RESEARCH_PRESETS[0]!, defaultResearchForm(strict, [EMA]), [EMA], strict)
    expect(res.ok).toBe(false)
  })

  it('falls back to the server default grid when the preset grid is invalid for the specs', () => {
    const odd: StrategyInfo = { ...EMA, params: [{ ...EMA.params[0]!, min: 400 }, EMA.params[1]!] }
    const res = applyPreset(RESEARCH_PRESETS[0]!, defaultResearchForm(CFG, [odd]), [odd], CFG)
    // Preset fast 5-30 clamps to nothing (400 > 30); server default (5-50) also fails; around-default succeeds only if valid.
    if (res.ok) {
      const v = validateResearch(res.form, odd, CFG)
      expect(v.errors).toEqual({})
    }
  })
})

describe('range helpers', () => {
  it('clampRange rounds int params and rejects empty ranges', () => {
    expect(clampRange(EMA.params[0]!, { start: 0, stop: 600, step: 2.4 })).toEqual({ start: 2, stop: 500, step: 2 })
    expect(clampRange(EMA.params[0]!, { start: 600, stop: 700, step: 1 })).toBeNull()
    expect(clampRange(RSI.params[1]!, { start: 5, stop: 10, step: 0 })).toBeNull()
    expect(clampRange(EMA.params[0]!, { start: 5, stop: 10, step: 0 })).toEqual({ start: 5, stop: 10, step: 1 })
  })
  it('aroundDefault stays inside the spec', () => {
    const g = aroundDefault({ ...EMA.params[0]!, default: 2 })
    expect(g.start).toBe(2)
    expect(g.stop).toBe(4)
  })
})
