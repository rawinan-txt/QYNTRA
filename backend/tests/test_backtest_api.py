"""API tests for /strategies and /backtests. Dataset is the hand-written 60-bar H1 fixture (57 rows after a gap)."""
from conftest import H, T0

P = "/api/v1"


def body(**kw):
    b = {"timeframe": "H1", "strategy": {"id": "rsi_reversion"}}
    b.update(kw)
    return b


def err(r, status, code):
    assert r.status_code == status, r.text
    assert r.json()["error"]["code"] == code
    assert r.json()["error"]["message"]


def test_strategies(client):
    j = client.get(f"{P}/strategies").json()["strategies"]
    assert [s["id"] for s in j] == ["ema_cross", "rsi_reversion"]
    e = j[0]
    assert e["name"] == "EMA Crossover" and e["constraints"] == ["fast < slow"]
    assert e["params"][0] == {"name": "fast", "label": "Fast EMA", "type": "int", "default": 20,
                              "min": 2, "max": 500, "step": 1}
    assert [p["name"] for p in j[1]["params"]] == ["period", "oversold", "overbought", "exit_level"]


def test_backtest_happy_path(client):
    r = client.post(f"{P}/backtests", json=body())
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["id"].startswith("bt_") and j["created_at"].endswith("Z")
    cfg = j["config"]
    assert cfg["symbol"] == "XAUUSD" and cfg["direction"] == "both" and cfg["initial_capital"] == 10000
    assert cfg["strategy"] == {"id": "rsi_reversion", "params": {"period": 14, "oversold": 30.0,
                                                                  "overbought": 70.0, "exit_level": 50.0}}
    assert cfg["costs"] == {"spread": 0.3, "slippage": 0.1, "commission_per_lot": 3.5}
    assert cfg["start"] is None and cfg["end"] is None
    d = j["data"]
    assert d["bars"] == 57 and d["price_side"] == "bid" and d["first"] == "2024-01-01T00:00:00Z"
    assert d["source"] == {"provider": "Dukascopy", "retrieved_at": "2026-12-03T13:55:12Z"}
    assert len(j["equity"]) == 57 and j["equity"][0]["t"] == T0
    assert set(j["equity"][0]) == {"t", "equity", "drawdown_pct"}
    # monotonic rise: RSI=100 -> short at bar 14 signal, entry bar 15, closed at end_of_data
    assert len(j["trades"]) == 1
    t = j["trades"][0]
    assert t["side"] == "short" and t["exit_reason"] == "end_of_data" and t["signal_t"] < t["entry_t"]
    assert j["metrics"]["total_trades"] == 1 and j["metrics"]["final_equity"] == j["equity"][-1]["equity"]
    assert j["metrics"]["max_drawdown_pct"] <= 0
    assert any("0.3 USD/oz" in a for a in j["assumptions"])


def test_backtest_range_and_assumptions_reflect_config(client):
    r = client.post(f"{P}/backtests", json=body(
        start=T0 + 20 * H, end=str(T0 + 50 * H), costs={"spread": 0.5}, strategy={"id": "ema_cross", "params": {"fast": 2, "slow": 3}}))
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["config"]["start"] == "2024-01-01T20:00:00Z" and j["config"]["end"] == "2024-01-03T02:00:00Z"
    assert j["data"]["first"] == "2024-01-01T20:00:00Z" and j["data"]["bars"] == 31
    assert any("0.5 USD/oz" in a for a in j["assumptions"])


def test_invalid_symbol_timeframe_range_strategy(client):
    err(client.post(f"{P}/backtests", json=body(symbol="EURUSD")), 404, "INVALID_SYMBOL")
    err(client.post(f"{P}/backtests", json=body(timeframe="M5")), 400, "INVALID_TIMEFRAME")
    err(client.post(f"{P}/backtests", json=body(start=20, end=10)), 400, "INVALID_RANGE")
    err(client.post(f"{P}/backtests", json=body(start="garbage")), 400, "INVALID_RANGE")
    err(client.post(f"{P}/backtests", json=body(strategy={"id": "nope"})), 400, "INVALID_STRATEGY")


def test_invalid_params(client):
    def bad(**kw):
        err(client.post(f"{P}/backtests", json=body(**kw)), 400, "INVALID_PARAMS")

    bad(strategy={"id": "ema_cross", "params": {"fast": 60}})            # violates fast < slow
    bad(strategy={"id": "ema_cross", "params": {"fast": 2.5}})           # int must be whole
    bad(strategy={"id": "ema_cross", "params": {"bogus": 1}})            # unknown param
    bad(strategy={"id": "ema_cross", "params": {"fast": 1}})             # out of range
    bad(direction="sideways")
    bad(initial_capital=50)
    bad(sizing={"mode": "risk_percent"})                                  # needs stop loss
    bad(sizing={"mode": "fixed_lots", "lots": 0.001})
    bad(costs={"spread": -1})
    bad(costs={"slippage": 51})
    bad(risk={"stop_loss": 0})
    bad(risk={"take_profit": 10001})
    bad(extra_field=1)
    err(client.post(f"{P}/backtests", json={"timeframe": "H1"}), 400, "INVALID_PARAMS")  # no strategy
    err(client.post(f"{P}/backtests", content="not json", headers={"content-type": "application/json"}),
        400, "INVALID_PARAMS")
    err(client.post(f"{P}/backtests", json=[1, 2]), 400, "INVALID_PARAMS")


def test_inactive_sizing_fields_ignored(client):
    r = client.post(f"{P}/backtests", json=body(sizing={"mode": "fixed_lots", "lots": 0.1, "risk_percent": 5000}))
    assert r.status_code == 200


def test_insufficient_data(client):
    # rsi default needs max(15+2,3) = 17 bars; 4 bars in range
    err(client.post(f"{P}/backtests", json=body(start=T0, end=T0 + 3 * H)), 400, "INSUFFICIENT_DATA")


def test_no_data(empty_client):
    err(empty_client.post(f"{P}/backtests", json=body()), 404, "NO_DATA")


def test_cors_allows_post(client):
    r = client.options(f"{P}/backtests", headers={"Origin": "http://localhost:5173",
                                                  "Access-Control-Request-Method": "POST"})
    assert r.status_code == 200 and "POST" in r.headers["access-control-allow-methods"]


def test_existing_get_validation_still_invalid_range(client):
    err(client.get(f"{P}/ohlc", params={"symbol": "XAUUSD"}), 400, "INVALID_RANGE")
