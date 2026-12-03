import type { Job } from '../../api/types'
import { formatElapsed, progressFraction } from '../../lib/researchJob'
import { formatInt } from '../../lib/format'

export function JobProgress({ job, cancelling, onCancel }: { job: Job; cancelling: boolean; onCancel: () => void }) {
  const frac = progressFraction(job)
  const { phase, done, total, elapsed_s } = job.progress
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-2 rounded border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 text-xs">
        <span className="text-sm font-medium text-text">
          {job.status === 'queued' ? 'Queued' : cancelling ? 'Cancelling…' : 'Running'} {job.kind === 'optimize' ? 'optimization' : 'walk-forward'}
        </span>
        <span className="num text-muted">phase: {phase || '—'}</span>
        <span className="num text-muted">
          {formatInt(done)} / {formatInt(total)} evaluations
        </span>
        <span className="num text-faint">{formatElapsed(elapsed_s)}</span>
        <span className="num ml-auto text-faint">{job.id}</span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(frac * 100)}
        className="h-2 overflow-hidden rounded bg-bg"
      >
        <div className="h-full bg-gold transition-[width] duration-300" style={{ width: `${frac * 100}%` }} />
      </div>
      <div>
        <button
          type="button"
          onClick={onCancel}
          disabled={cancelling}
          className="rounded border border-line px-3 py-1.5 text-xs text-muted transition-colors hover:text-text disabled:opacity-40"
        >
          {cancelling ? 'Cancelling…' : 'Cancel job'}
        </button>
      </div>
    </div>
  )
}
