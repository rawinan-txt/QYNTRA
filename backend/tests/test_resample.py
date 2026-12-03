import pandas as pd

from goldquant.market.resample import resample
from conftest import T0, fixture_h1, H


def test_h4_alignment_and_aggregation():
    h4 = resample(fixture_h1(), "H4")
    assert all(t % (4 * H) == 0 for t in h4.ts)
    first = h4.iloc[0]
    h1 = fixture_h1().iloc[:4]
    assert first.ts == T0
    assert first.open == h1.open.iloc[0] and first.close == h1.close.iloc[-1]
    assert first.high == h1.high.max() and first.low == h1.low.min()
    assert first.volume == h1.volume.sum()


def test_d1_alignment_and_bucket_count():
    d1 = resample(fixture_h1(), "D1")  # 60 hours -> 3 UTC days
    assert list(d1.ts) == [T0, T0 + 86400, T0 + 2 * 86400]
    assert all(t % 86400 == 0 for t in d1.ts)


def test_boundary_hour_goes_to_next_bucket():
    rows = [(T0 + 3 * H, 1, 2, 1, 2, 1), (T0 + 4 * H, 2, 3, 2, 3, 1)]
    df = pd.DataFrame(rows, columns=["ts", "open", "high", "low", "close", "volume"])
    h4 = resample(df, "H4")
    assert list(h4.ts) == [T0, T0 + 4 * H]


def test_empty_buckets_omitted():
    rows = [(T0, 1, 2, 1, 2, 1), (T0 + 12 * H, 2, 3, 2, 3, 1)]
    df = pd.DataFrame(rows, columns=["ts", "open", "high", "low", "close", "volume"])
    assert list(resample(df, "H4").ts) == [T0, T0 + 12 * H]


def test_h1_passthrough():
    df = fixture_h1()
    assert resample(df, "H1") is df
