# Case Study: QYNTRA

> QYNTRA is a personal, non-commercial portfolio project on historical XAU/USD data. It places no real orders, shows no live prices and offers no investment advice. No result below shows that any strategy is profitable or reliable.

## Problem

Backtests are easy to produce and easy to get wrong. Common failure modes are look-ahead bias, optimistic fills, ignored costs, and optimizing many parameters on one history and then reporting the best number. I wanted a small, honest research workbench for gold that makes those failure modes hard to hit and visible when they are not avoided, and that lets me practise decisions on history without any look-ahead.

## Goals and constraints

- **Zero budget (0 THB / $0).** No paid APIs, hosting, databases or AI services. Everything runs locally and is built with free, open-source tooling. The repository itself has no open-source licence yet, and the market data is not open.
- **Legal data.** Real XAU/USD candles only, from the Dukascopy free historical datafeed, for personal research, stored locally and never redistributed. The repository ignores `backend/data/`, and the docs tell readers to ingest it themselves.
- **No fabricated data.** Tests use tiny hand-written candle fixtures that stay inside `tests/`.
- **Honest outputs.** Disclaimers, a buy-and-hold benchmark, a regime warning, and an explicit list of limitations.
- **Contract-first.** [`API_CONTRACT.md`](API_CONTRACT.md) is changed before code, so the frontend and backend can be built in parallel.

## Architecture

Ingestion (throttled downloader, bi5 decoder, validation) writes validated Parquet with provenance. A single read path, `MarketDataService`, serves candles to the API, the backtester, the research module and the paper broker. FastAPI exposes a versioned JSON API, and a React + TypeScript frontend provides Terminal, Research and Paper workspaces. Research results are JSON files; paper sessions are SQLite. The diagram is in the [README](../README.md#architecture) and the full description in [`ARCHITECTURE.md`](../ARCHITECTURE.md).

## Technical challenges and solutions

### Preventing look-ahead
Strategies are pure functions from candles to a target position, and index `i` may use only candles `0..i`. The engine acts on target transitions and fills at the next candle's open. A required test truncates the data and checks that earlier signals do not change. On real data, every trade's entry time was verified to be after its signal time.

### Intrabar SL/TP ambiguity
OHLC candles do not say whether the high or the low came first. When a candle touches both stop and target, the engine assumes the stop filled first. This is a pessimistic convention, documented as a limitation rather than presented as knowledge.

### Realistic fills with BID-only data
There is no ASK feed, so ASK is modelled as BID plus a constant spread, with fixed slippage and per-side commission. Longs enter at the ask and exit at the bid, SL/TP levels are on the exit side, and TP limit fills pay no slippage while gap fills do.

### Stop-out solved linearly
Equity is linear in the BID price. Instead of simulating tick by tick, the engine solves for the BID level where equity reaches zero (backtest) or falls to the stop-out threshold (paper trading), and fills there with slippage. The audit before Phase 3 found that without this, positions could survive below zero equity and Sharpe could flip sign; both were fixed with regression tests and a leverage cap.

### Verifying the engine independently
The Lead rebuilt a 113-trade EMA run from raw candles and matched every fill, P&L figure, the equity curve and the drawdown exactly. A hand-calculated six-bar scenario matched to the cent. The large drawdown in that run turned out to be real exposure (a long position through a large gold decline), not a bug. See [`PROGRESS.md`](../PROGRESS.md).

### Holdout isolation and reuse tracking
The selection phase receives only the data before the holdout, so test candles are structurally unavailable to it. A test overwrites every holdout candle with random prices and confirms that all candidates and the selection are byte-identical. Because looking at the holdout repeatedly is itself a form of overfitting, completed runs are counted by dataset fingerprint, timeframe and split, and the app warns when the holdout has been reused. The counter is per server process, which is documented as a limitation.

### Overfitting diagnostics
Beyond train, validation and test metrics, the research module reports the number of trials, Spearman rank correlation between train and validation scores, neighbour stability, the share of profitable candidates, and degradation between segments. A regime benchmark warns when most candidates are profitable in-sample.

### Replay without leaks
The paper-trading cursor is held on the server and every endpoint returns only candles at or before it. There is no server clock; Play is the client calling advance one request at a time. Even derived values such as remaining-candle counts are withheld (the API reports only `has_next`). A test scans every endpoint (session, candles with `limit` and `before_t`, advance, orders, trades, events, equity, list and errors) for times or prices past the cursor using marker candles. The frontend does not use `/ohlc` while in Paper, and the Terminal workspace is unmounted so the browser never holds full-history candles during a session.

### Working with an AI team and recovering from an interruption
Development used AI coding agents with strict file ownership: one for `backend/**`, one for `frontend/**`, and a lead for documents, review, integration and commits. Normative docs and contract changes were written before code. During Phase 4, both teammates hit a usage limit mid-phase and the machine restarted. Uncommitted work was preserved, so the Lead inspected it, found one wrong test expectation (the code was right), added the missing API tests and README section, and finished the phase without new agents. The practice that made this recoverable was contract-first design, small testable modules and written progress notes.

## Results (framed honestly)

All figures are historical, from one strongly trending history, and not predictive. They are quoted from [`PROGRESS.md`](../PROGRESS.md).

- Data: 22,166 H1 candles (2023-01-02 to 2026-09-30 UTC), with 10,690 closed-market flat bars dropped and no other validation issues.
- Default EMA 20/50 on H4: 113 trades, +38.40%, Sharpe 0.44, max drawdown -69.66% on a $10k account. The drawdown reflects real exposure, not a defect.
- On the default EMA grid, about 99% of parameter sets were profitable in-sample, so the gold uptrend drives results more than parameter choice.
- Walk-forward stitched out-of-sample return was +114% (2024-07-03 to 2025-12-31). Gold's own BID price rose about +85% over that same window, and +137% over the whole walk-forward region (2023-01-02 to 2025-12-31, which includes the training years). On a strategy with fixed size and leverage these are context, not a like-for-like excess return.
- Selected H4 EMA 15/20: Sharpe 1.27 train, 2.07 validation, 1.08 test. The holdout had already been looked at, and this does not make the strategy reliable.

The meaningful outcome is the tooling: the pipeline makes its own biases measurable, and it said clearly when parameter choice mattered little.

## What I would do next

- Fill the data gap after 2026-09-30 to create a genuinely fresh holdout.
- Add deflated Sharpe and probability-of-backtest-overfitting statistics, and an inner validation split in walk-forward.
- Persist backtests and restore research results in the UI after reload.
- Add limit and stop entry orders, partial closes and swap to the paper broker.
- Test more than one instrument and regime.
- Code-split the frontend bundle (currently above 500 kB minified).

## Related documents

[`METHODOLOGY.md`](METHODOLOGY.md), [`SETUP.md`](SETUP.md), [`DEMO.md`](DEMO.md), [`BACKTESTING.md`](BACKTESTING.md), [`RESEARCH.md`](RESEARCH.md), [`PAPER_TRADING.md`](PAPER_TRADING.md).
