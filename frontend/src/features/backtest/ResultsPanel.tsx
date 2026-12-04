import { useMemo, useState } from 'react'
import type { ApiError } from '../../api/client'
import type { BacktestResult, StrategyInfo } from '../../api/types'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { Stat } from '../../components/ui/Stat'
import { Table, Td, Th, Tr } from '../../components/ui/Table'
import { Tabs } from '../../components/ui/Tabs'
import { Term } from '../../components/ui/Term'
import {
  buildMetricCards,
  DISCLAIMER,
  exitReasonLabel,
  formatPlainPct,
  formatSignedUsd,
  sortTrades,
  splitMetricCards,
  toneOf,
  type SortDir,
  type Tone,
  type TradeSortKey,
} from '../../lib/backtestFormat'
import { formatInt, formatIsoUtc, formatPrice, formatUtc } from '../../lib/format'
import { paginate } from '../../lib/pagination'
import { stagger } from '../../lib/motion'
import { strategyLabel } from '../../lib/strategyNames'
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
  /** For human-readable strategy names; falls back to a tidied id. */
  strategies?: readonly StrategyInfo[]
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full min-h-32 items-center justify-center p-6 text-center text-xs leading-5 text-muted">{children}</div>
}

export function ResultsPanel({ view, onClear, strategies }: Props) {
  if (view.status === 'running') {
    return (
      <div className="skeleton gq-reveal h-full min-h-32" role="status" aria-label="Running backtest">
        <Empty>Running backtest… the chart shows the result when it finishes.</Empty>
      </div>
    )
  }
  if (view.status === 'error') {
    return (
      <div className="gq-reveal p-4" role="alert">
        <Banner tone="danger" title="Backtest failed">
          {view.error.message} <span className="num text-down">{view.error.code}</span>
        </Banner>
      </div>
    )
  }
  if (view.status === 'idle') {
    return (
      <Empty>
        <div className="max-w-md">
          <div className="mb-1 text-[13px] font-medium text-text">No backtest yet</div>
          Choose a strategy and press “Run backtest”. Headline metrics, the equity curve and the trade list appear here;
          Buy and Sell markers are drawn on the candlestick chart.
        </div>
      </Empty>
    )
  }
  return <ResultBody key={view.result.id} result={view.result} onClear={onClear} strategies={strategies} />
}

type ResultTab = 'overview' | 'trades' | 'assumptions'

function ResultBody({ result, onClear, strategies }: { result: BacktestResult; onClear: () => void; strategies?: readonly StrategyInfo[] }) {
  const { headline, secondary } = useMemo(() => splitMetricCards(buildMetricCards(result.metrics)), [result.metrics])
  const [tab, setTab] = useState<ResultTab>('overview')
  return (
    <div className="gq-reveal flex flex-col gap-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h2 className="text-base font-semibold leading-6 text-text">
            {strategyLabel(result.config.strategy.id, strategies)}{' '}
            <span className="font-normal text-muted">· {result.config.timeframe}</span>
          </h2>
          <p className="num text-[11px] text-faint">
            Historical backtest · {formatIsoUtc(result.data.first)} → {formatIsoUtc(result.data.last)} ·{' '}
            {formatInt(result.data.bars)} bars · {result.data.price_side.toUpperCase()}
          </p>
        </div>
        <Button size="sm" className="ml-auto" onClick={onClear}>
          Clear results
        </Button>
      </div>

      {result.metrics.stopped_out && (
        <Banner tone="danger" title="Account stopped out">
          Equity reached zero during the simulation.
        </Banner>
      )}

      <Tabs
        aria-label="Backtest results sections"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'overview', label: 'Overview' },
          { id: 'trades', label: `Trades (${formatInt(result.trades.length)})` },
          { id: 'assumptions', label: 'Assumptions' },
        ]}
      />

      {tab === 'overview' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Headline metrics">
            {headline.map((c, i) => (
              <div key={c.key} style={stagger(i)} className="gq-reveal rounded-lg border border-line bg-surface px-4 py-3 shadow-card">
                <Stat
                  label={c.label}
                  term
                  value={<span className="text-xl">{c.value}</span>}
                  tone={c.tone}
                  sub={c.hint}
                />
              </div>
            ))}
          </div>
          <dl className="gq-reveal grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6" style={stagger(4)} aria-label="Other metrics">
            {secondary.map((c) => (
              <div key={c.key} className="min-w-0 border-t border-line/60 pt-2">
                <dt className="text-[11px] text-muted"><Term label={c.label} /></dt>
                <dd className={`num mt-0.5 text-[13px] font-medium ${TONE[c.tone]}`}>{c.value}</dd>
                {c.hint && <dd className="num text-[11px] leading-4 text-faint">{c.hint}</dd>}
              </div>
            ))}
          </dl>
          <section aria-label="Equity curve" className="flex flex-col gap-1.5">
            <h3 className="text-[13px] font-semibold text-text">Equity &amp; drawdown (UTC)</h3>
            <div className="gq-wipe h-72 overflow-hidden rounded-lg border border-line">
              <EquityChart points={result.equity} />
            </div>
          </section>
          <p role="note" className="text-[11px] leading-4 text-faint">{DISCLAIMER}</p>
        </div>
      )}

      {tab === 'trades' && (
        <section aria-label="Trade history">
          {result.trades.length === 0 ? (
            <div className="rounded-lg border border-line bg-surface p-4 text-center text-xs text-muted">
              This configuration produced no trades in the selected period. Try different parameters, a wider date range
              or another timeframe.
            </div>
          ) : (
            <TradesTable trades={result.trades} />
          )}
        </section>
      )}

      {tab === 'assumptions' && (
        <section aria-label="Assumptions" className="flex flex-col gap-2">
          <ul className="list-disc space-y-1 pl-5 text-xs leading-5 text-muted">
            {result.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p className="text-xs font-medium text-warn">{DISCLAIMER}</p>
        </section>
      )}
    </div>
  )
}

const COLUMNS: { key: TradeSortKey; label: string; numeric?: boolean }[] = [
  { key: 'side', label: 'Side' },
  { key: 'entry_t', label: 'Entry (UTC)' },
  { key: 'entry_price', label: 'Entry', numeric: true },
  { key: 'exit_t', label: 'Exit (UTC)' },
  { key: 'exit_price', label: 'Exit', numeric: true },
  { key: 'lots', label: 'Lots', numeric: true },
  { key: 'exit_reason', label: 'Reason' },
  { key: 'net_pnl', label: 'Net P&L', numeric: true },
]

/** Rows per page; sorting always applies to the full list. */
export const TRADES_PAGE = 50

function TradesTable({ trades }: { trades: BacktestResult['trades'] }) {
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState<{ key: TradeSortKey; dir: SortDir }>({ key: 'entry_t', dir: 'asc' })
  const sorted = useMemo(() => sortTrades(trades, sort.key, sort.dir), [trades, sort])
  const slice = paginate(sorted, page, TRADES_PAGE)
  const toggle = (key: TradeSortKey) => {
    setPage(0)
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  }

  return (
    <div className="flex flex-col gap-2">
      <Table caption="Backtest trades (scrollable)" maxHeight="20rem" className="rounded-lg border border-line">
        <thead>
          <tr>
            {COLUMNS.map((c) => {
              const active = sort.key === c.key
              return (
                <Th key={c.key} numeric={c.numeric} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button
                    type="button"
                    onClick={() => toggle(c.key)}
                    className={`uppercase tracking-wider hover:text-text ${active ? 'text-primary' : ''}`}
                    aria-label={`Sort by ${c.label}`}
                  >
                    {c.label}
                    {active ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                  </button>
                </Th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {slice.rows.map((t) => (
            <Tr key={t.id}>
              <Td className={`font-medium ${t.side === 'long' ? 'text-up' : 'text-down'}`}>{t.side === 'long' ? 'Long' : 'Short'}</Td>
              <Td className="num whitespace-nowrap text-muted">{formatUtc(t.entry_t)}</Td>
              <Td numeric>{formatPrice(t.entry_price)}</Td>
              <Td className="num whitespace-nowrap text-muted">{formatUtc(t.exit_t)}</Td>
              <Td numeric>{formatPrice(t.exit_price)}</Td>
              <Td numeric>{formatPrice(t.lots)}</Td>
              <Td className="text-muted">{exitReasonLabel(t.exit_reason)}</Td>
              <Td numeric className={`whitespace-nowrap ${TONE[toneOf(t.net_pnl)]}`}>
                {formatSignedUsd(t.net_pnl)} <span className="text-[11px] text-faint">({formatPlainPct(t.return_pct)})</span>
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <span className="num">
          {formatInt(slice.from)}–{formatInt(slice.to)} of {formatInt(sorted.length)} trades
        </span>
        {slice.pages > 1 && (
          <span className="ml-auto flex items-center gap-2">
            <Button size="sm" disabled={slice.page === 0} onClick={() => setPage(slice.page - 1)}>
              Previous
            </Button>
            <span className="num">
              Page {slice.page + 1} / {slice.pages}
            </span>
            <Button size="sm" disabled={slice.page >= slice.pages - 1} onClick={() => setPage(slice.page + 1)}>
              Next
            </Button>
          </span>
        )}
      </div>
    </div>
  )
}
