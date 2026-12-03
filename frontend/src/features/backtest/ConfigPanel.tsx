import { useMemo, useState } from 'react'
import type { ApiError } from '../../api/client'
import { TIMEFRAMES, type SizingMode, type StrategyInfo, type TradeDirection } from '../../api/types'
import {
  buildRequest,
  defaultForm,
  defaultParams,
  validateForm,
  type BacktestForm,
} from '../../lib/backtestForm'
import type { BacktestRequest } from '../../api/types'
import { ErrorText, Field, NumberInput, SectionTitle, Select } from './formControls'

interface Props {
  strategies: readonly StrategyInfo[]
  running: boolean
  error: ApiError | null
  onRun: (req: BacktestRequest) => void
  onCancel: () => void
}

const DIRECTIONS: { value: TradeDirection; label: string }[] = [
  { value: 'both', label: 'Long & short' },
  { value: 'long_only', label: 'Long only' },
  { value: 'short_only', label: 'Short only' },
]
const SIZING: { value: SizingMode; label: string }[] = [
  { value: 'fixed_lots', label: 'Fixed lots' },
  { value: 'risk_percent', label: 'Risk % of equity (needs SL)' },
  { value: 'percent_equity', label: '% of equity' },
]

export function ConfigPanel({ strategies, running, error, onRun, onCancel }: Props) {
  const [form, setForm] = useState<BacktestForm>(() => defaultForm(strategies))
  const [submitted, setSubmitted] = useState(false)

  const strategy = strategies.find((s) => s.id === form.strategyId)
  const errors = useMemo(() => validateForm(form, strategy), [form, strategy])
  const hasErrors = Object.keys(errors).length > 0
  // Show errors once the user has tried to run, or for fields they have edited (all inputs are live-validated).
  const shown = (key: string) => errors[key]

  const set = <K extends keyof BacktestForm>(key: K, value: BacktestForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const pickStrategy = (id: string) =>
    setForm((f) => ({
      ...f,
      strategyId: id,
      params: defaultParams(strategies.find((s) => s.id === id)),
    }))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (running || hasErrors) return
    onRun(buildRequest(form))
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 p-3 text-xs" aria-label="Backtest configuration">
      <section className="flex flex-col gap-2">
        <SectionTitle>Strategy</SectionTitle>
        <Select
          label="Strategy"
          value={form.strategyId}
          onChange={pickStrategy}
          options={strategies.map((s) => ({ value: s.id, label: s.name }))}
        />
        {strategy && <p className="text-[11px] leading-4 text-faint">{strategy.description}</p>}
        <div className="grid grid-cols-2 gap-2">
          {strategy?.params.map((p) => (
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
        <ErrorText>{shown('constraints')}</ErrorText>
        {strategy && strategy.constraints.length > 0 && (
          <p className="num text-[10px] text-faint">Constraints: {strategy.constraints.join('; ')}</p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>Market &amp; period</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <Select
            label="Timeframe"
            value={form.timeframe}
            onChange={(v) => set('timeframe', v as BacktestForm['timeframe'])}
            options={TIMEFRAMES.map((t) => ({ value: t, label: t }))}
          />
          <Select
            label="Direction"
            value={form.direction}
            onChange={(v) => set('direction', v as TradeDirection)}
            options={DIRECTIONS}
          />
          <Field label="Start (UTC)" error={shown('start')}>
            <input
              type="date"
              value={form.start}
              onChange={(e) => set('start', e.target.value)}
              aria-invalid={!!shown('start')}
              className="num w-full rounded border border-line bg-bg px-2 py-1.5 text-text"
            />
          </Field>
          <Field label="End (UTC)" error={shown('end')}>
            <input
              type="date"
              value={form.end}
              onChange={(e) => set('end', e.target.value)}
              aria-invalid={!!shown('end')}
              className="num w-full rounded border border-line bg-bg px-2 py-1.5 text-text"
            />
          </Field>
        </div>
        <p className="text-[10px] text-faint">Leave dates empty to use the full stored history.</p>
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>Capital &amp; sizing</SectionTitle>
        <Field label="Initial capital (USD)" error={shown('capital')}>
          <NumberInput value={form.capital} onChange={(v) => set('capital', v)} min={100} step={100} invalid={!!shown('capital')} name="capital" />
        </Field>
        <Select
          label="Position sizing"
          value={form.sizingMode}
          onChange={(v) => set('sizingMode', v as SizingMode)}
          options={SIZING}
        />
        {form.sizingMode === 'fixed_lots' && (
          <Field label="Lots (1 lot = 100 oz)" error={shown('lots')}>
            <NumberInput value={form.lots} onChange={(v) => set('lots', v)} min={0.01} max={100} step={0.01} invalid={!!shown('lots')} name="lots" />
          </Field>
        )}
        {form.sizingMode === 'risk_percent' && (
          <Field label="Risk per trade (%)" error={shown('riskPercent')}>
            <NumberInput value={form.riskPercent} onChange={(v) => set('riskPercent', v)} min={0.01} max={100} step={0.1} invalid={!!shown('riskPercent')} name="riskPercent" />
          </Field>
        )}
        {form.sizingMode === 'percent_equity' && (
          <Field label="Equity per trade (%)" error={shown('percent')}>
            <NumberInput value={form.percent} onChange={(v) => set('percent', v)} min={1} max={1000} step={1} invalid={!!shown('percent')} name="percent" />
          </Field>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>Costs (USD)</SectionTitle>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Spread /oz" error={shown('spread')}>
            <NumberInput value={form.spread} onChange={(v) => set('spread', v)} min={0} max={50} step={0.05} invalid={!!shown('spread')} name="spread" />
          </Field>
          <Field label="Slippage /oz" error={shown('slippage')}>
            <NumberInput value={form.slippage} onChange={(v) => set('slippage', v)} min={0} max={50} step={0.05} invalid={!!shown('slippage')} name="slippage" />
          </Field>
          <Field label="Comm. /lot" error={shown('commission')}>
            <NumberInput value={form.commission} onChange={(v) => set('commission', v)} min={0} max={1000} step={0.5} invalid={!!shown('commission')} name="commission" />
          </Field>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>Risk (optional, USD/oz from entry)</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Stop loss" error={shown('stopLoss')}>
            <NumberInput value={form.stopLoss} onChange={(v) => set('stopLoss', v)} min={0} step={1} placeholder="none" invalid={!!shown('stopLoss')} name="stopLoss" />
          </Field>
          <Field label="Take profit" error={shown('takeProfit')}>
            <NumberInput value={form.takeProfit} onChange={(v) => set('takeProfit', v)} min={0} step={1} placeholder="none" invalid={!!shown('takeProfit')} name="takeProfit" />
          </Field>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded border border-down/50 bg-down/10 p-2 text-[11px] leading-4 text-text">
          <span className="num text-down">{error.code}</span> {error.message}
        </div>
      )}
      {submitted && hasErrors && (
        <p role="status" className="text-[11px] text-down">Fix the highlighted fields to run.</p>
      )}

      <div className="sticky bottom-0 -mx-3 flex gap-2 border-t border-line bg-surface px-3 py-2">
        <button
          type="submit"
          disabled={running || hasErrors}
          className="flex-1 rounded border border-gold/60 bg-gold/10 px-3 py-2 text-xs font-medium text-gold transition-colors hover:bg-gold/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {running ? 'Running…' : 'Run backtest'}
        </button>
        {running && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-line px-3 py-2 text-xs text-muted transition-colors hover:text-text"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
