import { useMemo, useState } from 'react'
import type { ApiError } from '../../api/client'
import type { PaperEquityPoint, PaperEvent, PaperTrade } from '../../api/types'
import { formatSignedUsd, formatUsd } from '../../lib/backtestFormat'
import { formatPrice, formatUtc } from '../../lib/format'
import { EXIT_LABEL, journalRows, pnlTone, type JournalFilter, type JournalOrder } from '../../lib/paperFormat'
import { SegmentedControl } from '../../components/ui/Tabs'
import { EquityLines, type LineSpec } from '../research/EquityLines'
import { Section, TONE_CLASS } from '../research/ui'
import { THEME } from '../../lib/theme'

export function PaperEquity({ points }: { points: readonly PaperEquityPoint[] }) {
  const series = useMemo<LineSpec[]>(
    () => [
      { label: 'Equity', color: THEME.primary, points: points.map((p) => ({ t: p.t, equity: p.equity })) },
      { label: 'Balance', color: THEME.series[3], points: points.map((p) => ({ t: p.t, equity: p.balance })) },
    ],
    [points],
  )
  return (
    <Section title="Equity & balance (revealed candles)">
      {points.length < 2 ? (
        <p className="text-[11px] text-faint">The curve appears after the first candle is revealed.</p>
      ) : (
        <div className="h-48 overflow-hidden rounded border border-line">
          <EquityLines series={series} ariaLabel="Paper session equity and balance (UTC)" />
        </div>
      )}
    </Section>
  )
}

/** Rows rendered before "Show all". */
const JOURNAL_PAGE = 200

export function Journal({
  trades,
  onSaveNotes,
}: {
  trades: readonly PaperTrade[]
  onSaveNotes: (id: number, notes: string) => Promise<ApiError | null>
}) {
  const [filter, setFilter] = useState<JournalFilter>('all')
  const [order, setOrder] = useState<JournalOrder>('newest')
  const rows = useMemo(() => journalRows(trades, filter, order), [trades, filter, order])
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? rows : rows.slice(0, JOURNAL_PAGE)
  return (
    <Section title={`Closed trades / journal (${trades.length})`}>
      {trades.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <SegmentedControl
            aria-label="Filter trades"
            size="sm"
            value={filter}
            onChange={(v) => {
              setFilter(v)
              setShowAll(false)
            }}
            items={[
              { id: 'all', label: 'All' },
              { id: 'wins', label: 'Winners' },
              { id: 'losses', label: 'Losers' },
            ]}
          />
          <SegmentedControl
            aria-label="Order trades by exit time"
            size="sm"
            value={order}
            onChange={setOrder}
            items={[
              { id: 'newest', label: 'Newest first' },
              { id: 'oldest', label: 'Oldest first' },
            ]}
          />
          <span className="num text-[11px] text-muted" aria-live="polite">
            {rows.length} of {trades.length} trades
          </span>
        </div>
      )}
      {trades.length === 0 ? (
        <p className="rounded border border-line bg-surface p-3 text-xs text-muted">
          No closed trades yet. Place an order, reveal candles and close the position to build your journal.
        </p>
      ) : rows.length === 0 ? (
        <p className="rounded border border-line bg-surface p-3 text-xs text-muted">No trades match this filter.</p>
      ) : (
        <div className="max-h-96 overflow-auto rounded border border-line">
          <table className="w-full min-w-200 border-collapse text-xs">
            <caption className="sr-only">Closed paper trades with journal notes</caption>
            <thead className="sticky top-0 z-10 bg-surface-2 text-left text-[10px] uppercase tracking-wider text-faint">
              <tr>
                {['#', 'Side', 'Entry (UTC)', 'Exit (UTC)', 'Entry', 'Exit', 'Lots', 'Reason', 'Costs', 'Net P&L', 'Notes'].map((h, i) => (
                  <th key={h} scope="col" className={`px-3 py-2 font-medium ${i >= 4 && i <= 6 ? 'text-right' : ''} ${i === 9 ? 'text-right' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => (
                <TradeRow key={`${t.id}-${t.notes}`} t={t} onSaveNotes={onSaveNotes} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > shown.length && (
        <button type="button" onClick={() => setShowAll(true)} className="self-start rounded border border-line px-2 py-1 text-[11px] text-muted hover:text-text">
          Showing {shown.length.toLocaleString('en-US')} of {rows.length.toLocaleString('en-US')} trades. Show all
        </button>
      )}
    </Section>
  )
}

function TradeRow({ t, onSaveNotes }: { t: PaperTrade; onSaveNotes: (id: number, notes: string) => Promise<ApiError | null> }) {
  const [notes, setNotes] = useState(t.notes)
  const [err, setErr] = useState<ApiError | null>(null)
  const [saving, setSaving] = useState(false)
  const dirty = notes !== t.notes
  const save = async () => {
    setSaving(true)
    setErr(await onSaveNotes(t.id, notes))
    setSaving(false)
  }
  return (
    <tr className="border-t border-line/60 align-top hover:bg-surface">
      <td className="num px-3 py-1.5 text-muted">{t.id}</td>
      <td className={`px-3 py-1.5 font-medium ${t.side === 'long' ? 'text-up' : 'text-down'}`}>{t.side === 'long' ? 'Long' : 'Short'}</td>
      <td className="num whitespace-nowrap px-3 py-1.5 text-muted">{formatUtc(t.entry_t)}</td>
      <td className="num whitespace-nowrap px-3 py-1.5 text-muted">{formatUtc(t.exit_t)}</td>
      <td className="num px-3 py-1.5 text-right">{formatPrice(t.entry_price)}</td>
      <td className="num px-3 py-1.5 text-right">{formatPrice(t.exit_price)}</td>
      <td className="num px-3 py-1.5 text-right">{formatPrice(t.lots)}</td>
      <td className="px-3 py-1.5 text-muted">{EXIT_LABEL[t.exit_reason] ?? t.exit_reason}</td>
      <td
        className="num whitespace-nowrap px-3 py-1.5 text-muted"
        title={`commission ${formatUsd(t.costs.commission)} · spread ${formatUsd(t.costs.spread)} · slippage ${formatUsd(t.costs.slippage)} (spread and slippage are already inside the fill prices)`}
      >
        {formatUsd(t.costs.total)}
        <div className="text-[10px] text-faint">
          c {t.costs.commission.toFixed(2)} · s {t.costs.spread.toFixed(2)} · sl {t.costs.slippage.toFixed(2)}
        </div>
      </td>
      <td className={`num px-3 py-1.5 text-right ${TONE_CLASS[pnlTone(t.net_pnl)]}`}>{formatSignedUsd(t.net_pnl)}</td>
      <td className="px-3 py-1.5">
        <div className="flex items-start gap-1.5">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={2000}
            rows={1}
            aria-label={`Notes for trade ${t.id}`}
            placeholder="Add a note…"
            className="min-w-40 flex-1 resize-y rounded border border-line bg-bg px-1.5 py-1 text-[11px] text-text placeholder:text-faint"
          />
          {dirty && (
            <button type="button" onClick={() => void save()} disabled={saving} className="rounded border border-primary/60 px-2 py-1 text-[11px] text-primary hover:bg-primary/10 disabled:opacity-40">
              {saving ? '…' : 'Save'}
            </button>
          )}
        </div>
        {err && <div role="alert" className="text-[10px] text-down">{err.message} ({err.code})</div>}
      </td>
    </tr>
  )
}

const EVENT_TONE: Partial<Record<PaperEvent['type'], string>> = {
  stop_out: 'text-down',
  session_blown: 'text-down',
  margin_call: 'text-warn',
  order_rejected: 'text-warn',
}

export function EventsLog({ events }: { events: readonly PaperEvent[] }) {
  return (
    <Section title={`Events (${events.length})`}>
      {events.length === 0 ? (
        <p className="text-[11px] text-faint">No events yet.</p>
      ) : (
        <ul className="max-h-60 overflow-auto rounded border border-line bg-surface text-[11px]">
          {events.map((e) => (
            <li key={e.seq} className="flex gap-2 border-b border-line/50 px-2.5 py-1 last:border-b-0">
              <span className="num shrink-0 text-faint">{formatUtc(e.t)}</span>
              <span className={`${EVENT_TONE[e.type] ?? 'text-muted'}`}>{e.message}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
