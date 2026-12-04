"""Paper-trading service: sessions, replay cursor, orders, journal. Every response is built from revealed
candles only (t <= cursor_t); future candles never leave this module."""
from __future__ import annotations

import math
import threading
import uuid
from datetime import datetime, timezone
from typing import Annotated, Literal

import numpy as np
from pydantic import BaseModel, ConfigDict, Field, Strict, ValidationError

from ..config import TIMEFRAMES
from ..market.service import MarketDataService, UnknownTimeframe
from ..timeutil import iso, parse_time_value
from .core import (BrokerCfg, Order, Position, State, account, close_all_session_end, floating, mark_price,
                   process_candle, validate_exit_levels)
from .errors import PaperError
from .store import PaperStore

SYMBOL = "XAUUSD"
MIN_HISTORY = 50
MAX_SESSIONS = 50
MAX_POSITIONS = 20
MAX_PENDING = 20
MAX_NOTES = 2000

Num = Annotated[float, Strict(), Field(allow_inf_nan=False)]


class SessionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(None, max_length=100)
    timeframe: str = "H1"
    start: int | str
    initial_balance: Num = Field(10000, ge=100, le=10_000_000)
    leverage: Num = Field(100, ge=1, le=500)
    spread: Num = Field(0.30, ge=0, le=50)
    slippage: Num = Field(0.10, ge=0, le=50)
    commission_per_lot: Num = Field(3.50, ge=0, le=1000)
    stop_out_level_pct: Num = Field(50, ge=10, le=100)


class AdvanceIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    steps: int = Field(1, ge=1, le=50, strict=True)


class OrderIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    side: Literal["buy", "sell"]
    lots: Num
    stop_loss: Num | None = None
    take_profit: Num | None = None


class ModifyIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    stop_loss: Num | None = None
    take_profit: Num | None = None


class NotesIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    notes: str = Field(max_length=MAX_NOTES)


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _r(x, nd):
    return None if x is None else round(float(x), nd)


def parse_body(model, body):
    if not isinstance(body, dict):
        raise PaperError("INVALID_PARAMS", "Request body must be a JSON object")
    try:
        return model.model_validate(body)
    except ValidationError as e:
        raise PaperError("INVALID_PARAMS", "Invalid request body: " + "; ".join(
            f"{'.'.join(str(p) for p in x['loc']) or 'body'}: {x['msg']}" for x in e.errors()))


def floor_lots(x: float) -> float:
    return math.floor(x * 100 + 1e-9) / 100


def _order_from_row(r) -> Order:
    return Order(r["id"], r["type"], r["side"], r["lots"], r["stop_loss"], r["take_profit"], r["position_id"],
                 r["submitted_t"], r["status"], r["reason"], r["filled_t"], r["fill_price"])


class Frame:
    """numpy view of a candle frame. Output helpers are only called with revealed indices."""

    def __init__(self, df):
        self.ts = df.ts.to_numpy(dtype=np.int64)
        self.o, self.h, self.l, self.c = (df[k].to_numpy(dtype=float) for k in ("open", "high", "low", "close"))
        self.v = df.volume.to_numpy(dtype=float)
        self.n = len(self.ts)

    def idx_of(self, cursor_t: int) -> int:
        return int(np.searchsorted(self.ts, cursor_t, side="right")) - 1

    def candle(self, i: int) -> dict:
        return {"t": int(self.ts[i]), "o": float(self.o[i]), "h": float(self.h[i]), "l": float(self.l[i]),
                "c": float(self.c[i])}

    def out(self, i: int) -> dict:
        return {"t": int(self.ts[i]), "o": round(float(self.o[i]), 3), "h": round(float(self.h[i]), 3),
                "l": round(float(self.l[i]), 3), "c": round(float(self.c[i]), 3), "v": round(float(self.v[i]), 3)}


class PaperService:
    def __init__(self, store: PaperStore, market: MarketDataService):
        self.store, self.market = store, market
        self._locks: dict[str, threading.Lock] = {}
        self._guard = threading.Lock()

    # ------------------------------------------------------------ helpers
    def _lock(self, sid: str) -> threading.Lock:
        with self._guard:
            return self._locks.setdefault(sid, threading.Lock())

    def _frame(self, tf: str) -> Frame:
        return Frame(self.market.frame(SYMBOL, tf))

    @staticmethod
    def _row(db, sid: str) -> dict:
        r = db.execute("SELECT * FROM sessions WHERE id=?", (sid,)).fetchone()
        if r is None:
            raise PaperError("SESSION_NOT_FOUND", f"Paper session '{sid}' not found")
        return dict(r)

    @staticmethod
    def _cfg(row: dict) -> BrokerCfg:
        return BrokerCfg(row["initial_balance"], row["leverage"], row["spread"], row["slippage"],
                         row["commission_per_lot"], row["stop_out_pct"])

    @staticmethod
    def _state(db, row: dict) -> State:
        st = State(balance=row["balance"], adjustments=row["adjustments"], status=row["status"],
                   margin_call=bool(row["margin_call"]), next_position_id=row["next_position_id"],
                   next_trade_id=row["next_trade_id"])
        for r in db.execute("SELECT * FROM positions WHERE session_id=? ORDER BY id", (row["id"],)):
            st.positions.append(Position(r["id"], r["side"], r["lots"], r["entry_t"], r["entry_price"],
                                         r["stop_loss"], r["take_profit"], r["margin"]))
        for r in db.execute("SELECT * FROM orders WHERE session_id=? AND status='pending' ORDER BY id", (row["id"],)):
            st.pending.append(_order_from_row(r))
        return st

    @staticmethod
    def _save_state(db, row: dict, st: State) -> None:
        sid = row["id"]
        db.execute("DELETE FROM positions WHERE session_id=?", (sid,))
        db.executemany("INSERT INTO positions VALUES (?,?,?,?,?,?,?,?,?)",
                       [(sid, p.id, p.side, p.lots, p.entry_t, p.entry_price, p.stop_loss, p.take_profit, p.margin)
                        for p in st.positions])
        row.update(status=st.status, balance=st.balance, adjustments=st.adjustments,
                   margin_call=int(st.margin_call), next_position_id=st.next_position_id,
                   next_trade_id=st.next_trade_id, updated_at=_now())

    @staticmethod
    def _save_orders(db, sid: str, orders) -> None:
        db.executemany("INSERT OR REPLACE INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                       [(sid, o.id, o.type, o.side, o.lots, o.stop_loss, o.take_profit, o.position_id, o.status,
                         o.reason, o.submitted_t, o.filled_t, o.fill_price) for o in orders])

    @staticmethod
    def _add_events(db, row: dict, events: list[dict]) -> list[dict]:
        out = []
        for e in events:
            seq = row["next_event_seq"]
            row["next_event_seq"] += 1
            db.execute("INSERT INTO events VALUES (?,?,?,?,?,?,?,?)",
                       (row["id"], seq, e["t"], e["type"], e["message"], e["order_id"], e["position_id"],
                        e["trade_id"]))
            out.append({"seq": seq, **e})
        return out

    @staticmethod
    def _add_trades(db, sid: str, trades: list[dict]) -> None:
        db.executemany("INSERT INTO trades VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                       [(sid, t["id"], t["position_id"], t["side"], t["lots"], t["qty_oz"], t["entry_t"],
                         t["entry_price"], t["exit_t"], t["exit_price"], t["stop_loss"], t["take_profit"],
                         t["gross_pnl"], t["commission"], t["spread_cost"], t["slippage_cost"], t["net_pnl"],
                         t["exit_reason"], t["notes"]) for t in trades])

    @staticmethod
    def _add_equity(db, row: dict, pt: dict, replace_last: bool = False) -> None:
        idx = row["next_equity_idx"] - 1 if replace_last else row["next_equity_idx"]
        if not replace_last:
            row["next_equity_idx"] += 1
        db.execute("INSERT OR REPLACE INTO equity_points VALUES (?,?,?,?,?)",
                   (row["id"], idx, pt["t"], pt["balance"], pt["equity"]))
        eq = pt["equity"]
        row["peak_equity"] = max(row["peak_equity"], eq)
        row["max_dd_pct"] = min(row["max_dd_pct"], (eq / row["peak_equity"] - 1.0) * 100.0)
        row["max_dd_usd"] = max(row["max_dd_usd"], row["peak_equity"] - eq)

    @staticmethod
    def _write_row(db, row: dict) -> None:
        cols = ["name", "status", "updated_at", "cursor_t", "balance", "adjustments", "margin_call",
                "next_order_id", "next_position_id", "next_trade_id", "next_event_seq", "next_equity_idx",
                "peak_equity", "max_dd_pct", "max_dd_usd"]
        db.execute(f"UPDATE sessions SET {', '.join(c + '=?' for c in cols)} WHERE id=?",
                   [row[c] for c in cols] + [row["id"]])

    # ------------------------------------------------------------ views
    def _cursor(self, row: dict, fr: Frame) -> dict:
        i = fr.idx_of(row["cursor_t"])
        n0 = i - fr.idx_of(row["start_cursor_t"])
        return {"t": int(fr.ts[i]), "time": iso(fr.ts[i]), "index_in_session": n0, "candles_replayed": n0,
                "has_next": i < fr.n - 1}

    @staticmethod
    def _config(row: dict) -> dict:
        return {"symbol": SYMBOL, "timeframe": row["timeframe"], "start": row["start_iso"],
                "initial_balance": row["initial_balance"], "leverage": row["leverage"], "spread": row["spread"],
                "slippage": row["slippage"], "commission_per_lot": row["commission_per_lot"],
                "stop_out_level_pct": row["stop_out_pct"]}

    @staticmethod
    def _order_json(o: Order) -> dict:
        return {"id": o.id, "type": o.type, "side": o.side, "lots": o.lots, "stop_loss": _r(o.stop_loss, 3),
                "take_profit": _r(o.take_profit, 3), "position_id": o.position_id, "status": o.status,
                "reason": o.reason, "submitted_t": o.submitted_t, "filled_t": o.filled_t,
                "fill_price": _r(o.fill_price, 3)}

    @staticmethod
    def _trade_json(r) -> dict:
        r = dict(r)
        total = r["commission"] + r["spread_cost"] + r["slippage_cost"]
        return {"id": r["id"], "position_id": r["position_id"], "symbol": SYMBOL, "side": r["side"],
                "lots": r["lots"], "qty_oz": r["qty_oz"], "entry_t": r["entry_t"],
                "entry_price": _r(r["entry_price"], 3), "exit_t": r["exit_t"], "exit_price": _r(r["exit_price"], 3),
                "stop_loss": _r(r["stop_loss"], 3), "take_profit": _r(r["take_profit"], 3),
                "gross_pnl": _r(r["gross_pnl"], 2),
                "costs": {"commission": _r(r["commission"], 2), "spread": _r(r["spread_cost"], 2),
                          "slippage": _r(r["slippage_cost"], 2), "total": _r(total, 2)},
                "net_pnl": _r(r["net_pnl"], 2), "exit_reason": r["exit_reason"], "notes": r["notes"]}

    def _session_json(self, db, row: dict, fr: Frame, st: State | None = None) -> dict:
        st = st or self._state(db, row)
        cfg = self._cfg(row)
        i = fr.idx_of(row["cursor_t"])
        bid = float(fr.c[i])
        acc = account(st, bid, cfg)
        closing = {o.position_id for o in st.pending if o.type == "close"}
        positions = [{
            "id": p.id, "side": "long" if p.side > 0 else "short", "lots": p.lots, "qty_oz": p.qty,
            "entry_t": p.entry_t, "entry_price": _r(p.entry_price, 3), "stop_loss": _r(p.stop_loss, 3),
            "take_profit": _r(p.take_profit, 3), "margin": _r(p.margin, 2),
            "mark_price": _r(mark_price(p, bid, cfg), 3), "floating_pnl": _r(floating(p, bid, cfg), 2),
            "pending_close": p.id in closing} for p in st.positions]
        trades = db.execute("SELECT net_pnl, commission, spread_cost, slippage_cost FROM trades WHERE session_id=?",
                            (row["id"],)).fetchall()
        nets = [t["net_pnl"] for t in trades]
        wins, losses = [x for x in nets if x > 0], [x for x in nets if x < 0]
        summary = {
            "total_trades": len(nets), "winning_trades": len(wins), "losing_trades": len(losses),
            "win_rate_pct": _r(len(wins) / len(nets) * 100, 2) if nets else None,
            "net_profit_usd": _r(acc["equity"] - cfg.initial_balance, 2), "realized_pnl": _r(acc["realized_pnl"], 2),
            "profit_factor": _r(sum(wins) / abs(sum(losses)), 3) if losses else None,
            "avg_trade_usd": _r(sum(nets) / len(nets), 2) if nets else None,
            "largest_win_usd": _r(max(wins), 2) if wins else None,
            "largest_loss_usd": _r(min(losses), 2) if losses else None,
            "total_costs_usd": _r(sum(t["commission"] + t["spread_cost"] + t["slippage_cost"] for t in trades), 2),
            "max_drawdown_pct": _r(row["max_dd_pct"], 4), "max_drawdown_usd": _r(row["max_dd_usd"], 2),
            "equity": _r(acc["equity"], 2), "candles_replayed": i - fr.idx_of(row["start_cursor_t"])}
        return {
            "id": row["id"], "name": row["name"], "status": row["status"], "created_at": row["created_at"],
            "updated_at": row["updated_at"], "config": self._config(row), "cursor": self._cursor(row, fr),
            "account": {k: (_r(v, 2) if k != "margin_call" else v) for k, v in acc.items()},
            "positions": positions, "pending_orders": [self._order_json(o) for o in st.pending],
            "summary": summary}

    # ------------------------------------------------------------ sessions
    def create(self, body) -> dict:
        req = parse_body(SessionIn, body)
        if req.timeframe not in TIMEFRAMES:
            raise UnknownTimeframe(req.timeframe)
        try:
            start = parse_time_value(str(req.start))
        except Exception:
            raise PaperError("INVALID_RANGE", "Parameter 'start' is not a valid ISO-8601 time or epoch seconds")
        fr = self._frame(req.timeframe)
        if fr.n == 0 or start < fr.ts[0] or start > fr.ts[-1]:
            raise PaperError("INVALID_RANGE", "Parameter 'start' is outside the available data range")
        s = int(np.searchsorted(fr.ts, start, side="left"))
        if s < MIN_HISTORY:
            raise PaperError("INSUFFICIENT_DATA", f"At least {MIN_HISTORY} history candles are required before 'start'")
        if s >= fr.n - 1:
            raise PaperError("INSUFFICIENT_DATA", "At least one candle is required after 'start'")
        sid = "ps_" + uuid.uuid4().hex[:8]
        now = _now()
        c0 = int(fr.ts[s - 1])
        name = req.name or f"Session {iso(start)[:10]}"
        ib = float(req.initial_balance)
        with self.store.tx() as db:
            if db.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] >= MAX_SESSIONS:
                raise PaperError("LIMIT_REACHED", f"At most {MAX_SESSIONS} paper sessions are allowed; delete one first")
            row = dict(id=sid, name=name, status="active", created_at=now, updated_at=now, timeframe=req.timeframe,
                       start_iso=iso(start), initial_balance=ib, leverage=float(req.leverage),
                       spread=float(req.spread), slippage=float(req.slippage),
                       commission_per_lot=float(req.commission_per_lot), stop_out_pct=float(req.stop_out_level_pct),
                       start_cursor_t=c0, cursor_t=c0, balance=ib, adjustments=0.0, margin_call=0, next_order_id=1,
                       next_position_id=1, next_trade_id=1, next_event_seq=1, next_equity_idx=0, peak_equity=ib,
                       max_dd_pct=0.0, max_dd_usd=0.0)
            cols = list(row)
            db.execute(f"INSERT INTO sessions ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})",
                       [row[c] for c in cols])
            self._add_equity(db, row, {"t": c0, "balance": ib, "equity": ib})
            self._write_row(db, row)
            return {"session": self._session_json(db, row, fr)}

    def list(self) -> dict:
        out = []
        with self.store.read() as db:
            for r in db.execute("SELECT * FROM sessions ORDER BY updated_at DESC, rowid DESC").fetchall():
                row = dict(r)
                fr = self._frame(row["timeframe"])
                eq = db.execute("SELECT equity FROM equity_points WHERE session_id=? ORDER BY idx DESC LIMIT 1",
                                (row["id"],)).fetchone()
                out.append({"id": row["id"], "name": row["name"], "status": row["status"],
                            "created_at": row["created_at"], "updated_at": row["updated_at"],
                            "config": self._config(row), "cursor": self._cursor(row, fr),
                            "equity": _r(eq["equity"], 2)})
        return {"sessions": out}

    def get(self, sid: str) -> dict:
        with self.store.read() as db:
            row = self._row(db, sid)
            return {"session": self._session_json(db, row, self._frame(row["timeframe"]))}

    def delete(self, sid: str) -> dict:
        with self._lock(sid), self.store.tx() as db:
            self._row(db, sid)
            db.execute("DELETE FROM sessions WHERE id=?", (sid,))
        with self._guard:
            self._locks.pop(sid, None)
        return {"deleted": True}

    def candles(self, sid: str, limit: int, before_t: int | None) -> dict:
        with self.store.read() as db:
            row = self._row(db, sid)
            fr = self._frame(row["timeframe"])
            hi = fr.idx_of(row["cursor_t"]) + 1          # exclusive bound: revealed candles only
            if before_t is not None:
                hi = min(hi, int(np.searchsorted(fr.ts, before_t, side="left")))
            lo = max(0, hi - limit)
            return {"candles": [fr.out(k) for k in range(lo, hi)], "cursor": self._cursor(row, fr)}

    # ------------------------------------------------------------ replay
    @staticmethod
    def _active(row: dict) -> None:
        if row["status"] != "active":
            raise PaperError("SESSION_NOT_ACTIVE", f"Session is {row['status']}; only reset or delete is allowed")

    def advance(self, sid: str, body) -> dict:
        steps = parse_body(AdvanceIn, body if body is not None else {}).steps
        with self._lock(sid), self.store.tx() as db:
            row = self._row(db, sid)
            self._active(row)
            fr = self._frame(row["timeframe"])
            cfg = self._cfg(row)
            i = fr.idx_of(row["cursor_t"])
            if i >= fr.n - 1:
                raise PaperError("END_OF_DATA", "No further candles are available")
            st = self._state(db, row)
            candles, events, touched, trades = [], [], {}, []
            for _ in range(steps):
                if st.status != "active" or i >= fr.n - 1:
                    break
                i += 1
                res = process_candle(st, fr.candle(i), cfg)
                candles.append(fr.out(i))
                events.extend(self._add_events(db, row, res.events))
                for o in res.orders:
                    touched[o.id] = o
                trades.extend(res.trades)
                row["cursor_t"] = int(fr.ts[i])
                self._add_equity(db, row, res.equity)
            self._add_trades(db, sid, trades)
            self._save_orders(db, sid, touched.values())
            self._save_state(db, row, st)
            self._write_row(db, row)
            return {"candles": candles, "events": events, "session": self._session_json(db, row, fr, st)}

    # ------------------------------------------------------------ orders
    def submit_order(self, sid: str, body) -> dict:
        req = parse_body(OrderIn, body)
        with self._lock(sid), self.store.tx() as db:
            row = self._row(db, sid)
            self._active(row)
            fr = self._frame(row["timeframe"])
            cfg = self._cfg(row)
            st = self._state(db, row)
            ref = float(fr.c[fr.idx_of(row["cursor_t"])])
            lots = floor_lots(req.lots) if req.lots > 0 else 0.0
            if lots < 0.01:
                raise PaperError("INVALID_ORDER", "Lots must be at least 0.01 (rounded down to the 0.01 step)")
            if req.lots > 100 + 1e-9:
                raise PaperError("INVALID_ORDER", "Lots must not exceed 100 per order")
            for name, v in (("stop_loss", req.stop_loss), ("take_profit", req.take_profit)):
                if v is not None and v <= 0:
                    raise PaperError("INVALID_ORDER", f"{name} must be a positive price")
            level_ref = ref + cfg.spread if req.side == "buy" else ref
            if not validate_exit_levels(req.side, req.stop_loss, req.take_profit, level_ref):
                rule = "SL below and TP above" if req.side == "buy" else "SL above and TP below"
                raise PaperError("INVALID_ORDER", f"Stop loss / take profit on the wrong side of the reference "
                                                  f"price {level_ref:.3f} ({req.side}: {rule})")
            if len(st.pending) >= MAX_PENDING:
                raise PaperError("LIMIT_REACHED", f"At most {MAX_PENDING} pending orders are allowed")
            opening = sum(1 for o in st.pending if o.type == "market")
            if len(st.positions) + opening >= MAX_POSITIONS:
                raise PaperError("LIMIT_REACHED", f"At most {MAX_POSITIONS} open positions are allowed")
            oid = row["next_order_id"]
            row["next_order_id"] += 1
            o = Order(oid, "market", req.side, lots, req.stop_loss, req.take_profit, None, row["cursor_t"])
            st.pending.append(o)
            self._save_orders(db, sid, [o])
            self._save_state(db, row, st)
            self._write_row(db, row)
            return {"order": self._order_json(o), "session": self._session_json(db, row, fr, st)}

    def cancel_order(self, sid: str, oid: int) -> dict:
        with self._lock(sid), self.store.tx() as db:
            row = self._row(db, sid)
            self._active(row)
            r = db.execute("SELECT * FROM orders WHERE session_id=? AND id=?", (sid, oid)).fetchone()
            if r is None:
                raise PaperError("ORDER_NOT_FOUND", f"Order {oid} not found")
            o = _order_from_row(r)
            if o.status != "pending":
                raise PaperError("INVALID_ORDER", f"Order {oid} is {o.status}; only pending orders can be cancelled")
            o.status = "cancelled"
            self._save_orders(db, sid, [o])
            self._add_events(db, row, [{"t": row["cursor_t"], "type": "order_cancelled",
                                        "message": f"Order {oid} cancelled", "order_id": oid,
                                        "position_id": o.position_id, "trade_id": None}])
            st = self._state(db, row)
            self._save_state(db, row, st)
            self._write_row(db, row)
            fr = self._frame(row["timeframe"])
            return {"order": self._order_json(o), "session": self._session_json(db, row, fr, st)}

    def close_position(self, sid: str, pid: int) -> dict:
        with self._lock(sid), self.store.tx() as db:
            row = self._row(db, sid)
            self._active(row)
            st = self._state(db, row)
            pos = next((p for p in st.positions if p.id == pid), None)
            if pos is None:
                raise PaperError("POSITION_NOT_FOUND", f"Position {pid} not found")
            if any(o.type == "close" and o.position_id == pid for o in st.pending):
                raise PaperError("INVALID_ORDER", f"Position {pid} already has a pending close request")
            if len(st.pending) >= MAX_PENDING:
                raise PaperError("LIMIT_REACHED", f"At most {MAX_PENDING} pending orders are allowed")
            oid = row["next_order_id"]
            row["next_order_id"] += 1
            o = Order(oid, "close", "sell" if pos.side > 0 else "buy", pos.lots, None, None, pid, row["cursor_t"])
            st.pending.append(o)
            self._save_orders(db, sid, [o])
            self._save_state(db, row, st)
            self._write_row(db, row)
            fr = self._frame(row["timeframe"])
            return {"order": self._order_json(o), "session": self._session_json(db, row, fr, st)}

    def modify_position(self, sid: str, pid: int, body) -> dict:
        req = parse_body(ModifyIn, body)
        with self._lock(sid), self.store.tx() as db:
            row = self._row(db, sid)
            self._active(row)
            fr = self._frame(row["timeframe"])
            cfg = self._cfg(row)
            st = self._state(db, row)
            pos = next((p for p in st.positions if p.id == pid), None)
            if pos is None:
                raise PaperError("POSITION_NOT_FOUND", f"Position {pid} not found")
            sl, tp = pos.stop_loss, pos.take_profit
            if "stop_loss" in req.model_fields_set:
                sl = req.stop_loss
            if "take_profit" in req.model_fields_set:
                tp = req.take_profit
            for name, v in (("stop_loss", sl), ("take_profit", tp)):
                if v is not None and v <= 0:
                    raise PaperError("INVALID_ORDER", f"{name} must be a positive price")
            close = float(fr.c[fr.idx_of(row["cursor_t"])])
            if pos.side > 0:   # long: BID levels, SL < close, TP > close
                ok = (sl is None or sl < close) and (tp is None or tp > close)
            else:              # short: ASK levels, SL > close + spread, TP < close + spread
                ref = close + cfg.spread
                ok = (sl is None or sl > ref) and (tp is None or tp < ref)
            if not ok:
                raise PaperError("INVALID_ORDER", "Stop loss / take profit are on the wrong side of the current price")
            pos.stop_loss, pos.take_profit = sl, tp
            self._save_state(db, row, st)
            self._write_row(db, row)
            sj = self._session_json(db, row, fr, st)
            return {"position": next(p for p in sj["positions"] if p["id"] == pid), "session": sj}

    # ------------------------------------------------------------ journal
    def trades(self, sid: str) -> dict:
        with self.store.read() as db:
            self._row(db, sid)
            rows = db.execute("SELECT * FROM trades WHERE session_id=? ORDER BY id", (sid,)).fetchall()
            return {"trades": [self._trade_json(r) for r in rows]}

    def patch_trade(self, sid: str, tid: int, body) -> dict:
        req = parse_body(NotesIn, body)
        with self._lock(sid), self.store.tx() as db:
            self._row(db, sid)
            cur = db.execute("UPDATE trades SET notes=? WHERE session_id=? AND id=?", (req.notes, sid, tid))
            if cur.rowcount == 0:
                raise PaperError("TRADE_NOT_FOUND", f"Trade {tid} not found")
            r = db.execute("SELECT * FROM trades WHERE session_id=? AND id=?", (sid, tid)).fetchone()
            return {"trade": self._trade_json(r)}

    def events(self, sid: str, limit: int) -> dict:
        with self.store.read() as db:
            self._row(db, sid)
            rows = db.execute("SELECT seq,t,type,message,order_id,position_id,trade_id FROM events "
                              "WHERE session_id=? ORDER BY seq DESC LIMIT ?", (sid, limit)).fetchall()
            return {"events": [dict(r) for r in rows]}

    def equity(self, sid: str) -> dict:
        with self.store.read() as db:
            self._row(db, sid)
            rows = db.execute("SELECT t,balance,equity FROM equity_points WHERE session_id=? ORDER BY idx",
                              (sid,)).fetchall()
            return {"points": [{"t": r["t"], "balance": _r(r["balance"], 2), "equity": _r(r["equity"], 2)}
                               for r in rows]}

    # ------------------------------------------------------------ finish / reset
    def finish(self, sid: str) -> dict:
        with self._lock(sid), self.store.tx() as db:
            row = self._row(db, sid)
            self._active(row)
            fr = self._frame(row["timeframe"])
            cfg = self._cfg(row)
            st = self._state(db, row)
            i = fr.idx_of(row["cursor_t"])
            res = close_all_session_end(st, cfg, float(fr.c[i]), int(fr.ts[i]))
            events = self._add_events(db, row, res.events)
            self._add_trades(db, sid, res.trades)
            self._save_orders(db, sid, res.orders)
            acc = account(st, float(fr.c[i]), cfg)
            self._add_equity(db, row, {"t": int(fr.ts[i]), "balance": st.balance, "equity": acc["equity"]},
                             replace_last=True)
            self._save_state(db, row, st)
            self._write_row(db, row)
            return {"session": self._session_json(db, row, fr, st), "events": events}

    def reset(self, sid: str) -> dict:
        with self._lock(sid), self.store.tx() as db:
            row = self._row(db, sid)
            for tbl in ("orders", "positions", "trades", "events", "equity_points"):
                db.execute(f"DELETE FROM {tbl} WHERE session_id=?", (sid,))
            ib = row["initial_balance"]
            row.update(status="active", cursor_t=row["start_cursor_t"], balance=ib, adjustments=0.0, margin_call=0,
                       next_order_id=1, next_position_id=1, next_trade_id=1, next_event_seq=1, next_equity_idx=0,
                       peak_equity=ib, max_dd_pct=0.0, max_dd_usd=0.0, updated_at=_now())
            self._add_equity(db, row, {"t": row["start_cursor_t"], "balance": ib, "equity": ib})
            self._write_row(db, row)
            return {"session": self._session_json(db, row, self._frame(row["timeframe"]))}
