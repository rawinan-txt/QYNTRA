import type { ReportSummary } from '../api/types'
import { DASH, formatRatio, formatSignedPct } from './backtestFormat'
import { formatIsoDate, formatIsoUtc } from './format'
import { formatParams } from './researchFormat'

export const REPORT_KIND_LABEL: Record<ReportSummary['kind'], string> = {
  optimize: 'Optimize',
  walk_forward: 'Walk-forward',
}

export interface HeadlineItem {
  label: string
  value: string
}

/** Headline numbers of a saved report: only values present in the summary, formatted at display time. */
export function headlineItems(r: ReportSummary): HeadlineItem[] {
  const h = r.headline
  const items: HeadlineItem[] = []
  items.push({ label: 'Params', value: h.params ? formatParams(h.params) : r.kind === 'walk_forward' ? 'varies by fold' : DASH })
  if (r.kind === 'optimize') {
    items.push({ label: 'Test Sharpe', value: formatRatio(h.test_sharpe) })
    items.push({ label: 'Test return', value: formatSignedPct(h.test_return_pct) })
    if (h.holdout_reuse_count !== null) items.push({ label: 'Test reuse', value: String(h.holdout_reuse_count) })
  } else {
    items.push({
      label: 'Profitable folds',
      value: h.profitable_folds === null || h.total_folds === null ? DASH : `${h.profitable_folds} / ${h.total_folds}`,
    })
    items.push({ label: 'Mean test Sharpe', value: formatRatio(h.mean_test_sharpe) })
  }
  return items
}

export function reportTitle(r: ReportSummary): string {
  return `${REPORT_KIND_LABEL[r.kind]} · ${r.strategy_id} · ${r.timeframe}`
}

export function reportDataRange(r: ReportSummary): string {
  return `${formatIsoDate(r.data_first)} → ${formatIsoDate(r.data_last)}`
}

export function reportCreated(r: ReportSummary): string {
  return formatIsoUtc(r.created_at)
}
