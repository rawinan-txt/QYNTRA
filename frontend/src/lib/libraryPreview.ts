import type { ReportSummary } from '../api/types'
import { formatRatio, formatSignedPct, toneOf, type Tone } from './backtestFormat'
import { REPORT_KIND_LABEL, reportCreated } from './reports'
import { strategyLabel } from './strategyNames'

/** Title and secondary line of a saved result: strategy (human name) + kind + timeframe, then date and objective. */
export function resultTitle(
  r: ReportSummary,
  strategies?: readonly { id: string; name: string }[] | null,
): { title: string; subtitle: string } {
  return {
    title: `${strategyLabel(r.strategy_id, strategies)} · ${REPORT_KIND_LABEL[r.kind]} · ${r.timeframe}`,
    subtitle: `${reportCreated(r)} · objective ${r.objective.replace(/_/g, ' ')}`,
  }
}

export interface PreviewMetric {
  key: string
  label: string
  value: string
  tone: Tone
}

/** Headline metrics of the saved summary, with a tone for sign. Values already stored in the summary; nothing is recomputed. */
export function previewMetrics(r: ReportSummary): PreviewMetric[] {
  const h = r.headline
  if (r.kind === 'optimize') {
    return [
      { key: 'test_return', label: 'Test return', value: formatSignedPct(h.test_return_pct), tone: toneOf(h.test_return_pct) },
      { key: 'test_sharpe', label: 'Test Sharpe', value: formatRatio(h.test_sharpe), tone: toneOf(h.test_sharpe) },
      ...(h.holdout_reuse_count !== null
        ? [{ key: 'reuse', label: 'Test reuse', value: String(h.holdout_reuse_count), tone: 'neutral' as Tone }]
        : []),
    ]
  }
  return [
    {
      key: 'folds',
      label: 'Profitable folds',
      value: h.profitable_folds === null || h.total_folds === null ? '—' : `${h.profitable_folds} / ${h.total_folds}`,
      tone: 'neutral',
    },
    { key: 'mean_test_sharpe', label: 'Mean test Sharpe', value: formatRatio(h.mean_test_sharpe), tone: toneOf(h.mean_test_sharpe) },
  ]
}

export interface WarningNote {
  key: string
  title: string
  text: string
}

/**
 * Plain-language explanations for the warnings of a saved result. The list summary only carries a warning COUNT and a few
 * headline numbers, so the notes explain what those mean and point to the full text in the opened result; they never
 * invent the content of an individual backend warning.
 */
export function warningNotes(r: ReportSummary): WarningNote[] {
  const h = r.headline
  const notes: WarningNote[] = []
  if (r.warnings > 0) {
    notes.push({
      key: 'backend',
      title: `${r.warnings} warning${r.warnings === 1 ? '' : 's'} recorded`,
      text: 'Warnings mark things that make a result less trustworthy, such as many trials, few trades or a different market regime in different segments. Open the result to read each warning in its Conclusions section.',
    })
  }
  if (r.kind === 'optimize' && h.holdout_reuse_count !== null && h.holdout_reuse_count > 0) {
    notes.push({
      key: 'holdout-reuse',
      title: `Test segment reused (${h.holdout_reuse_count})`,
      text: `The same data was already used for ${h.holdout_reuse_count} earlier experiment${h.holdout_reuse_count === 1 ? '' : 's'}. Every repeated look at the test segment makes the out-of-sample number less honest, because choices drift toward what worked there.`,
    })
  }
  if (r.kind === 'optimize' && h.test_sharpe !== null && h.test_sharpe <= 0) {
    notes.push({
      key: 'test-sharpe',
      title: 'Test Sharpe is not positive',
      text: 'On the untouched test segment the selected configuration did not earn a positive risk-adjusted return. Treat a good in-sample result with suspicion.',
    })
  }
  if (r.kind === 'walk_forward' && h.profitable_folds !== null && h.total_folds !== null && h.total_folds > 0 && h.profitable_folds * 2 < h.total_folds) {
    notes.push({
      key: 'few-folds',
      title: 'Fewer than half of the folds were profitable',
      text: `Only ${h.profitable_folds} of ${h.total_folds} test windows ended with a positive return, so the selection did not carry over reliably from training to testing.`,
    })
  }
  return notes
}
