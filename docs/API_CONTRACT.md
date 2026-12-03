# GoldQuant Lab — API Contract v1.2

Owner: Lead Architect. Changes require Lead approval and a version note at the bottom.

- Base URL (dev): `http://127.0.0.1:8000`
- Prefix: `/api/v1`
- Format: JSON, UTF-8
- **All timestamps are UTC.** Candle times are **Unix epoch seconds (integer) of the candle OPEN**.
  ISO-8601 strings in metadata always end in `Z`.
- Prices are **BID** prices in USD per troy ounce, as floats rounded to 3 decimals.
- The frontend dev server proxies `/api` → `http://127.0.0.1:8000`, so the frontend calls relative URLs (`/api/v1/...`).
- CORS: backend allows `http://localhost:5173` and `http://127.0.0.1:5173`, methods `GET` and `POST`.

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

Codes: `INVALID_SYMBOL` (404), `INVALID_TIMEFRAME` (400), `INVALID_RANGE` (400), `NO_DATA` (404 — dataset not ingested yet), `INVALID_STRATEGY` (400), `INVALID_PARAMS` (400), `INSUFFICIENT_DATA` (400), `INTERNAL` (500).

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

## Versioning
- v1.0 (2026-12-03): initial contract.
- v1.1 (2026-12-03): backtesting — `GET /api/v1/strategies`, `POST /api/v1/backtests`; error codes `INVALID_STRATEGY`, `INVALID_PARAMS`, `INSUFFICIENT_DATA`; CORS allows POST. Methodology in `docs/BACKTESTING.md`.
- v1.2 (2026-12-03): audit fixes — `sizing.max_leverage`, `metrics.capped_entries`, `metrics.stopped_out`, `exit_reason: stop_out`; Sharpe null once equity ≤ 0. Additive, backward-compatible.
