"""Cached / vectorized strategy targets. Must equal backtest.strategies targets (tested).

Indicators are causal, so the target computed once on frame[0:E] and sliced to [0:e] equals the target
computed on the prefix frame[0:e] (docs/RESEARCH.md 2.1; verified by tests).
"""
from __future__ import annotations

import numpy as np

from ..backtest.indicators import ema, rsi


class TargetProvider:
    def __init__(self, close):
        self.close = np.asarray(close, dtype=float)
        self._ema: dict[int, np.ndarray] = {}
        self._rsi: dict[int, np.ndarray] = {}
        self._targets: dict[tuple, np.ndarray] = {}

    def ema(self, n: int) -> np.ndarray:
        if n not in self._ema:
            self._ema[n] = ema(self.close, n)
        return self._ema[n]

    def rsi(self, n: int) -> np.ndarray:
        if n not in self._rsi:
            self._rsi[n] = rsi(self.close, n)
        return self._rsi[n]

    def target(self, strategy_id: str, params: dict) -> np.ndarray:
        key = (strategy_id, tuple(sorted(params.items())))
        if key not in self._targets:
            if strategy_id == "ema_cross":
                t = self._ema_cross(params["fast"], params["slow"])
            elif strategy_id == "rsi_reversion":
                t = self._rsi_reversion(params)
            else:
                raise KeyError(strategy_id)
            self._targets[key] = t
        return self._targets[key]

    def _ema_cross(self, fast: int, slow: int) -> np.ndarray:
        f, s = self.ema(fast), self.ema(slow)
        n = len(f)
        out = np.zeros(n, dtype=np.int8)
        if n < 2:
            return out
        ok = ~(np.isnan(f) | np.isnan(s))
        okp = ok[1:] & ok[:-1]
        up = okp & (f[1:] > s[1:]) & (f[:-1] <= s[:-1])
        dn = okp & (f[1:] < s[1:]) & (f[:-1] >= s[:-1])
        ev = np.zeros(n, dtype=np.int8)
        ev[1:] = np.where(up, 1, np.where(dn, -1, 0))
        last = np.maximum.accumulate(np.where(ev != 0, np.arange(n), -1))
        return np.where(last >= 0, ev[np.maximum(last, 0)], 0).astype(np.int8)

    def _rsi_reversion(self, p: dict) -> np.ndarray:
        r = self.rsi(p["period"]).tolist()
        os_, ob, ex = float(p["oversold"]), float(p["overbought"]), float(p["exit_level"])
        out = [0] * len(r)
        state = 0
        for i, v in enumerate(r):
            if v == v:  # not NaN
                if state == 0:
                    if v < os_:
                        state = 1
                    elif v > ob:
                        state = -1
                elif state == 1:
                    if v >= ex:
                        state = 0
                elif v <= ex:
                    state = 0
            out[i] = state
        return np.array(out, dtype=np.int8)
