import lzma

import pytest

from goldquant.ingestion.decoder import decode_bi5
from conftest import make_bi5


def test_decode_field_order_and_scale():
    # FIXTURE: one record, USD values; disk order O,C,L,H
    raw = make_bi5([(3600, 2000.123, 2010.5, 1995.0, 2005.25, 42.5)])
    df = decode_bi5(raw, period_start=1_000_000)
    r = df.iloc[0]
    assert r.ts == 1_003_600
    assert (r.open, r.high, r.low, r.close) == (2000.123, 2010.5, 1995.0, 2005.25)
    assert r.volume == 42.5
    assert df.ts.dtype == "int64"


def test_decode_empty_bytes_is_empty_frame():
    df = decode_bi5(b"", 0)
    assert df.empty and list(df.columns) == ["ts", "open", "high", "low", "close", "volume"]


def test_decode_bad_length():
    with pytest.raises(ValueError):
        decode_bi5(lzma.compress(b"\x00" * 25), 0)


def test_price_scale_sanity_gold_range():
    # A fixture price of $3,500 must round-trip into the plausible 2,600-4,500 gold range
    df = decode_bi5(make_bi5([(0, 3500.0, 3501.0, 3499.0, 3500.5, 1.0)]), 0)
    assert 2600 <= df.close.iloc[0] <= 4500
