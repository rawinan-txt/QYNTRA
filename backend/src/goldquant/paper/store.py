"""SQLite persistence (stdlib sqlite3, WAL). One connection per operation; each mutation is one transaction."""
from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  timeframe TEXT NOT NULL, start_iso TEXT NOT NULL, initial_balance REAL NOT NULL, leverage REAL NOT NULL,
  spread REAL NOT NULL, slippage REAL NOT NULL, commission_per_lot REAL NOT NULL, stop_out_pct REAL NOT NULL,
  start_cursor_t INTEGER NOT NULL, cursor_t INTEGER NOT NULL, balance REAL NOT NULL, adjustments REAL NOT NULL,
  margin_call INTEGER NOT NULL, next_order_id INTEGER NOT NULL, next_position_id INTEGER NOT NULL,
  next_trade_id INTEGER NOT NULL, next_event_seq INTEGER NOT NULL, next_equity_idx INTEGER NOT NULL,
  peak_equity REAL NOT NULL, max_dd_pct REAL NOT NULL, max_dd_usd REAL NOT NULL);
CREATE TABLE IF NOT EXISTS orders (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, id INTEGER NOT NULL, type TEXT NOT NULL,
  side TEXT NOT NULL, lots REAL NOT NULL, stop_loss REAL, take_profit REAL, position_id INTEGER, status TEXT NOT NULL,
  reason TEXT, submitted_t INTEGER NOT NULL, filled_t INTEGER, fill_price REAL, PRIMARY KEY (session_id, id));
CREATE TABLE IF NOT EXISTS positions (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, id INTEGER NOT NULL, side INTEGER NOT NULL,
  lots REAL NOT NULL, entry_t INTEGER NOT NULL, entry_price REAL NOT NULL, stop_loss REAL, take_profit REAL,
  margin REAL NOT NULL, PRIMARY KEY (session_id, id));
CREATE TABLE IF NOT EXISTS trades (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, id INTEGER NOT NULL, position_id INTEGER NOT NULL,
  side TEXT NOT NULL, lots REAL NOT NULL, qty_oz REAL NOT NULL, entry_t INTEGER NOT NULL, entry_price REAL NOT NULL,
  exit_t INTEGER NOT NULL, exit_price REAL NOT NULL, stop_loss REAL, take_profit REAL, gross_pnl REAL NOT NULL,
  commission REAL NOT NULL, spread_cost REAL NOT NULL, slippage_cost REAL NOT NULL, net_pnl REAL NOT NULL,
  exit_reason TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', PRIMARY KEY (session_id, id));
CREATE TABLE IF NOT EXISTS events (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, seq INTEGER NOT NULL, t INTEGER NOT NULL,
  type TEXT NOT NULL, message TEXT NOT NULL, order_id INTEGER, position_id INTEGER, trade_id INTEGER,
  PRIMARY KEY (session_id, seq));
CREATE TABLE IF NOT EXISTS equity_points (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, idx INTEGER NOT NULL, t INTEGER NOT NULL,
  balance REAL NOT NULL, equity REAL NOT NULL, PRIMARY KEY (session_id, idx));
"""


class PaperStore:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript(SCHEMA)
        db.close()

    def _connect(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.path, timeout=30, isolation_level=None)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        return db

    @contextmanager
    def tx(self):
        """One transaction: commit on success, rollback on any exception."""
        db = self._connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            try:
                yield db
            except BaseException:
                db.execute("ROLLBACK")
                raise
            db.execute("COMMIT")
        finally:
            db.close()

    @contextmanager
    def read(self):
        db = self._connect()
        try:
            yield db
        finally:
            db.close()
