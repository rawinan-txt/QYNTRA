"""Research report tests (API v1.5). Results come from real research jobs run on the seeded random-walk
TEST FIXTURE (synthetic, not market data). Every number checked against the saved result file."""
import json
import re

import pytest
from fastapi.testclient import TestClient

from goldquant.research.reports import ReportStore, build, main, render_html, render_markdown, summary
from rwfixture import make_client

P = "/api/v1/research"
GRID = {"fast": {"start": 5, "stop": 10, "step": 5}, "slow": {"start": 20, "stop": 40, "step": 20}}


@pytest.fixture(scope="module")
def env(tmp_path_factory):
    root = tmp_path_factory.mktemp("rep")
    svc, mgr, app = make_client(root, 1000)
    c = TestClient(app)
    ids = {}
    for kind, extra in (("optimize", {}), ("walk_forward", {"walk_forward": {"mode": "rolling", "folds": 3,
                                                                              "initial_train_pct": 50}})):
        r = c.post(f"{P}/jobs", json={"kind": kind, "timeframe": "H1", "strategy_id": "ema_cross", "grid": GRID,
                                      "min_trades": 1, **extra})
        assert r.status_code == 202, r.text
        job = mgr.wait(r.json()["job"]["id"], 60)
        assert job.status == "completed", job.error
        ids[kind] = job.id
    return c, root, ids


def saved(root, rid):
    return json.loads((root / "research" / f"{rid}.json").read_text(encoding="utf-8"))


def test_list_summaries_match_saved_results(env):
    c, root, ids = env
    reps = c.get(f"{P}/reports").json()["reports"]
    assert {r["id"] for r in reps} == set(ids.values())
    assert reps[0]["created_at"] >= reps[1]["created_at"]
    opt = next(r for r in reps if r["kind"] == "optimize")
    res = saved(root, ids["optimize"])["result"]
    assert opt["headline"]["params"] == res["selected"]["params"]
    assert opt["headline"]["test_sharpe"] == res["comparison"]["test"]["sharpe_ratio"]
    assert opt["headline"]["test_return_pct"] == res["comparison"]["test"]["total_return_pct"]
    assert opt["headline"]["total_folds"] is None and opt["warnings"] == len(res["warnings"])
    assert opt["data_first"] == res["dataset"]["first"] and opt["timeframe"] == "H1"
    wf = next(r for r in reps if r["kind"] == "walk_forward")
    agg = saved(root, ids["walk_forward"])["result"]["aggregate"]
    assert wf["headline"]["total_folds"] == agg["total_folds"] == 3
    assert wf["headline"]["profitable_folds"] == agg["profitable_folds"]
    assert wf["headline"]["test_sharpe"] is None


def test_get_returns_completed_job_identical_to_saved_result(env):
    c, root, ids = env
    for rid in ids.values():
        job = c.get(f"{P}/reports/{rid}").json()["job"]
        s = saved(root, rid)
        assert job["status"] == "completed" and job["result"] == s["result"] and job["request"] == s["request"]


def test_html_report_is_self_contained_and_contains_saved_numbers(env):
    c, root, ids = env
    r = c.get(f"{P}/reports/{ids['optimize']}/html")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/html")
    assert "default-src 'none'" in r.headers["content-security-policy"]
    assert "content-disposition" not in r.headers
    h = r.text
    assert "<script" not in h.lower() and not re.search(r"(src|href)=\"https?://", h) and "@import" not in h
    res = saved(root, ids["optimize"])["result"]
    for seg in ("train", "validation", "test"):
        m = res["comparison"][seg]
        assert f"{m['sharpe_ratio']:,.3f}" in h if m["sharpe_ratio"] is not None else True
        assert f"{m['final_equity']:,.2f}" in h
        assert f"{res['split'][seg]['underlying_change_pct']:+,.2f}%" in h
    assert res["dataset"]["fingerprint"] in h and "<svg" in h and "not investment advice" in h
    for title in ("Research question", "Dataset provenance and coverage", "Strategy definition", "Parameters",
                  "Train / validation / test periods", "Backtesting assumptions", "Performance metrics",
                  "Benchmark comparison", "Overfitting and stability findings", "Limitations", "Conclusions"):
        assert title in h, title
    d = c.get(f"{P}/reports/{ids['optimize']}/html?download=1")
    assert f'filename="goldquant-report-{ids["optimize"]}.html"' in d.headers["content-disposition"]


def test_markdown_report_walk_forward(env):
    c, root, ids = env
    rid = ids["walk_forward"]
    r = c.get(f"{P}/reports/{rid}/markdown?download=1")
    assert r.headers["content-type"].startswith("text/markdown")
    assert f"goldquant-report-{rid}.md" in r.headers["content-disposition"]
    md = r.text
    res = saved(root, rid)["result"]
    assert md.startswith("# EMA Crossover on XAUUSD H1: walk-forward report")
    assert "| Fold | Train period | Test period |" in md and "Holdout (excluded)" in md
    assert f"Profitable test folds: {res['aggregate']['profitable_folds']} of 3." in md
    for f in res["folds"]:
        assert f"{f['test']['underlying_change_pct']:+,.2f}%" in md


def test_html_escapes_untrusted_text(env):
    _, root, ids = env
    d = saved(root, ids["optimize"])
    d["result"]["warnings"] = ["<script>alert(1)</script>"]
    h = render_html(d)
    assert "<script>" not in h and "&lt;script&gt;" in h
    from goldquant.research.reports import _md_cell
    assert _md_cell("a|b\nc") == "a\\|b c"          # table cells are escaped (list items need no escaping)


def test_not_found_and_path_traversal(env):
    c, _, _ = env
    for rid in ("rj_00000000", "nope", "..%2F..%2Fpaper", "rj_ZZZZZZZZ"):
        for suffix in ("", "/html", "/markdown"):
            r = c.get(f"{P}/reports/{rid}{suffix}")
            assert r.status_code == 404 and r.json()["error"]["code"] in ("REPORT_NOT_FOUND", "INVALID_SYMBOL"), rid


def test_malformed_files_are_skipped(env, tmp_path):
    _, root, ids = env
    d = tmp_path / "research"
    d.mkdir()
    (d / "rj_deadbeef.json").write_text("{not json", encoding="utf-8")
    (d / "rj_cafebabe.json").write_text(json.dumps({"id": "rj_cafebabe", "result": {"kind": "other"}}), encoding="utf-8")
    (d / f"{ids['optimize']}.json").write_text((root / "research" / f"{ids['optimize']}.json").read_text(), encoding="utf-8")
    st = ReportStore(d)
    assert [s["id"] for s in st.list()] == [ids["optimize"]]
    assert ReportStore(None).list() == [] and ReportStore(tmp_path / "missing").list() == []


def test_conclusions_flag_holdout_reuse(env):
    _, root, ids = env
    d = saved(root, ids["optimize"])
    d["result"]["holdout_reuse_count"] = 2
    concl = next(s for s in build(d)["sections"] if s["title"] == "Conclusions")["blocks"][0]["items"]
    assert any("already been evaluated" in x for x in concl)
    assert summary(d)["headline"]["holdout_reuse_count"] == 2


def test_cli_writes_report(env, tmp_path, monkeypatch):
    _, root, ids = env
    monkeypatch.setenv("GOLDQUANT_DATA_DIR", str(root))
    out = tmp_path / "r.md"
    assert main([ids["optimize"], "--format", "md", "--out", str(out)]) == 0
    assert out.read_text(encoding="utf-8").startswith("# EMA Crossover")
    assert main(["rj_00000000"]) == 1
