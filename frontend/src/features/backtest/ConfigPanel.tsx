import { useMemo, useState } from 'react'
import type { ApiError } from '../../api/client'
import { TIMEFRAMES, type BacktestRequest, type StrategyInfo } from '../../api/types'
import { Button } from '../../components/ui/Button'
import { Banner } from '../../components/ui/Banner'
import { buildRequest, defaultForm, defaultParams, validateForm, type BacktestForm } from '../../lib/backtestForm'
import { BaseFields } from './BaseFields'
import { Disclosure } from './Disclosure'
import { DateInput, ErrorText, Field, NumberInput, SectionTitle, Select } from './formControls'

interface Props {
  strategies: readonly StrategyInfo[]
  running: boolean
  error: ApiError | null
  onRun: (req: BacktestRequest) => void
  onCancel: () => void
}

export function ConfigPanel({ strategies, running, error, onRun, onCancel }: Props) {
  const [form, setForm] = useState<BacktestForm>(() => defaultForm(strategies))
  const [submitted, setSubmitted] = useState(false)

  const strategy = strategies.find((s) => s.id === form.strategyId)
  const errors = useMemo(() => validateForm(form, strategy), [form, strategy])
  const hasErrors = Object.keys(errors).length > 0
  const shown = (key: string) => errors[key]
  // Advanced fields are collapsed by default, so an error there must be visible on the group header.
  const advancedErrors = Object.keys(errors).filter(
    (k) => !(k.startsWith('param.') || k === 'constraints' || k === 'start' || k === 'end'),
  ).length

  const set = <K extends keyof BacktestForm>(key: K, value: BacktestForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const pickStrategy = (id: string) =>
    setForm((f) => ({ ...f, strategyId: id, params: defaultParams(strategies.find((s) => s.id === id)) }))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (running || hasErrors) return
    onRun(buildRequest(form))
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-full flex-col" aria-label="Backtest configuration">
      <div className="flex flex-1 flex-col gap-4 p-3 text-xs">
        <div>
          <h2 className="text-[15px] font-semibold text-text">Backtest</h2>
          <p className="text-[11px] leading-4 text-faint">Replays a strategy on stored historical candles. Nothing here is live.</p>
        </div>

        <section className="flex flex-col gap-2.5" aria-label="Basic settings">
          <SectionTitle>Basic</SectionTitle>
          <Select
            label="Strategy"
            value={form.strategyId}
            onChange={pickStrategy}
            options={strategies.map((s) => ({ value: s.id, label: s.name }))}
            hint={strategy?.description}
          />
          {strategy && strategy.params.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {strategy.params.map((p) => (
                <Field key={p.name} label={p.label} error={shown(`param.${p.name}`)}>
                  <NumberInput
                    value={form.params[p.name] ?? ''}
                    onChange={(v) => set('params', { ...form.params, [p.name]: v })}
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    invalid={!!shown(`param.${p.name}`)}
                    name={`param-${p.name}`}
                  />
                </Field>
              ))}
            </div>
          )}
          <ErrorText>{shown('constraints')}</ErrorText>
          {strategy && strategy.constraints.length > 0 && (
            <p className="num text-[11px] text-faint">Constraints: {strategy.constraints.join('; ')}</p>
          )}
          <Select
            label="Timeframe"
            value={form.timeframe}
            onChange={(v) => set('timeframe', v as BacktestForm['timeframe'])}
            options={TIMEFRAMES.map((t) => ({ value: t, label: t }))}
          />
          <div className="grid grid-cols-2 gap-2">
            <DateInput label="Start (UTC)" name="start" value={form.start} onChange={(v) => set('start', v)} error={shown('start')} />
            <DateInput label="End (UTC)" name="end" value={form.end} onChange={(v) => set('end', v)} error={shown('end')} />
          </div>
          <p className="text-[11px] leading-4 text-faint">Leave the dates empty to use the full stored history.</p>
        </section>

        <Disclosure
          title="Advanced"
          summary={advancedErrors > 0 ? <span className="text-down">{advancedErrors} to fix</span> : 'Direction, capital, sizing, costs, SL/TP'}
          reveal={submitted && advancedErrors > 0}
        >
          <BaseFields showDirection value={form} errors={errors} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} />
        </Disclosure>

        {error && (
          <Banner tone="danger" title="Backtest failed">
            <span className="num text-down">{error.code}</span> {error.message}
          </Banner>
        )}
        {submitted && hasErrors && (
          <p role="status" className="text-[11px] text-down">Fix the highlighted fields to run.</p>
        )}
      </div>

      <div className="sticky bottom-0 flex gap-2 border-t border-line bg-surface px-3 py-2.5">
        <Button type="submit" variant="primary" size="lg" block loading={running} disabled={running}>
          {running ? 'Running backtest…' : 'Run backtest'}
        </Button>
        {running && (
          <Button size="lg" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}
