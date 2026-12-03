# Progress Log

## 2026-12-03 — Day 1
- Environment: Windows 11, Node 26.13 / npm 11.20, uv 0.13.9 (Python via uv), git 2.56.
- Git initialized (`main`).
- Architecture and API contract v1 defined.
- Dukascopy datafeed probed: hourly/minute `.bi5` candle files are reachable, but the feed **rate-limits heavily** (HTTP 503 and connection timeouts after a short burst). The downloader has to throttle and back off.
- Team: Data Engineer (Sonnet) → `backend/`, Frontend Engineer (Sonnet) → `frontend/`, Lead (Opus) → docs, review, integration.

### Day 1 milestone: real-data chart working
- Backend (Data Engineer): ingestion (throttled downloader, bi5 decoder, validation), Parquet store and provenance, H1→H4/D1 resampler, `MarketDataService`, FastAPI contract v1. 38 pytest tests pass.
- Frontend (Frontend Engineer): Vite/React/TS/Tailwind v4 dark terminal UI, lightweight-charts v5 candlesticks, H1/H4/D1, zoom/pan, crosshair OHLC legend (UTC), provenance status bar, loading/error/NO_DATA states. 16 Vitest tests pass; build and lint are clean.
- Dukascopy throttled heavily (503s and timeouts). The Lead stopped all ingestion, including a retry loop the agent had started, and stopped the Data Engineer agent. The Lead added `--offline` (cache-only rebuild) and cut retries to 4 attempts.
- Real dataset, rebuilt offline from 45 cached monthly files: **H1 22,166 / H4 5,994 / D1 1,167 candles, 2023-01-02 → 2026-09-30 UTC**. Validation dropped 10,690 closed-market flat bars; 0 other issues. Spot check: D1 2024-12-31 close $2,624.26 matches the known year-end gold price.
- End-to-end verified through the Vite proxy: all endpoints, error codes, UTC alignment, H4/D1 consistency with H1, and a desktop screenshot of the real chart.

## 2026-12-03 — Phase 2: Backtesting MVP
- Lead (Opus 5.5) wrote `docs/BACKTESTING.md` (normative quant rules) and API contract v1.1 before any code. Then two Sonnet 5.5 teammates worked in parallel with strict file ownership: Backend Quant Engineer → `backend/**`, Frontend Engineer → `frontend/**`.
- Backend: `goldquant.backtest` (SMA-seeded EMA, Wilder RSI, `ema_cross`, `rsi_reversion`, bar-by-bar engine, metrics), `GET /api/v1/strategies`, `POST /api/v1/backtests`. 86 pytest tests pass (48 new).
- Frontend: Backtesting Workspace (config panel built from `/strategies` with live validation, metrics cards, equity + drawdown chart, sortable trade table, assumptions + disclaimer, Buy/Sell/exit markers on the candlestick chart, loading/error/empty states, responsive). 55 Vitest tests pass (39 new); lint and build are clean.
- Lead quant review: an independent hand-calculated 6-bar scenario (long → reversal → short → end-of-data) matched the engine to the cent: equity curve, both trades' net P&L ($743.00 / $153.00) and $14.00 commission. SL-first conflict fill verified (100.30). EMA/RSI matched independent formulas on 300 points. On real data: every trade's `entry_t` > `signal_t` (no look-ahead), and Σ trade net P&L = net profit.
- E2E on the real dataset (headless Edge through the Vite proxy): default EMA 20/50 on H4 → 113 trades, +38.40 %, Sharpe 0.44, max DD −69.66 %. The large drawdown is real exposure: gold ranged $1,808 → $5,549 in the dataset, against a $10k account. No console errors. Desktop and 390 px mobile layouts checked.
- Lead integration fix: the equity chart could not fit 5,994+ points (lightweight-charts default `minBarSpacing` 0.5 px). Set it to 0.01. The Vite proxy target can now be overridden with `GOLDQUANT_API_URL`.
- Clarified spec: gap TP fills (at the open) pay slippage; only intrabar TP limit fills are slippage-free.
