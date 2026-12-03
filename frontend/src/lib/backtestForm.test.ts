import { describe, expect, it } from 'vitest'
import type { StrategyInfo } from '../api/types'
import {
  buildRequest,
  checkConstraint,
  dateToIso,
  defaultForm,
  parseNumber,
  validateForm,
  type BacktestForm,
} from './backtestForm'

// Test fixtures mirroring the contract's /strategies example (not market data).
const EMA: StrategyInfo = {
  id: 'ema_cross',
  name: 'EMA Crossover',
  description: '',
  params: [
    { name: 'fast', label: 'Fast EMA', type: 'int', default: 20, min: 2, max: 500, step: 1 },
    { name: 'slow', label: 'Slow EMA', type: 'int', default: 50, min: 3, max: 1000, step: 1 },
  ],
  constraints: ['fast < slow'],
}
const RSI: StrategyInfo = {
  id: 'rsi_reversion',
  name: 'RSI',
  description: '',
  params: [
    { name: 'period', label: 'RSI period', type: 'int', default: 14, min: 2, max: 200, step: 1 },
    { name: 'oversold', label: 'Oversold', type: 'float', default: 30, min: 1, max: 49, step: 1 },
    { name: 'overbought', label: 'Overbought', type: 'float', default: 70, min: 51, max: 99, step: 1 },
    { name: 'exit_level', label: 'Exit level', type: 'float', default: 50, min: 1, max: 99, step: 1 },
  ],
  constraints: ['oversold < exit_level < overbought'],
}

const base = (): BacktestForm => defaultForm([EMA, RSI])

describe('defaults', () => {
  it('uses contract defaults and first strategy params', () => {
    const f = base()
    expect(f).toMatchObject({
      strategyId: 'ema_cross',
      params: { fast: '20', slow: '50' },
      timeframe: 'H4',
      direction: 'both',
      capital: '10000',
      sizingMode: 'fixed_lots',
      lots: '0.10',
      spread: '0.30',
      slippage: '0.10',
      commission: '3.50',
      stopLoss: '',
      takeProfit: '',
    })
    expect(validateForm(f, EMA)).toEqual({})
  })
})

describe('parseNumber', () => {
  it('is strict', () => {
    expect(parseNumber('')).toBeNull()
    expect(parseNumber('  ')).toBeNull()
    expect(parseNumber('abc')).toBeNull()
    expect(parseNumber('Infinity')).toBeNull()
    expect(parseNumber(' 1.5 ')).toBe(1.5)
  })
})

describe('checkConstraint', () => {
  it('checks two- and three-term chains', () => {
    expect(checkConstraint('fast < slow', { fast: 5, slow: 10 })).toBeNull()
    expect(checkConstraint('fast < slow', { fast: 10, slow: 10 })).not.toBeNull()
    const c = 'oversold < exit_level < overbought'
    expect(checkConstraint(c, { oversold: 30, exit_level: 50, overbought: 70 })).toBeNull()
    expect(checkConstraint(c, { oversold: 30, exit_level: 80, overbought: 70 })).not.toBeNull()
  })
  it('ignores unparseable constraints and unknown/invalid values', () => {
    expect(checkConstraint('fast <= slow', { fast: 5, slow: 1 })).toBeNull()
    expect(checkConstraint('fast < slow', { fast: null, slow: 1 })).toBeNull()
  })
})

describe('validateForm', () => {
  it('rejects out-of-range and non-integer int params', () => {
    const f = { ...base(), params: { fast: '1', slow: '50' } }
    expect(validateForm(f, EMA)['param.fast']).toMatch(/between 2 and 500/)
    const g = { ...base(), params: { fast: '2.5', slow: '50' } }
    expect(validateForm(g, EMA)['param.fast']).toMatch(/whole number/)
    const h = { ...base(), params: { fast: '', slow: '50' } }
    expect(validateForm(h, EMA)['param.fast']).toMatch(/number/)
  })
  it('enforces fast < slow', () => {
    const f = { ...base(), params: { fast: '60', slow: '50' } }
    expect(validateForm(f, EMA).constraints).toMatch(/fast < slow/)
  })
  it('enforces the RSI chain', () => {
    const f: BacktestForm = {
      ...base(),
      strategyId: 'rsi_reversion',
      params: { period: '14', oversold: '30', overbought: '70', exit_level: '75' },
    }
    expect(validateForm(f, RSI).constraints).toBeDefined()
    expect(validateForm({ ...f, params: { ...f.params, exit_level: '50' } }, RSI)).toEqual({})
  })
  it('validates dates and ordering', () => {
    expect(validateForm({ ...base(), start: '2024-02-30' }, EMA).start).toBeDefined()
    expect(validateForm({ ...base(), start: '2024-05-01', end: '2024-04-01' }, EMA).end).toBeDefined()
    expect(validateForm({ ...base(), start: '2024-04-01', end: '2024-04-01' }, EMA)).toEqual({})
  })
  it('validates capital, costs and sizing limits', () => {
    expect(validateForm({ ...base(), capital: '50' }, EMA).capital).toBeDefined()
    expect(validateForm({ ...base(), spread: '51' }, EMA).spread).toBeDefined()
    expect(validateForm({ ...base(), commission: '-1' }, EMA).commission).toBeDefined()
    expect(validateForm({ ...base(), lots: '0' }, EMA).lots).toBeDefined()
    expect(validateForm({ ...base(), sizingMode: 'percent_equity', percent: '1001' }, EMA).percent).toBeDefined()
  })
  it('requires a stop loss for risk_percent sizing', () => {
    const f = { ...base(), sizingMode: 'risk_percent' as const }
    expect(validateForm(f, EMA).stopLoss).toMatch(/requires a stop loss/)
    expect(validateForm({ ...f, stopLoss: '20' }, EMA)).toEqual({})
  })
  it('validates optional SL/TP', () => {
    expect(validateForm({ ...base(), stopLoss: '0' }, EMA).stopLoss).toBeDefined()
    expect(validateForm({ ...base(), takeProfit: '10001' }, EMA).takeProfit).toBeDefined()
    expect(validateForm({ ...base(), takeProfit: 'x' }, EMA).takeProfit).toBeDefined()
  })
  it('ignores fields of inactive sizing modes', () => {
    expect(validateForm({ ...base(), riskPercent: 'garbage', percent: '' }, EMA)).toEqual({})
  })
  it('requires a strategy', () => {
    expect(validateForm(base(), undefined).strategy).toBeDefined()
  })
})

describe('buildRequest', () => {
  it('builds the contract body with numbers and null optionals', () => {
    expect(buildRequest(base())).toEqual({
      symbol: 'XAUUSD',
      timeframe: 'H4',
      start: null,
      end: null,
      strategy: { id: 'ema_cross', params: { fast: 20, slow: 50 } },
      direction: 'both',
      initial_capital: 10000,
      sizing: { mode: 'fixed_lots', lots: 0.1, risk_percent: 1, percent: 100, max_leverage: 100 },
      costs: { spread: 0.3, slippage: 0.1, commission_per_lot: 3.5 },
      risk: { stop_loss: null, take_profit: null },
    })
  })
  it('converts dates to UTC ISO and keeps SL/TP', () => {
    const r = buildRequest({ ...base(), start: '2024-01-01', end: '2024-06-30', stopLoss: '15', takeProfit: '30' })
    expect(r.start).toBe('2024-01-01T00:00:00Z')
    expect(r.end).toBe('2024-06-30T23:59:59Z')
    expect(r.risk).toEqual({ stop_loss: 15, take_profit: 30 })
  })
  it('sends defaults for inactive sizing fields', () => {
    const r = buildRequest({ ...base(), sizingMode: 'percent_equity', percent: '200', lots: 'junk' })
    expect(r.sizing).toEqual({ mode: 'percent_equity', lots: 0.1, risk_percent: 1, percent: 200, max_leverage: 100 })
  })
  it('dateToIso handles empty', () => {
    expect(dateToIso('', 'start')).toBeNull()
  })
})
