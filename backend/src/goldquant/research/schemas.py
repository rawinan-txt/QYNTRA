"""Request models and static config for research jobs."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ..backtest.config import CostsIn, RiskIn, SizingIn
from .grid import DEFAULT_GRIDS, MAX_COMBINATIONS_HARD, MAX_RAW, MAX_WF_EVALUATIONS
from .segments import OBJECTIVES

MIN_SEGMENT_BARS = 50
MAX_BUDGET_S = 600


class SplitIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    train_pct: int = 60
    validation_pct: int = 20
    test_pct: int = 20


class WalkForwardIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["rolling", "expanding"] = "rolling"
    folds: int = Field(5, ge=2, le=12)
    initial_train_pct: int = Field(50, ge=20, le=80)


class BaseIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    direction: Literal["both", "long_only", "short_only"] = "both"
    initial_capital: float = Field(10000, ge=100, le=100_000_000)
    sizing: SizingIn = Field(default_factory=SizingIn)
    costs: CostsIn = Field(default_factory=CostsIn)
    risk: RiskIn = Field(default_factory=RiskIn)

    @model_validator(mode="after")
    def _risk_needs_sl(self):
        if self.sizing.mode == "risk_percent" and self.risk.stop_loss is None:
            raise ValueError("sizing.mode 'risk_percent' requires base.risk.stop_loss")
        return self


class ResearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["optimize", "walk_forward"]
    symbol: str = "XAUUSD"
    timeframe: str = "H4"
    start: int | str | None = None
    end: int | str | None = None
    strategy_id: str
    grid: dict[str, Any] | None = None
    objective: Literal["sharpe", "total_return", "profit_factor", "return_over_drawdown"] = "sharpe"
    min_trades: int = Field(10, ge=1, le=1000)
    max_combinations: int = Field(300, ge=1, le=MAX_COMBINATIONS_HARD)
    time_budget_s: float = Field(120, gt=0, le=MAX_BUDGET_S)
    finalists: int = Field(10, ge=1, le=50)
    split: SplitIn = Field(default_factory=SplitIn)
    walk_forward: WalkForwardIn = Field(default_factory=WalkForwardIn)
    base: BaseIn = Field(default_factory=BaseIn)

    @model_validator(mode="after")
    def _split(self):
        s = self.split
        if self.kind == "optimize":
            if not (40 <= s.train_pct <= 80 and 10 <= s.validation_pct <= 30 and 10 <= s.test_pct <= 30):
                raise ValueError("split: train_pct 40-80, validation_pct 10-30, test_pct 10-30")
            if s.train_pct + s.validation_pct + s.test_pct != 100:
                raise ValueError("split percentages must sum to 100")
        elif not 10 <= s.test_pct <= 30:
            raise ValueError("split.test_pct (holdout) must be between 10 and 30")
        return self


def config_payload() -> dict:
    return {
        "objectives": [
            {"id": "sharpe", "label": "Sharpe ratio"}, {"id": "total_return", "label": "Total return %"},
            {"id": "profit_factor", "label": "Profit factor"},
            {"id": "return_over_drawdown", "label": "Return / max drawdown"}],
        "limits": {"max_combinations": MAX_COMBINATIONS_HARD, "max_raw_combinations": MAX_RAW,
                   "max_walk_forward_evaluations": MAX_WF_EVALUATIONS, "max_time_budget_s": MAX_BUDGET_S,
                   "min_segment_bars": MIN_SEGMENT_BARS, "max_folds": 12, "min_folds": 2},
        "defaults": {
            "objective": "sharpe", "min_trades": 10, "max_combinations": 300, "time_budget_s": 120, "finalists": 10,
            "split": {"train_pct": 60, "validation_pct": 20, "test_pct": 20},
            "walk_forward": {"mode": "rolling", "folds": 5, "initial_train_pct": 50}},
        "default_grids": DEFAULT_GRIDS,
    }


assert set(OBJECTIVES) == {"sharpe", "total_return", "profit_factor", "return_over_drawdown"}
