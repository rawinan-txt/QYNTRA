import type { OptimizeResult, ResearchResult, SegmentMetrics, Window } from '../api/types'
import { THEME } from './theme'
import { DASH, formatPlainPct, formatRatio, formatSignedPct, toneOf, type Tone } from './backtestFormat'
import { formatIsoDate } from './format'

export const RESEARCH_DISCLAIMER =
  'Research output describes historical behaviour under stated assumptions. A good in-sample, validation or even out-of-sample result does not make a strategy profitable or reliable. Past performance does not guarantee future results.'

export const RESEARCH_LIMITATIONS: string[] = [
  'Single instrument and history (XAU/USD); the market regime mix inside each split dominates the results.',
  'Grid search only (no random/Bayesian search, no deflated-Sharpe or probability-of-overfitting statistic).',
  'Costs are simple constants (spread, slippage, commission); no swap, financing or liquidity limits.',
  'Each segment restarts flat with fresh capital, so segment curves are not one continuous account.',
  'Walk-forward selects the best train score in each fold, without an inner validation split.',
  'The holdout (test) loses value every time it is looked at; re-running experiments on the same data is a form of overfitting.',
]

/** "fast=10, slow=60" */
export function formatParams(p: Record<string, number> | null | undefined): string {
  if (!p) return DASH
  const e = Object.entries(p)
  return e.length === 0 ? DASH : e.map(([k, v]) => `${k}=${v}`).join(', ')
}

/** Score with 3 dp, null as dash. */
export function formatScore(v: number | null | undefined): string {
  return formatRatio(v, 3)
}

/** "2023-01-02 → 2024-03-01" from ISO strings. */
export function formatRange(first: string, last: string): string {
  return `${formatIsoDate(first)} → ${formatIsoDate(last)}`
}

export function formatWindow(w: Pick<Window, 'first' | 'last' | 'bars'>): string {
  return `${formatRange(w.first, w.last)} (${w.bars.toLocaleString('en-US')} bars)`
}

/** Signed degradation value with unit; null as dash. */
export function formatDelta(v: number | null | undefined, unit: 'ratio' | 'pp'): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH
  if (unit === 'pp') return formatSignedPct(v)
  return `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(3)}`
}

/** Degradation tone: for all listed deltas, negative is worse, so it is coloured red. */
export function deltaTone(v: number | null | undefined): Tone {
  return toneOf(v)
}

export interface IndicatorRow {
  key: string
  label: string
  value: string
  tone: Tone
  note: string
}

/** Stability indicators with short, neutral explanations (never claims reliability). */
export function stabilityRows(r: Pick<OptimizeResult, 'stability' | 'degradation'>): IndicatorRow[] {
  const s = r.stability
  const rows: IndicatorRow[] = []
  rows.push({
    key: 'n_trials',
    label: 'Trials evaluated',
    value: String(s.n_trials),
    tone: s.n_trials > 100 ? 'down' : 'neutral',
    note: 'The best of many trials is biased upward; more trials means a higher chance that a good score is luck.',
  })
  const sp = s.spearman_train_validation
  rows.push({
    key: 'spearman',
    label: 'Rank correlation (train vs validation)',
    value: sp === null ? DASH : sp.toFixed(2),
    tone: sp === null ? 'neutral' : sp < 0.2 ? 'down' : sp > 0.5 ? 'up' : 'neutral',
    note:
      sp === null
        ? 'Not enough candidates with both scores (needs at least 5).'
        : 'Near 0 or negative: the train ranking does not carry over to unseen data.',
  })
  rows.push({
    key: 'neighbor',
    label: 'Neighbour stability',
    value: formatRatio(s.neighbor_stability),
    tone: s.neighbor_stability === null ? 'neutral' : s.neighbor_stability < 0.5 ? 'down' : s.neighbor_stability >= 0.8 ? 'up' : 'neutral',
    note: 'Near 1: a plateau of similar parameters. Well below 1: an isolated spike, which is typically fragile.',
  })
  rows.push({
    key: 'profitable_train',
    label: 'Profitable candidates (train)',
    value: formatPlainPct(s.pct_profitable_train, 1),
    tone: 'neutral',
    note: 'Share of all evaluated parameter sets with positive total return in-sample.',
  })
  rows.push({
    key: 'profitable_val',
    label: 'Profitable candidates (validation)',
    value: formatPlainPct(s.pct_profitable_validation, 1),
    tone: 'neutral',
    note: 'Same share on the validation segment.',
  })
  rows.push({
    key: 'selected_rank',
    label: 'Selected train rank',
    value: s.selected_train_rank === null ? DASH : `#${s.selected_train_rank}`,
    tone: 'neutral',
    note: '1 = best in-sample. The selection also had to hold up on validation.',
  })
  const ret = r.degradation.sharpe_retention_test
  rows.push({
    key: 'retention',
    label: 'Sharpe retention (test / train)',
    value: ret === null ? DASH : ret.toFixed(2),
    tone: ret === null ? 'neutral' : ret < 0.5 ? 'down' : 'neutral',
    note: 'Share of the in-sample Sharpe that remained out-of-sample. Undefined when train Sharpe is not positive.',
  })
  return rows
}

export interface ComparisonRow {
  key: string
  label: string
  cells: [string, string, string]
}

/** Train / validation / test comparison rows; test column is dashes when null. */
export function comparisonRows(
  train: SegmentMetrics,
  validation: SegmentMetrics,
  test: SegmentMetrics | null,
  windows?: readonly [Window | undefined, Window | undefined, Window | null | undefined],
): ComparisonRow[] {
  const segs = [train, validation, test] as const
  const row = (key: string, label: string, f: (m: SegmentMetrics) => string): ComparisonRow => ({
    key,
    label,
    cells: segs.map((m) => (m ? f(m) : DASH)) as [string, string, string],
  })
  return [
    row('period', 'Period', (m) => formatRange(m.first, m.last)),
    row('bars', 'Bars', (m) => m.bars.toLocaleString('en-US')),
    row('sharpe', 'Sharpe', (m) => formatRatio(m.sharpe_ratio)),
    row('annual', 'Annual return', (m) => formatSignedPct(m.annual_return_pct)),
    row('total', 'Total return', (m) => formatSignedPct(m.total_return_pct)),
    ...(windows
      ? [
          {
            key: 'benchmark',
            label: 'Gold buy & hold (benchmark)',
            cells: windows.map((w) => formatSignedPct(w?.underlying_change_pct)) as [string, string, string],
          },
        ]
      : []),
    row('dd', 'Max drawdown', (m) => formatSignedPct(m.max_drawdown_pct)),
    row('trades', 'Trades', (m) => String(m.total_trades)),
    row('win', 'Win rate', (m) => formatPlainPct(m.win_rate_pct)),
    row('pf', 'Profit factor', (m) => formatRatio(m.profit_factor)),
    row('stop', 'Stopped out', (m) => (m.stopped_out ? 'YES' : 'no')),
  ]
}

export interface FoldBar {
  index: number
  skipped: boolean
  train: number | null
  test: number | null
  /** Bar lengths as a share (0..100) of the largest absolute return across all folds. */
  trainWidth: number
  testWidth: number
}

/** Per-fold train vs test return bars for the walk-forward visualisation. Display scaling only. */
export function foldBars(
  folds: readonly { index: number; skipped?: boolean; train_metrics: { total_return_pct: number | null } | null; test_metrics: { total_return_pct: number | null } | null }[],
): FoldBar[] {
  const val = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? null : v)
  const rows = folds.map((f) => ({
    index: f.index,
    skipped: !!f.skipped,
    train: val(f.train_metrics?.total_return_pct),
    test: val(f.test_metrics?.total_return_pct),
  }))
  const max = Math.max(0, ...rows.flatMap((r) => [Math.abs(r.train ?? 0), Math.abs(r.test ?? 0)]))
  const w = (v: number | null) => (v === null || max === 0 ? 0 : (Math.abs(v) / max) * 100)
  return rows.map((r) => ({ ...r, trainWidth: w(r.train), testWidth: w(r.test) }))
}

/** Train / validation / test identity: label, colour (categorical series, never up/down) and one-line meaning. */
export const SEGMENTS = {
  train: { label: 'In-sample (train)', color: THEME.series[0], note: 'Parameters were ranked on this segment, so it flatters the result.' },
  validation: { label: 'Validation', color: THEME.series[1], note: 'Used to choose among the finalists.' },
  test: { label: 'Out-of-sample (test)', color: THEME.series[2], note: 'Untouched until the choice was frozen. The honest number.' },
} as const

export interface HeadlineItem {
  key: string
  label: string
  value: string
  tone: Tone
  hint?: string
  /** Plain-language explanation for the Term tooltip when the glossary has no entry for the label. */
  explain?: string
}

export interface Headline {
  title: string
  items: HeadlineItem[]
}

/** Headline summary shown above the conclusions in both Simple and Advanced views. Display only; nothing is computed beyond formatting. */
export function researchHeadline(result: ResearchResult): Headline {
  if (result.kind === 'optimize') {
    const sel = result.selected
    const test = result.comparison.test
    if (!sel) {
      return {
        title: 'No configuration was selected; the test segment was not evaluated.',
        items: [{ key: 'trials', label: 'Trials', value: String(result.stability.n_trials), tone: 'neutral', explain: 'Number of valid parameter sets tried.' }],
      }
    }
    return {
      title: `Selected ${formatParams(sel.params)}`,
      items: [
        { key: 'test_return', label: 'Test return', value: test ? formatSignedPct(test.total_return_pct) : DASH, tone: test ? toneOf(test.total_return_pct) : 'neutral', hint: 'Out-of-sample, frozen choice', explain: 'Total return of the chosen parameters on the untouched test segment, evaluated once after the choice was frozen. Historical, not a forecast.' },
        { key: 'test_sharpe', label: 'Test Sharpe', value: test ? formatRatio(test.sharpe_ratio) : DASH, tone: test ? toneOf(test.sharpe_ratio) : 'neutral', hint: `Train ${formatRatio(result.comparison.train.sharpe_ratio)}`, explain: 'Sharpe ratio on the test segment (return per unit of volatility). Compare it with the train Sharpe: a large drop signals overfitting.' },
        { key: 'retention', label: 'Sharpe retention', value: result.degradation.sharpe_retention_test === null ? DASH : result.degradation.sharpe_retention_test.toFixed(2), tone: 'neutral', hint: 'Test / train; near 1 is better', explain: 'Test Sharpe divided by train Sharpe: how much of the in-sample result survived on unseen data. Undefined when the train Sharpe is not positive.' },
        { key: 'trials', label: 'Trials', value: String(result.stability.n_trials), tone: 'neutral', hint: `Train rank #${sel.train_rank}`, explain: 'Number of valid parameter sets tried. The best of many trials is biased upward, so more trials raises the chance that a good in-sample score is luck.' },
      ],
    }
  }
  const a = result.aggregate
  const m = result.oos.metrics
  return {
    title: `Walk-forward, ${a.total_folds} folds, out-of-sample`,
    items: [
      { key: 'oos_return', label: 'OOS return', value: formatSignedPct(m.total_return_pct), tone: toneOf(m.total_return_pct), hint: 'Stitched test windows' },
      { key: 'oos_sharpe', label: 'OOS Sharpe', value: formatRatio(m.sharpe_ratio), tone: toneOf(m.sharpe_ratio), hint: `Mean train ${formatRatio(a.mean_train_sharpe)}` },
      { key: 'efficiency', label: 'WF efficiency', value: formatRatio(a.walk_forward_efficiency), tone: 'neutral', hint: 'OOS annual / mean train annual' },
      { key: 'folds', label: 'Profitable folds', value: `${a.profitable_folds} / ${a.total_folds}`, tone: 'neutral', hint: `${a.distinct_param_sets} distinct param sets` },
    ],
  }
}
