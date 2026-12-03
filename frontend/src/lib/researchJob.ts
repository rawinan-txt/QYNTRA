import type { ApiError } from '../api/client'
import type { Job, JobStatus } from '../api/types'

export const POLL_INTERVAL_MS = 750
/** Consecutive poll failures tolerated before giving up. */
export const MAX_POLL_FAILURES = 3

export type JobPhase = 'idle' | 'submitting' | 'polling' | 'finished'

export interface JobState {
  phase: JobPhase
  job: Job | null
  /** Start / validation / polling error to show. */
  error: ApiError | null
  /** A start attempt was rejected with RESEARCH_BUSY. */
  busy: boolean
  failures: number
  /** Increments after each poll settles; drives the polling effect. */
  pollSeq: number
  cancelling: boolean
}

export type JobAction =
  | { type: 'submit' }
  | { type: 'submit_failed'; error: ApiError }
  | { type: 'started'; job: Job }
  | { type: 'attach'; job: Job }
  | { type: 'polled'; job: Job }
  | { type: 'poll_failed'; error: ApiError }
  | { type: 'cancel_requested' }
  | { type: 'cancel_failed'; error: ApiError }
  | { type: 'reset' }

export const initialJobState: JobState = {
  phase: 'idle',
  job: null,
  error: null,
  busy: false,
  failures: 0,
  pollSeq: 0,
  cancelling: false,
}

export function isTerminal(status: JobStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled'
}

export function isActive(status: JobStatus): boolean {
  return !isTerminal(status)
}

const withJob = (s: JobState, job: Job): JobState => ({
  ...s,
  job,
  error: null,
  busy: false,
  failures: 0,
  pollSeq: s.pollSeq + 1,
  phase: isTerminal(job.status) ? 'finished' : 'polling',
  cancelling: isTerminal(job.status) ? false : s.cancelling,
})

export function jobReducer(s: JobState, a: JobAction): JobState {
  switch (a.type) {
    case 'submit':
      return { ...initialJobState, phase: 'submitting', pollSeq: s.pollSeq }
    case 'submit_failed':
      return {
        ...initialJobState,
        pollSeq: s.pollSeq,
        job: s.job && s.phase === 'finished' ? s.job : null,
        phase: s.job && s.phase === 'finished' ? 'finished' : 'idle',
        error: a.error,
        busy: a.error.code === 'RESEARCH_BUSY',
      }
    case 'started':
    case 'attach':
      return withJob({ ...initialJobState, pollSeq: s.pollSeq }, a.job)
    case 'polled':
      // Ignore a poll for a job we are no longer tracking.
      if (s.job && s.job.id !== a.job.id) return s
      return withJob(s, a.job)
    case 'poll_failed': {
      if (s.phase !== 'polling') return s
      const failures = s.failures + 1
      const fatal = a.error.code === 'JOB_NOT_FOUND' || failures >= MAX_POLL_FAILURES
      return {
        ...s,
        failures,
        pollSeq: s.pollSeq + 1,
        error: fatal ? a.error : s.error,
        phase: fatal ? 'finished' : 'polling',
      }
    }
    case 'cancel_requested':
      return s.phase === 'polling' ? { ...s, cancelling: true } : s
    case 'cancel_failed':
      return { ...s, cancelling: false, error: a.error }
    case 'reset':
      return { ...initialJobState, pollSeq: s.pollSeq }
  }
}

/** Polling continues only while a job is tracked and not terminal. */
export function shouldPoll(s: JobState): boolean {
  return s.phase === 'polling' && s.job !== null && isActive(s.job.status)
}

export function progressFraction(job: Job): number {
  const { done, total } = job.progress
  if (job.status === 'completed') return 1
  return total > 0 ? Math.min(1, Math.max(0, done / total)) : 0
}

export function formatElapsed(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '—'
  if (sec < 60) return `${sec.toFixed(1)} s`
  const m = Math.floor(sec / 60)
  return `${m} min ${Math.round(sec - m * 60)} s`
}
