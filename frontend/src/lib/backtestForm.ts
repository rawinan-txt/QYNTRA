import type {
  BacktestRequest,
  ResearchBase,
  ParamSpec,
  SizingMode,
  StrategyInfo,
  Timeframe,
  TradeDirection,
} from '../api/types'

/** All inputs are kept as strings so users can type freely; validation converts them. */
export interface BacktestForm {
  strategyId: string
  params: Record<string, string>
  timeframe: Timeframe
  /** YYYY-MM-DD (UTC) or empty. */
  start: string
  end: string
  direction: TradeDirection
  capital: string
  sizingMode: SizingMode
  lots: string
  riskPercent: string
  percent: string
  maxLeverage: string
  spread: string
  slippage: string
  commission: string
  stopLoss: string
  takeProfit: string
}

/** Fields shared by the backtest and research configuration forms. */
export type BaseForm = Pick<
  BacktestForm,
  | 'direction'
  | 'capital'
  | 'sizingMode'
  | 'lots'
  | 'riskPercent'
  | 'percent'
  | 'maxLeverage'
  | 'spread'
  | 'slippage'
  | 'commission'
  | 'stopLoss'
  | 'takeProfit'
>

export type FormErrors = Record<string, string>

/** Contract defaults (docs/API_CONTRACT.md v1.1). */
export const FORM_DEFAULTS = {
  timeframe: 'H4' as Timeframe,
  direction: 'both' as TradeDirection,
  capital: '10000',
  sizingMode: 'fixed_lots' as SizingMode,
  lots: '0.10',
  riskPercent: '1',
  percent: '100',
  maxLeverage: '100',
  spread: '0.30',
  slippage: '0.10',
  commission: '3.50',
}

/** Contract limits. */
export const LIMITS = {
  capital: [100, 100_000_000],
  lots: [0.01, 100],
  riskPercent: [0.01, 100],
  percent: [1, 1000],
  maxLeverage: [1, 500],
  spread: [0, 50],
  slippage: [0, 50],
  commission: [0, 1000],
  risk: [0, 10_000], // exclusive lower bound
} as const

export function defaultParams(strategy: StrategyInfo | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of strategy?.params ?? []) out[p.name] = String(p.default)
  return out
}

export function defaultForm(strategies: readonly StrategyInfo[]): BacktestForm {
  const first = strategies[0]
  return {
    strategyId: first?.id ?? '',
    params: defaultParams(first),
    timeframe: FORM_DEFAULTS.timeframe,
    start: '',
    end: '',
    direction: FORM_DEFAULTS.direction,
    capital: FORM_DEFAULTS.capital,
    sizingMode: FORM_DEFAULTS.sizingMode,
    lots: FORM_DEFAULTS.lots,
    riskPercent: FORM_DEFAULTS.riskPercent,
    percent: FORM_DEFAULTS.percent,
    maxLeverage: FORM_DEFAULTS.maxLeverage,
    spread: FORM_DEFAULTS.spread,
    slippage: FORM_DEFAULTS.slippage,
    commission: FORM_DEFAULTS.commission,
    stopLoss: '',
    takeProfit: '',
  }
}

/** Strict numeric parse: returns null for empty / non-numeric / non-finite input. */
export function parseNumber(s: string): number | null {
  const t = s.trim()
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

function checkRange(
  errors: FormErrors,
  key: string,
  label: string,
  raw: string,
  min: number,
  max: number,
): number | null {
  const n = parseNumber(raw)
  if (n === null) {
    errors[key] = `${label} must be a number`
    return null
  }
  if (n < min || n > max) {
    errors[key] = `${label} must be between ${min} and ${max}`
    return null
  }
  return n
}

export function validateParam(spec: ParamSpec, raw: string): string | null {
  const n = parseNumber(raw)
  if (n === null) return `${spec.label} must be a number`
  if (spec.type === 'int' && !Number.isInteger(n)) return `${spec.label} must be a whole number`
  if (n < spec.min || n > spec.max) return `${spec.label} must be between ${spec.min} and ${spec.max}`
  return null
}

/**
 * Check a constraint chain such as "fast < slow" or "oversold < exit_level < overbought".
 * Returns an error message when violated; null when satisfied or not understood/not checkable.
 */
export function checkConstraint(constraint: string, values: Record<string, number | null>): string | null {
  const names = constraint.split('<').map((s) => s.trim())
  if (names.length < 2 || names.some((n) => !/^[A-Za-z_]\w*$/.test(n))) return null
  const nums = names.map((n) => values[n])
  if (nums.some((v) => v === undefined || v === null)) return null // already reported as a param error
  for (let i = 0; i < nums.length - 1; i++) {
    if (!((nums[i] as number) < (nums[i + 1] as number))) return `Must satisfy: ${constraint}`
  }
  return null
}

/** Validate the shared base-config fields (capital, sizing, costs, SL/TP). */
export function validateBase(form: BaseForm): FormErrors {
  const errors: FormErrors = {}
  checkRange(errors, 'capital', 'Initial capital', form.capital, ...LIMITS.capital)
  checkRange(errors, 'maxLeverage', 'Max leverage', form.maxLeverage, ...LIMITS.maxLeverage)

  if (form.sizingMode === 'fixed_lots') checkRange(errors, 'lots', 'Lots', form.lots, ...LIMITS.lots)
  if (form.sizingMode === 'risk_percent') {
    checkRange(errors, 'riskPercent', 'Risk %', form.riskPercent, ...LIMITS.riskPercent)
    if (parseNumber(form.stopLoss) === null) errors.stopLoss = 'Risk-% sizing requires a stop loss'
  }
  if (form.sizingMode === 'percent_equity') {
    checkRange(errors, 'percent', 'Equity %', form.percent, ...LIMITS.percent)
  }

  checkRange(errors, 'spread', 'Spread', form.spread, ...LIMITS.spread)
  checkRange(errors, 'slippage', 'Slippage', form.slippage, ...LIMITS.slippage)
  checkRange(errors, 'commission', 'Commission', form.commission, ...LIMITS.commission)

  for (const [key, label, raw] of [
    ['stopLoss', 'Stop loss', form.stopLoss],
    ['takeProfit', 'Take profit', form.takeProfit],
  ] as const) {
    if (raw.trim() === '' || errors[key]) continue
    const n = parseNumber(raw)
    if (n === null) errors[key] = `${label} must be a number`
    else if (n <= 0 || n > LIMITS.risk[1]) errors[key] = `${label} must be > 0 and ≤ ${LIMITS.risk[1]}`
  }
  return errors
}

export function validateForm(form: BacktestForm, strategy: StrategyInfo | undefined): FormErrors {
  const errors: FormErrors = {}
  if (!strategy) {
    errors.strategy = 'Select a strategy'
    return errors
  }

  const values: Record<string, number | null> = {}
  for (const spec of strategy.params) {
    const raw = form.params[spec.name] ?? ''
    const err = validateParam(spec, raw)
    if (err) errors[`param.${spec.name}`] = err
    values[spec.name] = err ? null : parseNumber(raw)
  }
  if (Object.keys(errors).length === 0) {
    for (const c of strategy.constraints) {
      const err = checkConstraint(c, values)
      if (err) {
        errors.constraints = err
        break
      }
    }
  }

  if (form.start && !isDate(form.start)) errors.start = 'Start must be a valid date'
  if (form.end && !isDate(form.end)) errors.end = 'End must be a valid date'
  if (!errors.start && !errors.end && form.start && form.end && form.start > form.end) {
    errors.end = 'End must not be before start'
  }

  Object.assign(errors, validateBase(form))
  return errors
}

export function isDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const ms = Date.parse(`${s}T00:00:00Z`)
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(s)
}

/** Start date -> start of that UTC day; end date -> last second of that UTC day (inclusive). */
export function dateToIso(date: string, edge: 'start' | 'end'): string | null {
  if (!date) return null
  return edge === 'start' ? `${date}T00:00:00Z` : `${date}T23:59:59Z`
}

/** Build the base config (direction, capital, sizing, costs, risk). Call only after validateBase passed. */
export function buildBase(form: BaseForm): ResearchBase {
  const num = (s: string) => Number(s.trim())
  const opt = (s: string) => (s.trim() === '' ? null : Number(s.trim()))
  return {
    direction: form.direction,
    initial_capital: num(form.capital),
    sizing: {
      mode: form.sizingMode,
      // Fields of inactive modes are ignored by the API; send contract defaults for them.
      lots: form.sizingMode === 'fixed_lots' ? num(form.lots) : Number(FORM_DEFAULTS.lots),
      risk_percent: form.sizingMode === 'risk_percent' ? num(form.riskPercent) : Number(FORM_DEFAULTS.riskPercent),
      percent: form.sizingMode === 'percent_equity' ? num(form.percent) : Number(FORM_DEFAULTS.percent),
      max_leverage: num(form.maxLeverage),
    },
    costs: {
      spread: num(form.spread),
      slippage: num(form.slippage),
      commission_per_lot: num(form.commission),
    },
    risk: { stop_loss: opt(form.stopLoss), take_profit: opt(form.takeProfit) },
  }
}

/** Build the request body. Call only when validateForm returned no errors. */
export function buildRequest(form: BacktestForm, symbol = 'XAUUSD'): BacktestRequest {
  const params: Record<string, number> = {}
  for (const [k, v] of Object.entries(form.params)) params[k] = Number(v.trim())
  const base = buildBase(form)
  return {
    symbol,
    timeframe: form.timeframe,
    start: dateToIso(form.start, 'start'),
    end: dateToIso(form.end, 'end'),
    strategy: { id: form.strategyId, params },
    direction: base.direction,
    initial_capital: base.initial_capital,
    sizing: base.sizing,
    costs: base.costs,
    risk: base.risk,
  }
}
