"""Pure broker-core tests. All candles are hand-written FIXTURES (not market data).

Default cfg: spread 0.30, slippage 0.10, commission 3.50/lot/side, leverage 100, stop-out 50 %, balance 10000.
buy fill = open+0.30+0.10 ; sell fill = open-0.10 ; long exit = bid-0.10 ; short exit = bid+0.30+0.10.
"""
import pytest

from goldquant.paper.core import (BrokerCfg, Order, State, account, close_all_session_end, process_candle)

A = pytest.approx
CFG = BrokerCfg()
HI = BrokerCfg(leverage=500)


def candle(t, o, h=None, l=None, c=None):
    return {"t": t, "o": o, "h": o if h is None else h, "l": o if l is None else l, "c": o if c is None else c}


def buy(i, lots=0.1, sl=None, tp=None):
    return Order(i, "market", "buy", lots, sl, tp, None, 0)


def sell(i, lots=0.1, sl=None, tp=None):
    return Order(i, "market", "sell", lots, sl, tp, None, 0)


def close_req(i, pid, side):
    return Order(i, "close", side, 0.1, None, None, pid, 0)


def step(st, cfg, cd, *orders):
    st.pending.extend(orders)
    return process_candle(st, cd, cfg)


def types(res):
    return [e["type"] for e in res.events]


def test_buy_fill_prices_margin_and_account():
    st = State(10000.0)
    res = step(st, CFG, candle(1, 2000, 2000, 2000, 2000), buy(1))
    p = st.positions[0]
    assert p.entry_price == A(2000.4) and p.margin == A(200.04)   # 0.1*100*2000.4/100
    assert st.balance == A(9999.65)                               # entry commission 3.5*0.1
    a = account(st, 2000.0, CFG)
    assert a["floating_pnl"] == A(-4.0)                           # (2000-2000.4)*10
    assert a["equity"] == A(9995.65) and a["used_margin"] == A(200.04)
    assert a["free_margin"] == A(9995.65 - 200.04) and a["margin_level_pct"] == A(9995.65 / 200.04 * 100)
    assert a["realized_pnl"] == A(-0.35) and a["margin_call"] is False
    assert res.equity == {"t": 1, "balance": A(9999.65), "equity": A(9995.65)}
    assert types(res) == ["order_filled"] and res.orders[0].status == "filled" and res.orders[0].fill_price == A(2000.4)


def test_sell_fill_and_short_marks_at_ask():
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), sell(1))
    p = st.positions[0]
    assert p.side == -1 and p.entry_price == A(1999.9) and p.margin == A(199.99)
    # short marked at close + spread: (1999.9 - (2003+0.3)) * 10 = -34.0
    assert account(st, 2003.0, CFG)["floating_pnl"] == A(-34.0)


def test_close_request_long_and_short():
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), buy(1))
    res = step(st, CFG, candle(2, 2010), close_req(2, 1, "sell"))
    t = res.trades[0]
    # exit 2010-0.1 = 2009.9 ; gross (2009.9-2000.4)*10 = 95.0 ; commission 0.7 ; net 94.3 ; slippage cost 0.1*10*2
    assert t["exit_price"] == A(2009.9) and t["gross_pnl"] == A(95.0) and t["net_pnl"] == A(94.3)
    assert t["commission"] == A(0.7) and t["spread_cost"] == A(3.0) and t["slippage_cost"] == A(2.0)
    assert t["exit_reason"] == "manual" and st.balance == A(10000 + 95.0 - 0.7) and st.positions == []
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), sell(1))
    t = step(st, CFG, candle(2, 2010), close_req(2, 1, "buy")).trades[0]
    # exit 2010+0.3+0.1 = 2010.4 ; gross (2010.4-1999.9)*10*-1 = -105.0 ; net -105.7
    assert t["exit_price"] == A(2010.4) and t["gross_pnl"] == A(-105.0) and t["net_pnl"] == A(-105.7)


def test_close_request_for_closed_position_is_rejected():
    st = State(10000.0)
    res = step(st, CFG, candle(1, 2000), close_req(1, 99, "sell"))
    assert res.orders[0].status == "rejected" and res.orders[0].reason == "position_closed"
    assert types(res) == ["order_rejected"]


def test_sl_hit_on_fill_candle():
    st = State(10000.0)
    res = step(st, CFG, candle(1, 2000, 2001, 1994, 1995), buy(1, sl=1995))
    t = res.trades[0]
    # SL level 1995 minus slippage 0.1 = 1994.9 ; gross (1994.9-2000.4)*10 = -55.0 ; net -55.7
    assert t["exit_reason"] == "stop_loss" and t["exit_price"] == A(1994.9)
    assert t["gross_pnl"] == A(-55.0) and t["net_pnl"] == A(-55.7) and st.balance == A(10000 - 55.7)


def test_tp_hit_no_slippage_and_sl_first_rule():
    st = State(10000.0)
    t = step(st, CFG, candle(1, 2000, 2006, 1999, 2000), buy(1, tp=2005)).trades[0]
    # exit 2005 (no slippage) ; gross (2005-2000.4)*10 = 46.0 ; net 45.3 ; slippage cost only on entry (1.0)
    assert t["exit_reason"] == "take_profit" and t["exit_price"] == A(2005.0)
    assert t["gross_pnl"] == A(46.0) and t["net_pnl"] == A(45.3) and t["slippage_cost"] == A(1.0)
    st = State(10000.0)
    t = step(st, CFG, candle(1, 2000, 2006, 1994, 2000), buy(1, sl=1995, tp=2005)).trades[0]
    assert t["exit_reason"] == "stop_loss" and t["exit_price"] == A(1994.9)


def test_gap_stop_loss_and_gap_take_profit_pay_slippage():
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), buy(1, sl=1995))
    t = step(st, CFG, candle(2, 1990)).trades[0]
    # open 1990 <= SL 1995 -> fill 1990-0.1 = 1989.9 ; gross (1989.9-2000.4)*10 = -105.0
    assert t["exit_reason"] == "stop_loss" and t["exit_price"] == A(1989.9) and t["gross_pnl"] == A(-105.0)
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), buy(1, tp=2005))
    t = step(st, CFG, candle(2, 2010)).trades[0]
    # open 2010 >= TP 2005 -> gap TP pays slippage: 2009.9 ; gross 95.0
    assert t["exit_reason"] == "take_profit" and t["exit_price"] == A(2009.9) and t["gross_pnl"] == A(95.0)
    assert t["slippage_cost"] == A(2.0)


def test_short_sl_tp_use_ask_levels():
    # entry 1999.9 ; SL 2005 is an ASK level: triggers when high+0.3 >= 2005
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), sell(1, sl=2005))
    assert step(st, CFG, candle(2, 2000, 2004.6, 2000, 2000)).trades == []      # 2004.9 < 2005
    t = step(st, CFG, candle(3, 2000, 2004.8, 2000, 2000)).trades[0]            # 2005.1 >= 2005
    # exit = (SL-spread)+spread+slippage = 2005.1 ; gross (2005.1-1999.9)*10*-1 = -52.0
    assert t["exit_reason"] == "stop_loss" and t["exit_price"] == A(2005.1) and t["gross_pnl"] == A(-52.0)
    # TP 1995 triggers when low+0.3 <= 1995 (low <= 1994.7)
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), sell(1, tp=1995))
    assert step(st, CFG, candle(2, 2000, 2000, 1994.8, 2000)).trades == []      # 1995.1 > 1995
    t = step(st, CFG, candle(3, 2000, 2000, 1994.5, 2000)).trades[0]            # 1994.8 <= 1995
    # exit 1995.0 (no slippage) ; gross (1995-1999.9)*10*-1 = +49.0 ; net 48.3
    assert t["exit_reason"] == "take_profit" and t["exit_price"] == A(1995.0)
    assert t["gross_pnl"] == A(49.0) and t["net_pnl"] == A(48.3) and t["slippage_cost"] == A(1.0)


def test_short_gap_sl_and_tp():
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), sell(1, sl=2005))
    t = step(st, CFG, candle(2, 2004.8)).trades[0]      # 2004.8+0.3 >= 2005 -> gap: 2004.8+0.3+0.1 = 2005.2
    assert t["exit_price"] == A(2005.2) and t["gross_pnl"] == A(-53.0) and t["exit_reason"] == "stop_loss"
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), sell(1, tp=1995))
    t = step(st, CFG, candle(2, 1994.5)).trades[0]      # 1994.8 <= 1995 -> gap TP with slippage: 1994.9
    assert t["exit_price"] == A(1994.9) and t["gross_pnl"] == A(50.0) and t["exit_reason"] == "take_profit"


def test_sl_tp_revalidation_rejects_at_fill():
    st = State(10000.0)
    res = step(st, CFG, candle(1, 2002), buy(1, tp=2001))        # fill 2002.4 > TP 2001
    assert res.orders[0].status == "rejected" and res.orders[0].reason == "sl_tp_invalid_at_fill"
    assert st.positions == [] and st.balance == 10000 and types(res) == ["order_rejected"]
    res = step(st, CFG, candle(2, 2002), sell(2, sl=2001))       # fill 2001.9 > SL 2001 (sell needs SL > fill)
    assert res.orders[0].reason == "sl_tp_invalid_at_fill"
    res = step(st, CFG, candle(3, 2002), buy(3, sl=2001.9, tp=2010))   # fill 2002.4 ; SL below, TP above: ok
    assert res.orders[0].status == "filled"


def test_margin_check_and_rejection():
    # 5.0 lots: required 5*100*2000.4/100 = 10002 > 10000 - 17.5 -> insufficient_margin
    st = State(10000.0)
    res = step(st, CFG, candle(1, 2000), buy(1, 5.0))
    assert res.orders[0].reason == "insufficient_margin" and st.balance == 10000
    # 4.9 lots: required 9801.96 <= 10000 - 17.15 -> fills
    st = State(10000.0)
    assert step(st, CFG, candle(1, 2000), buy(1, 4.9)).orders[0].status == "filled"
    # two orders in one step: 4.0 lots (req 8001.6, comm 14) then a second one at the same open:
    # equity at open = 9986 + (2000-2000.4)*400 = 9826 ; free = 9826-8001.6 = 1824.4 ; minus comm 0.9*3.5=3.15
    st = State(10000.0)
    res = step(st, CFG, candle(1, 2000), buy(1, 4.0), buy(2, 0.9))     # req 1800.36 <= 1821.25 -> fills
    assert [o.status for o in res.orders] == ["filled", "filled"]
    st = State(10000.0)
    res = step(st, CFG, candle(1, 2000), buy(1, 4.0), buy(2, 1.0))     # req 2000.4 > 1820.9 -> rejected
    assert [o.status for o in res.orders] == ["filled", "rejected"] and res.orders[1].reason == "insufficient_margin"


def test_margin_call_event_and_account():
    st = State(10000.0)
    step(st, HI, candle(1, 2000), buy(1, 10.0))
    # used margin 10*100*2000.4/500 = 4000.8 ; balance 10000-35 = 9965
    res = step(st, HI, candle(2, 2000, 2000, 1993, 1994))
    # equity at close = 9965 + (1994-2000.4)*1000 = 3565 -> level 89.1 % < 100
    a = account(st, 1994.0, HI)
    assert a["equity"] == A(3565.0) and a["margin_call"] is True and a["free_margin"] == A(3565 - 4000.8)
    assert a["margin_level_pct"] == A(3565 / 4000.8 * 100) and types(res) == ["margin_call"]
    assert types(step(st, HI, candle(3, 1994, 1994, 1993.5, 1994))) == []     # warning only once


def test_stop_out_long_at_solved_level():
    st = State(10000.0)
    step(st, HI, candle(1, 2000), buy(1, 10.0))
    # N=1000, K=-1000*2000.4, balance 9965, S = 0.5*4000.8 = 2000.4
    # b* = (S - balance - K)/N = (2000.4 - 9965 + 2000400)/1000 = 1992.4354 ; fill = b*-0.1 = 1992.3354
    res = step(st, HI, candle(2, 2000, 2000, 1990, 1991))
    t = res.trades[0]
    assert t["exit_reason"] == "stop_out" and t["exit_price"] == A(1992.3354)
    assert t["gross_pnl"] == A(-8064.6) and st.balance == A(9965 - 8064.6 - 35)    # 1865.4
    assert st.status == "active" and "stop_out" in types(res) and "session_blown" not in types(res)


def test_stop_out_short_at_solved_level():
    st = State(10000.0)
    step(st, HI, candle(1, 2000), sell(1, 10.0))
    # entry 1999.9, N=-1000, K=1000*(1999.9-0.3)=1999600, balance 9965, S = 0.5*3999.8 = 1999.9
    # b* = (1999.9-9965-1999600)/(-1000) = 2007.5651 ; exit = b*+0.3+0.1 = 2007.9651
    t = step(st, HI, candle(2, 2000, 2010, 2000, 2005)).trades[0]
    assert t["exit_reason"] == "stop_out" and t["exit_price"] == A(2007.9651)
    assert t["gross_pnl"] == A(-8065.1) and st.balance == A(9965 - 8065.1 - 35)


def test_stop_out_mixed_hedge_liquidates_everything():
    st = State(10000.0)
    step(st, HI, candle(1, 2000), buy(1, 5.0), sell(2, 3.0))
    # long 500oz @2000.4 (margin 2000.4), short 300oz @1999.9 (margin 1199.94): balance 10000-28 = 9972
    # N=200, K=-500*2000.4+300*(1999.9-0.3) = -400320, S = 0.5*3200.34 = 1600.17
    # b* = (1600.17-9972+400320)/200 = 1959.74085 -> long exit 1959.64085, short exit 1960.14085
    res = step(st, HI, candle(2, 2000, 2000, 1940, 1950))
    longt, shortt = res.trades
    assert longt["exit_price"] == A(1959.64085) and shortt["exit_price"] == A(1960.14085)
    assert longt["gross_pnl"] == A(-20379.575) and shortt["gross_pnl"] == A(11927.745)
    # equity at b* = S = 1600.17 ; minus slippage (50+30) and exit commissions (17.5+10.5) = 1492.17
    assert st.balance == A(1492.17) and st.positions == [] and len(res.trades) == 2


def test_gap_stop_out_and_negative_balance_protection():
    st = State(10000.0)
    step(st, HI, candle(1, 2000), buy(1, 10.0))
    # open 1980: E = 9965 + 1000*1980 - 1000*2000.4 = -10... below S -> liquidate at the open: 1979.9
    res = step(st, HI, candle(2, 1980))
    t = res.trades[0]
    # gross (1979.9-2000.4)*1000 = -20500 ; balance 9965-20500-35 = -10570 -> adjustment +10570 -> 0 -> blown
    assert t["exit_price"] == A(1979.9) and t["gross_pnl"] == A(-20500.0)
    assert types(res) == ["stop_out", "position_closed", "adjustment", "session_blown"]
    assert st.balance == 0 and st.adjustments == A(10570.0) and st.status == "blown"
    a = account(st, 1980.0, HI)
    # realized = true trade P&L: gross -20500 - commissions 2*35 = -20570 ; protection adjustment +10570
    # identity: balance = 10000 + (-20570) + 10570 = 0
    assert a["equity"] == 0 and a["realized_pnl"] == A(-20570.0) and a["adjustments"] == A(10570.0)


def test_account_identities():
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), buy(1, 0.5), sell(2, 0.3))
    step(st, CFG, candle(2, 2004), close_req(3, 1, "sell"))
    a = account(st, 2007.0, CFG)
    assert a["balance"] == A(10000 + a["realized_pnl"] + a["adjustments"])
    assert a["equity"] == A(a["balance"] + a["floating_pnl"])
    assert a["free_margin"] == A(a["equity"] - a["used_margin"])
    # realized = gross(long) - all commissions: long gross (2003.9-2000.4)*50 = 175 ; commissions 0.5*7 + 0.3*3.5 = 4.55
    assert a["realized_pnl"] == A(175.0 - 3.5 - 1.05)   # entry 1.75+1.05 paid, exit 1.75 paid -> 175-4.55
    assert a["realized_pnl"] == A(175 - 4.55)


def test_session_end_close_and_pending_cancel():
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), buy(1), sell(2))
    st.pending.append(buy(3))
    res = close_all_session_end(st, CFG, 2004.0, 2)
    # long exits at close (no slippage) = 2004.0 ; short exits at close+spread = 2004.3
    longt, shortt = res.trades
    assert longt["exit_price"] == A(2004.0) and shortt["exit_price"] == A(2004.3)
    assert longt["exit_reason"] == shortt["exit_reason"] == "session_end"
    assert longt["slippage_cost"] == A(1.0)       # entry only
    assert st.status == "finished" and st.pending == [] and st.positions == []
    assert types(res) == ["order_cancelled", "position_closed", "position_closed", "session_finished"]


def test_ids_and_events_are_deterministic():
    st = State(10000.0)
    step(st, CFG, candle(1, 2000), buy(1), buy(2))
    assert [p.id for p in st.positions] == [1, 2] and st.next_position_id == 3
    res = step(st, CFG, candle(2, 1990, 1990, 1990, 1990))
    assert res.trades == [] or all(t["id"] for t in res.trades)
