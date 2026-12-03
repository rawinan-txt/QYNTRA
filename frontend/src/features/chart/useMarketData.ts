import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isAbortError } from '../../api/client'
import type { DatasetInfo, OhlcResponse, Timeframe } from '../../api/types'

/** Optional candle window (used while a backtest is shown). Omit for the Phase 1 default (latest 5000). */
export interface CandleWindow {
  start: string | null
  end: string | null
  limit: number
}

export type MarketState =
  | { status: 'loading' }
  | { status: 'error'; error: ApiError }
  | { status: 'ready'; ohlc: OhlcResponse }

type Settled = { key: string; result: { ok: true; ohlc: OhlcResponse } | { ok: false; error: ApiError } }

function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError('UNKNOWN', 'Unexpected error.', null)
}

/**
 * Loads candles for (symbol, timeframe) and dataset provenance.
 * Switching timeframe aborts the in-flight request so stale responses never render;
 * a result is only shown if it belongs to the current request key.
 */
export function useMarketData(symbol: string, timeframe: Timeframe, win?: CandleWindow | null) {
  const [settled, setSettled] = useState<Settled | null>(null)
  const [dataset, setDataset] = useState<DatasetInfo | null>(null)
  const [attempt, setAttempt] = useState(0)
  const winKey = win ? `${win.start}~${win.end}~${win.limit}` : 'default'
  const start = win?.start ?? null
  const end = win?.end ?? null
  const limit = win?.limit ?? 5000
  const key = `${symbol}|${timeframe}|${winKey}|${attempt}`

  useEffect(() => {
    const ctrl = new AbortController()
    api
      .ohlc(symbol, timeframe, limit, ctrl.signal, { start, end })
      .then((ohlc) => {
        if (!ctrl.signal.aborted) setSettled({ key, result: { ok: true, ohlc } })
      })
      .catch((e: unknown) => {
        if (isAbortError(e) || ctrl.signal.aborted) return
        setSettled({ key, result: { ok: false, error: toApiError(e) } })
      })
    return () => ctrl.abort()
  }, [symbol, timeframe, key, start, end, limit])

  useEffect(() => {
    const ctrl = new AbortController()
    api
      .dataset(symbol, ctrl.signal)
      .then((d) => {
        if (!ctrl.signal.aborted) setDataset(d)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setDataset(null)
      })
    return () => ctrl.abort()
  }, [symbol, attempt])

  let state: MarketState = { status: 'loading' }
  if (settled && settled.key === key) {
    state = settled.result.ok
      ? { status: 'ready', ohlc: settled.result.ohlc }
      : { status: 'error', error: settled.result.error }
  }

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { state, dataset, retry }
}
