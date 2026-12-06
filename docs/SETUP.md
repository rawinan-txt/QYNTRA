# Setup and Reproducibility

Everything runs locally and costs nothing. Nothing in this project places real orders.

## 1. Requirements

| Tool | Version used during development | Notes |
|------|----------------------------------|-------|
| uv | 0.13.9 | Manages Python and the backend virtualenv |
| Python | 3.13 | `requires-python = ">=3.13,<3.14"`; pinned by `backend/.python-version`; installed by uv |
| Node.js / npm | 26.13.1 / 11.20 | No `engines` field or `.nvmrc` is specified; a current Node release that supports Vite 8 should work |
| Git | any recent | |

Locked backend versions (`backend/uv.lock`): fastapi 0.165.1, uvicorn 0.55.0, pandas 3.1.2, numpy 2.5.5, pyarrow 26.0.1; dev: pytest 9.2.0, httpx 0.29.0. Frontend versions are locked in `frontend/package-lock.json` (React 19, Vite 8, Tailwind CSS 4, lightweight-charts 5, Vitest 5, TypeScript 6). Use `uv sync` and `npm install` (or `npm ci`) to get exactly these.

## 2. Install

```bash
git clone <repo-url> qyntra
cd qyntra/backend
uv python install 3.13
uv sync

cd ../frontend
npm install
```

## 3. Ingest market data

The repository contains **no market data**. You download it yourself for personal research from the Dukascopy free historical datafeed (hourly BID candles). Check the provider's terms yourself, and never commit or redistribute the result.

```bash
cd backend
uv run python -m goldquant.ingest --symbol XAUUSD --start 2023-01 --end now            # online, throttled
uv run python -m goldquant.ingest --symbol XAUUSD --start 2023-01 --end now --offline  # rebuild from local cache only, no network
```

What happens:

1. One hourly file per month is downloaded. For the current, unfinished month, per-day minute files are aggregated to H1. The in-progress hour is never stored.
2. Requests are spaced at least 1.5 s apart and retried with bounded exponential backoff (4 attempts: 5, 10, 20 s). If a file still fails, the run stops instead of hammering the server. Never bypass the provider's limits.
3. Raw files are cached in `backend/data/raw/XAUUSD/`. Completed months are not downloaded again, so an interrupted run resumes from the cache.
4. Records are decoded, validated (flat zero-volume bars dropped; inconsistent OHLC, non-positive prices and duplicate timestamps rejected; jumps over 10% counted) and written to `backend/data/parquet/XAUUSD/H1.parquet` with a `meta.json` holding provenance and the validation report.

Coverage of the development dataset: H1 22,166 / H4 5,994 / D1 1,167 candles, 2023-01-02 to 2026-09-30 UTC. Your own download will differ if you ingest later months or the provider revises data. A full 2023-01 to 2026-09 build used 45 monthly files, and the online run takes a while because of the throttling.

## 4. Where local files live

Data root: `backend/data/` (override with the environment variable `GOLDQUANT_DATA_DIR`). It is gitignored.

| Path | Content |
|------|---------|
| `backend/data/raw/XAUUSD/` | Cached raw Dukascopy files |
| `backend/data/parquet/XAUUSD/H1.parquet`, `meta.json` | Validated candles and provenance |
| `backend/data/research/{job_id}.json` | Completed research results (derived from third-party market data: never publish) |
| `backend/data/paper/paper.db` | Paper-trading SQLite database (personal, local) |

## 5. Run the app

```bash
# terminal 1
cd backend
uv run uvicorn goldquant.api.main:app --port 8000

# terminal 2
cd frontend
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` to `http://127.0.0.1:8000`; set `GOLDQUANT_API_URL` before `npm run dev` to point it elsewhere. The backend allows CORS from `localhost:5173` and `127.0.0.1:5173`. Interactive API docs from FastAPI are available at http://127.0.0.1:8000/docs.

## 6. Tests

```bash
cd backend && uv run pytest          # no network; hand-written fixtures only
cd frontend && npm test              # Vitest
cd frontend && npm run lint
cd frontend && npm run build         # tsc -b && vite build
```

Current counts are listed in the [README](../README.md#tests).

## 7. Reproduce a research experiment and its report

Research is deterministic: the same request on the same dataset gives the same result (apart from job ids and timestamps). Each saved result stores the resolved request, the code version, and a dataset fingerprint (first 16 hex characters of a sha256 over the range's timestamps and OHLC values). Two people only get comparable results if their fingerprints match.

1. Ingest data (section 3) and start both servers (section 5).
2. Open the **Research** workspace. Choose Optimize or Walk-forward, a timeframe, a strategy and parameter grids, then run. Jobs run one at a time in a local worker thread and can be cancelled. For the default-style run in [`PROGRESS.md`](../PROGRESS.md): H4, `ema_cross`, default grid, 60/20/20 split, objective Sharpe.
3. Completed results are written to `backend/data/research/{job_id}.json`.
4. Generate a report from a saved result (nothing is recomputed). In the app, scroll to **Saved reports** in the Research workspace. **View** re-opens the result, **Open report** opens the printable HTML in a new tab, and **Markdown** downloads the Markdown file. From the command line: `cd backend && uv run python -m goldquant.research.reports --list`, then `... rj_XXXXXXXX [--format md]`. Directly through the API (contract v1.5):
   - `GET /api/v1/research/reports` lists saved results.
   - `GET /api/v1/research/reports/{id}/html` returns a self-contained, print-ready HTML report. Open it in a browser and use Print, then Save as PDF.
   - `GET /api/v1/research/reports/{id}/markdown` returns the Markdown version. Add `?download=1` to either for a file download.
5. Reports contain figures derived from third-party market data whose redistribution terms are not confirmed. Keep them private.

Jobs in progress live in memory and are lost on restart, but saved result files remain.

## 8. Troubleshooting

| Symptom | Cause and fix |
|---------|---------------|
| Chart is empty, API returns `NO_DATA` (404) | No data has been ingested yet. Run the ingestion command (section 3). |
| Ingestion prints errors such as HTTP 503 or timeouts and stops | The Dukascopy feed rate-limits hard. Wait, then re-run the same command: completed months are cached and it resumes. Run off-peak. Do not remove the throttling. |
| Ingestion cannot reach the network | Use `--offline` to rebuild Parquet from already cached raw files. |
| Newest months are missing | The current month is rebuilt from minute files and the latest data may not be available yet; coverage is shown in the status bar. |
| Port 8000 or 5173 already in use | Stop the other process, or use another backend port (`uvicorn ... --port 8001`) and run the frontend with `GOLDQUANT_API_URL=http://127.0.0.1:8001`. A different frontend port is blocked by backend CORS unless you edit it. |
| `RESEARCH_BUSY` (409) | One research job runs at a time. Wait or cancel the running job. |
| `GRID_TOO_LARGE` or `BUDGET_EXCEEDED` | Reduce the grid or folds, or raise the time budget (default 120 s, max 600 s). Partial results are never returned. |
| Paper replay refuses to start (`INSUFFICIENT_DATA` / `INVALID_RANGE`) | A start date needs at least 50 earlier candles and at least one later candle inside the ingested data. |
| Want to wipe all paper sessions | Stop the backend and delete `backend/data/paper/paper.db`. |
| Want to rebuild everything | Delete `backend/data/parquet/` and re-run ingestion (use `--offline` to reuse the raw cache). |
| `uv` cannot find Python 3.13 | Run `uv python install 3.13`, then `uv sync` again. |

### Windows notes

- Commands above work in PowerShell and Git Bash. In PowerShell, set an environment variable with `$env:GOLDQUANT_API_URL = "http://127.0.0.1:8001"` before `npm run dev` (instead of `VAR=value cmd`).
- Use `uv run ...` rather than activating the virtualenv by hand.
- If the SQLite file or Parquet file is reported as in use, stop the backend before deleting it.

## 9. Licensing and data reminders

Market data is for personal research, stored locally and never redistributed. `backend/data/` is gitignored; do not force-add it. Do not host the dataset publicly. Screenshots or video showing prices or results derived from it also need the provider's permission.
