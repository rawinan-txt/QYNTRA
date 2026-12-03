"""Parquet store + meta.json sidecar."""
from __future__ import annotations

import json
from pathlib import Path

import pandas as pd

from ..config import data_dir


def dataset_dir(symbol: str, root: Path | None = None) -> Path:
    return (root or data_dir()) / "parquet" / symbol


def write_dataset(symbol: str, h1: pd.DataFrame, meta: dict, root: Path | None = None) -> Path:
    d = dataset_dir(symbol, root)
    d.mkdir(parents=True, exist_ok=True)
    h1.to_parquet(d / "H1.parquet", index=False, engine="pyarrow")
    (d / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return d


def read_h1(symbol: str, root: Path | None = None) -> pd.DataFrame | None:
    p = dataset_dir(symbol, root) / "H1.parquet"
    return pd.read_parquet(p) if p.exists() else None


def read_meta(symbol: str, root: Path | None = None) -> dict | None:
    p = dataset_dir(symbol, root) / "meta.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None
