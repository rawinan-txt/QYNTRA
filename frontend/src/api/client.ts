import type {
  ApiErrorCode,
  DatasetInfo,
  HealthResponse,
  Instrument,
  OhlcResponse,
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

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { signal, headers: { Accept: 'application/json' } })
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

export const api = {
  health: (signal?: AbortSignal) => getJson<HealthResponse>('/health', signal),
  instruments: (signal?: AbortSignal) =>
    getJson<{ instruments: Instrument[] }>('/instruments', signal).then((r) => r.instruments),
  dataset: (symbol: string, signal?: AbortSignal) =>
    getJson<DatasetInfo>(`/datasets/${encodeURIComponent(symbol)}`, signal),
  ohlc: (symbol: string, timeframe: Timeframe, limit = 5000, signal?: AbortSignal) => {
    const q = new URLSearchParams({ symbol, timeframe, limit: String(limit) })
    return getJson<OhlcResponse>(`/ohlc?${q.toString()}`, signal)
  },
}
