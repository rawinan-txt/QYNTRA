import { useMemo, useState } from 'react'
import { api, reportHtmlUrl, reportMarkdownUrl } from '../../api/client'
import type { ReportSummary, ResearchKind, Timeframe } from '../../api/types'
import type { WorkspaceProps } from '../../app/navigation'
import { Badge } from '../../components/ui/Badge'
import { Banner } from '../../components/ui/Banner'
import { Button, buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/Feedback'
import { Icon } from '../../components/ui/Icon'
import { Field, Input, Select } from '../../components/ui/Field'
import { Table, Td, Th, Tr } from '../../components/ui/Table'
import { DEFAULT_FILTERS, facetsOf, filterReports, isFiltered, type LibraryFilters, type LibrarySort } from '../../lib/library'
import { headlineItems, REPORT_KIND_LABEL, reportCreated, reportDataRange } from '../../lib/reports'
import { useResource } from '../dataset/useResource'

const loadReports = (s: AbortSignal) => api.researchReports(s)

function Actions({ r, onOpen, compact = false }: { r: ReportSummary; onOpen: () => void; compact?: boolean }) {
  return (
    <div className={`flex items-center gap-1.5 ${compact ? "flex-nowrap" : "flex-wrap"}`}>
      <Button size="sm" variant="primary" onClick={onOpen} aria-label={`Open result ${r.id}`}>Open{compact ? '' : ' result'}</Button>
      <a href={reportHtmlUrl(r.id)} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')} aria-label={`View HTML report ${r.id} (opens in a new tab)`} title="View HTML report (new tab)">
        <Icon name="external" size={14} />{compact ? <span className="sr-only">HTML report</span> : ' HTML report'}
      </a>
      <a href={reportMarkdownUrl(r.id, true)} download className={buttonClass('ghost', 'sm')} aria-label={`Export Markdown report ${r.id}`} title="Export Markdown">
        <Icon name="download" size={14} />{compact ? <span className="sr-only">Markdown</span> : ' Markdown'}
      </a>
    </div>
  )
}

function Headline({ r }: { r: ReportSummary }) {
  return (
    <span className="num text-[11px] text-muted">
      {headlineItems(r).map((h) => `${h.label}: ${h.value}`).join(' · ')}
    </span>
  )
}

export function LibraryWorkspace({ active, navigate }: WorkspaceProps) {
  const { state, retry } = useResource(loadReports, active, active)
  const [f, setF] = useState<LibraryFilters>(DEFAULT_FILTERS)
  const set = <K extends keyof LibraryFilters>(k: K, v: LibraryFilters[K]) => setF((p) => ({ ...p, [k]: v }))
  const all = state.status === 'ready' ? state.data : null
  const facets = useMemo(() => facetsOf(all ?? []), [all])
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
                      {facets.strategies.map((s) => <option key={s} value={s}>{s}</option>)}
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
              <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted" aria-live="polite">
                <span>Showing {shown.length} of {all.length} saved result{all.length === 1 ? '' : 's'}</span>
                {isFiltered(f) && <Button size="sm" variant="ghost" onClick={() => setF(DEFAULT_FILTERS)}>Clear filters</Button>}
              </div>
            </Card>

            {shown.length === 0 ? (
              <EmptyState title="No results match these filters" action={<Button size="sm" onClick={() => setF(DEFAULT_FILTERS)}>Clear filters</Button>}>
                Try a different search term or remove a filter.
              </EmptyState>
            ) : (
              <>
                {/* Desktop: dense table */}
                <Card flush className="hidden lg:block">
                  <Table caption="Saved research results">
                    <thead>
                      <tr><Th>Kind</Th><Th>Created (UTC)</Th><Th>Strategy</Th><Th>Data range</Th><Th>Headline</Th><Th>Warnings</Th><Th>Actions</Th></tr>
                    </thead>
                    <tbody>
                      {shown.map((r) => (
                        <Tr key={r.id}>
                          <Td><Badge tone="primary">{REPORT_KIND_LABEL[r.kind]}</Badge></Td>
                          <Td className="num whitespace-nowrap">{reportCreated(r)}</Td>
                          <Td className="whitespace-nowrap"><div className="text-text">{r.strategy_id}</div><div className="num text-[11px] text-muted">{r.timeframe} · {r.objective}</div></Td>
                          <Td className="num whitespace-nowrap">{reportDataRange(r)}</Td>
                          <Td className="min-w-56 max-w-80"><Headline r={r} /></Td>
                          <Td>{r.warnings > 0 ? <Badge tone="warn">{r.warnings}</Badge> : <span className="text-faint">none</span>}</Td>
                          <Td><Actions r={r} compact onOpen={() => open(r.id)} /></Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                </Card>
                {/* Mobile / tablet: cards */}
                <ul className="flex flex-col gap-3 lg:hidden" aria-label="Saved research results">
                  {shown.map((r) => (
                    <li key={r.id} className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3 shadow-card">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="primary">{REPORT_KIND_LABEL[r.kind]}</Badge>
                        <span className="text-[13px] font-medium text-text">{r.strategy_id} · {r.timeframe}</span>
                        {r.warnings > 0 && <Badge tone="warn">{r.warnings} warning{r.warnings === 1 ? '' : 's'}</Badge>}
                      </div>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px]">
                        <dt className="text-faint">Created</dt><dd className="num text-muted">{reportCreated(r)}</dd>
                        <dt className="text-faint">Objective</dt><dd className="text-muted">{r.objective}</dd>
                        <dt className="text-faint">Data</dt><dd className="num text-muted">{reportDataRange(r)}</dd>
                      </dl>
                      <Headline r={r} />
                      <Actions r={r} onOpen={() => open(r.id)} />
                    </li>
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
