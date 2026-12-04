# GoldQuant Lab — Historical Paper Trading (Phase 4)

Owner: Lead Architect. Normative for `goldquant.paper`. The wire format is `docs/API_CONTRACT.md` v1.4 ("Paper trading"). Conventions (contract size, BID/ASK, fill prices, SL/TP triggers) are the **same as `docs/BACKTESTING.md`** unless stated here.

> Simulation on **historical** data only. No live prices, no broker connection, no real orders or money. Simulated fills are idealised (see §9). Paper results do not predict real trading results.

## 1. Data & replay cursor
- Candles: `MarketDataService.frame("XAUUSD", timeframe)` (local validated Dukascopy BID; H1/H4/D1). No downloads.
- A session has a **cursor**: the index of the **last revealed (closed) candle**. Revealed = candles `0..cursor`. **Everything after the cursor is the future** and must never leave the backend.
- The cursor is persisted as `cursor_t` (that candle's open time) and resolved to an index on every request (`searchsorted`). This survives re-ingestion.
- Creating a session with `start`: `cursor = (index of the first candle with t ≥ start) − 1`. At least **50 revealed history candles** are required before `start`, and at least **1 candle after** it (otherwise `INSUFFICIENT_DATA`). `start` outside the data range → `INVALID_RANGE`.
- **Advance** (`Next` / `Play`): reveals candle `cursor+1` and processes it (§4), up to `steps` (1–50) candles per call. It stops early at end of data or when the account becomes inactive (§6). There is **no server-side clock or background task**: Play is the client calling advance at the chosen speed, one request at a time.
- **No-leak rule (enforced server-side, tested):** every paper endpoint returns only candles with `t ≤ cursor_t`, and no field may be derived from unrevealed candles. That includes the session's `data_last_t` (reported only as `has_next: bool`), counts of remaining candles, and SL/TP previews. Error messages must not reveal future prices or times.
- Indicators (if the UI draws any) are computed client-side from revealed candles only.
- **Frontend rule:** the Paper workspace uses `/api/v1/paper/*` only, never `/ohlc`. While it is active, the app must not hold full-history candles: the Terminal workspace (which loads `/ohlc`) is unmounted while Paper is open. Since the UX overhaul (five workspaces, `frontend/src/app/navigation.ts`): Terminal and Paper are never mounted at the same time. Overview, Research and Library never call `/ohlc`, and there is no module-level cache of `/ohlc` responses. Overview shows dataset coverage times from `/datasets`, never prices. Leaving Paper unmounts nothing on the backend; the shell remembers the open session id and resumes it.

## 2. Contract & prices
- 1 lot = 100 oz. Lots per order: 0.01–100, step 0.01 (rounded **down**; < 0.01 → `INVALID_ORDER`).
- ASK = BID + `spread`. Session config defaults: spread 0.30, slippage 0.10 (USD/oz), commission 3.50 USD per lot **per side**, leverage 100 (1–500), stop-out level 50 % (10–100), initial balance 10,000 USD (100–10,000,000).
- **Fills** (per BACKTESTING §5): buy (open long / close short) at `bid_ref + spread + slippage`. Sell (open short / close long) at `bid_ref − slippage`. `bid_ref` = the candle open for market orders and gap fills, or the trigger level (BID scale) for SL and stop-out fills. **TP fills have no slippage.** Session-finish closes use the last revealed close, with spread and no slippage.

## 3. Orders & timing (no impossible fills)
- **Market orders** (`buy` / `sell`, `lots`, optional `stop_loss`, `take_profit`) and **close requests** (per position) submitted while the cursor is at candle `i` are **pending**. They fill at the **open of candle i+1**, during the next advance, in submission order. Pending orders can be cancelled before that.
- **SL/TP are absolute price levels on the exit side**: a long exits at the BID, so long SL/TP are BID levels; a short exits at the ASK, so short SL/TP are ASK levels.
- Validation at submission, against the reference `ref` = last revealed close (BID): buy needs `SL < ref + spread` and `TP > ref + spread`. Sell needs `SL > ref` and `TP < ref`. Otherwise `INVALID_ORDER`.
- Re-validation at fill against the actual fill price (buy: `SL < fill`, `TP > fill`; sell: `SL > fill`, `TP < fill`). If it fails (e.g. a gap), the order is **rejected** (event `order_rejected`, reason `sl_tp_invalid_at_fill`). The order is never silently modified.
- Modify SL/TP of an open position (`PATCH`): validated against the last revealed close using the same exit-side rule (long: `SL < close`, `TP > close`; short: `SL > close + spread`, `TP < close + spread`). It is effective from the next revealed candle. Null removes the level.
- Limits per session: ≤ 20 open positions, ≤ 20 pending orders.

## 4. Per-candle processing (candle j being revealed, deterministic order)
1. **Pending orders** at `open[j]`, in submission order:
   - close requests → close at the open (with slippage);
   - market orders → margin check (§5) and SL/TP re-validation, then fill or reject.
2. **Gap check** for positions opened before j: if the open is beyond the SL (long `open ≤ SL`; short `open + spread ≥ SL`), close at the open (`stop_loss`, with slippage). Else, if beyond the TP, close at the open (`take_profit`, with slippage: a gap fill is a market fill).
3. **Intrabar SL/TP** per position, in id order: long `low ≤ SL` → SL at the level; else `high ≥ TP` → TP at the level. Short: `high + spread ≥ SL` → SL; else `low + spread ≤ TP` → TP. **If SL and TP are both touched in one candle, SL is assumed to fill first (conservative).** Positions opened at this candle's open are checked too.
4. **Stop-out** (§6) on the positions still open.
5. **Mark-to-market** at `close[j]` and an equity snapshot. The cursor moves to j.

## 5. Account & margin
- `balance` = initial + Σ realized gross P&L − Σ commissions paid (the entry commission is charged at entry, the exit commission at exit) + adjustments (§6).
- Floating P&L per position = `(mark − entry) × qty × dir`, where mark = last revealed close (long) or close + spread (short). `equity = balance + Σ floating`.
- `used_margin` = Σ `lots × 100 × entry_price / leverage` (fixed at entry). `free_margin = equity − used_margin`. `margin_level_pct = equity / used_margin × 100` (null when there are no positions).
- **Margin check at fill:** required = `lots × 100 × fill_price / leverage`. Equity and used margin are evaluated at `open[j]` (marking at the open), after earlier fills in the same step. Require `equity − used_margin − entry_commission ≥ required`, otherwise reject (`insufficient_margin`).
- `margin_call` = true when margin level < 100 % (warning only).
- `realized_pnl` = `balance − initial − adjustments`. It therefore already includes the **entry commission of open positions** (charged at entry). The identity `balance = initial + realized_pnl + adjustments` always holds; after negative-balance protection, `realized_pnl` is the true trade loss and `adjustments` the protection credit.

## 6. Stop-out & negative balance
- With prices driven by one BID, portfolio equity is **linear in the BID**: `E(b) = balance + N·b + K`, where `N = Σ_long qty − Σ_short qty`. Over a candle its minimum is at the low (N > 0) or the high (N < 0).
- Threshold `S = stop_out_pct/100 × used_margin`. Gap: if `E(open) ≤ S`, liquidate all at the open. Intrabar: if `E(worst) ≤ S`, liquidate **all** positions at the BID level `b* = (S − balance − K)/N`, with slippage (exit reason `stop_out`). If `N = 0`, equity is constant within the candle, so it is checked at the open only.
- **Negative-balance protection:** if the balance is < 0 after liquidation, an `adjustment` event restores it to 0 and is recorded. The session status becomes `blown`. No new orders are accepted, and only reset or delete is allowed. Equity never goes below 0 silently.

## 7. Session lifecycle & persistence
- Status: `active` | `finished` | `blown`. **Finish** closes all positions at the last revealed close (`session_end`, spread and no slippage), cancels pending orders and sets `finished`. **Reset** restores the start cursor and initial balance, and deletes orders, positions, trades, journal notes, events and snapshots. **Delete** removes the session.
- At **end of data**, advance returns `has_next: false`. Positions stay open until the user finishes the session.
- Storage: **SQLite** via stdlib `sqlite3` at `backend/data/paper/paper.db` (gitignored, local only; override with `GOLDQUANT_DATA_DIR`). WAL mode. **Each advance, order or close is one transaction** under a per-session lock, so state is never half-applied. Sessions resume after a server restart. Max 50 sessions.
- Paper data is stored separately from research results and market data, and it never represents real holdings.

## 8. Journal & summary
- Closed trade: symbol, side, lots, entry/exit time (candle open time of the fill candle; session-end closes use the last revealed candle), entry/exit price, SL/TP at exit, gross P&L, costs `{commission, spread, slippage, total}` (spread and slippage are informational, because they are already inside the fill prices), `net_pnl = gross − commission`, exit reason (`manual`, `stop_loss`, `take_profit`, `stop_out`, `session_end`), and optional notes (≤ 2,000 chars, editable).
- Summary: total trades, wins, losses, win rate, net profit (equity − initial), realized P&L, profit factor, average trade, largest win/loss, total costs, max drawdown (% and USD, from the equity snapshots incl. the starting point), current equity, and candles replayed.

## 9. Known simplifications (shown in the UI)
BID-only history with a constant modelled spread. Fills always succeed at the modelled price (no liquidity or partial fills). Intrabar path unknown → SL-first rule; stop-out evaluated after SL/TP. Margin is fixed at the entry price. No swap/financing. Market orders only (no pending limit/stop entry orders). One instrument. Paper results are not indicative of live trading.
