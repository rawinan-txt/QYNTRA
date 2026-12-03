"""Segment evaluation (docs/RESEARCH.md 2.1), scoring and rounding helpers."""
from __future__ import annotations

import math
from dataclasses import dataclass, replace

import numpy as np

from ..backtest.engine import EngineConfig, run_engine
from ..backtest.metrics import YEAR_S, compute_metrics
from ..timeutil import iso


@dataclass
class Arrays:
    ts: np.ndarray
    o: np.ndarray
    h: np.ndarray
    l: np.ndarray
    c: np.ndarray

    @classmethod
    def from_frame(cls, df) -> "Arrays":
        return cls(df.ts.to_numpy(dtype=np.int64), *(df[k].to_numpy(dtype=float) for k in ("open", "high", "low", "close")))

    def __len__(self):
        return len(self.ts)

    def upto(self, e: int) -> "Arrays":
        return Arrays(self.ts[:e], self.o[:e], self.h[:e], self.l[:e], self.c[:e])


@dataclass
class Seg:
    raw: dict            # SegmentMetrics, unrounded
    equity: np.ndarray
    trades: list
    ts: np.ndarray
    bars_in_position: int
    skipped: int
    capped: int


def evaluate_segment(arr: Arrays, target, s: int, e: int, cfg: EngineConfig, capital: float | None = None) -> Seg:
    """Run bars [s, e) with initial_target = target[s-1] (0 if s == 0). `target` must be causal."""
    if capital is not None:
        cfg = replace(cfg, initial_capital=float(capital))
    init = int(target[s - 1]) if s > 0 else 0
    ts = arr.ts[s:e]
    res = run_engine(ts, arr.o[s:e], arr.h[s:e], arr.l[s:e], arr.c[s:e], target[s:e], cfg, initial_target=init)
    m = compute_metrics(ts, res.equity, res.trades, cfg.initial_capital, res.bars_in_position,
                        res.skipped_entries, res.capped_entries, res.stopped_out)
    return Seg(seg_raw(m, ts), res.equity, res.trades, ts, res.bars_in_position, res.skipped_entries, res.capped_entries)


def seg_raw(m: dict, ts) -> dict:
    years = (int(ts[-1]) - int(ts[0])) / YEAR_S if len(ts) > 1 else 0.0
    return {
        "bars": int(len(ts)), "first_t": int(ts[0]), "last_t": int(ts[-1]),
        "final_equity": m["final_equity"], "total_return_pct": m["total_return_pct"],
        "annual_return_pct": m["total_return_pct"] / years if years > 0 else None,
        "sharpe_ratio": m["sharpe_ratio"], "max_drawdown_pct": m["max_drawdown_pct"],
        "total_trades": m["total_trades"], "win_rate_pct": m["win_rate_pct"], "profit_factor": m["profit_factor"],
        "exposure_pct": m["exposure_pct"], "stopped_out": bool(m["stopped_out"]),
    }


def _r(x, nd):
    return None if x is None else round(float(x), nd)


def seg_out(r: dict | None) -> dict | None:
    if r is None:
        return None
    return {
        "bars": r["bars"], "first": iso(r["first_t"]), "last": iso(r["last_t"]),
        "final_equity": _r(r["final_equity"], 2), "total_return_pct": _r(r["total_return_pct"], 4),
        "annual_return_pct": _r(r["annual_return_pct"], 4), "sharpe_ratio": _r(r["sharpe_ratio"], 3),
        "max_drawdown_pct": _r(r["max_drawdown_pct"], 4), "total_trades": r["total_trades"],
        "win_rate_pct": _r(r["win_rate_pct"], 2), "profit_factor": _r(r["profit_factor"], 3),
        "exposure_pct": _r(r["exposure_pct"], 2), "stopped_out": r["stopped_out"],
    }


def equity_out(ts, equity) -> list[dict]:
    return [{"t": int(t), "equity": round(float(e), 2)} for t, e in zip(ts, equity)]


def window(arr: Arrays, s: int, e: int) -> dict:
    # Benchmark: the underlying's own move over the window (BID open of first bar -> close of last bar).
    chg = (float(arr.c[e - 1]) / float(arr.o[s]) - 1.0) * 100.0
    return {"start_index": s, "end_index": e, "bars": e - s, "first": iso(arr.ts[s]), "last": iso(arr.ts[e - 1]),
            "underlying_change_pct": round(chg, 4)}


OBJECTIVES = ("sharpe", "total_return", "profit_factor", "return_over_drawdown")
RATIO_OBJECTIVES = ("sharpe", "profit_factor", "return_over_drawdown")


def score(raw: dict, objective: str) -> float | None:
    if objective == "sharpe":
        v = raw["sharpe_ratio"]
    elif objective == "total_return":
        v = raw["total_return_pct"]
    elif objective == "profit_factor":
        v = raw["profit_factor"]
    elif objective == "return_over_drawdown":
        v = raw["total_return_pct"] / max(abs(raw["max_drawdown_pct"]), 1.0)
    else:
        raise ValueError(objective)
    return None if v is None or not math.isfinite(v) else float(v)


def eligible(raw: dict, sc: float | None, required: int) -> bool:
    return sc is not None and raw["total_trades"] >= required and not raw["stopped_out"]


def score_out(sc: float | None, objective: str):
    return _r(sc, 3 if objective in RATIO_OBJECTIVES else 4)
