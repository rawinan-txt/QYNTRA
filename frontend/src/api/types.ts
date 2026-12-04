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
  | 'GRID_TOO_LARGE'
  | 'RESEARCH_BUSY'
  | 'JOB_NOT_FOUND'
  | 'REPORT_NOT_FOUND'
  | 'BUDGET_EXCEEDED'
  | 'SESSION_NOT_FOUND'
  | 'ORDER_NOT_FOUND'
  | 'POSITION_NOT_FOUND'
  | 'TRADE_NOT_FOUND'
  | 'SESSION_NOT_ACTIVE'
  | 'END_OF_DATA'
  | 'LIMIT_REACHED'
  | 'INVALID_ORDER'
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
  sizing: { mode: SizingMode; lots: number; risk_percent: number; percent: number; max_leverage: number }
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
  /** v1.2 */
  capped_entries: number
  stopped_out: boolean
}

export interface EquityPoint {
  t: number
  equity: number
  drawdown_pct: number
}

export type ExitReason = 'signal' | 'stop_loss' | 'take_profit' | 'end_of_data' | 'stop_out'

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

/* ---------- Research (contract v1.3) ---------- */

export type ResearchKind = 'optimize' | 'walk_forward'
export type WalkForwardMode = 'rolling' | 'expanding'
export type ObjectiveId = 'sharpe' | 'total_return' | 'profit_factor' | 'return_over_drawdown'

export interface GridSpec {
  start: number
  stop: number
  step: number
}

export interface SplitPct {
  train_pct: number
  validation_pct: number
  test_pct: number
}

export interface ResearchConfigInfo {
  objectives: { id: ObjectiveId; label: string }[]
  limits: {
    max_combinations: number
    max_raw_combinations: number
    max_walk_forward_evaluations: number
    max_time_budget_s: number
    min_segment_bars: number
    max_folds: number
    min_folds: number
  }
  defaults: {
    objective: ObjectiveId
    min_trades: number
    max_combinations: number
    time_budget_s: number
    finalists: number
    split: SplitPct
    walk_forward: { mode: WalkForwardMode; folds: number; initial_train_pct: number }
  }
  default_grids: Record<string, Record<string, GridSpec>>
}

export interface ResearchBase {
  direction: TradeDirection
  initial_capital: number
  sizing: BacktestRequest['sizing']
  costs: BacktestRequest['costs']
  risk: BacktestRequest['risk']
}

export interface ResearchRequest {
  kind: ResearchKind
  symbol: string
  timeframe: Timeframe
  start: string | null
  end: string | null
  strategy_id: string
  grid: Record<string, GridSpec>
  objective: ObjectiveId
  min_trades: number
  max_combinations: number
  time_budget_s: number
  finalists: number
  split: SplitPct
  walk_forward: { mode: WalkForwardMode; folds: number; initial_train_pct: number }
  base: ResearchBase
}

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'

export interface JobProgress {
  phase: string
  done: number
  total: number
  elapsed_s: number
}

export interface Window {
  start_index: number
  end_index: number
  bars: number
  first: string
  last: string
  /** Buy-and-hold benchmark: the underlying BID move over the window (%). */
  underlying_change_pct?: number | null
}

export interface SegmentMetrics {
  bars: number
  first: string
  last: string
  final_equity: number | null
  total_return_pct: number | null
  annual_return_pct: number | null
  sharpe_ratio: number | null
  max_drawdown_pct: number | null
  total_trades: number
  win_rate_pct: number | null
  profit_factor: number | null
  exposure_pct: number | null
  stopped_out: boolean
}

export interface ResearchDataset {
  symbol: string
  timeframe: Timeframe
  price_side: string
  provider: string
  retrieved_at: string
  bars: number
  first: string
  last: string
  fingerprint: string
  code_version: string
}

export interface GridInfo {
  params: string[]
  values: Record<string, number[]>
  raw_combinations: number
  valid_combinations: number
  invalid_skipped: number
}

export interface Candidate {
  params: Record<string, number>
  train: SegmentMetrics
  validation: SegmentMetrics
  train_score: number | null
  validation_score: number | null
  train_eligible: boolean
  validation_eligible: boolean
  train_rank: number | null
  finalist: boolean
  selected: boolean
}

export interface EquityXY {
  t: number
  equity: number
}

export interface OptimizeResult {
  kind: 'optimize'
  dataset: ResearchDataset
  split: { train: Window; validation: Window; test: Window; max_warmup_bars: number }
  grid: GridInfo
  objective: ObjectiveId
  candidates: Candidate[]
  selected: {
    params: Record<string, number>
    train_rank: number
    strategy: { id: string; params: Record<string, number> }
  } | null
  comparison: { train: SegmentMetrics; validation: SegmentMetrics; test: SegmentMetrics | null }
  degradation: {
    sharpe_val_minus_train: number | null
    sharpe_test_minus_train: number | null
    annual_return_val_minus_train: number | null
    annual_return_test_minus_train: number | null
    max_dd_test_minus_train: number | null
    sharpe_retention_test: number | null
  }
  stability: {
    n_trials: number
    spearman_train_validation: number | null
    pct_profitable_train: number | null
    pct_profitable_validation: number | null
    neighbor_stability: number | null
    selected_train_rank: number | null
  }
  equity: { train: EquityXY[]; validation: EquityXY[]; test: EquityXY[] | null }
  holdout_reuse_count: number
  warnings: string[]
  assumptions: string[]
}

export interface WalkForwardFold {
  index: number
  train: Window
  test: Window
  selected_params: Record<string, number> | null
  train_metrics: SegmentMetrics | null
  test_metrics: SegmentMetrics | null
  eligible_candidates: number
  start_equity: number
  end_equity: number
  skipped: boolean
}

export interface WalkForwardResult {
  kind: 'walk_forward'
  dataset: ResearchDataset
  region: Window
  holdout: Window
  config: {
    mode: WalkForwardMode
    folds: number
    initial_train_pct: number
    test_window_bars: number
    initial_train_bars: number
  }
  grid: GridInfo
  objective: ObjectiveId
  folds: WalkForwardFold[]
  oos: { equity: EquityXY[]; metrics: SegmentMetrics }
  aggregate: {
    mean_train_sharpe: number | null
    mean_test_sharpe: number | null
    profitable_folds: number
    total_folds: number
    walk_forward_efficiency: number | null
    distinct_param_sets: number
    param_ranges: Record<string, { min: number; max: number }>
  }
  warnings: string[]
  assumptions: string[]
}

export type ResearchResult = OptimizeResult | WalkForwardResult

export interface Job {
  id: string
  kind: ResearchKind
  status: JobStatus
  created_at: string
  started_at: string | null
  finished_at: string | null
  progress: JobProgress
  estimate: { combinations: number; evaluations: number }
  request?: ResearchRequest
  error: { code: string; message: string } | null
  result: ResearchResult | null
}

export type JobSummary = Omit<Job, 'request' | 'result'>

/* ---------- Research reports (contract v1.5) ---------- */

export interface ReportHeadline {
  /** Selected params (optimize) or the single param set when all folds agreed; null otherwise. */
  params: Record<string, number> | null
  test_sharpe: number | null
  test_return_pct: number | null
  holdout_reuse_count: number | null
  profitable_folds: number | null
  total_folds: number | null
  mean_test_sharpe: number | null
}

export interface ReportSummary {
  id: string
  kind: ResearchKind
  created_at: string
  symbol: string
  timeframe: Timeframe
  strategy_id: string
  objective: ObjectiveId | string
  data_first: string
  data_last: string
  headline: ReportHeadline
  warnings: number
}

/* ---------- Paper trading, historical replay (contract v1.4) ---------- */

export interface PaperConfig {
  symbol: string
  timeframe: Timeframe
  start: string
  initial_balance: number
  leverage: number
  spread: number
  slippage: number
  commission_per_lot: number
  stop_out_level_pct: number
}

/** `t` = open time of the last revealed candle. */
export interface PaperCursor {
  t: number
  time: string
  index_in_session: number
  candles_replayed: number
  has_next: boolean
}

export interface PaperAccount {
  balance: number
  equity: number
  floating_pnl: number
  realized_pnl: number
  used_margin: number
  free_margin: number
  margin_level_pct: number | null
  margin_call: boolean
  adjustments: number
}

export type PaperOrderStatus = 'pending' | 'filled' | 'rejected' | 'cancelled'

export interface PaperOrder {
  id: number
  type: 'market' | 'close'
  side: 'buy' | 'sell'
  lots: number
  stop_loss: number | null
  take_profit: number | null
  position_id: number | null
  status: PaperOrderStatus
  reason: string | null
  submitted_t: number
  filled_t: number | null
  fill_price: number | null
}

export interface PaperPosition {
  id: number
  side: 'long' | 'short'
  lots: number
  qty_oz: number
  entry_t: number
  entry_price: number
  stop_loss: number | null
  take_profit: number | null
  margin: number
  mark_price: number
  floating_pnl: number
  pending_close: boolean
}

export type PaperExitReason = 'manual' | 'stop_loss' | 'take_profit' | 'stop_out' | 'session_end'

export interface PaperTrade {
  id: number
  position_id: number
  symbol: string
  side: 'long' | 'short'
  lots: number
  qty_oz: number
  entry_t: number
  entry_price: number
  exit_t: number
  exit_price: number
  stop_loss: number | null
  take_profit: number | null
  gross_pnl: number
  costs: { commission: number; spread: number; slippage: number; total: number }
  net_pnl: number
  exit_reason: PaperExitReason
  notes: string
}

export type PaperEventType =
  | 'order_filled'
  | 'order_rejected'
  | 'order_cancelled'
  | 'position_closed'
  | 'stop_out'
  | 'adjustment'
  | 'margin_call'
  | 'session_finished'
  | 'session_blown'

export interface PaperEvent {
  seq: number
  t: number
  type: PaperEventType
  message: string
  order_id: number | null
  position_id: number | null
  trade_id: number | null
}

export interface PaperSummary {
  total_trades: number
  winning_trades: number
  losing_trades: number
  win_rate_pct: number | null
  net_profit_usd: number
  realized_pnl: number
  profit_factor: number | null
  avg_trade_usd: number | null
  largest_win_usd: number | null
  largest_loss_usd: number | null
  total_costs_usd: number
  max_drawdown_pct: number | null
  max_drawdown_usd: number | null
  equity: number
  candles_replayed: number
}

export type PaperStatus = 'active' | 'finished' | 'blown'

export interface PaperSession {
  id: string
  name: string
  status: PaperStatus
  created_at: string
  updated_at: string
  config: PaperConfig
  cursor: PaperCursor
  account: PaperAccount
  positions: PaperPosition[]
  pending_orders: PaperOrder[]
  summary: PaperSummary
}

export interface PaperSessionSummary {
  id: string
  name: string
  status: PaperStatus
  created_at: string
  updated_at: string
  config: PaperConfig
  cursor: PaperCursor
  equity: number
}

export interface PaperCreateRequest {
  name?: string
  timeframe?: Timeframe
  start: string
  initial_balance?: number
  leverage?: number
  spread?: number
  slippage?: number
  commission_per_lot?: number
  stop_out_level_pct?: number
}

export interface PaperOrderRequest {
  side: 'buy' | 'sell'
  lots: number
  stop_loss?: number | null
  take_profit?: number | null
}

export interface PaperEquityPoint {
  t: number
  balance: number
  equity: number
}
