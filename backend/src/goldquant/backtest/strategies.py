"""Strategy registry. A strategy maps candles to a causal target position series in {-1,0,+1}."""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Callable

import numpy as np

from .indicators import ema, rsi


class InvalidStrategy(Exception):
    pass


class InvalidParams(Exception):
    pass


@dataclass(frozen=True)
class ParamSpec:
    name: str
    label: str
    type: str  # "int" | "float"
    default: float
    min: float
    max: float
    step: float

    def to_dict(self) -> dict:
        return {"name": self.name, "label": self.label, "type": self.type, "default": self.default,
                "min": self.min, "max": self.max, "step": self.step}


@dataclass(frozen=True)
class Strategy:
    id: str
    name: str
    description: str
    params: tuple[ParamSpec, ...]
    constraints: tuple[str, ...]
    check: Callable[[dict], str | None]       # returns an error message if constraint violated
    warmup: Callable[[dict], int]
    target_fn: Callable[[np.ndarray, dict], np.ndarray]  # close array -> int8 targets

    def params_spec(self) -> list[ParamSpec]:
        return list(self.params)

    def resolve(self, given: dict | None) -> dict:
        """Fill defaults, validate names / types / ranges / constraints. Raises InvalidParams."""
        given = dict(given or {})
        specs = {p.name: p for p in self.params}
        unknown = sorted(set(given) - set(specs))
        if unknown:
            raise InvalidParams(f"Unknown parameter(s) for {self.id}: {', '.join(unknown)}")
        out: dict = {}
        for p in self.params:
            v = given.get(p.name, p.default)
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                raise InvalidParams(f"Parameter '{p.name}' must be a number")
            if p.type == "int":
                if float(v) != int(v):
                    raise InvalidParams(f"Parameter '{p.name}' must be a whole number, got {v}")
                v = int(v)
            else:
                v = float(v)
            if not p.min <= v <= p.max:
                raise InvalidParams(f"Parameter '{p.name}' must be between {p.min} and {p.max}, got {v}")
            out[p.name] = v
        msg = self.check(out)
        if msg:
            raise InvalidParams(msg)
        return out

    def target(self, candles, params: dict | None = None) -> np.ndarray:
        p = self.resolve(params)
        close = np.asarray(candles["close"], dtype=float)
        return self.target_fn(close, p)


def _ema_cross_target(close: np.ndarray, p: dict) -> np.ndarray:
    f, s = ema(close, p["fast"]), ema(close, p["slow"])
    out = np.zeros(len(close), dtype=np.int8)
    state = 0
    for i in range(1, len(close)):
        if not (np.isnan(f[i]) or np.isnan(s[i]) or np.isnan(f[i - 1]) or np.isnan(s[i - 1])):
            if f[i] > s[i] and f[i - 1] <= s[i - 1]:
                state = 1
            elif f[i] < s[i] and f[i - 1] >= s[i - 1]:
                state = -1
        out[i] = state
    return out


def _rsi_target(close: np.ndarray, p: dict) -> np.ndarray:
    r = rsi(close, p["period"])
    out = np.zeros(len(close), dtype=np.int8)
    state = 0
    for i in range(len(close)):
        v = r[i]
        if not np.isnan(v):
            if state == 0:
                if v < p["oversold"]:
                    state = 1
                elif v > p["overbought"]:
                    state = -1
            elif state == 1:
                if v >= p["exit_level"]:
                    state = 0
            else:
                if v <= p["exit_level"]:
                    state = 0
        out[i] = state
    return out


STRATEGIES: dict[str, Strategy] = {
    "ema_cross": Strategy(
        id="ema_cross",
        name="EMA Crossover",
        description="Long when the fast EMA crosses above the slow EMA, short when it crosses below.",
        params=(
            ParamSpec("fast", "Fast EMA", "int", 20, 2, 500, 1),
            ParamSpec("slow", "Slow EMA", "int", 50, 3, 1000, 1),
        ),
        constraints=("fast < slow",),
        check=lambda p: None if p["fast"] < p["slow"] else "Constraint violated: fast < slow",
        warmup=lambda p: p["slow"],
        target_fn=_ema_cross_target,
    ),
    "rsi_reversion": Strategy(
        id="rsi_reversion",
        name="RSI Mean Reversion",
        description="Long when RSI drops below oversold, short above overbought; exit when RSI crosses back to the exit level.",
        params=(
            ParamSpec("period", "RSI period", "int", 14, 2, 200, 1),
            ParamSpec("oversold", "Oversold", "float", 30, 1, 49, 1),
            ParamSpec("overbought", "Overbought", "float", 70, 51, 99, 1),
            ParamSpec("exit_level", "Exit level", "float", 50, 1, 99, 1),
        ),
        constraints=("oversold < exit_level < overbought",),
        check=lambda p: None if p["oversold"] < p["exit_level"] < p["overbought"]
        else "Constraint violated: oversold < exit_level < overbought",
        warmup=lambda p: p["period"] + 1,
        target_fn=_rsi_target,
    ),
}


def get_strategy(strategy_id: str) -> Strategy:
    try:
        return STRATEGIES[strategy_id]
    except (KeyError, TypeError):
        raise InvalidStrategy(f"Unknown strategy {strategy_id!r}. Use one of: {', '.join(STRATEGIES)}")
