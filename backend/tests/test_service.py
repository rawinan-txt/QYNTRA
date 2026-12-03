import pytest

from goldquant.market.service import MarketDataService, NoData, UnknownSymbol, UnknownTimeframe
from conftest import T0, H


def test_limit_returns_most_recent_ascending(data_root):
    svc = MarketDataService(data_root)
    df, trunc = svc.query("XAUUSD", "H1", limit=5)
    assert trunc and len(df) == 5
    assert list(df.ts) == sorted(df.ts)
    assert df.ts.iloc[-1] == T0 + 59 * H


def test_range_inclusive(data_root):
    svc = MarketDataService(data_root)
    df, trunc = svc.query("XAUUSD", "H1", start=T0, end=T0 + 2 * H)
    assert list(df.ts) == [T0, T0 + H, T0 + 2 * H] and not trunc


def test_gap_hours_absent(data_root):
    df, _ = MarketDataService(data_root).query("XAUUSD", "H1", start=T0 + 11 * H, end=T0 + 13 * H)
    assert df.empty


def test_errors(data_root, tmp_path):
    svc = MarketDataService(data_root)
    with pytest.raises(UnknownSymbol):
        svc.query("EURUSD", "H1")
    with pytest.raises(UnknownTimeframe):
        svc.query("XAUUSD", "M5")
    with pytest.raises(NoData):
        MarketDataService(tmp_path / "empty").query("XAUUSD", "H1")


def test_coverage_iso(data_root):
    cov = MarketDataService(data_root).coverage("XAUUSD")
    assert cov["H1"]["first"] == "2024-01-01T00:00:00Z"
    assert cov["D1"]["count"] == 3
