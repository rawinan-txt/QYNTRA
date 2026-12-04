import { parseNumber } from './backtestForm'

export const LOT_SIZE_OZ = 100
export const MIN_LOTS = 0.01
export const MAX_LOTS = 100

export type OrderSide = 'buy' | 'sell'

export interface OrderForm {
  side: OrderSide
  lots: string
  stopLoss: string
  takeProfit: string
}

export interface OrderContext {
  /** Reference = last revealed close (BID). */
  ref: number
  spread: number
  leverage: number
  /** Optional: used for a free-margin warning in the preview. */
  freeMargin?: number
}

export type OrderErrors = Partial<Record<'lots' | 'stopLoss' | 'takeProfit', string>>

export interface OrderPreview {
  /** Estimated entry (before slippage): buy = ref + spread (ASK), sell = ref (BID). */
  entry: number
  notionalUsd: number
  /** margin = lots * 100 * price / leverage */
  margin: number
  /** Distance to SL times quantity, USD (null without SL). Excludes costs. */
  riskToSlUsd: number | null
  rewardToTpUsd: number | null
  exceedsFreeMargin: boolean
}

/** Whole number of 0.01-lot steps, tolerant of float representation. */
export function isLotStep(lots: number): boolean {
  const steps = lots * 100
  return Math.abs(steps - Math.round(steps)) < 1e-6
}

/** Margin required for an order: lots * 100 * price / leverage. */
export function requiredMargin(lots: number, price: number, leverage: number): number {
  return (lots * LOT_SIZE_OZ * price) / leverage
}

/**
 * Client-side validation mirroring docs/PAPER_TRADING.md section 3 (against ref = last revealed close):
 * buy needs SL < ref + spread and TP > ref + spread; sell needs SL > ref and TP < ref.
 * The server stays authoritative.
 */
export function validateOrder(form: OrderForm, ctx: OrderContext): OrderErrors {
  const errors: OrderErrors = {}
  const lots = parseNumber(form.lots)
  if (lots === null) errors.lots = 'Lots must be a number'
  else if (lots < MIN_LOTS || lots > MAX_LOTS) errors.lots = `Lots must be between ${MIN_LOTS} and ${MAX_LOTS}`
  else if (!isLotStep(lots)) errors.lots = 'Lots must be in steps of 0.01'

  const ask = ctx.ref + ctx.spread
  const check = (key: 'stopLoss' | 'takeProfit', label: string, raw: string) => {
    if (raw.trim() === '') return
    const v = parseNumber(raw)
    if (v === null || v <= 0) {
      errors[key] = `${label} must be a positive price`
      return
    }
    if (form.side === 'buy') {
      if (key === 'stopLoss' && !(v < ask)) errors[key] = `Buy stop loss must be below ${fmt(ask)} (ASK)`
      if (key === 'takeProfit' && !(v > ask)) errors[key] = `Buy take profit must be above ${fmt(ask)} (ASK)`
    } else {
      if (key === 'stopLoss' && !(v > ctx.ref)) errors[key] = `Sell stop loss must be above ${fmt(ctx.ref)}`
      if (key === 'takeProfit' && !(v < ctx.ref)) errors[key] = `Sell take profit must be below ${fmt(ctx.ref)}`
    }
  }
  check('stopLoss', 'Stop loss', form.stopLoss)
  check('takeProfit', 'Take profit', form.takeProfit)
  return errors
}

const fmt = (n: number) => n.toFixed(2)

/** Margin and risk preview; null while lots are invalid. Estimates only (fills add slippage). */
export function previewOrder(form: OrderForm, ctx: OrderContext): OrderPreview | null {
  const lots = parseNumber(form.lots)
  if (lots === null || lots < MIN_LOTS || lots > MAX_LOTS) return null
  const entry = form.side === 'buy' ? ctx.ref + ctx.spread : ctx.ref
  const qty = lots * LOT_SIZE_OZ
  const margin = requiredMargin(lots, entry, ctx.leverage)
  const sl = parseNumber(form.stopLoss)
  const tp = parseNumber(form.takeProfit)
  return {
    entry,
    notionalUsd: qty * entry,
    margin,
    riskToSlUsd: sl === null || sl <= 0 ? null : Math.abs(entry - sl) * qty,
    rewardToTpUsd: tp === null || tp <= 0 ? null : Math.abs(tp - entry) * qty,
    exceedsFreeMargin: ctx.freeMargin !== undefined && margin > ctx.freeMargin,
  }
}

/** Build the POST body. Call only when validateOrder returned no errors. */
export function buildOrderRequest(form: OrderForm): {
  side: OrderSide
  lots: number
  stop_loss: number | null
  take_profit: number | null
} {
  const opt = (s: string) => (s.trim() === '' ? null : Number(s.trim()))
  return {
    side: form.side,
    lots: Math.round(Number(form.lots.trim()) * 100) / 100,
    stop_loss: opt(form.stopLoss),
    take_profit: opt(form.takeProfit),
  }
}

/**
 * Validate an SL/TP edit for an open position against the last close (PAPER_TRADING.md section 3):
 * long: SL < close, TP > close; short: SL > close + spread, TP < close + spread.
 * Empty string = remove the level.
 */
export function validateModify(
  side: 'long' | 'short',
  sl: string,
  tp: string,
  close: number,
  spread: number,
): { stopLoss?: string; takeProfit?: string } {
  const errors: { stopLoss?: string; takeProfit?: string } = {}
  const ref = side === 'long' ? close : close + spread
  const check = (key: 'stopLoss' | 'takeProfit', label: string, raw: string) => {
    if (raw.trim() === '') return
    const v = parseNumber(raw)
    if (v === null || v <= 0) {
      errors[key] = `${label} must be a positive price`
      return
    }
    const below = key === 'stopLoss' ? side === 'long' : side === 'short'
    if (below ? !(v < ref) : !(v > ref)) {
      errors[key] = `${label} must be ${below ? 'below' : 'above'} ${fmt(ref)}`
    }
  }
  check('stopLoss', 'Stop loss', sl)
  check('takeProfit', 'Take profit', tp)
  return errors
}
