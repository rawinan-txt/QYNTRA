"""Throttled, retrying, caching downloader for Dukascopy bi5 files."""
from __future__ import annotations

import socket
import threading
import time
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

BASE = "https://datafeed.dukascopy.com/datafeed"
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)
MIN_INTERVAL = 1.5
BACKOFFS = [5, 10, 20]  # bounded: 4 tries total, then the whole run stops (no hammering on 503s)
TIMEOUT = 20
TOTAL_TIMEOUT = 90  # hard cap per file; the socket timeout alone does not bound slow trickles


def month_url(symbol: str, year: int, month: int) -> str:
    return f"{BASE}/{symbol}/{year}/{month - 1:02d}/BID_candles_hour_1.bi5"


def day_url(symbol: str, d: date) -> str:
    return f"{BASE}/{symbol}/{d.year}/{d.month - 1:02d}/{d.day:02d}/BID_candles_min_1.bi5"


class Downloader:
    def __init__(self, raw_dir: Path, log=print, sleep=time.sleep, opener=None):
        self.raw_dir = raw_dir
        self.log = log
        self.sleep = sleep
        self.opener = opener or self._urlopen
        self._last = 0.0

    @staticmethod
    def _urlopen(url: str) -> bytes:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
        deadline = time.monotonic() + TOTAL_TIMEOUT
        chunks = []
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            while True:
                chunk = r.read(65536)
                if not chunk:
                    return b"".join(chunks)
                chunks.append(chunk)
                if time.monotonic() > deadline:
                    raise TimeoutError("download exceeded total deadline")

    def _bounded(self, url: str) -> bytes:
        """Run the opener in a daemon thread so a hang (e.g. DNS) cannot stall ingestion forever."""
        box: dict = {}

        def work():
            try:
                box["data"] = self.opener(url)
            except BaseException as e:  # noqa: BLE001 - re-raised in caller
                box["err"] = e

        t = threading.Thread(target=work, daemon=True)
        t.start()
        t.join(TOTAL_TIMEOUT + 30)
        if t.is_alive():
            raise TimeoutError("request hung past hard deadline")
        if "err" in box:
            raise box["err"]
        return box["data"]

    def _throttle(self) -> None:
        wait = MIN_INTERVAL - (time.monotonic() - self._last)
        if wait > 0:
            self.sleep(wait)
        self._last = time.monotonic()

    def fetch(self, url: str, cache_path: Path, use_cache: bool = True) -> bytes:
        """Return raw bytes (b'' = no data). Cached files are reused when use_cache."""
        if use_cache and cache_path.exists():
            self.log(f"cache hit  {cache_path.name}")
            return cache_path.read_bytes()
        last_err: Exception | None = None
        for attempt in range(len(BACKOFFS) + 1):
            self._throttle()
            try:
                self.log(f"download   {url}")
                data = self._bounded(url)
                cache_path.parent.mkdir(parents=True, exist_ok=True)
                tmp = cache_path.with_suffix(cache_path.suffix + ".part")
                tmp.write_bytes(data)
                tmp.replace(cache_path)
                return data
            except urllib.error.HTTPError as e:
                if e.code == 404:  # no data for that period
                    cache_path.parent.mkdir(parents=True, exist_ok=True)
                    cache_path.write_bytes(b"")
                    return b""
                if e.code not in (429, 500, 502, 503, 504):
                    raise
                last_err = e
            except (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError) as e:
                last_err = e
            if attempt < len(BACKOFFS):
                delay = BACKOFFS[attempt]
                self.log(f"  retry {attempt + 1}/{len(BACKOFFS)} in {delay}s after {last_err!r}")
                self.sleep(delay)
        raise RuntimeError(f"giving up on {url}: {last_err!r}")


class CacheOnlyDownloader:
    """Offline mode: serves previously downloaded raw files only. Never touches the network."""

    def __init__(self, raw_dir: Path, log=print):
        self.raw_dir = raw_dir
        self.log = log
        self.used: list[Path] = []

    def fetch(self, url: str, cache_path: Path, use_cache: bool = True) -> bytes | None:
        """Return cached bytes, or None when the file was never downloaded (caller skips the period)."""
        if cache_path.exists():
            self.log(f"cache hit  {cache_path.name}")
            self.used.append(cache_path)
            return cache_path.read_bytes()
        self.log(f"not cached {cache_path.name} (offline: skipped)")
        return None
