"""Research core tests. Candles are seeded random-walk FIXTURES; expectations hand-computed in comments."""
import json
from dataclasses import replace

import numpy as np
import pytest

from goldquant.backtest.engine import EngineConfig
from goldquant.backtest.strategies import STRATEGIES, get_strategy
from goldquant.research import optimize as opt_mod
from goldquant.research.errors import ResearchError
from goldquant.research.grid import build_grid
from goldquant.research.optimize import run_optimize, run_selection
from goldquant.research.plan import prepare
from goldquant.research.segments import Arrays, Seg, evaluate_segment
from goldquant.research.stability import degradation, neighbor_stability, spearman
from goldquant.research.targets import TargetProvider
from goldquant.research.walkforward import fold_windows, run_walk_forward
from rwfixture import H, T0, make_svc, rw_frame

A = pytest.approx
EMA = STRATEGIES["ema_cross"]
RSI = STRATEGIES["rsi_reversion"]


def body(**kw):
    b = {"kind": "optimize", "timeframe": "H1", "strategy_id": "ema_cross"}
    b.update(kw)
    return b


@pytest.fixture
def svc(tmp_path):
    return make_svc(tmp_path, 1000)


# ------------------------------------------------------------------ grid
def test_grid_order_filter_and_counts():
    g = build_grid(EMA, {"fast": {"start": 2, "stop": 6, "step": 2}, "slow": {"start": 3, "stop": 10, "step": 3}}, 100)
    assert g.values == {"fast": [2, 4, 6], "slow": [3, 6, 9]}
    # raw 9; invalid (fast<slow violated): (4,3), (6,3), (6,6)
    assert (g.raw, len(g.combos), g.invalid_skipped) == (9, 6, 3)
    assert [(c["fast"], c["slow"]) for c in g.combos] == [(2, 3), (2, 6), (2, 9), (4, 6), (4, 9), (6, 9)]
    assert g.index == [(0, 0), (0, 1), (0, 2), (1, 1), (1, 2), (2, 2)]
    assert all(isinstance(c["fast"], int) for c in g.combos)


def test_grid_float_values_and_fixed_default():
    g = build_grid(RSI, {"oversold": {"start": 1.0, "stop": 1.3, "step": 0.1}}, 100)
    assert g.values["oversold"] == [1.0, 1.1, 1.2, 1.3]
    assert g.values["period"] == [14] and g.values["overbought"] == [70.0] and g.values["exit_level"] == [50.0]
    assert g.names == ["period", "oversold", "overbought", "exit_level"]


@pytest.mark.parametrize("bad", [
    {"fast": {"start": 2.5, "stop": 6, "step": 1}},        # int needs whole numbers
    {"fast": {"start": 1, "stop": 6, "step": 1}},          # below ParamSpec min
    {"fast": {"start": 2, "stop": 600, "step": 100}},      # above max
    {"fast": {"start": 2, "stop": 6, "step": 0}},
    {"fast": {"start": 6, "stop": 2, "step": 1}},
    {"nope": {"start": 2, "stop": 6, "step": 1}},
    {"fast": {"start": 2, "stop": 6}},
    {"fast": {"start": 60, "stop": 70, "step": 5}},        # every combo violates fast < slow(50)
])
def test_grid_invalid_params(bad):
    with pytest.raises(ResearchError) as ei:
        build_grid(EMA, bad, 100)
    assert ei.value.code == "INVALID_PARAMS"


def test_grid_limits_no_truncation():
    g = {"fast": {"start": 2, "stop": 6, "step": 2}, "slow": {"start": 3, "stop": 10, "step": 3}}  # 6 valid
    assert len(build_grid(EMA, g, 6).combos) == 6
    with pytest.raises(ResearchError) as ei:
        build_grid(EMA, g, 5)               # one over the limit -> error, never silently truncated
    assert ei.value.code == "GRID_TOO_LARGE"
    huge = {"fast": {"start": 2, "stop": 500, "step": 1}, "slow": {"start": 3, "stop": 1000, "step": 1}}
    with pytest.raises(ResearchError) as ei:
        build_grid(EMA, huge, 1000)         # raw 499 * 998 > 100000
    assert ei.value.code == "GRID_TOO_LARGE"


# ------------------------------------------------------------------ targets (cache / vectorisation)
@pytest.mark.parametrize("seed", [1, 2, 3, 4])
def test_cached_targets_equal_phase2_targets(seed):
    df = rw_frame(700, seed, step=4.0)
    tp = TargetProvider(df.close.to_numpy())
    for fast, slow in [(2, 3), (5, 20), (10, 60), (20, 50), (15, 200)]:
        p = {"fast": fast, "slow": slow}
        assert tp.target("ema_cross", p).tolist() == EMA.target(df, p).tolist()
        # prefix invariance: target on frame[0:e] equals full target sliced to [0:e]
        for e in (100, 333):
            assert TargetProvider(df.close.to_numpy()[:e]).target("ema_cross", p).tolist() == \
                tp.target("ema_cross", p)[:e].tolist()
    for p in [{"period": 14, "oversold": 30.0, "overbought": 70.0, "exit_level": 50.0},
              {"period": 7, "oversold": 20.0, "overbought": 80.0, "exit_level": 55.0},
              {"period": 2, "oversold": 10.0, "overbought": 90.0, "exit_level": 50.0}]:
        assert tp.target("rsi_reversion", p).tolist() == RSI.target(df, p).tolist()
        assert np.abs(tp.target("rsi_reversion", p)).sum() > 0


def test_cached_ema_target_hand_case():
    # same hand case as Phase 2: fast 2, slow 3 on 10,10,10,10,12,14,8,4,2
    tp = TargetProvider([10, 10, 10, 10, 12, 14, 8, 4, 2])
    assert tp.target("ema_cross", {"fast": 2, "slow": 3}).tolist() == [0, 0, 0, 0, 1, 1, -1, -1, -1]
    assert TargetProvider([1, 2, 3, 4, 5, 6]).target("ema_cross", {"fast": 2, "slow": 3}).tolist() == [0] * 6


def test_indicator_cache_reuses_arrays():
    tp = TargetProvider(rw_frame(300).close.to_numpy())
    assert tp.ema(10) is tp.ema(10) and tp.rsi(14) is tp.rsi(14)


# ------------------------------------------------------------------ segments
def flat_arr(n, price=2000.0):
    ts = np.array([T0 + i * H for i in range(n)], dtype=np.int64)
    p = np.full(n, price)
    return Arrays(ts, p.copy(), p.copy(), p.copy(), p.copy())


def test_segment_does_not_enter_mid_signal():
    arr = flat_arr(12)
    tgt = np.array([1] * 12, dtype=np.int8)
    # window [5,10): target[4] = +1 is the initial target -> no transition inside -> no trade
    seg = evaluate_segment(arr, tgt, 5, 10, EngineConfig())
    assert seg.trades == [] and seg.raw["total_trades"] == 0 and seg.raw["bars"] == 5
    # same target from s=0: transition 0 -> +1 at bar 0 -> entry at open of bar 1
    seg0 = evaluate_segment(arr, tgt, 0, 5, EngineConfig())
    assert len(seg0.trades) == 1 and seg0.trades[0]["entry_t"] == T0 + H


def test_segment_transition_inside_window_and_fresh_capital():
    arr = flat_arr(12)
    tgt = np.array([0] * 6 + [1] * 6, dtype=np.int8)
    seg = evaluate_segment(arr, tgt, 5, 11, EngineConfig())
    # transition at abs bar 6 -> entry at open of abs bar 7; closed end_of_data at last bar of window (abs 10)
    t = seg.trades[0]
    assert t["entry_t"] == T0 + 7 * H and t["exit_t"] == T0 + 10 * H and t["exit_reason"] == "end_of_data"
    assert seg.equity[0] == 10000                       # fresh capital at the start of the window
    seg2 = evaluate_segment(arr, tgt, 5, 11, EngineConfig(), capital=5000)
    assert seg2.equity[0] == 5000


def test_segment_uses_prefix_only_truncation_invariance():
    df = rw_frame(400, 5)
    arr = Arrays.from_frame(df)
    p = {"fast": 5, "slow": 20}
    full = TargetProvider(arr.c).target("ema_cross", p)
    e = 300
    pref = TargetProvider(arr.upto(e).c).target("ema_cross", p)
    a = evaluate_segment(arr, full, 150, e, EngineConfig())
    b = evaluate_segment(arr.upto(e), pref, 150, e, EngineConfig())
    assert a.raw == b.raw and a.equity.tolist() == b.equity.tolist()


# ------------------------------------------------------------------ plan / splits
def test_split_indices_and_windows(svc):
    plan = prepare(body(), svc)
    # n = 1000: a = floor(1000*60/100) = 600 ; b = 600 + floor(1000*20/100) = 800
    assert (plan.a, plan.b) == (600, 800)
    plan = prepare(body(split={"train_pct": 70, "validation_pct": 10, "test_pct": 20}), svc)
    assert (plan.a, plan.b) == (700, 800)
    r = run_optimize(prepare(body(), svc))
    s = r["split"]
    assert (s["train"]["start_index"], s["train"]["end_index"]) == (0, 600)
    assert (s["validation"]["start_index"], s["validation"]["end_index"]) == (600, 800)
    assert (s["test"]["start_index"], s["test"]["end_index"], s["test"]["bars"]) == (800, 1000, 200)
    assert s["max_warmup_bars"] == 200
    assert r["dataset"]["bars"] == 1000 and len(r["dataset"]["fingerprint"]) == 16


def test_default_grid_and_request_echo(svc):
    plan = prepare(body(start=T0 + 100 * H), svc)
    assert plan.grid.raw == 100 and len(plan.grid.combos) == 90
    assert plan.estimate == {"combinations": 90, "evaluations": 180}
    assert plan.request["grid"]["fast"] == {"start": 5, "stop": 50, "step": 5}
    assert plan.request["start"] == "2024-01-05T04:00:00Z" and plan.request["split"]["train_pct"] == 60
    assert plan.dataset["bars"] == 900


def test_insufficient_data_rules(tmp_path):
    # n=200 -> validation segment 40 bars (<50)
    with pytest.raises(ResearchError) as ei:
        prepare(body(), make_svc(tmp_path / "a", 200))
    assert ei.value.code == "INSUFFICIENT_DATA"
    # n=300 -> train 180 bars < warm-up 200 + 50
    with pytest.raises(ResearchError) as ei:
        prepare(body(), make_svc(tmp_path / "b", 300))
    assert ei.value.code == "INSUFFICIENT_DATA"
    # smaller grid (warm-up 50) on the same data is fine: 180 >= 50 + 50
    g = {"fast": {"start": 5, "stop": 10, "step": 5}}
    assert prepare(body(grid=g), make_svc(tmp_path / "c", 300)).max_warmup == 50


def test_validation_errors_are_resolved_synchronously(svc):
    cases = [
        (body(split={"train_pct": 60, "validation_pct": 20, "test_pct": 30}), "INVALID_PARAMS"),
        (body(split={"train_pct": 90, "validation_pct": 5, "test_pct": 5}), "INVALID_PARAMS"),
        (body(extra=1), "INVALID_PARAMS"), ({"kind": "optimize"}, "INVALID_PARAMS"), ([1], "INVALID_PARAMS"),
        (body(kind="nope"), "INVALID_PARAMS"), (body(min_trades=0), "INVALID_PARAMS"),
        (body(time_budget_s=601), "INVALID_PARAMS"), (body(finalists=51), "INVALID_PARAMS"),
        (body(strategy_id="x"), "INVALID_STRATEGY"), (body(start=5, end=1), "INVALID_RANGE"),
        (body(max_combinations=10), "GRID_TOO_LARGE"),
        (body(kind="walk_forward", grid={"fast": {"start": 2, "stop": 40, "step": 1},
                                         "slow": {"start": 41, "stop": 170, "step": 1}}, max_combinations=1000),
         "GRID_TOO_LARGE"),  # 5000+ evaluations
        (body(base={"sizing": {"mode": "risk_percent"}}), "INVALID_PARAMS"),
    ]
    for b, code in cases:
        with pytest.raises(ResearchError) as ei:
            prepare(b, svc)
        assert ei.value.code == code, (b, ei.value.message)


# ------------------------------------------------------------------ holdout isolation
def test_holdout_isolation(svc):
    plan = prepare(body(), svc)
    n, b = len(plan.arrays), plan.b
    mut = Arrays(plan.arrays.ts.copy(), plan.arrays.o.copy(), plan.arrays.h.copy(), plan.arrays.l.copy(),
                 plan.arrays.c.copy())
    rng = np.random.RandomState(99)
    for arr in (mut.o, mut.h, mut.l, mut.c):
        arr[b:] = arr[b:] + rng.normal(0, 50, n - b)          # wreck the holdout candles
    r1, r2 = run_optimize(plan), run_optimize(replace(plan, arrays=mut))
    dump = lambda r: json.dumps([r["candidates"], r["selected"], r["split"]["train"], r["split"]["validation"],
                                 r["equity"]["train"], r["equity"]["validation"], r["stability"]["n_trials"],
                                 r["stability"]["spearman_train_validation"]], sort_keys=True)
    assert dump(r1) == dump(r2)
    assert r1["selected"] is not None
    assert r1["comparison"]["test"] != r2["comparison"]["test"]     # only the test evaluation sees the change
    # structural: run_selection only ever receives frame[0:b]
    s1 = run_selection(plan.arrays.upto(b), plan, plan.a, opt_mod.NullContext())
    s2 = run_selection(mut.upto(b), plan, plan.a, opt_mod.NullContext())
    assert s1["selected"] == s2["selected"] and s1["train"] == s2["train"]


# ------------------------------------------------------------------ selection rules (engine replaced by a table)
def fake_raw(sharpe, trades, s, e, arr):
    ts = arr.ts[s:e]
    return {"bars": e - s, "first_t": int(ts[0]), "last_t": int(ts[-1]), "final_equity": 10000 + sharpe * 100,
            "total_return_pct": sharpe, "annual_return_pct": sharpe * 2, "sharpe_ratio": sharpe,
            "max_drawdown_pct": -5.0, "total_trades": trades, "win_rate_pct": 50.0, "profit_factor": 1.5,
            "exposure_pct": 50.0, "stopped_out": False}


def patch_table(monkeypatch, plan, table):
    """table: fast -> (train_sharpe, train_trades, val_sharpe, val_trades). Test segment: sharpe 0.3, 5 trades."""
    def fake(arr, target, s, e, cfg, capital=None):
        fast = fake.current["fast"]  # combination being evaluated (set by the TargetProvider wrapper)
        tr_s, tr_n, va_s, va_n = table[fast]
        sh, n = (tr_s, tr_n) if s == 0 else ((va_s, va_n) if s == plan.a else (0.3, 5))
        return Seg(fake_raw(sh, n, s, e, arr), np.full(e - s, 10000.0), [], arr.ts[s:e], 0, 0, 0)
    fake.current = {}

    class TP(TargetProvider):
        def target(self, sid, params):
            fake.current = params
            return super().target(sid, params)

    monkeypatch.setattr(opt_mod, "evaluate_segment", fake)
    monkeypatch.setattr(opt_mod, "TargetProvider", TP)


def sel_plan(svc, **kw):
    g = {"fast": {"start": 2, "stop": 5, "step": 1}}   # fast 2,3,4,5 ; slow fixed at 50
    return prepare(body(grid=g, **kw), svc)


def fast_of(r):
    return None if r["selected"] is None else r["selected"]["params"]["fast"]


def test_selection_best_validation_among_finalists(svc, monkeypatch):
    plan = sel_plan(svc)
    # fast5 has only 5 train trades (< min 10) -> train-ineligible although its scores are great
    patch_table(monkeypatch, plan, {2: (1.0, 20, 0.5, 5), 3: (1.0, 20, 0.5, 5), 4: (0.9, 20, 0.9, 5),
                                    5: (5.0, 5, 3.0, 9)})
    r = run_optimize(plan)
    c = {x["params"]["fast"]: x for x in r["candidates"]}
    # train tie (fast2, fast3) -> lexicographic: ranks 1, 2 ; fast4 rank 3 ; fast5 ineligible, rank null, last
    assert [c[f]["train_rank"] for f in (2, 3, 4, 5)] == [1, 2, 3, None]
    assert [x["params"]["fast"] for x in r["candidates"]] == [2, 3, 4, 5]
    assert c[5]["train_eligible"] is False and c[5]["finalist"] is False
    assert fast_of(r) == 4 and r["selected"]["train_rank"] == 3 and c[4]["selected"] is True
    # validation required trades = max(1, ceil(10*200/600)) = 4 -> all val trades 5 are eligible
    assert all(c[f]["validation_eligible"] for f in (2, 3, 4))
    assert r["comparison"]["test"]["sharpe_ratio"] == 0.3 and r["equity"]["test"] is not None
    # neighbour stability: fast4 train 0.9 ; neighbours fast3 (1.0, eligible) and fast5 (ineligible, excluded)
    assert r["stability"]["neighbor_stability"] == A(1.0 / 0.9, abs=1e-3)
    assert r["stability"]["n_trials"] == 4 and r["stability"]["spearman_train_validation"] is None  # < 5 pairs
    assert r["stability"]["pct_profitable_train"] == 100.0
    assert r["degradation"]["sharpe_test_minus_train"] == A(0.3 - 0.9) and r["degradation"]["sharpe_retention_test"] == A(0.333, abs=1e-3)


def test_selection_ties_prefer_train_then_lexicographic(svc, monkeypatch):
    plan = sel_plan(svc)
    patch_table(monkeypatch, plan, {2: (1.0, 20, 0.7, 5), 3: (1.2, 20, 0.7, 5), 4: (0.5, 20, 0.7, 5),
                                    5: (0.4, 20, 0.7, 5)})
    assert fast_of(run_optimize(plan)) == 3                 # validation tie -> higher train score
    patch_table(monkeypatch, plan, {2: (1.0, 20, 0.7, 5), 3: (1.0, 20, 0.7, 5), 4: (0.5, 20, 0.7, 5),
                                    5: (0.4, 20, 0.7, 5)})
    assert fast_of(run_optimize(plan)) == 2                 # full tie -> earlier lexicographic position


def test_validation_min_trades_scaling(svc, monkeypatch):
    plan = sel_plan(svc)
    # required = ceil(10 * 200 / 600) = 4: fast2 has 3 val trades -> ineligible despite best validation score
    patch_table(monkeypatch, plan, {2: (1.0, 20, 2.0, 3), 3: (0.9, 20, 0.5, 4), 4: (0.8, 20, 0.4, 4),
                                    5: (0.7, 20, 0.3, 4)})
    r = run_optimize(plan)
    c = {x["params"]["fast"]: x for x in r["candidates"]}
    assert c[2]["validation_eligible"] is False and c[3]["validation_eligible"] is True
    assert fast_of(r) == 3
    assert opt_mod.required_validation_trades(10, 200, 600) == 4
    assert opt_mod.required_validation_trades(1, 10, 600) == 1


def test_selected_null_when_no_finalist_validates(svc, monkeypatch):
    plan = sel_plan(svc, finalists=1)
    # only the top train candidate (fast2) is a finalist and it fails validation (3 trades < 4)
    patch_table(monkeypatch, plan, {2: (1.0, 20, 2.0, 3), 3: (0.9, 20, 0.5, 9), 4: (0.8, 20, 0.4, 9),
                                    5: (0.7, 20, 0.3, 9)})
    r = run_optimize(plan)
    assert r["selected"] is None and r["comparison"]["test"] is None and r["equity"]["test"] is None
    assert r["degradation"]["sharpe_test_minus_train"] is None and r["degradation"]["sharpe_retention_test"] is None
    assert r["stability"]["neighbor_stability"] is None and r["stability"]["selected_train_rank"] is None
    assert any("NOT run" in w for w in r["warnings"])
    assert sum(x["finalist"] for x in r["candidates"]) == 1 and not any(x["selected"] for x in r["candidates"])


def test_objectives(svc, monkeypatch):
    from goldquant.research.segments import score
    raw = fake_raw(1.5, 20, 0, 10, flat_arr(10))
    raw.update(total_return_pct=30.0, max_drawdown_pct=-12.0, profit_factor=2.0)
    assert score(raw, "sharpe") == 1.5 and score(raw, "total_return") == 30.0 and score(raw, "profit_factor") == 2.0
    assert score(raw, "return_over_drawdown") == A(2.5)
    raw["max_drawdown_pct"] = -0.2                      # denominator floors at 1
    assert score(raw, "return_over_drawdown") == A(30.0)
    raw["profit_factor"] = None
    assert score(raw, "profit_factor") is None


# ------------------------------------------------------------------ stability formulas
def test_spearman_hand_cases():
    assert spearman([1, 2, 3, 4, 5], [10, 20, 30, 40, 50]) == A(1.0)
    assert spearman([1, 2, 3, 4, 5], [5, 4, 3, 2, 1]) == A(-1.0)
    # d = [-1,1,-1,1,0] -> sum d^2 = 4 -> rho = 1 - 6*4/(5*24) = 0.8
    assert spearman([1, 2, 3, 4, 5], [2, 1, 4, 3, 5]) == A(0.8)
    # ties: ranks [1,2.5,2.5,4,5] vs [1..5] -> 9.5 / sqrt(9.5*10) = 0.974679
    assert spearman([1, 2, 2, 3, 4], [1, 2, 3, 4, 5]) == A(0.974679, abs=1e-5)
    assert spearman([1, 2, 3, 4], [1, 2, 3, 4]) is None           # fewer than 5 pairs
    assert spearman([1, 1, 1, 1, 1], [1, 2, 3, 4, 5]) is None     # constant series


def test_neighbor_stability_hand_cases():
    idx = [(0,), (1,), (2,)]
    # selected middle (score 2): neighbours 1 and 3 -> mean 2 -> 1.0
    assert neighbor_stability(1, idx, [1.0, 2.0, 3.0], [True] * 3) == A(1.0)
    # selected end (score 3): only neighbour is 2 -> 2/3
    assert neighbor_stability(2, idx, [1.0, 2.0, 3.0], [True] * 3) == A(2 / 3)
    # ineligible neighbour excluded
    assert neighbor_stability(1, idx, [1.0, 2.0, 3.0], [False, True, True]) == A(1.5)
    assert neighbor_stability(1, idx, [1.0, 2.0, 3.0], [False, True, False]) is None   # no neighbours
    assert neighbor_stability(1, idx, [1.0, -2.0, 3.0], [True] * 3) is None            # own score <= 0
    # 2-D: only +-1 step in exactly one parameter counts (diagonal does not)
    idx2 = [(0, 0), (0, 1), (1, 0), (1, 1)]
    assert neighbor_stability(0, idx2, [2.0, 1.0, 3.0, 100.0], [True] * 4) == A(2.0 / 2.0)  # (1+3)/2 / 2


def test_degradation_hand_case():
    tr = {"sharpe_ratio": 1.0, "annual_return_pct": 10.0, "max_drawdown_pct": -10.0}
    va = {"sharpe_ratio": 0.5, "annual_return_pct": 4.0, "max_drawdown_pct": -8.0}
    te = {"sharpe_ratio": 0.25, "annual_return_pct": 2.0, "max_drawdown_pct": -14.0}
    d = degradation(tr, va, te)
    assert d == {"sharpe_val_minus_train": A(-0.5), "sharpe_test_minus_train": A(-0.75),
                 "annual_return_val_minus_train": A(-6.0), "annual_return_test_minus_train": A(-8.0),
                 "max_dd_test_minus_train": A(-4.0), "sharpe_retention_test": A(0.25)}
    assert degradation({**tr, "sharpe_ratio": -0.2}, va, te)["sharpe_retention_test"] is None
    assert degradation(tr, va, None)["sharpe_test_minus_train"] is None


# ------------------------------------------------------------------ walk-forward
def test_fold_windows_rolling_and_expanding():
    # h=1000, k=5, initial 50%: T = floor(1000*50/(100*5)) = 100 ; W = 1000 - 500 = 500
    W, T, rolling = fold_windows(1000, 5, "rolling", 50)
    assert (W, T) == (500, 100)
    assert rolling == [(0, 500, 500, 600), (100, 600, 600, 700), (200, 700, 700, 800),
                       (300, 800, 800, 900), (400, 900, 900, 1000)]
    _, _, expanding = fold_windows(1000, 5, "expanding", 50)
    assert expanding == [(0, 500, 500, 600), (0, 600, 600, 700), (0, 700, 700, 800), (0, 800, 800, 900),
                         (0, 900, 900, 1000)]
    # odd sizes: h=1003, k=4, 30% test share -> T = floor(1003*70/400) = 175, W = 303
    W, T, w = fold_windows(1003, 4, "rolling", 30)
    assert (W, T) == (303, 175) and w[-1][3] == 1003
    for mode in ("rolling", "expanding"):
        _, _, ws = fold_windows(1003, 4, mode, 30)
        for i, (ts_, te_, ss, se) in enumerate(ws):
            assert te_ == ss and ts_ < te_ <= ss < se
            if i:
                assert ws[i - 1][3] == ss                       # contiguous, non-overlapping tests


def wf_body(**kw):
    kw.setdefault("min_trades", 1)
    return body(kind="walk_forward", grid={"fast": {"start": 5, "stop": 15, "step": 5}, "slow": {"start": 20, "stop": 40, "step": 20}}, **kw)


@pytest.mark.parametrize("mode", ["rolling", "expanding"])
def test_walk_forward_structure_and_stitching(svc, mode):
    plan = prepare(wf_body(walk_forward={"mode": mode, "folds": 4, "initial_train_pct": 50}), svc)
    r = run_walk_forward(plan)
    n, h = 1000, 800                                            # test_pct 20 -> holdout [800, 1000)
    assert (r["region"]["end_index"], r["holdout"]["start_index"], r["holdout"]["end_index"]) == (h, h, n)
    # T = 800*50 // (100*4) = 100, W = 400
    assert r["config"]["test_window_bars"] == 100 and r["config"]["initial_train_bars"] == 400
    folds = r["folds"]
    assert [f["index"] for f in folds] == [0, 1, 2, 3]
    for i, f in enumerate(folds):
        assert f["train"]["end_index"] == f["test"]["start_index"] == 400 + 100 * i
        assert f["test"]["end_index"] <= h
        assert f["train"]["start_index"] == (0 if mode == "expanding" else 100 * i)
        if i:
            assert f["start_equity"] == folds[i - 1]["end_equity"]
    assert folds[0]["start_equity"] == 10000.0
    eq = r["oos"]["equity"]
    assert len(eq) == 400 and [p["t"] for p in eq] == [T0 + (400 + k) * H for k in range(400)]
    assert eq[-1]["equity"] == folds[-1]["end_equity"] == r["oos"]["metrics"]["final_equity"]
    assert r["oos"]["metrics"]["bars"] == 400 and r["aggregate"]["total_folds"] == 4
    json.dumps(r, allow_nan=False)


def test_walk_forward_skipped_fold_carries_equity(svc):
    r = run_walk_forward(prepare(wf_body(min_trades=1000), svc))
    assert all(f["skipped"] for f in r["folds"])
    assert all(f["selected_params"] is None and f["test_metrics"] is None for f in r["folds"])
    assert all(p["equity"] == 10000.0 for p in r["oos"]["equity"])
    assert len(r["warnings"]) == 5 and r["aggregate"]["profitable_folds"] == 0
    assert r["aggregate"]["walk_forward_efficiency"] is None and r["aggregate"]["distinct_param_sets"] == 0


def test_walk_forward_holdout_untouched(svc):
    plan = prepare(wf_body(), svc)
    mut = Arrays(*(a.copy() for a in (plan.arrays.ts, plan.arrays.o, plan.arrays.h, plan.arrays.l, plan.arrays.c)))
    for arr in (mut.o, mut.h, mut.l, mut.c):
        arr[plan.h:] += 500.0
    a, b = run_walk_forward(plan), run_walk_forward(replace(plan, arrays=mut))
    strip = lambda r: json.dumps({k: v for k, v in r.items() if k not in ("dataset", "holdout")}, sort_keys=True)
    assert strip(a) == strip(b)


# ------------------------------------------------------------------ determinism
def test_determinism(svc):
    p1, p2 = prepare(body(), svc), prepare(body(), svc)
    assert json.dumps(run_optimize(p1), sort_keys=True) == json.dumps(run_optimize(p2), sort_keys=True)
    w1, w2 = prepare(wf_body(), svc), prepare(wf_body(), svc)
    assert json.dumps(run_walk_forward(w1), sort_keys=True) == json.dumps(run_walk_forward(w2), sort_keys=True)


def test_optimize_real_engine_invariants(svc):
    r = run_optimize(prepare(body(), svc))
    c = r["candidates"]
    assert len(c) == 90 and r["grid"]["valid_combinations"] == 90 and r["grid"]["invalid_skipped"] == 10
    ranks = [x["train_rank"] for x in c if x["train_rank"] is not None]
    assert ranks == list(range(1, len(ranks) + 1))
    scores = [x["train_score"] for x in c if x["train_rank"] is not None]
    assert scores == sorted(scores, reverse=True)
    assert all(x["train_rank"] is None for x in c[len(ranks):])
    assert sum(x["finalist"] for x in c) == min(10, len(ranks))
    assert all(x["finalist"] for x in c[:min(10, len(ranks))])
    assert len(r["equity"]["train"]) == 600 and len(r["equity"]["validation"]) == 200
    json.dumps(r, allow_nan=False)


# ---- Lead additions (Phase 3 review) ----

def test_window_reports_underlying_change_benchmark():
    # FIXTURE arrays: open of bar 1 = 100, close of bar 3 = 110 -> +10%
    import numpy as np
    from goldquant.research.segments import Arrays, window
    arr = Arrays(np.arange(5) * 3600, np.array([90, 100, 104, 106, 120.0]), np.array([91, 101, 105, 111, 121.0]),
                 np.array([89, 99, 103, 105, 119.0]), np.array([90, 102, 105, 110, 120.0]))
    w = window(arr, 1, 4)
    assert w["underlying_change_pct"] == 10.0 and w["bars"] == 3
