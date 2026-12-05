import { useMemo, useState } from 'react'
import { api, reportHtmlUrl, reportMarkdownUrl } from '../../api/client'
import type { ReportSummary, ResearchKind, StrategyInfo, Timeframe } from '../../api/types'
import type { WorkspaceProps } from '../../app/navigation'
import { Badge } from '../../components/ui/Badge'
import { Banner } from '../../components/ui/Banner'
import { Button, buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/Feedback'
import { Icon } from '../../components/ui/Icon'
import { Field, Input, Select } from '../../components/ui/Field'
import { activeFilters, DEFAULT_FILTERS, facetsOf, filterReports, isFiltered, librarySummary, withoutFilter, type LibraryFilters, type LibrarySort } from '../../lib/library'
import { previewMetrics, resultTitle, warningNotes } from '../../lib/libraryPreview'
import { stagger } from '../../lib/motion'
import { REPORT_KIND_LABEL, reportDataRange, headlineItems } from '../../lib/reports'
import { strategyLabel } from '../../lib/strategyNames'
import { useResource } from '../dataset/useResource'

const loadReports = (s: AbortSignal) => api.researchReports(s)
const loadStrategies = (s: AbortSignal) => api.strategies(s)

const TONE = { up: 'text-up', down: 'text-down', neutral: 'text-text' } as const

/** Open / HTML / Markdown. Accessible names are kept stable for tests and assistive tech. */
function Actions({ r, onOpen }: { r: ReportSummary; onOpen: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button size="sm" variant="secondary" onClick={onOpen} aria-label={`Open result ${r.id}`}>Open result</Button>
      <a href={reportHtmlUrl(r.id)} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')} aria-label={`View HTML report ${r.id} (opens in a new tab)`} title="View HTML report (new tab)">
        <Icon name="external" size={14} /> HTML report
      </a>
      <a href={reportMarkdownUrl(r.id, true)} download className={buttonClass('ghost', 'sm')} aria-label={`Export Markdown report ${r.id}`} title="Export Markdown">
        <Icon name="download" size={14} /> Markdown
      </a>
    </div>
  )
}

/** Expandable report preview: headline items from the saved summary, warning explanations, optional on-demand HTML preview. */
function Preview({ r, id }: { r: ReportSummary; id: string }) {
  const notes = warningNotes(r)
  const [html, setHtml] = useState(false)
  return (
    <div id={id} className="mt-2 flex flex-col gap-3 border-t border-line pt-3 text-xs">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3" aria-label={`Summary of result ${r.id}`}>
        {headlineItems(r).map((h) => (
          <div key={h.label} className="min-w-0">
            <dt className="text-[11px] text-faint">{h.label}</dt>
            <dd className="num break-words text-text">{h.value}</dd>
          </div>
        ))}
        <div className="min-w-0">
          <dt className="text-[11px] text-faint">Data range</dt>
          <dd className="num text-text">{reportDataRange(r)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] text-faint">Instrument</dt>
          <dd className="text-text">{r.symbol} · historical</dd>
        </div>
      </dl>
      {notes.length > 0 && (
        <div className="flex flex-col gap-1.5" aria-label={`Warning explanations for result ${r.id}`}>
          {notes.map((n) => (
            <details key={n.key} className="group rounded-md border border-warn/40 bg-warn/10 px-3 py-2">
              <summary className="flex cursor-pointer list-none items-center gap-2 font-medium text-warn focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                <Icon name="chevron-right" size={12} className="transition-transform duration-[var(--dur-press)] group-open:rotate-90 motion-reduce:transition-none" />
                {n.title}
              </summary>
              <p className="mt-1.5 leading-5 text-muted">{n.text}</p>
            </details>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-2">
        {html ? (
          <>
            <iframe
              title={`HTML report preview ${r.id}`}
              src={reportHtmlUrl(r.id)}
              sandbox=""
              loading="lazy"
              className="h-96 w-full rounded-md border border-line bg-white"
            />
            <div>
              <Button size="sm" variant="ghost" onClick={() => setHtml(false)}>Hide report preview</Button>
            </div>
          </>
        ) : (
          <div>
            <Button size="sm" onClick={() => setHtml(true)}>Load full report preview</Button>
            <span className="ml-2 text-[11px] text-faint">Fetched from the local report only when you ask.</span>
          </div>
        )}
      </div>
    </div>
  )
}

function ResultCard({ r, index, strategies, onOpen }: { r: ReportSummary; index: number; strategies: readonly StrategyInfo[] | undefined; onOpen: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const t = resultTitle(r, strategies)
  const metrics = previewMetrics(r)
  const panelId = `preview-${r.id}`
  return (
    <li style={stagger(index)} className="gq-reveal rounded-lg border border-line bg-surface p-4 shadow-card transition-colors duration-[var(--dur-press)] hover:border-line-strong">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold leading-5 text-text">{t.title}</h3>
          <p className="num mt-0.5 text-[11px] text-muted">{t.subtitle}</p>
          <p className="num text-[11px] text-faint">Data {reportDataRange(r)} · id {r.id}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="neutral">{REPORT_KIND_LABEL[r.kind]}</Badge>
          {r.warnings > 0 && <Badge tone="warn">{r.warnings} warning{r.warnings === 1 ? '' : 's'}</Badge>}
        </div>
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5" aria-label={`Headline metrics of result ${r.id}`}>
        {metrics.map((m) => (
          <div key={m.key}>
            <dt className="text-[11px] text-faint">{m.label}</dt>
            <dd className={`num text-sm font-semibold ${TONE[m.tone]}`}>{m.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Actions r={r} onOpen={onOpen} />
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-label={`${expanded ? 'Hide' : 'Show'} preview of result ${r.id}`}
          onClick={() => setExpanded((e) => !e)}
        >
          {expanded ? 'Hide preview' : 'Preview'}
          <Icon name="chevron-right" size={12} className={`ml-1 transition-transform duration-[var(--dur-press)] motion-reduce:transition-none ${expanded ? 'rotate-90' : ''}`} />
        </Button>
      </div>
      {expanded && <Preview r={r} id={panelId} />}
    </li>
  )
}

export function LibraryWorkspace({ active, navigate }: WorkspaceProps) {
  const { state, retry } = useResource(loadReports, active, active)
  // Strategy names are optional decoration: if the request fails the list falls back to tidied ids.
  const strategiesRes = useResource(loadStrategies, active)
  const strategyList = strategiesRes.state.status === 'ready' ? strategiesRes.state.data : undefined
  const [f, setF] = useState<LibraryFilters>(DEFAULT_FILTERS)
  const set = <K extends keyof LibraryFilters>(k: K, v: LibraryFilters[K]) => setF((p) => ({ ...p, [k]: v }))
  const all = state.status === 'ready' ? state.data : null
  const facets = useMemo(() => facetsOf(all ?? []), [all])
  const summary = useMemo(() => librarySummary(all ?? []), [all])
  const shown = useMemo(() => (all ? filterReports(all, f) : []), [all, f])
  const open = (id: string) => navigate('research', { type: 'open-research-result', id })

  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-3 sm:p-5">
        <div>
          <h2 className="text-lg font-semibold leading-7 text-text">Research Library</h2>
          <p className="text-[13px] text-muted">Saved optimization and walk-forward results. Everything is a historical simulation.</p>
        </div>

        {state.status === 'loading' && <SkeletonRows label="Loading saved results" rows={4} />}
        {state.status === 'error' && <ErrorState error={state.error} title="Could not load saved results" onRetry={retry} />}
        {all && all.length === 0 && (
          <EmptyState title="No saved results yet" action={<Button variant="primary" icon="research" onClick={() => navigate('research', { type: 'new-research', kind: 'optimize' })}>New optimization</Button>}>
            Finished optimizations and walk-forward analyses are saved automatically and will be listed here.
          </EmptyState>
        )}

        {all && all.length > 0 && (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Library summary">
              {(
                [
                  ['Saved results', summary.total],
                  ['Optimizations', summary.optimize],
                  ['Walk-forward', summary.walkForward],
                  ['With warnings', summary.withWarnings],
                ] as const
              ).map(([k, v], i) => (
                <div key={k} style={stagger(i)} className="gq-reveal rounded-lg border border-line bg-surface px-4 py-2.5 shadow-card">
                  <dt className="text-[11px] uppercase tracking-wider text-muted">{k}</dt>
                  <dd className={`num text-xl font-semibold ${k === 'With warnings' && v > 0 ? 'text-warn' : 'text-text'}`}>{v}</dd>
                </div>
              ))}
            </dl>
            <Card>
              <form role="search" aria-label="Filter saved results" onSubmit={(e) => e.preventDefault()} className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <Field label="Search" className="col-span-2 md:col-span-2" hint="Id, strategy or parameter text">
                  {(a) => <Input {...a} type="search" value={f.query} placeholder="e.g. ema_cross fast=15" onChange={(e) => set('query', e.target.value)} />}
                </Field>
                <Field label="Kind">
                  {(a) => (
                    <Select {...a} value={f.kind} onChange={(e) => set('kind', e.target.value as ResearchKind | 'all')}>
                      <option value="all">All kinds</option>
                      {facets.kinds.map((k) => <option key={k} value={k}>{REPORT_KIND_LABEL[k]}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label="Timeframe">
                  {(a) => (
                    <Select {...a} value={f.timeframe} onChange={(e) => set('timeframe', e.target.value as Timeframe | 'all')}>
                      <option value="all">All</option>
                      {facets.timeframes.map((t) => <option key={t} value={t}>{t}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label="Strategy">
                  {(a) => (
                    <Select {...a} value={f.strategy} onChange={(e) => set('strategy', e.target.value)}>
                      <option value="all">All</option>
                      {facets.strategies.map((s) => <option key={s} value={s}>{strategyLabel(s, strategyList)}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label="Sort by date">
                  {(a) => (
                    <Select {...a} value={f.sort} onChange={(e) => set('sort', e.target.value as LibrarySort)}>
                      <option value="newest">Newest first</option>
                      <option value="oldest">Oldest first</option>
                    </Select>
                  )}
                </Field>
              </form>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted">
                <span aria-live="polite">Showing {shown.length} of {all.length} saved result{all.length === 1 ? '' : 's'}</span>
                {activeFilters(f, (id) => strategyLabel(id, strategyList)).map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setF((p) => withoutFilter(p, c.key))}
                    aria-label={`Remove filter ${c.label}`}
                    className="inline-flex items-center gap-1 rounded-full border border-primary/50 bg-primary/10 px-2.5 py-0.5 text-[11px] text-primary transition-colors hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    {c.label}
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
                {isFiltered(f) && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setF(DEFAULT_FILTERS)}>Clear filters</Button>}
              </div>
            </Card>

            {shown.length === 0 ? (
              <EmptyState title="No results match these filters" action={<Button size="sm" onClick={() => setF(DEFAULT_FILTERS)}>Clear filters</Button>}>
                Try a different search term or remove a filter.
              </EmptyState>
            ) : (
              <>
                <ul className="flex flex-col gap-3" aria-label="Saved research results">
                  {shown.map((r, i) => (
                    <ResultCard key={r.id} r={r} index={i} strategies={strategyList} onOpen={() => open(r.id)} />
                  ))}
                </ul>
              </>
            )}
            <Banner tone="info">Reports describe historical simulations on past data. They are not predictions or investment advice.</Banner>
          </>
        )}
      </div>
    </div>
  )
}
