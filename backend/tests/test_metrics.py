"""Metrics tests on tiny hand-written equity series."""
import math

import numpy as np

import pytest

from goldquant.backtest.metrics import compute_metrics, drawdown_series, sharpe_ratio

A = pytest.approx
# 4 bars spanning 946728 s = 0.03 years -> bars_per_year = 3/0.03 = 100 -> sqrt = 10
TS = [0, 315576, 631152, 946728]
EQ = [100, 110, 99, 108.9]


def test_drawdown_and_sharpe():
    # peaks 100,110,110,110 -> dd 0,0,-10%,-1%
    assert drawdown_series(EQ).tolist() == A([0, 0, -10.0, -1.0])
    # returns .1,-.1,.1 ; mean .033333 ; deviations .066667,-.133333,.066667 ; var(ddof1) = .013333
    # std .11547 ; mean/std = .288675 ; * 10 = 2.88675
    assert sharpe_ratio(TS, EQ) == A(2.88675, rel=1e-4)


def test_sharpe_undefined():
    assert sharpe_ratio([0, 1], [100, 101]) is None
    assert sharpe_ratio(TS, [100, 100, 100, 100]) is None


TRADES = [{"net_pnl": x, "commission": 1.0} for x in (50, -20, 30, -10)]


def test_compute_metrics():
    m = compute_metrics(TS, EQ, TRADES, 100, 2, 3)
    assert m["final_equity"] == A(108.9) and m["net_profit_usd"] == A(8.9)
    assert m["total_return_pct"] == A(8.9)
    assert m["max_drawdown_pct"] == A(-10.0) and m["max_drawdown_usd"] == A(11.0)
    assert m["total_trades"] == 4 and m["winning_trades"] == 2 and m["losing_trades"] == 2
    assert m["win_rate_pct"] == 50.0
    assert m["profit_factor"] == A(80 / 30)
    assert m["avg_trade_usd"] == A(12.5) and m["avg_win_usd"] == A(40) and m["avg_loss_usd"] == A(-15)
    assert m["largest_win_usd"] == 50 and m["largest_loss_usd"] == -20
    assert m["total_commission_usd"] == 4.0 and m["exposure_pct"] == 50.0 and m["skipped_entries"] == 3
    assert m["cagr_pct"] is None  # span < 30 days
    assert m["sharpe_ratio"] == A(2.88675, rel=1e-4)


def test_no_trades_and_no_losers():
    m = compute_metrics(TS, EQ, [], 100, 0, 0)
    assert m["win_rate_pct"] is None and m["profit_factor"] is None and m["avg_trade_usd"] is None
    m = compute_metrics(TS, EQ, [{"net_pnl": 5, "commission": 0}], 100, 0, 0)
    assert m["profit_factor"] is None and m["avg_loss_usd"] is None and m["largest_loss_usd"] is None


def test_cagr_over_a_year():
    year = 365.25 * 86400
    m = compute_metrics([0, year / 2, year * 2], [100, 120, 121], [], 100, 0, 0)
    assert m["cagr_pct"] == A((math.sqrt(1.21) - 1) * 100)  # 10.0


def test_sharpe_undefined_once_equity_non_positive():
    # D1 regression: [100, 50, -10, -20, -40] used to give a POSITIVE Sharpe (+0.237) via sign flips.
    ts = np.array([0, 1, 2, 3, 4]) * 86400 * 30
    assert sharpe_ratio(ts, np.array([100, 50, -10, -20, -40.0])) is None
    assert sharpe_ratio(ts, np.array([100, 50, 0.0, 10, 20])) is None


def test_metrics_flag_stopped_out():
    ts = np.array([0, 1, 2]) * 86400
    m = compute_metrics(ts, np.array([100.0, 50.0, -5.0]), [], 100.0, 0, 0)
    assert m["stopped_out"] is True and m["sharpe_ratio"] is None and m["capped_entries"] == 0
