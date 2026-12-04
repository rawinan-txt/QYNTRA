import { useCallback, useEffect, useState } from 'react'
import { ApiError, isAbortError } from '../../api/client'

export type Resource<T> = { status: 'loading' } | { status: 'error'; error: ApiError } | { status: 'ready'; data: T }

/**
 * Fetch-on-mount helper with retry. `load` must be stable (module-level function or useCallback).
 * `enabled=false` defers the first request (e.g. hidden workspace); `refreshKey` re-fetches without a skeleton flash.
 */
export function useResource<T>(load: (signal: AbortSignal) => Promise<T>, enabled = true, refreshKey: unknown = null) {
  const [state, setState] = useState<Resource<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const ctrl = new AbortController()
    load(ctrl.signal)
      .then((data) => !ctrl.signal.aborted && setState({ status: 'ready', data }))
      .catch((e: unknown) => {
        if (isAbortError(e) || ctrl.signal.aborted) return
        setState({ status: 'error', error: e instanceof ApiError ? e : new ApiError('UNKNOWN', 'Unexpected error.', null) })
      })
    return () => ctrl.abort()
  }, [load, enabled, refreshKey, attempt])
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  return { state, retry }
}
