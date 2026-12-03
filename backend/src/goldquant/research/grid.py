"""Parameter grid generation (docs/RESEARCH.md section 3)."""
from __future__ import annotations

import itertools
import math
from dataclasses import dataclass, field

from ..backtest.strategies import Strategy
from .errors import ResearchError

MAX_RAW = 100_000
MAX_COMBINATIONS_HARD = 1000
MAX_WF_EVALUATIONS = 5000

DEFAULT_GRIDS = {
    "ema_cross": {"fast": {"start": 5, "stop": 50, "step": 5}, "slow": {"start": 20, "stop": 200, "step": 20}},
    "rsi_reversion": {"period": {"start": 7, "stop": 21, "step": 7}, "oversold": {"start": 20, "stop": 35, "step": 5},
                      "overbought": {"start": 65, "stop": 80, "step": 5},
                      "exit_level": {"start": 50, "stop": 50, "step": 1}},
}


@dataclass
class Grid:
    names: list[str]
    values: dict[str, list]
    combos: list[dict] = field(default_factory=list)       # valid combos, lexicographic order
    index: list[tuple] = field(default_factory=list)       # per-combo tuple of value indices
    raw: int = 0

    @property
    def invalid_skipped(self) -> int:
        return self.raw - len(self.combos)

    def describe(self) -> dict:
        return {"params": self.names, "values": self.values, "raw_combinations": self.raw,
                "valid_combinations": len(self.combos), "invalid_skipped": self.invalid_skipped}


def _num(name: str, key: str, v):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        raise ResearchError("INVALID_PARAMS", f"grid.{name}.{key} must be a finite number")
    return v


def param_values(spec, g: dict) -> list:
    start, stop, step = (_num(spec.name, k, g.get(k)) for k in ("start", "stop", "step"))
    if step <= 0:
        raise ResearchError("INVALID_PARAMS", f"grid.{spec.name}.step must be > 0")
    if start > stop:
        raise ResearchError("INVALID_PARAMS", f"grid.{spec.name}.start must be <= stop")
    is_int = spec.type == "int"
    if is_int:
        for k, v in (("start", start), ("stop", stop), ("step", step)):
            if float(v) != int(v):
                raise ResearchError("INVALID_PARAMS", f"grid.{spec.name}.{k} must be a whole number for an int parameter")
        start, stop, step = int(start), int(stop), int(step)
    count = int(math.floor((stop - start) / step + 1e-9)) + 1
    if count > MAX_RAW:
        raise ResearchError("GRID_TOO_LARGE", f"grid.{spec.name} has {count} values (limit {MAX_RAW} raw combinations)")
    vals = []
    for k in range(count):
        v = start + k * step
        v = int(v) if is_int else round(float(v), 6)
        if not spec.min <= v <= spec.max:
            raise ResearchError("INVALID_PARAMS",
                                f"grid.{spec.name} value {v} outside allowed range [{spec.min}, {spec.max}]")
        vals.append(v)
    return vals


def build_grid(strat: Strategy, grid: dict | None, max_combinations: int) -> Grid:
    grid = grid or {}
    specs = {p.name: p for p in strat.params}
    unknown = sorted(set(grid) - set(specs))
    if unknown:
        raise ResearchError("INVALID_PARAMS", f"Unknown grid parameter(s) for {strat.id}: {', '.join(unknown)}")
    names = [p.name for p in strat.params]
    values: dict[str, list] = {}
    raw = 1
    for p in strat.params:
        if p.name in grid:
            values[p.name] = param_values(p, grid[p.name])
        else:
            values[p.name] = [int(p.default) if p.type == "int" else float(p.default)]
        raw *= len(values[p.name])
        if raw > MAX_RAW:
            raise ResearchError("GRID_TOO_LARGE", f"Raw grid exceeds {MAX_RAW} combinations")
    g = Grid(names, values, raw=raw)
    for idx in itertools.product(*(range(len(values[n])) for n in names)):
        params = {n: values[n][i] for n, i in zip(names, idx)}
        if strat.check(params) is None:
            g.combos.append(params)
            g.index.append(idx)
            if len(g.combos) > max_combinations:
                raise ResearchError("GRID_TOO_LARGE",
                                    f"More than {max_combinations} valid combinations; narrow the grid or raise max_combinations")
    if not g.combos:
        raise ResearchError("INVALID_PARAMS", "Grid contains no valid parameter combination (all violate constraints)")
    return g


def max_warmup(strat: Strategy, grid: Grid) -> int:
    return max(strat.warmup(p) for p in grid.combos)
