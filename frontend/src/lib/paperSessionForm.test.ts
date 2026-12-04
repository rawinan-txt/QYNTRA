import { describe, expect, it } from 'vitest'
import { buildSessionRequest, firstInvalidStep, SESSION_DEFAULTS, stepErrors, validateSession, WIZARD_STEPS } from './paperSessionForm'

describe('paper session wizard', () => {
  it('has four steps and every form field belongs to exactly one step', () => {
    expect(WIZARD_STEPS).toHaveLength(4)
    const keys = WIZARD_STEPS.flatMap((s) => [...s.keys])
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys.sort()).toEqual(['balance', 'commission', 'leverage', 'name', 'slippage', 'spread', 'start', 'stopOut'])
  })
  it('splits validation errors by step and finds the first invalid step', () => {
    const errors = validateSession({ ...SESSION_DEFAULTS, start: '', leverage: '9999' })
    expect(Object.keys(stepErrors(errors, 0))).toEqual(['start'])
    expect(Object.keys(stepErrors(errors, 2))).toEqual(['leverage'])
    expect(stepErrors(errors, 3)).toEqual({})
    expect(firstInvalidStep(errors)).toBe(0)
    expect(firstInvalidStep(validateSession({ ...SESSION_DEFAULTS, start: '2025-01-02' }))).toBe(-1)
  })
  it('builds the same request body as before', () => {
    const req = buildSessionRequest({ ...SESSION_DEFAULTS, start: '2025-01-02', name: ' March ' })
    expect(req).toMatchObject({ name: 'March', timeframe: 'H1', initial_balance: 10000, leverage: 100, spread: 0.3, slippage: 0.1, commission_per_lot: 3.5, stop_out_level_pct: 50 })
  })
})
