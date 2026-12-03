"""MarketDataService: the single read path for candles (API, future backtester, paper broker)."""
from __future__ import annotations

import threading
from pathlib import Path

import pandas as pd

from ..config import INSTRUMENTS, TIMEFRAMES
from ..storage import store
from .resample import resample


class UnknownSymbol(Exception):
    pass


class UnknownTimeframe(Exception):
    pass


class NoData(Exception):
    pass


def _iso(ts: int) -> str:
    return pd.Timestamp(int(ts), unit="s", tz="UTC").strftime("%Y-%m-%dT%H:%M:%SZ")


class MarketDataService:
    def __init__(self, root: Path | None = None):
        self.root = root
        self._cache: dict[tuple[str, str], pd.DataFrame] = {}
        self._mtime: dict[str, float] = {}
        self._lock = threading.Lock()

    # -- helpers
    def _check_symbol(self, symbol: str) -> None:
        if symbol not in INSTRUMENTS:
            raise UnknownSymbol(symbol)

    def _h1_path(self, symbol: str) -> Path:
        return store.dataset_dir(symbol, self.root) / "H1.parquet"

    def is_available(self, symbol: str) -> bool:
        return symbol in INSTRUMENTS and self._h1_path(symbol).exists()

    def metadata(self, symbol: str) -> dict:
        self._check_symbol(symbol)
        meta = store.read_meta(symbol, self.root)
        if meta is None or not self.is_available(symbol):
            raise NoData(symbol)
        return meta

    def frame(self, symbol: str, timeframe: str) -> pd.DataFrame:
        """Full frame for a symbol/timeframe (ascending, columns ts/open/high/low/close/volume)."""
        self._check_symbol(symbol)
        if timeframe not in TIMEFRAMES:
            raise UnknownTimeframe(timeframe)
        path = self._h1_path(symbol)
        if not path.exists():
            raise NoData(symbol)
        mtime = path.stat().st_mtime
        with self._lock:
            if self._mtime.get(symbol) != mtime:  # re-ingest invalidates cache
                self._cache = {k: v for k, v in self._cache.items() if k[0] != symbol}
                self._mtime[symbol] = mtime
            key = (symbol, timeframe)
            if key not in self._cache:
                h1 = self._cache.get((symbol, "H1"))
                if h1 is None:
                    h1 = pd.read_parquet(path)
                    self._cache[(symbol, "H1")] = h1
                self._cache[key] = resample(h1, timeframe)
            return self._cache[key]

    def coverage(self, symbol: str) -> dict:
        out = {}
        for tf in TIMEFRAMES:
            df = self.frame(symbol, tf)
            out[tf] = {
                "count": int(len(df)),
                "first": _iso(df.ts.iloc[0]) if len(df) else None,
                "last": _iso(df.ts.iloc[-1]) if len(df) else None,
            }
        return out

    def query(
        self,
        symbol: str,
        timeframe: str,
        start: int | None = None,
        end: int | None = None,
        limit: int = 5000,
    ) -> tuple[pd.DataFrame, bool]:
        """Most recent `limit` rows with start <= ts <= end, ascending. Returns (frame, truncated)."""
        df = self.frame(symbol, timeframe)
        if start is not None:
            df = df[df.ts >= start]
        if end is not None:
            df = df[df.ts <= end]
        truncated = len(df) > limit
        return df.tail(limit), truncated
