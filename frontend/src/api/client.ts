import type {
  ApiErrorCode,
  BacktestRequest,
  BacktestResult,
  Job,
  JobSummary,
  ResearchConfigInfo,
  ResearchRequest,
  DatasetInfo,
  HealthResponse,
  Instrument,
  OhlcResponse,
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

function postJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return requestJson<T>(path, {
    method: 'POST',
    signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export interface OhlcRange {
  /** ISO-8601 UTC or epoch seconds, inclusive. */
  start?: string | number | null
  end?: string | number | null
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
  cancelResearch: (id: string, signal?: AbortSignal) =>
    requestJson<{ job: Job }>(`/research/jobs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      signal,
      headers: { Accept: 'application/json' },
    }).then((r) => r.job),
}
