import { useMemo, useState } from 'react'
import type { ApiError } from '../../api/client'
import { TIMEFRAMES, type PaperSession, type PaperSessionSummary, type Timeframe } from '../../api/types'
import { formatUsd } from '../../lib/backtestFormat'
import { formatUtc } from '../../lib/format'
import { STATUS_LABEL, STATUS_TONE } from '../../lib/paperFormat'
import { visibleErrors, withTouched } from '../../lib/formTouch'
import { buildSessionRequest, SESSION_DEFAULTS, validateSession, type SessionForm } from '../../lib/paperSessionForm'
import { Field, NumberInput, Select } from '../backtest/formControls'
import { EmptyState, InlineError, LoadingBlock } from '../../components/layout/States'
import { Badge } from '../research/ui'
import type { SessionsState } from './usePaper'
import { ConfirmButton } from './ConfirmButton'

interface Props {
  sessions: SessionsState
  onRetry: () => void
  onOpen: (id: string) => void
  onCreate: (req: ReturnType<typeof buildSessionRequest>) => Promise<PaperSession | ApiError>
  onDelete: (id: string) => Promise<ApiError | null>
}

export function SessionManager({ sessions, onRetry, onOpen, onCreate, onDelete }: Props) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      <aside
        aria-label="New session"
        className="shrink-0 border-b border-line bg-surface lg:w-96 lg:overflow-y-auto lg:border-b-0 lg:border-r"
      >
        <CreateForm onCreate={onCreate} onOpen={onOpen} />
      </aside>
      <section aria-label="Saved sessions" className="min-w-0 bg-bg p-3 sm:p-4 lg:flex-1 lg:overflow-y-auto">
        <h2 className="mb-2 text-[10px] font-medium uppercase tracking-widest text-faint">Saved sessions</h2>
        {sessions.status === 'loading' && <LoadingBlock label="Loading sessions" />}
        {sessions.status === 'error' && (
          <InlineError error={sessions.error} networkHint="API unreachable. Start the backend to use paper trading." onRetry={onRetry} />
        )}
        {sessions.status === 'ready' && sessions.sessions.length === 0 && (
          <EmptyState title="No sessions yet">
            Create one on the left: pick a start date in the stored history and replay it candle by candle. You only
            ever see candles up to the replay position.
          </EmptyState>
        )}
        {sessions.status === 'ready' && sessions.sessions.length > 0 && (
          <ul className="flex flex-col gap-2">
            {sessions.sessions.map((s) => (
              <SessionRow key={s.id} s={s} onOpen={onOpen} onDelete={onDelete} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function SessionRow({ s, onOpen, onDelete }: { s: PaperSessionSummary; onOpen: (id: string) => void; onDelete: (id: string) => Promise<ApiError | null> }) {
  const [err, setErr] = useState<ApiError | null>(null)
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-line bg-surface px-3 py-2 text-xs">
      <span className="font-medium text-text">{s.name || s.id}</span>
      <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
      <span className="num text-muted">{s.config.timeframe}</span>
      <span className="num text-muted">at {formatUtc(s.cursor.t)}</span>
      <span className="num text-muted">equity {formatUsd(s.equity)}</span>
      <span className="num text-faint">{s.cursor.candles_replayed} candles</span>
      <span className="ml-auto flex items-center gap-2">
        <button type="button" onClick={() => onOpen(s.id)} className="rounded border border-gold/60 px-2.5 py-1 text-gold hover:bg-gold/10">
          {s.status === 'active' ? 'Resume' : 'Open'}
        </button>
        <ConfirmButton label="Delete" confirmLabel="Confirm delete" onConfirm={async () => setErr(await onDelete(s.id))} danger />
      </span>
      {err && (
        <span role="alert" className="basis-full text-[11px] text-down">
          {err.message} ({err.code})
        </span>
      )}
    </li>
  )
}

function CreateForm({ onCreate, onOpen }: { onCreate: Props['onCreate']; onOpen: (id: string) => void }) {
  const [form, setForm] = useState<SessionForm>(SESSION_DEFAULTS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set())
  const [submitted, setSubmitted] = useState(false)
  const all = useMemo(() => validateSession(form), [form])
  const errors = useMemo(() => visibleErrors(all, touched, submitted), [all, touched, submitted])
  const bad = Object.keys(all).length > 0
  const touch = (k: string) => setTouched((t) => withTouched(t, k))
  const set = <K extends keyof SessionForm>(k: K, v: SessionForm[K]) => {
    touch(k)
    setForm((f) => ({ ...f, [k]: v }))
  }
  const num = (k: 'balance' | 'leverage' | 'spread' | 'slippage' | 'commission' | 'stopOut', label: string, min: number, max: number, step: number) => (
    <Field label={label} error={errors[k]}>
      <NumberInput name={k} value={form[k]} onChange={(v) => set(k, v)} min={min} max={max} step={step} invalid={!!errors[k]} />
    </Field>
  )
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (bad || busy) return
    setBusy(true)
    setError(null)
    const r = await onCreate(buildSessionRequest(form))
    setBusy(false)
    if ('id' in r) onOpen(r.id)
    else setError(r)
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 p-3 text-xs" aria-label="Create paper session">
      <h2 className="text-[10px] font-medium uppercase tracking-widest text-faint">New session</h2>
      <Field label="Name (optional)" error={errors.name}>
        <input
          value={form.name}
          onChange={(e) => set('name', e.target.value)}
          maxLength={100}
          placeholder="e.g. March practice"
          className="w-full rounded border border-line bg-bg px-2 py-1.5 text-text placeholder:text-faint"
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Select label="Timeframe" value={form.timeframe} onChange={(t) => set('timeframe', t as Timeframe)} options={TIMEFRAMES.map((t) => ({ value: t, label: t }))} />
        <Field label="Start date (UTC)" error={errors.start}>
          <input
            type="date"
            value={form.start}
            onChange={(e) => set('start', e.target.value)}
            onBlur={() => touch('start')}
            aria-invalid={!!errors.start}
            aria-required
            className="num w-full rounded border border-line bg-bg px-2 py-1.5 text-text"
          />
        </Field>
      </div>
      <p className="text-[11px] leading-4 text-faint">
        Replay starts at the first candle on or after this date; earlier candles are shown as history (at least 50 are
        required).
      </p>
      <div className="grid grid-cols-2 gap-2">
        {num('balance', 'Initial balance (USD)', 100, 10_000_000, 100)}
        {num('leverage', 'Leverage (x)', 1, 500, 1)}
        {num('spread', 'Spread /oz', 0, 50, 0.05)}
        {num('slippage', 'Slippage /oz', 0, 50, 0.05)}
        {num('commission', 'Commission /lot/side', 0, 1000, 0.5)}
        {num('stopOut', 'Stop-out level %', 10, 100, 1)}
      </div>
      {error && (
        <div role="alert" className="rounded border border-down/50 bg-down/10 p-2 text-[11px] leading-4 text-text">
          <span className="num text-down">{error.code}</span> {error.message}
        </div>
      )}
      <button
        type="submit"
        disabled={busy}
        className="rounded border border-gold/60 bg-gold/10 px-3 py-2 text-xs font-medium text-gold transition-colors hover:bg-gold/20 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? 'Creating…' : 'Create session'}
      </button>
      {submitted && bad && (
        <p role="status" className="text-[11px] text-down">Fix the highlighted fields to create the session.</p>
      )}
      <p className="text-[10px] text-faint">Simulated · historical replay. No live prices, no real orders.</p>
    </form>
  )
}
