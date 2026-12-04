# Tasks — Day 1 (2026-12-03)

## Lead Architect
- [x] L1 Inspect environment, init Git
- [x] L2 ARCHITECTURE.md, API contract (docs/API_CONTRACT.md)
- [x] L3 Review backend + frontend implementations
- [x] L4 Integration: run real ingestion, run both servers, verify end-to-end
- [x] L5 Run all tests, fix critical bugs, commit milestone

## Data Engineer — owns `backend/**`
- [x] D1 uv project (Python 3.13), deps: fastapi, uvicorn, pandas, pyarrow; dev: pytest, httpx
- [x] D2 Dukascopy downloader: throttled, retry/backoff, raw cache, monthly hourly files + current-month minute files
- [x] D3 bi5 decoder (LZMA, 24-byte records, point scale 1000)
- [x] D4 Validation + ValidationReport
- [x] D5 Parquet store + meta.json provenance
- [x] D6 Resampler H1 → H4/D1 (UTC-aligned)
- [x] D7 FastAPI app implementing contract v1 exactly
- [x] D8 Ingestion CLI: `uv run python -m goldquant.ingest --start 2023-01 --end now`
- [x] D9 pytest suite (decoder, validation, resample, API with fixture store)

## Frontend Engineer — owns `frontend/**`
- [x] F1 Vite + React + TS + Tailwind v4 scaffold, `/api` proxy to :8000
- [x] F2 Typed API client mirroring contract v1
- [x] F3 Candlestick chart (lightweight-charts v5), zoom/pan, crosshair
- [x] F4 OHLC legend on crosshair (UTC time, O/H/L/C, change)
- [x] F5 Timeframe switcher H1/H4/D1
- [x] F6 Data source / retrieval time / coverage / "BID · UTC" status display
- [x] F7 Premium dark terminal UI, responsive; loading/error/no-data states
- [x] F8 Vitest tests for API mapping + formatting utilities

# Tasks — Phase 2: Backtesting (2026-12-03 → 2026-12-08)
Spec: `docs/BACKTESTING.md` (methodology), `docs/API_CONTRACT.md` v1.1 (wire format).

## Lead (Opus 5.5) — docs, review, integration, commits
- [x] P2-L1 Backtesting methodology + API contract v1.1
- [x] P2-L2 Spawn teammates, coordinate
- [x] P2-L3 Quant review + independent hand-calculated verification
- [x] P2-L4 Integration, end-to-end on the real dataset, regression (Phase 1 intact)
- [x] P2-L5 Docs + milestone commit

## Backend Quant Engineer (Sonnet 5.5) — owns `backend/**`
- [x] P2-B1 Indicators (EMA, Wilder RSI) exactly per spec
- [x] P2-B2 Strategies `ema_cross`, `rsi_reversion` (causal, no look-ahead)
- [x] P2-B3 Bar-by-bar engine: next-open fills, long/short, reversal, costs, SL/TP with SL-first rule, sizing modes, end-of-data close
- [x] P2-B4 Metrics (return, CAGR, Sharpe, max DD, win rate, PF, …)
- [x] P2-B5 `GET /strategies`, `POST /backtests`, error codes, CORS POST
- [x] P2-B6 pytest suite (hand-computed expectations, look-ahead test, API tests)

## Frontend Engineer (Sonnet 5.5) — owns `frontend/**`
- [x] P2-F1 Types + API client for v1.1
- [x] P2-F2 Backtesting Workspace: strategy selector, parameter controls (from `/strategies`), costs/risk/sizing, Run
- [x] P2-F3 Equity curve + drawdown, metrics dashboard, trade history table, assumptions/disclaimer
- [x] P2-F4 Buy/Sell markers on the existing chart
- [x] P2-F5 Loading / error / empty states, responsive layout
- [x] P2-F6 Vitest tests

# Tasks — Phase 3: Optimization & Overfitting Research (2026-12-03 → 12-08)
Spec: `docs/RESEARCH.md` (methodology), `docs/API_CONTRACT.md` v1.3 "Research".

## Lead (Opus 5.5)
- [x] P3-L1 Phase 2 quant audit: independent rebuild of EMA20/50 H4; fixed D1 Sharpe sign flip, D2 stop-out, D3 leverage cap (`b0e679b`)
- [x] P3-L2 Research methodology + contract v1.3
- [x] P3-L3 Coordinate team; review; independent verification of splits, folds, leakage, selection
- [x] P3-L4 Integration + e2e on the real dataset; Phase 1/2 regression; docs; commit

## Quant Research Engineer (Sonnet 5.5) — `backend/**`
- [x] P3-B1 Grid generation + validation + limits; indicator caching (equivalence-tested)
- [x] P3-B2 Segment evaluation (prefix + initial_target), chronological split, optimize flow, selection, degradation, stability
- [x] P3-B3 Walk-forward (rolling/expanding), stitched OOS, aggregates
- [x] P3-B4 Job manager (single worker, cancel, budget, progress, last-10, local JSON) + endpoints
- [x] P3-B5 Tests incl. holdout isolation, fold boundaries, determinism, look-ahead

## Frontend Research Engineer (Sonnet 5.5) — `frontend/**`
- [x] P3-F1 Phase 2 follow-up: `stop_out` exit reason, `stopped_out`/`capped_entries` metrics, `max_leverage` input
- [x] P3-F2 Research workspace: config, strategy, grid ranges with live combo count, controls, run/poll/cancel/progress
- [x] P3-F3 Leaderboard, parameter heatmap, Train/Val/Test comparison + equity, degradation & stability
- [x] P3-F4 Walk-forward fold table, stitched OOS equity, aggregates; assumptions/limitations
- [x] P3-F5 States, responsive, tests

# Tasks — Phase 4: Historical Paper Trading (2026-12-04 → 12-08)
Spec: `docs/PAPER_TRADING.md`, `docs/API_CONTRACT.md` v1.4 "Paper trading".

## Lead (Opus 5.5)
- [x] P4-L1 Inspection + regression baseline (146 backend / 119 frontend)
- [x] P4-L2 Replay/broker spec + contract v1.4
- [x] P4-L3 Coordinate; quant review; independent fill/P&L/SL/TP/margin/stop-out checks; no-leak verification
- [x] P4-L4 Integration, e2e on real data, restart persistence, docs, commit

## Backend Paper Trading Engineer (Sonnet 5.5) — `backend/**`
- [x] P4-B1 SQLite store (schema, WAL, per-session lock, transactions)
- [x] P4-B2 Pure broker core: per-candle processing, fills, SL/TP, margin, stop-out, negative-balance protection
- [x] P4-B3 Replay service: cursor by timestamp, advance, finish, reset; no-leak guarantees
- [x] P4-B4 `/api/v1/paper/*` endpoints + errors
- [x] P4-B5 Tests (hand-computed), incl. leak tests over every endpoint and restart/resume

## Frontend Paper Trading Engineer (Sonnet 5.5) — `frontend/**`
- [x] P4-F1 Types/client v1.4; Paper workspace switch (Terminal unmounted while Paper is active)
- [x] P4-F2 Session picker/creator, replay chart (revealed candles only), Play/Pause/Next/speed
- [x] P4-F3 Order panel, positions (SL/TP modify, close), pending orders, account dashboard
- [x] P4-F4 Closed trades + journal notes, events log, session summary, equity curve
- [x] P4-F5 States, responsive, tests

## Phase 5 — Final polish & portfolio (2026-12-04)
File ownership: **Lead** = `backend/**`, `docs/API_CONTRACT.md`, `docs/REPORTS.md`, `docs/screenshots/**`, existing root docs (ARCHITECTURE, PROGRESS, TASKS, NEXT_STEPS, CLAUDE). **Frontend** = `frontend/**`. **Docs** = `README.md`, `docs/CASE_STUDY.md`, `docs/METHODOLOGY.md`, `docs/SETUP.md`, `docs/DEMO.md`.
- [x] P5-L1 Audit: baseline 175 backend + 139 frontend tests green; UI audit at 1440 px and 390 px
- [x] P5-L2 Contract v1.5: research reports endpoints
- [x] P5-L3 Backend report generator (HTML + Markdown from saved results only) + endpoints + tests
- [x] P5-L4 Integration QA, real-data checks, browser e2e (desktop + mobile), screenshots
- [x] P5-L5 Docs (PROGRESS, NEXT_STEPS, ARCHITECTURE, TASKS), commit
- [x] P5-F1 Mobile Terminal layout (toolbar overflow, chart height), premature form validation, empty/loading/error states
- [x] P5-F2 Metric tooltips, risk/coverage labels, navigation consistency, accessibility
- [x] P5-F3 Saved reports panel in Research (list, re-open result, open/print HTML, download Markdown)
- [x] P5-F4 Code splitting (lazy workspaces), rerender/table/chart hygiene; bundle < 500 kB per chunk
- [x] P5-D1 README (portfolio grade), architecture diagram (Mermaid)
- [x] P5-D2 Methodology, reproducibility/setup & troubleshooting, case study, demo walkthrough, limitations & roadmap
