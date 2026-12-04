import { useMemo, useState, memo } from 'react'
import type { Candidate, OptimizeResult } from '../../api/types'
import { Button } from '../../components/ui/Button'
import { Table, Td, Th, Tr } from '../../components/ui/Table'
import { Term } from '../../components/ui/Term'
import { DASH, formatSignedPct, toneOf } from '../../lib/backtestFormat'
import { formatIsoUtc } from '../../lib/format'
import { paginate } from '../../lib/pagination'
import { comparisonRows, deltaTone, formatDelta, formatParams, formatScore, formatWindow, stabilityRows } from '../../lib/researchFormat'
import { sortCandidates, type CandidateSortDir, type CandidateSortKey } from '../../lib/researchHeatmap'
import { THEME } from '../../lib/theme'
import { Conclusions } from './Conclusions'
import { EquityLines, type LineSpec } from './EquityLines'
import { Heatmap } from './Heatmap'
import { Badge, Section, TONE_CLASS } from './ui'

const SEG_COLORS = { train: THEME.series[0], validation: THEME.series[1], test: THEME.series[2] }

function OptimizeResultsImpl({ result: r, objectiveLabel }: { result: OptimizeResult; objectiveLabel: string }) {
  return (
    <div className="flex flex-col gap-6">
      <Conclusions result={r} />
      <Selection r={r} />
      <Section title={`Leaderboard (${r.candidates.length} candidates, in-sample ranking)`}>
        <Leaderboard candidates={r.candidates} />
      </Section>
      <Section title={`Parameter heatmap (${objectiveLabel})`}>
        <Heatmap candidates={r.candidates} params={r.grid.params} objectiveLabel={objectiveLabel} />
      </Section>
      {r.selected && <StabilityRisk r={r} />}
      <ExperimentDetails r={r} />
    </div>
  )
}

function Selection({ r }: { r: OptimizeResult }) {
  const sel = r.selected
  const series = useMemo<LineSpec[]>(
    () => [
      { label: 'In-sample (train)', color: SEG_COLORS.train, points: r.equity.train },
      { label: 'Validation', color: SEG_COLORS.validation, points: r.equity.validation },
      ...(r.equity.test ? [{ label: 'Out-of-sample (test, frozen)', color: SEG_COLORS.test, points: r.equity.test }] : []),
    ],
    [r.equity],
  )
  if (!sel) {
    return (
      <Section title="Selected configuration">
        <div role="status" className="rounded-lg border border-line bg-surface p-4 text-xs leading-5 text-muted">
          No configuration was selected, so the test segment was <strong className="text-text">not evaluated</strong>. See the
          leaderboard for diagnostics.
        </div>
      </Section>
    )
  }
  return (
    <>
      <Section title="Selected configuration" aside={<Badge>selected</Badge>}>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-text">{sel.strategy.id}</span>
          <span className="num rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-[#8DB8FF]">{formatParams(sel.params)}</span>
          <span className="text-faint">train rank #{sel.train_rank}</span>
        </div>
      </Section>

      <Section title="Train / Validation / Test comparison">
        <Table caption="Train, validation and test metrics side by side" className="rounded-lg border border-line">
          <thead>
            <tr>
              <Th>Metric</Th>
              <Th numeric style={{ color: SEG_COLORS.train }}>In-sample (train)</Th>
              <Th numeric style={{ color: SEG_COLORS.validation }}>Validation</Th>
              <Th numeric style={{ color: SEG_COLORS.test }}>Out-of-sample (test)</Th>
            </tr>
          </thead>
          <tbody>
            {comparisonRows(r.comparison.train, r.comparison.validation, r.comparison.test, [r.split.train, r.split.validation, r.comparison.test ? r.split.test : null]).map((row) => (
              <Tr key={row.key}>
                <Td className="text-muted"><Term label={row.label} /></Td>
                {row.cells.map((c, i) => (
                  <Td key={i} numeric className="whitespace-nowrap">{c}</Td>
                ))}
              </Tr>
            ))}
          </tbody>
        </Table>
      </Section>

      <Section title="Equity of the selected configuration" aside={<span className="text-[11px] text-faint">segments restart at initial capital</span>}>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]" aria-label="Chart legend">
          {series.map((s) => (
            <li key={s.label} className="flex items-center gap-1.5 text-muted">
              <span className="inline-block h-0.5 w-4" style={{ background: s.color }} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>
        <div className="h-72 overflow-hidden rounded-lg border border-line">
          <EquityLines series={series} ariaLabel="Equity of the selected configuration by segment (UTC)" />
        </div>
      </Section>
    </>
  )
}

function StabilityRisk({ r }: { r: OptimizeResult }) {
  const deg = r.degradation
  const delta = (label: string, v: number | null, unit: 'ratio' | 'pp') => (
    <Tr key={label}>
      <Td className="text-muted">{label}</Td>
      <Td numeric className={TONE_CLASS[deltaTone(v)]}>{formatDelta(v, unit)}</Td>
    </Tr>
  )
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Section title="Degradation (later segment minus train)">
        <Table caption="Degradation from train to later segments" className="rounded-lg border border-line">
          <tbody>
            {delta('Sharpe: validation − train', deg.sharpe_val_minus_train, 'ratio')}
            {delta('Sharpe: test − train', deg.sharpe_test_minus_train, 'ratio')}
            {delta('Annual return: validation − train (pp)', deg.annual_return_val_minus_train, 'pp')}
            {delta('Annual return: test − train (pp)', deg.annual_return_test_minus_train, 'pp')}
            {delta('Max drawdown: test − train (pp)', deg.max_dd_test_minus_train, 'pp')}
            <Tr>
              <Td className="text-muted"><Term label="Sharpe retention (test / train)" /></Td>
              <Td numeric>{deg.sharpe_retention_test === null ? DASH : deg.sharpe_retention_test.toFixed(2)}</Td>
            </Tr>
          </tbody>
        </Table>
      </Section>
      <Section title="Stability and risk indicators">
        <ul className="flex flex-col gap-1.5">
          {stabilityRows(r).map((row) => (
            <li key={row.key} className="rounded-md border border-line bg-surface px-3 py-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="text-muted"><Term label={row.label} /></span>
                <span className={`num ${TONE_CLASS[row.tone]}`}>{row.value}</span>
              </div>
              <div className="text-[11px] leading-4 text-faint">{row.note}</div>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}

function ExperimentDetails({ r }: { r: OptimizeResult }) {
  const d = r.dataset
  const segs = [
    ['In-sample (train)', r.split.train],
    ['Validation', r.split.validation],
    ['Out-of-sample (test, frozen)', r.split.test],
  ] as const
  const rows: [string, string][] = [
    ['Dataset', `${d.symbol} ${d.timeframe} ${d.price_side.toUpperCase()} · ${d.provider} · ${d.bars.toLocaleString('en-US')} bars`],
    ['Retrieved', formatIsoUtc(d.retrieved_at)],
    ['Fingerprint', `${d.fingerprint} · code v${d.code_version}`],
    ['Trials', `${r.stability.n_trials} valid of ${r.grid.raw_combinations} raw (${r.grid.invalid_skipped} constraint-invalid skipped)`],
    ...segs.map(([label, w]) => [label, formatWindow(w)] as [string, string]),
  ]
  return (
    <Section title="Experiment details">
      <dl className="grid gap-x-6 gap-y-1 rounded-lg border border-line bg-surface p-3 text-xs sm:grid-cols-[max-content_1fr]">
        {rows.map(([k, val]) => (
          <div key={k} className="contents">
            <dt className="text-faint">{k}</dt>
            <dd className="num break-words text-muted">{val}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

const COLS: { key: CandidateSortKey | null; label: string; numeric?: boolean }[] = [
  { key: 'train_rank', label: 'Rank' },
  { key: null, label: 'Parameters' },
  { key: 'train_score', label: 'Train score', numeric: true },
  { key: 'validation_score', label: 'Val score', numeric: true },
  { key: 'train_ret', label: 'Train ret', numeric: true },
  { key: 'val_ret', label: 'Val ret', numeric: true },
  { key: 'train_trades', label: 'Train #', numeric: true },
  { key: 'val_trades', label: 'Val #', numeric: true },
  { key: null, label: 'Status' },
]
const PAGE = 25

function Leaderboard({ candidates }: { candidates: readonly Candidate[] }) {
  const [sort, setSort] = useState<{ key: CandidateSortKey; dir: CandidateSortDir }>({ key: 'train_rank', dir: 'asc' })
  const [page, setPage] = useState(0)
  const rows = useMemo(() => sortCandidates(candidates, sort.key, sort.dir), [candidates, sort])
  const slice = paginate(rows, page, PAGE)
  const toggle = (key: CandidateSortKey) => {
    setPage(0)
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'train_rank' ? 'asc' : 'desc' }))
  }
  return (
    <div className="flex flex-col gap-2">
      <Table caption="Candidate leaderboard (scrollable)" maxHeight="26rem" className="rounded-lg border border-line">
        <thead>
          <tr>
            {COLS.map((c) => {
              const active = c.key !== null && sort.key === c.key
              return (
                <Th key={c.label} numeric={c.numeric} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                  {c.key ? (
                    <button type="button" onClick={() => toggle(c.key!)} className={`uppercase tracking-wider hover:text-text ${active ? 'text-primary' : ''}`} aria-label={`Sort by ${c.label}`}>
                      {c.label}
                      {active ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  ) : (
                    c.label
                  )}
                </Th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {slice.rows.map((c) => (
            <Tr key={JSON.stringify(c.params)} className={`${c.selected ? 'bg-primary/10' : ''} ${c.train_eligible ? '' : 'opacity-50'}`}>
              <Td className="num text-muted">{c.train_rank ?? DASH}</Td>
              <Td className="num whitespace-nowrap">{formatParams(c.params)}</Td>
              <Td numeric>{formatScore(c.train_score)}</Td>
              <Td numeric>{formatScore(c.validation_score)}</Td>
              <Td numeric className={TONE_CLASS[toneOf(c.train.total_return_pct)]}>{formatSignedPct(c.train.total_return_pct)}</Td>
              <Td numeric className={TONE_CLASS[toneOf(c.validation.total_return_pct)]}>{formatSignedPct(c.validation.total_return_pct)}</Td>
              <Td numeric className="text-muted">{c.train.total_trades}</Td>
              <Td numeric className="text-muted">{c.validation.total_trades}</Td>
              <Td>
                <span className="flex flex-wrap gap-1">
                  {c.selected && <Badge>selected</Badge>}
                  {c.finalist && !c.selected && <Badge tone="up">finalist</Badge>}
                  {!c.train_eligible && <Badge tone="muted">ineligible</Badge>}
                  {c.train_eligible && !c.validation_eligible && c.finalist && <Badge tone="down">val ineligible</Badge>}
                </span>
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <span className="num">{slice.from}–{slice.to} of {rows.length}</span>
        {slice.pages > 1 && (
          <span className="ml-auto flex items-center gap-2">
            <Button size="sm" disabled={slice.page === 0} onClick={() => setPage(slice.page - 1)}>Previous</Button>
            <span className="num">Page {slice.page + 1} / {slice.pages}</span>
            <Button size="sm" disabled={slice.page >= slice.pages - 1} onClick={() => setPage(slice.page + 1)}>Next</Button>
          </span>
        )}
      </div>
    </div>
  )
}

/** Memoised: result objects are immutable, so unrelated parent re-renders skip the heavy tables and charts. */
export const OptimizeResults = memo(OptimizeResultsImpl)
