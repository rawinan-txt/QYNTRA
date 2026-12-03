"""Random-walk TEST FIXTURES (seeded, synthetic; NOT market data). Used only by research tests."""
import numpy as np
import pandas as pd
import pytest

from goldquant.api.main import create_app
from goldquant.market.service import MarketDataService
from goldquant.research.jobs import JobManager
from goldquant.storage import store

T0 = 1704067200
H = 3600


def rw_frame(n=1000, seed=1, step=3.0, ts_step=H):
    rng = np.random.RandomState(seed)
    close = 2000 + np.cumsum(rng.normal(0, step, n))
    open_ = np.concatenate([[2000.0], close[:-1]])
    high = np.maximum(open_, close) + np.abs(rng.normal(0, step / 2, n))
    low = np.minimum(open_, close) - np.abs(rng.normal(0, step / 2, n))
    return pd.DataFrame({"ts": T0 + np.arange(n) * ts_step, "open": open_, "high": high, "low": low,
                         "close": close, "volume": np.ones(n)})


META = {"symbol": "XAUUSD", "price_side": "bid", "timezone": "UTC",
        "source": {"provider": "Dukascopy", "feed": "f", "url": "u", "license_note": "l"},
        "retrieved_at": "2026-12-03T13:55:12Z",
        "validation": {"checked_at": "2026-12-03T13:55:12Z", "rows_raw": 0, "rows_dropped": 0, "issues": {}}}


def make_svc(root, n=1000, seed=1) -> MarketDataService:
    store.write_dataset("XAUUSD", rw_frame(n, seed), META, root=root)
    return MarketDataService(root)


def make_client(root, n=1000, seed=1):
    svc = make_svc(root, n, seed)
    mgr = JobManager(results_dir=root / "research")
    return svc, mgr, create_app(svc, mgr)
