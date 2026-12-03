"""Shared time parsing."""
from __future__ import annotations

import pandas as pd


def parse_time_value(value: str) -> int:
    """ISO-8601 (UTC assumed when naive) or epoch seconds -> epoch seconds. Raises ValueError."""
    v = value.strip()
    if v.lstrip("-").isdigit():
        return int(v)
    ts = pd.Timestamp(v.replace("Z", "+00:00") if v.endswith("Z") else v)
    ts = ts.tz_localize("UTC") if ts.tzinfo is None else ts.tz_convert("UTC")
    return int(ts.timestamp())


def iso(ts: int) -> str:
    return pd.Timestamp(int(ts), unit="s", tz="UTC").strftime("%Y-%m-%dT%H:%M:%SZ")
