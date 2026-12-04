import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { ApiError, isAbortError, paperApi } from '../../api/client'
import type {
  Candle,
  PaperCreateRequest,
  PaperEquityPoint,
  PaperEvent,
  PaperOrder,
  PaperOrderRequest,
  PaperSession,
  PaperSessionSummary,
  PaperTrade,
} from '../../api/types'
import { mergeCandles } from '../../lib/paperCandles'
import {
  initialReplayState,
  playbackPlan,
  replayReducer,
  shouldScheduleNext,
  type Speed,
} from '../../lib/paperReplay'

function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError('UNKNOWN', 'Unexpected error.', null)
}

const MAX_EVENTS = 200
/** Initial candles requested (revealed only). */
const INITIAL_CANDLES = 1000

export type SessionsState =
  | { status: 'loading' }
  | { status: 'error'; error: ApiError }
  | { status: 'ready'; sessions: PaperSessionSummary[] }

/** Saved sessions list + create/delete. */
export function usePaperSessions() {
  const [state, setState] = useState<SessionsState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const ctrl = new AbortController()
    paperApi
      .sessions(ctrl.signal)
      .then((sessions) => {
        if (!ctrl.signal.aborted) setState({ status: 'ready', sessions })
      })
      .catch((e: unknown) => {
        if (isAbortError(e) || ctrl.signal.aborted) return
        setState({ status: 'error', error: toApiError(e) })
      })
    return () => ctrl.abort()
  }, [attempt])

  const refresh = useCallback(() => setAttempt((n) => n + 1), [])
  const create = useCallback(async (req: PaperCreateRequest): Promise<PaperSession | ApiError> => {
    try {
      return await paperApi.createSession(req)
    } catch (e) {
      return toApiError(e)
    }
  }, [])
  const remove = useCallback(async (id: string): Promise<ApiError | null> => {
    try {
      await paperApi.deleteSession(id)
      setAttempt((n) => n + 1)
      return null
    } catch (e) {
      return toApiError(e)
    }
  }, [])
  return { state, refresh, create, remove }
}

/** Result of an order request: the backend's order object when it answered, otherwise the refusal. */
export interface OrderOutcome {
  error: ApiError | null
  order: PaperOrder | null
}

export interface SessionData {
  session: PaperSession
  candles: Candle[]
  trades: PaperTrade[]
  events: PaperEvent[]
  equity: PaperEquityPoint[]
}

export type LoadState =
  | { status: 'loading' }
  | { status: 'error'; error: ApiError }
  | { status: 'ready' }

/**
 * One paper session: data, mutations and the replay loop. Mount with `key={sessionId}` so state resets per session.
 * Replay: at most ONE advance request is in flight; the next is scheduled only after the previous settled.
 * Only /paper/* endpoints are used, never /ohlc.
 */
export function usePaperSession(id: string) {
  const [data, setData] = useState<SessionData | null>(null)
  const [load, setLoad] = useState<LoadState>({ status: 'loading' })
  const [replay, dispatch] = useReducer(replayReducer, initialReplayState)
  const [attempt, setAttempt] = useState(0)
  const inFlight = useRef(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // Initial load / reload.
  useEffect(() => {
    const ctrl = new AbortController()
    Promise.all([
      paperApi.session(id, ctrl.signal),
      paperApi.candles(id, INITIAL_CANDLES, undefined, ctrl.signal),
      paperApi.trades(id, ctrl.signal),
      paperApi.events(id, 100, ctrl.signal),
      paperApi.equity(id, ctrl.signal),
    ])
      .then(([session, c, trades, events, equity]) => {
        if (ctrl.signal.aborted) return
        setData({ session, candles: c.candles, trades, events, equity })
        setLoad({ status: 'ready' })
      })
      .catch((e: unknown) => {
        if (isAbortError(e) || ctrl.signal.aborted) return
        setLoad({ status: 'error', error: toApiError(e) })
      })
    return () => ctrl.abort()
  }, [id, attempt])

  const reload = useCallback(() => {
    setLoad({ status: 'loading' })
    setData(null)
    setAttempt((n) => n + 1)
  }, [])

  const refreshDerived = useCallback(async () => {
    try {
      const [trades, equity, events] = await Promise.all([
        paperApi.trades(id),
        paperApi.equity(id),
        paperApi.events(id, 100),
      ])
      if (mounted.current) setData((d) => (d ? { ...d, trades, equity, events } : d))
    } catch {
      /* derived views are best-effort; the next action refreshes them */
    }
  }, [id])

  const advance = useCallback(
    async (steps: number): Promise<void> => {
      if (inFlight.current) return // never overlap requests
      inFlight.current = true
      dispatch({ type: 'request_started' })
      try {
        const r = await paperApi.advance(id, steps)
        if (!mounted.current) return
        setData((d) => {
          if (!d) return d
          const last = r.session.cursor
          const point = { t: last.t, balance: r.session.account.balance, equity: r.session.account.equity }
          const equity = d.equity.filter((p) => p.t !== point.t).concat(point)
          const newest = [...r.events].sort((a, b) => b.seq - a.seq)
          return {
            ...d,
            session: r.session,
            candles: mergeCandles(d.candles, r.candles),
            events: [...newest, ...d.events].slice(0, MAX_EVENTS),
            equity,
          }
        })
        dispatch({ type: 'request_done', events: r.events, session: r.session })
        if (r.events.length > 0) void refreshDerived()
      } catch (e) {
        if (mounted.current) dispatch({ type: 'request_failed', error: toApiError(e) })
      } finally {
        inFlight.current = false
      }
    },
    [id, refreshDerived],
  )

  // Play loop: arm a timer only when playing and nothing is in flight.
  const schedule = shouldScheduleNext(replay)
  const plan = playbackPlan(replay.speed)
  useEffect(() => {
    if (!schedule) return
    const timer = setTimeout(() => void advance(plan.steps), plan.delayMs)
    return () => clearTimeout(timer)
  }, [schedule, plan.steps, plan.delayMs, advance])

  // When playback stops, refresh trades/equity/events once.
  const wasPlaying = useRef(false)
  useEffect(() => {
    if (wasPlaying.current && !replay.playing && load.status === 'ready') void refreshDerived()
    wasPlaying.current = replay.playing
  }, [replay.playing, load.status, refreshDerived])

  const play = useCallback(() => dispatch({ type: 'play' }), [])
  const pause = useCallback(() => dispatch({ type: 'pause' }), [])
  const setSpeed = useCallback((speed: Speed) => dispatch({ type: 'set_speed', speed }), [])
  const setAutoPause = useCallback((value: boolean) => dispatch({ type: 'set_auto_pause', value }), [])
  const dismissStop = useCallback(() => dispatch({ type: 'dismiss_stop' }), [])
  const step = useCallback(() => {
    dispatch({ type: 'pause' })
    void advance(1).then(() => refreshDerived())
  }, [advance, refreshDerived])

  /** Runs a mutation returning the new session; resolves to an ApiError or null. */
  const mutate = useCallback(
    async (fn: () => Promise<{ session: PaperSession; events?: PaperEvent[] }>): Promise<ApiError | null> => {
      try {
        const r = await fn()
        if (!mounted.current) return null
        setData((d) =>
          d
            ? {
                ...d,
                session: r.session,
                events: r.events ? [...[...r.events].sort((a, b) => b.seq - a.seq), ...d.events].slice(0, MAX_EVENTS) : d.events,
              }
            : d,
        )
        void refreshDerived()
        return null
      } catch (e) {
        return toApiError(e)
      }
    },
    [refreshDerived],
  )

  // The order object from the server response is returned so the ticket can acknowledge exactly what the backend reported.
  const placeOrder = useCallback(
    async (req: PaperOrderRequest): Promise<OrderOutcome> => {
      const box: { order: PaperOrder | null } = { order: null }
      const error = await mutate(async () => {
        const r = await paperApi.placeOrder(id, req)
        box.order = r.order
        return r
      })
      return { error, order: error ? null : box.order }
    },
    [id, mutate],
  )
  const cancelOrder = useCallback((oid: number) => mutate(() => paperApi.cancelOrder(id, oid)), [id, mutate])
  const closePosition = useCallback((pid: number) => mutate(() => paperApi.closePosition(id, pid)), [id, mutate])
  const modifyPosition = useCallback(
    (pid: number, body: { stop_loss?: number | null; take_profit?: number | null }) =>
      mutate(() => paperApi.modifyPosition(id, pid, body)),
    [id, mutate],
  )
  const finish = useCallback(async () => {
    dispatch({ type: 'pause' })
    return mutate(() => paperApi.finish(id))
  }, [id, mutate])
  const reset = useCallback(async (): Promise<ApiError | null> => {
    dispatch({ type: 'pause' })
    try {
      await paperApi.reset(id)
      reload()
      return null
    } catch (e) {
      return toApiError(e)
    }
  }, [id, reload])
  const saveNotes = useCallback(
    async (tradeId: number, notes: string): Promise<ApiError | null> => {
      try {
        const t = await paperApi.updateTradeNotes(id, tradeId, notes)
        if (mounted.current) setData((d) => (d ? { ...d, trades: d.trades.map((x) => (x.id === t.id ? t : x)) } : d))
        return null
      } catch (e) {
        return toApiError(e)
      }
    },
    [id],
  )

  return {
    data,
    load,
    reload,
    replay,
    play,
    pause,
    step,
    setSpeed,
    setAutoPause,
    dismissStop,
    placeOrder,
    cancelOrder,
    closePosition,
    modifyPosition,
    finish,
    reset,
    saveNotes,
  }
}
