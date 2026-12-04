import { useMemo, memo } from 'react'
import type { WalkForwardResult } from '../../api/types'
import { Banner } from '../../components/ui/Banner'
import { Table, Td, Th, Tr } from '../../components/ui/Table'
import { DASH, formatPlainPct, formatRatio, formatSignedPct, formatUsd, toneOf } from '../../lib/backtestFormat'
import { formatIsoUtc } from '../../lib/format'
import { foldBars, formatParams, formatRange, formatScore } from '../../lib/researchFormat'
import { THEME } from '../../lib/theme'
import { Conclusions } from './Conclusions'
import { EquityReveal, HeadlineSummary, type DetailView } from './ResultSummary'
import { EquityLines, type LineSpec } from './EquityLines'
import { Badge, Section, Stat, TONE_CLASS } from './ui'

function WalkForwardResultsImpl({ result: r, resultId, detail }: { result: WalkForwardResult; resultId: string; detail: DetailView }) {
  const advanced = detail === 'advanced'
  const a = r.aggregate
  const m = r.oos.metrics
  const series = useMemo<LineSpec[]>(
    () => [{ label: 'Out-of-sample (stitched)', color: THEME.series[1], points: r.oos.equity }],
    [r.oos.equity],
  )
  const d = r.dataset
  const bars = useMemo(() => foldBars(r.folds), [r.folds])
  const details: [string, string][] = [
    ['Dataset', `${d.symbol} ${d.timeframe} ${d.price_side.toUpperCase()} · ${d.provider} · ${d.bars.toLocaleString('en-US')} bars`],
    ['Retrieved', formatIsoUtc(d.retrieved_at)],
    ['Fingerprint', `${d.fingerprint} · code v${d.code_version}`],
    ['Mode', `${r.config.mode}, ${r.config.folds} folds, test window ${r.config.test_window_bars} bars, initial train ${r.config.initial_train_bars} bars`],
    ['Walk-forward region', `${formatRange(r.region.first, r.region.last)} (${r.region.bars.toLocaleString('en-US')} bars) · gold buy & hold ${formatSignedPct(r.region.underlying_change_pct)}`],
    ['Excluded final holdout', `${formatRange(r.holdout.first, r.holdout.last)} (${r.holdout.bars.toLocaleString('en-US')} bars, untouched) · gold buy & hold ${formatSignedPct(r.holdout.underlying_change_pct)}`],
    ['Trials per fold', `${r.grid.valid_combinations} valid of ${r.grid.raw_combinations} raw (${r.grid.invalid_skipped} skipped)`],
  ]
  return (
    <div className="flex flex-col gap-6">
      <HeadlineSummary result={r} />
      <Conclusions result={r} />

      {m.stopped_out && (
        <Banner tone="danger" title="Account stopped out">Equity reached zero in the stitched out-of-sample run.</Banner>
      )}

      {advanced && (
      <Section title="Aggregate (out-of-sample)">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          <Stat label="WF efficiency" value={formatRatio(a.walk_forward_efficiency)} hint="OOS annual / mean train annual" />
          <Stat label="Mean train Sharpe" value={formatRatio(a.mean_train_sharpe)} />
          <Stat label="Mean test Sharpe" value={formatRatio(a.mean_test_sharpe)} tone={toneOf(a.mean_test_sharpe)} />
          <Stat label="Profitable folds" value={`${a.profitable_folds} / ${a.total_folds}`} />
          <Stat label="Distinct param sets" value={String(a.distinct_param_sets)} hint="fewer = more stable choice" />
          <Stat label="OOS return" value={formatSignedPct(m.total_return_pct)} tone={toneOf(m.total_return_pct)} />
          <Stat label="OOS Sharpe" value={formatRatio(m.sharpe_ratio)} />
          <Stat label="OOS max DD" value={formatSignedPct(m.max_drawdown_pct)} tone={toneOf(m.max_drawdown_pct)} />
          <Stat label="OOS trades" value={String(m.total_trades)} hint={`win ${formatPlainPct(m.win_rate_pct)}`} />
          <Stat label="OOS final equity" value={formatUsd(m.final_equity)} />
        </div>
        <div className="num text-[11px] text-muted">
          {Object.entries(a.param_ranges).map(([k, v]) => (
            <span key={k} className="mr-4">
              <span className="text-faint">{k} chosen </span>
              {v.min}–{v.max}
            </span>
          ))}
        </div>
      </Section>
      )}

      <Section title="Stitched out-of-sample equity (test windows only)">
        <EquityReveal resultId={resultId}>
          <EquityLines series={series} ariaLabel="Stitched out-of-sample walk-forward equity (UTC)" />
        </EquityReveal>
      </Section>

      <Section title="Fold results: train vs test return">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted" aria-label="Chart legend">
          <li className="flex items-center gap-1.5"><span className="inline-block h-2 w-4 rounded-sm" style={{ background: THEME.series[0] }} aria-hidden="true" />Train return</li>
          <li className="flex items-center gap-1.5"><span className="inline-block h-2 w-4 rounded-sm" style={{ background: THEME.up }} aria-hidden="true" />Test return, positive</li>
          <li className="flex items-center gap-1.5"><span className="inline-block h-2 w-4 rounded-sm" style={{ background: THEME.down }} aria-hidden="true" />Test return, negative</li>
        </ul>
        <ol className="flex flex-col gap-1.5 rounded-lg border border-line bg-surface p-3" aria-label="Per-fold train and test return">
          {bars.map((b) => (
            <li key={b.index} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-2 text-xs" aria-label={`Fold ${b.index + 1}: train ${formatSignedPct(b.train)}, test ${formatSignedPct(b.test)}${b.skipped ? ', skipped' : ''}`}>
              <span className="num text-muted">Fold {b.index + 1}</span>
              <span className="flex flex-col gap-0.5" aria-hidden="true">
                <span className="block h-1.5 rounded-sm" style={{ width: `${b.trainWidth}%`, background: THEME.series[0], opacity: b.skipped ? 0.3 : 1 }} />
                <span className="block h-1.5 rounded-sm" style={{ width: `${b.testWidth}%`, background: (b.test ?? 0) < 0 ? THEME.down : THEME.up, opacity: b.skipped ? 0.3 : 1 }} />
              </span>
              <span className="num whitespace-nowrap text-right text-[11px]">
                <span className="text-muted">{formatSignedPct(b.train)}</span>
                {' / '}
                <span className={TONE_CLASS[toneOf(b.test)]}>{formatSignedPct(b.test)}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="text-[11px] text-faint">Bar length is the absolute return relative to the largest fold return; the sign is shown in the numbers (train / test). {DASH} = fold skipped.</p>
      </Section>

      {advanced && (
      <>
      <Section title="Folds">
        <Table caption="Walk-forward folds (scrollable)" className="rounded-lg border border-line">
          <thead>
            <tr>
              {['#', 'Train window', 'Test window', 'Gold B&H (test)', 'Selected params', 'Train Sharpe', 'Test Sharpe', 'Train ret', 'Test ret', 'Status'].map((h, i) => (
                <Th key={h} numeric={i >= 5 && i <= 8}>{h}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.folds.map((f) => (
              <Tr key={f.index} className={f.skipped ? 'opacity-50' : ''}>
                <Td className="num text-muted">{f.index + 1}</Td>
                <Td className="num whitespace-nowrap text-muted">{formatRange(f.train.first, f.train.last)}</Td>
                <Td className="num whitespace-nowrap text-muted">{formatRange(f.test.first, f.test.last)}</Td>
                <Td className="num text-muted">{formatSignedPct(f.test.underlying_change_pct)}</Td>
                <Td className="num whitespace-nowrap">{formatParams(f.selected_params)}</Td>
                <Td numeric>{formatScore(f.train_metrics?.sharpe_ratio)}</Td>
                <Td numeric>{formatScore(f.test_metrics?.sharpe_ratio)}</Td>
                <Td numeric>{formatSignedPct(f.train_metrics?.total_return_pct)}</Td>
                <Td numeric className={TONE_CLASS[toneOf(f.test_metrics?.total_return_pct)]}>{formatSignedPct(f.test_metrics?.total_return_pct)}</Td>
                <Td>{f.skipped ? <Badge tone="muted">skipped: no eligible candidate</Badge> : <span className="text-faint">{f.eligible_candidates} eligible</span>}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
        <p className="text-[11px] text-faint">{DASH} = fold skipped (flat, equity carried forward).</p>
      </Section>

      <Section title="Experiment details">
        <dl className="grid gap-x-6 gap-y-1 rounded-lg border border-line bg-surface p-3 text-xs sm:grid-cols-[max-content_1fr]">
          {details.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-faint">{k}</dt>
              <dd className="num break-words text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </Section>
      </>
      )}
    </div>
  )
}

/** Memoised: result objects are immutable, so unrelated parent re-renders skip the heavy tables and charts. */
export const WalkForwardResults = memo(WalkForwardResultsImpl)
