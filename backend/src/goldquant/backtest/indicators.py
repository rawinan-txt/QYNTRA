"""Indicators exactly per docs/BACKTESTING.md section 3.1. Causal: value[i] uses close[0..i] only."""
from __future__ import annotations

import numpy as np


def ema(close, n: int) -> np.ndarray:
    """EMA(n), alpha=2/(n+1), seeded with SMA(close[0..n-1]) at index n-1. NaN before that."""
    x = np.asarray(close, dtype=float)
    out = np.full(len(x), np.nan)
    if n < 1 or len(x) < n:
        return out
    a = 2.0 / (n + 1)
    prev = float(x[:n].mean())
    out[n - 1] = prev
    for i in range(n, len(x)):
        prev = a * x[i] + (1 - a) * prev
        out[i] = prev
    return out


def rsi(close, n: int) -> np.ndarray:
    """Wilder RSI(n). Seeded at index n with mean of first n gains/losses. NaN before that."""
    x = np.asarray(close, dtype=float)
    out = np.full(len(x), np.nan)
    if n < 1 or len(x) <= n:
        return out
    d = np.diff(x)
    gain = np.maximum(d, 0.0)
    loss = np.maximum(-d, 0.0)
    ag = float(gain[:n].mean())  # gain[k] belongs to bar k+1
    al = float(loss[:n].mean())

    def val(g: float, l: float) -> float:
        if l == 0:
            return 100.0 if g > 0 else 50.0
        return 100.0 - 100.0 / (1.0 + g / l)

    out[n] = val(ag, al)
    for i in range(n + 1, len(x)):
        ag = (ag * (n - 1) + gain[i - 1]) / n
        al = (al * (n - 1) + loss[i - 1]) / n
        out[i] = val(ag, al)
    return out
