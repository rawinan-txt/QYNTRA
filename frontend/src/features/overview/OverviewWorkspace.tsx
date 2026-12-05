import { lazy, Suspense, useId, type ReactNode } from 'react'
import { api, paperApi } from '../../api/client'
import type { DatasetInfo, JobStatus, JobSummary, PaperSessionSummary, ReportSummary, StrategyInfo } from '../../api/types'
import type { WorkspaceProps } from '../../app/navigation'
import { Badge, type BadgeTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Icon, type IconName } from '../../components/ui/Icon'
import { Card } from '../../components/ui/Card'
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/Feedback'
import { Stat } from '../../components/ui/Stat'
import { Table, Td, Th, Tr } from '../../components/ui/Table'
import { formatUsd } from '../../lib/backtestFormat'
import { formatInt, formatIsoDate, formatIsoUtc } from '../../lib/format'
import { stagger } from '../../lib/motion'
import { coverageRange, lastCandleIso, recentJobs, recentReports, recentSessions, resumableSession } from '../../lib/overview'
import { STATUS_LABEL } from '../../lib/paperFormat'
import { headlineItems } from '../../lib/reports'
import { strategyLabel } from '../../lib/strategyNames'
import { useResource, type Resource } from '../dataset/useResource'
import { CoinFallback } from './hero/CoinFallback'

// Decorative WebGL hero: its own chunk, requested only when Overview renders.
const GoldenCore = lazy(() => import('./hero/GoldenCore'))

const loadDataset = (s: AbortSignal) => api.dataset('XAUUSD', s)
const loadReports = (s: AbortSignal) => api.researchReports(s)
const loadJobs = (s: AbortSignal) => api.researchJobs(s)
const loadSessions = (s: AbortSignal) => paperApi.sessions(s)
const loadStrategies = (s: AbortSignal) => api.strategies(s)

const JOB_TONE: Record<JobStatus, BadgeTone> = { queued: 'neutral', running: 'info', completed: 'up', failed: 'down', cancelled: 'neutral' }
/** "Optimize · EMA Crossover · H4" using the API's strategy names (falls back to a tidy id). */
function researchTitle(rp: ReportSummary, strategies: StrategyInfo[] | null): string {
  return `${rp.kind === 'optimize' ? 'Optimize' : 'Walk-forward'} · ${strategyLabel(rp.strategy_id, strategies)} · ${rp.timeframe}`
}

const SESSION_TONE: Record<PaperSessionSummary['status'], BadgeTone> = { active: 'up', finished: 'neutral', blown: 'down' }

/** Renders loading / error / empty / ready for one resource. */
function Section<T>({ r, retry, label, empty, children }: { r: Resource<T>; retry: () => void; label: string; empty?: (d: T) => ReactNode | null; children: (d: T) => ReactNode }) {
  if (r.status === 'loading') return <SkeletonRows label={label} rows={2} rowClassName="h-12" />
  if (r.status === 'error') return <ErrorState error={r.error} onRetry={retry} />
  return <>{empty?.(r.data) ?? children(r.data)}</>
}

function DataStatus({ r, retry }: { r: Resource<DatasetInfo>; retry: () => void }) {
  return (
    <Card title="Data status" subtitle="Local Dukascopy BID candles, stored on this machine" className="gq-reveal" style={stagger(1)}>
      <Section r={r} retry={retry} label="Loading dataset coverage">
        {(d) => {
          const last = lastCandleIso(d)
          const tfs = Object.entries(d.timeframes)
          return (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4">
                <Stat label="Instrument" value="XAU/USD" sub={`${d.price_side.toUpperCase()} · ${d.timezone}`} />
                <Stat label="Latest candle" value={last ? formatIsoDate(last) : '—'} sub={last ? `${formatIsoUtc(last).slice(11)} · historical, not live` : 'Historical, not a live quote'} />
                <Stat label="Source" value={d.source.provider} sub={`Retrieved ${formatIsoDate(d.retrieved_at)}`} />
                <Stat label="Validation" value={`${formatInt(d.validation.rows_dropped)} dropped`} sub={`of ${formatInt(d.validation.rows_raw)} raw rows`} />
              </div>
              {tfs.length > 0 && (
                <Table caption="Coverage by timeframe">
                  <thead>
                    <tr><Th>TF</Th><Th>From</Th><Th>To</Th><Th numeric>Candles</Th></tr>
                  </thead>
                  <tbody>
                    {tfs.map(([tf, c]) => (
                      <Tr key={tf}>
                        <Td className="num">{tf}</Td>
                        <Td className="num">{formatIsoDate(c!.first)}</Td>
                        <Td className="num">{formatIsoDate(c!.last)}</Td>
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

/** Small inline mark echoing the coin's emblem (octagonal ring with a cutting tail). Decorative. */
function QMark() {
  return (
    <svg viewBox="-12 -12 24 24" width="18" height="18" aria-hidden="true" className="shrink-0 text-primary">
      <polygon points="4.8,-11.6 11.6,-4.8 11.6,4.8 4.8,11.6 -4.8,11.6 -11.6,4.8 -11.6,-4.8 -4.8,-11.6" transform="scale(0.72)" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <line x1="2.4" y1="2.4" x2="10.5" y2="10.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}

function Hero({ active, dataset, children }: { active: boolean; dataset: Resource<DatasetInfo>; children: ReactNode }) {
  const range = dataset.status === 'ready' ? coverageRange(dataset.data) : null
  const last = dataset.status === 'ready' ? lastCandleIso(dataset.data) : null
  const pending = dataset.status === 'error' ? 'unavailable' : '…'
  return (
    <section aria-labelledby="overview-title" className="gq-reveal relative isolate overflow-hidden rounded-lg border border-line bg-hero shadow-raise">
      <div className="gq-hairline absolute inset-x-0 top-0 z-10" aria-hidden="true" />
      <div className="grid lg:min-h-[440px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] 2xl:min-h-[480px]">
        <div className="relative order-2 flex flex-col justify-center gap-6 px-5 py-7 sm:px-8 sm:py-9 lg:order-1 lg:py-10 lg:pl-10 xl:pl-12">
          <p className="flex items-center gap-2 text-[13px] font-medium text-champagne"><QMark />Research lab for gold, XAU/USD</p>
          <div>
            <h2 id="overview-title" className="text-[34px] font-semibold leading-[1.04] tracking-[-0.03em] text-text sm:text-[44px] xl:text-[52px]">Markets. Decoded.</h2>
            <p className="mt-4 max-w-[52ch] text-[14px] leading-7 text-muted sm:text-[15px]">
              Backtest trading rules on real stored gold candles, check a result for overfitting before you trust it, then practise in a candle-by-candle replay with a simulated account.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">{children}</div>
          <dl className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line/80 pt-5 text-xs">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-warn/40 bg-warn/10 px-2.5 py-1 font-medium text-warn">
              <Icon name="info" size={13} /><dt className="sr-only">Data mode</dt><dd>Historical data, not live</dd>
            </div>
            <div className="flex items-center gap-1.5 text-muted">
              <dt>Coverage</dt>
              <dd className="num text-text">{range ? `${formatIsoDate(range.first)} → ${formatIsoDate(range.last)}` : pending}</dd>
            </div>
            <div className="flex items-center gap-1.5 text-muted">
              <dt>Latest candle</dt>
              <dd className="num text-text">{last ? formatIsoUtc(last) : pending}</dd>
            </div>
          </dl>
        </div>
        <div className="gq-coin-stage relative order-1 h-60 sm:h-72 lg:order-2 lg:h-auto">
          <div className="absolute inset-0 bg-[radial-gradient(60%_55%_at_50%_48%,rgb(212_175_95/0.16),rgb(212_175_95/0.04)_55%,transparent_75%)]" aria-hidden="true" />
          <div className="absolute inset-x-[18%] bottom-[9%] h-[10%] rounded-[50%] bg-[radial-gradient(closest-side,rgb(0_0_0/0.55),transparent)] blur-md" aria-hidden="true" />
          <Suspense fallback={<div className="absolute inset-0"><CoinFallback /></div>}>
            <GoldenCore active={active} />
          </Suspense>
          <p className="absolute bottom-2.5 right-3.5 text-[11px] text-faint">Decorative 3D render, not market data</p>
        </div>
      </div>
    </section>
  )
}

function ActionCard({ icon, title, description, cta, onClick, emphasis, i }: { icon: IconName; title: string; description: string; cta: string; onClick: () => void; emphasis?: boolean; i: number }) {
  const descId = useId()
  return (
    <button
      type="button"
      onClick={onClick}
      aria-describedby={descId}
      style={stagger(i)}
      className="gq-reveal group relative flex min-h-[150px] flex-col items-start gap-2 bg-surface p-5 text-left transition-colors duration-150 hover:bg-surface-2 gq-inset-focus"
    >
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-0.5 origin-left bg-primary transition-transform duration-200 ease-out ${emphasis ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100 group-focus-visible:scale-x-100'}`} />
      <span className={`mb-1 inline-flex size-9 items-center justify-center rounded-md border transition-colors ${emphasis ? 'border-primary-strong bg-primary-strong text-on-primary' : 'border-line-strong bg-bg/60 text-primary group-hover:border-primary/60'}`}><Icon name={icon} size={17} /></span>
      <span className="text-[15px] font-semibold text-text">{title}</span>
      <span id={descId} className="text-[13px] leading-5 text-muted">{description}</span>
      <span className={`mt-auto pt-2 text-[13px] font-medium group-hover:underline group-hover:underline-offset-4 ${emphasis ? 'text-primary' : 'text-champagne/90 group-hover:text-primary'}`}>{cta}</span>
    </button>
  )
}

export function OverviewWorkspace({ active, navigate }: WorkspaceProps) {
  const dataset = useResource(loadDataset, active, active)
  const reports = useResource(loadReports, active, active)
  const jobs = useResource(loadJobs, active, active)
  const sessions = useResource(loadSessions, active, active)
  const strategies = useResource(loadStrategies, active, active)
  const strats = strategies.state.status === 'ready' ? strategies.state.data : null
  const resumable = sessions.state.status === 'ready' ? resumableSession(sessions.state.data) : null

  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-3 sm:p-5">
        <Hero active={active} dataset={dataset.state}>
          {resumable ? (
            <Button variant="primary" size="lg" icon="paper" onClick={() => navigate('paper', { type: 'resume-paper-session', id: resumable.id })}>Resume “{resumable.name}”</Button>
          ) : (
            <Button variant="primary" size="lg" icon="terminal" onClick={() => navigate('terminal')}>Open the terminal</Button>
          )}
          <Button size="lg" icon="library" onClick={() => navigate('library')}>Research Library</Button>
        </Hero>

        <section aria-label="Quick actions" className="overflow-hidden rounded-lg border border-line shadow-card">
          <div className="grid grid-cols-1 gap-px bg-line sm:grid-cols-2 xl:grid-cols-4">
            <ActionCard i={1} emphasis icon="terminal" title="Run a backtest" description="EMA or RSI rules on H1, H4 or D1 with spread, slippage and commission." cta="Set up a backtest" onClick={() => navigate('terminal', { type: 'open-backtest' })} />
            <ActionCard i={2} icon="research" title="New optimization" description="Rank on train, choose on validation, test once on the untouched holdout." cta="Configure optimization" onClick={() => navigate('research', { type: 'new-research', kind: 'optimize' })} />
            <ActionCard i={3} icon="research" title="New walk-forward" description="Rolling out-of-sample folds. The final holdout stays excluded." cta="Configure walk-forward" onClick={() => navigate('research', { type: 'new-research', kind: 'walk_forward' })} />
            <ActionCard i={4} icon="play" title="Start replay" description="Trade history candle by candle with a simulated account. No real money." cta="Choose a start date" onClick={() => navigate('paper', { type: 'new-paper-session' })} />
          </div>
        </section>

        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <div className="lg:col-span-2 xl:col-span-1"><DataStatus r={dataset.state} retry={dataset.retry} /></div>

          <Card title="Recent research" subtitle="Saved reports and recent jobs" className="gq-reveal" style={stagger(2)} actions={<Button size="sm" variant="ghost" onClick={() => navigate('library')}>View all</Button>}>
            <div className="flex flex-col gap-4">
              <Section<ReportSummary[]> r={reports.state} retry={reports.retry} label="Loading saved reports"
                empty={(d) => d.length === 0 ? <EmptyState title="No saved reports yet">Run an optimization or walk-forward; the result is saved automatically and appears here.</EmptyState> : null}>
                {(d) => (
                  <ul className="flex flex-col gap-2">
                    {recentReports(d, 4).map((rp) => (
                      <li key={rp.id} className="flex items-center justify-between gap-2 rounded-md border border-line bg-bg/60 px-3 py-2 transition-colors hover:border-line-strong">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[13px] font-medium text-text">{researchTitle(rp, strats)}</span>
                            {rp.warnings > 0 && <Badge tone="warn">{rp.warnings} warning{rp.warnings === 1 ? '' : 's'}</Badge>}
                          </div>
                          <div className="num truncate text-[11px] text-muted">{formatIsoDate(rp.created_at)} · {headlineItems(rp).slice(1, 3).map((h) => `${h.label} ${h.value}`).join(' · ')}</div>
                        </div>
                        <Button size="sm" onClick={() => navigate('research', { type: 'open-research-result', id: rp.id })} aria-label={`Open ${researchTitle(rp, strats)} (${rp.id})`}>Open</Button>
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

          <Card title="Paper sessions" subtitle="Simulated · historical replay" className="gq-reveal" style={stagger(3)} actions={<Button size="sm" variant="ghost" onClick={() => navigate('paper')}>Open Paper Trading</Button>}>
            <Section<PaperSessionSummary[]> r={sessions.state} retry={sessions.retry} label="Loading paper sessions"
              empty={(d) => d.length === 0 ? (
                <EmptyState title="No paper sessions yet" action={<Button size="sm" variant="primary" icon="play" onClick={() => navigate('paper', { type: 'new-paper-session' })}>New paper session</Button>}>
                  Pick a historical start date and step through the market candle by candle with simulated money.
                </EmptyState>
              ) : null}>
              {(d) => (
                <ul className="flex flex-col gap-2">
                  {recentSessions(d, 4).map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 rounded-md border border-line bg-bg/60 px-3 py-2 transition-colors hover:border-line-strong">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-medium text-text">{s.name}</span>
                          <Badge tone={SESSION_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
                        </div>
                        <div className="num truncate text-[11px] text-muted">
                          {s.config.timeframe} · at {formatIsoUtc(s.cursor.time)} · sim. equity {formatUsd(s.equity)}
                        </div>
                      </div>
                      <Button size="sm" variant={s.status === 'active' ? 'primary' : 'secondary'} onClick={() => navigate('paper', { type: 'resume-paper-session', id: s.id })} aria-label={`${s.status === 'active' ? 'Resume' : 'Open'} ${s.name}`}>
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
