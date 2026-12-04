import type { PaperCreateRequest, Timeframe } from '../api/types'
import { dateToIso, isDate, parseNumber, type FormErrors } from './backtestForm'

export interface SessionForm {
  name: string
  timeframe: Timeframe
  /** YYYY-MM-DD (UTC). */
  start: string
  balance: string
  leverage: string
  spread: string
  slippage: string
  commission: string
  stopOut: string
}

export const SESSION_DEFAULTS: SessionForm = {
  name: '',
  timeframe: 'H1',
  start: '',
  balance: '10000',
  leverage: '100',
  spread: '0.30',
  slippage: '0.10',
  commission: '3.50',
  stopOut: '50',
}

function range(errors: FormErrors, key: string, label: string, raw: string, min: number, max: number) {
  const n = parseNumber(raw)
  if (n === null) errors[key] = `${label} must be a number`
  else if (n < min || n > max) errors[key] = `${label} must be between ${min} and ${max}`
}

/** Limits from docs/PAPER_TRADING.md section 2. */
export function validateSession(f: SessionForm): FormErrors {
  const errors: FormErrors = {}
  if (!f.start) errors.start = 'Choose a UTC start date'
  else if (!isDate(f.start)) errors.start = 'Start must be a valid date'
  if (f.name.length > 100) errors.name = 'Name must be at most 100 characters'
  range(errors, 'balance', 'Initial balance', f.balance, 100, 10_000_000)
  range(errors, 'leverage', 'Leverage', f.leverage, 1, 500)
  range(errors, 'spread', 'Spread', f.spread, 0, 50)
  range(errors, 'slippage', 'Slippage', f.slippage, 0, 50)
  range(errors, 'commission', 'Commission', f.commission, 0, 1000)
  range(errors, 'stopOut', 'Stop-out level', f.stopOut, 10, 100)
  return errors
}

/** Call only when validateSession returned no errors. */
export function buildSessionRequest(f: SessionForm): PaperCreateRequest {
  const n = (s: string) => Number(s.trim())
  const name = f.name.trim()
  return {
    ...(name ? { name } : {}),
    timeframe: f.timeframe,
    start: dateToIso(f.start, 'start') as string,
    initial_balance: n(f.balance),
    leverage: n(f.leverage),
    spread: n(f.spread),
    slippage: n(f.slippage),
    commission_per_lot: n(f.commission),
    stop_out_level_pct: n(f.stopOut),
  }
}
