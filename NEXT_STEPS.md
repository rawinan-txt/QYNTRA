# Next Steps

## Data gap (unchanged, time-boxed 2 h)
2026-10-01 → today is missing. Plan: one gentle off-peak Dukascopy retry for `--start 2026-10 --end now`. If it is blocked, evaluate free, legally permitted manual CSV sources (Dukascopy web export, HistData — check terms first) behind a generic `--from-csv` importer. Otherwise ship with 2023-01 → 2026-09 and keep the coverage label visible.

## Backtesting follow-ups (Phase 2 known limitations)
1. Margin model is minimal: leverage cap + zero-equity stop-out (fixed in `b0e679b`). No maintenance-margin level.
2. No swap/financing. Spread is a constant, BID-only. Slippage is fixed.
3. Results are not persisted (`GET /backtests/{id}` planned). The response includes every equity point (~22k on full H1, ≈1 MB). Consider downsampling for the UI.
4. The chart loads at most 20,000 candles, so on full-history H1 the oldest trades have no markers (a notice is shown).
5. Single position, market orders only.

## Research follow-ups (Phase 3 known limitations)
1. The holdout has been looked at. Every further experiment on the 2025-12-31 → 2026-09-30 test window weakens it (`holdout_reuse_count` only counts within one server process). Fresh data (the Oct–Dec 2026 gap) would be the only genuinely new holdout.
2. Grid search only. No deflated Sharpe / PBO statistic. Walk-forward picks the train-best without an inner validation split. `min_trades` is not scaled to the window length.
3. One instrument and one strongly trending history: the regime dominates. Results restart with fresh capital per segment.
4. Jobs are in memory (lost on restart). Completed results are saved in `backend/data/research/` (local, gitignored, never publish). Since Phase 5, saved results can be re-opened from **Saved reports** and exported as HTML or Markdown reports.
5. Cancel and budget checks run between evaluations (≤ ~50 ms granularity on H1).

## Paper trading follow-ups (Phase 4 known limitations)
1. Market orders only (no pending limit/stop entries). No partial closes. Margin is fixed at the entry price. No swap.
2. Intrabar path unknown: SL-first, and the stop-out is evaluated after SL/TP within a candle.
3. Fills always succeed at the modelled price. Constant spread on BID-only history.
4. The replay only shows candles. Indicators would have to be computed client-side from revealed candles (not added yet).
5. Single-user local app: no authentication. `paper.db` is personal and local (gitignored).

## Upcoming milestones (toward 2026-12-08)
1. Phase 5 done (2026-12-04): polish, research reports, portfolio docs. Remaining before 2026-12-08: optional data-gap retry, choose a licence, add the repo URL to the README.

## Cinematic layer follow-ups
1. Performance was measured on one machine (integrated AMD GPU, 60 Hz, headless Edge). Not tested: high-refresh displays, discrete or very old GPUs, Safari or Firefox.
2. The hero needs `OffscreenCanvas` in a worker. Older browsers get the static SVG fallback rather than a main-thread renderer.
3. A new optimization run was deliberately not part of QA, because every run re-evaluates the final holdout. Optimization views were verified on saved results.
4. Still no DOM-level component tests. Motion and order-acknowledgement behaviour are covered by pure helpers plus browser checks.
5. Golden coin: the low quality tier and the adaptive downgrade are covered by unit tests only; no low-end device was available. At steep tilts the engraved relief can shimmer slightly (per-pixel normals, no supersampling). The first WebGL init on a cold GPU process takes about 2 s in the worker; the SVG coin covers that time.

## UX overhaul follow-ups
1. No DOM-level component tests: the Vitest environment is `node`, and jsdom would be a new dependency. Dialog, drawer and tab behaviour is covered by pure helpers plus browser checks.
2. The Overview's "recent jobs" list only knows jobs from the current server process (jobs live in memory). Saved results come from disk.
3. The replay chart still shows no indicators. The Terminal marker filter is display-only.
4. Desktop sidebar from 1024 px; tablets use the drawer. No page-level horizontal overflow at 375–1920 px (verified); dense tables on phones are not yet tuned column by column.

## Phase 5 follow-ups
1. Reports are generated from saved results only. Experiments run before Phase 5 already have files; failed or cancelled jobs produce none.
2. Charts in the HTML report are static SVG (downsampled to ≤ 600 points for display). The Markdown report has no charts.
3. The main bundle is 428 kB (136 kB gzip), mostly lightweight-charts; Research and Paper load lazily.

## Rebrand follow-ups (QYNTRA)
1. `docs/screenshots/paper-confirm.png` and `research-optimize.png` still show the old "GoldQuant Lab" header and pre-Obsidian-Champagne colours (`paper.png` and `research-walkforward.png` were recaptured read-only on 2026-12-05). Recapturing them needs a new QA paper order or a holdout-touching optimization view.
2. Internal identifiers keep the old name for compatibility (`goldquant` package, `GOLDQUANT_*` env vars). Rename only with a deliberate, tested migration.
3. The old folder `<projects>\goldquant-lab` is still on disk as a backup. Delete it manually once you no longer need it.

## Public portfolio note
Never host the dataset publicly. A public demo should use screenshots or video, or require viewers to run ingestion locally.

## Obsidian Champagne follow-ups
1. The HTML research report (generated server-side) still uses its own print styling. It was intentionally left unchanged because it is backend output.
2. Disabled gold buttons (40–45 % opacity) read as muted bronze. They are WCAG-exempt and legible, but a dedicated disabled token could look cleaner.
3. Only Edge (Chromium) was checked visually. Firefox and Safari form-control rendering (date inputs, checkbox accent) is untested.

