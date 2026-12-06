# QYNTRA

**Markets. Decoded.** · Quantitative Market Intelligence Platform

A personal quantitative research workbench for XAU/USD (gold). It ingests real historical candles, runs realistic-cost backtests, measures overfitting with chronological splits and walk-forward analysis, and replays history in a bar-by-bar paper-trading simulator. Everything runs locally on free, open-source tools.

> **Disclaimer.** QYNTRA is a strictly personal, non-commercial portfolio and research project. It uses **historical** data only: there are no live prices, no broker connection, no real orders and no real money. No result in this repository or in the app is investment advice, a prediction, or evidence that any strategy is profitable or reliable. Past performance does not predict future results.

## Features

| Workspace | What it does |
|-----------|--------------|
| **Overview** | Landing workspace with a decorative 3D gold coin (original Q emblem, rendered with raw WebGL in a Web Worker, SVG fallback and reduced-motion support; not market data), data coverage and status (historical, not live), quick-action cards, recent research and paper sessions. Built only from existing endpoints. |
| **Terminal** | Candlestick chart (H1 / H4 / D1) from locally stored, validated Dukascopy BID data, with UTC crosshair legend and a data-provenance status bar. |
| **Backtesting** | Run `ema_cross` or `rsi_reversion` with spread, slippage, commission, SL/TP, three sizing modes and a leverage cap. Equity and drawdown charts, full metrics, trade table and Buy/Sell markers on the chart. |
| **Optimization & overfitting research** | Grid search over a chronological train / validation / test split. The selection is frozen before the holdout is evaluated once. Reports degradation, Spearman rank correlation, neighbour stability, percentage of profitable candidates, a regime warning and a buy-and-hold benchmark. |
| **Walk-forward** | Rolling or expanding folds with a stitched out-of-sample equity curve. The final holdout is excluded. |
| **Historical paper trading** | Replay history one candle at a time. Market orders fill at the next open, with SL/TP, margin, stop-out and a trade journal. The replay cursor is enforced on the server, so unrevealed candles never reach the browser. |
| **Research Library** | Search, filter and sort saved research results. Open one in Quant Research, view the HTML report or export Markdown. |
| **Research reports** | On-demand HTML and Markdown reports generated from saved research results (nothing is recomputed). The HTML report is print-ready: use the browser's print dialog to save a PDF. See [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) (v1.5) and [`docs/REPORTS.md`](docs/REPORTS.md). |

## Screenshots

![Overview](docs/screenshots/overview.png)

| | |
|---|---|
| ![Gold coin close-up](docs/screenshots/overview-coin.png) Decorative 3D coin (raw WebGL in a Web Worker) | ![Overview on mobile](docs/screenshots/overview-mobile.png) Overview at 375 px |

Only the Overview is shown. Screenshots of the Terminal, Backtesting, Research, Paper Trading and Library workspaces contain prices and results derived from third-party market data whose publication rights have not been confirmed, so they are not included. Run the app locally with your own ingested data to see them (see [`docs/DEMO.md`](docs/DEMO.md)).

## Architecture

```mermaid
flowchart TD
    DK[Dukascopy free historical datafeed<br/>BID candles, .bi5] --> ING[Ingestion<br/>throttled downloader, decoder, validation]
    ING --> PQ[(Validated Parquet + meta.json<br/>backend/data/parquet, gitignored)]
    PQ --> MDS[MarketDataService<br/>single read path, H1 to H4/D1 resampling]
    MDS --> BT[backtest<br/>engine, strategies, metrics]
    MDS --> RS[research<br/>grid, splits, walk-forward, job worker]
    MDS --> PP[paper<br/>replay cursor, virtual broker]
    BT --> RS
    RS --> RJ[(JSON results<br/>backend/data/research)]
    PP --> SQ[(SQLite paper.db<br/>backend/data/paper)]
    RJ --> RP[Report generator<br/>HTML / Markdown]
    BT --> API[FastAPI /api/v1]
    RS --> API
    PP --> API
    RP --> API
    API -->|JSON over HTTP via Vite proxy| UI[React workspaces<br/>Terminal, Research, Paper]
```

Details: [`ARCHITECTURE.md`](ARCHITECTURE.md). The wire format is defined first in [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md).

## Tech stack

- **Backend:** Python 3.13 (managed by uv), FastAPI, uvicorn, pandas, pyarrow, stdlib `sqlite3`, pytest, httpx.
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, `lightweight-charts` v5, Vitest, ESLint.
- **Storage:** Parquet (market data), JSON files (research results), SQLite (paper trading). All local.
- **Cost:** 0 THB / $0. No paid APIs, hosting, databases or AI services.

## Quick start

Requirements: [uv](https://docs.astral.sh/uv/) and Node.js with npm. Full details and troubleshooting are in [`docs/SETUP.md`](docs/SETUP.md).

```bash
git clone <repo-url> qyntra
cd qyntra

# 1. Backend
cd backend
uv python install 3.13
uv sync

# 2. Ingest data locally (Dukascopy XAUUSD BID hourly candles; throttled, takes a while)
uv run python -m goldquant.ingest --symbol XAUUSD --start 2023-01 --end now

# 3. Run the API (port 8000)
uv run uvicorn goldquant.api.main:app --port 8000
```

In a second terminal:

```bash
cd qyntra/frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api to 127.0.0.1:8000)
```

The market data is **not included** in this repository. Without ingested data the API starts but data endpoints return `NO_DATA` and the chart stays empty.

## Tests

Counts below are the single place to update after each phase.

| Suite | Command | Tests |
|-------|---------|-------|
| Backend (pytest) | `cd backend && uv run pytest` | 184 |
| Frontend (Vitest) | `cd frontend && npm test` | 274 |

Also: `npm run lint` and `npm run build` in `frontend/`. Backend tests need no network and use small hand-written candle fixtures, never market data.

## Project structure

QYNTRA was formerly named GoldQuant Lab. The internal Python package (`goldquant`), the `GOLDQUANT_*` environment variables, API routes and data paths keep their original names for compatibility.

```
qyntra/
  backend/
    src/goldquant/
      ingestion/   downloader, bi5 decoder, validation
      storage/     Parquet store + provenance meta.json
      market/      resampling, MarketDataService
      backtest/    indicators, strategies, engine, metrics
      research/    grid, segments, optimize, walk-forward, stability, jobs
      paper/       broker core, SQLite store, replay service
      api/         FastAPI app (/api/v1)
    tests/
    data/          local only, gitignored (raw cache, parquet, research, paper.db)
  frontend/
    src/
      api/         typed client mirroring the contract
      features/    chart, terminal, backtest, research, paper
  docs/            API_CONTRACT, BACKTESTING, RESEARCH, PAPER_TRADING, METHODOLOGY, SETUP, DEMO, CASE_STUDY
  ARCHITECTURE.md  PROGRESS.md  TASKS.md  NEXT_STEPS.md  CLAUDE.md
```

## Key design decisions

- **No look-ahead.** A signal computed on a closed candle fills at the **next candle's open**. Strategies are pure and causal, and a test checks that truncating the data does not change earlier signals.
- **BID/ASK conventions.** Data is BID-only. ASK is modelled as BID plus a constant spread. Longs enter at the ask and exit at the bid; SL/TP levels are on the exit side.
- **Pessimistic intrabar rule.** When SL and TP are both touched inside one candle, the stop fills first.
- **Server-enforced replay cursor.** Paper endpoints never return candles or values derived from candles after the cursor. A test scans every endpoint for leaks.
- **Chronological splits and an isolated holdout.** The selection phase never receives the test bars, and a test checks this. Holdout reuse is tracked and warned about.
- **Honest reporting.** Regime warnings, a buy-and-hold benchmark and stated limitations are part of the results.
- **Zero budget and legal data.** Only free, local tooling. Market data is used for personal research, stored locally and never redistributed.

See [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) for the quant methodology and [`docs/CASE_STUDY.md`](docs/CASE_STUDY.md) for the engineering write-up.

## Limitations and roadmap

Current limitations: BID-only data with a constant spread, no swap or financing, one instrument, one strongly trending history (2023 to 2026) that dominates results, single position at a time, market orders only, grid search only (no deflated Sharpe or PBO), and a holdout that has already been looked at. The dataset ends at 2026-09-30. Full lists are in [`NEXT_STEPS.md`](NEXT_STEPS.md).

Possible next steps: fill the data gap after 2026-09-30 for a fresh holdout, persist backtests, add deflated Sharpe / PBO statistics, and add limit and stop entry orders in paper trading. There is no AI price prediction and none is planned for now.

## Data and license notice

- Market data is **not included** and **not redistributed**. Run the ingestion command to download it from the Dukascopy free historical datafeed for your own personal research, and check the provider's terms yourself.
- `backend/data/` is gitignored. Do not commit or publish market data, research results derived from it, or `paper.db`.
- For a public demo, do not host the dataset. Screenshots or video that show prices or results derived from the data need the provider's permission; this repository only shows the decorative Overview.
- No open-source license file has been chosen for this repository yet; until one is added, all rights are reserved by the author.

## Documentation

| Document | Purpose |
|----------|---------|
| [`docs/SETUP.md`](docs/SETUP.md) | Setup, reproducibility, troubleshooting |
| [`docs/DEMO.md`](docs/DEMO.md) | Five-minute walkthrough |
| [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) | Quant methodology summary |
| [`docs/CASE_STUDY.md`](docs/CASE_STUDY.md) | Portfolio case study |
| [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) | Frontend/backend contract (v1.5) |
| [`docs/BACKTESTING.md`](docs/BACKTESTING.md) | Normative backtest rules |
| [`docs/RESEARCH.md`](docs/RESEARCH.md) | Normative research rules |
| [`docs/PAPER_TRADING.md`](docs/PAPER_TRADING.md) | Normative paper-trading rules |
| [`docs/REPORTS.md`](docs/REPORTS.md) | Research report generation (print to PDF) |
| [`docs/CINEMATIC_DESIGN.md`](docs/CINEMATIC_DESIGN.md), [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md), [`docs/UX_AUDIT.md`](docs/UX_AUDIT.md) | Visual and motion system, hero, performance budgets; components; UX audit |
| [`ARCHITECTURE.md`](ARCHITECTURE.md), [`PROGRESS.md`](PROGRESS.md), [`NEXT_STEPS.md`](NEXT_STEPS.md), [`backend/README.md`](backend/README.md) | Architecture, history, follow-ups, backend notes |
