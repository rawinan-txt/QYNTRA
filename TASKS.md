# Tasks — Day 1 (2026-12-03)

## Lead Architect
- [x] L1 Inspect environment, init Git
- [x] L2 ARCHITECTURE.md, API contract (docs/API_CONTRACT.md)
- [ ] L3 Review backend + frontend implementations
- [ ] L4 Integration: run real ingestion, run both servers, verify end-to-end
- [ ] L5 Run all tests, fix critical bugs, commit milestone

## Data Engineer — owns `backend/**`
- [ ] D1 uv project (Python 3.13), deps: fastapi, uvicorn, pandas, pyarrow; dev: pytest, httpx
- [ ] D2 Dukascopy downloader: throttled, retry/backoff, raw cache, monthly hourly files + current-month minute files
- [ ] D3 bi5 decoder (LZMA, 24-byte records, point scale 1000)
- [ ] D4 Validation + ValidationReport
- [ ] D5 Parquet store + meta.json provenance
- [ ] D6 Resampler H1 → H4/D1 (UTC-aligned)
- [ ] D7 FastAPI app implementing contract v1 exactly
- [ ] D8 Ingestion CLI: `uv run python -m goldquant.ingest --start 2023-01 --end now`
- [ ] D9 pytest suite (decoder, validation, resample, API with fixture store)

## Frontend Engineer — owns `frontend/**`
- [ ] F1 Vite + React + TS + Tailwind v4 scaffold, `/api` proxy to :8000
- [ ] F2 Typed API client mirroring contract v1
- [ ] F3 Candlestick chart (lightweight-charts v5), zoom/pan, crosshair
- [ ] F4 OHLC legend on crosshair (UTC time, O/H/L/C, change)
- [ ] F5 Timeframe switcher H1/H4/D1
- [ ] F6 Data source / retrieval time / coverage / "BID · UTC" status display
- [ ] F7 Premium dark terminal UI, responsive; loading/error/no-data states
- [ ] F8 Vitest tests for API mapping + formatting utilities
