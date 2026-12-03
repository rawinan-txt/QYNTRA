"""Validation and cleaning of decoded candles."""
from __future__ import annotations

from dataclasses import dataclass, field

import pandas as pd

JUMP_THRESHOLD = 0.10


@dataclass
class ValidationReport:
    rows_raw: int = 0
    rows_dropped: int = 0
    issues: dict = field(
        default_factory=lambda: {
            "non_trading_flat_bars": 0,
            "ohlc_inconsistent": 0,
            "duplicates": 0,
            "non_positive_price": 0,
            "outlier_jumps": 0,
        }
    )


def validate(df: pd.DataFrame) -> tuple[pd.DataFrame, ValidationReport]:
    """Return (clean sorted frame, report). Order of checks is fixed so counts are disjoint."""
    rep = ValidationReport(rows_raw=len(df))
    df = df.sort_values("ts", kind="stable").reset_index(drop=True)

    dup = df.duplicated("ts", keep="first")
    rep.issues["duplicates"] = int(dup.sum())
    df = df[~dup]

    px = ["open", "high", "low", "close"]
    nonpos = (df[px] <= 0).any(axis=1)
    rep.issues["non_positive_price"] = int(nonpos.sum())
    df = df[~nonpos]

    flat = (
        (df.open == df.high) & (df.high == df.low) & (df.low == df.close) & (df.volume == 0)
    )
    rep.issues["non_trading_flat_bars"] = int(flat.sum())
    df = df[~flat]

    bad = (
        (df.high < df[["open", "close"]].max(axis=1))
        | (df.low > df[["open", "close"]].min(axis=1))
        | (df.high < df.low)
    )
    rep.issues["ohlc_inconsistent"] = int(bad.sum())
    df = df[~bad].reset_index(drop=True)

    if len(df) > 1:
        jumps = (df.close.pct_change().abs() > JUMP_THRESHOLD).sum()
        rep.issues["outlier_jumps"] = int(jumps)

    rep.rows_dropped = rep.rows_raw - len(df)
    return df, rep
