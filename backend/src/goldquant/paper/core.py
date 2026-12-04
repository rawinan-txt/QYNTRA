"""Pure virtual-broker core. No I/O. See docs/PAPER_TRADING.md sections 2-6.

Conventions: BID candles; ASK = BID + spread. buy fill = bid_ref + spread + slippage, sell fill = bid_ref - slippage.
SL/TP are absolute levels on the exit side (long: BID levels, short: ASK levels). TP fills carry no slippage.
"""
from __future__ import annotations

from dataclasses import dataclass, field

CONTRACT_SIZE = 100.0


@dataclass(frozen=True)
class BrokerCfg:
    initial_balance: float = 10000.0
    leverage: float = 100.0
    spread: float = 0.30
    slippage: float = 0.10
    commission_per_lot: float = 3.50
    stop_out_pct: float = 50.0


@dataclass
class Order:
    id: int
    type: str                 # market | close
    side: str                 # buy | sell
    lots: float
    stop_loss: float | None
    take_profit: float | None
    position_id: int | None
    submitted_t: int
    status: str = "pending"   # pending | filled | rejected | cancelled
    reason: str | None = None
    filled_t: int | None = None
    fill_price: float | None = None


@dataclass
class Position:
    id: int
    side: int                 # +1 long, -1 short
    lots: float
    entry_t: int
    entry_price: float
    stop_loss: float | None
    take_profit: float | None
    margin: float

    @property
    def qty(self) -> float:
        return self.lots * CONTRACT_SIZE


@dataclass
class State:
    balance: float
    adjustments: float = 0.0
    status: str = "active"    # active | finished | blown
    margin_call: bool = False
    positions: list[Position] = field(default_factory=list)
    pending: list[Order] = field(default_factory=list)
    next_position_id: int = 1
    next_trade_id: int = 1


@dataclass
class StepResult:
    events: list[dict] = field(default_factory=list)
    trades: list[dict] = field(default_factory=list)
    orders: list[Order] = field(default_factory=list)      # orders whose status changed
    equity: dict | None = None


def ev(t: int, type_: str, message: str, order_id=None, position_id=None, trade_id=None) -> dict:
    return {"t": t, "type": type_, "message": message, "order_id": order_id, "position_id": position_id,
            "trade_id": trade_id}


# ---------------------------------------------------------------- accounting
def floating(pos: Position, bid: float, cfg: BrokerCfg) -> float:
    mark = bid if pos.side > 0 else bid + cfg.spread
    return (mark - pos.entry_price) * pos.qty * pos.side


def mark_price(pos: Position, bid: float, cfg: BrokerCfg) -> float:
    return bid if pos.side > 0 else bid + cfg.spread


def account(state: State, bid: float, cfg: BrokerCfg) -> dict:
    fl = sum(floating(p, bid, cfg) for p in state.positions)
    used = sum(p.margin for p in state.positions)
    eq = state.balance + fl
    level = eq / used * 100.0 if used > 0 else None
    return {"balance": state.balance, "equity": eq, "floating_pnl": fl,
            "realized_pnl": state.balance - cfg.initial_balance - state.adjustments,
            "used_margin": used, "free_margin": eq - used, "margin_level_pct": level,
            "margin_call": level is not None and level < 100.0, "adjustments": state.adjustments}


def validate_exit_levels(side: str, sl, tp, ref: float) -> bool:
    """buy: SL < ref and TP > ref ; sell: SL > ref and TP < ref (ref already includes spread where required)."""
    if side == "buy":
        return (sl is None or sl < ref) and (tp is None or tp > ref)
    return (sl is None or sl > ref) and (tp is None or tp < ref)


# ---------------------------------------------------------------- closing
def _close(state, cfg, pos, bid_ref, reason, t, slip, res, order=None) -> dict:
    s = cfg.slippage if slip else 0.0
    px = bid_ref - s if pos.side > 0 else bid_ref + cfg.spread + s
    gross = (px - pos.entry_price) * pos.qty * pos.side
    comm_exit = cfg.commission_per_lot * pos.lots
    state.balance += gross - comm_exit
    comm = 2 * cfg.commission_per_lot * pos.lots
    trade = {
        "id": state.next_trade_id, "position_id": pos.id, "side": "long" if pos.side > 0 else "short",
        "lots": pos.lots, "qty_oz": pos.qty, "entry_t": pos.entry_t, "entry_price": pos.entry_price,
        "exit_t": t, "exit_price": px, "stop_loss": pos.stop_loss, "take_profit": pos.take_profit,
        "gross_pnl": gross, "commission": comm, "spread_cost": cfg.spread * pos.qty,
        "slippage_cost": cfg.slippage * pos.qty * (2 if slip else 1), "net_pnl": gross - comm,
        "exit_reason": reason, "notes": "",
    }
    state.next_trade_id += 1
    state.positions.remove(pos)
    res.trades.append(trade)
    res.events.append(ev(t, "position_closed",
                         f"Position {pos.id} closed ({reason}) at {px:.3f}, net {trade['net_pnl']:+.2f}",
                         order.id if order else None, pos.id, trade["id"]))
    return trade


def close_all_session_end(state: State, cfg: BrokerCfg, close: float, t: int) -> StepResult:
    """Finish: close everything at the last revealed close (spread, no slippage); cancel pending orders."""
    res = StepResult()
    for o in list(state.pending):
        o.status, o.reason = "cancelled", None
        state.pending.remove(o)
        res.orders.append(o)
        res.events.append(ev(t, "order_cancelled", f"Order {o.id} cancelled at session end", o.id, o.position_id))
    for pos in sorted(state.positions, key=lambda p: p.id):
        _close(state, cfg, pos, close, "session_end", t, False, res)
    if state.balance < 0:
        _adjust(state, t, res)
    state.status = "finished"
    res.events.append(ev(t, "session_finished", "Session finished"))
    return res


def _adjust(state, t, res) -> None:
    amt = -state.balance
    state.balance = 0.0
    state.adjustments += amt
    res.events.append(ev(t, "adjustment", f"Negative-balance protection: balance restored to 0 (+{amt:.2f})"))


# ---------------------------------------------------------------- stop-out
def _stop_out(state, cfg, c, res) -> None:
    if not state.positions:
        return
    used = sum(p.margin for p in state.positions)
    S = cfg.stop_out_pct / 100.0 * used
    N = sum(p.side * p.qty for p in state.positions)
    K = sum(-p.qty * p.entry_price if p.side > 0 else p.qty * (p.entry_price - cfg.spread) for p in state.positions)
    bal = state.balance
    ref = None
    if bal + N * c["o"] + K <= S:                       # gap: liquidate at the open
        ref = c["o"]
    elif N != 0:
        worst = c["l"] if N > 0 else c["h"]
        if bal + N * worst + K <= S:                    # intrabar: equity touches S at b*
            ref = (S - bal - K) / N
    if ref is None:
        return
    res.events.append(ev(c["t"], "stop_out", f"Stop-out: margin level fell to {cfg.stop_out_pct:g}%; "
                                             f"all positions liquidated at {ref:.3f} (BID)"))
    for pos in sorted(state.positions, key=lambda p: p.id):
        _close(state, cfg, pos, ref, "stop_out", c["t"], True, res)


# ---------------------------------------------------------------- one candle
def process_candle(state: State, c: dict, cfg: BrokerCfg) -> StepResult:
    """Reveal candle c = {t,o,h,l,c} and process it in the deterministic order of PAPER_TRADING.md section 4."""
    res = StepResult()
    t, o, h, l, cl = c["t"], c["o"], c["h"], c["l"], c["c"]
    sp = cfg.spread
    opened_now: set[int] = set()
    # 1. pending orders at open, in submission order
    for od in sorted(state.pending, key=lambda x: x.id):
        state.pending.remove(od)
        res.orders.append(od)
        if od.type == "close":
            pos = next((p for p in state.positions if p.id == od.position_id), None)
            if pos is None:
                od.status, od.reason = "rejected", "position_closed"
                res.events.append(ev(t, "order_rejected", f"Close order {od.id} rejected: position already closed",
                                     od.id, od.position_id))
                continue
            tr = _close(state, cfg, pos, o, "manual", t, True, res, od)
            od.status, od.filled_t, od.fill_price = "filled", t, tr["exit_price"]
            continue
        d = 1 if od.side == "buy" else -1
        fill = o + sp + cfg.slippage if d > 0 else o - cfg.slippage
        required = od.lots * CONTRACT_SIZE * fill / cfg.leverage
        acc = account(state, o, cfg)
        comm = cfg.commission_per_lot * od.lots
        reason = None
        if acc["equity"] - acc["used_margin"] - comm < required:
            reason = "insufficient_margin"
        elif not validate_exit_levels(od.side, od.stop_loss, od.take_profit, fill):
            reason = "sl_tp_invalid_at_fill"
        if reason:
            od.status, od.reason = "rejected", reason
            res.events.append(ev(t, "order_rejected", f"{od.side.capitalize()} {od.lots:.2f} rejected: {reason}",
                                 od.id))
            continue
        pos = Position(state.next_position_id, d, od.lots, t, fill, od.stop_loss, od.take_profit, required)
        state.next_position_id += 1
        state.balance -= comm
        state.positions.append(pos)
        opened_now.add(pos.id)
        od.status, od.filled_t, od.fill_price = "filled", t, fill
        res.events.append(ev(t, "order_filled", f"{od.side.capitalize()} {od.lots:.2f} filled at {fill:.3f}",
                             od.id, pos.id))
    # 2. gap check (positions opened before this candle)
    for pos in sorted(state.positions, key=lambda p: p.id):
        if pos.id in opened_now:
            continue
        sl, tp = pos.stop_loss, pos.take_profit
        if pos.side > 0:
            if sl is not None and o <= sl:
                _close(state, cfg, pos, o, "stop_loss", t, True, res)
            elif tp is not None and o >= tp:
                _close(state, cfg, pos, o, "take_profit", t, True, res)
        else:
            if sl is not None and o + sp >= sl:
                _close(state, cfg, pos, o, "stop_loss", t, True, res)
            elif tp is not None and o + sp <= tp:
                _close(state, cfg, pos, o, "take_profit", t, True, res)
    # 3. intrabar SL / TP (SL first when both are touched)
    for pos in sorted(state.positions, key=lambda p: p.id):
        sl, tp = pos.stop_loss, pos.take_profit
        if pos.side > 0:
            if sl is not None and l <= sl:
                _close(state, cfg, pos, sl, "stop_loss", t, True, res)
            elif tp is not None and h >= tp:
                _close(state, cfg, pos, tp, "take_profit", t, False, res)
        else:
            if sl is not None and h + sp >= sl:
                _close(state, cfg, pos, sl - sp, "stop_loss", t, True, res)
            elif tp is not None and l + sp <= tp:
                _close(state, cfg, pos, tp - sp, "take_profit", t, False, res)
    # 4. stop-out, then negative-balance protection
    _stop_out(state, cfg, c, res)
    stopped = any(e["type"] == "stop_out" for e in res.events)
    if not state.positions and (state.balance < 0 or (stopped and state.balance <= 0)):
        if state.balance < 0:
            _adjust(state, t, res)
        state.status = "blown"
        res.events.append(ev(t, "session_blown", "Account blown: balance is zero; only reset or delete is possible"))
    # 5. mark to market at close
    acc = account(state, cl, cfg)
    if acc["margin_call"] and not state.margin_call:
        res.events.append(ev(t, "margin_call", f"Margin call: margin level {acc['margin_level_pct']:.2f}% < 100%"))
    state.margin_call = acc["margin_call"]
    res.equity = {"t": t, "balance": state.balance, "equity": acc["equity"]}
    return res
