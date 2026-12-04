import { describe, expect, it } from 'vitest'
import type { PaperOrder } from '../api/types'
import { errorFeedback, feedbackRole, formatLots, orderFeedback } from './paperFeedback'

// Fixtures follow docs/API_CONTRACT.md order objects; they are not market data.
const order = (over: Partial<PaperOrder> = {}): PaperOrder => ({
  id: 7, type: 'market', side: 'buy', lots: 0.1, stop_loss: null, take_profit: null, position_id: null,
  status: 'pending', reason: null, submitted_t: 1_700_000_000, filled_t: null, fill_price: null, ...over,
})

describe('formatLots', () => {
  it('uses two decimals', () => {
    expect(formatLots(0.1)).toBe('0.10')
    expect(formatLots(2)).toBe('2.00')
    expect(formatLots(NaN)).toBe('—')
  })
})

describe('orderFeedback', () => {
  it('pending market order: queued, fills at next candle open, never "filled"', () => {
    const f = orderFeedback(order())
    expect(f.kind).toBe('pending')
    expect(f.title).toBe('Buy 0.10 lots queued — fills at next candle open')
    expect(f.title).not.toMatch(/filled at/)
    expect(f.detail).toBe('Order #7')
  })

  it('includes SL/TP for a pending market order', () => {
    const f = orderFeedback(order({ side: 'sell', stop_loss: 2400, take_profit: null }))
    expect(f.title).toMatch(/^Sell 0\.10 lots queued/)
    expect(f.detail).toBe('Order #7 · SL 2,400.00 · TP —')
  })

  it('filled only reports the price the backend returned', () => {
    const f = orderFeedback(order({ status: 'filled', fill_price: 2345.67, filled_t: 1_700_003_600 }))
    expect(f.kind).toBe('filled')
    expect(f.title).toBe('Buy 0.10 lots filled at 2,345.67')
    expect(f.detail).toMatch(/^Order #7 · 2023-11-1\d \d\d:\d\d UTC$/)
  })

  it('filled without a price does not invent one', () => {
    const f = orderFeedback(order({ status: 'filled', fill_price: null }))
    expect(f.title).toMatch(/filled at a price not reported/)
  })

  it('rejected shows the reason, or says none was given', () => {
    expect(orderFeedback(order({ status: 'rejected', reason: 'Insufficient free margin' })).title).toBe('Rejected: Insufficient free margin')
    expect(orderFeedback(order({ status: 'rejected', reason: null })).title).toBe('Rejected: no reason given')
    expect(orderFeedback(order({ status: 'rejected', reason: '  ' })).kind).toBe('rejected')
  })

  it('close orders describe the position and close at next candle open', () => {
    const f = orderFeedback(order({ type: 'close', position_id: 3 }))
    expect(f.title).toBe('Close of position #3 queued — closes at next candle open')
    expect(f.detail).toBe('Order #7')
  })

  it('cancelled is its own state', () => {
    expect(orderFeedback(order({ status: 'cancelled' })).kind).toBe('cancelled')
  })

  it('keeps the four states visually distinguishable by label', () => {
    const labels = (['pending', 'filled', 'rejected', 'cancelled'] as const).map((status) => orderFeedback(order({ status, fill_price: 1, reason: 'x' })).label)
    expect(new Set(labels).size).toBe(4)
  })
})

describe('errorFeedback / feedbackRole', () => {
  it('formats an HTTP refusal with its code', () => {
    const f = errorFeedback({ code: 'SESSION_NOT_ACTIVE', message: 'Session is finished' })
    expect(f).toMatchObject({ kind: 'error', title: 'Order not accepted: Session is finished', detail: 'SESSION_NOT_ACTIVE' })
  })
  it('refusals are alerts; the rest are polite statuses', () => {
    expect(feedbackRole('rejected')).toBe('alert')
    expect(feedbackRole('error')).toBe('alert')
    expect(feedbackRole('pending')).toBe('status')
    expect(feedbackRole('filled')).toBe('status')
  })
})
