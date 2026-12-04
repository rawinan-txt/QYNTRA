import { useMemo, useState } from 'react'
import type { ApiError } from '../../api/client'
import { TIMEFRAMES, type PaperSession, type Timeframe } from '../../api/types'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { Icon } from '../../components/ui/Icon'
import { formatUsd } from '../../lib/backtestFormat'
import { visibleErrors, withTouched } from '../../lib/formTouch'
import {
  buildSessionRequest,
  firstInvalidStep,
  SESSION_DEFAULTS,
  stepErrors,
  validateSession,
  WIZARD_STEPS,
  type SessionForm,
} from '../../lib/paperSessionForm'
import { DateInput, Field, NumberInput, Select } from '../backtest/formControls'
import { Input } from '../../components/ui/Field'

const BALANCE_PRESETS = ['1000', '10000', '100000']

interface Props {
  onCreate: (req: ReturnType<typeof buildSessionRequest>) => Promise<PaperSession | ApiError>
  onOpen: (id: string) => void
  /** Present when saved sessions exist: lets the user go back to them. */
  onCancel?: () => void
}

/** Guided 4-step setup: timeframe and start, virtual balance, leverage and costs, review and start. Same request body as before. */
export function SessionWizard({ onCreate, onOpen, onCancel }: Props) {
  const [form, setForm] = useState<SessionForm>(SESSION_DEFAULTS)
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set())
  const [tried, setTried] = useState<ReadonlySet<number>>(new Set())
  const all = useMemo(() => validateSession(form), [form])
  const current = stepErrors(all, step)
  // Errors show for touched fields, or for every field of a step the user tried to leave.
  const errors = visibleErrors(all, touched, tried.has(step))
  const touch = (k: string) => setTouched((t) => withTouched(t, k))
  const set = <K extends keyof SessionForm>(k: K, v: SessionForm[K]) => {
    touch(k)
    setForm((f) => ({ ...f, [k]: v }))
  }
  const num = (k: 'balance' | 'leverage' | 'spread' | 'slippage' | 'commission' | 'stopOut', label: string, min: number, max: number, step_: number, hint?: string) => (
    <Field label={label} error={errors[k]} hint={hint}>
      <NumberInput name={k} value={form[k]} onChange={(v) => set(k, v)} min={min} max={max} step={step_} invalid={!!errors[k]} />
    </Field>
  )

  const next = () => {
    if (Object.keys(current).length > 0) {
      setTried((t) => new Set(t).add(step))
      return
    }
    setStep((s) => Math.min(s + 1, WIZARD_STEPS.length - 1))
  }
  const start = async () => {
    const bad = firstInvalidStep(all)
    if (bad >= 0) {
      setTried((t) => new Set(t).add(bad))
      setStep(bad)
      return
    }
    if (busy) return
    setBusy(true)
    setError(null)
    const r = await onCreate(buildSessionRequest(form))
    setBusy(false)
    if ('id' in r) onOpen(r.id)
    else setError(r)
  }
  const last = step === WIZARD_STEPS.length - 1

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (last) void start()
        else next()
      }}
      noValidate
      aria-label="Create paper session"
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold text-text">New paper session</h2>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={onCancel}>
            Back to saved sessions
          </Button>
        )}
      </div>

      <ol aria-label="Setup steps" className="flex flex-wrap gap-x-1 gap-y-1.5 text-xs">
        {WIZARD_STEPS.map((s, i) => (
          <li key={s.id} aria-current={i === step ? 'step' : undefined} className="flex items-center gap-1">
            <span
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
                i === step ? 'border-primary bg-primary/15 text-text' : i < step ? 'border-line-strong text-muted' : 'border-line text-faint'
              }`}
            >
              {i < step ? <Icon name="check" size={12} className="text-up" /> : <span className="num text-[11px]">{i + 1}</span>}
              {s.title}
            </span>
            {i < WIZARD_STEPS.length - 1 && <Icon name="chevron-right" size={12} className="text-faint" />}
          </li>
        ))}
      </ol>

      <div
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={1}
        aria-valuemax={WIZARD_STEPS.length}
        aria-valuenow={step + 1}
        className="h-1 overflow-hidden rounded-full bg-line"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-[var(--dur-panel)] ease-out motion-reduce:transition-none"
          style={{ width: `${((step + 1) / WIZARD_STEPS.length) * 100}%` }}
        />
      </div>

      <div key={step} className="gq-reveal flex max-w-xl flex-col gap-3 text-xs" aria-live="polite">
        {step === 0 && (
          <>
            <h3 className="text-[13px] font-semibold text-text">Step 1. Timeframe and historical start date</h3>
            <p className="leading-5 text-muted">
              You replay stored gold history one candle at a time, starting on a date you choose. The replay is historical:
              you only ever see candles up to the replay position.
            </p>
            <Field label="Session name (optional)" error={errors.name}>
              <Input
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                maxLength={100}
                placeholder="e.g. March practice"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Select label="Candle timeframe" value={form.timeframe} onChange={(t) => set('timeframe', t as Timeframe)} options={TIMEFRAMES.map((t) => ({ value: t, label: t }))} hint="Length of one candle: H1 is one hour, H4 four hours, D1 one day." />
              <DateInput label="Start date (UTC)" name="start" value={form.start} onChange={(v) => set('start', v)} error={errors.start} />
            </div>
            <p className="text-[11px] leading-4 text-faint">
              Replay starts at the first candle on or after this date; earlier candles are shown as history (at least 50 are required).
            </p>
          </>
        )}
        {step === 1 && (
          <>
            <h3 className="text-[13px] font-semibold text-text">Step 2. Virtual balance</h3>
            <p className="leading-5 text-muted">
              The starting cash of your simulated account, in USD. It is virtual: it only sets position sizes and how fast
              margin runs out.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-48">{num('balance', 'Initial balance (USD)', 100, 10_000_000, 100)}</div>
              <div className="flex gap-1.5" role="group" aria-label="Balance presets">
                {BALANCE_PRESETS.map((p) => (
                  <Button key={p} type="button" size="sm" onClick={() => set('balance', p)} aria-pressed={form.balance === p}>
                    {Number(p).toLocaleString('en-US')}
                  </Button>
                ))}
              </div>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h3 className="text-[13px] font-semibold text-text">Step 3. Leverage and trading costs</h3>
            <p className="leading-5 text-muted">Defaults are reasonable for a first session. Each setting is explained under its field.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {num('leverage', 'Leverage (x)', 1, 500, 1, 'Leverage 100× means a position needs about 1/100 of its value as margin. Higher leverage allows bigger positions but makes margin calls come sooner.')}
              {num('stopOut', 'Stop-out level (%)', 10, 100, 1, 'If margin level (equity ÷ used margin) falls to this percentage, all positions are closed automatically.')}
              {num('spread', 'Spread (USD per oz)', 0, 50, 0.05, 'The gap between the sell and buy price. Buys fill at BID + spread; you pay it on every round trip.')}
              {num('slippage', 'Slippage (USD per oz)', 0, 50, 0.05, 'An extra adverse price move on each fill, to mimic imperfect execution.')}
              {num('commission', 'Commission (USD per lot per side)', 0, 1000, 0.5, 'A fee charged when a position opens and again when it closes. 1 lot = 100 oz.')}
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <h3 className="text-[13px] font-semibold text-text">Step 4. Review and start</h3>
            <dl className="grid gap-x-6 gap-y-1.5 rounded-md border border-line bg-bg/40 p-3 sm:grid-cols-[max-content_1fr]">
              {(
                [
                  ['Name', form.name.trim() || 'Untitled (named by start date)'],
                  ['Timeframe', form.timeframe],
                  ['Historical start (UTC)', form.start],
                  ['Virtual balance', formatUsd(Number(form.balance))],
                  ['Leverage', `${form.leverage}×`],
                  ['Stop-out level', `${form.stopOut}%`],
                  ['Spread / slippage', `${form.spread} / ${form.slippage} USD per oz`],
                  ['Commission', `${form.commission} USD per lot per side`],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-faint">{k}</dt>
                  <dd className="num text-text">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="leading-5 text-muted">
              Starting creates a session saved on this computer. You can pause, reset or delete it at any time.
            </p>
            {error && (
              <Banner tone="danger" title="Could not create the session">
                <span className="num text-down">{error.code}</span> {error.message}
              </Banner>
            )}
          </>
        )}
        {tried.has(step) && Object.keys(current).length > 0 && (
          <p role="status" className="text-[11px] text-down">Fix the highlighted fields to continue.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <Button type="button" disabled={step === 0 || busy} onClick={() => setStep((s) => Math.max(0, s - 1))}>
          Back
        </Button>
        {last ? (
          <Button type="submit" variant="primary" loading={busy} disabled={busy}>
            {busy ? 'Creating…' : 'Start simulation'}
          </Button>
        ) : (
          <Button type="submit" variant="primary">
            Next
          </Button>
        )}
        <span className="num ml-auto text-[11px] text-faint">
          Step {step + 1} of {WIZARD_STEPS.length}
        </span>
      </div>
    </form>
  )
}
