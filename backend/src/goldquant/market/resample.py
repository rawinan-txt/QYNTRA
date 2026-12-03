"""H1 -> H4 / D1 resampling, UTC-aligned, empty buckets omitted."""
from __future__ import annotations

import pandas as pd

BUCKET_SECONDS = {"H1": 3600, "H4": 4 * 3600, "D1": 86400}


def resample(h1: pd.DataFrame, timeframe: str) -> pd.DataFrame:
    if timeframe == "H1":
        return h1
    size = BUCKET_SECONDS[timeframe]  # epoch 0 is 00:00 UTC, so floor-division aligns buckets
    if h1.empty:
        return h1.copy()
    g = h1.assign(bucket=(h1["ts"] // size) * size).groupby("bucket", sort=True)
    out = g.agg(
        open=("open", "first"),
        high=("high", "max"),
        low=("low", "min"),
        close=("close", "last"),
        volume=("volume", "sum"),
    )
    out.index.name = "ts"
    return out.reset_index().astype({"ts": "int64"})
