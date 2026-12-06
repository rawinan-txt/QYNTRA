# QYNTRA — Research Methodology (Phase 3: Optimization & Overfitting)

Owner: Lead Architect. Normative for `goldquant.research`. The wire format is `docs/API_CONTRACT.md` v1.3 ("Research"). Every evaluation uses the Phase 2 engine and its rules in `docs/BACKTESTING.md` without modification.

> Research output describes **historical** behaviour under stated assumptions. A good in-sample, validation or even test result does not make a strategy profitable or reliable. Optimizing many parameter sets on one price history finds noise as well as signal. The tools below exist to **measure** that risk, not to remove it.

## 1. Dataset & provenance
- Only the locally stored, validated Dukascopy BID candles via `MarketDataService.frame(symbol, timeframe)`, optionally filtered by `start`/`end` (inclusive, on candle open time). Call this range **R**, with `n` bars. No downloads.
- Every result records: provider, `retrieved_at`, timeframe, `n`, first/last candle time, and a **dataset fingerprint** (`sha256` over the `ts, open, high, low, close` float64/int64 bytes of R, first 16 hex chars). The code version (`goldquant.__version__`) and the fully resolved request are stored too.
- Results are written locally to `backend/data/research/{job_id}.json` (gitignored). They are derived from third-party market data, so they are never committed or published.

## 2. Chronological splits (never shuffled)
Bar-index split of R: `a = floor(n·train_pct/100)`, `b = a + floor(n·validation_pct/100)`.

| Segment | Bars | Purpose |
|---|---|---|
| Train | `[0, a)` | rank all candidates (in-sample) |
| Validation | `[a, b)` | choose among finalists (out-of-sample for train, but used for selection) |
| Test (holdout) | `[b, n)` | evaluate the **frozen** selection **once** (true out-of-sample) |

Defaults 60/20/20. Allowed: train 40–80, validation 10–30, test 10–30, summing to 100. Each segment needs ≥ 50 bars, and train needs ≥ `max_warmup(grid) + 50` bars, otherwise `INSUFFICIENT_DATA`.

### 2.1 Segment evaluation (no leakage)
To evaluate a parameter set on bars `[s, e)`:
1. Compute the strategy target on the **prefix** `frame[0:e]` only. Indicator warm-up may use bars before `s`: that is legitimate past information, so early segments are not starved. Bars at or after `e` are never passed in.
2. Run the engine on bars `[s, e)` with `initial_target = target[s−1]` (0 if `s = 0`). Only transitions **inside** the window trigger orders. Signals still fill at the next bar's open.
3. Each segment starts **flat with fresh `initial_capital`**. Positions never carry across segments, and an open position is closed at `close[e−1]` (`end_of_data`).
4. Segment metrics are the Phase 2 metrics on that window, plus `annual_return_pct = total_return_pct / years` (simple, not compounded; `years` = window span ÷ 365.25 d). This makes windows of different lengths comparable.

### 2.2 Holdout isolation (structural)
- The selection phase (grid on train + validation) receives **only** `frame[0:b]`. The test bars are not passed to it at all.
- The test evaluation runs **after** the selection is frozen. It sees the full frame, but cannot change the selection: there is no feedback path.
- Required test: changing any candle in `[b, n)` leaves every train/validation number and the selected parameters byte-identical.
- Re-using the holdout across many experiments is still a form of overfitting. The server counts previous completed optimize jobs in this process with the same fingerprint, timeframe and split (`holdout_reuse_count`) and warns when it is > 0.

## 3. Parameter search space
- Grid per parameter: `{start, stop, step}`, inclusive, values `start + k·step ≤ stop + 1e-9`. `int` params need integer start/step. Floats are rounded to 6 dp. Every value must be within the strategy's ParamSpec `[min, max]`, otherwise `INVALID_PARAMS`. A param missing from the grid is fixed at its default. `step > 0`, and `start ≤ stop`.
- Order: Cartesian product in ParamSpec order, values ascending (lexicographic). Combinations violating constraints (`fast < slow`; `oversold < exit_level < overbought`) are **filtered and counted** (`invalid_skipped`).
- **Limits (no silent truncation, which would bias the search):** raw product ≤ 100,000. Valid combinations ≤ `max_combinations` (request, default 300, hard max 1,000), otherwise `GRID_TOO_LARGE`. Walk-forward: `valid × folds ≤ 5,000` evaluations, otherwise `GRID_TOO_LARGE`.
- Default grids:
  - `ema_cross`: fast 5–50 step 5, slow 20–200 step 20.
  - `rsi_reversion`: period 7–21 step 7, oversold 20–35 step 5, overbought 65–80 step 5, exit_level 50 (fixed).

## 4. Objective & selection (optimize)
- Objective (`objective`): `sharpe` (default) | `total_return` (`total_return_pct`) | `profit_factor` | `return_over_drawdown` = `total_return_pct / max(|max_drawdown_pct|, 1)`.
- **Eligible on a segment**: `total_trades ≥ required`, not `stopped_out`, and score not null. Train requires `min_trades` (default 10, 1–1,000). Validation requires `max(1, ceil(min_trades × val_bars / train_bars))`.
- Steps:
  1. Evaluate every valid combination on Train and on Validation. Validation numbers for non-finalists are diagnostics only.
  2. **Finalists** = top `finalists` (default 10, 1–50) train-eligible candidates by train score.
  3. **Selected** = the validation-eligible finalist with the highest validation score. Ties go to the higher train score, then the earlier lexicographic position.
  4. **Freeze**, then evaluate once on Test.
  - If no finalist is validation-eligible: `selected = null`, the test is **not run**, and a warning is added.
- Ranking ties anywhere are broken by lexicographic parameter order, so results are fully deterministic.

## 5. Overfitting & stability indicators
For the selected configuration (train / validation / test):
- `sharpe`, `annual_return_pct`, `max_drawdown_pct`, `total_trades`, `win_rate_pct`, `profit_factor`.
- **Degradation**: `sharpe_val_minus_train`, `sharpe_test_minus_train`, `annual_return_val_minus_train`, `annual_return_test_minus_train`, `max_dd_test_minus_train` (percentage points). `sharpe_retention_test = test_sharpe / train_sharpe` (null if train Sharpe ≤ 0).

For the whole search:
- `n_trials` = combinations evaluated (multiple-testing context: the best of many trials is biased upward).
- `spearman_train_validation`: Spearman rank correlation of train score against validation score over candidates with both scores defined (null if < 5). Near 0 or negative means the train ranking does not carry over to unseen data.
- `pct_profitable_train`, `pct_profitable_validation`: share of evaluated candidates with `total_return_pct > 0`.
- `neighbor_stability`: mean train score of the selected candidate's grid neighbours (±1 step in exactly one parameter, valid and train-eligible) ÷ its own train score. Null if its score ≤ 0 or it has no neighbours. Near 1 = plateau (more robust); well below 1 = isolated spike (fragile).
- `selected_train_rank`: train rank of the selected candidate (1 = best).
- **Regime benchmark**: every window reports `underlying_change_pct` (the underlying's own move, first open → last close). If ≥ 80% of candidates are profitable in-sample, a warning says the regime, not parameter skill, is the likely driver. Example from this dataset: gold more than doubled between 2023 and 2026, and ~99% of the default EMA grid was profitable on train.

## 6. Walk-forward analysis
- Region: `[0, h)`, where `h = n − floor(n·test_pct/100)`. **The final holdout is excluded from walk-forward**, so it stays untouched.
- Params: `folds` k (2–12, default 5), `mode` `rolling` (default) | `expanding`, `initial_train_pct` (20–80, default 50).
- `L = h`, `T = floor(L·(1 − initial_train_pct/100) / k)`, `W = L − k·T` (initial train length). Fold `i = 0..k−1`:
  - test window `[W + i·T, W + (i+1)·T)`. Test windows are contiguous, non-overlapping, and the last one ends at `L`.
  - train window: expanding `[0, W + i·T)`; rolling `[i·T, W + i·T)` (constant length W).
  - Every train window ends exactly where its test window begins, and every test window lies strictly after its train window.
- In each fold: evaluate all valid combinations on the train window (§2.1, prefix ends at the train end). Select the best train-eligible score (`min_trades` applies to each train window as given). **Freeze**, then evaluate on the test window (prefix ends at the test end).
- Out-of-sample stitching: fold `i`'s test run starts with the equity at the end of fold `i−1`'s test run (fold 0 uses `initial_capital`). The concatenated test curves form one continuous OOS equity curve. A fold with no eligible candidate stays flat, carries the equity forward, and gets a warning. A fold whose test run stops out ends the walk-forward early (equity ≤ 0), with a warning.
- Aggregates: OOS `total_return_pct`, `annual_return_pct`, `sharpe_ratio`, `max_drawdown_pct`, trades and win rate on the stitched curve and trades. `mean_train_sharpe`, `mean_test_sharpe`, `profitable_folds`. **Walk-forward efficiency** = OOS annual return ÷ mean train annual return (null if the latter ≤ 0). `distinct_param_sets`, plus the min/max chosen value per parameter.

## 7. Computation, safety & reproducibility
- Everything runs locally in a **single background worker thread**, one job at a time (`RESEARCH_BUSY` otherwise). Jobs are cancellable (checked between evaluations). There is a wall-clock budget, `time_budget_s` (default 120, max 600). Exceeding it **fails** the job (`BUDGET_EXCEEDED`) rather than returning a partial, biased grid.
- Progress is reported as evaluations done / total, plus the phase. The last 10 jobs are kept in memory.
- Indicators are cached per unique period within a job. Results must equal the uncached Phase 2 strategy targets (tested).
- Determinism: identical request + identical dataset ⇒ identical result (except `id`/timestamps). No randomness is used anywhere.
- Memory: candidate rows hold metrics only. Equity curves are returned only for the selected configuration (train/val/test) and the walk-forward OOS curve.

## 8. Known limitations (shown in the UI)
Single instrument and history (XAU/USD 2023-01 → 2026-09). The regime mix inside each split dominates the results. Grid search only (no random/Bayesian search, no deflated-Sharpe or PBO statistic). Costs are the Phase 2 constants. Each segment restarts with fresh capital. Walk-forward uses train-best selection without an inner validation split. The holdout loses value every time it is looked at. Past performance does not guarantee future results.
