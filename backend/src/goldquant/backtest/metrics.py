"""Performance metrics per docs/BACKTESTING.md section 8. Inputs are unrounded; rounding is done by the caller."""
from __future__ import annotations

import math

import numpy as np

YEAR_S = 365.25 * 86400


def drawdown_series(equity) -> np.ndarray:
    e = np.asarray(equity, dtype=float)
    peak = np.maximum.accumulate(e)
    return (e / peak - 1.0) * 100.0


def sharpe_ratio(ts, equity) -> float | None:
    e = np.asarray(equity, dtype=float)
    n = len(e)
    if n < 3:
        return None
    if (e <= 0).any():  # returns are meaningless once equity reaches zero (sign flips): undefined
        return None
    years = (ts[-1] - ts[0]) / YEAR_S
    if years <= 0:
        return None
    r = e[1:] / e[:-1] - 1.0
    sd = r.std(ddof=1)
    if not math.isfinite(sd) or sd < 1e-15:
        return None
    return float(r.mean() / sd * math.sqrt((n - 1) / years))


def compute_metrics(ts, equity, trades: list[dict], initial_capital: float,
                    bars_in_position: int, skipped_entries: int, capped_entries: int = 0,
                    stopped_out: bool = False) -> dict:
    e = np.asarray(equity, dtype=float)
    n = len(e)
    final = float(e[-1])
    peak = np.maximum.accumulate(e)
    nets = [t["net_pnl"] for t in trades]
    wins = [x for x in nets if x > 0]
    losses = [x for x in nets if x < 0]
    years = (ts[-1] - ts[0]) / YEAR_S if n > 1 else 0.0
    cagr = None
    if (ts[-1] - ts[0]) / 86400.0 >= 30 and final > 0 and initial_capital > 0:
        cagr = ((final / initial_capital) ** (1.0 / years) - 1.0) * 100.0
    gross_loss = abs(sum(losses))
    return {
        "initial_capital": float(initial_capital),
        "final_equity": final,
        "net_profit_usd": final - initial_capital,
        "total_return_pct": (final / initial_capital - 1.0) * 100.0,
        "cagr_pct": cagr,
        "sharpe_ratio": sharpe_ratio(ts, e),
        "max_drawdown_pct": float(drawdown_series(e).min()),
        "max_drawdown_usd": float((peak - e).max()),
        "total_trades": len(trades),
        "winning_trades": len(wins),
        "losing_trades": len(losses),
        "win_rate_pct": len(wins) / len(trades) * 100.0 if trades else None,
        "profit_factor": sum(wins) / gross_loss if losses else None,
        "avg_trade_usd": sum(nets) / len(nets) if nets else None,
        "avg_win_usd": sum(wins) / len(wins) if wins else None,
        "avg_loss_usd": sum(losses) / len(losses) if losses else None,
        "largest_win_usd": max(wins) if wins else None,
        "largest_loss_usd": min(losses) if losses else None,
        "total_commission_usd": sum(t["commission"] for t in trades),
        "exposure_pct": bars_in_position / n * 100.0 if n else 0.0,
        "skipped_entries": skipped_entries,
        "capped_entries": capped_entries,
        "stopped_out": bool(stopped_out or (e <= 0).any()),
    }
