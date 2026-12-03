"""Execution context passed to long-running research functions (progress, cancel, budget)."""
from __future__ import annotations


class NullContext:
    """No-op context for direct calls (tests, scripts)."""

    def check(self) -> None:
        pass

    def progress(self, phase: str, done: int, total: int) -> None:
        pass
