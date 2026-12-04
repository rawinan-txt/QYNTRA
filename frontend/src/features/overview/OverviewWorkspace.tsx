import type { ReactNode } from 'react'
import { api, paperApi } from '../../api/client'
import type { DatasetInfo, JobStatus, JobSummary, PaperSessionSummary, ReportSummary } from '../../api/types'
import type { WorkspaceProps } from '../../app/navigation'
import { Badge, type BadgeTone } from '../../components/ui/Badge'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/Feedback'
import { Stat } from '../../components/ui/Stat'
import { Table, Td, Th, Tr } from '../../components/ui/Table'
import { formatUsd } from '../../lib/backtestFormat'
import { formatInt, formatIsoDate, formatIsoUtc } from '../../lib/format'
import { lastCandleIso, recentJobs, recentReports, recentSessions, resumableSession } from '../../lib/overview'
import { STATUS_LABEL } from '../../lib/paperFormat'
import { headlineItems, reportTitle } from '../../lib/reports'
import { useResource, type Resource } from '../dataset/useResource'

const loadDataset = (s: AbortSignal) => api.dataset('XAUUSD', s)
const loadReports = (s: AbortSignal) => api.researchReports(s)
const loadJobs = (s: AbortSignal) => api.researchJobs(s)
const loadSessions = (s: AbortSignal) => paperApi.sessions(s)

const JOB_TONE: Record<JobStatus, BadgeTone> = { queued: 'neutral', running: 'primary', completed: 'up', failed: 'down', cancelled: 'neutral' }
const SESSION_TONE: Record<PaperSessionSummary['status'], BadgeTone> = { active: 'up', finished: 'neutral', blown: 'down' }

/** Renders loading / error / empty / ready for one resource. */
function Section<T>({ r, retry, label, empty, children }: { r: Resource<T>; retry: () => void; label: string; empty?: (d: T) => ReactNode | null; children: (d: T) => ReactNode }) {
  if (r.status === 'loading') return <SkeletonRows label={label} rows={2} rowClassName="h-12" />
  if (r.status === 'error') return <ErrorState error={r.error} onRetry={retry} />
  return <>{empty?.(r.data) ?? children(r.data)}</>
}

function DataStatus({ r, retry }: { r: Resource<DatasetInfo>; retry: () => void }) {
  return (
    <Card title="Data status" subtitle="Local Dukascopy BID candles, stored on this machine">
      <Section r={r} retry={retry} label="Loading dataset coverage">
        {(d) => {
          const last = lastCandleIso(d)
          const tfs = Object.entries(d.timeframes)
          return (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Stat label="Instrument" value="XAU/USD" sub={`${d.price_side.toUpperCase()} · ${d.timezone}`} />
                <Stat label="Latest candle" value={last ? formatIsoUtc(last) : '—'} sub="Historical, not a live quote" />
                <Stat label="Source" value={d.source.provider} sub={`Retrieved ${formatIsoDate(d.retrieved_at)}`} />
                <Stat label="Validation" value={`${formatInt(d.validation.rows_dropped)} dropped`} sub={`of ${formatInt(d.validation.rows_raw)} raw rows`} />
              </div>
              {tfs.length > 0 && (
                <Table caption="Coverage by timeframe">
                  <thead>
                    <tr><Th>Timeframe</Th><Th>From</Th><Th>To</Th><Th numeric>Candles</Th></tr>
                  </thead>
                  <tbody>
                    {tfs.map(([tf, c]) => (
                      <Tr key={tf}>
                        <Td className="num">{tf}</Td>
                        <Td className="num">{formatIsoUtc(c!.first)}</Td>
                        <Td className="num">{formatIsoUtc(c!.last)}</Td>
                        <Td numeric>{formatInt(c!.count)}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </div>
          )
        }}
      </Section>
    </Card>
  )
}

export function OverviewWorkspace({ active, navigate }: WorkspaceProps) {
  const dataset = useResource(loadDataset, active, active)
  const reports = useResource(loadReports, active, active)
  const jobs = useResource(loadJobs, active, active)
  const sessions = useResource(loadSessions, active, active)
  const resumable = sessions.state.status === 'ready' ? resumableSession(sessions.state.data) : null

  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-3 sm:p-5">
        <div>
          <h2 className="text-lg font-semibold leading-7 text-text">Overview</h2>
          <p className="text-[13px] text-muted">Research and historical paper trading for XAU/USD.</p>
        </div>
        <Banner tone="info" title="Historical data, not live">
          Every price in this app is a stored historical candle. Nothing here is a live quote, and no real orders are ever placed.
        </Banner>

        <Card title="Quick actions">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon="terminal" onClick={() => navigate('terminal', { type: 'open-backtest' })}>Run a backtest</Button>
            <Button icon="research" onClick={() => navigate('research', { type: 'new-research', kind: 'optimize' })}>New optimization</Button>
            <Button icon="research" onClick={() => navigate('research', { type: 'new-research', kind: 'walk_forward' })}>New walk-forward</Button>
            <Button icon="play" onClick={() => navigate('paper', { type: 'new-paper-session' })}>Start replay</Button>
            {resumable && (
              <Button icon="paper" onClick={() => navigate('paper', { type: 'resume-paper-session', id: resumable.id })}>Resume “{resumable.name}”</Button>
            )}
            <Button variant="ghost" icon="library" onClick={() => navigate('library')}>Research Library</Button>
          </div>
        </Card>

        <DataStatus r={dataset.state} retry={dataset.retry} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Recent research" subtitle="Saved reports and recent jobs" actions={<Button size="sm" variant="ghost" onClick={() => navigate('library')}>View all</Button>}>
            <div className="flex flex-col gap-4">
              <Section<ReportSummary[]> r={reports.state} retry={reports.retry} label="Loading saved reports"
                empty={(d) => d.length === 0 ? <EmptyState title="No saved reports yet">Run an optimization or walk-forward; the result is saved automatically and appears here.</EmptyState> : null}>
                {(d) => (
                  <ul className="flex flex-col gap-2">
                    {recentReports(d, 4).map((rp) => (
                      <li key={rp.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-bg px-3 py-2">
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-medium text-text">{reportTitle(rp)}</div>
                          <div className="num text-[11px] text-muted">{formatIsoUtc(rp.created_at)} · {headlineItems(rp).slice(1).map((h) => `${h.label} ${h.value}`).join(' · ')}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          {rp.warnings > 0 && <Badge tone="warn">{rp.warnings} warning{rp.warnings === 1 ? '' : 's'}</Badge>}
                          <Button size="sm" onClick={() => navigate('research', { type: 'open-research-result', id: rp.id })}>Open</Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
              <Section<JobSummary[]> r={jobs.state} retry={jobs.retry} label="Loading research jobs"
                empty={(d) => d.length === 0 ? <p className="text-xs text-muted">No research jobs in this backend session.</p> : null}>
                {(d) => (
                  <div>
                    <h3 className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted">Recent jobs</h3>
                    <ul className="flex flex-col gap-1 text-xs">
                      {recentJobs(d, 3).map((j) => (
                        <li key={j.id} className="flex items-center justify-between gap-2">
                          <span className="num text-muted">{formatIsoUtc(j.created_at)} · {j.kind === 'optimize' ? 'Optimize' : 'Walk-forward'}</span>
                          <Badge tone={JOB_TONE[j.status]}>{j.status}</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Section>
            </div>
          </Card>

          <Card title="Paper sessions" subtitle="Simulated · historical replay" actions={<Button size="sm" variant="ghost" onClick={() => navigate('paper')}>Open Paper Trading</Button>}>
            <Section<PaperSessionSummary[]> r={sessions.state} retry={sessions.retry} label="Loading paper sessions"
              empty={(d) => d.length === 0 ? (
                <EmptyState title="No paper sessions yet" action={<Button size="sm" variant="primary" icon="play" onClick={() => navigate('paper', { type: 'new-paper-session' })}>Start replay</Button>}>
                  Pick a historical start date and step through the market candle by candle with simulated money.
                </EmptyState>
              ) : null}>
              {(d) => (
                <ul className="flex flex-col gap-2">
                  {recentSessions(d, 4).map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-bg px-3 py-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-medium text-text">{s.name}</span>
                          <Badge tone={SESSION_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
                        </div>
                        <div className="num text-[11px] text-muted">
                          {s.config.timeframe} · replay at {formatIsoUtc(s.cursor.time)} · simulated equity {formatUsd(s.equity)}
                        </div>
                      </div>
                      <Button size="sm" variant={s.status === 'active' ? 'primary' : 'secondary'} onClick={() => navigate('paper', { type: 'resume-paper-session', id: s.id })}>
                        {s.status === 'active' ? 'Resume' : 'Open'}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </Card>
        </div>
      </div>
    </div>
  )
}
