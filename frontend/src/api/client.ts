import type {
  ApiErrorCode,
  BacktestRequest,
  BacktestResult,
  Candle,
  DatasetInfo,
  HealthResponse,
  Instrument,
  Job,
  JobSummary,
  OhlcResponse,
  PaperCreateRequest,
  PaperCursor,
  PaperEquityPoint,
  PaperEvent,
  PaperOrder,
  PaperOrderRequest,
  PaperPosition,
  PaperSession,
  PaperSessionSummary,
  PaperTrade,
  ResearchConfigInfo,
  ReportSummary,
  ResearchRequest,
  StrategyInfo,
  Timeframe,
} from './types'

const BASE = '/api/v1'

/** Error thrown for non-2xx responses (contract error shape) and network failures. */
export class ApiError extends Error {
  readonly code: ApiErrorCode
  readonly status: number | null
  constructor(code: ApiErrorCode, message: string, status: number | null) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
  get isNetwork(): boolean {
    return this.code === 'NETWORK'
  }
}

export function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError'
}

async function parseError(res: Response): Promise<ApiError> {
  try {
    const body: unknown = await res.json()
    const err = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error
    if (err && typeof err.code === 'string' && typeof err.message === 'string') {
      return new ApiError(err.code as ApiErrorCode, err.message, res.status)
    }
  } catch {
    /* non-JSON body */
  }
  return new ApiError('UNKNOWN', `Request failed with HTTP ${res.status}`, res.status)
}

async function requestJson<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, init)
  } catch (e) {
    if (isAbortError(e)) throw e
    throw new ApiError('NETWORK', 'Cannot reach the API server.', null)
  }
  if (!res.ok) throw await parseError(res)
  try {
    return (await res.json()) as T
  } catch (e) {
    if (isAbortError(e)) throw e
    throw new ApiError('UNKNOWN', 'API returned an invalid JSON response.', res.status)
  }
}

function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  return requestJson<T>(path, { signal, headers: { Accept: 'application/json' } })
}

function sendJson<T>(method: string, path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return requestJson<T>(path, {
    method,
    signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function postJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return sendJson<T>('POST', path, body, signal)
}

function patchJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return sendJson<T>('PATCH', path, body, signal)
}

function deleteJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  return requestJson<T>(path, { method: 'DELETE', signal, headers: { Accept: 'application/json' } })
}

export interface OhlcRange {
  /** ISO-8601 UTC or epoch seconds, inclusive. */
  start?: string | number | null
  end?: string | number | null
}

const reportPath = (id: string) => `${BASE}/research/reports/${encodeURIComponent(id)}`

/** Same-origin URL of the print-ready HTML report (open in a new tab, then print to PDF). */
export function reportHtmlUrl(id: string): string {
  return `${reportPath(id)}/html`
}

/** Same-origin URL of the Markdown report; `download` asks the server for an attachment. */
export function reportMarkdownUrl(id: string, download = false): string {
  return `${reportPath(id)}/markdown${download ? '?download=1' : ''}`
}

export const api = {
  health: (signal?: AbortSignal) => getJson<HealthResponse>('/health', signal),
  instruments: (signal?: AbortSignal) =>
    getJson<{ instruments: Instrument[] }>('/instruments', signal).then((r) => r.instruments),
  dataset: (symbol: string, signal?: AbortSignal) =>
    getJson<DatasetInfo>(`/datasets/${encodeURIComponent(symbol)}`, signal),
  ohlc: (symbol: string, timeframe: Timeframe, limit = 5000, signal?: AbortSignal, range?: OhlcRange) => {
    const q = new URLSearchParams({ symbol, timeframe, limit: String(limit) })
    if (range?.start != null) q.set('start', String(range.start))
    if (range?.end != null) q.set('end', String(range.end))
    return getJson<OhlcResponse>(`/ohlc?${q.toString()}`, signal)
  },
  strategies: (signal?: AbortSignal) =>
    getJson<{ strategies: StrategyInfo[] }>('/strategies', signal).then((r) => r.strategies),
  runBacktest: (req: BacktestRequest, signal?: AbortSignal) =>
    postJson<BacktestResult>('/backtests', req, signal),
  researchConfig: (signal?: AbortSignal) => getJson<ResearchConfigInfo>('/research/config', signal),
  startResearch: (req: ResearchRequest, signal?: AbortSignal) =>
    postJson<{ job: Job }>('/research/jobs', req, signal).then((r) => r.job),
  researchJobs: (signal?: AbortSignal) =>
    getJson<{ jobs: JobSummary[] }>('/research/jobs', signal).then((r) => r.jobs),
  researchJob: (id: string, signal?: AbortSignal) =>
    getJson<{ job: Job }>(`/research/jobs/${encodeURIComponent(id)}`, signal).then((r) => r.job),
  researchReports: (signal?: AbortSignal) =>
    getJson<{ reports: ReportSummary[] }>('/research/reports', signal).then((r) => r.reports),
  researchReport: (id: string, signal?: AbortSignal) =>
    getJson<{ job: Job }>(`/research/reports/${encodeURIComponent(id)}`, signal).then((r) => r.job),
  cancelResearch: (id: string, signal?: AbortSignal) =>
    deleteJson<{ job: Job }>(`/research/jobs/${encodeURIComponent(id)}`, signal).then((r) => r.job),
}

const SESSIONS = '/paper/sessions'
const sessionPath = (id: string) => `${SESSIONS}/${encodeURIComponent(id)}`

/**
 * Paper trading endpoints (contract v1.4). These return only revealed candles; the Paper workspace
 * must never call `api.ohlc` (docs/PAPER_TRADING.md section 1).
 */
export const paperApi = {
  sessions: (signal?: AbortSignal) =>
    getJson<{ sessions: PaperSessionSummary[] }>(SESSIONS, signal).then((r) => r.sessions),
  createSession: (req: PaperCreateRequest, signal?: AbortSignal) =>
    postJson<{ session: PaperSession }>(SESSIONS, req, signal).then((r) => r.session),
  session: (id: string, signal?: AbortSignal) =>
    getJson<{ session: PaperSession }>(sessionPath(id), signal).then((r) => r.session),
  deleteSession: (id: string, signal?: AbortSignal) => deleteJson<{ deleted: boolean }>(sessionPath(id), signal),
  candles: (id: string, limit = 1000, beforeT?: number, signal?: AbortSignal) => {
    const q = new URLSearchParams({ limit: String(limit) })
    if (beforeT !== undefined) q.set('before_t', String(beforeT))
    return getJson<{ candles: Candle[]; cursor: PaperCursor }>(`${sessionPath(id)}/candles?${q.toString()}`, signal)
  },
  advance: (id: string, steps = 1, signal?: AbortSignal) =>
    postJson<{ candles: Candle[]; events: PaperEvent[]; session: PaperSession }>(
      `${sessionPath(id)}/advance`,
      { steps },
      signal,
    ),
  placeOrder: (id: string, req: PaperOrderRequest, signal?: AbortSignal) =>
    postJson<{ order: PaperOrder; session: PaperSession }>(`${sessionPath(id)}/orders`, req, signal),
  cancelOrder: (id: string, orderId: number, signal?: AbortSignal) =>
    deleteJson<{ order: PaperOrder; session: PaperSession }>(`${sessionPath(id)}/orders/${orderId}`, signal),
  closePosition: (id: string, positionId: number, signal?: AbortSignal) =>
    postJson<{ order: PaperOrder; session: PaperSession }>(
      `${sessionPath(id)}/positions/${positionId}/close`,
      {},
      signal,
    ),
  modifyPosition: (
    id: string,
    positionId: number,
    body: { stop_loss?: number | null; take_profit?: number | null },
    signal?: AbortSignal,
  ) =>
    patchJson<{ position: PaperPosition; session: PaperSession }>(
      `${sessionPath(id)}/positions/${positionId}`,
      body,
      signal,
    ),
  trades: (id: string, signal?: AbortSignal) =>
    getJson<{ trades: PaperTrade[] }>(`${sessionPath(id)}/trades`, signal).then((r) => r.trades),
  updateTradeNotes: (id: string, tradeId: number, notes: string, signal?: AbortSignal) =>
    patchJson<{ trade: PaperTrade }>(`${sessionPath(id)}/trades/${tradeId}`, { notes }, signal).then((r) => r.trade),
  events: (id: string, limit = 100, signal?: AbortSignal) =>
    getJson<{ events: PaperEvent[] }>(`${sessionPath(id)}/events?limit=${limit}`, signal).then((r) => r.events),
  equity: (id: string, signal?: AbortSignal) =>
    getJson<{ points: PaperEquityPoint[] }>(`${sessionPath(id)}/equity`, signal).then((r) => r.points),
  finish: (id: string, signal?: AbortSignal) =>
    postJson<{ session: PaperSession; events: PaperEvent[] }>(`${sessionPath(id)}/finish`, {}, signal),
  reset: (id: string, signal?: AbortSignal) =>
    postJson<{ session: PaperSession }>(`${sessionPath(id)}/reset`, {}, signal).then((r) => r.session),
}
