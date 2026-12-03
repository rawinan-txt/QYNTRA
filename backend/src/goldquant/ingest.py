"""Ingestion CLI.

    uv run python -m goldquant.ingest --symbol XAUUSD --start 2023-01 --end now
    uv run python -m goldquant.ingest --symbol XAUUSD --start 2023-01 --end now --offline   # cache only, no network
"""
from __future__ import annotations

import argparse
import sys
from datetime import date, datetime, timedelta, timezone

import pandas as pd

from . import config
from .config import INSTRUMENTS, SOURCE
from .ingestion.decoder import decode_bi5
from .ingestion.downloader import CacheOnlyDownloader, Downloader, day_url, month_url
from .ingestion.validate import validate
from .market.service import MarketDataService
from .storage import store


def parse_month(s: str, now: datetime) -> tuple[int, int]:
    if s == "now":
        return now.year, now.month
    y, m = s.split("-")
    y, m = int(y), int(m)
    if not 1 <= m <= 12:
        raise ValueError(f"bad month: {s}")
    return y, m


def months_between(start: tuple[int, int], end: tuple[int, int]):
    y, m = start
    while (y, m) <= end:
        yield y, m
        m += 1
        if m == 13:
            y, m = y + 1, 1


def epoch(d: date) -> int:
    return int(datetime(d.year, d.month, d.day, tzinfo=timezone.utc).timestamp())


def minutes_to_h1(minutes: pd.DataFrame) -> pd.DataFrame:
    """Aggregate minute candles to UTC-hour candles. Non-trading flat zero-volume minutes are skipped."""
    flat = (
        (minutes.open == minutes.high)
        & (minutes.high == minutes.low)
        & (minutes.low == minutes.close)
        & (minutes.volume == 0)
    )
    m = minutes[~flat].sort_values("ts")
    if m.empty:
        return m
    g = m.assign(bucket=(m.ts // 3600) * 3600).groupby("bucket", sort=True)
    out = g.agg(
        open=("open", "first"), high=("high", "max"), low=("low", "min"),
        close=("close", "last"), volume=("volume", "sum"),
    )
    out.index.name = "ts"
    return out.reset_index().astype({"ts": "int64"})


def fetch_current_month(dl: Downloader, symbol: str, y: int, m: int, now: datetime, scale: int, raw) -> pd.DataFrame:
    """Current month: hourly file if it exists, else aggregate per-day minute files."""
    first = date(y, m, 1)
    raw_m = dl.fetch(month_url(symbol, y, m), raw / f"{symbol}_{y}-{m:02d}_H1.bi5", use_cache=False)
    if raw_m:
        return decode_bi5(raw_m, epoch(first), scale)
    print(f"no monthly file for {y}-{m:02d}; aggregating minute files")
    frames = []
    d = first
    today = now.date()
    while d <= today:
        p = raw / f"{symbol}_{d.isoformat()}_M1.bi5"
        data = dl.fetch(day_url(symbol, d), p, use_cache=(d < today))
        if data:
            frames.append(minutes_to_h1(decode_bi5(data, epoch(d), scale)))
        d += timedelta(days=1)
    frames = [f for f in frames if not f.empty]
    return pd.concat(frames, ignore_index=True) if frames else decode_bi5(b"", 0)


def run(symbol: str, start: str, end: str, now: datetime | None = None, downloader=None, offline: bool = False) -> dict:
    now = now or datetime.now(timezone.utc)
    inst = INSTRUMENTS[symbol]
    scale = inst["point_scale"]
    root = config.data_dir()
    raw = root / "raw" / symbol
    dl = downloader or (CacheOnlyDownloader(raw) if offline else Downloader(raw))
    ys, ye = parse_month(start, now), parse_month(end, now)
    cur = (now.year, now.month)

    frames = []
    for y, m in months_between(ys, ye):
        if (y, m) > cur:
            print(f"skip future month {y}-{m:02d}")
            continue
        if (y, m) == cur and not offline:
            df = fetch_current_month(dl, symbol, y, m, now, scale, raw)
        else:
            data = dl.fetch(month_url(symbol, y, m), raw / f"{symbol}_{y}-{m:02d}_H1.bi5")
            if data is None:  # offline and never downloaded
                continue
            df = decode_bi5(data, epoch(date(y, m, 1)), scale)
        print(f"{y}-{m:02d}: {len(df)} raw rows")
        frames.append(df)

    all_rows = pd.concat(frames, ignore_index=True) if frames else decode_bi5(b"", 0)
    clean, rep = validate(all_rows)
    # Drop the in-progress hour: never store an incomplete candle.
    cutoff = int(now.timestamp())
    clean = clean[clean.ts + 3600 <= cutoff].reset_index(drop=True)
    if clean.empty:
        raise SystemExit("no valid data ingested")

    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    retrieved = stamp
    source = dict(SOURCE)
    if offline:
        used = getattr(dl, "used", [])
        if used:  # when the newest cached file was actually downloaded from the provider
            newest = max(f.stat().st_mtime for f in used)
            retrieved = datetime.fromtimestamp(newest, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        source["feed"] = SOURCE["feed"] + " - rebuilt offline from local cache"
    meta = {
        "symbol": symbol,
        "price_side": "bid",
        "timezone": "UTC",
        "source": source,
        "retrieved_at": retrieved,
        "requested_range": {"start": start, "end": end},
        "validation": {
            "checked_at": stamp,
            "rows_raw": rep.rows_raw,
            "rows_dropped": rep.rows_dropped,
            "issues": rep.issues,
        },
    }
    d = store.write_dataset(symbol, clean, meta)
    print(f"wrote {len(clean)} H1 rows -> {d}")
    print("validation:", meta["validation"])
    return meta


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Ingest Dukascopy BID candles into Parquet")
    ap.add_argument("--symbol", default="XAUUSD")
    ap.add_argument("--start", default="2023-01", help="YYYY-MM")
    ap.add_argument("--end", default="now", help="YYYY-MM or 'now'")
    ap.add_argument("--offline", action="store_true", help="build only from cached raw files; no network")
    a = ap.parse_args(argv)
    if a.symbol not in INSTRUMENTS:
        print(f"unknown symbol {a.symbol}", file=sys.stderr)
        return 2
    run(a.symbol, a.start, a.end, offline=a.offline)
    svc = MarketDataService()
    for tf, c in svc.coverage(a.symbol).items():
        print(tf, c)
    return 0


if __name__ == "__main__":
    sys.exit(main())
