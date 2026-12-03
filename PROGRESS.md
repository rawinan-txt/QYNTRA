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
