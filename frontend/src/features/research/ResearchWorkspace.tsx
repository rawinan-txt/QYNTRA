import type { ApiError } from '../../api/client'
import type { Job } from '../../api/types'
import { DISCLAIMER } from '../../lib/backtestFormat'
import { RESEARCH_DISCLAIMER, RESEARCH_LIMITATIONS } from '../../lib/researchFormat'
import { isActive } from '../../lib/researchJob'
import { JobProgress } from './JobProgress'
import { OptimizeResults } from './OptimizeResults'
import { ResearchConfigPanel } from './ResearchConfigPanel'
import { Section } from './ui'
import { useResearchJob, useResearchSetup } from './useResearch'
import { WalkForwardResults } from './WalkForwardResults'

function Message({ tone, title, children }: { tone: 'down' | 'muted'; title: string; children?: React.ReactNode }) {
  return (
    <div role={tone === 'down' ? 'alert' : 'status'} className={`rounded border p-4 text-xs ${tone === 'down' ? 'border-down/50 bg-down/10' : 'border-line bg-surface'}`}>
      <div className="mb-1 text-sm font-medium text-text">{title}</div>
      <div className="text-muted">{children}</div>
    </div>
  )
}

function ErrorCode({ error }: { error: ApiError }) {
  return (
    <>
      {error.message} <span className="num text-down">{error.code}</span>
    </>
  )
}

export function ResearchWorkspace({ active }: { active: boolean }) {
  const setup = useResearchSetup(active)
  const jobs = useResearchJob()
  const { state } = jobs
  const job = state.job
  const running = state.phase === 'submitting' || (job !== null && isActive(job.status) && state.phase === 'polling')

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      <aside aria-label="Research configuration" className="shrink-0 border-b border-line bg-surface lg:w-96 lg:overflow-y-auto lg:border-b-0 lg:border-r">
        {setup.state.status === 'loading' && <div className="skeleton m-3 h-40 rounded" role="status" aria-label="Loading research configuration" />}
        {setup.state.status === 'error' && (
          <div className="p-3 text-xs">
            <div role="alert" className="rounded border border-down/50 bg-down/10 p-2 text-muted">
              {setup.state.error.isNetwork ? 'API unreachable. Start the backend to configure research.' : <ErrorCode error={setup.state.error} />}
            </div>
            <button type="button" onClick={setup.retry} className="mt-2 rounded border border-gold/60 px-3 py-1.5 text-gold hover:bg-gold/10">Retry</button>
          </div>
        )}
        {setup.state.status === 'ready' && (
          <ResearchConfigPanel config={setup.state.config} strategies={setup.state.strategies} disabled={running} onRun={jobs.start} />
        )}
      </aside>

      <section aria-label="Research results" className="min-w-0 bg-bg lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <div className="flex flex-col gap-4 p-3 sm:p-4">
          <p role="note" className="rounded border border-gold/30 bg-gold/5 px-3 py-1.5 text-[11px] leading-4 text-gold">
            {RESEARCH_DISCLAIMER}
          </p>

          {state.error && state.busy && (
            <Message tone="down" title="Another research job is already running">
              Only one job can run at a time.
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void jobs.attachRunning(false)} className="rounded border border-gold/60 px-3 py-1.5 text-gold hover:bg-gold/10">View running job</button>
                <button type="button" onClick={() => void jobs.attachRunning(true)} className="rounded border border-line px-3 py-1.5 text-muted hover:text-text">Cancel running job</button>
              </div>
            </Message>
          )}
          {state.error && !state.busy && (
            <Message tone="down" title={state.phase === 'finished' && job ? 'Lost contact with the job' : 'Could not complete the request'}>
              <ErrorCode error={state.error} />
            </Message>
          )}

          {state.phase === 'idle' && !state.error && (
            <Message tone="muted" title="No experiment yet">
              Choose an experiment, set parameter ranges and run. Optimization reports in-sample, validation and
              out-of-sample results side by side so overfitting is visible.
            </Message>
          )}
          {state.phase === 'submitting' && (
            <div className="skeleton h-24 rounded" role="status" aria-label="Starting job" />
          )}
          {job && isActive(job.status) && state.phase === 'polling' && (
            <JobProgress job={job} cancelling={state.cancelling} onCancel={jobs.cancel} />
          )}
          {job && <Outcome job={job} />}

          {job?.status === 'completed' && job.result && (
            <>
              {job.result.kind === 'optimize' ? (
                <OptimizeResults
                  result={job.result}
                  objectiveLabel={
                    (setup.state.status === 'ready' && setup.state.config.objectives.find((o) => o.id === job.result?.objective)?.label) ||
                    job.result.objective
                  }
                />
              ) : (
                <WalkForwardResults result={job.result} />
              )}
              <Section title="Assumptions & limitations">
                <ul className="list-disc space-y-0.5 pl-5 text-[11px] leading-4 text-muted">
                  {job.result.assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                  {RESEARCH_LIMITATIONS.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
                <p className="mt-1 text-[11px] font-medium text-gold">{DISCLAIMER}</p>
              </Section>
              <div>
                <button type="button" onClick={jobs.reset} className="rounded border border-line px-2 py-1 text-[11px] text-muted hover:text-text">Clear results</button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  )
}

function Outcome({ job }: { job: Job }) {
  if (job.status === 'failed') {
    return (
      <Message tone="down" title="Job failed">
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
      </Message>
    )
  }
  if (job.status === 'cancelled') {
    return <Message tone="muted" title="Job cancelled">No results were produced.</Message>
  }
  if (job.status === 'completed' && !job.result) {
    return <Message tone="down" title="Job completed without a result">The server returned no result payload.</Message>
  }
  return null
}
