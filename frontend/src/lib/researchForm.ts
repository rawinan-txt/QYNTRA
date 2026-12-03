import type {
  GridSpec,
  ObjectiveId,
  ResearchConfigInfo,
  ResearchKind,
  ResearchRequest,
  StrategyInfo,
  Timeframe,
  WalkForwardMode,
} from '../api/types'
import {
  buildBase,
  dateToIso,
  defaultForm,
  isDate,
  parseNumber,
  validateBase,
  type BaseForm,
  type FormErrors,
} from './backtestForm'
import { countCombinations, defaultGridInputs, parseParamGrid, type GridInput } from './researchGrid'

export interface ResearchForm {
  kind: ResearchKind
  strategyId: string
  timeframe: Timeframe
  start: string
  end: string
  objective: ObjectiveId
  minTrades: string
  finalists: string
  maxCombinations: string
  timeBudget: string
  trainPct: string
  validationPct: string
  testPct: string
  wfMode: WalkForwardMode
  folds: string
  initialTrainPct: string
  grid: Record<string, GridInput>
  base: BaseForm
}

export function defaultResearchForm(
  cfg: ResearchConfigInfo,
  strategies: readonly StrategyInfo[],
): ResearchForm {
  const s = strategies[0]
  const d = cfg.defaults
  const b = defaultForm(strategies)
  return {
    kind: 'optimize',
    strategyId: s?.id ?? '',
    timeframe: 'H4',
    start: '',
    end: '',
    objective: d.objective,
    minTrades: String(d.min_trades),
    finalists: String(d.finalists),
    maxCombinations: String(d.max_combinations),
    timeBudget: String(d.time_budget_s),
    trainPct: String(d.split.train_pct),
    validationPct: String(d.split.validation_pct),
    testPct: String(d.split.test_pct),
    wfMode: d.walk_forward.mode,
    folds: String(d.walk_forward.folds),
    initialTrainPct: String(d.walk_forward.initial_train_pct),
    grid: defaultGridInputs(s?.params ?? [], s ? cfg.default_grids[s.id] : undefined),
    base: {
      direction: b.direction,
      capital: b.capital,
      sizingMode: b.sizingMode,
      lots: b.lots,
      riskPercent: b.riskPercent,
      percent: b.percent,
      maxLeverage: b.maxLeverage,
      spread: b.spread,
      slippage: b.slippage,
      commission: b.commission,
      stopLoss: b.stopLoss,
      takeProfit: b.takeProfit,
    },
  }
}

export interface ResearchValidation {
  errors: FormErrors
  warnings: string[]
  /** Values per parameter (empty arrays where invalid). */
  values: Record<string, number[]>
  raw: number
  valid: number | null
}

function intIn(errors: FormErrors, key: string, label: string, raw: string, min: number, max: number) {
  const n = parseNumber(raw)
  if (n === null || !Number.isInteger(n)) errors[key] = `${label} must be a whole number`
  else if (n < min || n > max) errors[key] = `${label} must be between ${min} and ${max}`
}

/** Full client-side validation incl. live combination counts (docs/RESEARCH.md §2–§3). */
export function validateResearch(
  form: ResearchForm,
  strategy: StrategyInfo | undefined,
  cfg: ResearchConfigInfo,
): ResearchValidation {
  const errors: FormErrors = {}
  const warnings: string[] = []
  const values: Record<string, number[]> = {}
  const out = (raw = 0, valid: number | null = 0): ResearchValidation => ({ errors, warnings, values, raw, valid })
  if (!strategy) {
    errors.strategy = 'Select a strategy'
    return out()
  }
  const L = cfg.limits

  // Grid
  for (const p of strategy.params) {
    const g = form.grid[p.name] ?? { start: '', stop: '', step: '' }
    const r = parseParamGrid(p, g)
    values[p.name] = r.values
    if (r.error) errors[`grid.${p.name}`] = r.error
  }
  const order = strategy.params.map((p) => p.name)
  const gridOk = order.every((n) => !errors[`grid.${n}`])
  let raw = 0
  let valid: number | null = 0
  if (gridOk) {
    const c = countCombinations(order, values, strategy.constraints)
    raw = c.raw
    valid = c.valid
    if (raw > L.max_raw_combinations) {
      errors.limits = `Raw combinations (${raw.toLocaleString('en-US')}) exceed the limit of ${L.max_raw_combinations.toLocaleString('en-US')}. Use fewer values or a larger step.`
    } else if (valid === 0) {
      errors.limits = 'No parameter combination satisfies the strategy constraints.'
    }
  }

  // Search limits
  intIn(errors, 'maxCombinations', 'Max combinations', form.maxCombinations, 1, L.max_combinations)
  const maxComb = parseNumber(form.maxCombinations)
  if (!errors.limits && valid !== null && maxComb !== null && !errors.maxCombinations && valid > maxComb) {
    errors.limits = `Valid combinations (${valid}) exceed max combinations (${maxComb}). Reduce the grid or raise the limit (hard max ${L.max_combinations}).`
  }
  intIn(errors, 'minTrades', 'Min trades', form.minTrades, 1, 1000)
  intIn(errors, 'timeBudget', 'Time budget (s)', form.timeBudget, 1, L.max_time_budget_s)

  if (form.kind === 'optimize') {
    intIn(errors, 'finalists', 'Finalists', form.finalists, 1, 50)
    intIn(errors, 'trainPct', 'Train %', form.trainPct, 40, 80)
    intIn(errors, 'validationPct', 'Validation %', form.validationPct, 10, 30)
    intIn(errors, 'testPct', 'Test %', form.testPct, 10, 30)
    const sum = ['trainPct', 'validationPct', 'testPct'].map((k) => parseNumber(form[k as 'trainPct']))
    if (sum.every((v) => v !== null) && !errors.trainPct && !errors.validationPct && !errors.testPct) {
      const total = (sum as number[]).reduce((a, b) => a + b, 0)
      if (total !== 100) errors.split = `Train + validation + test must equal 100 (currently ${total}).`
    }
  } else {
    intIn(errors, 'testPct', 'Holdout (test) %', form.testPct, 10, 30)
    intIn(errors, 'folds', 'Folds', form.folds, L.min_folds, L.max_folds)
    intIn(errors, 'initialTrainPct', 'Initial train %', form.initialTrainPct, 20, 80)
    const folds = parseNumber(form.folds)
    if (valid !== null && folds !== null && !errors.folds && !errors.limits && valid * folds > L.max_walk_forward_evaluations) {
      errors.limits = `Walk-forward needs ${valid} × ${folds} = ${valid * folds} evaluations; the limit is ${L.max_walk_forward_evaluations}.`
    }
  }

  // Period
  if (form.start && !isDate(form.start)) errors.start = 'Start must be a valid date'
  if (form.end && !isDate(form.end)) errors.end = 'End must be a valid date'
  if (!errors.start && !errors.end && form.start && form.end && form.start > form.end) {
    errors.end = 'End must not be before start'
  }

  Object.assign(errors, validateBase(form.base))

  // Warnings
  if (valid !== null && valid > 100) {
    warnings.push(
      `${valid} trials: the best of many trials is biased upward. Larger grids make a lucky in-sample result more likely.`,
    )
  }
  if (valid === null && raw > 0 && !errors.limits) warnings.push('Valid combination count not computed (very large grid).')
  if (valid !== null && maxComb !== null && valid <= maxComb && valid > maxComb * 0.8) {
    warnings.push(`Valid combinations are close to the max-combinations limit (${valid}/${maxComb}).`)
  }
  return out(raw, valid)
}

/** Build the POST body. Call only when validateResearch returned no errors. */
export function buildResearchRequest(
  form: ResearchForm,
  strategy: StrategyInfo,
  symbol = 'XAUUSD',
): ResearchRequest {
  const n = (s: string) => Number(s.trim())
  const grid: Record<string, GridSpec> = {}
  for (const p of strategy.params) {
    const g = form.grid[p.name]!
    grid[p.name] = { start: n(g.start), stop: n(g.stop), step: n(g.step) }
  }
  const test = n(form.testPct)
  // Walk-forward: only test_pct (the holdout) matters; send a valid 100% split for the rest.
  const split =
    form.kind === 'optimize'
      ? { train_pct: n(form.trainPct), validation_pct: n(form.validationPct), test_pct: test }
      : { train_pct: 80 - test, validation_pct: 20, test_pct: test }
  return {
    kind: form.kind,
    symbol,
    timeframe: form.timeframe,
    start: dateToIso(form.start, 'start'),
    end: dateToIso(form.end, 'end'),
    strategy_id: form.strategyId,
    grid,
    objective: form.objective,
    min_trades: n(form.minTrades),
    max_combinations: n(form.maxCombinations),
    time_budget_s: n(form.timeBudget),
    finalists: n(form.finalists),
    split,
    walk_forward: { mode: form.wfMode, folds: n(form.folds), initial_train_pct: n(form.initialTrainPct) },
    base: buildBase(form.base),
  }
}
