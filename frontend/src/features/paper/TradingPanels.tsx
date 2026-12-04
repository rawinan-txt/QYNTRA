import { useMemo, useState } from 'react'
import type { ApiError } from '../../api/client'
import type { PaperAccount, PaperOrder, PaperPosition, PaperSession } from '../../api/types'
import { formatPlainPct, formatSignedUsd, formatUsd } from '../../lib/backtestFormat'
import { formatPrice, formatUtc } from '../../lib/format'
import {
  buildOrderRequest,
  previewOrder,
  validateModify,
  validateOrder,
  type OrderForm,
} from '../../lib/paperOrder'
import { errorFeedback, feedbackRole, orderFeedback, type OrderFeedback } from '../../lib/paperFeedback'
import { accountWarnings, formatMarginLevel, marginState, pnlTone } from '../../lib/paperFormat'
import { SPEEDS, canStepManually, describeStop, type ReplayState, type Speed } from '../../lib/paperReplay'
import { Field, NumberInput } from '../backtest/formControls'
import { Badge, Section, Segmented, TONE_CLASS } from '../research/ui'
import { Icon } from '../../components/ui/Icon'
import { Stat as UiStat } from '../../components/ui/Stat'
import { Term } from '../../components/ui/Term'
import type { OrderOutcome } from './usePaper'

export function ReplayControls({
  session,
  replay,
  onStep,
  onPlay,
  onPause,
  onSpeed,
  onAutoPause,
  onDismiss,
}: {
  session: PaperSession
  replay: ReplayState
  onStep: () => void
  onPlay: () => void
  onPause: () => void
  onSpeed: (s: Speed) => void
  onAutoPause: (v: boolean) => void
  onDismiss: () => void
}) {
  const active = session.status === 'active'
  const canPlay = active && session.cursor.has_next
  const btn =
    'inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40'
  const label = 'text-[10px] font-medium uppercase tracking-wider text-faint'
  return (
    <div className="flex flex-col gap-2 border-t border-line bg-surface px-3 py-2.5">
      <div role="group" aria-label="Replay controls" className="flex flex-wrap items-stretch gap-x-4 gap-y-2.5">
        <div className="flex flex-col gap-1">
          <span className={label}>Step</span>
          <button
            type="button"
            onClick={onStep}
            disabled={!canStepManually(replay, session)}
            title="Reveal the next candle"
            className={`${btn} border-line-strong bg-bg text-text hover:border-primary/60`}
          >
            <Icon name="chevron-right" size={14} />
            Next candle
          </button>
        </div>
        <div className="flex flex-col gap-1">
          <span className={label}>Replay</span>
          {replay.playing ? (
            <button type="button" onClick={onPause} aria-pressed className={`${btn} border-primary bg-primary-strong text-white hover:bg-primary-strong/90`}>
              <span aria-hidden="true" className="flex gap-0.5">
                <span className="h-3 w-1 rounded-sm bg-white" />
                <span className="h-3 w-1 rounded-sm bg-white" />
              </span>
              Pause
            </button>
          ) : (
            <button type="button" onClick={onPlay} disabled={!canPlay} className={`${btn} border-primary bg-primary-strong text-white hover:bg-primary-strong/90`}>
              <span aria-hidden="true" className="inline-block size-0 border-y-[6px] border-l-[10px] border-y-transparent border-l-white" />
              Play
            </button>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <span className={label}>Speed</span>
          <Segmented
            label="Speed (candles per second)"
            value={String(replay.speed) as `${Speed}`}
            onChange={(v) => onSpeed(Number(v) as Speed)}
            options={SPEEDS.map((s) => ({ value: String(s) as `${Speed}`, label: `${s}×` }))}
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className={label}>Safety</span>
          <label className="flex min-h-9 items-center gap-2 text-xs text-muted">
            <input type="checkbox" className="size-4 accent-[var(--color-primary-strong)]" checked={replay.autoPause} onChange={(e) => onAutoPause(e.target.checked)} />
            Auto-pause on SL / TP / stop-out
          </label>
        </div>
        <div className="num ml-auto flex flex-col justify-end text-right text-[11px] text-muted" aria-live="polite">
          <span className={label}>Position</span>
          <span>
            {replay.inFlight ? 'advancing…' : replay.playing ? 'playing' : 'paused'} · {session.cursor.candles_replayed} candles
          </span>
        </div>
      </div>
      {replay.stop && (
        <div
          role="status"
          className={`gq-reveal flex items-center gap-2 rounded border px-2.5 py-1.5 text-[11px] leading-4 ${
            replay.stop.kind === 'error' ? 'border-down/50 bg-down/10 text-text' : 'border-warn/40 bg-warn/10 text-warn'
          }`}
        >
          <span>{describeStop(replay.stop)}</span>
          <button type="button" onClick={onDismiss} className="ml-auto text-muted hover:text-text">
            Dismiss
          </button>
        </div>
      )}
    </div>
  )
}

export function AccountPanel({ account, status }: { account: PaperAccount; status: PaperSession['status'] }) {
  const warnings = accountWarnings(account, status)
  const margin = marginState(account, status)
  const marginTone = margin.tone === 'down' ? 'text-down' : margin.tone === 'warn' ? 'text-warn' : 'text-text'
  return (
    <Section title="Account (simulated)">
      <div className="grid grid-cols-2 gap-2" aria-label="Key account metrics">
        <div className="rounded-lg border border-line bg-bg px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-muted"><Term label="Equity" /></div>
          <div className="num mt-0.5 text-xl font-semibold text-text">{formatUsd(account.equity)}</div>
          <div className="num text-[11px] text-faint">Balance {formatUsd(account.balance)}</div>
        </div>
        <div className={`rounded-lg border px-3 py-2.5 ${margin.tone === 'neutral' ? 'border-line bg-bg' : margin.tone === 'warn' ? 'border-warn/60 bg-warn/10' : 'border-down/60 bg-down/10'}`}>
          <div className="text-[11px] uppercase tracking-wider text-muted"><Term label="Margin level" /></div>
          <div className={`num mt-0.5 text-xl font-semibold ${marginTone}`}>{formatMarginLevel(account.margin_level_pct)}</div>
          <div className={`text-[11px] font-medium ${margin.tone === 'neutral' ? 'text-faint' : marginTone}`}>{margin.label}</div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs" aria-label="Other account metrics">
        {(
          [
            ['Floating P&L', formatSignedUsd(account.floating_pnl), pnlTone(account.floating_pnl)],
            ['Realized P&L', formatSignedUsd(account.realized_pnl), pnlTone(account.realized_pnl)],
            ['Used margin', formatUsd(account.used_margin), 'neutral'],
            ['Free margin', formatUsd(account.free_margin), 'neutral'],
          ] as const
        ).map(([k, v, tone]) => (
          <div key={k} className="min-w-0 border-t border-line/60 pt-1.5">
            <dt className="text-[11px] text-muted"><Term label={k} /></dt>
            <dd className={`num text-[13px] font-medium ${TONE_CLASS[tone]}`}>{v}</dd>
          </div>
        ))}
      </dl>
      {warnings.map((w) => (
        <p
          key={w.text}
          role="alert"
          className={`rounded border px-3 py-1.5 text-[11px] leading-4 ${
            w.level === 'danger' ? 'border-down/60 bg-down/15 font-medium text-down' : 'border-warn/40 bg-warn/10 text-warn'
          }`}
        >
          {w.text}
        </p>
      ))}
    </Section>
  )
}

const INITIAL_ORDER: OrderForm = { side: 'buy', lots: '0.10', stopLoss: '', takeProfit: '' }

const FEEDBACK_STYLE: Record<OrderFeedback['kind'], string> = {
  pending: 'border-primary/50 bg-primary/10',
  filled: 'border-up/50 bg-up/10',
  rejected: 'border-down/60 bg-down/10',
  cancelled: 'border-line-strong bg-surface-2',
  error: 'border-down/60 bg-down/10',
}
const FEEDBACK_BADGE: Record<OrderFeedback['kind'], string> = {
  pending: 'bg-primary-strong text-white',
  filled: 'bg-up text-bg',
  rejected: 'bg-down text-bg',
  cancelled: 'bg-line-strong text-text',
  error: 'bg-down text-bg',
}

/** Acknowledgement of the backend's answer. Shown only after the response; re-pops on every new answer (keyed by nonce). */
function OrderAck({ feedback, nonce }: { feedback: OrderFeedback; nonce: number }) {
  return (
    <div
      key={nonce}
      role={feedbackRole(feedback.kind)}
      className={`gq-pop flex items-start gap-2 rounded-md border px-2.5 py-2 text-[11px] leading-4 text-text ${FEEDBACK_STYLE[feedback.kind]}`}
    >
      <span className={`mt-px shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${FEEDBACK_BADGE[feedback.kind]}`}>
        {feedback.label}
      </span>
      <span className="min-w-0">
        <span className="block break-words font-medium">{feedback.title}</span>
        {feedback.detail && <span className="num block text-faint">{feedback.detail}</span>}
      </span>
    </div>
  )
}

const SIDE_STYLE = {
  buy: { on: 'border-up bg-up/15 text-up ring-1 ring-up/60', off: 'border-line text-muted hover:border-up/50 hover:text-up' },
  sell: { on: 'border-down bg-down/15 text-down ring-1 ring-down/60', off: 'border-line text-muted hover:border-down/50 hover:text-down' },
} as const

export function OrderPanel({
  session,
  lastClose,
  onSubmit,
}: {
  session: PaperSession
  lastClose: number | null
  onSubmit: (req: ReturnType<typeof buildOrderRequest>) => Promise<OrderOutcome>
}) {
  const [form, setForm] = useState<OrderForm>(INITIAL_ORDER)
  const [busy, setBusy] = useState(false)
  const [ack, setAck] = useState<{ feedback: OrderFeedback; nonce: number; cursor: number } | null>(null)
  const active = session.status === 'active'
  const ctx = useMemo(
    () =>
      lastClose === null
        ? null
        : { ref: lastClose, spread: session.config.spread, leverage: session.config.leverage, freeMargin: session.account.free_margin },
    [lastClose, session.config.spread, session.config.leverage, session.account.free_margin],
  )
  const errors = ctx ? validateOrder(form, ctx) : {}
  const preview = ctx ? previewOrder(form, ctx) : null
  const invalid = Object.keys(errors).length > 0 || !ctx
  const set = <K extends keyof OrderForm>(k: K, v: OrderForm[K]) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (invalid || busy || !active) return
    setBusy(true)
    setAck(null)
    const cursor = session.cursor.t
    const { error, order } = await onSubmit(buildOrderRequest(form))
    setBusy(false)
    // Acknowledge only what the backend reported; nothing is shown as filled before the response says so.
    const feedback = error ? errorFeedback(error) : order ? orderFeedback(order) : null
    if (feedback) setAck((a) => ({ feedback, nonce: (a?.nonce ?? 0) + 1, cursor }))
  }

  const isBuy = form.side === 'buy'
  const sideKeys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      set('side', isBuy ? 'sell' : 'buy')
    }
  }

  return (
    <Section title="Order ticket">
      <form onSubmit={submit} noValidate className="flex flex-col gap-2.5 text-xs" aria-label="Order ticket">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-faint">Market order</span>
          <span className="text-[11px] text-faint">Fills at next candle open</span>
        </div>
        <div role="radiogroup" aria-label="Side" onKeyDown={sideKeys} className="grid grid-cols-2 gap-2">
          {(['buy', 'sell'] as const).map((side) => {
            const on = form.side === side
            return (
              <button
                key={side}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                onClick={() => set('side', side)}
                className={`flex min-h-12 flex-col items-center justify-center rounded-md border-2 px-2 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                  on ? SIDE_STYLE[side].on : SIDE_STYLE[side].off
                }`}
              >
                {side === 'buy' ? 'Buy' : 'Sell'}
                <span aria-hidden="true" className="text-[10px] font-normal opacity-80">
                  {side === 'buy' ? 'long · pay ask' : 'short · receive bid'}
                </span>
              </button>
            )
          })}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Lots" error={errors.lots}>
            <NumberInput name="lots" value={form.lots} onChange={(v) => set('lots', v)} min={0.01} max={100} step={0.01} invalid={!!errors.lots} />
          </Field>
          <Field label="Stop loss" error={errors.stopLoss}>
            <NumberInput name="stopLoss" value={form.stopLoss} onChange={(v) => set('stopLoss', v)} step={0.5} placeholder="none" invalid={!!errors.stopLoss} />
          </Field>
          <Field label="Take profit" error={errors.takeProfit}>
            <NumberInput name="takeProfit" value={form.takeProfit} onChange={(v) => set('takeProfit', v)} step={0.5} placeholder="none" invalid={!!errors.takeProfit} />
          </Field>
        </div>
        <div className="num rounded border border-line bg-bg px-2 py-1.5 text-[11px] leading-4 text-muted" aria-live="polite">
          {preview ? (
            <>
              Est. entry {formatPrice(preview.entry)} · notional {formatUsd(preview.notionalUsd, 0)}
              <br />
              Margin {formatUsd(preview.margin)}
              {preview.riskToSlUsd !== null && <> · risk to SL {formatUsd(preview.riskToSlUsd)}</>}
              {preview.rewardToTpUsd !== null && <> · reward to TP {formatUsd(preview.rewardToTpUsd)}</>}
              {preview.exceedsFreeMargin && <span className="text-down"> · exceeds free margin (will be rejected)</span>}
            </>
          ) : (
            'Enter valid lots for a margin and risk preview.'
          )}
        </div>
        <p className="text-[11px] leading-4 text-faint">
          The price shown is an estimate: the order fills at the open of the next candle, not at the last close
          ({lastClose === null ? '—' : formatPrice(lastClose)}). ASK = BID + spread ({session.config.spread.toFixed(2)}).
        </p>
        <button
          type="submit"
          disabled={invalid || busy || !active}
          className={`min-h-10 rounded-md border-2 px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40 ${
            isBuy ? 'border-up bg-up/15 text-up hover:bg-up/25' : 'border-down bg-down/15 text-down hover:bg-down/25'
          }`}
        >
          {busy ? 'Submitting…' : `${isBuy ? 'Buy' : 'Sell'} ${form.lots || ''} lots (market)`}
        </button>
        {/* The acknowledgement describes the response at the candle it was sent on. Once the replay moves on it is hidden:
            positions, the journal and the chart (all from the backend) show what happened next. */}
        {ack && ack.cursor === session.cursor.t && <OrderAck feedback={ack.feedback} nonce={ack.nonce} />}
        {!active && <p className="text-[11px] text-muted">Orders are disabled: the session is not active.</p>}
      </form>
    </Section>
  )
}

export function PendingOrders({ orders, onCancel }: { orders: readonly PaperOrder[]; onCancel: (id: number) => Promise<ApiError | null> }) {
  const [err, setErr] = useState<ApiError | null>(null)
  return (
    <Section title={`Pending orders (${orders.length}) — fill at next candle open`}>
      {orders.length === 0 ? (
        <p className="text-[11px] text-faint">No pending orders.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {orders.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-2 rounded border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-xs">
              <Badge>pending</Badge>
              <span className="num text-text">
                #{o.id} {o.type === 'close' ? `Close position #${o.position_id}` : `${o.side === 'buy' ? 'Buy' : 'Sell'} ${o.lots} lots`}
              </span>
              {o.type === 'market' && (o.stop_loss !== null || o.take_profit !== null) && (
                <span className="num text-faint">
                  SL {o.stop_loss ?? '—'} · TP {o.take_profit ?? '—'}
                </span>
              )}
              <span className="num text-faint">submitted {formatUtc(o.submitted_t)}</span>
              <button
                type="button"
                onClick={async () => setErr(await onCancel(o.id))}
                className="ml-auto rounded border border-line px-2 py-0.5 text-muted hover:text-text"
              >
                Cancel
              </button>
            </li>
          ))}
        </ul>
      )}
      {err && <p role="alert" className="text-[11px] text-down">{err.message} ({err.code})</p>}
    </Section>
  )
}

export function Positions({
  positions,
  lastClose,
  spread,
  active,
  onClose,
  onModify,
}: {
  positions: readonly PaperPosition[]
  lastClose: number | null
  spread: number
  active: boolean
  onClose: (id: number) => Promise<ApiError | null>
  onModify: (id: number, body: { stop_loss: number | null; take_profit: number | null }) => Promise<ApiError | null>
}) {
  return (
    <Section title={`Open positions (${positions.length})`}>
      {positions.length === 0 ? (
        <p className="text-[11px] text-faint">No open positions.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {positions.map((p) => (
            <PositionRow key={`${p.id}-${p.stop_loss}-${p.take_profit}`} p={p} lastClose={lastClose} spread={spread} active={active} onClose={onClose} onModify={onModify} />
          ))}
        </ul>
      )}
    </Section>
  )
}

function PositionRow({
  p,
  lastClose,
  spread,
  active,
  onClose,
  onModify,
}: {
  p: PaperPosition
  lastClose: number | null
  spread: number
  active: boolean
  onClose: (id: number) => Promise<ApiError | null>
  onModify: (id: number, body: { stop_loss: number | null; take_profit: number | null }) => Promise<ApiError | null>
}) {
  const [editing, setEditing] = useState(false)
  const [sl, setSl] = useState(p.stop_loss === null ? '' : String(p.stop_loss))
  const [tp, setTp] = useState(p.take_profit === null ? '' : String(p.take_profit))
  const [err, setErr] = useState<ApiError | null>(null)
  const errs = lastClose === null ? {} : validateModify(p.side, sl, tp, lastClose, spread)
  const bad = Object.keys(errs).length > 0

  const save = async () => {
    const e = await onModify(p.id, {
      stop_loss: sl.trim() === '' ? null : Number(sl),
      take_profit: tp.trim() === '' ? null : Number(tp),
    })
    setErr(e)
    if (!e) setEditing(false)
  }
  return (
    <li className="rounded border border-line bg-surface px-2.5 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={`font-medium ${p.side === 'long' ? 'text-up' : 'text-down'}`}>
          #{p.id} {p.side === 'long' ? 'Long' : 'Short'} {p.lots}
        </span>
        <span className="num text-muted">@ {formatPrice(p.entry_price)}</span>
        <span className="num text-muted">mark {formatPrice(p.mark_price)}</span>
        <span className={`num font-medium ${TONE_CLASS[pnlTone(p.floating_pnl)]}`}>{formatSignedUsd(p.floating_pnl)}</span>
        <span className="num text-faint">
          SL {p.stop_loss ?? '—'} · TP {p.take_profit ?? '—'} · margin {formatUsd(p.margin)}
        </span>
        {p.pending_close && <Badge>closing at next open</Badge>}
        {active && !p.pending_close && (
          <span className="ml-auto flex gap-1.5">
            <button type="button" onClick={() => setEditing((e) => !e)} className="rounded border border-line px-2 py-0.5 text-muted hover:text-text">
              {editing ? 'Cancel edit' : 'SL/TP'}
            </button>
            <button type="button" onClick={async () => setErr(await onClose(p.id))} className="rounded border border-down/50 px-2 py-0.5 text-down hover:bg-down/10">
              Close
            </button>
          </span>
        )}
      </div>
      {editing && (
        <div className="mt-2 grid grid-cols-[1fr_1fr_auto] items-start gap-2">
          <Field label="Stop loss" error={errs.stopLoss}>
            <NumberInput name={`sl-${p.id}`} value={sl} onChange={setSl} step={0.5} placeholder="none" invalid={!!errs.stopLoss} />
          </Field>
          <Field label="Take profit" error={errs.takeProfit}>
            <NumberInput name={`tp-${p.id}`} value={tp} onChange={setTp} step={0.5} placeholder="none" invalid={!!errs.takeProfit} />
          </Field>
          <button
            type="button"
            onClick={() => void save()}
            disabled={bad}
            className="mt-5 rounded border border-primary/60 px-2.5 py-1.5 text-primary hover:bg-primary/10 disabled:opacity-40"
          >
            Save
          </button>
        </div>
      )}
      {err && <p role="alert" className="mt-1 text-[11px] text-down">{err.message} ({err.code})</p>}
    </li>
  )
}

export function SummaryStats({ session }: { session: PaperSession }) {
  const s = session.summary
  return (
    <Section title="Session summary">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Key session metrics">
        <div className="rounded-lg border border-line bg-surface px-3 py-2.5">
          <UiStat label="Net profit" term value={<span className="text-xl">{formatSignedUsd(s.net_profit_usd)}</span>} tone={pnlTone(s.net_profit_usd)} />
        </div>
        <div className="rounded-lg border border-line bg-surface px-3 py-2.5">
          <UiStat label="Equity" term value={<span className="text-xl">{formatUsd(s.equity)}</span>} />
        </div>
        <div className="rounded-lg border border-line bg-surface px-3 py-2.5">
          <UiStat label="Trades" value={<span className="text-xl">{String(s.total_trades)}</span>} sub={`${s.winning_trades}W / ${s.losing_trades}L`} />
        </div>
        <div className="rounded-lg border border-line bg-surface px-3 py-2.5">
          <UiStat label="Win rate" term value={<span className="text-xl">{formatPlainPct(s.win_rate_pct)}</span>} />
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4" aria-label="Other session metrics">
        {(
          [
            ['Max drawdown', formatPlainPct(s.max_drawdown_pct), s.max_drawdown_usd === null ? undefined : formatUsd(-Math.abs(s.max_drawdown_usd))],
            ['Profit factor', s.profit_factor === null ? '—' : s.profit_factor.toFixed(2), undefined],
            ['Total costs', formatUsd(s.total_costs_usd), undefined],
            ['Candles replayed', String(s.candles_replayed), undefined],
          ] as const
        ).map(([k, v, hint]) => (
          <div key={k} className="min-w-0 border-t border-line/60 pt-1.5">
            <dt className="text-[11px] text-muted"><Term label={k} /></dt>
            <dd className="num text-[13px] font-medium text-text">{v}</dd>
            {hint && <dd className="num text-[11px] text-faint">{hint}</dd>}
          </div>
        ))}
      </dl>
    </Section>
  )
}
