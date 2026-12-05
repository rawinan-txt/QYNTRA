# QYNTRA — API Contract v1.5.1

Owner: Lead Architect. Changes require Lead approval and a version note at the bottom.

- Base URL (dev): `http://127.0.0.1:8000`
- Prefix: `/api/v1`
- Format: JSON, UTF-8
- **All timestamps are UTC.** Candle times are **Unix epoch seconds (integer) of the candle OPEN**.
  ISO-8601 strings in metadata always end in `Z`.
- Prices are **BID** prices in USD per troy ounce, as floats rounded to 3 decimals.
- The frontend dev server proxies `/api` → `http://127.0.0.1:8000`, so the frontend calls relative URLs (`/api/v1/...`).
- CORS: backend allows `http://localhost:5173` and `http://127.0.0.1:5173`, methods `GET`, `POST`, `PATCH` and `DELETE`.

## Timeframes

| Code | Meaning | Construction |
|------|---------|--------------|
| `H1` | 1 hour  | Dukascopy hourly BID candles (validated) |
| `H4` | 4 hours | Resampled from H1, buckets aligned to 00/04/08/12/16/20 UTC |
| `D1` | 1 day   | Resampled from H1, buckets aligned to 00:00 UTC |

Resampling: open = first open, high = max high, low = min low, close = last close, volume = sum. Empty buckets are omitted (no synthetic candles).

## Error shape (all non-2xx)

```json
{ "error": { "code": "INVALID_TIMEFRAME", "message": "Timeframe 'M5' is not supported. Use one of: H1, H4, D1" } }
```

Codes: `INVALID_SYMBOL` (404), `INVALID_TIMEFRAME` (400), `INVALID_RANGE` (400), `NO_DATA` (404 — dataset not ingested yet), `INVALID_STRATEGY` (400), `INVALID_PARAMS` (400), `INSUFFICIENT_DATA` (400), `GRID_TOO_LARGE` (400), `RESEARCH_BUSY` (409), `JOB_NOT_FOUND` (404), paper codes (see Paper trading), `INTERNAL` (500). Job-level (inside `job.error`): `BUDGET_EXCEEDED`, `INTERNAL`.

## Endpoints

### `GET /api/v1/health`
```json
{ "status": "ok", "version": "0.1.0", "time": "2026-12-03T14:00:00Z" }
```

### `GET /api/v1/instruments`
```json
{
  "instruments": [
    {
      "symbol": "XAUUSD",
      "name": "Gold Spot / U.S. Dollar",
      "price_precision": 2,
      "timeframes": ["H1", "H4", "D1"],
      "available": true
    }
  ]
}
```
`available` is false if no data has been ingested.

### `GET /api/v1/datasets/{symbol}`
Coverage and provenance of the locally stored dataset.
```json
{
  "symbol": "XAUUSD",
  "price_side": "bid",
  "timezone": "UTC",
  "source": {
    "provider": "Dukascopy",
    "feed": "Dukascopy historical datafeed (BID hourly candles)",
    "url": "https://www.dukascopy.com/swiss/english/marketwatch/historical/",
    "license_note": "Data downloaded for personal research only. Not redistributed. Subject to Dukascopy terms."
  },
  "retrieved_at": "2026-12-03T13:55:12Z",
  "timeframes": {
    "H1": { "count": 18000, "first": "2023-01-02T23:00:00Z", "last": "2026-12-03T12:00:00Z" },
    "H4": { "count": 4700,  "first": "2023-01-02T20:00:00Z", "last": "2026-12-03T12:00:00Z" },
    "D1": { "count": 1000,  "first": "2023-01-02T00:00:00Z", "last": "2026-12-03T00:00:00Z" }
  },
  "validation": {
    "checked_at": "2026-12-03T13:55:12Z",
    "rows_raw": 26000,
    "rows_dropped": 8000,
    "issues": { "non_trading_flat_bars": 7990, "ohlc_inconsistent": 0, "duplicates": 0, "non_positive_price": 0, "outlier_jumps": 0 }
  }
}
```
Errors: `INVALID_SYMBOL`, `NO_DATA`.

### `GET /api/v1/ohlc`
Query params:

| Param | Required | Default | Notes |
|-------|----------|---------|-------|
| `symbol` | yes | — | `XAUUSD` |
| `timeframe` | yes | — | `H1` \| `H4` \| `D1` |
| `start` | no | — | ISO-8601 UTC or epoch seconds, inclusive (candle open time ≥ start) |
| `end` | no | — | ISO-8601 UTC or epoch seconds, inclusive (candle open time ≤ end) |
| `limit` | no | 5000 | 1..20000. When more rows match, the **most recent** `limit` rows are returned |

Response (candles sorted ascending by `t`, strictly increasing, no duplicates):
```json
{
  "symbol": "XAUUSD",
  "timeframe": "H1",
  "price_side": "bid",
  "timezone": "UTC",
  "source": { "provider": "Dukascopy", "retrieved_at": "2026-12-03T13:55:12Z" },
  "count": 2,
  "truncated": false,
  "candles": [
    { "t": 1764763200, "o": 4201.115, "h": 4210.5, "l": 4198.02, "c": 4207.3, "v": 1234.56 },
    { "t": 1764766800, "o": 4207.3,   "h": 4215.0, "l": 4203.9,  "c": 4212.1, "v": 987.1 }
  ]
}
```
`truncated` is true when `limit` cut off older rows.
Errors: `INVALID_SYMBOL`, `INVALID_TIMEFRAME`, `INVALID_RANGE` (start > end, unparseable, limit out of bounds), `NO_DATA`.

## Backtesting (v1.1)

Rules, formulas and assumptions: **`docs/BACKTESTING.md`** (normative). Backtests are synchronous, deterministic, run on the locally stored BID dataset, and are **not persisted** (no `GET /backtests/{id}` yet).

### `GET /api/v1/strategies`
```json
{
  "strategies": [
    {
      "id": "ema_cross",
      "name": "EMA Crossover",
      "description": "Long when the fast EMA crosses above the slow EMA, short when it crosses below.",
      "params": [
        { "name": "fast", "label": "Fast EMA", "type": "int", "default": 20, "min": 2, "max": 500, "step": 1 },
        { "name": "slow", "label": "Slow EMA", "type": "int", "default": 50, "min": 3, "max": 1000, "step": 1 }
      ],
      "constraints": ["fast < slow"]
    },
    {
      "id": "rsi_reversion",
      "name": "RSI Mean Reversion",
      "description": "Long when RSI drops below oversold, short above overbought; exit when RSI crosses back to the exit level.",
      "params": [
        { "name": "period", "label": "RSI period", "type": "int", "default": 14, "min": 2, "max": 200, "step": 1 },
        { "name": "oversold", "label": "Oversold", "type": "float", "default": 30, "min": 1, "max": 49, "step": 1 },
        { "name": "overbought", "label": "Overbought", "type": "float", "default": 70, "min": 51, "max": 99, "step": 1 },
        { "name": "exit_level", "label": "Exit level", "type": "float", "default": 50, "min": 1, "max": 99, "step": 1 }
      ],
      "constraints": ["oversold < exit_level < overbought"]
    }
  ]
}
```
`type` is `"int"` or `"float"`. Order of `strategies` and `params` is stable.

### `POST /api/v1/backtests`
Request body (every field except `strategy.id` is optional; defaults shown):
```json
{
  "symbol": "XAUUSD",
  "timeframe": "H4",
  "start": null,
  "end": null,
  "strategy": { "id": "ema_cross", "params": { "fast": 20, "slow": 50 } },
  "direction": "both",
  "initial_capital": 10000,
  "sizing": { "mode": "fixed_lots", "lots": 0.10, "risk_percent": 1.0, "percent": 100, "max_leverage": 100 },
  "costs": { "spread": 0.30, "slippage": 0.10, "commission_per_lot": 3.50 },
  "risk": { "stop_loss": null, "take_profit": null }
}
```
| Field | Rules |
|-------|-------|
| `symbol` | `XAUUSD` (else `INVALID_SYMBOL`) |
| `timeframe` | `H1` \| `H4` \| `D1` (else `INVALID_TIMEFRAME`) |
| `start`, `end` | ISO-8601 UTC or epoch seconds (int or numeric string), inclusive on candle open time; `start > end` → `INVALID_RANGE` |
| `strategy.id` | from `/strategies` (else `INVALID_STRATEGY`). Missing params take defaults; unknown param names, out-of-range values or violated constraints → `INVALID_PARAMS`. `int` params must be whole numbers |
| `direction` | `both` \| `long_only` \| `short_only` |
| `initial_capital` | 100 .. 100,000,000 USD |
| `sizing.mode` | `fixed_lots` (uses `lots`, 0.01..100) \| `risk_percent` (uses `risk_percent`, 0.01..100; **requires `risk.stop_loss`**) \| `percent_equity` (uses `percent`, 1..1000). Fields of other modes are ignored |
| `sizing.max_leverage` | 1..500 (v1.2). Orders are capped to this notional ÷ equity and to 100 lots; see `metrics.capped_entries` |
| `costs.*` | each ≥ 0; `spread`, `slippage` ≤ 50 USD/oz; `commission_per_lot` ≤ 1000 USD |
| `risk.stop_loss`, `risk.take_profit` | null or > 0 and ≤ 10,000 (USD per oz distance from entry fill) |
Any malformed body or field-rule violation not covered above → `INVALID_PARAMS` (400). Fewer than `max(warm-up + 2, 3)` candles in range → `INSUFFICIENT_DATA` (400). No dataset → `NO_DATA`.

Response 200:
```json
{
  "id": "bt_1f3a9c2e",
  "created_at": "2026-12-03T15:00:00Z",
  "config": { "...": "the fully-resolved request (all defaults filled in, params resolved, start/end as ISO Z or null)" },
  "data": {
    "symbol": "XAUUSD", "timeframe": "H4", "price_side": "bid",
    "source": { "provider": "Dukascopy", "retrieved_at": "2026-12-03T13:55:12Z" },
    "bars": 5994, "first": "2023-01-02T20:00:00Z", "last": "2026-09-30T20:00:00Z"
  },
  "metrics": {
    "initial_capital": 10000.0, "final_equity": 11234.56, "net_profit_usd": 1234.56,
    "total_return_pct": 12.3456, "cagr_pct": 3.1, "sharpe_ratio": 0.82,
    "max_drawdown_pct": -8.25, "max_drawdown_usd": 912.4,
    "total_trades": 42, "winning_trades": 18, "losing_trades": 24,
    "win_rate_pct": 42.86, "profit_factor": 1.35,
    "avg_trade_usd": 29.39, "avg_win_usd": 210.1, "avg_loss_usd": -106.2,
    "largest_win_usd": 640.0, "largest_loss_usd": -300.5,
    "total_commission_usd": 29.4, "exposure_pct": 61.2, "skipped_entries": 0,
    "capped_entries": 0, "stopped_out": false
  },
  "equity": [ { "t": 1672689600, "equity": 10000.0, "drawdown_pct": 0.0 } ],
  "trades": [
    {
      "id": 1, "side": "long", "lots": 0.1, "qty_oz": 10.0,
      "signal_t": 1673000000, "entry_t": 1673014400, "entry_price": 1874.4,
      "exit_t": 1673300000, "exit_price": 1890.1, "exit_reason": "signal",
      "stop_loss": null, "take_profit": null,
      "gross_pnl": 157.0, "commission": 0.7, "net_pnl": 156.3, "return_pct": 1.563, "bars_held": 8
    }
  ],
  "assumptions": [
    "BID candles; ASK modelled as BID + constant spread (0.30 USD/oz).",
    "Signals evaluated on candle close; orders fill at the next candle open.",
    "If SL and TP are both touched in one candle, SL is assumed to fill first.",
    "1 lot = 100 oz. No swap, financing, margin or liquidity limits.",
    "Historical simulation only. Past performance does not guarantee future results."
  ]
}
```
- `equity`: one point per candle in range, ascending `t` (candle open time); equity is marked at that candle's **close**. Money rounded to 2 decimals, `drawdown_pct` to 4.
- `trades`: ascending by `entry_t`. Times are candle open epoch seconds: `signal_t` = the candle whose close produced the signal (null for none); `entry_t` / `exit_t` = the candle in which the fill happened. Prices are cost-inclusive fill prices (3 decimals). `side` ∈ `long|short`. `exit_reason` ∈ `signal|stop_loss|take_profit|end_of_data|stop_out` (`stop_out` added v1.2). `stop_loss` / `take_profit` = absolute price levels or null. `return_pct = net_pnl / equity_at_entry × 100`.
- `metrics`: ratios are null when undefined (see BACKTESTING.md §8; `sharpe_ratio` is null whenever equity touched 0). `stopped_out` (bool) and `capped_entries` (int) added v1.2. `max_drawdown_pct` ≤ 0. `largest_loss_usd` / `avg_loss_usd` ≤ 0 (null if no losers).
- `assumptions`: human-readable strings the UI must display, generated from the actual config values.
- `id`: opaque string, unique per run.

## Research (v1.3)

Rules: **`docs/RESEARCH.md`** (normative). Research runs as **background jobs** in a single local worker thread (one job at a time). Poll for progress. Results stay in memory (last 10 jobs) and are written to `backend/data/research/` (local, gitignored).

### `GET /api/v1/research/config`
Limits, objectives and default grids for building the UI.
```json
{
  "objectives": [
    { "id": "sharpe", "label": "Sharpe ratio" },
    { "id": "total_return", "label": "Total return %" },
    { "id": "profit_factor", "label": "Profit factor" },
    { "id": "return_over_drawdown", "label": "Return / max drawdown" }
  ],
  "limits": { "max_combinations": 1000, "max_raw_combinations": 100000, "max_walk_forward_evaluations": 5000,
              "max_time_budget_s": 600, "min_segment_bars": 50, "max_folds": 12, "min_folds": 2 },
  "defaults": {
    "objective": "sharpe", "min_trades": 10, "max_combinations": 300, "time_budget_s": 120, "finalists": 10,
    "split": { "train_pct": 60, "validation_pct": 20, "test_pct": 20 },
    "walk_forward": { "mode": "rolling", "folds": 5, "initial_train_pct": 50 }
  },
  "default_grids": {
    "ema_cross": { "fast": { "start": 5, "stop": 50, "step": 5 }, "slow": { "start": 20, "stop": 200, "step": 20 } },
    "rsi_reversion": { "period": { "start": 7, "stop": 21, "step": 7 }, "oversold": { "start": 20, "stop": 35, "step": 5 },
                       "overbought": { "start": 65, "stop": 80, "step": 5 }, "exit_level": { "start": 50, "stop": 50, "step": 1 } }
  }
}
```

### `POST /api/v1/research/jobs` → 202
```json
{
  "kind": "optimize",
  "symbol": "XAUUSD", "timeframe": "H4", "start": null, "end": null,
  "strategy_id": "ema_cross",
  "grid": { "fast": { "start": 5, "stop": 50, "step": 5 }, "slow": { "start": 20, "stop": 200, "step": 20 } },
  "objective": "sharpe", "min_trades": 10, "max_combinations": 300, "time_budget_s": 120, "finalists": 10,
  "split": { "train_pct": 60, "validation_pct": 20, "test_pct": 20 },
  "walk_forward": { "mode": "rolling", "folds": 5, "initial_train_pct": 50 },
  "base": {
    "direction": "both", "initial_capital": 10000,
    "sizing": { "mode": "fixed_lots", "lots": 0.10, "risk_percent": 1.0, "percent": 100, "max_leverage": 100 },
    "costs": { "spread": 0.30, "slippage": 0.10, "commission_per_lot": 3.50 },
    "risk": { "stop_loss": null, "take_profit": null }
  }
}
```
- `kind`: `optimize` | `walk_forward`. Everything except `kind` and `strategy_id` is optional (defaults from `/research/config`; `grid` defaults to that strategy's default grid; a param missing from a given grid is fixed at its default). `base` follows the `POST /backtests` field rules. `walk_forward` is ignored for `optimize`. For `walk_forward`, `split.test_pct` sets the excluded holdout, and `split.train_pct` / `validation_pct` / `finalists` are ignored.
- Validation runs synchronously **before** the job is queued. It returns `INVALID_PARAMS`, `INVALID_STRATEGY`, `INVALID_SYMBOL`, `INVALID_TIMEFRAME`, `INVALID_RANGE`, `NO_DATA`, `INSUFFICIENT_DATA`, `GRID_TOO_LARGE` (400), or `RESEARCH_BUSY` (409) if a job is queued or running.
- Response: `{ "job": Job }` (status `queued` or `running`).

### `GET /api/v1/research/jobs` → `{ "jobs": [JobSummary] }` (most recent first; `result` omitted)
### `GET /api/v1/research/jobs/{id}` → `{ "job": Job }` · unknown id → `JOB_NOT_FOUND` (404)
### `DELETE /api/v1/research/jobs/{id}` → `{ "job": Job }`. Cancels a queued or running job (status becomes `cancelled` within one evaluation). A no-op for finished jobs. Unknown → `JOB_NOT_FOUND`.

**Job**
```json
{
  "id": "rj_5c1e2a90", "kind": "optimize", "status": "running",
  "created_at": "2026-12-03T17:00:00Z", "started_at": "2026-12-03T17:00:00Z", "finished_at": null,
  "progress": { "phase": "train", "done": 120, "total": 194, "elapsed_s": 6.2 },
  "estimate": { "combinations": 97, "evaluations": 194 },
  "request": { "...": "fully resolved request" },
  "error": null,
  "result": null
}
```
`status` ∈ `queued|running|completed|failed|cancelled`. `phase` (optimize) ∈ `train|validation|test|done`. Walk-forward phases are `fold 1/5 train`, `fold 1/5 test`, …, `done`. On failure, `error = { "code": "BUDGET_EXCEEDED" | "INTERNAL" | ..., "message": "..." }`. JobSummary = Job without `request` and `result`.

**SegmentMetrics** (used everywhere below)
```json
{ "bars": 3596, "first": "2023-01-02T20:00:00Z", "last": "2025-03-14T16:00:00Z",
  "final_equity": 11250.4, "total_return_pct": 12.504, "annual_return_pct": 5.77, "sharpe_ratio": 0.61,
  "max_drawdown_pct": -18.2, "total_trades": 64, "win_rate_pct": 34.38, "profit_factor": 1.21,
  "exposure_pct": 96.1, "stopped_out": false }
```
Window: `{ "start_index": 0, "end_index": 3596, "bars": 3596, "first": "...Z", "last": "...Z", "underlying_change_pct": 41.2 }` (end_index exclusive). `underlying_change_pct` = the underlying's own BID move over the window (first open → last close), a buy-and-hold benchmark for context.

**Optimize result** (`job.result` when `kind = optimize` and `status = completed`)
```json
{
  "kind": "optimize",
  "dataset": { "symbol": "XAUUSD", "timeframe": "H4", "price_side": "bid", "provider": "Dukascopy", "retrieved_at": "...Z",
               "bars": 5994, "first": "...Z", "last": "...Z", "fingerprint": "9f2c4e1a7b3d5e60", "code_version": "0.1.0" },
  "split": { "train": Window, "validation": Window, "test": Window, "max_warmup_bars": 200 },
  "grid": { "params": ["fast", "slow"], "values": { "fast": [5, 10], "slow": [20, 40] },
            "raw_combinations": 100, "valid_combinations": 97, "invalid_skipped": 3 },
  "objective": "sharpe",
  "candidates": [
    { "params": { "fast": 10, "slow": 60 }, "train": SegmentMetrics, "validation": SegmentMetrics,
      "train_score": 0.91, "validation_score": 0.42, "train_eligible": true, "validation_eligible": true,
      "train_rank": 1, "finalist": true, "selected": true }
  ],
  "selected": { "params": { "fast": 10, "slow": 60 }, "train_rank": 1,
                "strategy": { "id": "ema_cross", "params": { "fast": 10, "slow": 60 } } },
  "comparison": { "train": SegmentMetrics, "validation": SegmentMetrics, "test": SegmentMetrics },
  "degradation": { "sharpe_val_minus_train": -0.49, "sharpe_test_minus_train": -0.7, "annual_return_val_minus_train": -3.1,
                   "annual_return_test_minus_train": -6.2, "max_dd_test_minus_train": -4.4, "sharpe_retention_test": 0.23 },
  "stability": { "n_trials": 97, "spearman_train_validation": 0.12, "pct_profitable_train": 41.2,
                 "pct_profitable_validation": 30.9, "neighbor_stability": 0.64, "selected_train_rank": 1 },
  "equity": { "train": [ { "t": 1672689600, "equity": 10000.0 } ], "validation": [], "test": [] },
  "holdout_reuse_count": 0,
  "warnings": ["..."],
  "assumptions": ["..."]
}
```
- `candidates`: **all** valid combinations, sorted by `train_rank` (train-ineligible ones last, `train_rank: null`, then lexicographic). Scores and metrics are null where undefined. `validation` is always present (diagnostic). Test metrics exist **only** for the selected configuration (`comparison.test`).
- `selected` is null when no finalist passed validation. Then `comparison.test` and `equity.test` are null, and `degradation` fields involving test are null.
- `equity`: the selected configuration's per-segment curves (one point per bar; each segment starts at `initial_capital`).
- Rounding: money 2 dp, percentages 4 dp, ratios 3 dp.

**Walk-forward result** (`kind = walk_forward`)
```json
{
  "kind": "walk_forward",
  "dataset": { "...": "as above" },
  "region": Window, "holdout": Window,
  "config": { "mode": "rolling", "folds": 5, "initial_train_pct": 50, "test_window_bars": 479, "initial_train_bars": 2398 },
  "grid": { "...": "as above" },
  "objective": "sharpe",
  "folds": [
    { "index": 0, "train": Window, "test": Window, "selected_params": { "fast": 10, "slow": 60 },
      "train_metrics": SegmentMetrics, "test_metrics": SegmentMetrics, "eligible_candidates": 80,
      "start_equity": 10000.0, "end_equity": 10420.5, "skipped": false }
  ],
  "oos": { "equity": [ { "t": 1700000000, "equity": 10000.0 } ], "metrics": SegmentMetrics },
  "aggregate": { "mean_train_sharpe": 0.8, "mean_test_sharpe": 0.1, "profitable_folds": 2, "total_folds": 5,
                 "walk_forward_efficiency": 0.15, "distinct_param_sets": 4,
                 "param_ranges": { "fast": { "min": 5, "max": 20 }, "slow": { "min": 40, "max": 120 } } },
  "warnings": ["..."],
  "assumptions": ["..."]
}
```
- Folds are ordered by index. `selected_params`, `train_metrics` and `test_metrics` are null for a skipped fold (no eligible candidate). The stitched `oos.equity` covers all test windows contiguously.

## Research reports (v1.5)

Rules: `docs/REPORTS.md`. Reports are generated **on demand** from completed research results already saved in `backend/data/research/` (local, gitignored). Nothing is recomputed and no number is invented: every value comes from the saved result file. Report `id` = the research job id (`rj_` + 8 hex). Any other id shape → `REPORT_NOT_FOUND`.

### `GET /api/v1/research/reports` → `{ "reports": [ReportSummary] }` (most recent first)
```json
{ "id": "rj_184ee571", "kind": "optimize", "created_at": "2026-12-03T17:00:00Z",
  "symbol": "XAUUSD", "timeframe": "H4", "strategy_id": "ema_cross", "objective": "sharpe",
  "data_first": "2023-01-02T20:00:00Z", "data_last": "2026-09-30T20:00:00Z",
  "headline": { "params": { "fast": 15, "slow": 20 }, "test_sharpe": 1.083, "test_return_pct": 12.3,
                "holdout_reuse_count": 2, "profitable_folds": null, "total_folds": null, "mean_test_sharpe": null },
  "warnings": 2 }
```
- `optimize`: `headline.params` = selected params; `test_*` from `comparison.test`; fold fields null.
- `walk_forward`: `headline.params` = null when folds chose different params, else the single param set; `profitable_folds`, `total_folds`, `mean_test_sharpe` from `aggregate`; `test_*` and `holdout_reuse_count` null.
- Unreadable or malformed files are skipped (never a 500).

### `GET /api/v1/research/reports/{id}` → `{ "job": Job }`
The saved result as a **completed Job** (same shape as `GET /research/jobs/{id}`; `status = "completed"`, `progress.phase = "done"`, `started_at`/`finished_at`/`estimate` may be null). Lets the UI re-open past results after a restart with the existing result views.

### `GET /api/v1/research/reports/{id}/html` → `text/html`
A self-contained, print-ready HTML report (inline CSS and inline SVG charts; no scripts, no external fonts, assets or CDNs). Print → "Save as PDF" in the browser gives the PDF. `?download=1` adds `Content-Disposition: attachment; filename="qyntra-report-{id}.html"`.

### `GET /api/v1/research/reports/{id}/markdown` → `text/markdown; charset=utf-8`
The same report as Markdown (tables, no charts). `?download=1` → attachment `qyntra-report-{id}.md`.

Errors: `REPORT_NOT_FOUND` (404).

## Paper trading (v1.4)

Rules: **`docs/PAPER_TRADING.md`** (normative). All paper endpoints return **only revealed candles** (`t ≤ cursor_t`) and never data derived from future candles. Storage: local SQLite. No server-side clock: the client drives replay with `advance`.

### Objects
**SessionConfig**: `{ "symbol": "XAUUSD", "timeframe": "H1", "start": "2025-03-03T00:00:00Z", "initial_balance": 10000, "leverage": 100, "spread": 0.30, "slippage": 0.10, "commission_per_lot": 3.50, "stop_out_level_pct": 50 }`

**Cursor**: `{ "t": 1740960000, "time": "2025-03-02T23:00:00Z", "index_in_session": 0, "candles_replayed": 0, "has_next": true }`. `t` is the open time of the last revealed candle. `candles_replayed` counts candles revealed since the start. `has_next` says whether another candle exists (no future data is exposed).

**Account**: `{ "balance": 10000.0, "equity": 10000.0, "floating_pnl": 0.0, "realized_pnl": 0.0, "used_margin": 0.0, "free_margin": 10000.0, "margin_level_pct": null, "margin_call": false, "adjustments": 0.0 }`. Money 2 dp; `margin_level_pct` 2 dp or null.

**Order** (pending market order or close request): `{ "id": 7, "type": "market" | "close", "side": "buy" | "sell", "lots": 0.1, "stop_loss": null, "take_profit": null, "position_id": null, "status": "pending" | "filled" | "rejected" | "cancelled", "reason": null, "submitted_t": 1740960000, "filled_t": null, "fill_price": null }`. `submitted_t` = cursor `t` at submission. `reason` is set for rejects (`insufficient_margin`, `sl_tp_invalid_at_fill`, `position_closed`, `session_inactive`).

**Position**: `{ "id": 3, "side": "long" | "short", "lots": 0.1, "qty_oz": 10.0, "entry_t": 1740963600, "entry_price": 2861.45, "stop_loss": 2840.0, "take_profit": null, "margin": 286.15, "mark_price": 2866.1, "floating_pnl": 46.5, "pending_close": false }`

**Trade** (journal): `{ "id": 1, "position_id": 3, "symbol": "XAUUSD", "side": "long", "lots": 0.1, "qty_oz": 10.0, "entry_t": 0, "entry_price": 0, "exit_t": 0, "exit_price": 0, "stop_loss": null, "take_profit": null, "gross_pnl": 0, "costs": { "commission": 0.7, "spread": 3.0, "slippage": 2.0, "total": 5.7 }, "net_pnl": 0, "exit_reason": "manual" | "stop_loss" | "take_profit" | "stop_out" | "session_end", "notes": "" }`

**Event**: `{ "seq": 12, "t": 1740963600, "type": "order_filled" | "order_rejected" | "order_cancelled" | "position_closed" | "stop_out" | "adjustment" | "margin_call" | "session_finished" | "session_blown", "message": "Buy 0.10 filled at 2861.45", "order_id": 7, "position_id": 3, "trade_id": null }`

**Summary**: `{ "total_trades": 4, "winning_trades": 2, "losing_trades": 2, "win_rate_pct": 50.0, "net_profit_usd": 123.4, "realized_pnl": 120.0, "profit_factor": 1.6, "avg_trade_usd": 30.0, "largest_win_usd": 200.0, "largest_loss_usd": -90.0, "total_costs_usd": 22.8, "max_drawdown_pct": -3.2, "max_drawdown_usd": 330.0, "equity": 10123.4, "candles_replayed": 240 }`. Ratios are null when undefined.

**Session** (full state): `{ "id": "ps_3f9a2c1e", "name": "March practice", "status": "active" | "finished" | "blown", "created_at": "...Z", "updated_at": "...Z", "config": SessionConfig, "cursor": Cursor, "account": Account, "positions": [Position], "pending_orders": [Order], "summary": Summary }`. **SessionSummary** (lists) = `{ id, name, status, created_at, updated_at, config, cursor, equity }`.

### Endpoints (prefix `/api/v1/paper`)
| Method & path | Body / query | Response |
|---|---|---|
| `GET /sessions` | | `{ "sessions": [SessionSummary] }` (most recently updated first) |
| `POST /sessions` → 201 | `{ "name"?, "timeframe"?: "H1", "start": ISO\|epoch, "initial_balance"?, "leverage"?, "spread"?, "slippage"?, "commission_per_lot"?, "stop_out_level_pct"? }` | `{ "session": Session }` |
| `GET /sessions/{id}` | | `{ "session": Session }` |
| `DELETE /sessions/{id}` | | `{ "deleted": true }` |
| `GET /sessions/{id}/candles` | `limit` (1–5000, default 1000), `before_t`? | `{ "candles": [Candle], "cursor": Cursor }`: the most recent `limit` revealed candles (with `t < before_t` if given), ascending |
| `POST /sessions/{id}/advance` | `{ "steps"?: 1 }` (1–50) | `{ "candles": [Candle], "events": [Event], "session": Session }`: newly revealed candles and the events they caused |
| `POST /sessions/{id}/orders` → 201 | `{ "side": "buy"\|"sell", "lots": 0.1, "stop_loss"?: number\|null, "take_profit"?: number\|null }` | `{ "order": Order, "session": Session }` |
| `DELETE /sessions/{id}/orders/{order_id}` | | `{ "order": Order, "session": Session }` (pending only, else `INVALID_ORDER`) |
| `POST /sessions/{id}/positions/{pid}/close` → 201 | | `{ "order": Order, "session": Session }`: a close request filled at the next open |
| `PATCH /sessions/{id}/positions/{pid}` | `{ "stop_loss"?: number\|null, "take_profit"?: number\|null }` (only fields present change) | `{ "position": Position, "session": Session }` |
| `GET /sessions/{id}/trades` | | `{ "trades": [Trade] }` (exit order) |
| `PATCH /sessions/{id}/trades/{tid}` | `{ "notes": "..." }` (≤ 2000 chars) | `{ "trade": Trade }` |
| `GET /sessions/{id}/events` | `limit` (1–500, default 100) | `{ "events": [Event] }` (most recent first) |
| `GET /sessions/{id}/equity` | | `{ "points": [{ "t": 0, "balance": 0, "equity": 0 }] }`: one point per revealed candle since the start, plus the start point |
| `POST /sessions/{id}/finish` | | `{ "session": Session, "events": [Event] }` |
| `POST /sessions/{id}/reset` | | `{ "session": Session }` |

Errors: `SESSION_NOT_FOUND` / `ORDER_NOT_FOUND` / `POSITION_NOT_FOUND` / `TRADE_NOT_FOUND` (404). `SESSION_NOT_ACTIVE` (409: finished or blown; orders, advance and modify are refused). `END_OF_DATA` (409: advance with `has_next = false`). `LIMIT_REACHED` (409: > 50 sessions, > 20 positions or > 20 pending orders). `INVALID_ORDER` (400: lots, SL/TP side, non-pending cancel). `INVALID_PARAMS` (400: malformed body or field ranges). Plus `INVALID_TIMEFRAME`, `INVALID_RANGE` (start outside the data), `INSUFFICIENT_DATA` (< 50 history candles or none after start), `NO_DATA`. CORS adds `PATCH`.

## Versioning
- v1.0 (2026-12-03): initial contract.
- v1.1 (2026-12-03): backtesting — `GET /api/v1/strategies`, `POST /api/v1/backtests`; error codes `INVALID_STRATEGY`, `INVALID_PARAMS`, `INSUFFICIENT_DATA`; CORS allows POST. Methodology in `docs/BACKTESTING.md`.
- v1.2 (2026-12-03): audit fixes — `sizing.max_leverage`, `metrics.capped_entries`, `metrics.stopped_out`, `exit_reason: stop_out`; Sharpe null once equity ≤ 0. Additive, backward-compatible.
- v1.3 (2026-12-03): research — `GET /research/config`, `POST/GET /research/jobs`, `GET/DELETE /research/jobs/{id}`; error codes `GRID_TOO_LARGE`, `RESEARCH_BUSY`, `JOB_NOT_FOUND`, job error `BUDGET_EXCEEDED`. Methodology in `docs/RESEARCH.md`. CORS adds DELETE.
- v1.4 (2026-12-04): historical paper trading — `/api/v1/paper/*` (sessions, replay `advance`, orders, positions, trades/journal, events, equity, finish, reset); server-enforced replay cursor; CORS adds PATCH. Rules in `docs/PAPER_TRADING.md`.
- v1.5 (2026-12-04): research reports — `GET /research/reports`, `GET /research/reports/{id}`, `/{id}/html`, `/{id}/markdown`; error `REPORT_NOT_FOUND`. Generated from saved results only. Rules in `docs/REPORTS.md`.
- v1.5.1 (2026-12-05): rebrand to QYNTRA — report download filenames are now `qyntra-report-{id}.html|md` (was `goldquant-report-…`); OpenAPI title "QYNTRA API". No route, schema or payload changes.
