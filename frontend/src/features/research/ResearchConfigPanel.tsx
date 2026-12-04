import { useMemo, useState } from 'react'
import {
  TIMEFRAMES,
  type ObjectiveId,
  type ResearchConfigInfo,
  type ResearchKind,
  type ResearchRequest,
  type StrategyInfo,
  type Timeframe,
  type WalkForwardMode,
} from '../../api/types'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import type { BaseForm } from '../../lib/backtestForm'
import { defaultGridInputs } from '../../lib/researchGrid'
import { applyPreset, RESEARCH_PRESETS } from '../../lib/researchPresets'
import { buildResearchRequest, defaultResearchForm, validateResearch, type ResearchForm } from '../../lib/researchForm'
import { BaseFields } from '../backtest/BaseFields'
import { Disclosure } from '../backtest/Disclosure'
import { DateInput, ErrorText, Field, NumberInput, SectionTitle, Select } from '../backtest/formControls'
import { Segmented } from './ui'

interface Props {
  config: ResearchConfigInfo
  strategies: readonly StrategyInfo[]
  disabled: boolean
  onRun: (req: ResearchRequest) => void
  /** Experiment kind to start with (cross-workspace "new research" request). */
  initialKind?: ResearchKind
}

/** Error keys that belong to the Basic group; everything else lives in the collapsed Advanced group. */
const isBasicError = (k: string) => k === 'start' || k === 'end' || k === 'limits' || k.startsWith('grid.')

export function ResearchConfigPanel({ config, strategies, disabled, onRun, initialKind }: Props) {
  const [form, setForm] = useState<ResearchForm>(() => ({ ...defaultResearchForm(config, strategies), ...(initialKind ? { kind: initialKind } : {}) }))
  const [submitted, setSubmitted] = useState(false)
  const [presetNote, setPresetNote] = useState<{ tone: 'ok' | 'fail'; text: string; nonce: number } | null>(null)
  const strategy = strategies.find((s) => s.id === form.strategyId)
  const v = useMemo(() => validateResearch(form, strategy, config), [form, strategy, config])
  const hasErrors = Object.keys(v.errors).length > 0
  const advancedErrors = Object.keys(v.errors).filter((k) => !isBasicError(k)).length
  const set = <K extends keyof ResearchForm>(k: K, val: ResearchForm[K]) => setForm((f) => ({ ...f, [k]: val }))
  const num = (key: keyof ResearchForm & string, label: string, min?: number, max?: number, step = 1) => (
    <Field label={label} error={v.errors[key]}>
      <NumberInput name={key} value={form[key] as string} onChange={(val) => set(key, val as never)} min={min} max={max} step={step} invalid={!!v.errors[key]} />
    </Field>
  )
  const L = config.limits

  const pickStrategy = (id: string) => {
    const s = strategies.find((x) => x.id === id)
    setForm((f) => ({ ...f, strategyId: id, grid: defaultGridInputs(s?.params ?? [], config.default_grids[id]) }))
  }
  const evals =
    v.valid === null || hasErrors ? null : form.kind === 'optimize' ? v.valid * 2 : v.valid * (Number(form.folds) || 0)

  // Presets only prefill the form (kind, strategy, timeframe, grid); nothing runs until the user presses Run.
  const presetAvailability = useMemo(
    () => RESEARCH_PRESETS.map((p) => ({ p, res: applyPreset(p, form, strategies, config) })),
    [form, strategies, config],
  )
  const choosePreset = (id: string) => {
    const hit = presetAvailability.find((x) => x.p.id === id)
    if (!hit) return
    if (hit.res.ok) {
      setForm(hit.res.form)
      setSubmitted(false)
      setPresetNote({ tone: 'ok', text: `Prefilled "${hit.p.label}" (${hit.res.strategyName}). Review the ranges, then press Run.`, nonce: (presetNote?.nonce ?? 0) + 1 })
    } else {
      setPresetNote({ tone: 'fail', text: hit.res.reason, nonce: (presetNote?.nonce ?? 0) + 1 })
    }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (disabled || hasErrors || !strategy) return
    onRun(buildResearchRequest(form, strategy))
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-full flex-col" aria-label="Research configuration">
      <div className="flex flex-1 flex-col gap-4 p-3 text-xs">
        <div>
          <h2 className="text-[15px] font-semibold text-text">Experiment setup</h2>
          <p className="text-[11px] leading-4 text-faint">Step 1 of the workflow. Runs locally on stored historical data.</p>
        </div>

        <section className="flex flex-col gap-2" aria-label="Quick start presets">
          <SectionTitle>Quick start</SectionTitle>
          <div className="flex flex-col gap-1.5">
            {presetAvailability.map(({ p, res }) => {
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={disabled || !res.ok}
                  onClick={() => choosePreset(p.id)}
                  title={res.ok ? undefined : res.reason}
                  className="gq-interactive rounded-md border border-line bg-bg/40 px-2.5 py-2 text-left hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="flex items-center justify-between gap-2 text-xs font-medium text-text">
                    {p.label}
                    <span className="text-[10px] font-normal uppercase tracking-wider text-faint">{p.kind === 'optimize' ? 'Optimize' : 'Walk-forward'}</span>
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-4 text-muted">{res.ok ? p.summary : res.reason}</span>
                </button>
              )
            })}
          </div>
          {presetNote && (
            <p key={presetNote.nonce} role="status" className={`gq-reveal text-[11px] leading-4 ${presetNote.tone === 'ok' ? 'text-muted' : 'text-warn'}`}>
              {presetNote.text}
            </p>
          )}
          <p className="text-[11px] leading-4 text-faint">Presets only fill the form below. They do not run anything.</p>
        </section>

        <section className="flex flex-col gap-2.5" aria-label="Basic settings">
          <SectionTitle>Basic</SectionTitle>
          <Segmented
            label="Experiment kind"
            block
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
            <Select label="Timeframe" value={form.timeframe} onChange={(t) => set('timeframe', t as Timeframe)} options={TIMEFRAMES.map((t) => ({ value: t, label: t }))} />
            <Select label="Objective" value={form.objective} onChange={(o) => set('objective', o as ObjectiveId)} options={config.objectives.map((o) => ({ value: o.id, label: o.label }))} />
            <DateInput label="Start (UTC)" name="start" value={form.start} onChange={(val) => set('start', val)} error={v.errors.start} />
            <DateInput label="End (UTC)" name="end" value={form.end} onChange={(val) => set('end', val)} error={v.errors.end} />
          </div>
        </section>

        <section className="flex flex-col gap-2.5" aria-label="Parameter ranges">
          <SectionTitle>Parameter ranges</SectionTitle>
          <p className="text-[11px] leading-4 text-faint">
            Every value from <b className="font-medium text-muted">From</b> to <b className="font-medium text-muted">To</b>, stepping by{' '}
            <b className="font-medium text-muted">Step</b>, is tried for each parameter. All combinations of the ranges are evaluated.
          </p>
          {strategy?.params.map((p) => {
            const g = form.grid[p.name] ?? { start: '', stop: '', step: '' }
            const err = v.errors[`grid.${p.name}`]
            const setG = (patch: Partial<typeof g>) => set('grid', { ...form.grid, [p.name]: { ...g, ...patch } })
            const count = err ? null : (v.values[p.name]?.length ?? 0)
            return (
              <fieldset key={p.name} className="rounded-md border border-line bg-bg/40 p-2.5">
                <legend className="sr-only">{p.label} range</legend>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-text">{p.label}</span>
                  <span className="num text-[11px] text-muted" aria-live="polite">
                    {count === null ? 'invalid range' : `${count} value${count === 1 ? '' : 's'}`}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {([['start', 'From'], ['stop', 'To'], ['step', 'Step']] as const).map(([k, label]) => (
                    <Field key={k} label={label}>
                      <NumberInput
                        name={`grid-${p.name}-${k}`}
                        value={g[k]}
                        onChange={(val) => setG({ [k]: val })}
                        step={k === 'step' ? p.step : p.type === 'int' ? 1 : p.step}
                        invalid={!!err}
                      />
                    </Field>
                  ))}
                </div>
                <div className="num mt-1 text-[11px] text-faint">
                  Allowed {p.min}–{p.max} ({p.type})
                </div>
                <ErrorText>{err}</ErrorText>
              </fieldset>
            )
          })}
          {strategy && strategy.constraints.length > 0 && (
            <p className="num text-[11px] text-faint">Constraints: {strategy.constraints.join('; ')}</p>
          )}
          <div className="rounded-md border border-line bg-bg p-2.5" aria-live="polite">
            <div className="num text-xs text-muted">
              Raw combinations <span className="text-text">{v.raw.toLocaleString('en-US')}</span> · valid{' '}
              <span className="text-text">{v.valid === null ? '—' : v.valid.toLocaleString('en-US')}</span>
              {evals !== null && <> · about <span className="text-text">{evals.toLocaleString('en-US')}</span> evaluations</>}
            </div>
            <div className="num mt-0.5 text-[11px] text-faint">
              Limits: valid ≤ {form.maxCombinations || '?'} (hard {L.max_combinations}), raw ≤ {L.max_raw_combinations.toLocaleString('en-US')}
              {form.kind === 'walk_forward' && `, valid × folds ≤ ${L.max_walk_forward_evaluations}`}
            </div>
          </div>
          <ErrorText>{v.errors.limits}</ErrorText>
          {v.warnings.map((w) => (
            <Banner key={w} tone="warn">{w}</Banner>
          ))}
        </section>

        <Disclosure
          title="Advanced"
          reveal={submitted && advancedErrors > 0}
          summary={advancedErrors > 0 ? <span className="text-down">{advancedErrors} to fix</span> : 'Direction, split, selection, capital, costs'}
        >
          <div className="flex flex-col gap-2">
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
          </div>
          <div className="flex flex-col gap-2">
            <SectionTitle>Selection &amp; limits</SectionTitle>
            <div className="grid grid-cols-2 gap-2">
              {num('minTrades', 'Min trades', 1, 1000)}
              {form.kind === 'optimize' && num('finalists', 'Finalists', 1, 50)}
              {num('maxCombinations', 'Max combinations', 1, L.max_combinations)}
              {num('timeBudget', 'Time budget (s)', 1, L.max_time_budget_s)}
            </div>
          </div>
          <BaseFields
            showDirection
            value={form.base}
            errors={v.errors}
            onChange={(patch: Partial<BaseForm>) => set('base', { ...form.base, ...patch })}
          />
        </Disclosure>
      </div>

      <div className="sticky bottom-0 border-t border-line bg-surface px-3 py-2.5">
        {submitted && hasErrors && <p role="status" className="mb-1.5 text-[11px] text-down">Fix the highlighted fields to run.</p>}
        <Button type="submit" variant="primary" size="lg" block loading={disabled} disabled={disabled}>
          {disabled ? 'Job in progress…' : form.kind === 'optimize' ? 'Run optimization' : 'Run walk-forward'}
        </Button>
      </div>
    </form>
  )
}
