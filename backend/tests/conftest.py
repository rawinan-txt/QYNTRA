"""Shared fixtures. All candle data here is a hand-written TEST FIXTURE, not market data."""
import lzma
import struct

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from goldquant.api.main import create_app
from goldquant.market.service import MarketDataService
from goldquant.storage import store

H = 3600


def make_bi5(records, point_scale=1000):
    """Build a bi5 payload from (offset, o, h, l, c, vol) in USD. FIXTURE ONLY. Disk order is O,C,L,H."""
    raw = b"".join(
        struct.pack(">IIIIIf", off, round(o * point_scale), round(c * point_scale),
                    round(l * point_scale), round(h * point_scale), v)
        for off, o, h, l, c, v in records
    )
    return lzma.compress(raw)


# 2024-01-01 00:00 UTC is a Monday; epoch below.
T0 = 1704067200


def fixture_h1(n=60):
    """n consecutive synthetic test hours starting at T0, with a gap after hour 10 (3 missing hours)."""
    rows = []
    price = 2000.0
    for i in range(n):
        if 11 <= i <= 13:
            continue
        o = price
        c = price + 1.0
        rows.append((T0 + i * H, o, c + 0.5, o - 0.5, c, 10.0 + i))
        price = c
    return pd.DataFrame(rows, columns=["ts", "open", "high", "low", "close", "volume"])


@pytest.fixture
def data_root(tmp_path):
    tmp_path = tmp_path / "full"
    meta = {
        "symbol": "XAUUSD", "price_side": "bid", "timezone": "UTC",
        "source": {"provider": "Dukascopy", "feed": "f", "url": "u", "license_note": "l"},
        "retrieved_at": "2026-12-03T13:55:12Z",
        "validation": {"checked_at": "2026-12-03T13:55:12Z", "rows_raw": 60, "rows_dropped": 3,
                       "issues": {"non_trading_flat_bars": 3, "ohlc_inconsistent": 0, "duplicates": 0,
                                  "non_positive_price": 0, "outlier_jumps": 0}},
    }
    store.write_dataset("XAUUSD", fixture_h1(), meta, root=tmp_path)
    return tmp_path


@pytest.fixture
def client(data_root):
    return TestClient(create_app(MarketDataService(data_root)))


@pytest.fixture
def empty_client(tmp_path):
    return TestClient(create_app(MarketDataService(tmp_path / "empty")))
