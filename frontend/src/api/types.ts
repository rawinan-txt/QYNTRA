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
  | 'INVALID_STRATEGY'
  | 'INVALID_PARAMS'
  | 'INSUFFICIENT_DATA'
  | 'INTERNAL'
  | 'NETWORK'
  | 'UNKNOWN'

/* ---------- Backtesting (contract v1.1) ---------- */

export interface ParamSpec {
  name: string
  label: string
  type: 'int' | 'float'
  default: number
  min: number
  max: number
  step: number
}

export interface StrategyInfo {
  id: string
  name: string
  description: string
  params: ParamSpec[]
  /** Human-readable chains such as "fast < slow" or "oversold < exit_level < overbought". */
  constraints: string[]
}

export type TradeDirection = 'both' | 'long_only' | 'short_only'
export type SizingMode = 'fixed_lots' | 'risk_percent' | 'percent_equity'

export interface BacktestRequest {
  symbol: string
  timeframe: Timeframe
  start: string | null
  end: string | null
  strategy: { id: string; params: Record<string, number> }
  direction: TradeDirection
  initial_capital: number
  sizing: { mode: SizingMode; lots: number; risk_percent: number; percent: number }
  costs: { spread: number; slippage: number; commission_per_lot: number }
  risk: { stop_loss: number | null; take_profit: number | null }
}

export interface BacktestMetrics {
  initial_capital: number
  final_equity: number
  net_profit_usd: number
  total_return_pct: number
  cagr_pct: number | null
  sharpe_ratio: number | null
  max_drawdown_pct: number
  max_drawdown_usd: number
  total_trades: number
  winning_trades: number
  losing_trades: number
  win_rate_pct: number | null
  profit_factor: number | null
  avg_trade_usd: number | null
  avg_win_usd: number | null
  avg_loss_usd: number | null
  largest_win_usd: number | null
  largest_loss_usd: number | null
  total_commission_usd: number
  exposure_pct: number
  skipped_entries: number
}

export interface EquityPoint {
  t: number
  equity: number
  drawdown_pct: number
}

export type ExitReason = 'signal' | 'stop_loss' | 'take_profit' | 'end_of_data'

export interface Trade {
  id: number
  side: 'long' | 'short'
  lots: number
  qty_oz: number
  signal_t: number | null
  entry_t: number
  entry_price: number
  exit_t: number
  exit_price: number
  exit_reason: ExitReason
  stop_loss: number | null
  take_profit: number | null
  gross_pnl: number
  commission: number
  net_pnl: number
  return_pct: number
  bars_held: number
}

export interface BacktestResult {
  id: string
  created_at: string
  config: BacktestRequest
  data: {
    symbol: string
    timeframe: Timeframe
    price_side: string
    source: { provider: string; retrieved_at: string }
    bars: number
    first: string
    last: string
  }
  metrics: BacktestMetrics
  equity: EquityPoint[]
  trades: Trade[]
  assumptions: string[]
}
