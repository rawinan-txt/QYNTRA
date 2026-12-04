"""Paper trading API tests (Lead, Phase 4 recovery). All candles are a hand-written TEST FIXTURE, not market data.

Fixture: 80 hourly candles from T0. Candles 0..69 are flat at 2000 (o=h=l=c=2000).
Candle 70 (the first replayed candle when start = T0+70h): o=2010 h=2015 l=2005 c=2012; later candles are listed
in FUTURE below. Every future candle has a distinctive price (>= 3000) or time so leaks are detectable.
Costs: spread 0.30, slippage 0.10, commission 3.50/lot/side, leverage 100, 1 lot = 100 oz.
"""
import re

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from goldquant.api.main import create_app
from goldquant.market.service import MarketDataService
from goldquant.paper.service import PaperService
from goldquant.paper.store import PaperStore
from goldquant.storage import store

H = 3600
T0 = 1704067200  # 2024-01-01 00:00 UTC
A = pytest.approx
START = T0 + 70 * H
# (o, h, l, c) for candles 70.. ; the future must never leak, so they carry unique marker prices
FUTURE = [(2010, 2015, 2005, 2012), (2020, 2030, 2018, 2025), (2025, 2026, 1990, 1995), (3001, 3002, 3000, 3001.5)] + \
         [(3100 + k, 3101 + k, 3099 + k, 3100.5 + k) for k in range(6)]


def make_frame():
    rows = [(T0 + i * H, 2000.0, 2000.0, 2000.0, 2000.0, 1.0) for i in range(70)]
    rows += [(T0 + (70 + k) * H, o, h, l, c, 1.0) for k, (o, h, l, c) in enumerate(FUTURE)]
    return pd.DataFrame(rows, columns=["ts", "open", "high", "low", "close", "volume"])


META = {"symbol": "XAUUSD", "price_side": "bid", "timezone": "UTC",
        "source": {"provider": "Dukascopy", "feed": "f", "url": "u", "license_note": "l"},
        "retrieved_at": "2026-12-03T13:55:12Z",
        "validation": {"checked_at": "2026-12-03T13:55:12Z", "rows_raw": 80, "rows_dropped": 0, "issues": {}}}


@pytest.fixture
def env(tmp_path):
    root = tmp_path / "data"
    store.write_dataset("XAUUSD", make_frame(), META, root=root)
    db = tmp_path / "paper.db"

    def app():  # a fresh app + service on the same db file == a server restart
        svc = MarketDataService(root)
        return TestClient(create_app(svc, paper=PaperService(PaperStore(db), svc)))
    return app


def new_session(cl, **kw):
    r = cl.post("/api/v1/paper/sessions", json={"timeframe": "H1", "start": START, **kw})
    assert r.status_code == 201, r.text
    return r.json()["session"]


# ------------------------------------------------------------------ no-leak scanning
ISO = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z")


def scan(obj, cursor_t, path="$"):
    """Fail if any epoch-like int > cursor_t, ISO time > cursor time (except created/updated/start), or future price."""
    cur_iso = pd.Timestamp(cursor_t, unit="s", tz="UTC").strftime("%Y-%m-%dT%H:%M:%SZ")
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in ("created_at", "updated_at"):
                continue
            scan(v, cursor_t, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            scan(v, cursor_t, f"{path}[{i}]")
    elif isinstance(obj, bool):
        return
    elif isinstance(obj, int) and obj > 1_600_000_000:
        assert obj <= cursor_t, f"future time {obj} at {path} (cursor {cursor_t})"
    elif isinstance(obj, float) and 2990 <= obj <= 3200:
        raise AssertionError(f"future marker price {obj} at {path}")
    elif isinstance(obj, str) and ISO.fullmatch(obj) and not path.endswith(".start"):
        assert obj <= cur_iso, f"future ISO time {obj} at {path}"


def scan_all(cl, sid):
    s = cl.get(f"/api/v1/paper/sessions/{sid}").json()["session"]
    ct = s["cursor"]["t"]
    for url in ("", "/candles", "/candles?limit=5000", f"/candles?before_t={ct + 10 * H}", "/trades", "/events",
                "/equity"):
        scan(cl.get(f"/api/v1/paper/sessions/{sid}{url}").json(), ct)
    scan(cl.get("/api/v1/paper/sessions").json(), ct)
    return s


def test_no_future_data_on_any_endpoint_through_a_session(env):
    cl = env()
    s = new_session(cl)
    sid = s["id"]
    assert s["cursor"]["t"] == START - H and s["cursor"]["has_next"] is True and s["cursor"]["candles_replayed"] == 0
    c = cl.get(f"/api/v1/paper/sessions/{sid}/candles?limit=5000").json()["candles"]
    assert len(c) == 70 and c[-1]["t"] == START - H          # history only, nothing at/after start
    scan_all(cl, sid)
    r = cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "buy", "lots": 0.1, "stop_loss": 1980})
    scan(r.json(), START - H)
    for k in range(3):                                         # reveal candles 70, 71, 72 one by one
        r = cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={"steps": 1}).json()
        assert [x["t"] for x in r["candles"]] == [START + k * H]
        scan(r, START + k * H)
        scan_all(cl, sid)
    # errors must not reveal the future either
    e = cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "buy", "lots": 0.1, "stop_loss": 2500}).json()
    assert e["error"]["code"] == "INVALID_ORDER"
    scan(e, START + 2 * H)


def test_advance_multi_step_stops_at_end_of_data(env):
    cl = env()
    sid = new_session(cl)["id"]
    r = cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={"steps": 50}).json()
    assert len(r["candles"]) == len(FUTURE) and r["session"]["cursor"]["has_next"] is False
    assert r["session"]["cursor"]["candles_replayed"] == len(FUTURE)
    e = cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={"steps": 1})
    assert e.status_code == 409 and e.json()["error"]["code"] == "END_OF_DATA"


# ------------------------------------------------------------------ execution through the API
def test_market_order_fills_next_open_and_sl_hits_with_exact_pnl(env):
    cl = env()
    sid = new_session(cl)["id"]
    # submitted at cursor 69 (close 2000): buy 0.10, SL 2016 (< ref+spread? no: must be < 2000.3) -> use valid levels
    r = cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "buy", "lots": 0.1, "stop_loss": 1995.0,
                                                                 "take_profit": 2040.0})
    assert r.status_code == 201 and r.json()["order"]["status"] == "pending"
    assert r.json()["session"]["positions"] == []              # nothing fills before the next candle
    r = cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={}).json()
    # candle 70 open 2010 -> buy fill 2010+0.30+0.10 = 2010.40 ; margin 0.1*100*2010.4/100 = 201.04
    p = r["session"]["positions"][0]
    assert p["entry_price"] == A(2010.4) and p["entry_t"] == START and p["margin"] == A(201.04)
    # mark at close 2012: floating (2012-2010.4)*10 = 16.0 ; balance 10000-0.35 = 9999.65 ; equity 10015.65
    acc = r["session"]["account"]
    assert acc["balance"] == A(9999.65) and acc["floating_pnl"] == A(16.0) and acc["equity"] == A(10015.65)
    assert acc["used_margin"] == A(201.04) and acc["free_margin"] == A(10015.65 - 201.04)
    # candle 71 (2020/2030/2018/2025): neither SL 1995 nor TP 2040 touched
    cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={})
    # candle 72 (2025/2026/1990/1995): low 1990 <= SL 1995 -> exit 1995-0.10 = 1994.90
    r = cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={}).json()
    t = cl.get(f"/api/v1/paper/sessions/{sid}/trades").json()["trades"][0]
    # gross (1994.9-2010.4)*10 = -155.0 ; commission 0.70 ; net -155.70
    assert t["exit_reason"] == "stop_loss" and t["exit_price"] == A(1994.9) and t["exit_t"] == START + 2 * H
    assert t["gross_pnl"] == A(-155.0) and t["net_pnl"] == A(-155.7)
    # costs: spread 0.30*10 = 3.0 ; slippage 0.10*10*2 = 2.0 ; total 0.7+3+2 = 5.7
    assert t["costs"] == {"commission": A(0.7), "spread": A(3.0), "slippage": A(2.0), "total": A(5.7)}
    assert r["session"]["account"]["balance"] == A(10000 - 155.7) and r["session"]["positions"] == []
    s = r["session"]["summary"]
    assert s["total_trades"] == 1 and s["losing_trades"] == 1 and s["net_profit_usd"] == A(-155.7)


def test_short_tp_on_ask_and_manual_close_next_open(env):
    cl = env()
    sid = new_session(cl)["id"]
    cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={"steps": 2})      # cursor at candle 71 (close 2025)
    # sell 0.2 TP 1996 (ASK level < ref 2025) ; fills at candle 72 open 2025 -> 2024.90
    cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "sell", "lots": 0.2, "take_profit": 1996.0})
    r = cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={}).json()
    # candle 72 low 1990 + spread 0.30 = 1990.3 <= TP 1996 -> TP fill at 1996 (no slippage)
    t = cl.get(f"/api/v1/paper/sessions/{sid}/trades").json()["trades"][0]
    # gross (2024.9-1996)*20 = 578.0 ; commission 3.5*0.2*2 = 1.4 ; net 576.6
    assert t["side"] == "short" and t["exit_reason"] == "take_profit" and t["exit_price"] == A(1996.0)
    assert t["gross_pnl"] == A(578.0) and t["net_pnl"] == A(576.6)
    # manual close: buy 0.1 now (cursor 72 close 1995), close request after the fill -> both at next opens
    cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "buy", "lots": 0.1})
    r = cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={}).json()   # candle 73 open 3001 -> 3001.40
    pid = r["session"]["positions"][0]["id"]
    assert r["session"]["positions"][0]["entry_price"] == A(3001.4)
    c = cl.post(f"/api/v1/paper/sessions/{sid}/positions/{pid}/close")
    assert c.status_code == 201 and c.json()["session"]["positions"][0]["pending_close"] is True
    cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={})                # candle 74 open 3100 -> 3099.90
    t2 = cl.get(f"/api/v1/paper/sessions/{sid}/trades").json()["trades"][1]
    assert t2["exit_reason"] == "manual" and t2["exit_price"] == A(3099.9) and t2["gross_pnl"] == A(985.0)


def test_modify_and_order_validation(env):
    cl = env()
    sid = new_session(cl)["id"]
    bad = [{"side": "buy", "lots": 0.1, "stop_loss": 2000.5},       # buy SL must be < 2000.30
           {"side": "buy", "lots": 0.1, "take_profit": 2000.2},     # buy TP must be > 2000.30
           {"side": "sell", "lots": 0.1, "stop_loss": 1999.0},      # sell SL must be > 2000
           {"side": "buy", "lots": 0.004}]                          # < 0.01 lots
    for b in bad:
        r = cl.post(f"/api/v1/paper/sessions/{sid}/orders", json=b)
        assert r.status_code == 400 and r.json()["error"]["code"] == "INVALID_ORDER", b
    for b in [{"side": "hold", "lots": 1}, {"side": "buy"}, {"side": "buy", "lots": 1, "x": 1}]:
        assert cl.post(f"/api/v1/paper/sessions/{sid}/orders", json=b).json()["error"]["code"] == "INVALID_PARAMS"
    o = cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "buy", "lots": 0.1}).json()["order"]
    d = cl.delete(f"/api/v1/paper/sessions/{sid}/orders/{o['id']}").json()
    assert d["order"]["status"] == "cancelled" and d["session"]["pending_orders"] == []
    assert cl.delete(f"/api/v1/paper/sessions/{sid}/orders/{o['id']}").json()["error"]["code"] == "INVALID_ORDER"
    cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "buy", "lots": 0.1})
    pos = cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={}).json()["session"]["positions"][0]
    # cursor close 2012: long SL must be < 2012, TP > 2012
    assert cl.patch(f"/api/v1/paper/sessions/{sid}/positions/{pos['id']}",
                    json={"stop_loss": 2013}).json()["error"]["code"] == "INVALID_ORDER"
    m = cl.patch(f"/api/v1/paper/sessions/{sid}/positions/{pos['id']}", json={"stop_loss": 2011, "take_profit": 2050})
    assert m.json()["position"]["stop_loss"] == A(2011) and m.json()["position"]["take_profit"] == A(2050)
    for url, code in [("/api/v1/paper/sessions/nope", "SESSION_NOT_FOUND"),
                      (f"/api/v1/paper/sessions/{sid}/orders/999", "ORDER_NOT_FOUND")]:
        r = cl.delete(url) if "orders" in url else cl.get(url)
        assert r.status_code == 404 and r.json()["error"]["code"] == code
    assert cl.patch(f"/api/v1/paper/sessions/{sid}/positions/999", json={}).json()["error"]["code"] == "POSITION_NOT_FOUND"
    assert cl.patch(f"/api/v1/paper/sessions/{sid}/trades/999", json={"notes": "x"}).json()["error"]["code"] == "TRADE_NOT_FOUND"


def test_insufficient_margin_rejected_at_fill(env):
    cl = env()
    sid = new_session(cl, initial_balance=1000, leverage=10)["id"]
    # 1 lot at 2010.40 needs 100*2010.4/10 = 20104 margin > equity 1000 -> rejected at fill
    cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "buy", "lots": 1})
    r = cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={}).json()
    assert r["session"]["positions"] == [] and r["session"]["account"]["balance"] == A(1000)
    assert [e["type"] for e in r["events"]] == ["order_rejected"] and "insufficient_margin" in r["events"][0]["message"]


def test_create_validation(env):
    cl = env()
    for body, code in [({"start": T0 + 10 * H}, "INSUFFICIENT_DATA"),          # only 10 history candles
                       ({"start": T0 + 79 * H}, "INSUFFICIENT_DATA"),          # nothing after start
                       ({"start": T0 - 10 * H}, "INVALID_RANGE"),
                       ({"start": "not-a-date"}, "INVALID_RANGE"),
                       ({"start": START, "timeframe": "M5"}, "INVALID_TIMEFRAME"),
                       ({"start": START, "leverage": 0}, "INVALID_PARAMS"),
                       ({}, "INVALID_PARAMS")]:
        r = cl.post("/api/v1/paper/sessions", json=body)
        assert r.json()["error"]["code"] == code, (body, r.json())


# ------------------------------------------------------------------ persistence & lifecycle
def test_session_resumes_after_restart_with_journal(env):
    cl = env()
    sid = new_session(cl, name="resume-me")["id"]
    cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "buy", "lots": 0.1, "stop_loss": 1995})
    cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={"steps": 3})        # SL hit on candle 72
    tid = cl.get(f"/api/v1/paper/sessions/{sid}/trades").json()["trades"][0]["id"]
    assert cl.patch(f"/api/v1/paper/sessions/{sid}/trades/{tid}", json={"notes": "late entry"}).status_code == 200
    cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "sell", "lots": 0.1})   # pending across restart
    before = cl.get(f"/api/v1/paper/sessions/{sid}").json()["session"]
    cl2 = env()                                                                   # "server restart"
    after = cl2.get(f"/api/v1/paper/sessions/{sid}").json()["session"]
    assert after == before
    assert cl2.get(f"/api/v1/paper/sessions/{sid}/trades").json()["trades"][0]["notes"] == "late entry"
    r = cl2.post(f"/api/v1/paper/sessions/{sid}/advance", json={}).json()          # pending sell fills at 3001-0.1
    assert r["session"]["positions"][0]["side"] == "short" and r["session"]["positions"][0]["entry_price"] == A(3000.9)
    assert len(cl2.get(f"/api/v1/paper/sessions/{sid}/equity").json()["points"]) == 5  # start + 4 candles


def test_finish_and_reset(env):
    cl = env()
    sid = new_session(cl)["id"]
    cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "buy", "lots": 0.1})
    cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={})                    # long 2010.40, close 2012
    f = cl.post(f"/api/v1/paper/sessions/{sid}/finish").json()
    # session end: close at last revealed close 2012, no slippage -> gross (2012-2010.4)*10 = 16.0, net 15.30
    t = cl.get(f"/api/v1/paper/sessions/{sid}/trades").json()["trades"][0]
    assert t["exit_reason"] == "session_end" and t["exit_price"] == A(2012.0) and t["net_pnl"] == A(15.3)
    assert f["session"]["status"] == "finished"
    for call in (lambda: cl.post(f"/api/v1/paper/sessions/{sid}/advance", json={}),
                 lambda: cl.post(f"/api/v1/paper/sessions/{sid}/orders", json={"side": "buy", "lots": 0.1})):
        r = call()
        assert r.status_code == 409 and r.json()["error"]["code"] == "SESSION_NOT_ACTIVE"
    s = cl.post(f"/api/v1/paper/sessions/{sid}/reset").json()["session"]
    assert s["status"] == "active" and s["cursor"]["t"] == START - H and s["account"]["balance"] == A(10000)
    assert cl.get(f"/api/v1/paper/sessions/{sid}/trades").json()["trades"] == []
    assert cl.get(f"/api/v1/paper/sessions/{sid}/equity").json()["points"] == [{"t": START - H, "balance": 10000.0,
                                                                                 "equity": 10000.0}]
    assert cl.delete(f"/api/v1/paper/sessions/{sid}").json() == {"deleted": True}
    assert cl.get(f"/api/v1/paper/sessions/{sid}").status_code == 404


def test_sessions_are_isolated(env):
    cl = env()
    a, b = new_session(cl, name="a")["id"], new_session(cl, name="b")["id"]
    cl.post(f"/api/v1/paper/sessions/{a}/orders", json={"side": "buy", "lots": 0.1})
    cl.post(f"/api/v1/paper/sessions/{a}/advance", json={"steps": 2})
    sb = cl.get(f"/api/v1/paper/sessions/{b}").json()["session"]
    assert sb["cursor"]["t"] == START - H and sb["positions"] == [] and sb["account"]["balance"] == A(10000)
