import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import type { Job, JobStatus } from '../api/types'
import {
  formatElapsed,
  initialJobState,
  isTerminal,
  jobReducer,
  MAX_POLL_FAILURES,
  progressFraction,
  shouldPoll,
  type JobAction,
  type JobState,
} from './researchJob'

// Fixture jobs, not market data.
const job = (status: JobStatus, over: Partial<Job> = {}): Job => ({
  id: 'rj_1', kind: 'optimize', status, created_at: '', started_at: null, finished_at: null,
  progress: { phase: 'train', done: 10, total: 40, elapsed_s: 1 },
  estimate: { combinations: 20, evaluations: 40 }, error: null, result: null, ...over,
})
const run = (actions: JobAction[], from: JobState = initialJobState) => actions.reduce(jobReducer, from)

describe('jobReducer', () => {
  it('moves submit -> started -> polling and polls while active', () => {
    const s0 = run([{ type: 'submit' }])
    expect(s0.phase).toBe('submitting')
    expect(shouldPoll(s0)).toBe(false)
    const s1 = run([{ type: 'started', job: job('queued') }], s0)
    expect(s1.phase).toBe('polling')
    expect(shouldPoll(s1)).toBe(true)
    const s2 = run([{ type: 'polled', job: job('running') }], s1)
    expect(s2.pollSeq).toBeGreaterThan(s1.pollSeq)
    expect(shouldPoll(s2)).toBe(true)
  })
  it.each(['completed', 'failed', 'cancelled'] as const)('stops polling on terminal status %s', (status) => {
    const s = run([{ type: 'started', job: job('running') }, { type: 'polled', job: job(status) }])
    expect(s.phase).toBe('finished')
    expect(shouldPoll(s)).toBe(false)
    expect(isTerminal(status)).toBe(true)
  })
  it('keeps the failed job error available', () => {
    const failed = job('failed', { error: { code: 'BUDGET_EXCEEDED', message: 'too slow' } })
    const s = run([{ type: 'started', job: job('running') }, { type: 'polled', job: failed }])
    expect(s.job?.error?.code).toBe('BUDGET_EXCEEDED')
  })
  it('ignores polls for a different job', () => {
    const s1 = run([{ type: 'started', job: job('running') }])
    const s2 = jobReducer(s1, { type: 'polled', job: job('completed', { id: 'rj_other' }) })
    expect(s2).toBe(s1)
  })
  it('tracks cancelling until the job reaches a terminal state', () => {
    const s1 = run([{ type: 'started', job: job('running') }, { type: 'cancel_requested' }])
    expect(s1.cancelling).toBe(true)
    const s2 = jobReducer(s1, { type: 'polled', job: job('running') })
    expect(s2.cancelling).toBe(true)
    const s3 = jobReducer(s2, { type: 'polled', job: job('cancelled') })
    expect(s3.cancelling).toBe(false)
    expect(s3.phase).toBe('finished')
  })
  it('cancel_failed clears cancelling and sets the error', () => {
    const err = new ApiError('INTERNAL', 'boom', 500)
    const s = run([
      { type: 'started', job: job('running') },
      { type: 'cancel_requested' },
      { type: 'cancel_failed', error: err },
    ])
    expect(s.cancelling).toBe(false)
    expect(s.error).toBe(err)
  })
  it('flags RESEARCH_BUSY on submit failure', () => {
    const s = run([{ type: 'submit' }, { type: 'submit_failed', error: new ApiError('RESEARCH_BUSY', 'busy', 409) }])
    expect(s.busy).toBe(true)
    expect(s.phase).toBe('idle')
    const other = run([
      { type: 'submit' },
      { type: 'submit_failed', error: new ApiError('GRID_TOO_LARGE', 'big', 400) },
    ])
    expect(other.busy).toBe(false)
    expect(other.error?.code).toBe('GRID_TOO_LARGE')
  })
  it('tolerates transient poll failures but gives up after repeated ones', () => {
    let s = run([{ type: 'started', job: job('running') }])
    const net = new ApiError('NETWORK', 'down', null)
    for (let i = 0; i < MAX_POLL_FAILURES - 1; i++) {
      s = jobReducer(s, { type: 'poll_failed', error: net })
      expect(shouldPoll(s)).toBe(true)
      expect(s.error).toBeNull()
    }
    s = jobReducer(s, { type: 'poll_failed', error: net })
    expect(shouldPoll(s)).toBe(false)
    expect(s.error?.code).toBe('NETWORK')
  })
  it('a successful poll resets the failure counter', () => {
    let s = run([
      { type: 'started', job: job('running') },
      { type: 'poll_failed', error: new ApiError('NETWORK', 'x', null) },
    ])
    expect(s.failures).toBe(1)
    s = jobReducer(s, { type: 'polled', job: job('running') })
    expect(s.failures).toBe(0)
  })
  it('stops immediately on JOB_NOT_FOUND', () => {
    const s = run([
      { type: 'started', job: job('running') },
      { type: 'poll_failed', error: new ApiError('JOB_NOT_FOUND', 'gone', 404) },
    ])
    expect(shouldPoll(s)).toBe(false)
    expect(s.error?.code).toBe('JOB_NOT_FOUND')
  })
  it('attach tracks an existing job; reset clears', () => {
    const s = run([{ type: 'attach', job: job('running') }])
    expect(shouldPoll(s)).toBe(true)
    expect(run([{ type: 'reset' }], s).job).toBeNull()
  })
})

describe('progress helpers', () => {
  it('computes a clamped fraction', () => {
    expect(progressFraction(job('running'))).toBe(0.25)
    expect(progressFraction(job('running', { progress: { phase: '', done: 5, total: 0, elapsed_s: 0 } }))).toBe(0)
    expect(progressFraction(job('running', { progress: { phase: '', done: 9, total: 3, elapsed_s: 0 } }))).toBe(1)
    expect(progressFraction(job('completed'))).toBe(1)
  })
  it('formats elapsed time', () => {
    expect(formatElapsed(6.24)).toBe('6.2 s')
    expect(formatElapsed(125)).toBe('2 min 5 s')
    expect(formatElapsed(-1)).toBe('—')
  })
})
