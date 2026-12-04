import { useState } from 'react'
import { api, ApiError, reportHtmlUrl, reportMarkdownUrl } from '../../api/client'
import type { Job, ReportSummary } from '../../api/types'
import { EmptyState, InlineError, LoadingBlock } from '../../components/layout/States'
import { headlineItems, reportCreated, reportDataRange, reportTitle } from '../../lib/reports'
import type { ReportsState } from './useReports'
import { Badge, Section } from './ui'

const LINK =
  'rounded border border-line px-2 py-1 text-[11px] text-muted transition-colors hover:text-text focus-visible:text-text'

interface Props {
  reports: ReportsState
  onRetry: () => void
  /** Re-open a saved result in the result views. */
  onView: (job: Job) => void
  activeId: string | null
  /** True while a job is running: opening a report would replace its progress view. */
  viewDisabled?: boolean
}

export function SavedReports({ reports, onRetry, onView, activeId, viewDisabled = false }: Props) {
  const [opening, setOpening] = useState<string | null>(null)
  const [error, setError] = useState<ApiError | null>(null)

  const view = async (id: string) => {
    setOpening(id)
    setError(null)
    try {
      onView(await api.researchReport(id))
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError('UNKNOWN', 'Unexpected error.', null))
    } finally {
      setOpening(null)
    }
  }

  return (
    <Section title="Saved reports" aside={reports.status === 'ready' ? <span className="num text-[10px] text-faint">{reports.reports.length}</span> : undefined}>
      {reports.status === 'loading' && <LoadingBlock label="Loading saved reports" className="h-16" />}
      {reports.status === 'error' && <InlineError error={reports.error} title="Could not load saved reports" onRetry={onRetry} />}
      {reports.status === 'ready' && reports.reports.length === 0 && (
        <EmptyState title="No saved reports yet">
          Completed experiments appear here. Open one again, or print it to PDF from its HTML report.
        </EmptyState>
      )}
      {error && <InlineError error={error} title="Could not open the report" />}
      {reports.status === 'ready' && reports.reports.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Saved reports">
          {reports.reports.map((r) => (
            <ReportRow key={r.id} r={r} active={r.id === activeId} busy={opening === r.id} disabled={viewDisabled} onView={() => void view(r.id)} />
          ))}
        </ul>
      )}
    </Section>
  )
}

function ReportRow({ r, active, busy, disabled, onView }: { r: ReportSummary; active: boolean; busy: boolean; disabled: boolean; onView: () => void }) {
  return (
    <li className={`rounded border bg-surface px-3 py-2 text-xs ${active ? 'border-gold/60' : 'border-line'}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium text-text">{reportTitle(r)}</span>
        <span className="num text-[10px] text-faint">{r.id}</span>
        {r.warnings > 0 && (
          <Badge tone="gold">
            {r.warnings} {r.warnings === 1 ? 'warning' : 'warnings'}
          </Badge>
        )}
        <span className="num ml-auto text-[10px] text-muted">{reportCreated(r)}</span>
      </div>
      <div className="num mt-1 text-[11px] text-muted">
        <span className="text-faint">Data </span>
        {reportDataRange(r)} <span className="text-faint">· objective </span>
        {r.objective}
      </div>
      <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px]">
        {headlineItems(r).map((h) => (
          <div key={h.label} className="flex gap-1">
            <dt className="text-faint">{h.label}</dt>
            <dd className="num text-text">{h.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onView}
          disabled={busy || disabled}
          title={disabled ? 'Wait for the running job to finish' : undefined}
          aria-label={`View report ${r.id}`}
          className="rounded border border-gold/60 px-2 py-1 text-[11px] text-gold transition-colors hover:bg-gold/10 disabled:opacity-50"
        >
          {busy ? 'Opening…' : 'View'}
        </button>
        <a href={reportHtmlUrl(r.id)} target="_blank" rel="noopener noreferrer" className={LINK} aria-label={`Open printable report ${r.id} in a new tab`}>
          Open report
        </a>
        <a href={reportMarkdownUrl(r.id, true)} download className={LINK} aria-label={`Download Markdown report ${r.id}`}>
          Markdown
        </a>
      </div>
    </li>
  )
}
