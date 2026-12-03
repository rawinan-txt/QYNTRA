"""Dukascopy .bi5 candle decoder (LZMA, 24-byte big-endian records)."""
from __future__ import annotations

import lzma
import struct

import pandas as pd

RECORD = struct.Struct(">IIIIIf")  # sec_offset, open, close, low, high, volume
COLUMNS = ["ts", "open", "high", "low", "close", "volume"]


def decode_bi5(raw: bytes, period_start: int, point_scale: int = 1000) -> pd.DataFrame:
    """Decode a bi5 file into a DataFrame (ts = period_start + offset, epoch seconds).

    Empty input means no data for the period and yields an empty frame.
    Note the on-disk field order is O, C, L, H.
    """
    if not raw:
        return pd.DataFrame({c: [] for c in COLUMNS}).astype(
            {"ts": "int64", **{c: "float64" for c in COLUMNS[1:]}}
        )
    data = lzma.decompress(raw)
    if len(data) % RECORD.size:
        raise ValueError(f"bi5 payload length {len(data)} is not a multiple of {RECORD.size}")
    rows = []
    for off, o, c, l, h, v in RECORD.iter_unpack(data):
        rows.append(
            (
                period_start + off,
                o / point_scale,
                h / point_scale,
                l / point_scale,
                c / point_scale,
                float(v),
            )
        )
    df = pd.DataFrame(rows, columns=COLUMNS)
    return df.astype({"ts": "int64", **{c: "float64" for c in COLUMNS[1:]}})
