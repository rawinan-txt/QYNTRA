# GoldQuant Lab — API Contract v1

Owner: Lead Architect. Changes require Lead approval and a version note at the bottom.

- Base URL (dev): `http://127.0.0.1:8000`
- Prefix: `/api/v1`
- Format: JSON, UTF-8
- **All timestamps are UTC.** Candle times are **Unix epoch seconds (integer) of the candle OPEN**.
  ISO-8601 strings in metadata always end in `Z`.
- Prices are **BID** prices in USD per troy ounce, as floats rounded to 3 decimals.
- The frontend dev server proxies `/api` → `http://127.0.0.1:8000`, so the frontend calls relative URLs (`/api/v1/...`).
- CORS: backend allows `http://localhost:5173` and `http://127.0.0.1:5173`.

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

Codes: `INVALID_SYMBOL` (404), `INVALID_TIMEFRAME` (400), `INVALID_RANGE` (400), `NO_DATA` (404 — dataset not ingested yet), `INTERNAL` (500).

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

## Versioning
- v1.0 (2026-12-03): initial contract.
