"""Optimize job: train grid search, validation selection among finalists, one frozen holdout evaluation."""
from __future__ import annotations

import math

from .context import NullContext
from .segments import (Arrays, eligible, equity_out, evaluate_segment, score, score_out, seg_out, window, _r)
from .stability import degradation, neighbor_stability, spearman
from .targets import TargetProvider

SEG_KEYS = ("train", "validation")


def required_validation_trades(min_trades: int, val_bars: int, train_bars: int) -> int:
    return max(1, math.ceil(min_trades * val_bars / train_bars))


def run_selection(sel: Arrays, plan, a: int, ctx) -> dict:
    """Grid search on train [0,a) and validation [a,b). `sel` must be frame[0:b] ONLY (holdout isolation)."""
    b = len(sel)
    grid, strat, cfg = plan.grid, plan.strat, plan.cfg
    tp = TargetProvider(sel.c)
    n_c = len(grid.combos)
    total = 2 * n_c
    req_tr = plan.min_trades
    req_va = required_validation_trades(plan.min_trades, b - a, a)
    train, val = [], []
    done = 0
    for phase, s, e, store in (("train", 0, a, train), ("validation", a, b, val)):
        for params in grid.combos:
            ctx.check()
            ctx.progress(phase, done, total)
            seg = evaluate_segment(sel, tp.target(strat.id, params), s, e, cfg)
            store.append(seg.raw)
            done += 1
    tr_sc = [score(r, plan.objective) for r in train]
    va_sc = [score(r, plan.objective) for r in val]
    tr_el = [eligible(r, s, req_tr) for r, s in zip(train, tr_sc)]
    va_el = [eligible(r, s, req_va) for r, s in zip(val, va_sc)]
    order = sorted((i for i in range(n_c) if tr_el[i]), key=lambda i: (-tr_sc[i], i))
    rank = {i: k + 1 for k, i in enumerate(order)}
    finalists = order[:plan.finalists]
    ok = [i for i in finalists if va_el[i]]
    selected = min(ok, key=lambda i: (-va_sc[i], -tr_sc[i], i)) if ok else None
    return {"train": train, "val": val, "tr_sc": tr_sc, "va_sc": va_sc, "tr_el": tr_el, "va_el": va_el,
            "rank": rank, "finalists": set(finalists), "selected": selected, "order": order,
            "req_va": req_va, "tp": tp, "done": done, "total": total}


def run_optimize(plan, ctx=None, reuse_count: int = 0) -> dict:
    ctx = ctx or NullContext()
    arr, grid, strat, cfg = plan.arrays, plan.grid, plan.strat, plan.cfg
    n, a, b = len(arr), plan.a, plan.b
    sel = run_selection(arr.upto(b), plan, a, ctx)       # holdout bars are NOT passed in
    tr, va = sel["train"], sel["val"]
    si = sel["selected"]
    warnings = []
    comparison = {"train": None, "validation": None, "test": None}
    equity = {"train": [], "validation": [], "test": None}
    degr = {k: None for k in ("sharpe_val_minus_train", "sharpe_test_minus_train", "annual_return_val_minus_train",
                              "annual_return_test_minus_train", "max_dd_test_minus_train", "sharpe_retention_test")}
    stab = {"n_trials": len(grid.combos), "spearman_train_validation": None, "pct_profitable_train": None,
            "pct_profitable_validation": None, "neighbor_stability": None, "selected_train_rank": None}
    n_c = len(grid.combos)
    pairs = [(x, y) for x, y in zip(sel["tr_sc"], sel["va_sc"]) if x is not None and y is not None]
    stab["spearman_train_validation"] = _r(spearman([p[0] for p in pairs], [p[1] for p in pairs]), 3)
    stab["pct_profitable_train"] = _r(sum(r["total_return_pct"] > 0 for r in tr) / n_c * 100, 4)
    stab["pct_profitable_validation"] = _r(sum(r["total_return_pct"] > 0 for r in va) / n_c * 100, 4)
    if stab["pct_profitable_train"] is not None and stab["pct_profitable_train"] >= 80:
        warnings.append(f"{stab['pct_profitable_train']:.0f}% of all parameter sets were profitable in-sample. When nearly "
                        "every setting wins, the market regime (the underlying's own trend; see underlying_change_pct) "
                        "is the likely driver, not parameter skill.")
    selected_out = None
    test_raw = None
    if si is None:
        warnings.append("No finalist met the validation eligibility rules; nothing was selected and the holdout test "
                        "was NOT run.")
    else:
        params = grid.combos[si]
        ctx.check()
        ctx.progress("test", sel["total"], sel["total"])
        # selection is frozen here; only now are the holdout bars used
        full_tp = TargetProvider(arr.c)
        tgt = full_tp.target(strat.id, params)
        tr_seg = evaluate_segment(arr, tgt, 0, a, cfg)
        va_seg = evaluate_segment(arr, tgt, a, b, cfg)
        te_seg = evaluate_segment(arr, tgt, b, n, cfg)
        test_raw = te_seg.raw
        comparison = {"train": seg_out(tr_seg.raw), "validation": seg_out(va_seg.raw), "test": seg_out(te_seg.raw)}
        equity = {"train": equity_out(tr_seg.ts, tr_seg.equity), "validation": equity_out(va_seg.ts, va_seg.equity),
                  "test": equity_out(te_seg.ts, te_seg.equity)}
        d = degradation(tr_seg.raw, va_seg.raw, te_seg.raw)
        degr = {k: _r(v, 3 if k in ("sharpe_val_minus_train", "sharpe_test_minus_train", "sharpe_retention_test") else 4)
                for k, v in d.items()}
        stab["neighbor_stability"] = _r(neighbor_stability(si, grid.index, sel["tr_sc"], sel["tr_el"]), 3)
        stab["selected_train_rank"] = sel["rank"][si]
        selected_out = {"params": params, "train_rank": sel["rank"][si],
                        "strategy": {"id": strat.id, "params": params}}
        if te_seg.raw["stopped_out"]:
            warnings.append("The selected configuration was stopped out (equity reached zero) on the holdout test.")
    if reuse_count > 0:
        warnings.append(f"The holdout has already been evaluated by {reuse_count} earlier optimize job(s) on the same "
                        "data and split in this process; repeated looks make the test result optimistic.")
    ranked = sorted(range(n_c), key=lambda i: (sel["rank"].get(i, math.inf), i))
    cands = []
    for i in ranked:
        cands.append({
            "params": grid.combos[i], "train": seg_out(tr[i]), "validation": seg_out(va[i]),
            "train_score": score_out(sel["tr_sc"][i], plan.objective),
            "validation_score": score_out(sel["va_sc"][i], plan.objective),
            "train_eligible": sel["tr_el"][i], "validation_eligible": sel["va_el"][i],
            "train_rank": sel["rank"].get(i), "finalist": i in sel["finalists"], "selected": i == si,
        })
    ctx.progress("done", sel["total"], sel["total"])
    return {
        "kind": "optimize", "dataset": plan.dataset,
        "split": {"train": window(arr, 0, a), "validation": window(arr, a, b), "test": window(arr, b, n),
                  "max_warmup_bars": plan.max_warmup},
        "grid": grid.describe(), "objective": plan.objective, "candidates": cands, "selected": selected_out,
        "comparison": comparison, "degradation": degr, "stability": stab, "equity": equity,
        "holdout_reuse_count": reuse_count, "warnings": warnings, "assumptions": plan.assumptions,
    }
