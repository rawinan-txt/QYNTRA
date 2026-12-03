"""Engine tests. Candles are hand-written FIXTURES; expected numbers are computed by hand in comments.

Default costs: spread 0.30, slippage 0.10, commission 3.50/lot/side, lots 0.10 (qty 10 oz), capital 10000.
Long entry = open+0.30+0.10 ; long exit = bid-0.10 ; short entry = open-0.10 ; short exit = bid+0.30+0.10.
"""
import numpy as np
import pytest

from goldquant.backtest.engine import EngineConfig, floor_lots, run_engine

T0 = 1704067200
H = 3600
A = pytest.approx


def flat(p):
    return (p, p, p, p)


def go(bars, target, **kw):
    n = len(bars)
    ts = [T0 + i * H for i in range(n)]
    o, h, l, c = ([b[k] for b in bars] for k in range(4))
    return run_engine(ts, o, h, l, c, target, EngineConfig(**kw))


def test_long_fills_next_open_with_costs():
    # signal bar1 -> entry open bar2 (2000): 2000.4 ; exit signal bar4 -> open bar5 (2010): 2009.9
    # gross (2009.9-2000.4)*10 = 95.0 ; commission 3.5*0.1*2 = 0.7 ; net 94.3
    bars = [flat(2000)] * 5 + [flat(2010)]
    r = go(bars, [0, 1, 1, 1, 0, 0])
    t = r.trades[0]
    assert len(r.trades) == 1
    assert (t["side"], t["signal_t"], t["entry_t"], t["exit_t"]) == ("long", T0 + H, T0 + 2 * H, T0 + 5 * H)
    assert t["entry_price"] == A(2000.4) and t["exit_price"] == A(2009.9)
    assert t["gross_pnl"] == A(95.0) and t["commission"] == A(0.7) and t["net_pnl"] == A(94.3)
    assert t["exit_reason"] == "signal" and t["bars_held"] == 3
    assert t["return_pct"] == A(94.3 / 10000 * 100)
    assert r.equity[-1] == A(10094.3)


def test_short_fills_next_open_with_costs():
    # entry 2000-0.1=1999.9 ; exit 2010+0.3+0.1=2010.4 ; gross -(10.5*10) = -105.0 ; net -105.7
    bars = [flat(2000)] * 5 + [flat(2010)]
    t = go(bars, [0, -1, -1, -1, 0, 0]).trades[0]
    assert t["side"] == "short"
    assert t["entry_price"] == A(1999.9) and t["exit_price"] == A(2010.4)
    assert t["gross_pnl"] == A(-105.0) and t["net_pnl"] == A(-105.7)


def test_signal_on_last_bar_is_ignored():
    r = go([flat(2000)] * 4, [0, 0, 0, 1])
    assert r.trades == [] and r.equity[-1] == 10000


def test_reversal_pays_both_fills_and_end_of_data():
    # long: entry bar2 2000.4, exit at bar4 open 2010 -> 2009.9 : gross 95.0, net 94.3
    # short opens same open: 2010-0.1 = 2009.9 ; end_of_data at last close 2010: 2010+0.3 (no slippage) = 2010.3
    # gross (2010.3-2009.9)*10*-1 = -4.0 ; net -4.7 ; final = 10000+94.3-4.7 = 10089.6
    bars = [flat(2000)] * 4 + [flat(2010)] * 2
    r = go(bars, [0, 1, 1, -1, -1, -1])
    a, b = r.trades
    assert a["exit_t"] == b["entry_t"] == T0 + 4 * H
    assert a["net_pnl"] == A(94.3) and b["entry_price"] == A(2009.9)
    assert b["exit_reason"] == "end_of_data" and b["exit_price"] == A(2010.3)
    assert b["gross_pnl"] == A(-4.0) and b["net_pnl"] == A(-4.7)
    assert a["commission"] + b["commission"] == A(1.4)
    assert r.equity[-1] == A(10089.6)


def test_end_of_data_long_no_slippage():
    # entry 2000.4 ; last close 2004 -> exit at bid 2004 ; gross 36.0 ; net 35.3
    r = go([flat(2000)] * 3 + [flat(2004)], [0, 1, 1, 1])
    t = r.trades[0]
    assert t["exit_reason"] == "end_of_data" and t["exit_price"] == A(2004.0)
    assert t["net_pnl"] == A(35.3) and r.equity[-1] == A(10035.3)


def test_direction_filter():
    assert go([flat(2000)] * 6, [0, -1, -1, -1, 0, 0], direction="long_only").trades == []
    assert go([flat(2000)] * 6, [0, 1, 1, 1, 0, 0], direction="short_only").trades == []


def long_bars(bar3, extra=()):
    return [flat(2000), flat(2000), (2000, 2001, 2000, 2000), bar3] + list(extra) + [flat(2000)]


def test_long_stop_loss_hit():
    # entry 2000.4, SL 5 -> level 1995.4 ; bar3 low 1995.0 -> fill 1995.4-0.1 = 1995.3
    # gross -51.0 ; net -51.7 ; stays flat afterwards although target is still +1
    r = go(long_bars((2000, 2001, 1995.0, 1996)), [0, 1, 1, 1, 1], stop_loss=5)
    assert len(r.trades) == 1
    t = r.trades[0]
    assert t["exit_reason"] == "stop_loss" and t["exit_t"] == T0 + 3 * H
    assert t["stop_loss"] == A(1995.4)
    assert t["exit_price"] == A(1995.3) and t["gross_pnl"] == A(-51.0) and t["net_pnl"] == A(-51.7)


def test_long_take_profit_hit_no_slippage():
    # TP level 2005.4 ; bar3 high 2006 -> fill 2005.4 ; gross 50.0 ; net 49.3
    t = go(long_bars((2000, 2006, 2000, 2000)), [0, 1, 1, 1, 1], take_profit=5).trades[0]
    assert t["exit_reason"] == "take_profit" and t["take_profit"] == A(2005.4)
    assert t["exit_price"] == A(2005.4) and t["net_pnl"] == A(49.3)


def test_sl_and_tp_in_same_bar_sl_wins():
    t = go(long_bars((2000, 2006, 1995, 2000)), [0, 1, 1, 1, 1], stop_loss=5, take_profit=5).trades[0]
    assert t["exit_reason"] == "stop_loss" and t["exit_price"] == A(1995.3)


def test_gap_through_sl_fills_at_open():
    # bar3 opens 1990 <= SL 1995.4 -> fill at open minus slippage 1989.9 ; gross (1989.9-2000.4)*10 = -105.0
    t = go(long_bars(flat(1990)), [0, 1, 1, 1, 1], stop_loss=5).trades[0]
    assert t["exit_reason"] == "stop_loss" and t["exit_price"] == A(1989.9) and t["gross_pnl"] == A(-105.0)


def test_gap_through_tp_fills_at_open():
    # bar3 opens 2010 >= TP 2005.4 -> 2010-0.1 = 2009.9 ; gross 95.0
    t = go(long_bars(flat(2010)), [0, 1, 1, 1, 1], take_profit=5).trades[0]
    assert t["exit_reason"] == "take_profit" and t["exit_price"] == A(2009.9) and t["gross_pnl"] == A(95.0)


def test_short_sl_uses_spread():
    # entry 1999.9 ; SL 2004.9 triggers on high+0.3 >= 2004.9 i.e. high >= 2004.6.
    # bar3 high 2004.7 (< 2004.9, so only the spread triggers it) -> fill 2004.6+0.3+0.1 = 2005.0
    # gross (2005.0-1999.9)*10*-1 = -51.0
    r = go(long_bars((2000, 2004.7, 2000, 2000)), [0, -1, -1, -1, -1], stop_loss=5)
    t = r.trades[0]
    assert t["stop_loss"] == A(2004.9) and t["exit_reason"] == "stop_loss"
    assert t["exit_price"] == A(2005.0) and t["gross_pnl"] == A(-51.0)


def test_short_tp_uses_spread():
    # TP level 1994.9 triggers on low+0.3 <= 1994.9. bar3 low 1994.7 -> 1995.0 no trigger (bid-only would).
    # bar4 low 1994.5 -> 1994.8 triggers ; fill 1994.9 (no slippage) ; gross +50.0 ; net 49.3
    bars = [flat(2000), flat(2000), (2000, 2000, 2000, 2000), (2000, 2000, 1994.7, 2000),
            (2000, 2000, 1994.5, 2000), flat(2000)]
    t = go(bars, [0, -1, -1, -1, -1, -1], take_profit=5).trades[0]
    assert t["exit_t"] == T0 + 4 * H and t["exit_reason"] == "take_profit"
    assert t["exit_price"] == A(1994.9) and t["net_pnl"] == A(49.3)


def test_sl_can_hit_on_entry_bar():
    bars = [flat(2000), flat(2000), (2000, 2001, 1990, 1995), flat(2000)]
    t = go(bars, [0, 1, 1, 1], stop_loss=5).trades[0]
    assert t["entry_t"] == t["exit_t"] == T0 + 2 * H and t["bars_held"] == 0


def test_commission_math_zero_spread():
    # lots 0.5, commission 7/lot/side, no spread/slippage, flat price -> gross 0, commission 7*0.5*2 = 7.0
    r = go([flat(2000)] * 6, [0, 1, 1, 1, 0, 0], lots=0.5, commission_per_lot=7, spread=0, slippage=0)
    t = r.trades[0]
    assert t["commission"] == A(7.0) and t["net_pnl"] == A(-7.0) and r.equity[-1] == A(9993.0)
    assert r.equity[2] == A(9996.5)  # entry commission already deducted at the fill bar


def test_sizing_risk_percent():
    # 10000*1%/(5*100) = 0.2 lots
    t = go([flat(2000)] * 5, [0, 1, 1, 1, 1], sizing_mode="risk_percent", risk_percent=1, stop_loss=5).trades[0]
    assert t["lots"] == A(0.2) and t["qty_oz"] == A(20.0)


def test_sizing_risk_percent_floors():
    # 100/(3*100) = 0.3333 -> 0.33
    t = go([flat(2000)] * 5, [0, 1, 1, 1, 1], sizing_mode="risk_percent", risk_percent=1, stop_loss=3).trades[0]
    assert t["lots"] == A(0.33)


def test_sizing_risk_percent_requires_stop_loss():
    with pytest.raises(ValueError):
        go([flat(2000)] * 5, [0, 1, 1, 1, 1], sizing_mode="risk_percent")


def test_sizing_percent_equity_and_floor():
    # 10000*100%/(2000*100) = 0.05 ; 50% -> 0.025 -> floor 0.02
    assert go([flat(2000)] * 5, [0, 1, 1, 1, 1], sizing_mode="percent_equity", percent=100).trades[0]["lots"] == A(0.05)
    assert go([flat(2000)] * 5, [0, 1, 1, 1, 1], sizing_mode="percent_equity", percent=50).trades[0]["lots"] == A(0.02)


def test_sizing_skip_below_min_lot():
    # 100*100%/(2000*100) = 0.0005 lots < 0.01 -> skipped
    r = go([flat(2000)] * 5, [0, 1, 1, 1, 1], sizing_mode="percent_equity", percent=100, initial_capital=100)
    assert r.trades == [] and r.skipped_entries == 1 and r.equity[-1] == 100


def test_sizing_fixed_lots_floor():
    assert floor_lots(0.07) == A(0.07) and floor_lots(0.29) == A(0.29) and floor_lots(0.0099) == 0
    assert go([flat(2000)] * 5, [0, 1, 1, 1, 1], lots=0.07).trades[0]["lots"] == A(0.07)


# ---- Lead audit regressions (Phase 3 step 1): stop-out, leverage cap, Sharpe sign flip, initial_target ----

def test_stop_out_liquidates_at_zero_equity_and_halts():
    # D2. capital 1000, 1 lot (100 oz), leverage cap raised to 500 so the order is allowed (200x).
    # entry bar2 open 2000 -> 2000.4 ; cash 1000-3.5 = 996.5 ; cushion 996.5/100 = 9.965 -> stop-out bid 1990.435
    # bar3 low 1985 <= 1990.435 -> fill 1990.435-0.1 = 1990.335 ; gross (1990.335-2000.4)*100 = -1006.5
    # cash 996.5-1006.5-3.5 = -13.5 ; later long signal (bar5) is NOT taken: trading halted.
    bars = [flat(2000)] * 3 + [(2000, 2001, 1985, 1995)] + [flat(1995)] * 4
    r = go(bars, [0, 1, 1, 1, 0, 1, 1, 1], initial_capital=1000, lots=1.0, max_leverage=500)
    assert len(r.trades) == 1 and r.stopped_out
    t = r.trades[0]
    assert t["exit_reason"] == "stop_out" and t["exit_price"] == A(1990.335) and t["gross_pnl"] == A(-1006.5)
    assert r.equity[-1] == A(-13.5)


def test_stop_out_gap_fills_at_open():
    # bar3 opens 1980, below stop-out 1990.435 -> fill 1980-0.1 = 1979.9 ; gross (1979.9-2000.4)*100 = -2050
    # cash 996.5-2050-3.5 = -1057
    bars = [flat(2000)] * 3 + [flat(1980)] * 2
    r = go(bars, [0, 1, 1, 1, 1], initial_capital=1000, lots=1.0, max_leverage=500)
    assert r.trades[0]["exit_reason"] == "stop_out" and r.trades[0]["exit_price"] == A(1979.9)
    assert r.equity[-1] == A(-1057.0)


def test_short_stop_out_uses_ask():
    # short entry 2000-0.1 = 1999.9 ; cash 996.5 ; ask level 1999.9+9.965 = 2009.865 -> bid trigger 2009.565
    # bar3 high 2015 -> fill 2009.565+0.3+0.1 = 2009.965 ; gross (1999.9-2009.965)*100 = -1006.5
    bars = [flat(2000)] * 3 + [(2000, 2015, 1999, 2005)] + [flat(2005)]
    r = go(bars, [0, -1, -1, -1, -1], initial_capital=1000, lots=1.0, max_leverage=500)
    t = r.trades[0]
    assert t["exit_reason"] == "stop_out" and t["exit_price"] == A(2009.965) and t["gross_pnl"] == A(-1006.5)


def test_tighter_of_stop_loss_and_stop_out_wins():
    # SL 5 (level 1995.4) is tighter than stop-out 1990.435 -> stop_loss at 1995.4-0.1 = 1995.3
    bars = [flat(2000)] * 3 + [(2000, 2001, 1985, 1995)] + [flat(1995)]
    r = go(bars, [0, 1, 1, 1, 1], initial_capital=1000, lots=1.0, max_leverage=500, stop_loss=5.0)
    assert r.trades[0]["exit_reason"] == "stop_loss" and r.trades[0]["exit_price"] == A(1995.3)
    # SL 50 (1950.4) is looser than the stop-out -> stop_out
    r = go(bars, [0, 1, 1, 1, 1], initial_capital=1000, lots=1.0, max_leverage=500, stop_loss=50.0)
    assert r.trades[0]["exit_reason"] == "stop_out"


def test_leverage_cap_limits_order_size_and_counts_it():
    # D3. cap = floor(10000*100 / (2000*100)) = 5 lots
    bars = [flat(2000)] * 4
    r = go(bars, [0, 1, 1, 1], lots=100.0)
    assert r.trades[0]["lots"] == A(5.0) and r.capped_entries == 1
    # risk_percent 100% with a 0.01 stop: raw 10000/(0.01*100) = 10000 lots -> capped to 5
    r = go(bars, [0, 1, 1, 1], sizing_mode="risk_percent", risk_percent=100.0, stop_loss=0.01)
    assert r.trades[0]["lots"] == A(5.0) and r.capped_entries == 1
    # within the cap: untouched
    r = go(bars, [0, 1, 1, 1], lots=0.1)
    assert r.trades[0]["lots"] == A(0.1) and r.capped_entries == 0


def test_absolute_max_lots():
    # percent_equity 1000% of 100M at 2000: raw 5000 lots, leverage cap 50000 -> absolute cap 100 lots
    r = go([flat(2000)] * 4, [0, 1, 1, 1], initial_capital=100_000_000, sizing_mode="percent_equity", percent=1000.0)
    assert r.trades[0]["lots"] == A(100.0) and r.capped_entries == 1


def test_initial_target_suppresses_mid_signal_entry():
    # window opens while the strategy is already long: no transition -> no trade
    bars = [flat(2000)] * 4
    ts = [T0 + i * H for i in range(4)]
    o = h = l = c = [2000.0] * 4
    assert run_engine(ts, o, h, l, c, [1, 1, 1, 1], EngineConfig(), initial_target=1).trades == []
    # default initial_target=0 treats bar0's +1 as a transition -> entry at bar1 open
    assert len(run_engine(ts, o, h, l, c, [1, 1, 1, 1], EngineConfig()).trades) == 1


def test_mark_to_market_uses_bid_for_long_ask_for_short():
    # long entry 2000.4 cash 10000-0.35 ; bar3 close 2003 -> + (2003-2000.4)*10 = 26.0 -> 10025.65
    r = go([flat(2000)] * 3 + [flat(2003)] * 2, [0, 1, 1, 1, 1])
    assert r.equity[3] == A(10025.65)
    # short entry 1999.9 ; close 2003 + spread 0.3 -> (1999.9-2003.3)*10 = -34.0 -> 10000-0.35-34 = 9965.65
    r = go([flat(2000)] * 3 + [flat(2003)] * 2, [0, -1, -1, -1, -1])
    assert r.equity[3] == A(9965.65)
    assert r.bars_in_position == 3  # bars 2,3,4 (open at close)
