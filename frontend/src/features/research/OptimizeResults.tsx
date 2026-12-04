import { useMemo, useState, memo } from 'react'
import type { Candidate, OptimizeResult } from '../../api/types'
import { DASH, formatSignedPct, toneOf } from '../../lib/backtestFormat'
import { formatIsoUtc } from '../../lib/format'
import {
  comparisonRows,
  deltaTone,
  formatDelta,
  formatParams,
  formatScore,
  formatWindow,
  stabilityRows,
} from '../../lib/researchFormat'
import {
  sortCandidates,
  type CandidateSortDir,
  type CandidateSortKey,
} from '../../lib/researchHeatmap'
import { Term } from '../../components/ui/Term'
import { EquityLines, type LineSpec } from './EquityLines'
import { Heatmap } from './Heatmap'
import { Badge, Section, TONE_CLASS, Warning } from './ui'

const SEG_COLORS = { train: '#d4af37', validation: '#5b9bd5', test: '#b48ead' }

function OptimizeResultsImpl({ result: r, objectiveLabel }: { result: OptimizeResult; objectiveLabel: string }) {
  return (
    <div className="flex flex-col gap-5">
      <Summary r={r} />
      <Selection r={r} />
      <Section title={`Parameter heatmap (${objectiveLabel})`}>
        <Heatmap candidates={r.candidates} params={r.grid.params} objectiveLabel={objectiveLabel} />
      </Section>
      <Section title={`Leaderboard (${r.candidates.length} candidates, in-sample ranking)`}>
        <Leaderboard candidates={r.candidates} />
      </Section>
    </div>
  )
}

function Summary({ r }: { r: OptimizeResult }) {
  const d = r.dataset
  const segs = [
    ['In-sample (train)', r.split.train],
    ['Validation', r.split.validation],
    ['Out-of-sample (test, frozen)', r.split.test],
  ] as const
  return (
    <Section title="Experiment summary">
      <div className="grid gap-2 rounded border border-line bg-surface p-3 text-[11px] sm:grid-cols-2">
        <div className="num text-muted">
          <span className="text-faint">Dataset </span>
          {d.symbol} {d.timeframe} {d.price_side.toUpperCase()} · {d.provider} · {d.bars.toLocaleString('en-US')} bars
        </div>
        <div className="num text-muted">
          <span className="text-faint">Retrieved </span>
          {formatIsoUtc(d.retrieved_at)}
        </div>
        <div className="num text-muted">
          <span className="text-faint">Fingerprint </span>
          {d.fingerprint} <span className="text-faint">· code v{d.code_version}</span>
        </div>
        <div className="num text-muted">
          <span className="text-faint">Trials </span>
          {r.stability.n_trials} valid of {r.grid.raw_combinations} raw ({r.grid.invalid_skipped} constraint-invalid skipped)
        </div>
        {segs.map(([label, w]) => (
          <div key={label} className="num text-muted sm:col-span-2">
            <span className="text-faint">{label} </span>
            {formatWindow(w)}
          </div>
        ))}
      </div>
      {/* The backend's warnings already include the holdout-reuse notice (holdout_reuse_count > 0). */}
      {r.warnings.length > 0 && (
        <ul className="flex flex-col gap-1.5" aria-label="Warnings" role="alert">
          {r.warnings.map((w) => (
            <Warning key={w}>{w}</Warning>
          ))}
        </ul>
      )}
    </Section>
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
        <div role="status" className="rounded border border-line bg-surface p-4 text-xs text-muted">
          No configuration was selected: no finalist passed the validation eligibility rules (enough trades, not stopped
          out, defined score). The test segment was therefore <strong className="text-text">not evaluated</strong>.
          Try a wider grid, a lower min-trades value or a different period. See the leaderboard for diagnostics.
        </div>
      </Section>
    )
  }
  const deg = r.degradation
  const delta = (label: string, v: number | null, unit: 'ratio' | 'pp') => (
    <tr key={label} className="border-t border-line/60">
      <td className="px-3 py-1.5 text-muted">{label}</td>
      <td className={`num px-3 py-1.5 text-right ${TONE_CLASS[deltaTone(v)]}`}>{formatDelta(v, unit)}</td>
    </tr>
  )
  return (
    <>
      <Section title="Selected configuration" aside={<Badge>selected</Badge>}>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-text">{sel.strategy.id}</span>
          <span className="num rounded border border-line bg-surface px-2 py-0.5 text-gold">
            {formatParams(sel.params)}
          </span>
          <span className="text-faint">train rank #{sel.train_rank}</span>
        </div>
      </Section>

      <Section title="Train / Validation / Test comparison">
        <div className="overflow-x-auto rounded border border-line">
          <table className="w-full min-w-120 border-collapse text-xs">
            <thead className="bg-surface-2 text-left text-[10px] uppercase tracking-wider text-faint">
              <tr>
                <th className="px-3 py-2 font-medium">Metric</th>
                <th className="px-3 py-2 text-right font-medium" style={{ color: SEG_COLORS.train }}>In-sample (train)</th>
                <th className="px-3 py-2 text-right font-medium" style={{ color: SEG_COLORS.validation }}>Validation</th>
                <th className="px-3 py-2 text-right font-medium" style={{ color: SEG_COLORS.test }}>Out-of-sample (test)</th>
              </tr>
            </thead>
            <tbody>
              {comparisonRows(r.comparison.train, r.comparison.validation, r.comparison.test, [r.split.train, r.split.validation, r.comparison.test ? r.split.test : null]).map((row) => (
                <tr key={row.key} className="border-t border-line/60">
                  <td className="px-3 py-1.5 text-muted"><Term label={row.label} /></td>
                  {row.cells.map((c, i) => (
                    <td key={i} className="num whitespace-nowrap px-3 py-1.5 text-right">{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Degradation (later segment minus train)">
          <div className="overflow-hidden rounded border border-line">
            <table className="w-full border-collapse text-xs">
              <tbody>
                {delta('Sharpe: validation − train', deg.sharpe_val_minus_train, 'ratio')}
                {delta('Sharpe: test − train', deg.sharpe_test_minus_train, 'ratio')}
                {delta('Annual return: validation − train (pp)', deg.annual_return_val_minus_train, 'pp')}
                {delta('Annual return: test − train (pp)', deg.annual_return_test_minus_train, 'pp')}
                {delta('Max drawdown: test − train (pp)', deg.max_dd_test_minus_train, 'pp')}
                <tr className="border-t border-line/60">
                  <td className="px-3 py-1.5 text-muted"><Term label="Sharpe retention (test / train)" /></td>
                  <td className="num px-3 py-1.5 text-right">{deg.sharpe_retention_test === null ? DASH : deg.sharpe_retention_test.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Section>
        <Section title="Stability indicators">
          <ul className="flex flex-col gap-1.5">
            {stabilityRows(r).map((row) => (
              <li key={row.key} className="rounded border border-line bg-surface px-3 py-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="text-muted"><Term label={row.label} /></span>
                  <span className={`num ${TONE_CLASS[row.tone]}`}>{row.value}</span>
                </div>
                <div className="text-[10px] leading-4 text-faint">{row.note}</div>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <Section title="Equity of the selected configuration (segments restart at initial capital)">
        <div className="mb-1 flex flex-wrap gap-3 text-[11px]">
          {series.map((s) => (
            <span key={s.label} className="flex items-center gap-1.5 text-muted">
              <span className="inline-block h-0.5 w-4" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
        <div className="h-72 overflow-hidden rounded border border-line">
          <EquityLines series={series} ariaLabel="Equity of the selected configuration by segment (UTC)" />
        </div>
      </Section>
    </>
  )
}

const COLS: { key: CandidateSortKey | null; label: string; right?: boolean }[] = [
  { key: 'train_rank', label: 'Rank' },
  { key: null, label: 'Parameters' },
  { key: 'train_score', label: 'Train score', right: true },
  { key: 'validation_score', label: 'Val score', right: true },
  { key: 'train_ret', label: 'Train ret', right: true },
  { key: 'val_ret', label: 'Val ret', right: true },
  { key: 'train_trades', label: 'Train #', right: true },
  { key: 'val_trades', label: 'Val #', right: true },
  { key: null, label: 'Status' },
]
const PAGE = 100

function Leaderboard({ candidates }: { candidates: readonly Candidate[] }) {
  const [sort, setSort] = useState<{ key: CandidateSortKey; dir: CandidateSortDir }>({ key: 'train_rank', dir: 'asc' })
  const [all, setAll] = useState(false)
  const rows = useMemo(() => sortCandidates(candidates, sort.key, sort.dir), [candidates, sort])
  const shown = all ? rows : rows.slice(0, PAGE)
  const toggle = (key: CandidateSortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'train_rank' ? 'asc' : 'desc' }))
  return (
    <div className="flex flex-col gap-1">
      <div className="max-h-96 overflow-auto rounded border border-line">
        <table className="w-full min-w-180 border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-surface-2 text-left text-[10px] uppercase tracking-wider text-faint">
            <tr>
              {COLS.map((c) => {
                const active = c.key !== null && sort.key === c.key
                return (
                  <th
                    key={c.label}
                    scope="col"
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={`px-3 py-2 font-medium ${c.right ? 'text-right' : ''}`}
                  >
                    {c.key ? (
                      <button type="button" onClick={() => toggle(c.key!)} className={`uppercase tracking-wider hover:text-text ${active ? 'text-gold' : ''}`}>
                        {c.label}
                        {active ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr
                key={JSON.stringify(c.params)}
                className={`border-t border-line/60 ${c.selected ? 'bg-gold/10' : 'hover:bg-surface'} ${c.train_eligible ? '' : 'opacity-45'}`}
              >
                <td className="num px-3 py-1.5 text-muted">{c.train_rank ?? DASH}</td>
                <td className="num whitespace-nowrap px-3 py-1.5">{formatParams(c.params)}</td>
                <td className="num px-3 py-1.5 text-right">{formatScore(c.train_score)}</td>
                <td className="num px-3 py-1.5 text-right">{formatScore(c.validation_score)}</td>
                <td className={`num px-3 py-1.5 text-right ${TONE_CLASS[toneOf(c.train.total_return_pct)]}`}>{formatSignedPct(c.train.total_return_pct)}</td>
                <td className={`num px-3 py-1.5 text-right ${TONE_CLASS[toneOf(c.validation.total_return_pct)]}`}>{formatSignedPct(c.validation.total_return_pct)}</td>
                <td className="num px-3 py-1.5 text-right text-muted">{c.train.total_trades}</td>
                <td className="num px-3 py-1.5 text-right text-muted">{c.validation.total_trades}</td>
                <td className="px-3 py-1.5">
                  <span className="flex flex-wrap gap-1">
                    {c.selected && <Badge>selected</Badge>}
                    {c.finalist && !c.selected && <Badge tone="up">finalist</Badge>}
                    {!c.train_eligible && <Badge tone="muted">ineligible</Badge>}
                    {c.train_eligible && !c.validation_eligible && c.finalist && <Badge tone="down">val ineligible</Badge>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > PAGE && (
        <button type="button" onClick={() => setAll((a) => !a)} className="self-start text-[11px] text-gold hover:underline">
          {all ? `Show first ${PAGE}` : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  )
}

/** Memoised: result objects are immutable, so unrelated parent re-renders skip the heavy tables and charts. */
export const OptimizeResults = memo(OptimizeResultsImpl)
