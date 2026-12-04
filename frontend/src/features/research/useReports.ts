import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isAbortError } from '../../api/client'
import type { ReportSummary } from '../../api/types'

export type ReportsState =
  | { status: 'loading' }
  | { status: 'error'; error: ApiError }
  | { status: 'ready'; reports: ReportSummary[] }

/**
 * Saved research reports. `refreshKey` re-fetches the list (e.g. when a job completes); a refresh keeps the
 * previous list on screen instead of flashing a skeleton.
 */
export function useReports(enabled: boolean, refreshKey: string | null) {
  const [state, setState] = useState<ReportsState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const ctrl = new AbortController()
    api
      .researchReports(ctrl.signal)
      .then((reports) => {
        if (!ctrl.signal.aborted) setState({ status: 'ready', reports })
      })
      .catch((e: unknown) => {
        if (isAbortError(e) || ctrl.signal.aborted) return
        setState({ status: 'error', error: e instanceof ApiError ? e : new ApiError('UNKNOWN', 'Unexpected error.', null) })
      })
    return () => ctrl.abort()
  }, [enabled, refreshKey, attempt])
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  return { state, retry }
}
