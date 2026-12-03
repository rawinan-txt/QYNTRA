import pandas as pd

from goldquant.ingestion.validate import validate

COLS = ["ts", "open", "high", "low", "close", "volume"]


def frame(rows):
    return pd.DataFrame(rows, columns=COLS)


def test_clean_rows_pass():
    df, rep = validate(frame([(0, 10, 11, 9, 10.5, 1), (3600, 10.5, 12, 10, 11, 2)]))
    assert len(df) == 2 and rep.rows_dropped == 0
    assert all(v == 0 for v in rep.issues.values())


def test_drops_flat_zero_volume():
    df, rep = validate(frame([(0, 10, 10, 10, 10, 0), (3600, 10, 11, 9, 10, 1)]))
    assert len(df) == 1 and rep.issues["non_trading_flat_bars"] == 1 and rep.rows_dropped == 1


def test_keeps_flat_with_volume():
    df, _ = validate(frame([(0, 10, 10, 10, 10, 5)]))
    assert len(df) == 1


def test_ohlc_inconsistent():
    df, rep = validate(frame([(0, 10, 9, 8, 10, 1), (3600, 10, 11, 10.5, 10.8, 1)]))
    assert len(df) == 0 and rep.issues["ohlc_inconsistent"] == 2


def test_non_positive():
    df, rep = validate(frame([(0, 0, 1, 0, 1, 1), (3600, -1, 1, -1, 1, 1)]))
    assert len(df) == 0 and rep.issues["non_positive_price"] == 2


def test_duplicates_and_sorting():
    df, rep = validate(frame([(3600, 10, 11, 9, 10, 1), (0, 10, 11, 9, 10, 1), (3600, 10, 11, 9, 10, 1)]))
    assert rep.issues["duplicates"] == 1
    assert list(df.ts) == [0, 3600]


def test_outlier_jump_flagged_not_dropped():
    df, rep = validate(frame([(0, 100, 101, 99, 100, 1), (3600, 100, 125, 99, 120, 1)]))
    assert len(df) == 2 and rep.issues["outlier_jumps"] == 1 and rep.rows_dropped == 0
