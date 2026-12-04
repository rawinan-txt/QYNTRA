import type { Job } from '../../api/types'
import { Button } from '../../components/ui/Button'
import { formatElapsed, progressFraction } from '../../lib/researchJob'
import { formatInt } from '../../lib/format'

export function JobProgress({ job, cancelling, onCancel }: { job: Job; cancelling: boolean; onCancel: () => void }) {
  const frac = progressFraction(job)
  const { phase, done, total, elapsed_s } = job.progress
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
        <span className="text-[15px] font-semibold text-text">
          {job.status === 'queued' ? 'Queued' : cancelling ? 'Cancelling…' : 'Running'} {job.kind === 'optimize' ? 'optimization' : 'walk-forward'}
        </span>
        <span className="num text-muted">phase: {phase || '—'}</span>
        <span className="num text-faint">{formatElapsed(elapsed_s)}</span>
        <span className="num ml-auto text-faint">{job.id}</span>
      </div>
      <div
        role="progressbar"
        aria-label="Research job progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(frac * 100)}
        className="h-2 overflow-hidden rounded-full bg-bg"
      >
        <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${frac * 100}%` }} />
      </div>
      <div className="num text-xs text-muted">
        {Math.round(frac * 100)}% · {formatInt(done)} / {formatInt(total)} evaluations
      </div>
      <div>
        <Button onClick={onCancel} disabled={cancelling}>
          {cancelling ? 'Cancelling…' : 'Cancel job'}
        </Button>
      </div>
    </div>
  )
}
