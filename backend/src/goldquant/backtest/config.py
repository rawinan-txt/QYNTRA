"""Request validation for POST /api/v1/backtests. Pydantic failures map to INVALID_PARAMS."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Num = float


class StrategyIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    params: dict[str, Any] = Field(default_factory=dict)


class SizingIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["fixed_lots", "risk_percent", "percent_equity"] = "fixed_lots"
    lots: float = 0.10
    risk_percent: float = 1.0
    percent: float = 100.0
    max_leverage: float = Field(100.0, ge=1, le=500)

    @model_validator(mode="after")
    def _active_field_range(self):
        # Fields of the inactive modes are ignored (contract), so only the active one is range-checked.
        rules = {"fixed_lots": ("lots", 0.01, 100), "risk_percent": ("risk_percent", 0.01, 100),
                 "percent_equity": ("percent", 1, 1000)}
        name, lo, hi = rules[self.mode]
        v = getattr(self, name)
        if not lo <= v <= hi:
            raise ValueError(f"sizing.{name} must be between {lo} and {hi}")
        return self


class CostsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    spread: float = Field(0.30, ge=0, le=50)
    slippage: float = Field(0.10, ge=0, le=50)
    commission_per_lot: float = Field(3.50, ge=0, le=1000)


class RiskIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    stop_loss: float | None = Field(None, gt=0, le=10000)
    take_profit: float | None = Field(None, gt=0, le=10000)


class BacktestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    symbol: str = "XAUUSD"
    timeframe: str = "H4"
    start: int | str | None = None
    end: int | str | None = None
    strategy: StrategyIn
    direction: Literal["both", "long_only", "short_only"] = "both"
    initial_capital: float = Field(10000, ge=100, le=100_000_000)
    sizing: SizingIn = Field(default_factory=SizingIn)
    costs: CostsIn = Field(default_factory=CostsIn)
    risk: RiskIn = Field(default_factory=RiskIn)

    @model_validator(mode="after")
    def _risk_needs_sl(self):
        if self.sizing.mode == "risk_percent" and self.risk.stop_loss is None:
            raise ValueError("sizing.mode 'risk_percent' requires risk.stop_loss")
        return self
