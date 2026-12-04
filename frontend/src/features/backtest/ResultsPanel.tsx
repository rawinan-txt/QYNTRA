import { useMemo, useState } from 'react'
import type { ApiError } from '../../api/client'
import type { BacktestResult } from '../../api/types'
import {
  buildMetricCards,
  DISCLAIMER,
  exitReasonLabel,
  formatPlainPct,
  formatSignedUsd,
  sortTrades,
  toneOf,
  type SortDir,
  type Tone,
  type TradeSortKey,
} from '../../lib/backtestFormat'
import { formatInt, formatIsoUtc, formatPrice, formatUtc } from '../../lib/format'
import { Term } from '../../components/ui/Term'
import { EquityChart } from './EquityChart'

const TONE: Record<Tone, string> = { up: 'text-up', down: 'text-down', neutral: 'text-text' }

export type ResultsView =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'error'; error: ApiError }
  | { status: 'ready'; result: BacktestResult }

interface Props {
  view: ResultsView
  onClear: () => void
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full min-h-32 items-center justify-center p-6 text-center text-xs text-muted">{children}</div>
}

export function ResultsPanel({ view, onClear }: Props) {
  if (view.status === 'running') {
    return (
      <div className="skeleton h-full" role="status" aria-label="Running backtest">
        <Empty>Running backtest…</Empty>
      </div>
    )
  }
  if (view.status === 'error') {
    return (
      <Empty>
        <div role="alert" className="max-w-md rounded border border-down/50 bg-down/10 p-3 text-left">
          <div className="mb-1 text-sm font-medium text-text">Backtest failed</div>
          <div className="text-muted">{view.error.message}</div>
          <div className="num mt-1 text-[11px] text-down">{view.error.code}</div>
        </div>
      </Empty>
    )
  }
  if (view.status === 'idle') {
    return (
      <Empty>
        Configure a strategy and press “Run backtest”. Results, equity curve and trades appear here; Buy/Sell markers
        are drawn on the candlestick chart.
      </Empty>
    )
  }
  return <ResultBody result={view.result} onClear={onClear} />
}

function ResultBody({ result, onClear }: { result: BacktestResult; onClear: () => void }) {
  const cards = useMemo(() => buildMetricCards(result.metrics), [result.metrics])
  const noTrades = result.trades.length === 0
  return (
    <div className="flex flex-col gap-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-faint">
        <span className="text-sm font-medium text-text">
          {result.config.strategy.id} · {result.config.timeframe}
        </span>
        <span className="num">
          {formatIsoUtc(result.data.first)} → {formatIsoUtc(result.data.last)}
        </span>
        <span className="num">{formatInt(result.data.bars)} bars</span>
        <span className="num">{result.data.price_side.toUpperCase()}</span>
        <button
          type="button"
          onClick={onClear}
          className="ml-auto rounded border border-line px-2 py-1 text-muted transition-colors hover:text-text"
        >
          Clear results
        </button>
      </div>

      {result.metrics.stopped_out && (
        <p role="alert" className="rounded border border-down/60 bg-down/15 px-3 py-1.5 text-xs font-medium text-down">
          Account stopped out — equity reached zero
        </p>
      )}

      <p role="note" className="rounded border border-gold/30 bg-gold/5 px-3 py-1.5 text-[11px] text-gold">
        {DISCLAIMER}
      </p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {cards.map((c) => (
          <div key={c.key} className="rounded border border-line bg-surface px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted"><Term label={c.label} /></div>
            <div className={`num text-base font-medium ${TONE[c.tone]}`}>{c.value}</div>
            <div className="num h-4 text-[10px] text-faint">{c.hint ?? ''}</div>
          </div>
        ))}
      </div>

      <section aria-label="Equity curve" className="flex flex-col gap-1">
        <h3 className="text-[10px] font-medium uppercase tracking-widest text-faint">Equity &amp; drawdown (UTC)</h3>
        <div className="h-72 overflow-hidden rounded border border-line">
          <EquityChart points={result.equity} />
        </div>
      </section>

      <section aria-label="Trade history" className="flex flex-col gap-1">
        <h3 className="text-[10px] font-medium uppercase tracking-widest text-faint">
          Trades ({formatInt(result.trades.length)})
        </h3>
        {noTrades ? (
          <div className="rounded border border-line bg-surface p-4 text-center text-xs text-muted">
            This configuration produced no trades in the selected period. Try different parameters, a wider date range
            or another timeframe.
          </div>
        ) : (
          <TradesTable trades={result.trades} />
        )}
      </section>

      <section aria-label="Assumptions" className="flex flex-col gap-1">
        <h3 className="text-[10px] font-medium uppercase tracking-widest text-faint">Assumptions</h3>
        <ul className="list-disc space-y-0.5 pl-5 text-[11px] leading-4 text-muted">
          {result.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
        <p className="mt-1 text-[11px] font-medium text-gold">{DISCLAIMER}</p>
      </section>
    </div>
  )
}

const COLUMNS: { key: TradeSortKey; label: string; align?: 'right' }[] = [
  { key: 'side', label: 'Side' },
  { key: 'entry_t', label: 'Entry (UTC)' },
  { key: 'entry_price', label: 'Entry', align: 'right' },
  { key: 'exit_t', label: 'Exit (UTC)' },
  { key: 'exit_price', label: 'Exit', align: 'right' },
  { key: 'lots', label: 'Lots', align: 'right' },
  { key: 'exit_reason', label: 'Reason' },
  { key: 'net_pnl', label: 'Net P&L', align: 'right' },
]

/** Rows rendered before "Show all"; sorting always applies to the full list. */
const TRADES_PAGE = 200

function TradesTable({ trades }: { trades: BacktestResult['trades'] }) {
  const [showAll, setShowAll] = useState(false)
  const [sort, setSort] = useState<{ key: TradeSortKey; dir: SortDir }>({ key: 'entry_t', dir: 'asc' })
  const rows = useMemo(() => sortTrades(trades, sort.key, sort.dir), [trades, sort])
  const shown = showAll ? rows : rows.slice(0, TRADES_PAGE)
  const toggle = (key: TradeSortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))

  return (
    <div className="flex flex-col gap-1">
    <div className="max-h-80 overflow-auto rounded border border-line" tabIndex={0} aria-label="Trades table, scrollable">
      <table className="w-full min-w-170 border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-surface-2 text-left text-[10px] uppercase tracking-wider text-faint">
          <tr>
            {COLUMNS.map((c) => {
              const active = sort.key === c.key
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className={`px-3 py-2 font-medium ${c.align === 'right' ? 'text-right' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => toggle(c.key)}
                    className={`uppercase tracking-wider hover:text-text ${active ? 'text-gold' : ''}`}
                  >
                    {c.label}
                    {active ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {shown.map((t) => (
            <tr key={t.id} className="border-t border-line/60 hover:bg-surface">
              <td className={`px-3 py-1.5 font-medium ${t.side === 'long' ? 'text-up' : 'text-down'}`}>
                {t.side === 'long' ? 'Long' : 'Short'}
              </td>
              <td className="num whitespace-nowrap px-3 py-1.5 text-muted">{formatUtc(t.entry_t)}</td>
              <td className="num px-3 py-1.5 text-right">{formatPrice(t.entry_price)}</td>
              <td className="num whitespace-nowrap px-3 py-1.5 text-muted">{formatUtc(t.exit_t)}</td>
              <td className="num px-3 py-1.5 text-right">{formatPrice(t.exit_price)}</td>
              <td className="num px-3 py-1.5 text-right">{formatPrice(t.lots)}</td>
              <td className="px-3 py-1.5 text-muted">{exitReasonLabel(t.exit_reason)}</td>
              <td className={`num px-3 py-1.5 text-right ${TONE[toneOf(t.net_pnl)]}`}>
                {formatSignedUsd(t.net_pnl)}{' '}
                <span className="text-[10px] text-faint">({formatPlainPct(t.return_pct)})</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {rows.length > shown.length && (
      <button type="button" onClick={() => setShowAll(true)} className="self-start rounded border border-line px-2 py-1 text-[11px] text-muted hover:text-text">
        Showing {shown.length.toLocaleString('en-US')} of {rows.length.toLocaleString('en-US')} trades. Show all
      </button>
    )}
    </div>
  )
}
