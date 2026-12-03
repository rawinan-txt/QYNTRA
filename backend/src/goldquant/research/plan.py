"""Synchronous validation: raw request -> immutable Plan ready to run in the worker."""
from __future__ import annotations

import hashlib
from dataclasses import dataclass
from typing import Any, Callable

import numpy as np
from pydantic import ValidationError

from .. import __version__
from ..backtest.config import BacktestRequest
from ..backtest.engine import EngineConfig
from ..backtest.runner import assumptions as bt_assumptions
from ..backtest.strategies import InvalidStrategy, Strategy, get_strategy
from ..config import INSTRUMENTS, TIMEFRAMES
from ..market.service import MarketDataService, UnknownSymbol, UnknownTimeframe
from ..timeutil import iso, parse_time_value
from .errors import ResearchError
from .grid import DEFAULT_GRIDS, MAX_WF_EVALUATIONS, Grid, build_grid, max_warmup
from .schemas import MIN_SEGMENT_BARS, ResearchRequest
from .segments import Arrays
from .walkforward import fold_windows


@dataclass
class Plan:
    kind: str
    strat: Strategy
    grid: Grid
    objective: str
    min_trades: int
    finalists: int
    cfg: EngineConfig
    arrays: Arrays
    dataset: dict
    request: dict
    assumptions: list
    max_warmup: int
    time_budget_s: float
    estimate: dict
    holdout_key: tuple
    a: int = 0
    b: int = 0
    h: int = 0
    mode: str = "rolling"
    folds: int = 0
    initial_train_pct: int = 50


def fingerprint(arr: Arrays) -> str:
    m = hashlib.sha256()
    m.update(np.ascontiguousarray(arr.ts, dtype=np.int64).tobytes())
    for x in (arr.o, arr.h, arr.l, arr.c):
        m.update(np.ascontiguousarray(x, dtype=np.float64).tobytes())
    return m.hexdigest()[:16]


def _time(name: str, v) -> int:
    try:
        return parse_time_value(str(v))
    except Exception:
        raise ResearchError("INVALID_RANGE", f"Parameter '{name}' is not a valid ISO-8601 time or epoch seconds: {v!r}")


def prepare(body: Any, svc: MarketDataService) -> Plan:
    if not isinstance(body, dict):
        raise ResearchError("INVALID_PARAMS", "Request body must be a JSON object")
    try:
        req = ResearchRequest.model_validate(body)
    except ValidationError as e:
        raise ResearchError("INVALID_PARAMS", "Invalid request body: " + "; ".join(
            f"{'.'.join(str(p) for p in x['loc']) or 'body'}: {x['msg']}" for x in e.errors()))
    if req.symbol not in INSTRUMENTS:
        raise UnknownSymbol(req.symbol)
    if req.timeframe not in TIMEFRAMES:
        raise UnknownTimeframe(req.timeframe)
    s = _time("start", req.start) if req.start is not None else None
    e = _time("end", req.end) if req.end is not None else None
    if s is not None and e is not None and s > e:
        raise ResearchError("INVALID_RANGE", "Parameter 'start' must not be after 'end'")
    try:
        strat = get_strategy(req.strategy_id)
    except InvalidStrategy as ex:
        raise ResearchError("INVALID_STRATEGY", str(ex))
    grid = build_grid(strat, req.grid if req.grid is not None else DEFAULT_GRIDS[strat.id], req.max_combinations)
    warm = max_warmup(strat, grid)
    n_c = len(grid.combos)
    if req.kind == "walk_forward" and n_c * req.walk_forward.folds > MAX_WF_EVALUATIONS:
        raise ResearchError("GRID_TOO_LARGE", f"{n_c} combinations x {req.walk_forward.folds} folds exceeds "
                                              f"{MAX_WF_EVALUATIONS} evaluations")
    meta = svc.metadata(req.symbol)
    df = svc.frame(req.symbol, req.timeframe)
    if s is not None:
        df = df[df.ts >= s]
    if e is not None:
        df = df[df.ts <= e]
    df = df.reset_index(drop=True)
    arr = Arrays.from_frame(df)
    n = len(arr)
    if n == 0:
        raise ResearchError("INSUFFICIENT_DATA", "No candles in the requested range")
    sp, wf, base = req.split, req.walk_forward, req.base
    plan_kw: dict = {}
    if req.kind == "optimize":
        a = n * sp.train_pct // 100
        b = a + n * sp.validation_pct // 100
        for name, bars in (("train", a), ("validation", b - a), ("test", n - b)):
            if bars < MIN_SEGMENT_BARS:
                raise ResearchError("INSUFFICIENT_DATA", f"{name} segment has {bars} bars; at least {MIN_SEGMENT_BARS} required")
        if a < warm + MIN_SEGMENT_BARS:
            raise ResearchError("INSUFFICIENT_DATA", f"train segment has {a} bars; needs at least max warm-up ({warm}) + {MIN_SEGMENT_BARS}")
        plan_kw = dict(a=a, b=b)
        est = {"combinations": n_c, "evaluations": 2 * n_c}
        key = (req.symbol, req.timeframe, sp.train_pct, sp.validation_pct, sp.test_pct)
    else:
        h = n - n * sp.test_pct // 100
        if n - h < MIN_SEGMENT_BARS:
            raise ResearchError("INSUFFICIENT_DATA", f"holdout has {n - h} bars; at least {MIN_SEGMENT_BARS} required")
        W, T, _ = fold_windows(h, wf.folds, wf.mode, wf.initial_train_pct)
        if T < MIN_SEGMENT_BARS:
            raise ResearchError("INSUFFICIENT_DATA", f"walk-forward test windows have {T} bars; at least {MIN_SEGMENT_BARS} required")
        if W < warm + MIN_SEGMENT_BARS:
            raise ResearchError("INSUFFICIENT_DATA", f"initial train window has {W} bars; needs at least max warm-up ({warm}) + {MIN_SEGMENT_BARS}")
        plan_kw = dict(h=h, mode=wf.mode, folds=wf.folds, initial_train_pct=wf.initial_train_pct)
        est = {"combinations": n_c, "evaluations": n_c * wf.folds}
        key = None
    cfg = EngineConfig(
        direction=base.direction, initial_capital=float(base.initial_capital), sizing_mode=base.sizing.mode,
        lots=base.sizing.lots, risk_percent=base.sizing.risk_percent, percent=base.sizing.percent,
        spread=base.costs.spread, slippage=base.costs.slippage, commission_per_lot=base.costs.commission_per_lot,
        stop_loss=base.risk.stop_loss, take_profit=base.risk.take_profit, max_leverage=base.sizing.max_leverage)
    fp = fingerprint(arr)
    dataset = {"symbol": req.symbol, "timeframe": req.timeframe, "price_side": "bid",
               "provider": meta["source"]["provider"], "retrieved_at": meta["retrieved_at"], "bars": n,
               "first": iso(arr.ts[0]), "last": iso(arr.ts[-1]), "fingerprint": fp, "code_version": __version__}
    resolved_grid = {}
    src = req.grid if req.grid is not None else DEFAULT_GRIDS[strat.id]
    for p in strat.params:
        g = src.get(p.name)
        resolved_grid[p.name] = ({"start": g["start"], "stop": g["stop"], "step": g["step"]} if g is not None
                                 else {"start": grid.values[p.name][0], "stop": grid.values[p.name][0], "step": 1})
    request = req.model_dump()
    request["start"] = None if s is None else iso(s)
    request["end"] = None if e is None else iso(e)
    request["grid"] = resolved_grid
    ass = bt_assumptions(BacktestRequest(strategy={"id": strat.id}, direction=base.direction,
                                         initial_capital=base.initial_capital, sizing=base.sizing.model_dump(),
                                         costs=base.costs.model_dump(), risk=base.risk.model_dump()), {})
    ass = [x for x in ass if "Signals evaluated" in x or "Slippage" in x or "SL and TP" in x or "Order size capped" in x
           or "Stop-out" in x or "1 lot" in x]
    ass += [
        f"Objective: {req.objective}. {n_c} parameter combinations were evaluated (multiple testing: the best of many "
        "trials is biased upward).",
        "Each segment starts flat with fresh initial capital; strategy warm-up may use earlier bars.",
        "Historical research only. A good in-sample, validation or test result does not make a strategy profitable.",
    ]
    return Plan(kind=req.kind, strat=strat, grid=grid, objective=req.objective, min_trades=req.min_trades,
                finalists=req.finalists, cfg=cfg, arrays=arr, dataset=dataset, request=request, assumptions=ass,
                max_warmup=warm, time_budget_s=float(req.time_budget_s), estimate=est,
                holdout_key=(key + (fp,)) if key else None, **plan_kw)
