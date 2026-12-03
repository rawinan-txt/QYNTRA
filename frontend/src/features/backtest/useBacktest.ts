import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, isAbortError } from '../../api/client'
import type { BacktestRequest, BacktestResult, StrategyInfo } from '../../api/types'

function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError('UNKNOWN', 'Unexpected error.', null)
}

export type StrategiesState =
  | { status: 'loading' }
  | { status: 'error'; error: ApiError }
  | { status: 'ready'; strategies: StrategyInfo[] }

/** Loads GET /strategies once the backtest workspace is first opened. */
export function useStrategies(enabled: boolean) {
  const [state, setState] = useState<StrategiesState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled) return
    const ctrl = new AbortController()
    api
      .strategies(ctrl.signal)
      .then((strategies) => {
        if (!ctrl.signal.aborted) setState({ status: 'ready', strategies })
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

export type RunState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'error'; error: ApiError }
  | { status: 'done'; result: BacktestResult }

/** Runs POST /backtests. Only one run at a time; a new run or cancel aborts the in-flight request. */
export function useBacktestRun(onResult?: (r: BacktestResult) => void) {
  const [state, setState] = useState<RunState>({ status: 'idle' })
  const ctrlRef = useRef<AbortController | null>(null)
  const onResultRef = useRef(onResult)
  useEffect(() => {
    onResultRef.current = onResult
  }, [onResult])

  useEffect(() => () => ctrlRef.current?.abort(), [])

  const run = useCallback((req: BacktestRequest) => {
    ctrlRef.current?.abort()
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    setState({ status: 'running' })
    api
      .runBacktest(req, ctrl.signal)
      .then((result) => {
        if (ctrl.signal.aborted) return
        setState({ status: 'done', result })
        onResultRef.current?.(result)
      })
      .catch((e: unknown) => {
        if (isAbortError(e) || ctrl.signal.aborted) return
        setState({ status: 'error', error: toApiError(e) })
      })
  }, [])

  /** Abort an in-flight run and return to idle (the caller keeps any previous result). */
  const cancel = useCallback(() => {
    ctrlRef.current?.abort()
    ctrlRef.current = null
    setState({ status: 'idle' })
  }, [])

  return { state, run, cancel }
}
