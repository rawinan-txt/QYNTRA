# Next Steps

## Data gap (unchanged, time-boxed 2 h)
2026-10-01 → today is missing. Plan: one gentle off-peak Dukascopy retry for `--start 2026-10 --end now`. If it is blocked, evaluate free, legally permitted manual CSV sources (Dukascopy web export, HistData — check terms first) behind a generic `--from-csv` importer. Otherwise ship with 2023-01 → 2026-09 and keep the coverage label visible.

## Backtesting follow-ups (Phase 2 known limitations)
1. No margin/leverage model: equity can go negative ("ruin" only blocks new entries). Consider a margin-call/stop-out rule.
2. No swap/financing. Spread is a constant, BID-only. Slippage is fixed.
3. Results are not persisted (`GET /backtests/{id}` planned). The response includes every equity point (~22k on full H1, ≈1 MB). Consider downsampling for the UI.
4. The chart loads at most 20,000 candles, so on full-history H1 the oldest trades have no markers (a notice is shown).
5. Single position, market orders only.

## Upcoming milestones (toward 2026-12-08)
1. Historical paper trading: replay clock, simulated account, market/limit/stop orders. No live execution.
2. Phase 3 (not started): parameter optimization with walk-forward / out-of-sample discipline to avoid overfitting.

## Public portfolio note
Never host the dataset publicly. A public demo should use screenshots or video, or require viewers to run ingestion locally.
