import { useCallback, useState } from 'react'
import type { ApiError } from '../../api/client'
import type { PaperSession } from '../../api/types'
import { formatPrice, formatUtc } from '../../lib/format'
import { PAPER_ASSUMPTIONS, PAPER_DISCLAIMER, replayLabel, STATUS_LABEL, STATUS_TONE } from '../../lib/paperFormat'
import { Badge, Section } from '../research/ui'
import { ConfirmButton } from './ConfirmButton'
import { EventsLog, Journal, PaperEquity } from './Journal'
import { PaperChart } from './PaperChart'
import { SessionManager } from './SessionManager'
import {
  AccountPanel,
  OrderPanel,
  PendingOrders,
  Positions,
  ReplayControls,
  SummaryStats,
} from './TradingPanels'
import { usePaperSession, usePaperSessions } from './usePaper'

export function PaperWorkspace() {
  const sessions = usePaperSessions()
  const [openId, setOpenId] = useState<string | null>(null)

  if (openId === null) {
    return (
      <SessionManager
        sessions={sessions.state}
        onRetry={sessions.refresh}
        onOpen={setOpenId}
        onCreate={sessions.create}
        onDelete={sessions.remove}
      />
    )
  }
  return (
    <ActiveSession
      key={openId}
      id={openId}
      onClose={() => {
        setOpenId(null)
        sessions.refresh()
      }}
      onDeleted={(id) => sessions.remove(id)}
    />
  )
}

function ActiveSession({
  id,
  onClose,
  onDeleted,
}: {
  id: string
  onClose: () => void
  onDeleted: (id: string) => Promise<ApiError | null>
}) {
  const p = usePaperSession(id)
  const { data, load } = p
  const [barError, setBarError] = useState<ApiError | null>(null)

  const del = useCallback(async () => {
    p.pause()
    const e = await onDeleted(id)
    if (e) setBarError(e)
    else onClose()
  }, [p, onDeleted, id, onClose])

  if (load.status === 'loading' || !data) {
    if (load.status === 'error') {
      return (
        <div className="flex flex-1 items-center justify-center p-4">
          <div role="alert" className="flex max-w-lg flex-col gap-2 rounded border border-down/50 bg-down/10 p-4 text-xs text-muted">
            <div className="text-sm font-medium text-text">Could not load the session</div>
            <div>
              {load.error.isNetwork ? 'API unreachable. Start the backend.' : load.error.message}{' '}
              <span className="num text-down">{load.error.code}</span>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={p.reload} className="rounded border border-gold/60 px-3 py-1.5 text-gold hover:bg-gold/10">Retry</button>
              <button type="button" onClick={onClose} className="rounded border border-line px-3 py-1.5 text-muted hover:text-text">Back to sessions</button>
            </div>
          </div>
        </div>
      )
    }
    return <div className="skeleton m-3 min-h-60 flex-1 rounded" role="status" aria-label="Loading session" />
  }

  const { session } = data
  const lastCandle = data.candles[data.candles.length - 1]
  const lastClose = lastCandle ? lastCandle.c : null
  const active = session.status === 'active'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SessionBar
        session={session}
        error={barError}
        onBack={() => {
          p.pause()
          onClose()
        }}
        onFinish={async () => setBarError(await p.finish())}
        onReset={async () => setBarError(await p.reset())}
        onDelete={del}
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-[3] lg:overflow-y-auto">
          <div className="relative h-[55vh] shrink-0 bg-bg lg:h-[52%] lg:min-h-72">
            <PaperChart candles={data.candles} trades={data.trades} positions={session.positions} sessionKey={id} />
            <div className="pointer-events-none absolute left-2 top-2 z-10 rounded border border-line bg-surface/85 px-2.5 py-1.5 text-[11px] leading-5 backdrop-blur-sm sm:text-xs">
              <div className="flex flex-wrap items-center gap-x-2">
                <span className="font-medium text-text">XAU/USD</span>
                <span className="text-faint">{session.config.timeframe}</span>
                <span className="num text-muted">{replayLabel(session.cursor.t)}</span>
              </div>
              {lastCandle && (
                <div className="num text-muted">
                  C {formatPrice(lastCandle.c)} · candles replayed {session.cursor.candles_replayed}
                  {!session.cursor.has_next && ' · end of data'}
                </div>
              )}
              <div className="text-[10px] uppercase tracking-wider text-gold">Simulated · historical replay</div>
            </div>
          </div>
          <ReplayControls
            session={session}
            replay={p.replay}
            onStep={p.step}
            onPlay={p.play}
            onPause={p.pause}
            onSpeed={p.setSpeed}
            onAutoPause={p.setAutoPause}
            onDismiss={p.dismissStop}
          />
          <div className="flex flex-col gap-5 p-3 sm:p-4">
            <SummaryStats session={session} />
            <PaperEquity points={data.equity} />
            <Journal trades={data.trades} onSaveNotes={p.saveNotes} />
            <EventsLog events={data.events} />
            <Section title="Assumptions & simplifications">
              <ul className="list-disc space-y-0.5 pl-5 text-[11px] leading-4 text-muted">
                {PAPER_ASSUMPTIONS.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] font-medium text-gold">{PAPER_DISCLAIMER}</p>
            </Section>
          </div>
        </div>
        <aside
          aria-label="Trading panel"
          className="flex shrink-0 flex-col gap-5 border-t border-line bg-surface p-3 lg:min-h-0 lg:flex-[1.2] lg:overflow-y-auto lg:border-l lg:border-t-0"
        >
          <AccountPanel account={session.account} status={session.status} />
          <OrderPanel session={session} lastClose={lastClose} onSubmit={p.placeOrder} />
          <PendingOrders orders={session.pending_orders} onCancel={p.cancelOrder} />
          <Positions
            positions={session.positions}
            lastClose={lastClose}
            spread={session.config.spread}
            active={active}
            onClose={p.closePosition}
            onModify={p.modifyPosition}
          />
        </aside>
      </div>
    </div>
  )
}

function SessionBar({
  session,
  error,
  onBack,
  onFinish,
  onReset,
  onDelete,
}: {
  session: PaperSession
  error: ApiError | null
  onBack: () => void
  onFinish: () => void | Promise<void>
  onReset: () => void | Promise<void>
  onDelete: () => void | Promise<void>
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-surface px-3 py-1.5 text-xs sm:px-4">
      <button type="button" onClick={onBack} className="rounded border border-line px-2.5 py-1 text-muted hover:text-text">
        ← Sessions
      </button>
      <span className="font-medium text-text">{session.name || session.id}</span>
      <Badge tone={STATUS_TONE[session.status]}>{STATUS_LABEL[session.status]}</Badge>
      <span className="num text-faint">
        {session.config.timeframe} · start {formatUtc(Date.parse(session.config.start) / 1000)} · lev {session.config.leverage}× · spread{' '}
        {session.config.spread.toFixed(2)}
      </span>
      <span className="ml-auto flex items-center gap-2">
        <ConfirmButton label="Finish" confirmLabel="Confirm finish" disabled={session.status !== 'active'} onConfirm={onFinish} />
        <ConfirmButton label="Reset" confirmLabel="Confirm reset" onConfirm={onReset} />
        <ConfirmButton label="Delete" confirmLabel="Confirm delete" onConfirm={onDelete} danger />
      </span>
      {error && (
        <span role="alert" className="basis-full text-[11px] text-down">
          {error.message} ({error.code})
        </span>
      )}
    </div>
  )
}
