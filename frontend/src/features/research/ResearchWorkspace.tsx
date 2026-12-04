import { useEffect, useMemo, useState } from 'react'
import { api, ApiError, reportHtmlUrl, reportMarkdownUrl } from '../../api/client'
import type { Job, ResearchKind } from '../../api/types'
import type { NavIntent, WorkspaceProps } from '../../app/navigation'
import { Banner } from '../../components/ui/Banner'
import { Button, buttonClass } from '../../components/ui/Button'
import { Icon } from '../../components/ui/Icon'
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback'
import { RESEARCH_LIMITATIONS } from '../../lib/researchFormat'
import { isActive } from '../../lib/researchJob'
import { workflowStates } from '../../lib/researchWorkflow'
import { JobProgress } from './JobProgress'
import { OptimizeResults } from './OptimizeResults'
import { ResearchConfigPanel } from './ResearchConfigPanel'
import { DetailToggle, type DetailView } from './ResultSummary'
import { Section } from './ui'
import { useResearchJob, useResearchSetup } from './useResearch'
import { Workflow } from './Workflow'
import { WalkForwardResults } from './WalkForwardResults'

function ErrorCode({ error }: { error: ApiError }) {
  return (
    <>
      {error.message} <span className="num text-down">{error.code}</span>
    </>
  )
}

export function ResearchWorkspace({ active, intent, onIntentHandled }: WorkspaceProps) {
  const setup = useResearchSetup(active)
  const jobs = useResearchJob()
  const { state, open } = jobs
  const job = state.job
  const running = state.phase === 'submitting' || (job !== null && isActive(job.status) && state.phase === 'polling')

  // "New research" from the shell: remount the setup form with the requested kind. Derived during render from the intent.
  const [seenIntent, setSeenIntent] = useState<NavIntent | null>(null)
  const [kindRequest, setKindRequest] = useState<{ kind: ResearchKind; nonce: number } | null>(null)
  if (intent && intent !== seenIntent) {
    setSeenIntent(intent)
    if (intent.type === 'new-research') setKindRequest({ kind: intent.kind, nonce: (kindRequest?.nonce ?? 0) + 1 })
  }

  // "Open saved result" from the Library: load the saved job and show it in the result views.
  const [openError, setOpenError] = useState<ApiError | null>(null)
  const [opening, setOpening] = useState(false)
  useEffect(() => {
    if (!intent) return
    if (intent.type === 'open-research-result') {
      const id = intent.id
      api
        .researchReport(id)
        .then((saved: Job) => {
          open(saved)
          setOpenError(null)
        })
        .catch((e: unknown) => setOpenError(e instanceof ApiError ? e : new ApiError('UNKNOWN', 'Could not open the saved result.', null)))
        .finally(() => setOpening(false))
      // Only for this fetch: reflect loading from the promise side, not synchronously in the effect.
      queueMicrotask(() => setOpening(true))
    }
    if (intent.type === 'open-research-result' || intent.type === 'new-research') onIntentHandled()
  }, [intent, open, onIntentHandled])

  const steps = useMemo(() => workflowStates({ running, job }), [running, job])
  const completed = job?.status === 'completed' && job.result ? job : null
  const [detail, setDetail] = useState<DetailView>('simple')

  return (
    <div className={`${active ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden`}>
      <aside aria-label="Research configuration" className="shrink-0 border-b border-line bg-surface lg:w-96 lg:overflow-y-auto lg:border-b-0 lg:border-r">
        {setup.state.status === 'loading' && <div className="p-3"><Skeleton label="Loading research configuration" className="h-40" /></div>}
        {setup.state.status === 'error' && (
          <div className="p-3">
            <ErrorState error={setup.state.error} networkHint="API unreachable. Start the backend to configure research." onRetry={setup.retry} />
          </div>
        )}
        {setup.state.status === 'ready' && (
          <ResearchConfigPanel
            key={kindRequest?.nonce ?? 0}
            config={setup.state.config}
            strategies={setup.state.strategies}
            disabled={running}
            onRun={jobs.start}
            initialKind={kindRequest?.kind}
          />
        )}
      </aside>

      <section aria-label="Research results" className="min-w-0 bg-bg lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 p-3 sm:p-5">
          <Workflow states={steps} />

          {state.error && state.busy && (
            <Banner
              tone="warn"
              title="Another research job is already running"
              actions={
                <span className="flex gap-2">
                  <Button size="sm" onClick={() => void jobs.attachRunning(false)}>View running job</Button>
                  <Button size="sm" variant="danger" onClick={() => void jobs.attachRunning(true)}>Cancel running job</Button>
                </span>
              }
            >
              Only one job can run at a time.
            </Banner>
          )}
          {state.error && !state.busy && (
            <Banner tone="danger" title={state.phase === 'finished' && job ? 'Lost contact with the job' : 'Could not complete the request'}>
              <ErrorCode error={state.error} />
            </Banner>
          )}
          {openError && (
            <Banner tone="danger" title="Could not open the saved result">
              <ErrorCode error={openError} />
            </Banner>
          )}
          {opening && <Skeleton label="Opening saved result" className="h-24" />}

          {state.phase === 'idle' && !state.error && !openError && !opening && (
            <EmptyState title="No experiment yet">
              Configure an experiment on the left and run it. Results open with a plain-language reading (test versus
              train, regime and holdout warnings), then the leaderboard, heatmap and comparison tables, so overfitting is
              visible before any number is.
            </EmptyState>
          )}
          {state.phase === 'submitting' && <Skeleton label="Starting job" className="h-24" />}
          {job && isActive(job.status) && state.phase === 'polling' && (
            <JobProgress job={job} cancelling={state.cancelling} onCancel={jobs.cancel} />
          )}
          {job && <Outcome job={job} />}

          {completed && completed.result && (
            <div key={completed.id} className="flex flex-col gap-4">
              <ExportBar job={completed} onClear={jobs.reset} />
              <DetailToggle value={detail} onChange={setDetail} />
              {completed.result.kind === 'optimize' ? (
                <OptimizeResults
                  result={completed.result}
                  resultId={completed.id}
                  detail={detail}
                  objectiveLabel={
                    (setup.state.status === 'ready' && setup.state.config.objectives.find((o) => o.id === completed.result?.objective)?.label) ||
                    completed.result.objective
                  }
                />
              ) : (
                <WalkForwardResults result={completed.result} resultId={completed.id} detail={detail} />
              )}
              <Section title="Assumptions & limitations">
                <ul className="list-disc space-y-1 pl-5 text-xs leading-5 text-muted">
                  {completed.result.assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                  {RESEARCH_LIMITATIONS.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </Section>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

/** Save / Export step: the report for this run is generated on demand from the saved result (job id = report id). */
function ExportBar({ job, onClear }: { job: Job; onClear: () => void }) {
  return (
    <section aria-label="Save and export" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3">
      <div className="min-w-0">
        <h2 className="text-[13px] font-semibold text-text">Save / Export</h2>
        <p className="text-[11px] leading-4 text-faint">
          This run is saved locally as <span className="num">{job.id}</span> and listed in the Research Library. Reports are
          built from the saved result only.
        </p>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <a href={reportHtmlUrl(job.id)} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'md')}>
          <Icon name="external" size={14} className="mr-1.5" />
          HTML report
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <a href={reportMarkdownUrl(job.id, true)} className={buttonClass('secondary', 'md')}>
          <Icon name="download" size={14} className="mr-1.5" />
          Markdown
          <span className="sr-only"> (download)</span>
        </a>
        <Button variant="ghost" onClick={onClear}>Clear results</Button>
      </div>
    </section>
  )
}

function Outcome({ job }: { job: Job }) {
  if (job.status === 'failed') {
    return (
      <Banner tone="danger" title="Job failed">
        {job.error ? (
          <>
            {job.error.message} <span className="num text-down">{job.error.code}</span>
            {job.error.code === 'BUDGET_EXCEEDED' && (
              <div className="mt-1 text-faint">
                The time budget was exceeded; no partial result is returned (it would be biased). Use a smaller grid or raise the time budget.
              </div>
            )}
          </>
        ) : (
          'The job failed without details.'
        )}
      </Banner>
    )
  }
  if (job.status === 'cancelled') {
    return <Banner tone="info" title="Job cancelled">No results were produced.</Banner>
  }
  if (job.status === 'completed' && !job.result) {
    return <Banner tone="danger" title="Job completed without a result">The server returned no result payload.</Banner>
  }
  return null
}
