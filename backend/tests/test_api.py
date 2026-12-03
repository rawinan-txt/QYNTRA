from conftest import T0, H

P = "/api/v1"


def err(r, status, code):
    assert r.status_code == status, r.text
    body = r.json()
    assert set(body) == {"error"} and body["error"]["code"] == code and body["error"]["message"]


def test_health(client):
    j = client.get(f"{P}/health").json()
    assert j["status"] == "ok" and j["version"] == "0.1.0" and j["time"].endswith("Z")


def test_instruments(client, empty_client):
    i = client.get(f"{P}/instruments").json()["instruments"][0]
    assert i == {"symbol": "XAUUSD", "name": "Gold Spot / U.S. Dollar", "price_precision": 2,
                 "timeframes": ["H1", "H4", "D1"], "available": True}
    assert empty_client.get(f"{P}/instruments").json()["instruments"][0]["available"] is False


def test_dataset(client):
    j = client.get(f"{P}/datasets/XAUUSD").json()
    assert j["price_side"] == "bid" and j["timezone"] == "UTC"
    assert set(j) == {"symbol", "price_side", "timezone", "source", "retrieved_at", "timeframes", "validation"}
    assert set(j["source"]) == {"provider", "feed", "url", "license_note"}
    assert j["timeframes"]["H1"]["count"] == 57
    assert set(j["validation"]["issues"]) == {"non_trading_flat_bars", "ohlc_inconsistent", "duplicates",
                                              "non_positive_price", "outlier_jumps"}


def test_dataset_errors(client, empty_client):
    err(client.get(f"{P}/datasets/EURUSD"), 404, "INVALID_SYMBOL")
    err(empty_client.get(f"{P}/datasets/XAUUSD"), 404, "NO_DATA")


def test_ohlc_basic(client):
    j = client.get(f"{P}/ohlc", params={"symbol": "XAUUSD", "timeframe": "H1", "limit": 3}).json()
    assert j["count"] == 3 and j["truncated"] is True and j["price_side"] == "bid"
    assert set(j["source"]) == {"provider", "retrieved_at"}
    ts = [c["t"] for c in j["candles"]]
    assert ts == sorted(set(ts))
    assert set(j["candles"][0]) == {"t", "o", "h", "l", "c", "v"}


def test_ohlc_range_iso_and_epoch(client):
    r = client.get(f"{P}/ohlc", params={"symbol": "XAUUSD", "timeframe": "H1",
                                         "start": "2024-01-01T00:00:00Z", "end": str(T0 + H)}).json()
    assert [c["t"] for c in r["candles"]] == [T0, T0 + H] and r["truncated"] is False


def test_ohlc_h4_d1(client):
    for tf, n in (("H4", 15), ("D1", 3)):
        j = client.get(f"{P}/ohlc", params={"symbol": "XAUUSD", "timeframe": tf}).json()
        assert j["timeframe"] == tf and j["count"] == n


def test_ohlc_rounding(client):
    c = client.get(f"{P}/ohlc", params={"symbol": "XAUUSD", "timeframe": "H1", "limit": 1}).json()["candles"][0]
    assert all(round(c[k], 3) == c[k] for k in "ohlcv")


def test_ohlc_errors(client, empty_client):
    q = {"symbol": "XAUUSD", "timeframe": "H1"}
    err(client.get(f"{P}/ohlc", params={**q, "symbol": "EURUSD"}), 404, "INVALID_SYMBOL")
    err(client.get(f"{P}/ohlc", params={**q, "timeframe": "M5"}), 400, "INVALID_TIMEFRAME")
    err(client.get(f"{P}/ohlc", params={**q, "start": "20", "end": "10"}), 400, "INVALID_RANGE")
    err(client.get(f"{P}/ohlc", params={**q, "start": "garbage"}), 400, "INVALID_RANGE")
    err(client.get(f"{P}/ohlc", params={**q, "limit": 0}), 400, "INVALID_RANGE")
    err(client.get(f"{P}/ohlc", params={**q, "limit": 20001}), 400, "INVALID_RANGE")
    err(client.get(f"{P}/ohlc", params={**q, "limit": "abc"}), 400, "INVALID_RANGE")
    err(client.get(f"{P}/ohlc", params={"symbol": "XAUUSD"}), 400, "INVALID_RANGE")
    err(empty_client.get(f"{P}/ohlc", params=q), 404, "NO_DATA")


def test_unknown_route_uses_error_shape(client):
    assert "error" in client.get("/nope").json()


def test_cors(client):
    for o in ("http://localhost:5173", "http://127.0.0.1:5173"):
        r = client.get(f"{P}/health", headers={"Origin": o})
        assert r.headers["access-control-allow-origin"] == o
