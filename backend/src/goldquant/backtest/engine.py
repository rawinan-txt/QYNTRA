"""Bar-by-bar backtest engine. Rules: docs/BACKTESTING.md sections 4-7. Pure Python loop over lists."""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

CONTRACT_SIZE = 100.0
LOT_STEP = 0.01


@dataclass(frozen=True)
class EngineConfig:
    direction: str = "both"            # both | long_only | short_only
    initial_capital: float = 10000.0
    sizing_mode: str = "fixed_lots"    # fixed_lots | risk_percent | percent_equity
    lots: float = 0.10
    risk_percent: float = 1.0
    percent: float = 100.0
    spread: float = 0.30
    slippage: float = 0.10
    commission_per_lot: float = 3.50
    stop_loss: float | None = None     # USD/oz distance from entry fill
    take_profit: float | None = None


@dataclass
class EngineResult:
    trades: list[dict]
    equity: np.ndarray
    bars_in_position: int
    skipped_entries: int


def apply_direction(target, direction: str) -> np.ndarray:
    t = np.asarray(target, dtype=np.int8).copy()
    if direction == "long_only":
        t[t < 0] = 0
    elif direction == "short_only":
        t[t > 0] = 0
    return t


def floor_lots(x: float) -> float:
    return math.floor(x / LOT_STEP + 1e-9) * LOT_STEP if x > 0 else 0.0


class _Sim:
    def __init__(self, ts, cfg: EngineConfig):
        self.ts, self.cfg = ts, cfg
        self.cash = float(cfg.initial_capital)
        self.side = 0
        self.lots = self.qty = self.entry = self.eq_entry = 0.0
        self.entry_i = -1
        self.sig_i: int | None = None
        self.sl = self.tp = None
        self.trades: list[dict] = []
        self.skipped = 0

    def open(self, j: int, d: int, open_px: float, sig_i: int | None) -> None:
        c = self.cfg
        if self.cash <= 0:  # ruin rule
            return
        if c.sizing_mode == "fixed_lots":
            raw = c.lots
        elif c.sizing_mode == "risk_percent":
            raw = self.cash * c.risk_percent / 100.0 / (c.stop_loss * CONTRACT_SIZE)
        else:
            raw = self.cash * c.percent / 100.0 / (open_px * CONTRACT_SIZE)
        lots = floor_lots(raw)
        if lots < LOT_STEP - 1e-12:
            self.skipped += 1
            return
        lots = round(lots, 2)
        self.eq_entry = self.cash
        self.entry = open_px + c.spread + c.slippage if d > 0 else open_px - c.slippage
        self.cash -= c.commission_per_lot * lots
        self.side, self.lots, self.qty = d, lots, lots * CONTRACT_SIZE
        self.entry_i, self.sig_i = j, sig_i
        sl, tp = c.stop_loss, c.take_profit
        self.sl = None if sl is None else self.entry - d * sl
        self.tp = None if tp is None else self.entry + d * tp

    def close(self, j: int, bid_price: float, reason: str, slip: bool) -> None:
        c = self.cfg
        s = c.slippage if slip else 0.0
        px = bid_price - s if self.side > 0 else bid_price + c.spread + s
        gross = (px - self.entry) * self.qty * self.side
        self.cash += gross - c.commission_per_lot * self.lots
        comm = 2 * c.commission_per_lot * self.lots
        net = gross - comm
        self.trades.append({
            "id": len(self.trades) + 1,
            "side": "long" if self.side > 0 else "short",
            "lots": self.lots, "qty_oz": self.qty,
            "signal_t": None if self.sig_i is None else int(self.ts[self.sig_i]),
            "entry_t": int(self.ts[self.entry_i]), "entry_price": self.entry,
            "exit_t": int(self.ts[j]), "exit_price": px, "exit_reason": reason,
            "stop_loss": self.sl, "take_profit": self.tp,
            "gross_pnl": gross, "commission": comm, "net_pnl": net,
            "return_pct": net / self.eq_entry * 100.0 if self.eq_entry else 0.0,
            "bars_held": j - self.entry_i,
        })
        self.side = 0
        self.sl = self.tp = None


def run_engine(ts, o, h, l, c, target, cfg: EngineConfig) -> EngineResult:
    n = len(ts)
    if not (len(o) == len(h) == len(l) == len(c) == len(target) == n):
        raise ValueError("array length mismatch")
    if cfg.sizing_mode == "risk_percent" and not cfg.stop_loss:
        raise ValueError("risk_percent sizing requires stop_loss")
    tgt = apply_direction(target, cfg.direction).tolist()
    ts, o, h, l, c = (np.asarray(a).tolist() for a in (ts, o, h, l, c))
    sim = _Sim(ts, cfg)
    sp = cfg.spread
    equity = np.empty(n)
    in_pos = 0
    pending: tuple[int, int] | None = None  # (desired side, signal bar)
    prev = 0
    for j in range(n):
        opened_now = False
        # 1. pending orders at open[j]
        if pending is not None:
            d, sig = pending
            pending = None
            if sim.side != d:
                if sim.side != 0:
                    sim.close(j, o[j], "signal", True)
                if d != 0:
                    sim.open(j, d, o[j], sig)
                    opened_now = sim.side != 0
        # 2. gap check (positions opened before this bar)
        if sim.side != 0 and not opened_now:
            if sim.side > 0:
                if sim.sl is not None and o[j] <= sim.sl:
                    sim.close(j, o[j], "stop_loss", True)
                elif sim.tp is not None and o[j] >= sim.tp:
                    sim.close(j, o[j], "take_profit", True)
            else:
                ask = o[j] + sp
                if sim.sl is not None and ask >= sim.sl:
                    sim.close(j, o[j], "stop_loss", True)
                elif sim.tp is not None and ask <= sim.tp:
                    sim.close(j, o[j], "take_profit", True)
        # 3. intrabar SL/TP (SL first)
        if sim.side != 0:
            if sim.side > 0:
                sl_hit = sim.sl is not None and l[j] <= sim.sl
                tp_hit = sim.tp is not None and h[j] >= sim.tp
                if sl_hit:
                    sim.close(j, sim.sl, "stop_loss", True)
                elif tp_hit:
                    sim.close(j, sim.tp, "take_profit", False)
            else:
                sl_hit = sim.sl is not None and h[j] + sp >= sim.sl
                tp_hit = sim.tp is not None and l[j] + sp <= sim.tp
                if sl_hit:
                    sim.close(j, sim.sl - sp, "stop_loss", True)
                elif tp_hit:
                    sim.close(j, sim.tp - sp, "take_profit", False)
        # 4. mark to market
        if sim.side > 0:
            equity[j] = sim.cash + (c[j] - sim.entry) * sim.qty
        elif sim.side < 0:
            equity[j] = sim.cash + (sim.entry - (c[j] + sp)) * sim.qty
        else:
            equity[j] = sim.cash
        if sim.side != 0:
            in_pos += 1
        # 5. transition -> next open
        if j < n - 1 and tgt[j] != prev:
            pending = (tgt[j], j)
        prev = tgt[j]
    if sim.side != 0:  # end of data: close at last close, spread but no slippage
        sim.close(n - 1, c[n - 1], "end_of_data", False)
        equity[n - 1] = sim.cash
    return EngineResult(sim.trades, equity, in_pos, sim.skipped)
