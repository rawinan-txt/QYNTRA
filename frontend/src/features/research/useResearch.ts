import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { api, ApiError, isAbortError } from '../../api/client'
import type { Job, ResearchConfigInfo, ResearchRequest, StrategyInfo } from '../../api/types'
import {
  initialJobState,
  isActive,
  jobReducer,
  POLL_INTERVAL_MS,
  shouldPoll,
} from '../../lib/researchJob'

function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError('UNKNOWN', 'Unexpected error.', null)
}

export type ResearchSetup =
  | { status: 'loading' }
  | { status: 'error'; error: ApiError }
  | { status: 'ready'; config: ResearchConfigInfo; strategies: StrategyInfo[] }

/** Loads /research/config and /strategies. */
export function useResearchSetup(enabled: boolean) {
  const [state, setState] = useState<ResearchSetup>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const ctrl = new AbortController()
    Promise.all([api.researchConfig(ctrl.signal), api.strategies(ctrl.signal)])
      .then(([config, strategies]) => {
        if (!ctrl.signal.aborted) setState({ status: 'ready', config, strategies })
      })
      .catch((e: unknown) => {
        if (isAbortError(e) || ctrl.signal.aborted) return
        setState({ status: 'error', error: toApiError(e) })
      })
    return () => ctrl.abort()
  }, [enabled, attempt])
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  return { state, retry }
}

/**
 * Research job lifecycle: start -> poll every ~750 ms -> terminal. Polling stops on terminal status,
 * after repeated poll failures, and on unmount.
 */
export function useResearchJob() {
  const [state, dispatch] = useReducer(jobReducer, initialJobState)
  const startCtrl = useRef<AbortController | null>(null)

  const polling = shouldPoll(state)
  const jobId = state.job?.id
  useEffect(() => {
    if (!polling || !jobId) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      api
        .researchJob(jobId, ctrl.signal)
        .then((job) => {
          if (!ctrl.signal.aborted) dispatch({ type: 'polled', job })
        })
        .catch((e: unknown) => {
          if (isAbortError(e) || ctrl.signal.aborted) return
          dispatch({ type: 'poll_failed', error: toApiError(e) })
        })
    }, POLL_INTERVAL_MS)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [polling, jobId, state.pollSeq])

  useEffect(() => () => startCtrl.current?.abort(), [])

  const start = useCallback((req: ResearchRequest) => {
    startCtrl.current?.abort()
    const ctrl = new AbortController()
    startCtrl.current = ctrl
    dispatch({ type: 'submit' })
    api
      .startResearch(req, ctrl.signal)
      .then((job) => {
        if (!ctrl.signal.aborted) dispatch({ type: 'started', job })
      })
      .catch((e: unknown) => {
        if (isAbortError(e) || ctrl.signal.aborted) return
        dispatch({ type: 'submit_failed', error: toApiError(e) })
      })
  }, [])

  const cancelJob = useCallback((id: string) => {
    return api
      .cancelResearch(id)
      .then((job) => dispatch({ type: 'polled', job }))
      .catch((e: unknown) => dispatch({ type: 'cancel_failed', error: toApiError(e) }))
  }, [])

  const cancel = useCallback(() => {
    if (!state.job || !isActive(state.job.status)) return
    dispatch({ type: 'cancel_requested' })
    void cancelJob(state.job.id)
  }, [state.job, cancelJob])

  /** After RESEARCH_BUSY: find the queued/running job and track it (optionally cancelling it). */
  const attachRunning = useCallback(async (andCancel: boolean) => {
    try {
      const jobs = await api.researchJobs()
      const running = jobs.find((j) => isActive(j.status))
      if (!running) {
        dispatch({ type: 'reset' })
        return
      }
      const job = andCancel ? await api.cancelResearch(running.id) : await api.researchJob(running.id)
      dispatch({ type: 'attach', job })
    } catch (e) {
      dispatch({ type: 'submit_failed', error: toApiError(e) })
    }
  }, [])

  const reset = useCallback(() => dispatch({ type: 'reset' }), [])
  /** Show an already-finished job (e.g. a saved report) in the result views. */
  const open = useCallback((job: Job) => dispatch({ type: 'attach', job }), [])
  return { state, start, cancel, attachRunning, reset, open }
}
