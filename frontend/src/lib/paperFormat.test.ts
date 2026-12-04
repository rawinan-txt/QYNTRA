import { describe, expect, it } from 'vitest'
import { journalRows, marginState } from './paperFormat'

describe('marginState', () => {
  it('flags a blown account first', () => {
    expect(marginState({ margin_call: true, margin_level_pct: 20 }, 'blown')).toEqual({ label: 'Stopped out', tone: 'down' })
  })
  it('flags a margin call from the backend flag', () => {
    expect(marginState({ margin_call: true, margin_level_pct: 80 }, 'active')).toEqual({ label: 'Margin call', tone: 'warn' })
  })
  it('says so when there is no margin in use', () => {
    expect(marginState({ margin_call: false, margin_level_pct: null }, 'active').label).toBe('No open positions')
  })
  it('is neutral otherwise', () => {
    expect(marginState({ margin_call: false, margin_level_pct: 450 }, 'active')).toEqual({ label: 'Within limits', tone: 'neutral' })
  })
})

describe('journalRows', () => {
  const t = (id: number, exit_t: number, net_pnl: number) => ({ id, exit_t, net_pnl })
  const trades = [t(1, 100, 5), t(2, 300, -2), t(3, 200, 0), t(4, 300, 9)]
  it('orders newest first by default semantics, ties by id', () => {
    expect(journalRows(trades, 'all', 'newest').map((x) => x.id)).toEqual([4, 2, 3, 1])
    expect(journalRows(trades, 'all', 'oldest').map((x) => x.id)).toEqual([1, 3, 2, 4])
  })
  it('filters winners and losers; break-even is neither', () => {
    expect(journalRows(trades, 'wins', 'oldest').map((x) => x.id)).toEqual([1, 4])
    expect(journalRows(trades, 'losses', 'oldest').map((x) => x.id)).toEqual([2])
  })
  it('does not mutate the input', () => {
    const copy = [...trades]
    journalRows(trades, 'all', 'newest')
    expect(trades).toEqual(copy)
  })
})
