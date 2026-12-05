import { useState } from 'react'
import type { ApiError } from '../../api/client'
import type { PaperSession, PaperSessionSummary } from '../../api/types'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Dialog'
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/Feedback'
import { formatUsd } from '../../lib/backtestFormat'
import { formatUtc } from '../../lib/format'
import { STATUS_LABEL, STATUS_TONE } from '../../lib/paperFormat'
import type { buildSessionRequest } from '../../lib/paperSessionForm'
import { SessionWizard } from './SessionWizard'
import type { SessionsState } from './usePaper'

interface Props {
  sessions: SessionsState
  creating: boolean
  onCreatingChange: (v: boolean) => void
  onRetry: () => void
  onOpen: (id: string) => void
  onCreate: (req: ReturnType<typeof buildSessionRequest>) => Promise<PaperSession | ApiError>
  onDelete: (id: string) => Promise<ApiError | null>
}

/** Paper home: saved sessions first when any exist; otherwise (or on request) the guided setup. */
export function SessionManager({ sessions, creating, onCreatingChange, onRetry, onOpen, onCreate, onDelete }: Props) {
  const list = sessions.status === 'ready' ? sessions.sessions : []
  const showWizard = creating || (sessions.status === 'ready' && list.length === 0)
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-4 p-3 sm:p-5">
        {sessions.status === 'loading' && <SkeletonRows label="Loading sessions" rows={2} />}
        {sessions.status === 'error' && (
          <ErrorState error={sessions.error} networkHint="API unreachable. Start the backend to use paper trading." onRetry={onRetry} />
        )}
        {sessions.status === 'ready' && showWizard && (
          <>
            {list.length === 0 && (
              <EmptyState title="No sessions yet">
                Practise trading gold on stored history. Set up a simulated account in four short steps, then replay candle by candle.
              </EmptyState>
            )}
            <SessionWizard onCreate={onCreate} onOpen={onOpen} onCancel={list.length > 0 ? () => onCreatingChange(false) : undefined} />
          </>
        )}
        {sessions.status === 'ready' && !showWizard && (
          <section aria-label="Saved sessions" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-semibold text-text">Saved sessions ({list.length})</h2>
              <Button variant="primary" icon="plus" className="ml-auto" onClick={() => onCreatingChange(true)}>
                New session
              </Button>
            </div>
            <ul className="flex flex-col gap-2">
              {list.map((s) => (
                <SessionRow key={s.id} s={s} onOpen={onOpen} onDelete={onDelete} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

function SessionRow({ s, onOpen, onDelete }: { s: PaperSessionSummary; onOpen: (id: string) => void; onDelete: (id: string) => Promise<ApiError | null> }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const name = s.name || s.id
  const remove = async () => {
    setBusy(true)
    const e = await onDelete(s.id)
    setBusy(false)
    if (e) setErr(e)
    else setConfirm(false)
  }
  return (
    <li className="gq-reveal gq-interactive flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3 text-xs hover:border-line-strong">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] font-medium text-text">{name}</span>
          <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
        </div>
        <div className="num mt-0.5 text-muted">
          {s.config.timeframe} · historical replay at {formatUtc(s.cursor.t)} · {s.cursor.candles_replayed} candles
        </div>
      </div>
      <div className="num text-muted">
        Equity <span className="text-text">{formatUsd(s.equity)}</span>
      </div>
      <span className="ml-auto flex items-center gap-2">
        <Button variant={s.status === 'active' ? 'primary' : 'secondary'} onClick={() => onOpen(s.id)}>
          {s.status === 'active' ? 'Resume' : 'Open'}
        </Button>
        <Button variant="danger" onClick={() => setConfirm(true)} aria-label={`Delete session ${name}`}>
          Delete
        </Button>
      </span>
      <ConfirmDialog
        open={confirm}
        title={`Delete "${name}"?`}
        consequence="This permanently deletes the session with its orders, positions, trades, journal notes and events. It cannot be undone."
        confirmLabel="Delete session"
        danger
        busy={busy}
        error={err ? `${err.message} (${err.code})` : null}
        onConfirm={() => void remove()}
        onCancel={() => {
          setConfirm(false)
          setErr(null)
        }}
      />
    </li>
  )
}
