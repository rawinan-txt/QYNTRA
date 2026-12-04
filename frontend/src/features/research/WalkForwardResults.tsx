import { useMemo, memo } from 'react'
import type { WalkForwardResult } from '../../api/types'
import { DASH, formatPlainPct, formatRatio, formatSignedPct, formatUsd, toneOf } from '../../lib/backtestFormat'
import { formatIsoUtc } from '../../lib/format'
import { formatParams, formatRange, formatScore } from '../../lib/researchFormat'
import { EquityLines, type LineSpec } from './EquityLines'
import { Section, Stat, TONE_CLASS, Warning, Badge } from './ui'

function WalkForwardResultsImpl({ result: r }: { result: WalkForwardResult }) {
  const a = r.aggregate
  const m = r.oos.metrics
  const series = useMemo<LineSpec[]>(
    () => [{ label: 'Out-of-sample (stitched)', color: '#b48ead', points: r.oos.equity }],
    [r.oos.equity],
  )
  const d = r.dataset
  return (
    <div className="flex flex-col gap-5">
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
            <span className="text-faint">Mode </span>
            {r.config.mode}, {r.config.folds} folds, test window {r.config.test_window_bars} bars, initial train{' '}
            {r.config.initial_train_bars} bars
          </div>
          <div className="num text-muted sm:col-span-2">
            <span className="text-faint">Walk-forward region </span>
            {formatRange(r.region.first, r.region.last)} ({r.region.bars.toLocaleString('en-US')} bars) · <span className="text-faint">gold B&H </span>{formatSignedPct(r.region.underlying_change_pct)}
          </div>
          <div className="num text-muted sm:col-span-2">
            <span className="text-faint">Excluded final holdout (untouched) </span>
            {formatRange(r.holdout.first, r.holdout.last)} ({r.holdout.bars.toLocaleString('en-US')} bars) · <span className="text-faint">gold B&H </span>{formatSignedPct(r.holdout.underlying_change_pct)}
          </div>
          <div className="num text-muted sm:col-span-2">
            <span className="text-faint">Trials per fold </span>
            {r.grid.valid_combinations} valid of {r.grid.raw_combinations} raw ({r.grid.invalid_skipped} skipped)
          </div>
        </div>
        {r.warnings.length > 0 && (
          <ul className="flex flex-col gap-1.5" aria-label="Warnings">
            {r.warnings.map((w) => (
              <Warning key={w}>{w}</Warning>
            ))}
          </ul>
        )}
      </Section>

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
        {m.stopped_out && (
          <p role="alert" className="rounded border border-down/60 bg-down/15 px-3 py-1.5 text-xs font-medium text-down">
            Account stopped out — equity reached zero
          </p>
        )}
        <div className="num text-[11px] text-muted">
          {Object.entries(a.param_ranges).map(([k, v]) => (
            <span key={k} className="mr-4">
              <span className="text-faint">{k} chosen </span>
              {v.min}–{v.max}
            </span>
          ))}
        </div>
      </Section>

      <Section title="Stitched out-of-sample equity (test windows only)">
        <div className="h-72 overflow-hidden rounded border border-line">
          <EquityLines series={series} ariaLabel="Stitched out-of-sample walk-forward equity (UTC)" />
        </div>
      </Section>

      <Section title="Folds">
        <div className="overflow-x-auto rounded border border-line">
          <table className="w-full min-w-240 border-collapse text-xs">
            <thead className="bg-surface-2 text-left text-[10px] uppercase tracking-wider text-faint">
              <tr>
                {['#', 'Train window', 'Test window', 'Gold B&H (test)', 'Selected params', 'Train Sharpe', 'Test Sharpe', 'Train ret', 'Test ret', 'Status'].map((h, i) => (
                  <th key={h} scope="col" className={`px-3 py-2 font-medium ${i >= 5 && i <= 8 ? 'text-right' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.folds.map((f) => (
                <tr key={f.index} className={`border-t border-line/60 ${f.skipped ? 'opacity-50' : ''}`}>
                  <td className="num px-3 py-1.5 text-muted">{f.index + 1}</td>
                  <td className="num whitespace-nowrap px-3 py-1.5 text-muted">{formatRange(f.train.first, f.train.last)}</td>
                  <td className="num whitespace-nowrap px-3 py-1.5 text-muted">{formatRange(f.test.first, f.test.last)}</td>
                  <td className="num px-3 py-1.5 text-muted">{formatSignedPct(f.test.underlying_change_pct)}</td>
                  <td className="num whitespace-nowrap px-3 py-1.5">{formatParams(f.selected_params)}</td>
                  <td className="num px-3 py-1.5 text-right">{formatScore(f.train_metrics?.sharpe_ratio)}</td>
                  <td className="num px-3 py-1.5 text-right">{formatScore(f.test_metrics?.sharpe_ratio)}</td>
                  <td className="num px-3 py-1.5 text-right">{formatSignedPct(f.train_metrics?.total_return_pct)}</td>
                  <td className={`num px-3 py-1.5 text-right ${TONE_CLASS[toneOf(f.test_metrics?.total_return_pct)]}`}>
                    {formatSignedPct(f.test_metrics?.total_return_pct)}
                  </td>
                  <td className="px-3 py-1.5">
                    {f.skipped ? <Badge tone="muted">skipped: no eligible candidate</Badge> : <span className="text-faint">{f.eligible_candidates} eligible</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-faint">{DASH} = fold skipped (flat, equity carried forward).</p>
      </Section>
    </div>
  )
}

/** Memoised: result objects are immutable, so unrelated parent re-renders skip the heavy tables and charts. */
export const WalkForwardResults = memo(WalkForwardResultsImpl)
