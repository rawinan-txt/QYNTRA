"""Walk-forward analysis (docs/RESEARCH.md section 6). The final holdout is never passed in."""
from __future__ import annotations

import numpy as np

from ..backtest.metrics import compute_metrics
from .context import NullContext
from .segments import (Arrays, eligible, equity_out, evaluate_segment, score, seg_out, seg_raw, window, _r)
from .targets import TargetProvider


def fold_windows(h: int, folds: int, mode: str, initial_train_pct: int):
    """Returns (W, T, [(train_s, train_e, test_s, test_e), ...]). Integer arithmetic only."""
    T = (h * (100 - initial_train_pct)) // (100 * folds)
    W = h - folds * T
    out = []
    for i in range(folds):
        te_s = W + i * T
        out.append((0 if mode == "expanding" else i * T, te_s, te_s, W + (i + 1) * T))
    return W, T, out


def run_walk_forward(plan, ctx=None) -> dict:
    ctx = ctx or NullContext()
    arr_full, grid, strat, cfg = plan.arrays, plan.grid, plan.strat, plan.cfg
    n, h = len(arr_full), plan.h
    arr = arr_full.upto(h)                      # holdout excluded structurally
    tp = TargetProvider(arr.c)
    W, T, wins = fold_windows(h, plan.folds, plan.mode, plan.initial_train_pct)
    n_c = len(grid.combos)
    total = n_c * plan.folds
    done = 0
    warnings, folds_out = [], []
    capital = float(cfg.initial_capital)
    eq_cat, ts_cat, trades_cat = [], [], []
    in_pos = skipped = capped = 0
    stopped = False
    chosen = []
    train_sh, test_sh, train_ann = [], [], []
    for i, (ts_, te_, ss, se) in enumerate(wins):
        label = f"fold {i + 1}/{plan.folds}"
        res = []
        for params in grid.combos:
            ctx.check()
            ctx.progress(f"{label} train", done, total)
            seg = evaluate_segment(arr, tp.target(strat.id, params), ts_, te_, cfg)
            res.append(seg.raw)
            done += 1
        scs = [score(r, plan.objective) for r in res]
        el = [eligible(r, s, plan.min_trades) for r, s in zip(res, scs)]
        cand = [k for k in range(n_c) if el[k]]
        ctx.check()
        ctx.progress(f"{label} test", done, total)
        start_eq = capital
        if not cand:
            warnings.append(f"Fold {i + 1}: no train-eligible candidate; stayed flat.")
            ts_w = arr.ts[ss:se]
            eq_cat.append(np.full(len(ts_w), capital))
            ts_cat.append(ts_w)
            folds_out.append({"index": i, "train": window(arr, ts_, te_), "test": window(arr, ss, se),
                              "selected_params": None, "train_metrics": None, "test_metrics": None,
                              "eligible_candidates": 0, "start_equity": _r(start_eq, 2),
                              "end_equity": _r(capital, 2), "skipped": True})
            continue
        best = min(cand, key=lambda k: (-scs[k], k))     # ties -> earlier lexicographic position
        params = grid.combos[best]
        seg = evaluate_segment(arr, tp.target(strat.id, params), ss, se, cfg, capital=capital)
        capital = float(seg.equity[-1])
        eq_cat.append(seg.equity)
        ts_cat.append(seg.ts)
        trades_cat.extend(seg.trades)
        in_pos += seg.bars_in_position
        skipped += seg.skipped
        capped += seg.capped
        chosen.append(params)
        if res[best]["sharpe_ratio"] is not None:
            train_sh.append(res[best]["sharpe_ratio"])
        if seg.raw["sharpe_ratio"] is not None:
            test_sh.append(seg.raw["sharpe_ratio"])
        if res[best]["annual_return_pct"] is not None:
            train_ann.append(res[best]["annual_return_pct"])
        folds_out.append({"index": i, "train": window(arr, ts_, te_), "test": window(arr, ss, se),
                          "selected_params": params, "train_metrics": seg_out(res[best]),
                          "test_metrics": seg_out(seg.raw), "eligible_candidates": len(cand),
                          "start_equity": _r(start_eq, 2), "end_equity": _r(capital, 2), "skipped": False})
        if seg.raw["stopped_out"] or capital <= 0:
            stopped = True
            warnings.append(f"Fold {i + 1}: the test run was stopped out (equity reached zero); "
                            "walk-forward ended early.")
            break
    ctx.progress("done", total, total)
    ts_all = np.concatenate(ts_cat)
    eq_all = np.concatenate(eq_cat)
    m = compute_metrics(ts_all, eq_all, trades_cat, float(cfg.initial_capital), in_pos, skipped, capped, stopped)
    oos_raw = seg_raw(m, ts_all)
    mean = lambda xs: float(sum(xs) / len(xs)) if xs else None
    mtr = mean(train_ann)
    oos_ann = oos_raw["annual_return_pct"]
    wfe = oos_ann / mtr if (mtr is not None and mtr > 0 and oos_ann is not None) else None
    ranges = {}
    for name in grid.names:
        vs = [p[name] for p in chosen]
        ranges[name] = {"min": min(vs), "max": max(vs)} if vs else None
    aggregate = {
        "mean_train_sharpe": _r(mean(train_sh), 3), "mean_test_sharpe": _r(mean(test_sh), 3),
        "profitable_folds": sum(1 for f in folds_out if not f["skipped"] and f["end_equity"] > f["start_equity"]),
        "total_folds": plan.folds, "walk_forward_efficiency": _r(wfe, 3),
        "distinct_param_sets": len({tuple(sorted(p.items())) for p in chosen}), "param_ranges": ranges,
    }
    return {
        "kind": "walk_forward", "dataset": plan.dataset,
        "region": window(arr_full, 0, h), "holdout": window(arr_full, h, n),
        "config": {"mode": plan.mode, "folds": plan.folds, "initial_train_pct": plan.initial_train_pct,
                   "test_window_bars": T, "initial_train_bars": W},
        "grid": grid.describe(), "objective": plan.objective, "folds": folds_out,
        "oos": {"equity": equity_out(ts_all, eq_all), "metrics": seg_out(oos_raw)},
        "aggregate": aggregate, "warnings": warnings, "assumptions": plan.assumptions,
    }
