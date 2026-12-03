# Next Steps

## Data-source plan (time-boxed: 2 hours max, Day 2 morning)
Gap: 2026-10-01 → today is missing (Oct and Nov monthly files are not cached; Dec needs per-day minute files).
1. **(30 min) Gentle Dukascopy retry, off-peak.** One online run for `--start 2026-10 --end now` only (~2 monthly files + ~3 day files), with the existing bounded retries. If it hits 503s, stop. No loops, no bypassing.
2. **(45 min) If still blocked, evaluate free and legally permitted alternatives.** Check each one's terms for personal, non-commercial use before writing any code:
   - Dukascopy's own web "Historical Data Export" (manual CSV download by the user, same provider and terms) → add a CSV importer.
   - HistData.com free XAUUSD M1 CSVs (manual download; check their terms) → same CSV importer.
   - Free broker/demo platforms that export history (e.g. a MetaTrader demo account's CSV export) → CSV importer; check the broker's terms.
   - Exclude anything that needs a credit card, paid tier, or scraping against the ToS.
3. **(45 min) Build a generic `--from-csv` importer** (validated, labelled with its true provider) so any user-downloaded, legally obtained file can feed the same pipeline. This removes the dependency on automated downloads.
4. Decision gate: if no source is reachable within the time box, ship with the 2023-01 → 2026-09 real dataset and keep the gap clearly visible in the UI coverage label (it already shows first → last).

## Upcoming milestones (toward 2026-12-08)
1. Backtesting engine v0: bar-by-bar loop over `MarketDataService`; fills at next-bar open with spread/slippage; equity curve and trades.
2. Backtest API + UI: run a strategy, trade markers on the chart, equity panel, metrics.
3. Historical paper trading: replay clock, simulated account, market/limit/stop orders. No live execution.
4. Verify mobile layout on a real narrow viewport (headless capture at 375px was unreliable).

## Public portfolio note
Never host the dataset publicly. A public demo should use screenshots or video, or require viewers to run ingestion locally.
