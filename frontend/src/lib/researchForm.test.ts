import { describe, expect, it } from 'vitest'
import type { ResearchConfigInfo, StrategyInfo } from '../api/types'
import { buildResearchRequest, defaultResearchForm, validateResearch, type ResearchForm } from './researchForm'

// Fixtures (contract examples), not market data.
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
  default_grids: { ema_cross: { fast: { start: 5, stop: 50, step: 5 }, slow: { start: 20, stop: 200, step: 20 } } },
}
const EMA: StrategyInfo = {
  id: 'ema_cross', name: 'EMA', description: '', constraints: ['fast < slow'],
  params: [
    { name: 'fast', label: 'Fast', type: 'int', default: 20, min: 2, max: 500, step: 1 },
    { name: 'slow', label: 'Slow', type: 'int', default: 50, min: 3, max: 1000, step: 1 },
  ],
}
const base = (): ResearchForm => defaultResearchForm(CFG, [EMA])

describe('validateResearch', () => {
  it('accepts defaults and counts combinations live', () => {
    const v = validateResearch(base(), EMA, CFG)
    expect(v.errors).toEqual({})
    expect(v.raw).toBe(100)
    expect(v.valid).toBe(90)
  })
  it('flags grid errors per param', () => {
    const f = base()
    f.grid.fast = { start: '5', stop: '1', step: '1' }
    expect(validateResearch(f, EMA, CFG).errors['grid.fast']).toBeDefined()
  })
  it('errors when valid combinations exceed max combinations', () => {
    const f = { ...base(), maxCombinations: '50' }
    expect(validateResearch(f, EMA, CFG).errors.limits).toMatch(/exceed max combinations/)
  })
  it('errors when raw combinations exceed the raw limit', () => {
    const f = base()
    f.grid.fast = { start: '2', stop: '500', step: '1' }
    f.grid.slow = { start: '3', stop: '1000', step: '1' }
    f.maxCombinations = '1000'
    expect(validateResearch(f, EMA, CFG).errors.limits).toMatch(/Raw combinations/)
  })
  it('errors when no combination satisfies the constraints', () => {
    const f = base()
    f.grid.fast = { start: '100', stop: '100', step: '1' }
    f.grid.slow = { start: '50', stop: '50', step: '1' }
    expect(validateResearch(f, EMA, CFG).errors.limits).toMatch(/No parameter combination/)
  })
  it('applies the walk-forward evaluation limit', () => {
    const f: ResearchForm = { ...base(), kind: 'walk_forward', folds: '12' }
    f.grid.fast = { start: '2', stop: '30', step: '1' }
    f.grid.slow = { start: '31', stop: '50', step: '1' }
    f.maxCombinations = '1000'
    const v = validateResearch(f, EMA, CFG)
    expect(v.valid).toBe(580) // 29 x 20, all fast < slow
    expect(580 * 12).toBeGreaterThan(5000)
    expect(v.errors.limits).toMatch(/Walk-forward/)
  })
  it('requires split to sum to 100 within allowed ranges', () => {
    expect(validateResearch({ ...base(), trainPct: '70' }, EMA, CFG).errors.split).toMatch(/100/)
    expect(validateResearch({ ...base(), trainPct: '90' }, EMA, CFG).errors.trainPct).toBeDefined()
    expect(
      validateResearch({ ...base(), trainPct: '50', validationPct: '30', testPct: '20' }, EMA, CFG).errors,
    ).toEqual({})
  })
  it('validates folds, time budget and min trades', () => {
    const wf: ResearchForm = { ...base(), kind: 'walk_forward' }
    expect(validateResearch({ ...wf, folds: '1' }, EMA, CFG).errors.folds).toBeDefined()
    expect(validateResearch({ ...wf, folds: '13' }, EMA, CFG).errors.folds).toBeDefined()
    expect(validateResearch({ ...base(), timeBudget: '601' }, EMA, CFG).errors.timeBudget).toBeDefined()
    expect(validateResearch({ ...base(), minTrades: '0' }, EMA, CFG).errors.minTrades).toBeDefined()
  })
  it('validates base config incl. max leverage and the risk-% stop-loss rule', () => {
    const f = base()
    f.base = { ...f.base, maxLeverage: '501' }
    expect(validateResearch(f, EMA, CFG).errors.maxLeverage).toBeDefined()
    const g = base()
    g.base = { ...g.base, sizingMode: 'risk_percent' }
    expect(validateResearch(g, EMA, CFG).errors.stopLoss).toBeDefined()
  })
  it('warns about very many trials', () => {
    const f = base()
    f.grid.fast = { start: '2', stop: '30', step: '1' }
    f.grid.slow = { start: '31', stop: '40', step: '1' }
    f.maxCombinations = '1000'
    const v = validateResearch(f, EMA, CFG)
    expect(v.errors).toEqual({})
    expect(v.warnings.join(' ')).toMatch(/biased upward/)
  })
})

describe('buildResearchRequest', () => {
  it('builds an optimize request with numeric grid and base', () => {
    const r = buildResearchRequest(base(), EMA)
    expect(r).toMatchObject({
      kind: 'optimize', symbol: 'XAUUSD', timeframe: 'H4', start: null, end: null, strategy_id: 'ema_cross',
      objective: 'sharpe', min_trades: 10, max_combinations: 300, time_budget_s: 120, finalists: 10,
      split: { train_pct: 60, validation_pct: 20, test_pct: 20 },
      walk_forward: { mode: 'rolling', folds: 5, initial_train_pct: 50 },
    })
    expect(r.grid).toEqual({ fast: { start: 5, stop: 50, step: 5 }, slow: { start: 20, stop: 200, step: 20 } })
    expect(r.base.sizing).toEqual({ mode: 'fixed_lots', lots: 0.1, risk_percent: 1, percent: 100, max_leverage: 100 })
    expect(r.base.risk).toEqual({ stop_loss: null, take_profit: null })
  })
  it('sends dates as UTC ISO and a valid split for walk-forward', () => {
    const f: ResearchForm = { ...base(), kind: 'walk_forward', testPct: '30', start: '2024-01-01', end: '2024-12-31' }
    const r = buildResearchRequest(f, EMA)
    expect(r.start).toBe('2024-01-01T00:00:00Z')
    expect(r.end).toBe('2024-12-31T23:59:59Z')
    expect(r.split).toEqual({ train_pct: 50, validation_pct: 20, test_pct: 30 })
    expect(r.kind).toBe('walk_forward')
  })
})
