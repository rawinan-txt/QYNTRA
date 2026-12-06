# QYNTRA backend

Python 3.13 (uv-managed), FastAPI, pandas, pyarrow. Implements `docs/API_CONTRACT.md` v1.
Historical research and paper trading only. Nothing here places real orders.

## Setup
```
cd backend
uv python install 3.13     # once
uv sync
```

## Ingest data (Dukascopy XAUUSD BID hourly candles)
```
uv run python -m goldquant.ingest --symbol XAUUSD --start 2023-01 --end now            # online (throttled)
uv run python -m goldquant.ingest --symbol XAUUSD --start 2023-01 --end now --offline  # rebuild from local cache only, zero network
```
- Downloads one hourly file per month (0-based month in the URL). The current month has no monthly file, so per-day minute files are aggregated to H1 (UTC hour buckets). The in-progress hour is never stored.
- The feed rate-limits hard: requests are spaced at least 1.5 s apart and retried with bounded exponential backoff (4 attempts: 5/10/20 s); if a file still fails, the run stops (no hammering). Never bypass provider limits.
- Raw files are cached in `data/raw/XAUUSD/`. Completed months are never re-downloaded, so an interrupted run resumes from cache. The current month and today are always re-fetched.
- Output: `data/parquet/XAUUSD/H1.parquet` and `meta.json` (provenance and validation report).
- Data root: env var `GOLDQUANT_DATA_DIR` (default `backend/data`).

Validation: flat zero-volume (non-trading) bars are dropped; OHLC-inconsistent rows, non-positive prices and duplicate timestamps are rejected; bar-to-bar close jumps over 10% are counted but kept.

## Run the API
```
uv run uvicorn goldquant.api.main:app --port 8000
```
Without ingested data the server starts and data endpoints return `NO_DATA` (404).

## Paper trading (historical replay)
Rules: `docs/PAPER_TRADING.md`; API: `/api/v1/paper/*` (contract v1.4).
- `paper/core.py`: pure virtual broker (fills, SL/TP with SL-first, margin, linear stop-out, negative-balance protection). No I/O.
- `paper/store.py`: stdlib SQLite at `data/paper/paper.db` (gitignored, local only). WAL; one transaction per mutation.
- `paper/service.py`: sessions, replay cursor stored by timestamp, `advance` (client-driven, no server clock), orders, positions, journal, finish/reset.
- The cursor is enforced server-side: no paper response contains candles or times after it. Tested by scanning every endpoint.
- Sessions survive a server restart. Delete `data/paper/paper.db` to wipe all paper records.

## Research reports
Rules: `docs/REPORTS.md`; API: `/api/v1/research/reports*` (contract v1.5).
- `research/reports.py` turns a saved result (`data/research/rj_*.json`) into an HTML or Markdown report. It never re-runs anything.
- CLI: `uv run python -m goldquant.research.reports --list`, or `... rj_XXXXXXXX [--format md] [--out PATH]`.

## Tests
```
uv run pytest
```
No network access. All candle data in tests is a hand-written fixture, not market data.

## Layout
`src/goldquant/` : `ingestion/` (downloader, decoder, validate), `storage/` (parquet + meta), `market/` (resample, `MarketDataService`, the single read path for the API and future backtester), `api/`, `ingest.py` (CLI).

## Data licensing
Market data comes from the Dukascopy historical datafeed and is used for personal research only. It must not be redistributed. `backend/data/` is gitignored and the data is never committed.

## Backtesting
Rules are normative in `docs/BACKTESTING.md`; wire format in `docs/API_CONTRACT.md` (v1.1). Historical simulation only: nothing places orders, and past results do not predict future results.
- `GET /api/v1/strategies` lists strategies (`ema_cross`, `rsi_reversion`) with parameter specs; `POST /api/v1/backtests` runs one synchronously on the local BID dataset (not persisted). Body validation errors map to `INVALID_PARAMS`; also `INVALID_STRATEGY`, `INSUFFICIENT_DATA`.
- Package `src/goldquant/backtest/`: `indicators.py` (EMA, Wilder RSI), `strategies.py` (registry; causal target series in {-1,0,+1}), `engine.py` (bar-by-bar loop: next-open fills, spread/slippage/commission, SL/TP, sizing), `metrics.py`, `config.py` (request validation), `runner.py` (response assembly and assumptions text).
- Candles are read only through `MarketDataService.frame`. Tests use hand-written fixtures with hand-computed expectations (no network).

## Research (optimization and walk-forward)
Rules: `docs/RESEARCH.md` (normative); wire format: `docs/API_CONTRACT.md` v1.3. Historical research only: a good in-sample, validation or test result does not make a strategy profitable.
- Package `src/goldquant/research/`: `grid.py` (parameter grids, limits), `targets.py` (cached indicators and vectorized EMA-cross target, equal to the Phase 2 strategies), `segments.py` (segment evaluation with `initial_target`, scoring), `optimize.py` (train, validation selection, one frozen holdout test), `walkforward.py` (rolling/expanding folds, stitched out-of-sample curve), `stability.py` (Spearman, neighbour stability, degradation), `plan.py` (synchronous validation), `jobs.py` (single worker thread).
- Endpoints: `GET /api/v1/research/config`, `POST/GET /api/v1/research/jobs`, `GET/DELETE /api/v1/research/jobs/{id}`. One job at a time (`RESEARCH_BUSY`), cancel via DELETE, wall-clock `time_budget_s` (`BUDGET_EXCEEDED`, no partial results), last 10 jobs in memory.
- Completed results are written to `<data root>/research/{job_id}.json` (default `backend/data/research/`, gitignored). They are derived from third-party market data: never commit or publish them.
- Tests use `JobManager.wait(job_id)` to block until a job finishes; `create_app(service, jobs)` accepts an injected manager.
