import { useMemo, useState } from 'react'
import { TIMEFRAMES, type ResearchConfigInfo, type StrategyInfo, type Timeframe, type TradeDirection, type WalkForwardMode, type ObjectiveId } from '../../api/types'
import type { BaseForm } from '../../lib/backtestForm'
import { defaultGridInputs } from '../../lib/researchGrid'
import {
  buildResearchRequest,
  defaultResearchForm,
  validateResearch,
  type ResearchForm,
} from '../../lib/researchForm'
import type { ResearchRequest } from '../../api/types'
import { BaseFields } from '../backtest/BaseFields'
import { ErrorText, Field, NumberInput, SectionTitle, Select } from '../backtest/formControls'
import { Segmented } from './ui'

interface Props {
  config: ResearchConfigInfo
  strategies: readonly StrategyInfo[]
  disabled: boolean
  onRun: (req: ResearchRequest) => void
}

const DIRECTIONS: { value: TradeDirection; label: string }[] = [
  { value: 'both', label: 'Long & short' },
  { value: 'long_only', label: 'Long only' },
  { value: 'short_only', label: 'Short only' },
]

export function ResearchConfigPanel({ config, strategies, disabled, onRun }: Props) {
  const [form, setForm] = useState<ResearchForm>(() => defaultResearchForm(config, strategies))
  const [submitted, setSubmitted] = useState(false)
  const strategy = strategies.find((s) => s.id === form.strategyId)
  const v = useMemo(() => validateResearch(form, strategy, config), [form, strategy, config])
  const hasErrors = Object.keys(v.errors).length > 0
  const set = <K extends keyof ResearchForm>(k: K, val: ResearchForm[K]) => setForm((f) => ({ ...f, [k]: val }))
  const num = (key: keyof ResearchForm & string, label: string, min?: number, max?: number, step = 1) => (
    <Field label={label} error={v.errors[key]}>
      <NumberInput
        name={key}
        value={form[key] as string}
        onChange={(val) => set(key, val as never)}
        min={min}
        max={max}
        step={step}
        invalid={!!v.errors[key]}
      />
    </Field>
  )
  const L = config.limits

  const pickStrategy = (id: string) => {
    const s = strategies.find((x) => x.id === id)
    setForm((f) => ({ ...f, strategyId: id, grid: defaultGridInputs(s?.params ?? [], config.default_grids[id]) }))
  }
  const evals =
    v.valid === null || hasErrors
      ? null
      : form.kind === 'optimize'
        ? v.valid * 2
        : v.valid * (Number(form.folds) || 0)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (disabled || hasErrors || !strategy) return
    onRun(buildResearchRequest(form, strategy))
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 p-3 text-xs" aria-label="Research configuration">
      <section className="flex flex-col gap-2">
        <SectionTitle>Experiment</SectionTitle>
        <Segmented
          label="Experiment kind"
          value={form.kind}
          onChange={(k) => set('kind', k)}
          options={[
            { value: 'optimize', label: 'Optimize' },
            { value: 'walk_forward', label: 'Walk-forward' },
          ]}
        />
        <p className="text-[11px] leading-4 text-faint">
          {form.kind === 'optimize'
            ? 'Rank parameter sets on train, choose among finalists on validation, then evaluate the frozen choice once on the untouched test segment.'
            : 'Re-select parameters on each training window and test on the window that follows. The final holdout is excluded.'}
        </p>
        <Select
          label="Strategy"
          value={form.strategyId}
          onChange={pickStrategy}
          options={strategies.map((s) => ({ value: s.id, label: s.name }))}
        />
        <div className="grid grid-cols-2 gap-2">
          <Select
            label="Timeframe"
            value={form.timeframe}
            onChange={(t) => set('timeframe', t as Timeframe)}
            options={TIMEFRAMES.map((t) => ({ value: t, label: t }))}
          />
          <Select
            label="Objective"
            value={form.objective}
            onChange={(o) => set('objective', o as ObjectiveId)}
            options={config.objectives.map((o) => ({ value: o.id, label: o.label }))}
          />
          <Field label="Start (UTC)" error={v.errors.start}>
            <input type="date" value={form.start} onChange={(e) => set('start', e.target.value)} aria-invalid={!!v.errors.start} className="num w-full rounded border border-line bg-bg px-2 py-1.5 text-text" />
          </Field>
          <Field label="End (UTC)" error={v.errors.end}>
            <input type="date" value={form.end} onChange={(e) => set('end', e.target.value)} aria-invalid={!!v.errors.end} className="num w-full rounded border border-line bg-bg px-2 py-1.5 text-text" />
          </Field>
        </div>
        <Select
          label="Direction"
          value={form.base.direction}
          onChange={(d) => set('base', { ...form.base, direction: d as TradeDirection })}
          options={DIRECTIONS}
        />
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>Parameter ranges</SectionTitle>
        {strategy?.params.map((p) => {
          const g = form.grid[p.name] ?? { start: '', stop: '', step: '' }
          const err = v.errors[`grid.${p.name}`]
          const setG = (patch: Partial<typeof g>) => set('grid', { ...form.grid, [p.name]: { ...g, ...patch } })
          return (
            <div key={p.name} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between">
                <span className="text-muted">{p.label}</span>
                <span className="num text-[10px] text-faint">
                  {err ? '—' : `${v.values[p.name]?.length ?? 0} values`} · {p.type} {p.min}–{p.max}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['start', 'stop', 'step'] as const).map((k) => (
                  <NumberInput key={k} name={`grid-${p.name}-${k}`} value={g[k]} onChange={(val) => setG({ [k]: val })} step={k === 'step' ? p.step : p.type === 'int' ? 1 : p.step} invalid={!!err} placeholder={k} />
                ))}
              </div>
              <ErrorText>{err}</ErrorText>
            </div>
          )
        })}
        {strategy && strategy.constraints.length > 0 && (
          <p className="num text-[10px] text-faint">Constraints: {strategy.constraints.join('; ')}</p>
        )}
        <div className="rounded border border-line bg-bg p-2" aria-live="polite">
          <div className="num text-[11px] text-muted">
            Raw combinations <span className="text-text">{v.raw.toLocaleString('en-US')}</span> · valid{' '}
            <span className="text-text">{v.valid === null ? '—' : v.valid.toLocaleString('en-US')}</span>
            {evals !== null && <> · ≈ {evals.toLocaleString('en-US')} evaluations</>}
          </div>
          <div className="num text-[10px] text-faint">
            Limits: valid ≤ {form.maxCombinations || '?'} (hard {L.max_combinations}), raw ≤ {L.max_raw_combinations.toLocaleString('en-US')}
            {form.kind === 'walk_forward' && `, valid × folds ≤ ${L.max_walk_forward_evaluations}`}
          </div>
        </div>
        <ErrorText>{v.errors.limits}</ErrorText>
        {v.warnings.map((w) => (
          <p key={w} className="rounded border border-gold/30 bg-gold/5 px-2 py-1 text-[11px] leading-4 text-gold">{w}</p>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>{form.kind === 'optimize' ? 'Split (chronological, %)' : 'Walk-forward'}</SectionTitle>
        {form.kind === 'optimize' ? (
          <>
            <div className="grid grid-cols-3 gap-2">
              {num('trainPct', 'Train', 40, 80)}
              {num('validationPct', 'Validation', 10, 30)}
              {num('testPct', 'Test', 10, 30)}
            </div>
            <ErrorText>{v.errors.split}</ErrorText>
          </>
        ) : (
          <>
            <Select
              label="Mode"
              value={form.wfMode}
              onChange={(m) => set('wfMode', m as WalkForwardMode)}
              options={[
                { value: 'rolling', label: 'Rolling' },
                { value: 'expanding', label: 'Expanding' },
              ]}
            />
            <div className="grid grid-cols-3 gap-2">
              {num('folds', 'Folds', L.min_folds, L.max_folds)}
              {num('initialTrainPct', 'Initial train %', 20, 80)}
              {num('testPct', 'Holdout %', 10, 30)}
            </div>
          </>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>Selection &amp; limits</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {num('minTrades', 'Min trades', 1, 1000)}
          {form.kind === 'optimize' && num('finalists', 'Finalists', 1, 50)}
          {num('maxCombinations', 'Max combinations', 1, L.max_combinations)}
          {num('timeBudget', 'Time budget (s)', 1, L.max_time_budget_s)}
        </div>
      </section>

      <BaseFields
        value={form.base}
        errors={v.errors}
        onChange={(patch: Partial<BaseForm>) => set('base', { ...form.base, ...patch })}
      />

      <div className="sticky bottom-0 -mx-3 border-t border-line bg-surface px-3 py-2">
        {submitted && hasErrors && (
          <p role="status" className="mb-1.5 text-[11px] text-down">Fix the highlighted fields to run.</p>
        )}
        <button
          type="submit"
          disabled={disabled}
          className="w-full rounded border border-gold/60 bg-gold/10 px-3 py-2 text-xs font-medium text-gold transition-colors hover:bg-gold/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {disabled ? 'Job in progress…' : form.kind === 'optimize' ? 'Run optimization' : 'Run walk-forward'}
        </button>
      </div>
    </form>
  )
}
