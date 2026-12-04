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
import { accountWarnings, formatMarginLevel, pnlTone } from '../../lib/paperFormat'
import { SPEEDS, canStepManually, describeStop, type ReplayState, type Speed } from '../../lib/paperReplay'
import { Field, NumberInput } from '../backtest/formControls'
import { Badge, Section, Segmented, Stat, TONE_CLASS } from '../research/ui'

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
    'rounded border px-3 py-1.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40'
  return (
    <div className="flex flex-col gap-2 border-t border-line bg-surface px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onStep}
          disabled={!canStepManually(replay, session)}
          title="Reveal the next candle"
          className={`${btn} border-line text-text hover:border-primary/60`}
        >
          Next candle
        </button>
        {replay.playing ? (
          <button type="button" onClick={onPause} className={`${btn} border-primary bg-primary text-white hover:bg-primary-strong`}>
            Pause
          </button>
        ) : (
          <button type="button" onClick={onPlay} disabled={!canPlay} className={`${btn} border-primary bg-primary text-white hover:bg-primary-strong`}>
            Play
          </button>
        )}
        <Segmented
          label="Speed (candles per second)"
          value={String(replay.speed) as `${Speed}`}
          onChange={(v) => onSpeed(Number(v) as Speed)}
          options={SPEEDS.map((s) => ({ value: String(s) as `${Speed}`, label: `${s}×` }))}
        />
        <label className="flex items-center gap-1.5 text-[11px] text-muted">
          <input type="checkbox" checked={replay.autoPause} onChange={(e) => onAutoPause(e.target.checked)} />
          Auto-pause on SL/TP/stop-out
        </label>
        <span className="num ml-auto text-[11px] text-muted" aria-live="polite">
          {replay.inFlight ? 'advancing…' : ''}
        </span>
      </div>
      {replay.stop && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded border px-2.5 py-1.5 text-[11px] leading-4 ${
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
  return (
    <Section title="Account (simulated)">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Balance" value={formatUsd(account.balance)} />
        <Stat label="Equity" value={formatUsd(account.equity)} />
        <Stat label="Floating P&L" value={formatSignedUsd(account.floating_pnl)} tone={pnlTone(account.floating_pnl)} />
        <Stat label="Realized P&L" value={formatSignedUsd(account.realized_pnl)} tone={pnlTone(account.realized_pnl)} />
        <Stat label="Used margin" value={formatUsd(account.used_margin)} />
        <Stat label="Free margin" value={formatUsd(account.free_margin)} />
        <Stat
          label="Margin level"
          value={formatMarginLevel(account.margin_level_pct)}
          tone={account.margin_call ? 'down' : 'neutral'}
        />
      </div>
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

export function OrderPanel({
  session,
  lastClose,
  onSubmit,
}: {
  session: PaperSession
  lastClose: number | null
  onSubmit: (req: ReturnType<typeof buildOrderRequest>) => Promise<ApiError | null>
}) {
  const [form, setForm] = useState<OrderForm>(INITIAL_ORDER)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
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
    setError(null)
    const err = await onSubmit(buildOrderRequest(form))
    setBusy(false)
    setError(err)
  }

  return (
    <Section title="Order ticket">
      <form onSubmit={submit} noValidate className="flex flex-col gap-2 text-xs" aria-label="Order ticket">
        <Segmented
          label="Side"
          value={form.side}
          onChange={(s) => set('side', s)}
          options={[
            { value: 'buy', label: 'Buy' },
            { value: 'sell', label: 'Sell' },
          ]}
        />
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
        <p className="text-[10px] leading-4 text-faint">
          Market order — fills at the next candle open; ASK = BID + spread ({session.config.spread.toFixed(2)}).
          Reference for SL/TP checks: last close {lastClose === null ? '—' : formatPrice(lastClose)}.
        </p>
        {error && (
          <div role="alert" className="rounded border border-down/50 bg-down/10 p-2 text-[11px] leading-4 text-text">
            <span className="num text-down">{error.code}</span> {error.message}
          </div>
        )}
        <button
          type="submit"
          disabled={invalid || busy || !active}
          className={`rounded border px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
            form.side === 'buy' ? 'border-up/60 bg-up/10 text-up hover:bg-up/20' : 'border-down/60 bg-down/10 text-down hover:bg-down/20'
          }`}
        >
          {busy ? 'Submitting…' : `${form.side === 'buy' ? 'Buy' : 'Sell'} ${form.lots || ''} lots (market)`}
        </button>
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
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Trades" value={String(s.total_trades)} hint={`${s.winning_trades}W / ${s.losing_trades}L`} />
        <Stat label="Win rate" value={formatPlainPct(s.win_rate_pct)} />
        <Stat label="Net profit" value={formatSignedUsd(s.net_profit_usd)} tone={pnlTone(s.net_profit_usd)} />
        <Stat label="Equity" value={formatUsd(s.equity)} />
        <Stat label="Max drawdown" value={formatPlainPct(s.max_drawdown_pct)} hint={s.max_drawdown_usd === null ? undefined : formatUsd(-Math.abs(s.max_drawdown_usd))} />
        <Stat label="Profit factor" value={s.profit_factor === null ? '—' : s.profit_factor.toFixed(2)} />
        <Stat label="Total costs" value={formatUsd(s.total_costs_usd)} />
        <Stat label="Candles replayed" value={String(s.candles_replayed)} />
      </div>
    </Section>
  )
}
