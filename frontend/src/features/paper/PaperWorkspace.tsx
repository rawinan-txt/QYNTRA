import { useCallback, useEffect, useState } from 'react'
import type { NavIntent, PaperWorkspaceProps } from '../../app/navigation'
import type { ApiError } from '../../api/client'
import type { PaperAccount, PaperSession, PaperStatus } from '../../api/types'
import { Badge } from '../../components/ui/Badge'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Dialog'
import { ErrorState, Skeleton } from '../../components/ui/Feedback'
import { Tabs } from '../../components/ui/Tabs'
import { formatPrice, formatUtc } from '../../lib/format'
import { formatMarginLevel } from '../../lib/paperFormat'
import { PAPER_ASSUMPTIONS, replayLabel, STATUS_LABEL, STATUS_TONE } from '../../lib/paperFormat'
import { EventsLog, Journal, PaperEquity } from './Journal'
import { PaperChart } from './PaperChart'
import { SessionManager } from './SessionManager'
import { AccountPanel, OrderPanel, PendingOrders, Positions, ReplayControls, SummaryStats } from './TradingPanels'
import { usePaperSession, usePaperSessions } from './usePaper'

/**
 * Paper Trading. Uses /api/v1/paper/* only (never /ohlc); the backend enforces the replay cursor.
 * The shell remembers the open session id, so this component holds no state that must survive unmounting.
 */
export function PaperWorkspace({ active, intent, onIntentHandled, sessionId, onSessionChange }: PaperWorkspaceProps) {
  const sessions = usePaperSessions()
  const [creating, setCreating] = useState(false)

  // Intents from Overview / navigation: start the guided setup, or open a given session.
  // Local state is adjusted during render (React's "store previous value" pattern); the effect only notifies the shell.
  const [seenIntent, setSeenIntent] = useState<NavIntent | null>(null)
  if (intent !== seenIntent) {
    setSeenIntent(intent)
    if (intent?.type === 'new-paper-session') setCreating(true)
    else if (intent?.type === 'resume-paper-session') setCreating(false)
  }
  useEffect(() => {
    if (!intent) return
    if (intent.type === 'new-paper-session') onSessionChange(null)
    else if (intent.type === 'resume-paper-session') onSessionChange(intent.id)
    onIntentHandled()
  }, [intent, onIntentHandled, onSessionChange])

  if (sessionId === null) {
    return (
      <SessionManager
        sessions={sessions.state}
        creating={creating}
        onCreatingChange={setCreating}
        onRetry={sessions.refresh}
        onOpen={(id) => {
          setCreating(false)
          onSessionChange(id)
        }}
        onCreate={sessions.create}
        onDelete={sessions.remove}
      />
    )
  }
  return (
    <ActiveSession
      key={sessionId}
      id={sessionId}
      active={active}
      onClose={() => {
        onSessionChange(null)
        sessions.refresh()
      }}
      onDeleted={(id) => sessions.remove(id)}
    />
  )
}

type Pending = 'finish' | 'reset' | 'delete' | null

const CONFIRM: Record<Exclude<Pending, null>, { title: string; consequence: string; label: string; danger: boolean }> = {
  finish: {
    title: 'Finish this session?',
    consequence:
      'All open positions close at the last revealed close (spread, no slippage) and pending orders are cancelled. The session becomes read-only; trades and journal notes are kept.',
    label: 'Finish session',
    danger: false,
  },
  reset: {
    title: 'Reset this session?',
    consequence:
      'The replay returns to its start date and the virtual balance to its initial value. All orders, positions, trades, journal notes, events and equity history of this session are deleted.',
    label: 'Reset session',
    danger: true,
  },
  delete: {
    title: 'Delete this session?',
    consequence: 'The session and its trades, journal notes and history are permanently removed from the local database. This cannot be undone.',
    label: 'Delete session',
    danger: true,
  },
}

function ActiveSession({
  id,
  active,
  onClose,
  onDeleted,
}: {
  id: string
  active: boolean
  onClose: () => void
  onDeleted: (id: string) => Promise<ApiError | null>
}) {
  const p = usePaperSession(id)
  const { data, load, pause } = p
  const [pending, setPending] = useState<Pending>(null)
  const [busy, setBusy] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [tab, setTab] = useState<'journal' | 'events' | 'assumptions'>('journal')

  // Hidden workspace: stop the replay loop.
  useEffect(() => {
    if (!active) pause()
  }, [active, pause])

  const confirm = useCallback(async () => {
    if (!pending) return
    setBusy(true)
    setConfirmError(null)
    pause()
    let err: ApiError | null
    if (pending === 'finish') err = await p.finish()
    else if (pending === 'reset') err = await p.reset()
    else err = await onDeleted(id)
    setBusy(false)
    if (err) {
      setConfirmError(`${err.message} (${err.code})`)
      return
    }
    const was = pending
    setPending(null)
    if (was === 'delete') onClose()
  }, [pending, pause, p, onDeleted, id, onClose])

  if (load.status === 'loading' || !data) {
    if (load.status === 'error') {
      return (
        <div className="flex flex-1 items-center justify-center p-4">
          <div className="w-full max-w-lg">
            <ErrorState error={load.error} title="Could not load the session" networkHint="API unreachable. Start the backend." onRetry={p.reload} />
            <Button className="mt-3" icon="chevron-left" onClick={onClose}>
              Back to sessions
            </Button>
          </div>
        </div>
      )
    }
    return (
      <div className="flex flex-1 flex-col gap-3 p-3" aria-busy="true" aria-label="Loading session">
        <Skeleton label="Loading session bar" className="h-10" />
        <Skeleton label="Loading chart" className="min-h-60 flex-1" />
      </div>
    )
  }

  const { session } = data
  const lastCandle = data.candles[data.candles.length - 1]
  const lastClose = lastCandle ? lastCandle.c : null
  const isActive = session.status === 'active'
  const dialog = pending ? CONFIRM[pending] : null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SessionBar
        session={session}
        onBack={() => {
          pause()
          onClose()
        }}
        onAsk={(what) => {
          setConfirmError(null)
          setPending(what)
        }}
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-[3] lg:overflow-y-auto">
          <AccountAlert account={session.account} status={session.status} />
          <div className="relative h-[52vh] shrink-0 bg-bg lg:h-[52%] lg:min-h-72">
            <PaperChart candles={data.candles} trades={data.trades} positions={session.positions} sessionKey={id} />
            <div className="pointer-events-none absolute left-2 top-2 z-10 rounded-md border border-line-strong bg-bg/90 px-3 py-2 text-xs leading-5 shadow-card sm:text-[13px]">
              <div className="flex flex-wrap items-baseline gap-x-2.5">
                <span className="font-semibold text-text">XAU/USD</span>
                <span className="num rounded bg-surface-2 px-1.5 text-[11px] text-muted">{session.config.timeframe}</span>
                <span className="text-[10px] uppercase tracking-wider text-faint">Historical replay</span>
              </div>
              <div className="num text-muted">{replayLabel(session.cursor.t)}</div>
              {lastCandle && (
                <div className="num text-muted">
                  Close <span className="font-medium text-text">{formatPrice(lastCandle.c)}</span> · {session.cursor.candles_replayed} candles replayed
                  {!session.cursor.has_next && ' · end of data'}
                </div>
              )}
            </div>
          </div>
          <ReplayControls
            session={session}
            replay={p.replay}
            onStep={p.step}
            onPlay={p.play}
            onPause={pause}
            onSpeed={p.setSpeed}
            onAutoPause={p.setAutoPause}
            onDismiss={p.dismissStop}
          />
          <div className="flex flex-col gap-5 p-3 sm:p-4">
            <SummaryStats session={session} />
            <PaperEquity points={data.equity} />
            <section aria-label="Trade history and journal" className="flex flex-col gap-3">
              <Tabs
                aria-label="Session records"
                value={tab}
                onChange={setTab}
                items={[
                  { id: 'journal', label: `Trades & journal (${data.trades.length})` },
                  { id: 'events', label: `Events (${data.events.length})` },
                  { id: 'assumptions', label: 'Assumptions' },
                ]}
              />
              {tab === 'journal' && <Journal trades={data.trades} onSaveNotes={p.saveNotes} />}
              {tab === 'events' && <EventsLog events={data.events} />}
              {tab === 'assumptions' && (
                <ul className="list-disc space-y-1 pl-5 text-xs leading-5 text-muted">
                  {PAPER_ASSUMPTIONS.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
        <aside
          aria-label="Trading panel"
          className="flex shrink-0 flex-col gap-5 border-t border-line bg-surface p-3 lg:min-h-0 lg:flex-[1.2] lg:overflow-y-auto lg:border-l lg:border-t-0"
        >
          <p className="rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
            <span className="font-medium">Simulated account — not real money.</span> Historical replay with idealised fills; results do not
            predict real trading.
          </p>
          <AccountPanel account={session.account} status={session.status} />
          <OrderPanel session={session} lastClose={lastClose} onSubmit={p.placeOrder} />
          <PendingOrders orders={session.pending_orders} onCancel={p.cancelOrder} />
          <Positions
            positions={session.positions}
            lastClose={lastClose}
            spread={session.config.spread}
            active={isActive}
            onClose={p.closePosition}
            onModify={p.modifyPosition}
          />
        </aside>
      </div>
      <ConfirmDialog
        open={dialog !== null}
        title={dialog?.title ?? ''}
        consequence={dialog?.consequence ?? ''}
        confirmLabel={dialog?.label ?? 'Confirm'}
        danger={dialog?.danger}
        busy={busy}
        error={confirmError}
        onConfirm={confirm}
        onCancel={() => !busy && setPending(null)}
      />
    </div>
  )
}

/** Prominent account state: margin call, blown account or finished session. Data comes from the session only. */
function AccountAlert({ account, status }: { account: PaperAccount; status: PaperStatus }) {
  if (status === 'blown') {
    return (
      <Banner tone="danger" title="Account blown" className="m-3 mb-0">
        Equity reached the stop-out level and all positions were liquidated. Only Reset or Delete is possible.
      </Banner>
    )
  }
  if (status === 'finished') {
    return (
      <Banner tone="info" title="Session finished" className="m-3 mb-0">
        This session is read-only. Reset it to replay again from the start date.
      </Banner>
    )
  }
  if (account.margin_call) {
    return (
      <Banner tone="warn" title={`Margin call — margin level ${formatMarginLevel(account.margin_level_pct)}`} className="m-3 mb-0">
        Equity is below the used margin. If the margin level falls to the stop-out level, all positions are liquidated.
      </Banner>
    )
  }
  return null
}

function SessionBar({
  session,
  onBack,
  onAsk,
}: {
  session: PaperSession
  onBack: () => void
  onAsk: (what: Exclude<Pending, null>) => void
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface px-3 py-2 text-xs sm:px-4">
      <Button size="sm" variant="ghost" icon="chevron-left" onClick={onBack}>
        Sessions
      </Button>
      <span className="font-medium text-text">{session.name || session.id}</span>
      <Badge tone={STATUS_TONE[session.status]}>{STATUS_LABEL[session.status]}</Badge>
      <span className="num text-faint">
        {session.config.timeframe} · start {formatUtc(Date.parse(session.config.start) / 1000)} · lev {session.config.leverage}× · spread{' '}
        {session.config.spread.toFixed(2)}
      </span>
      <span className="ml-auto flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={session.status !== 'active'} onClick={() => onAsk('finish')} title="Close all positions and end the session">
          Finish
        </Button>
        <Button size="sm" variant="secondary" icon="refresh" onClick={() => onAsk('reset')} title="Restart from the start date with the initial balance">
          Reset
        </Button>
        <Button size="sm" variant="danger" icon="trash" onClick={() => onAsk('delete')} title="Permanently delete this session">
          Delete
        </Button>
      </span>
    </div>
  )
}
