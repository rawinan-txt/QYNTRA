# Demo Walkthrough (about 5 minutes)

A guided tour of every workspace. It assumes you have followed [`SETUP.md`](SETUP.md), ingested data locally, and have both servers running (backend on port 8000, frontend on http://localhost:5173).

> Historical data only. Nothing here is a prediction, a recommendation or a real trade.

Exact labels and layout may differ slightly from these descriptions as the UI evolves. Screenshots live in `docs/screenshots/`.

## 1. Terminal chart (about 45 s)

1. Open http://localhost:5173. The Terminal workspace loads the candlestick chart.
2. Switch between **H1**, **H4** and **D1**. Zoom with the wheel and pan by dragging.
3. Move the crosshair: the legend shows UTC time and O/H/L/C.
4. In the status bar, note the provenance: provider, retrieval time, coverage and "BID, UTC".

![Terminal](screenshots/terminal.png)

## 2. Backtesting (about 1 min)

1. In the Terminal, open the backtest panel.
2. Keep the defaults (`ema_cross`, 20/50) on H4 and run it.
3. Read the metrics cards, the equity and drawdown charts, and the trade table. Check the assumptions and disclaimer text.
4. Note the Buy/Sell markers on the candlestick chart, and that entries happen one candle after each signal.

![Backtest](screenshots/backtest.png)

Point to make: costs, SL-first and stop-out rules are all visible, and the result is one historical path, not evidence.

## 3. Research: optimization (about 1 min)

1. Switch to the **Research** workspace and choose **Optimize**.
2. Keep the defaults (H4, `ema_cross`, 60/20/20 split) and run. Watch the progress and cancel control.
3. Read the experiment summary, leaderboard and parameter heatmap.
4. Compare train, validation and test: degradation, Spearman correlation, neighbour stability, percentage of profitable candidates, the buy-and-hold benchmark and any regime or holdout-reuse warnings.

![Optimization](screenshots/research-optimize.png)

Point to make: the diagnostics exist to show how much of a good in-sample number is noise or regime.

## 4. Research: walk-forward (about 45 s)

1. Choose **Walk-forward** and run with the defaults (5 folds, rolling).
2. Inspect the folds and the stitched out-of-sample equity curve. The final holdout is excluded.
3. Compare the out-of-sample result with the gold buy-and-hold benchmark.

![Walk-forward](screenshots/research-walkforward.png)

## 5. Historical paper trading (about 1 min)

1. Switch to the **Paper** workspace and create a session: choose a timeframe and a historical start date.
2. Press **Next** to reveal one candle at a time, or use Play and a speed. The chart shows only revealed candles.
3. Place a market order with optional SL/TP. It is pending until the next candle opens, then fills at that open.
4. Watch positions, floating P&L, margin and equity. Close the position, then add a note in the journal.

![Paper trading](screenshots/paper.png)

Point to make: the server enforces the cursor, and the Terminal is unmounted here so full history is never loaded in the browser.

## 6. Research report and PDF (about 45 s)

1. In the Research workspace, scroll to **Saved reports**. Each completed experiment is listed with its headline numbers. Click **View** to re-open it, or **Open report** for the printable version.
2. The HTML report opens in a new tab. It is self-contained, with inline styles and charts, no scripts and no external assets. A Markdown version is also available.
3. Use the browser's Print dialog and choose **Save as PDF**.

![Report](screenshots/report.png)

The same reports are available from the API: `GET /api/v1/research/reports`, `.../{id}/html` and `.../{id}/markdown` (see [`API_CONTRACT.md`](API_CONTRACT.md)). Reports contain figures derived from licensed data, so keep them private.

## Mobile

The layout is responsive.

![Mobile layout](screenshots/mobile.png)

## Talking points

- Every simulated fill follows the same documented rules ([`METHODOLOGY.md`](METHODOLOGY.md)).
- The most valuable output is often a warning, such as a regime-driven result or a reused holdout.
- No part of this is investment advice, and no strategy is claimed to be reliable.
