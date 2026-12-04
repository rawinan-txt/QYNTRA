import { useEffect, useState, type ReactNode } from 'react'
import type { OptimizeResult, ResearchResult } from '../../api/types'
import { Table, Td, Th, Tr } from '../../components/ui/Table'
import { SegmentedControl } from '../../components/ui/Tabs'
import { Term } from '../../components/ui/Term'
import { formatRatio, formatSignedPct, toneOf } from '../../lib/backtestFormat'
import { stagger } from '../../lib/motion'
import { comparisonRows, researchHeadline, SEGMENTS } from '../../lib/researchFormat'
import { TONE_CLASS } from './ui'

export type DetailView = 'simple' | 'advanced'

/** Simple / Advanced switch over the SAME completed result: no re-run, no new request. */
export function DetailToggle({ value, onChange }: { value: DetailView; onChange: (v: DetailView) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SegmentedControl
        aria-label="Result detail level"
        value={value}
        onChange={onChange}
        items={[
          { id: 'simple', label: 'Simple' },
          { id: 'advanced', label: 'Advanced' },
        ]}
      />
      <span className="text-[11px] text-faint">
        {value === 'simple' ? 'Headline, conclusions, comparison and equity.' : 'Adds leaderboard, heatmap, stability and full tables.'}
      </span>
    </div>
  )
}

/** Headline research summary: the first thing read after a run. Stays still; only the cards rise in. */
export function HeadlineSummary({ result }: { result: ResearchResult }) {
  const h = researchHeadline(result)
  return (
    <section aria-label="Research summary" className="gq-reveal rounded-lg border border-line bg-surface p-4 shadow-card">
      <div className="text-[11px] font-medium uppercase tracking-wider text-faint">Research summary · historical</div>
      <h2 className="num mt-0.5 text-base font-semibold leading-6 text-text">{h.title}</h2>
      <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {h.items.map((it, i) => (
          <div key={it.key} style={stagger(i + 1)} className="gq-reveal min-w-0 rounded-md border border-line bg-bg px-3 py-2">
            <dt className="text-[11px] uppercase tracking-wider text-muted">
              <Term label={it.label} text={it.explain} />
            </dt>
            <dd className={`num mt-0.5 truncate text-xl font-semibold ${TONE_CLASS[it.tone]}`}>{it.value}</dd>
            {it.hint && <dd className="text-[11px] leading-4 text-faint">{it.hint}</dd>}
          </div>
        ))}
      </dl>
    </section>
  )
}

const SIMPLE_ROWS = new Set(['total', 'sharpe', 'dd', 'trades', 'benchmark'])
const SEG_KEYS = ['train', 'validation', 'test'] as const

/**
 * Train / Validation / Test side by side. Each segment keeps one colour (the categorical chart series) plus its text
 * label, so the comparison never depends on colour alone. `full` adds every table row (Advanced view).
 */
export function SegmentComparison({ r, full }: { r: OptimizeResult; full: boolean }) {
  const cmp = r.comparison
  const cols = [cmp.train, cmp.validation, cmp.test] as const
  const rows = comparisonRows(cmp.train, cmp.validation, cmp.test, [r.split.train, r.split.validation, cmp.test ? r.split.test : null]).filter(
    (row) => full || SIMPLE_ROWS.has(row.key),
  )
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid gap-3 sm:grid-cols-3" aria-label="Segment summary">
        {SEG_KEYS.map((k, i) => {
          const seg = SEGMENTS[k]
          const m = cols[i]
          return (
            <li
              key={k}
              style={{ ...stagger(i), borderTopColor: seg.color }}
              className="gq-reveal rounded-lg border border-line border-t-2 bg-surface px-3.5 py-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: seg.color }}>
                <span aria-hidden="true" className="inline-block size-2 rounded-full" style={{ background: seg.color }} />
                <Term label={seg.label} />
              </div>
              <div className={`num mt-1 text-xl font-semibold ${m ? TONE_CLASS[toneOf(m.total_return_pct)] : 'text-muted'}`}>
                {m ? formatSignedPct(m.total_return_pct) : 'Not evaluated'}
              </div>
              <div className="num text-[11px] text-muted">{m ? `Sharpe ${formatRatio(m.sharpe_ratio)} · ${m.total_trades} trades` : 'No configuration was selected'}</div>
              <div className="mt-1 text-[11px] leading-4 text-faint">{seg.note}</div>
            </li>
          )
        })}
      </ul>
      <Table caption="Train, validation and test metrics side by side" className="rounded-lg border border-line">
        <thead>
          <tr>
            <Th>Metric</Th>
            {SEG_KEYS.map((k) => (
              <Th key={k} numeric>
                <span className="inline-flex items-center gap-1.5" style={{ color: SEGMENTS[k].color }}>
                  <span aria-hidden="true" className="inline-block size-2 rounded-full" style={{ background: SEGMENTS[k].color }} />
                  {SEGMENTS[k].label}
                </span>
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Tr key={row.key}>
              <Td className="text-muted"><Term label={row.label} /></Td>
              {row.cells.map((c, i) => (
                <Td key={i} numeric className="whitespace-nowrap">{c}</Td>
              ))}
            </Tr>
          ))}
        </tbody>
      </Table>
    </div>
  )
}

/** Ids whose equity reveal already played in this session, so toggling Simple/Advanced does not replay it. */
const revealedEquity = new Set<string>()

/** One-time left-to-right clip reveal of an equity chart container, once per result id. Never interpolates values. */
export function EquityReveal({ resultId, children }: { resultId: string; children: ReactNode }) {
  const [play] = useState(() => !revealedEquity.has(resultId))
  useEffect(() => {
    revealedEquity.add(resultId)
  }, [resultId])
  return <div className={`${play ? 'gq-wipe ' : ''}h-72 overflow-hidden rounded-lg border border-line`}>{children}</div>
}
