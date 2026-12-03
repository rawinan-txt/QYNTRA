"""Central configuration: data directory and instrument registry."""
from __future__ import annotations

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2]

# Instrument registry. point_scale: Dukascopy integer price / point_scale = USD.
INSTRUMENTS = {
    "XAUUSD": {
        "name": "Gold Spot / U.S. Dollar",
        "price_precision": 2,
        "point_scale": 1000,
    }
}
TIMEFRAMES = ("H1", "H4", "D1")

SOURCE = {
    "provider": "Dukascopy",
    "feed": "Dukascopy historical datafeed (BID hourly candles)",
    "url": "https://www.dukascopy.com/swiss/english/marketwatch/historical/",
    "license_note": "Data downloaded for personal research only. Not redistributed. Subject to Dukascopy terms.",
}


def data_dir() -> Path:
    """Data root; override with GOLDQUANT_DATA_DIR."""
    env = os.environ.get("GOLDQUANT_DATA_DIR")
    return Path(env) if env else BACKEND_DIR / "data"
