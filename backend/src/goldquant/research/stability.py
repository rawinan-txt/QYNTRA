"""Overfitting / stability indicators (docs/RESEARCH.md section 5)."""
from __future__ import annotations

import numpy as np


def _ranks(x) -> np.ndarray:
    x = np.asarray(x, dtype=float)
    order = np.argsort(x, kind="stable")
    ranks = np.empty(len(x))
    i = 0
    while i < len(x):
        j = i
        while j + 1 < len(x) and x[order[j + 1]] == x[order[i]]:
            j += 1
        ranks[order[i:j + 1]] = (i + j) / 2.0 + 1.0
        i = j + 1
    return ranks


def spearman(a, b) -> float | None:
    """Spearman rank correlation (average ranks for ties). None if < 5 pairs or a constant series."""
    if len(a) != len(b) or len(a) < 5:
        return None
    ra, rb = _ranks(a), _ranks(b)
    da, db = ra - ra.mean(), rb - rb.mean()
    den = float(np.sqrt((da ** 2).sum() * (db ** 2).sum()))
    if den == 0:
        return None
    return float((da * db).sum() / den)


def neighbor_stability(sel: int, index: list[tuple], scores: list, eligible: list) -> float | None:
    """Mean train score of grid neighbours (+-1 step in exactly one parameter, valid and train-eligible)
    divided by the selected candidate's own train score. None if its score <= 0 or no neighbours."""
    own = scores[sel]
    if own is None or own <= 0:
        return None
    base = index[sel]
    vals = []
    for k, idx in enumerate(index):
        if k == sel or not eligible[k]:
            continue
        diff = [abs(x - y) for x, y in zip(idx, base)]
        if sum(diff) == 1:  # differs by exactly one step in exactly one parameter
            vals.append(scores[k])
    if not vals:
        return None
    return float(sum(vals) / len(vals) / own)


def diff(a, b):
    return None if a is None or b is None else a - b


def degradation(train: dict, val: dict, test: dict | None) -> dict:
    ts_, vs, es = train["sharpe_ratio"], val["sharpe_ratio"], (test or {}).get("sharpe_ratio")
    ta, va, ea = train["annual_return_pct"], val["annual_return_pct"], (test or {}).get("annual_return_pct")
    ret = None
    if test is not None and ts_ is not None and ts_ > 0 and es is not None:
        ret = es / ts_
    return {
        "sharpe_val_minus_train": diff(vs, ts_),
        "sharpe_test_minus_train": diff(es, ts_),
        "annual_return_val_minus_train": diff(va, ta),
        "annual_return_test_minus_train": diff(ea, ta),
        "max_dd_test_minus_train": diff((test or {}).get("max_drawdown_pct"), train["max_drawdown_pct"]),
        "sharpe_retention_test": ret,
    }
