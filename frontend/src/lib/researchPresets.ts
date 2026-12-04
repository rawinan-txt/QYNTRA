import type { GridSpec, ParamSpec, ResearchConfigInfo, ResearchKind, StrategyInfo, Timeframe } from '../api/types'
import { gridInputFromSpec, type GridInput } from './researchGrid'
import { validateResearch, type ResearchForm } from './researchForm'

/**
 * Quick-start presets for the research form. A preset only PREFILLS the form: it never runs anything, never
 * touches dates, costs or capital, and every prefilled grid is validated with the same rules as the form itself
 * (param min/max/type, constraints such as fast < slow, grid-size and walk-forward evaluation limits).
 */
export interface ResearchPreset {
  id: string
  label: string
  /** One sentence shown on the preset button. */
  summary: string
  kind: ResearchKind
  timeframe: Timeframe
  /** Strategy ids to try, in order; the first one served by GET /strategies is used. */
  strategyIds: readonly string[]
  /** Preferred grid per strategy id. Falls back to the server default grid, then to a narrow window around the defaults. */
  grids: Record<string, Record<string, GridSpec>>
}

export const RESEARCH_PRESETS: readonly ResearchPreset[] = [
  {
    id: 'fast-trend-ema-h4',
    label: 'Fast trend scan (EMA, H4)',
    summary: 'Short EMA pairs on 4-hour bars. Small grid, quick to run.',
    kind: 'optimize',
    timeframe: 'H4',
    strategyIds: ['ema_cross'],
    grids: { ema_cross: { fast: { start: 5, stop: 30, step: 5 }, slow: { start: 40, stop: 120, step: 20 } } },
  },
  {
    id: 'mean-reversion-rsi-h1',
    label: 'Mean-reversion scan (RSI, H1)',
    summary: 'RSI thresholds on 1-hour bars with a fixed exit level.',
    kind: 'optimize',
    timeframe: 'H1',
    strategyIds: ['rsi_reversion'],
    grids: {
      rsi_reversion: {
        period: { start: 7, stop: 21, step: 7 },
        oversold: { start: 20, stop: 35, step: 5 },
        overbought: { start: 65, stop: 80, step: 5 },
        exit_level: { start: 50, stop: 50, step: 1 },
      },
    },
  },
  {
    id: 'walk-forward-check-ema-h4',
    label: 'Walk-forward check',
    summary: 'Re-select on rolling windows and test on what follows (EMA, H4).',
    kind: 'walk_forward',
    timeframe: 'H4',
    strategyIds: ['ema_cross'],
    grids: { ema_cross: { fast: { start: 5, stop: 25, step: 5 }, slow: { start: 50, stop: 150, step: 25 } } },
  },
]

/** Clamp a range into the parameter's allowed interval; int params get whole numbers. Returns null if nothing usable remains. */
export function clampRange(spec: ParamSpec, g: GridSpec): GridSpec | null {
  const whole = (v: number) => (spec.type === 'int' ? Math.round(v) : v)
  const start = Math.max(spec.min, whole(g.start))
  const stop = Math.min(spec.max, whole(g.stop))
  const step = spec.type === 'int' ? Math.max(1, Math.round(g.step)) : g.step
  if (!(step > 0) || start > stop) return null
  return { start, stop, step }
}

/** A narrow window around a parameter's default: default ± 2 steps, clamped to the spec. */
export function aroundDefault(spec: ParamSpec): GridSpec {
  const step = spec.type === 'int' ? Math.max(1, Math.round(spec.step)) : spec.step
  const start = Math.max(spec.min, spec.default - 2 * step)
  const stop = Math.min(spec.max, spec.default + 2 * step)
  return { start, stop, step }
}

function toInputs(strategy: StrategyInfo, specs: Record<string, GridSpec | null | undefined>): Record<string, GridInput> | null {
  const out: Record<string, GridInput> = {}
  for (const p of strategy.params) {
    const raw = specs[p.name]
    const g = raw ? clampRange(p, raw) : null
    if (!g) return null
    out[p.name] = gridInputFromSpec(g)
  }
  return out
}

export type PresetResult = { ok: true; form: ResearchForm; strategyName: string } | { ok: false; reason: string }

/**
 * Apply a preset to the current form. Only kind, strategy, timeframe, grid (and for walk-forward the mode and fold
 * count from the server defaults) are replaced; dates, selection limits and base config are kept. The result is
 * returned only when `validateResearch` finds no errors.
 */
export function applyPreset(
  preset: ResearchPreset,
  current: ResearchForm,
  strategies: readonly StrategyInfo[],
  config: ResearchConfigInfo,
): PresetResult {
  const strategy = preset.strategyIds.map((id) => strategies.find((s) => s.id === id)).find((s): s is StrategyInfo => !!s)
  if (!strategy) return { ok: false, reason: 'This preset needs a strategy the server does not provide.' }

  const candidates = [
    toInputs(strategy, preset.grids[strategy.id] ?? {}),
    toInputs(strategy, config.default_grids[strategy.id] ?? {}),
    toInputs(strategy, Object.fromEntries(strategy.params.map((p) => [p.name, aroundDefault(p)]))),
  ]
  const wf = config.defaults.walk_forward
  for (const grid of candidates) {
    if (!grid) continue
    const form: ResearchForm = {
      ...current,
      kind: preset.kind,
      strategyId: strategy.id,
      timeframe: preset.timeframe,
      grid,
      ...(preset.kind === 'walk_forward'
        ? { wfMode: wf.mode, folds: String(wf.folds), initialTrainPct: String(wf.initial_train_pct) }
        : {}),
    }
    if (Object.keys(validateResearch(form, strategy, config).errors).length === 0) {
      return { ok: true, form, strategyName: strategy.name }
    }
  }
  return { ok: false, reason: 'No valid parameter grid fits the current limits. Adjust the Advanced limits and try again.' }
}
