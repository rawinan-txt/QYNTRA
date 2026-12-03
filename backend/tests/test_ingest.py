import urllib.error

import pandas as pd
import pytest

from goldquant import ingest
from goldquant.ingestion.downloader import Downloader, day_url, month_url
from datetime import date
from conftest import make_bi5


def test_urls_zero_based_month():
    assert month_url("XAUUSD", 2023, 1).endswith("/2023/00/BID_candles_hour_1.bi5")
    assert day_url("XAUUSD", date(2026, 12, 3)).endswith("/2026/11/03/BID_candles_min_1.bi5")


def test_downloader_retries_and_caches(tmp_path):
    calls = []
    sleeps = []

    def opener(url):
        calls.append(url)
        if len(calls) < 3:
            raise urllib.error.HTTPError(url, 503, "busy", {}, None)
        return b"payload"

    dl = Downloader(tmp_path, log=lambda *_: None, sleep=sleeps.append, opener=opener)
    assert dl.fetch("u", tmp_path / "f.bi5") == b"payload"
    assert len(calls) == 3 and 5 in sleeps and 10 in sleeps
    assert dl.fetch("u", tmp_path / "f.bi5") == b"payload"  # cache hit
    assert len(calls) == 3


def test_downloader_gives_up(tmp_path):
    def opener(url):
        raise urllib.error.URLError("down")

    dl = Downloader(tmp_path, log=lambda *_: None, sleep=lambda s: None, opener=opener)
    with pytest.raises(RuntimeError):
        dl.fetch("u", tmp_path / "f.bi5")


def test_minutes_to_h1_aggregation_skips_flat():
    # FIXTURE minutes
    m = pd.DataFrame(
        [(0, 10, 11, 9, 10.5, 1), (60, 10.5, 12, 10, 11, 2), (120, 11, 11, 11, 11, 0), (3600, 11, 13, 11, 12, 1)],
        columns=["ts", "open", "high", "low", "close", "volume"],
    )
    h = ingest.minutes_to_h1(m)
    assert list(h.ts) == [0, 3600]
    r = h.iloc[0]
    assert (r.open, r.high, r.low, r.close, r.volume) == (10, 12, 9, 11, 3)


def test_downloader_bounded_attempts(tmp_path):
    calls = []

    def opener(url):
        calls.append(url)
        raise urllib.error.HTTPError(url, 503, "busy", {}, None)

    dl = Downloader(tmp_path, log=lambda *_: None, sleep=lambda s: None, opener=opener)
    with pytest.raises(RuntimeError):
        dl.fetch("u", tmp_path / "f.bi5")
    assert len(calls) == 4  # bounded retries: never hammer a 503-ing provider


def test_offline_ingest_uses_cache_only(tmp_path, monkeypatch):
    """Offline build reads cached raw files and never constructs a network downloader."""
    from datetime import datetime, timezone
    from goldquant.ingestion import downloader as dlmod

    monkeypatch.setenv("GOLDQUANT_DATA_DIR", str(tmp_path))

    def boom(*a, **k):
        raise AssertionError("network downloader must not be used offline")

    monkeypatch.setattr(ingest, "Downloader", boom)
    monkeypatch.setattr(dlmod.Downloader, "_urlopen", staticmethod(boom))
    raw = tmp_path / "raw" / "XAUUSD"
    raw.mkdir(parents=True)
    # TEST FIXTURE (not market data): two hourly candles in Jan 2025, one closed-market flat bar.
    recs = [(0, 2000.0, 2003.0, 1999.0, 2002.0, 1.0), (3600, 2002.0, 2005.0, 2001.0, 2004.0, 2.0),
            (7200, 2003.0, 2003.0, 2003.0, 2003.0, 0.0)]
    (raw / "XAUUSD_2025-01_H1.bi5").write_bytes(make_bi5(recs))
    meta = ingest.run("XAUUSD", "2025-01", "2025-02", now=datetime(2026, 12, 3, tzinfo=timezone.utc), offline=True)
    assert meta["validation"]["rows_raw"] == 3
    assert meta["validation"]["issues"]["non_trading_flat_bars"] == 1
    assert "offline" in meta["source"]["feed"]
    assert (tmp_path / "parquet" / "XAUUSD" / "H1.parquet").exists()
