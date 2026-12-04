# Methodology Summary

This is a readable summary of how GoldQuant Lab simulates and evaluates strategies. The normative specifications are [`BACKTESTING.md`](BACKTESTING.md), [`RESEARCH.md`](RESEARCH.md) and [`PAPER_TRADING.md`](PAPER_TRADING.md). If this page disagrees with them, they win.

> Historical simulation only. Nothing here is investment advice, and no strategy in this project is claimed to be profitable or reliable.

## 1. Data

- Source: Dukascopy free historical datafeed, hourly **BID** candles, XAU/USD, stored locally as validated Parquet. Used for personal research only and never redistributed.
- Time: UTC everywhere. A candle's `t` is the epoch second of its open.
- Validation at ingestion: flat zero-volume (market-closed) bars are dropped. Rows with inconsistent OHLC, non-positive prices or duplicate timestamps are rejected. Close-to-close jumps over 10% are counted but kept. The report is stored in `meta.json`.
- H4 and D1 are resampled from H1 and aligned to UTC (open = first, high = max, low = min, close = last, volume = sum). Empty buckets are omitted.
- There is no ASK feed. ASK is modelled as `BID + spread`.

## 2. Execution model

Normative: [`BACKTESTING.md` section 4](BACKTESTING.md).

- A strategy is a pure causal function from candles to a target position in {-1, 0, +1}. Value `i` may use only candles `0..i`.
- On a change of target at bar `i`, the order fills at the **open of bar `i+1`**. A signal on the last bar is ignored; an open position is closed at the last close (`end_of_data`).
- Per-bar order: pending orders at the open, gap check, intrabar SL/TP, mark-to-market at the close, then evaluate the next signal.
- Reversal closes and opens at the same open, and both sides pay costs.

## 3. Costs and fill prices

Defaults: spread 0.30, slippage 0.10 (USD per ounce), commission 3.50 USD per lot per side. One lot is 100 oz.

| Fill | Price |
|------|-------|
| Long entry (at ask) | open + spread + slippage |
| Long exit (at bid) | bid reference - slippage |
| Short entry (at bid) | open - slippage |
| Short exit (at ask) | bid reference + spread + slippage |

Intrabar take-profit fills are limit fills and pay no slippage. Gap fills, stop-loss fills and signal fills pay slippage. Spread and slippage are inside the fill prices; commission is deducted from cash on each fill. There is no swap or financing.

## 4. SL/TP and stop-out

- `stop_loss` and `take_profit` are USD-per-ounce distances from the entry fill. Triggers use BID candles: a long triggers on `low <= SL` / `high >= TP`; a short on `high + spread >= SL` / `low + spread <= TP`.
- **SL-first rule:** candle data does not reveal the intrabar path, so if SL and TP are both touched in one candle, the stop is assumed to fill first. This is deliberately pessimistic.
- **Stop-out:** at entry the engine solves for the BID level at which mark-to-market equity reaches zero. Equity is linear in the BID, so this is closed-form. That level acts as a protective stop, and the tighter of it and the user's SL is used. After a stop-out the run halts and the result is flagged `stopped_out`. Final equity can be slightly negative because of slippage and gaps; this is reported rather than hidden.

## 5. Sizing and leverage caps

Lots are rounded down to 0.01 and then capped at `min(100, floor(equity * max_leverage / (open * 100)))` (default `max_leverage` 100). Capped entries and entries skipped because the size rounds below 0.01 lot are counted and shown. Modes: `fixed_lots`, `risk_percent` (requires a stop loss) and `percent_equity`.

## 6. Metrics (as implemented in `backend/src/goldquant/backtest/metrics.py`)

- **Equity** is marked to market at each bar close: longs at the bid, shorts at the ask, without slippage.
- **Drawdown** at bar `i` is `(equity[i] / running peak - 1) * 100`; max drawdown is its minimum, and the USD version is the largest peak-to-trough drop.
- **Total return** is `(final / initial - 1) * 100`. **CAGR** is `(final / initial)^(1 / years) - 1`, where `years = (t_last - t_first) / (365.25 * 86400)`. It is null if the span is under 30 days or final equity is not positive.
- **Sharpe ratio** (risk-free rate 0): per-bar simple returns `r = equity[i] / equity[i-1] - 1`; `Sharpe = mean(r) / std(r, ddof=1) * sqrt(bars_per_year)`, with `bars_per_year = (n_bars - 1) / years`. This uses the actual bar density of the data (market-closed hours have no bars), not a fixed 252 or 365. It is null for fewer than 3 bars, zero variance, or if equity ever reaches zero or below (returns change sign and the statistic becomes meaningless).
- **Win rate**, **profit factor** (sum of winning net P&L / absolute sum of losing net P&L, null with no losers), average/largest win and loss, total commission, **exposure** (percentage of bars with an open position at the close), skipped and capped entries.
- Research segments also report `annual_return_pct = total_return_pct / years` (simple, not compounded), so windows of different length are comparable.

## 7. Train / validation / test and holdout isolation

Normative: [`RESEARCH.md` sections 2 to 4](RESEARCH.md).

- Splits are chronological by bar index (default 60 / 20 / 20), never shuffled.
- Every parameter set is evaluated on the **prefix** of data that ends at the segment end. Indicator warm-up may use earlier bars (legitimate past information), but later bars are never passed in. Each segment starts flat with fresh capital.
- Selection: rank all candidates on train, keep the top `finalists`, choose the best finalist on validation, **freeze**, then evaluate once on test. Ties break deterministically by train score, then parameter order.
- **Holdout isolation is structural:** the selection phase receives only `frame[0:b]`, so test candles are not available to it. A test overwrites every test candle and checks that all train/validation numbers and the selected parameters stay byte-identical.
- The holdout still loses value every time it is looked at. The server counts earlier completed optimize jobs in the same process with the same dataset fingerprint, timeframe and split (`holdout_reuse_count`) and warns when it is above zero. The counter does not persist across restarts.
- Grid limits are hard errors (`GRID_TOO_LARGE`) rather than silent truncation, which would bias the search.

## 8. Walk-forward

Normative: [`RESEARCH.md` section 6](RESEARCH.md).

- The final holdout is excluded from the walk-forward region.
- With `k` folds and an initial train share, each fold optimizes on its train window, freezes the best train-eligible candidate and evaluates it on the next, strictly later, test window. Test windows are contiguous and non-overlapping.
- Rolling mode keeps the train length constant; expanding mode grows it from bar 0.
- Fold test runs are stitched: each starts with the previous fold's ending equity, giving one continuous out-of-sample curve.
- Aggregates include OOS return, Sharpe and drawdown, mean train vs. mean test Sharpe, profitable folds, and **walk-forward efficiency** (OOS annual return / mean train annual return, null if the latter is not positive).

## 9. Stability and overfitting diagnostics

- `n_trials`: number of combinations evaluated. The best of many trials is biased upward.
- **Spearman rank correlation** between train and validation scores across candidates. Near zero or negative means the in-sample ranking does not carry over.
- **Neighbour stability:** mean train score of the selected candidate's grid neighbours divided by its own. Near 1 is a plateau; well below 1 is an isolated spike.
- **Percentage profitable** on train and validation.
- **Degradation:** differences in Sharpe, annual return and drawdown between train, validation and test, and `sharpe_retention_test`.
- **Regime warning and benchmark:** each window reports the underlying's own move. If at least 80% of candidates are profitable in-sample, a warning states that the market regime is the likely driver rather than parameter skill.

### Example from this dataset (quoted from [`PROGRESS.md`](../PROGRESS.md), Phase 3)

These are historical, in-sample/out-of-sample figures on one strongly trending history. They are not predictive and do not show that the strategy is reliable.

- On the default EMA grid, about 99% of parameter sets were profitable in-sample, which indicates that the 2023 to 2026 gold uptrend drives results more than parameter choice.
- Walk-forward stitched out-of-sample return was +114% (2024-07-03 to 2025-12-31). Gold's own BID price rose about +85% over that same window, and +137% over the whole walk-forward region (2023-01-02 to 2025-12-31, which includes the training years). On a strategy with fixed size and leverage these are context, not a like-for-like excess return.
- Default optimize run (H4, 60/20/20): selected fast 15 / slow 20, Sharpe 1.27 (train), 2.07 (validation), 1.08 (test); test +53.5% while gold fell 4.0% in that window. The holdout had already been inspected during development.

## 10. Paper-trading broker model

Normative: [`PAPER_TRADING.md`](PAPER_TRADING.md). Fill prices, contract size and SL/TP conventions match the backtester.

- **Replay cursor:** the index of the last revealed candle, persisted by timestamp. Advance is driven by the client, with no server clock. Every endpoint returns only candles at or before the cursor; nothing derived from future candles (including remaining counts) is exposed.
- **Orders:** market orders and close requests submitted at candle `i` fill at the open of `i+1`. SL/TP are absolute exit-side levels, validated at submission and again at fill; an invalid level at fill rejects the order rather than silently changing it.
- **Per candle:** pending orders, gap check, intrabar SL/TP (SL-first), stop-out, then mark-to-market and an equity snapshot.
- **Margin:** `lots * 100 * entry / leverage`, fixed at entry; orders are checked against free margin and commission at fill.
- **Stop-out:** portfolio equity is linear in the BID, so the liquidation price `b*` is solved directly. All positions are liquidated at `b*` with slippage when equity falls to the stop-out share of used margin (default 50%).
- **Negative-balance protection:** a negative balance after liquidation is restored to zero by a recorded adjustment, and the session becomes `blown`.
- **Persistence:** SQLite in WAL mode, one transaction per mutation, sessions survive restarts.

## 11. Known biases and limitations

- **Single instrument, single regime.** XAU/USD 2023 to 2026 is a strong uptrend, and the regime mix in each split dominates results.
- **Holdout contamination.** The test window has been examined during development. Only genuinely new data would restore a clean holdout.
- **Multiple testing.** Grid search with ranking on the same history inflates the best result. No deflated Sharpe or probability-of-backtest-overfitting statistic is implemented.
- **Simplified execution.** BID-only data with a constant spread and fixed slippage, no swap or financing, no liquidity limits, fills always succeed at the modelled price, one position at a time, market orders only.
- **Unknown intrabar path.** SL-first is a convention, not knowledge. The stop-out in paper trading is evaluated after SL/TP within a candle.
- **Fresh capital per segment.** Segments restart with new capital and do not carry positions, so they are not a single continuous account (except in the stitched walk-forward curve).
- **Walk-forward selection** uses the train-best candidate without an inner validation split.
- **Data coverage.** The dataset ends 2026-09-30, and provider data can contain errors despite validation.
