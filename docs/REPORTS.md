# GoldQuant Lab — Research Reports (Phase 5)

Owner: Lead Architect. This document is normative for `goldquant.research.reports`. The wire format is in `docs/API_CONTRACT.md` v1.5 ("Research reports").

> Reports describe historical simulations under stated assumptions. They are not forecasts, trading signals or investment advice.

## 1. Source of truth
- Each completed research job (optimize or walk-forward) is saved to `backend/data/research/rj_XXXXXXXX.json` as `{id, created_at, request, result}`. The folder is local and gitignored.
- A report is a **pure function of that file**. Generating one never re-runs a backtest, reads market data or estimates anything. Every number in a report is copied from the saved `result` or `request` and only formatted (rounded for display).
- Findings restate those numbers in words, for example "Sharpe test minus train: −0.188". Conclusions use fixed, cautious templates: one sentence with the test or out-of-sample numbers, a holdout-reuse caveat when `holdout_reuse_count > 0`, and a fixed "not profitable or reliable, not a forecast" sentence. The generator never judges whether a strategy is good.
- Unreadable or malformed files are skipped. The only accepted ids are `rj_` followed by 8 hex characters, which also blocks path traversal.

## 2. Sections (both formats)
1. **Research question**, derived from the experiment kind, strategy, objective, and split or fold configuration.
2. **Dataset provenance and coverage**: provider, price side, coverage, candle count, retrieval time, data fingerprint, code version and experiment id.
3. **Strategy definition**: the strategy description and constraints from the registry.
4. **Parameters**: the grid searched, combination counts, objective, min trades, direction, capital, sizing and costs.
5. **Periods**: train, validation and test (optimize), or the walk-forward region, the excluded holdout and each fold's test window. Each period lists its UTC dates, candle count and the underlying's change.
6. **Backtesting assumptions**, verbatim from the result.
7. **Performance metrics**:
   - Optimize: a train, validation and test table, an equity chart for each segment, and the top 10 candidates by train rank.
   - Walk-forward: the stitched out-of-sample metrics, the out-of-sample equity chart and a per-fold table.
8. **Benchmark comparison**: the strategy's return next to the underlying's own price change for each segment. The report states that this is context, not a like-for-like excess return, because the strategy uses fixed size and leverage and trades both long and short.
9. **Overfitting and stability findings**:
   - degradation (test or validation minus train);
   - Spearman rank correlation between train and validation scores;
   - the percentage of parameter sets that were profitable;
   - neighbour stability;
   - the holdout reuse count (optimize);
   - profitable folds, mean train and test Sharpe, walk-forward efficiency and the distinct parameter sets chosen (walk-forward);
   - all engine warnings, verbatim.
10. **Limitations**, a fixed list.
11. **Conclusions**, from the templates in §1.

## 3. Formats
- **HTML** (`/api/v1/research/reports/{id}/html`):
  - One self-contained file: inline CSS and inline SVG equity charts downsampled to at most 600 points for display only. No JavaScript, no external fonts, images or CDNs.
  - Served with a restrictive Content-Security-Policy.
  - The `@media print` rules switch to a light theme and avoid page breaks inside tables and charts. Print it and choose "Save as PDF" to get a PDF without any paid service.
- **Markdown** (`/{id}/markdown`): the same sections as tables and lists. Charts are replaced by a one-line note with the start and end equity.
- Add `?download=1` to either endpoint to save it as a file.

## 4. Command line
```
cd backend
uv run python -m goldquant.research.reports --list
uv run python -m goldquant.research.reports rj_184ee571                 # → data/reports/goldquant-report-rj_184ee571.html
uv run python -m goldquant.research.reports rj_184ee571 --format md --out report.md
```
`data/reports/` is inside the gitignored `backend/data/`.

## 5. Sharing
Reports contain derived statistics, an equity curve and the dataset fingerprint. They do not contain raw candles. Even so, a report describes a third-party dataset, so keep reports personal. If you show one in a portfolio, include its disclaimer, and never attach the underlying data.

## 6. Reproducing a report
A report always reflects its saved result exactly. To reproduce the result itself:
1. Re-ingest the same data and check that the dataset fingerprint matches.
2. Submit the saved `request` again to `POST /api/v1/research/jobs` with the same code version.

The engine is deterministic: there are no random seeds, and ties are broken by grid order. Holdout-reuse counts are tracked per server process, so they can differ between runs.
