import type { ApiError } from '../api/client'
import type { PaperEvent, PaperEventType, PaperSession } from '../api/types'

export const SPEEDS = [1, 2, 4, 8] as const
export type Speed = (typeof SPEEDS)[number]

/** Max candles per request and minimum delay between requests, to keep the UI responsive. */
export const MIN_DELAY_MS = 250

/** Candles/second -> request plan: speeds above 4/s use steps > 1 per request. */
export function playbackPlan(speed: number): { steps: number; delayMs: number } {
  const cps = Math.max(0.25, speed)
  const delayMs = Math.max(MIN_DELAY_MS, Math.round(1000 / cps))
  const steps = Math.max(1, Math.min(50, Math.round((cps * delayMs) / 1000)))
  return { steps, delayMs }
}

/** Event types that pause playback when auto-pause is on. */
const AUTO_PAUSE: ReadonlySet<PaperEventType> = new Set([
  'position_closed', // SL / TP / manual close fills
  'stop_out',
  'margin_call',
  'order_rejected',
  'session_blown',
  'session_finished',
])

/** First event that should pause playback, or null. */
export function autoPauseEvent(events: readonly PaperEvent[]): PaperEvent | null {
  return events.find((e) => AUTO_PAUSE.has(e.type)) ?? null
}

/** Error codes after which replay can never continue without user action. */
const TERMINAL_CODES: ReadonlySet<string> = new Set([
  'END_OF_DATA',
  'SESSION_NOT_ACTIVE',
  'SESSION_NOT_FOUND',
])

export type StopReason =
  | { kind: 'end_of_data' }
  | { kind: 'session_inactive'; status: string }
  | { kind: 'event'; event: PaperEvent }
  | { kind: 'error'; code: string; message: string }

export interface ReplayState {
  playing: boolean
  /** True while a request is awaiting a response. Guarantees at most one in-flight request. */
  inFlight: boolean
  speed: Speed
  autoPause: boolean
  stop: StopReason | null
}

export const initialReplayState: ReplayState = {
  playing: false,
  inFlight: false,
  speed: 1,
  autoPause: true,
  stop: null,
}

export type ReplayAction =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'set_speed'; speed: Speed }
  | { type: 'set_auto_pause'; value: boolean }
  | { type: 'request_started' }
  | { type: 'request_done'; events: readonly PaperEvent[]; session: Pick<PaperSession, 'status' | 'cursor'> }
  | { type: 'request_failed'; error: Pick<ApiError, 'code' | 'message'> }
  | { type: 'dismiss_stop' }

export function replayReducer(s: ReplayState, a: ReplayAction): ReplayState {
  switch (a.type) {
    case 'play':
      return { ...s, playing: true, stop: null }
    case 'pause':
      return { ...s, playing: false }
    case 'set_speed':
      return { ...s, speed: a.speed }
    case 'set_auto_pause':
      return { ...s, autoPause: a.value }
    case 'dismiss_stop':
      return { ...s, stop: null }
    case 'request_started':
      // A second request while one is in flight is ignored (no overlap).
      return s.inFlight ? s : { ...s, inFlight: true }
    case 'request_done': {
      let next: ReplayState = { ...s, inFlight: false }
      const status = a.session.status
      if (status !== 'active') {
        return { ...next, playing: false, stop: { kind: 'session_inactive', status } }
      }
      if (!a.session.cursor.has_next) {
        return { ...next, playing: false, stop: { kind: 'end_of_data' } }
      }
      const ev = s.autoPause ? autoPauseEvent(a.events) : null
      if (ev) next = { ...next, playing: false, stop: { kind: 'event', event: ev } }
      return next
    }
    case 'request_failed': {
      const next: ReplayState = { ...s, inFlight: false, playing: false }
      if (a.error.code === 'END_OF_DATA') return { ...next, stop: { kind: 'end_of_data' } }
      if (a.error.code === 'SESSION_NOT_ACTIVE') return { ...next, stop: { kind: 'session_inactive', status: 'inactive' } }
      return { ...next, stop: { kind: 'error', code: a.error.code, message: a.error.message } }
    }
  }
}

/** True when a timer should be armed for the next automatic advance. */
export function shouldScheduleNext(s: ReplayState): boolean {
  return s.playing && !s.inFlight
}

/** Manual "Next candle" is allowed when nothing is in flight. */
export function canStepManually(s: ReplayState, session: Pick<PaperSession, 'status' | 'cursor'> | null): boolean {
  return !!session && !s.inFlight && session.status === 'active' && session.cursor.has_next
}

export function isTerminalCode(code: string): boolean {
  return TERMINAL_CODES.has(code)
}

export function describeStop(stop: StopReason): string {
  switch (stop.kind) {
    case 'end_of_data':
      return 'Reached the end of the available history. Finish the session to close open positions.'
    case 'session_inactive':
      return 'The session is no longer active.'
    case 'event':
      return `Paused: ${stop.event.message}`
    case 'error':
      return `Replay stopped: ${stop.message} (${stop.code})`
  }
}
