# GoldQuant Lab — Backtesting Methodology (Phase 2)

Owner: Lead Architect. This document defines the **quantitative rules** of the engine. `docs/API_CONTRACT.md` (v1.1) defines the wire format. If they disagree, fix the doc first, then the code.

> Historical simulation only. A profitable backtest does **not** imply future profitability. Results depend on the assumptions below, on data quality and on the chosen period. Nothing here places real orders.

## 1. Data
- Source: the locally stored, validated Dukascopy **BID** candles served by `MarketDataService.frame(symbol, timeframe)`. No other read path. No downloads during a backtest.
- Candles are sorted ascending, and `ts` = UTC epoch seconds of the candle open. Optional `start`/`end` filter on `ts` (inclusive).
- The ASK is modelled as `BID + spread` (see §5). There is no real ask feed.

## 2. Contract & units (XAU/USD)
| Item | Value |
|------|-------|
| Price unit | USD per troy ounce |
| 1 standard lot | **100 troy oz** (`CONTRACT_SIZE = 100`) |
| Lot step / minimum | 0.01 lot (1 oz) |
| P&L | `(exit_price − entry_price) × qty_oz × dir`, where `dir = +1` long and `−1` short; `qty_oz = lots × 100` |
| Account currency | USD |
| Leverage / margin | No financing/swap. Entry size is capped by `max_leverage` (default 100×, notional ÷ equity) and 100 lots (§7). **Stop-out** at zero equity (§6.1). If equity ≤ 0 no new positions are opened ("ruin") |

## 3. Strategy interface
A strategy is a **pure, causal** function from candles to a *target position* series:

```
class Strategy(Protocol):
    id: str                      # "ema_cross" | "rsi_reversion"
    def params_spec() -> list[ParamSpec]
    def target(candles: DataFrame, params) -> ndarray[int8]   # values in {-1, 0, +1}, len == len(candles)
```
- `target[i]` may use **only** `candles[0..i]` (open/high/low/close of bar *i* inclusive, i.e. after bar *i* has closed). Required test: computing `target` on a truncated frame `candles[0..k]` gives the same values for indices `0..k` as on the full frame (no look-ahead).
- Warm-up bars (indicator undefined) → `0`.
- The engine applies the direction filter after the strategy: `long_only` maps −1→0, `short_only` maps +1→0.

### 3.1 Indicators (must match exactly; verified against hand calculations)
- **EMA(n)** of close: `α = 2/(n+1)`. Seed `EMA[n−1] = SMA(close[0..n−1])`, then `EMA[i] = α·close[i] + (1−α)·EMA[i−1]`. Undefined (NaN) for `i < n−1`.
- **RSI(n)** (Wilder) on close: `Δ_i = close[i] − close[i−1]`, `gain = max(Δ,0)`, `loss = max(−Δ,0)`. Seed `avgGain[n] = mean(gain[1..n])`, `avgLoss[n] = mean(loss[1..n])`, then `avg[i] = (avg[i−1]·(n−1) + x[i]) / n`. `RSI = 100 − 100/(1 + avgGain/avgLoss)`. If `avgLoss = 0`: RSI = 100 if `avgGain > 0`, else 50. Undefined for `i < n`.

### 3.2 `ema_cross` — EMA crossover (trend following)
Params: `fast` (int, default 20, 2..500), `slow` (int, default 50, 3..1000). Constraint `fast < slow`.
- Cross up at *i*: `fast[i] > slow[i]` and `fast[i−1] ≤ slow[i−1]`. Cross down is the mirror.
- Target is `0` until the first cross. After that it is `+1` while the last cross was up and `−1` while the last cross was down. (The strategy never enters in the middle of a pre-existing trend at the start of the data.)

### 3.3 `rsi_reversion` — RSI mean reversion
Params: `period` (int, default 14, 2..200), `oversold` (float, default 30, 1..49), `overbought` (float, default 70, 51..99), `exit_level` (float, default 50, 1..99). Constraint `oversold < exit_level < overbought`.
State machine evaluated bar by bar on `RSI[i]` (state starts at 0):
- state 0: `RSI < oversold` → +1; `RSI > overbought` → −1.
- state +1: `RSI ≥ exit_level` → 0.
- state −1: `RSI ≤ exit_level` → 0.
- `target[i]` = state after processing bar *i*. NaN RSI keeps state 0.

## 4. Execution timing (no look-ahead)
- The engine acts only on **transitions**: if `target[i] ≠ target[i−1]` (where `target[−1] := 0`), an order to move the position to `target[i]` is scheduled for **the open of bar i+1**. A signal from a completed candle never executes earlier than the next candle's open.
- Once a position has exited by SL/TP, it stays flat until the next transition. The engine does not re-enter just because the target is still non-zero.
- Executing a scheduled order with desired side `d`: if the current position side equals `d`, nothing happens. Otherwise, close the current position (if any) and then, if `d ≠ 0`, open a new position on side `d`. A transition to `0` while flat is a no-op.
- Reversal (+1 → −1): the long closes and the short opens at the same open of bar *i+1*. Both fills pay costs.
- A transition on the **last** bar is ignored (there is no next bar). Any open position is closed at the **close of the last bar** with `exit_reason = "end_of_data"` (bid/ask rules from §5 apply, without slippage).

### Per-bar order of operations (bar j)
1. **Execute pending orders** scheduled by bar j−1 at `open[j]` (close first, then open).
2. **Gap check** (only for positions opened *before* bar j): if `open[j]` is already beyond the stop level, exit at `open[j]` (`stop_loss`). Else, if it is beyond the TP level, exit at `open[j]` (`take_profit`).
3. **Intrabar SL/TP** (also on the entry bar): see §6.
4. **Mark-to-market** equity at `close[j]` (§7).
5. **Evaluate transition** at `target[j]`, schedule for j+1 (skipped on the last bar).

## 5. Costs (all per-ounce prices in USD)
Defaults: `spread = 0.30`, `slippage = 0.10`, `commission_per_lot = 3.50` (per lot, **per side**).
| Fill | Price |
|------|-------|
| Long entry (buy at ask) | `open + spread + slippage` |
| Long exit (sell at bid) | `bid_price − slippage` |
| Short entry (sell at bid) | `open − slippage` |
| Short exit (buy at ask) | `bid_price + spread + slippage` |
- `bid_price` is the bar open for signal exits and gap exits, the bid-equivalent trigger level for SL fills (§6), and the bar close for end-of-data exits.
- **Intrabar TP fills are limit fills: no slippage.** SL fills, signal fills and all gap fills (SL or TP, at the open) pay slippage. End-of-data exits pay the spread but no slippage.
- Commission per trade = `commission_per_lot × lots × 2` (entry + exit). It is deducted from cash when each side fills.
- `gross_pnl` uses the cost-inclusive fill prices (spread and slippage are inside the prices). `net_pnl = gross_pnl − commission`.

## 6. Stop loss / take profit
- Params: `stop_loss` and `take_profit` are optional **USD-per-ounce distances** from the **entry fill price** (e.g. `10.0` = $10/oz). Null disables them.
- Levels: long `SL = entry − sl`, `TP = entry + tp`. Short `SL = entry + sl`, `TP = entry − tp`.
- Triggers use BID candles. A long exits at the bid, so it triggers on `low ≤ SL` and `high ≥ TP`. A short exits at the ask, so it triggers on `high + spread ≥ SL` and `low + spread ≤ TP`.
- **Conflict rule (deterministic, pessimistic):** if both SL and TP are touched within the same bar, **SL is assumed to fill first**. TP is never assumed when SL is also touched.
- Fill: at the level (SL pays slippage; TP does not). Gap opens fill at the open (§4 step 2).

### 6.1 Stop-out (added v1.2 after the Phase 3 audit)
- When a position opens, the engine computes the **BID level where mark-to-market equity reaches 0**: long `entry − cash/qty`, short `entry + cash/qty − spread` (the ask then equals `entry + cash/qty`). `cash` is the cash after the entry commission.
- It behaves like a protective stop. The **tighter** of the SL and the stop-out is the effective stop (same gap, intrabar and stop-first rules, with slippage). `exit_reason = "stop_out"`.
- After a stop-out, **trading halts** for the rest of the run. Final equity can be slightly negative (slippage, gaps, exit commission). This is reported, not hidden.

## 7. Position sizing (lots rounded **down** to 0.01, then capped at `min(100, floor(equity × max_leverage ÷ (open × 100)))` and counted in `capped_entries`; if the result is < 0.01 the entry is skipped and counted in `skipped_entries`)
| Mode | Lots |
|------|------|
| `fixed_lots` | `lots` (0.01..100) |
| `risk_percent` | `equity × risk_percent/100 ÷ (stop_loss × 100)`. **Requires `stop_loss`** |
| `percent_equity` | `equity × percent/100 ÷ (entry_reference_price × 100)`, where `entry_reference_price = open[j]` of the fill bar |
`equity` = cash at the moment of entry (after any close on the same open). The open position has no unrealized part at that point.

## 8. Equity & metrics
- Cash changes only on fills: realized gross P&L ± commission.
- **Mark-to-market equity** at each bar close: `cash + unrealized`, where a long is valued at `close − 0` (bid) and a short at `close + spread` (ask), without slippage. One equity point per bar in the backtest range.
- `drawdown_pct[i] = (equity[i] / max(equity[0..i]) − 1) × 100` (≤ 0).
- `total_return_pct = (final_equity / initial_capital − 1) × 100`.
- `max_drawdown_pct = min(drawdown_pct)` (≤ 0). `max_drawdown_usd` = the largest peak-to-trough drop in USD.
- **Sharpe ratio** (annualized, risk-free = 0): per-bar returns `r_i = equity[i]/equity[i−1] − 1`. `Sharpe = mean(r)/std(r, ddof=1) × √(bars_per_year)`, where `bars_per_year = (n_bars − 1) / years` and `years = (ts_last − ts_first) / (365.25·86400)`. Null if fewer than 3 bars, `std = 0`, or **equity ever ≤ 0** (returns change sign across zero and become meaningless). `stopped_out` = true when that happens.
- `win_rate_pct` = trades with `net_pnl > 0` ÷ total trades × 100 (null if 0 trades).
- `profit_factor` = Σ positive net_pnl ÷ |Σ negative net_pnl|. Null if there are no losing trades.
- Also: `total_trades`, `winning_trades`, `losing_trades`, `avg_trade_usd`, `avg_win_usd`, `avg_loss_usd`, `largest_win_usd`, `largest_loss_usd`, `total_commission_usd`, `exposure_pct` (% of bars with an open position at the close), `skipped_entries`, `capped_entries`, `stopped_out`, `cagr_pct` (null if the span is < 30 days or final equity ≤ 0).

## 9. Known simplifications (shown to the user)
BID-only data with a constant modelled spread. No swap/financing or liquidity limits; the margin model is only the leverage cap plus the zero-equity stop-out. Fills always succeed at the modelled price. Intrabar path unknown → SL-first rule. One position at a time. Fixed slippage. Past results are not indicative of future results.
