import type { PaperOrder } from '../api/types'
import { formatPrice, formatUtc } from './format'

/**
 * Inline acknowledgement shown after the server answered an order request. Pure formatting of what the backend
 * reported: an order is "filled" only when the response says status "filled" (with its fill price); a market order
 * that is still queued is "pending" and fills at the next candle open. Nothing here predicts or assumes a fill.
 */
export type FeedbackKind = 'pending' | 'filled' | 'rejected' | 'cancelled' | 'error'

export interface OrderFeedback {
  kind: FeedbackKind
  /** Short state label, shown as text so state never relies on colour alone. */
  label: string
  /** Main sentence. */
  title: string
  /** Optional second line. */
  detail?: string
}

export const FEEDBACK_LABEL: Record<FeedbackKind, string> = {
  pending: 'Pending',
  filled: 'Filled',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  error: 'Not accepted',
}

const SIDE_WORD = { buy: 'Buy', sell: 'Sell' } as const

/** "0.10" lots: two decimals, as in the order ticket. */
export function formatLots(lots: number): string {
  return Number.isFinite(lots) ? lots.toFixed(2) : '—'
}

function levels(o: Pick<PaperOrder, 'stop_loss' | 'take_profit'>): string | undefined {
  if (o.stop_loss === null && o.take_profit === null) return undefined
  return `SL ${o.stop_loss === null ? '—' : formatPrice(o.stop_loss)} · TP ${o.take_profit === null ? '—' : formatPrice(o.take_profit)}`
}

function describe(o: PaperOrder): string {
  return o.type === 'close' ? `Close of position #${o.position_id ?? '?'}` : `${SIDE_WORD[o.side]} ${formatLots(o.lots)} lots`
}

/** Feedback for an order object returned by the backend (place, close or cancel). */
export function orderFeedback(o: PaperOrder): OrderFeedback {
  const label = (k: FeedbackKind) => FEEDBACK_LABEL[k]
  switch (o.status) {
    case 'pending':
      return {
        kind: 'pending',
        label: label('pending'),
        title: `${describe(o)} queued — ${o.type === 'close' ? 'closes' : 'fills'} at next candle open`,
        detail: [`Order #${o.id}`, o.type === 'market' ? levels(o) : undefined].filter(Boolean).join(' · '),
      }
    case 'filled': {
      const at = o.fill_price === null ? 'a price not reported' : formatPrice(o.fill_price)
      return {
        kind: 'filled',
        label: label('filled'),
        title: `${describe(o)} filled at ${at}`,
        detail: [`Order #${o.id}`, o.filled_t === null ? undefined : formatUtc(o.filled_t)].filter(Boolean).join(' · '),
      }
    }
    case 'rejected':
      return {
        kind: 'rejected',
        label: label('rejected'),
        title: `Rejected: ${o.reason?.trim() || 'no reason given'}`,
        detail: `${describe(o)} · Order #${o.id}`,
      }
    case 'cancelled':
      return {
        kind: 'cancelled',
        label: label('cancelled'),
        title: `${describe(o)} cancelled`,
        detail: `Order #${o.id}`,
      }
  }
}

/** Feedback for a request the backend refused outright (HTTP error): no order was created. */
export function errorFeedback(error: { code: string; message: string }): OrderFeedback {
  return {
    kind: 'error',
    label: FEEDBACK_LABEL.error,
    title: `Order not accepted: ${error.message}`,
    detail: error.code,
  }
}

/** Live-region role: refusals interrupt (alert); everything else is a polite status. */
export function feedbackRole(kind: FeedbackKind): 'alert' | 'status' {
  return kind === 'rejected' || kind === 'error' ? 'alert' : 'status'
}
