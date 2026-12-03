/** Types mirroring docs/API_CONTRACT.md v1. All timestamps UTC. */

export type Timeframe = 'H1' | 'H4' | 'D1'
export const TIMEFRAMES: readonly Timeframe[] = ['H1', 'H4', 'D1']

/** `t` = Unix epoch seconds (UTC) of candle open. Prices are BID. */
export interface Candle {
  t: number
  o: number
  h: number
  l: number
  c: number
  v: number
}

export interface OhlcResponse {
  symbol: string
  timeframe: Timeframe
  price_side: string
  timezone: string
  source: { provider: string; retrieved_at: string }
  count: number
  truncated: boolean
  candles: Candle[]
}

export interface Instrument {
  symbol: string
  name: string
  price_precision: number
  timeframes: Timeframe[]
  available: boolean
}

export interface TimeframeCoverage {
  count: number
  first: string
  last: string
}

export interface ValidationSummary {
  checked_at: string
  rows_raw: number
  rows_dropped: number
  issues: Record<string, number>
}

export interface DatasetInfo {
  symbol: string
  price_side: string
  timezone: string
  source: { provider: string; feed: string; url: string; license_note: string }
  retrieved_at: string
  timeframes: Partial<Record<Timeframe, TimeframeCoverage>>
  validation: ValidationSummary
}

export interface HealthResponse {
  status: string
  version: string
  time: string
}

export type ApiErrorCode =
  | 'INVALID_SYMBOL'
  | 'INVALID_TIMEFRAME'
  | 'INVALID_RANGE'
  | 'NO_DATA'
  | 'INTERNAL'
  | 'NETWORK'
  | 'UNKNOWN'
