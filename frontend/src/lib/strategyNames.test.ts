import { describe, expect, it } from 'vitest'
import { strategyLabel } from './strategyNames'

describe('strategyLabel', () => {
  const list = [{ id: 'ema_cross', name: 'EMA Crossover' }]
  it('prefers the API name', () => expect(strategyLabel('ema_cross', list)).toBe('EMA Crossover'))
  it('falls back to a tidy id', () => {
    expect(strategyLabel('rsi_reversion', list)).toBe('Rsi reversion')
    expect(strategyLabel('rsi_reversion')).toBe('Rsi reversion')
    expect(strategyLabel('', null)).toBe('')
  })
})
