"""Research job manager + API tests (TestClient only, no network; seeded random-walk fixture data)."""
import json
import time

import pytest
from fastapi.testclient import TestClient

from goldquant.api.main import create_app
from goldquant.market.service import MarketDataService
from goldquant.research import optimize as opt_mod
from goldquant.research.jobs import JobManager
from rwfixture import make_client

P = "/api/v1/research"


@pytest.fixture
def env(tmp_path):
    svc, mgr, app = make_client(tmp_path, 1000)
    return TestClient(app), mgr, tmp_path


def small(**kw):
    b = {"kind": "optimize", "timeframe": "H1", "strategy_id": "ema_cross",
         "grid": {"fast": {"start": 5, "stop": 10, "step": 5}, "slow": {"start": 20, "stop": 40, "step": 20}}}
    b.update(kw)
    return b


def err(r, status, code):
    assert r.status_code == status, r.text
    assert r.json()["error"]["code"] == code and r.json()["error"]["message"]


@pytest.fixture
def slow(monkeypatch):
    orig = opt_mod.evaluate_segment

    def slow_eval(*a, **k):
        time.sleep(0.05)
        return orig(*a, **k)
    monkeypatch.setattr(opt_mod, "evaluate_segment", slow_eval)


def test_config_endpoint(env):
    c, _, _ = env
    j = c.get(f"{P}/config").json()
    assert [o["id"] for o in j["objectives"]] == ["sharpe", "total_return", "profit_factor", "return_over_drawdown"]
    assert j["limits"]["max_combinations"] == 1000 and j["limits"]["max_walk_forward_evaluations"] == 5000
    assert j["defaults"]["split"] == {"train_pct": 60, "validation_pct": 20, "test_pct": 20}
    assert j["default_grids"]["ema_cross"]["fast"] == {"start": 5, "stop": 50, "step": 5}


def test_job_lifecycle_and_persistence(env):
    c, mgr, root = env
    r = c.post(f"{P}/jobs", json=small())
    assert r.status_code == 202
    job = r.json()["job"]
    assert job["id"].startswith("rj_") and job["status"] in ("queued", "running")
    assert job["estimate"] == {"combinations": 5, "evaluations": 10} or job["estimate"]["evaluations"] == 2 * job["estimate"]["combinations"]
    assert job["request"]["grid"]["fast"] == {"start": 5, "stop": 10, "step": 5} and job["result"] is None
    mgr.wait(job["id"])
    j = c.get(f"{P}/jobs/{job['id']}").json()["job"]
    assert j["status"] == "completed" and j["error"] is None and j["finished_at"]
    assert j["progress"]["phase"] == "done" and j["progress"]["done"] == j["progress"]["total"] == j["estimate"]["evaluations"]
    assert j["result"]["kind"] == "optimize" and len(j["result"]["candidates"]) == j["estimate"]["combinations"]
    lst = c.get(f"{P}/jobs").json()["jobs"]
    assert [x["id"] for x in lst] == [job["id"]] and "result" not in lst[0] and "request" not in lst[0]
    saved = json.loads((root / "research" / f"{job['id']}.json").read_text(encoding="utf-8"))
    assert saved["id"] == job["id"] and saved["result"]["kind"] == "optimize"


def test_walk_forward_job(env):
    c, mgr, _ = env
    r = c.post(f"{P}/jobs", json=small(kind="walk_forward", min_trades=1, walk_forward={"folds": 3}))
    assert r.status_code == 202
    j = mgr.wait(r.json()["job"]["id"]).to_dict()
    assert j["status"] == "completed" and j["result"]["kind"] == "walk_forward" and len(j["result"]["folds"]) == 3
    assert j["progress"]["phase"] == "done"


def test_same_request_twice_is_identical(env):
    c, mgr, _ = env
    res = []
    for _ in range(2):
        jid = c.post(f"{P}/jobs", json=small()).json()["job"]["id"]
        res.append(mgr.wait(jid).result)
    assert res[0]["holdout_reuse_count"] == 0 and res[1]["holdout_reuse_count"] == 1
    assert any("holdout has already been evaluated" in w for w in res[1]["warnings"])
    for r in res:
        r.pop("holdout_reuse_count"), r.pop("warnings")
    assert json.dumps(res[0], sort_keys=True) == json.dumps(res[1], sort_keys=True)


def test_busy_cancel_and_not_found(env, slow):
    c, mgr, _ = env
    jid = c.post(f"{P}/jobs", json=small()).json()["job"]["id"]
    err(c.post(f"{P}/jobs", json=small()), 409, "RESEARCH_BUSY")
    r = c.delete(f"{P}/jobs/{jid}")
    assert r.status_code == 200
    j = mgr.wait(jid)
    assert j.status == "cancelled" and j.result is None
    assert c.get(f"{P}/jobs/{jid}").json()["job"]["status"] == "cancelled"
    # cancelling a finished job is a no-op
    assert c.delete(f"{P}/jobs/{jid}").json()["job"]["status"] == "cancelled"
    # a new job can run again
    jid2 = c.post(f"{P}/jobs", json=small()).json()["job"]["id"]
    c.delete(f"{P}/jobs/{jid2}")
    mgr.wait(jid2)
    err(c.get(f"{P}/jobs/rj_nope"), 404, "JOB_NOT_FOUND")
    err(c.delete(f"{P}/jobs/rj_nope"), 404, "JOB_NOT_FOUND")


def test_budget_exceeded_has_no_partial_results(env, slow):
    c, mgr, _ = env
    jid = c.post(f"{P}/jobs", json=small(time_budget_s=0.01)).json()["job"]["id"]
    j = mgr.wait(jid)
    assert j.status == "failed" and j.result is None
    d = c.get(f"{P}/jobs/{jid}").json()["job"]
    assert d["error"]["code"] == "BUDGET_EXCEEDED" and d["result"] is None


def test_internal_error_is_reported_as_failed_job(env, monkeypatch):
    c, mgr, _ = env
    monkeypatch.setattr(opt_mod, "evaluate_segment", lambda *a, **k: 1 / 0)
    jid = c.post(f"{P}/jobs", json=small()).json()["job"]["id"]
    j = mgr.wait(jid)
    assert j.status == "failed" and j.error["code"] == "INTERNAL"


def test_keeps_last_ten_jobs(env):
    c, mgr, _ = env
    ids = []
    for _ in range(12):
        jid = c.post(f"{P}/jobs", json=small(grid={"fast": {"start": 5, "stop": 5, "step": 1}})).json()["job"]["id"]
        mgr.wait(jid)
        ids.append(jid)
    lst = [j["id"] for j in c.get(f"{P}/jobs").json()["jobs"]]
    assert len(lst) == 10 and lst == ids[::-1][:10]
    err(c.get(f"{P}/jobs/{ids[0]}"), 404, "JOB_NOT_FOUND")


def test_validation_errors_do_not_queue_jobs(env):
    c, mgr, _ = env
    err(c.post(f"{P}/jobs", json=small(symbol="EURUSD")), 404, "INVALID_SYMBOL")
    err(c.post(f"{P}/jobs", json=small(timeframe="M5")), 400, "INVALID_TIMEFRAME")
    err(c.post(f"{P}/jobs", json=small(start=9, end=1)), 400, "INVALID_RANGE")
    err(c.post(f"{P}/jobs", json=small(start="garbage")), 400, "INVALID_RANGE")
    err(c.post(f"{P}/jobs", json=small(strategy_id="nope")), 400, "INVALID_STRATEGY")
    err(c.post(f"{P}/jobs", json=small(split={"train_pct": 60, "validation_pct": 30, "test_pct": 30})), 400, "INVALID_PARAMS")
    err(c.post(f"{P}/jobs", json=small(grid={"fast": {"start": 1, "stop": 5, "step": 1}})), 400, "INVALID_PARAMS")
    err(c.post(f"{P}/jobs", json={"kind": "optimize"}), 400, "INVALID_PARAMS")
    err(c.post(f"{P}/jobs", content="nope", headers={"content-type": "application/json"}), 400, "INVALID_PARAMS")
    err(c.post(f"{P}/jobs", json=small(grid=None, max_combinations=10)), 400, "GRID_TOO_LARGE")
    err(c.post(f"{P}/jobs", json=small(start=1704067200 + 900 * 3600)), 400, "INSUFFICIENT_DATA")
    assert c.get(f"{P}/jobs").json() == {"jobs": []}


def test_no_data(tmp_path):
    c = TestClient(create_app(MarketDataService(tmp_path / "empty"), JobManager()))
    err(c.post(f"{P}/jobs", json=small()), 404, "NO_DATA")


def test_cors_allows_delete(env):
    c, _, _ = env
    r = c.options(f"{P}/jobs/x", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "DELETE"})
    assert r.status_code == 200 and "DELETE" in r.headers["access-control-allow-methods"]
