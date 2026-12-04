# GoldQuant Lab — Architecture

A zero-budget XAU/USD quantitative research and **historical paper trading** platform. Nothing in this system places real orders.

## Principles
1. **Real data only.** No fabricated or synthetic market data in the app. Test fixtures may use small hand-written candles, and they stay inside `tests/`.
2. **UTC everywhere.** Data is stored, computed and transported in UTC. Local-time display is a presentation concern only.
3. **Validated at ingestion.** Raw downloads are decoded, validated and cleaned before they reach storage. Validation stats are persisted and exposed through the API.
4. **Provenance travels with the data.** Provider, feed, retrieval time and license note are stored with the dataset and shown in the UI.
5. **No redistribution.** Downloaded market data lives in `backend/data/` (gitignored). It is never committed or served to third parties.
6. **Contract-first.** `docs/API_CONTRACT.md` is the single source of truth between frontend and backend.
7. **Minimal dependencies.**

## System overview

```
            Dukascopy datafeed (free, HTTPS, .bi5 LZMA candles)
                         │
                         ▼
 ┌──────────────── backend/ (Python 3.13, FastAPI) ─────────────────┐
 │ ingestion/   downloader (retry, throttle, cache raw files)       │
 │              decoder    (bi5 → rows)                             │
 │              validate   (OHLC consistency, dupes, flat bars,     │
 │                          outliers) → ValidationReport            │
 │ storage/     Parquet store: data/parquet/XAUUSD/H1.parquet       │
 │              + data/parquet/XAUUSD/meta.json (provenance, stats) │
 │ market/      resample (H1 → H4, D1), query service               │
 │ api/         FastAPI routers (/api/v1/...)                       │
 │ backtest/   indicators, strategies, bar-by-bar engine, metrics   │
 │ research/   grid search, splits, walk-forward, job worker,       │
 │             reports (HTML/Markdown from saved results)          │
 │ paper/      replay cursor, virtual broker, SQLite (data/paper)    │
 └──────────────────────────────┬───────────────────────────────────┘
                                │ JSON over HTTP (contract v1.5)
                                ▼
 ┌──────────────── frontend/ (React + TS + Vite + Tailwind) ────────┐
 │ api/        typed client mirroring the contract                  │
 │ features/chart/  Lightweight Charts candlestick, crosshair legend│
 │ app/        navigation contract (5 workspaces, intents, no-leak) │
 │ components/ ui primitives (design system), shell: sidebar, drawer│
 │ features/   overview, terminal, backtest, research, paper, library│
 └──────────────────────────────────────────────────────────────────┘
```

## Data pipeline
1. **Download.** Dukascopy hourly BID candle files, one per month:
   `https://datafeed.dukascopy.com/datafeed/XAUUSD/{YYYY}/{MM0}/BID_candles_hour_1.bi5` (`MM0` is the 0-based month, `00` = January).
   For the current, unfinished month, per-day minute files (`{YYYY}/{MM0}/{DD}/BID_candles_min_1.bi5`) are aggregated to H1.
   Raw files are cached in `backend/data/raw/`, and requests are throttled with retry and backoff (the feed rate-limits aggressively).
2. **Decode.** LZMA → 24-byte big-endian records `(uint32 sec_offset, uint32 open, uint32 close, uint32 low, uint32 high, float32 volume)`. Prices are divided by the instrument point scale (XAUUSD = 1000).
3. **Validate.** Drop non-trading flat bars (O=H=L=C with zero volume), reject `high < max(o,c)` or `low > min(o,c)`, non-positive prices, duplicate timestamps, and flag extreme bar-to-bar jumps. Counts go into the ValidationReport.
4. **Store.** Parquet (pyarrow): columns `ts` (int64 epoch s UTC), `open, high, low, close, volume` (float64). A sidecar `meta.json` holds provenance plus validation.
5. **Serve.** H1 is read from Parquet, and H4/D1 are resampled on load and cached in memory.

## Extensibility for backtesting and paper trading
- `market.service.MarketDataService` is the only read path for candles. The API, the backtester and the paper broker all use it.
- Candles are plain columnar data (`ts`, OHLCV), ready for vectorized backtests.
- Backtesting (v1.2, see `docs/BACKTESTING.md`): `GET /api/v1/strategies`, `POST /api/v1/backtests`. Research (v1.3, see `docs/RESEARCH.md`): `/api/v1/research/config`, `/api/v1/research/jobs[/{id}]` (local single-thread job worker). Paper trading (v1.4, see `docs/PAPER_TRADING.md`): `/api/v1/paper/*`. It replays historical bars with a server-enforced cursor and a client-driven clock, so there is no live execution path. State lives in local SQLite (`backend/data/paper/paper.db`, gitignored). Planned: `GET /api/v1/backtests/{id}`.

## Repository layout & ownership
| Path | Owner |
|------|-------|
| `ARCHITECTURE.md`, `TASKS.md`, `PROGRESS.md`, `NEXT_STEPS.md`, `docs/`, root config | Lead Architect |
| `backend/**` | Data Engineer |
| `frontend/**` | Frontend Engineer |

Agents never edit files outside their ownership. Contract changes go through the Lead.

## Tech stack
- Backend: Python 3.13 (uv-managed), FastAPI, uvicorn, pandas, pyarrow, pytest. HTTP via stdlib `urllib`.
- Frontend: React 19, TypeScript, Vite, Tailwind CSS v4, `lightweight-charts` v5, Vitest.
- Ports: backend `8000`, frontend `5173`.
