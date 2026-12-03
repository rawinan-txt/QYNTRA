# Next Steps

## Immediate (Day 1)
- Complete D1–D9 and F1–F8 (see TASKS.md), then integrate and commit.

## Upcoming milestones (toward 2026-12-08)
1. **Backtesting engine v0:** bar-by-bar event loop over `MarketDataService`, simple strategy interface, fills at next-bar open with configurable spread/slippage, equity curve and trade list.
2. **Backtest API + UI:** run a strategy, overlay trades on the chart, equity panel, metrics (CAGR, max DD, Sharpe, win rate).
3. **Historical paper trading:** replay clock (play/pause/step), simulated account, market/limit/stop orders, P&L ledger. No live execution.
4. **Data:** incremental ingestion (only new months), optional M15 from minute files, data-quality dashboard.
5. Later, not before the core is done: research notebooks and indicators. AI prediction is explicitly out of scope for now.
