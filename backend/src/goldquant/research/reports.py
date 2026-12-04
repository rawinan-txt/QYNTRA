"""Research reports generated on demand from saved research results (docs/REPORTS.md, API contract v1.5).

Every number in a report is read from the saved result file (``data/research/rj_*.json``). Nothing is recomputed,
re-run or estimated. Findings are factual restatements of those numbers. Conclusions use fixed, cautious templates.
"""
from __future__ import annotations

import html
import json
import re
from datetime import datetime, timezone
from pathlib import Path

from ..backtest.strategies import STRATEGIES
from .errors import ResearchError

OBJECTIVES = {"sharpe": "Sharpe ratio", "total_return": "total return", "profit_factor": "profit factor",
              "return_over_drawdown": "return / max drawdown"}
ID_RE = re.compile(r"^rj_[0-9a-f]{8}$")
MAX_POINTS = 600

LIMITATIONS = [
    "One instrument (XAU/USD) and one historical path. 2023-2026 was a strong gold uptrend, so the market regime "
    "dominates most results.",
    "BID-only history with a constant modelled spread. Fixed slippage, no swap or financing, no liquidity limits.",
    "Grid search over a small parameter space. The best of many trials is biased upward (multiple testing). No deflated "
    "Sharpe or probability-of-backtest-overfitting statistic is computed.",
    "Each segment restarts with fresh capital, so segment results are not one continuous account.",
    "Historical simulation only. Nothing here is a forecast, a trading signal or investment advice.",
]


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ---------------------------------------------------------------- storage
class ReportStore:
    def __init__(self, results_dir: Path | None):
        self.dir = results_dir

    def _files(self) -> list[Path]:
        if self.dir is None or not self.dir.is_dir():
            return []
        return [p for p in self.dir.glob("rj_*.json") if ID_RE.match(p.stem)]

    @staticmethod
    def _read(path: Path) -> dict | None:
        try:
            d = json.loads(path.read_text(encoding="utf-8"))
            r = d["result"]
            if r["kind"] not in ("optimize", "walk_forward") or not isinstance(d.get("request"), dict):
                return None
            return d
        except Exception:
            return None

    def load(self, rid: str) -> dict:
        if not ID_RE.match(rid or "") or self.dir is None:
            raise ResearchError("REPORT_NOT_FOUND", f"Report '{rid}' was not found")
        d = self._read(self.dir / f"{rid}.json")
        if d is None:
            raise ResearchError("REPORT_NOT_FOUND", f"Report '{rid}' was not found")
        return d

    def list(self) -> list[dict]:
        out = []
        for p in self._files():
            d = self._read(p)
            if d is not None:
                try:
                    out.append(summary(d))
                except Exception:
                    continue
        return sorted(out, key=lambda s: (s["created_at"] or "", s["id"]), reverse=True)


# ---------------------------------------------------------------- JSON views
def summary(d: dict) -> dict:
    r, q = d["result"], d["request"]
    ds = r["dataset"]
    head = {"params": None, "test_sharpe": None, "test_return_pct": None, "holdout_reuse_count": None,
            "profitable_folds": None, "total_folds": None, "mean_test_sharpe": None}
    if r["kind"] == "optimize":
        t = r["comparison"]["test"]
        head.update(params=r["selected"]["params"], test_sharpe=t["sharpe_ratio"], test_return_pct=t["total_return_pct"],
                    holdout_reuse_count=r.get("holdout_reuse_count"))
    else:
        a = r["aggregate"]
        sets = {json.dumps(f["selected_params"], sort_keys=True) for f in r["folds"] if f.get("selected_params")}
        head.update(params=r["folds"][0]["selected_params"] if len(sets) == 1 else None,
                    profitable_folds=a["profitable_folds"], total_folds=a["total_folds"],
                    mean_test_sharpe=a["mean_test_sharpe"])
    return {"id": d["id"], "kind": r["kind"], "created_at": d.get("created_at"), "symbol": ds["symbol"],
            "timeframe": ds["timeframe"], "strategy_id": q.get("strategy_id"), "objective": r.get("objective"),
            "data_first": ds["first"], "data_last": ds["last"], "headline": head, "warnings": len(r.get("warnings") or [])}


def as_job(d: dict) -> dict:
    return {"id": d["id"], "kind": d["result"]["kind"], "status": "completed", "created_at": d.get("created_at"),
            "started_at": None, "finished_at": None,
            "progress": {"phase": "done", "done": 0, "total": 0, "elapsed_s": 0.0},
            "estimate": None, "request": d["request"], "error": None, "result": d["result"]}


# ---------------------------------------------------------------- formatting
def _f(v, nd=2, suffix="", sign=False) -> str:
    if v is None:
        return "n/a"
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, int) and not suffix and not sign:
        return f"{v:,}"
    return f"{v:+,.{nd}f}{suffix}" if sign else f"{v:,.{nd}f}{suffix}"


def _params(p: dict | None) -> str:
    return ", ".join(f"{k}={v:g}" if isinstance(v, (int, float)) else f"{k}={v}" for k, v in (p or {}).items()) or "n/a"


def _period(seg: dict) -> str:
    return f"{seg['first'][:10]} to {seg['last'][:10]}"


METRIC_ROWS = [("Total return", "total_return_pct", 2, "%"), ("Annualised return", "annual_return_pct", 2, "%"),
               ("Sharpe ratio", "sharpe_ratio", 3, ""), ("Max drawdown", "max_drawdown_pct", 2, "%"),
               ("Trades", "total_trades", 0, ""), ("Win rate", "win_rate_pct", 2, "%"),
               ("Profit factor", "profit_factor", 3, ""), ("Exposure", "exposure_pct", 2, "%"),
               ("Final equity (USD)", "final_equity", 2, ""), ("Stopped out", "stopped_out", 0, "")]


# ---------------------------------------------------------------- report model
def build(d: dict) -> dict:
    """Format-independent report model: a list of sections made of paragraphs, bullet lists, tables and charts."""
    r, q = d["result"], d["request"]
    ds, kind = r["dataset"], r["kind"]
    strat = STRATEGIES.get(q.get("strategy_id"))
    sname = strat.name if strat else q.get("strategy_id", "unknown")
    tf = ds["timeframe"]
    obj = OBJECTIVES.get(r.get("objective"), r.get("objective"))
    S: list[dict] = []

    def sec(title, *blocks):
        S.append({"title": title, "blocks": [b for b in blocks if b]})

    P = lambda text: {"type": "p", "text": text}                      # noqa: E731
    L = lambda items: {"type": "list", "items": list(items)}          # noqa: E731
    T = lambda head, rows: {"type": "table", "head": head, "rows": rows}  # noqa: E731

    # 1. question
    if kind == "optimize":
        q_text = (f"If the {sname} parameters are chosen by {obj} on the earliest {r['split']['train']['bars']:,} "
                  f"{tf} candles, how do the chosen parameters behave on the later validation and untouched test "
                  "segments, and how much of the in-sample result survives?")
    else:
        c = r["config"]
        q_text = (f"If the {sname} parameters are re-selected by {obj} on a {c['mode']} training window and then "
                  f"applied to the next unseen window ({c['folds']} folds, holdout excluded), how consistent is the "
                  "out-of-sample performance?")
    sec("Research question", P(q_text))

    # 2. dataset
    sec("Dataset provenance and coverage", T(["Field", "Value"], [
        ["Instrument", f"{ds['symbol']} (price side: {ds['price_side'].upper()})"],
        ["Timeframe", tf], ["Provider", f"{ds['provider']} free historical feed (stored locally, not redistributed)"],
        ["Coverage", f"{ds['first']} to {ds['last']}"], ["Candles", _f(ds["bars"])],
        ["Data retrieved", ds["retrieved_at"]], ["Data fingerprint", ds["fingerprint"]],
        ["Code version", ds.get("code_version", "n/a")], ["Experiment id", d["id"]],
        ["Experiment run at", d.get("created_at") or "n/a"]]))

    # 3. strategy & parameters
    grid = r["grid"]
    grid_rows = [[k, ", ".join(f"{v:g}" for v in grid["values"][k])] for k in grid["params"]]
    sec("Strategy definition",
        P(f"{sname}: {strat.description}" if strat else f"Strategy id {q.get('strategy_id')}."),
        L([f"Constraint: {c}" for c in strat.constraints]) if strat and strat.constraints else None)
    base = q.get("base") or {}
    sz, co = base.get("sizing") or {}, base.get("costs") or {}
    sec("Parameters", T(["Parameter", "Values searched"], grid_rows),
        P(f"{_f(grid['raw_combinations'])} raw combinations, {_f(grid['valid_combinations'])} valid "
          f"({_f(grid['invalid_skipped'])} skipped by constraints). Objective: {obj}; minimum trades: "
          f"{q.get('min_trades', 'n/a')}."),
        T(["Setting", "Value"], [["Direction", base.get("direction", "n/a")],
                                 ["Initial capital (USD)", _f(base.get("initial_capital"))],
                                 ["Sizing", f"{sz.get('mode', 'n/a')} (lots {sz.get('lots', 'n/a')}, max leverage "
                                            f"{sz.get('max_leverage', 'n/a')}x)"],
                                 ["Spread / slippage (USD/oz)", f"{co.get('spread', 'n/a')} / {co.get('slippage', 'n/a')}"],
                                 ["Commission (USD/lot/side)", str(co.get("commission_per_lot", "n/a"))]]))

    # 4. periods
    if kind == "optimize":
        sp = r["split"]
        rows = [[n.capitalize(), _period(sp[n]), _f(sp[n]["bars"]), _f(sp[n]["underlying_change_pct"], 2, "%", True)]
                for n in ("train", "validation", "test")]
        sec("Train / validation / test periods", T(["Segment", "Period (UTC)", "Candles", "Underlying change"], rows),
            P(f"Chronological split {q['split']['train_pct']}/{q['split']['validation_pct']}/{q['split']['test_pct']}. "
              f"Strategy warm-up may use up to {sp.get('max_warmup_bars', 'n/a')} earlier candles; each segment starts "
              "flat with fresh capital."))
    else:
        rows = [["Walk-forward region", _period(r["region"]), _f(r["region"]["bars"]),
                 _f(r["region"]["underlying_change_pct"], 2, "%", True)],
                ["Holdout (excluded)", _period(r["holdout"]), _f(r["holdout"]["bars"]),
                 _f(r["holdout"]["underlying_change_pct"], 2, "%", True)]]
        rows += [[f"Fold {f['index'] + 1} test", _period(f["test"]), _f(f["test"]["bars"]),
                  _f(f["test"]["underlying_change_pct"], 2, "%", True)] for f in r["folds"]]
        c = r["config"]
        sec("Train / test periods", T(["Segment", "Period (UTC)", "Candles", "Underlying change"], rows),
            P(f"{c['mode'].capitalize()} walk-forward, {c['folds']} folds, initial train {_f(c['initial_train_bars'])} "
              f"candles, test window {_f(c['test_window_bars'])} candles. The holdout is never used."))

    # 5. assumptions
    sec("Backtesting assumptions", L(r.get("assumptions") or []))

    # 6. metrics + charts
    if kind == "optimize":
        cmp_ = r["comparison"]
        rows = [[lab] + [_f(cmp_[s][k], nd, suf) for s in ("train", "validation", "test")] for lab, k, nd, suf in METRIC_ROWS]
        top = sorted(r["candidates"], key=lambda c: (c.get("train_rank") or 10**9))[:10]
        cand_rows = [[str(c.get("train_rank")), _params(c["params"]), _f(c.get("train_score"), 3),
                      _f(c.get("validation_score"), 3), "yes" if c.get("finalist") else "",
                      "selected" if c.get("selected") else ""] for c in top]
        charts = [{"type": "chart", "title": f"Equity: {n} segment (selected parameters)",
                   "series": [(n, r["equity"][n])]} for n in ("train", "validation", "test") if r["equity"].get(n)]
        sec("Performance metrics",
            P(f"Selected parameters: {_params(r['selected']['params'])} (rank {r['selected'].get('train_rank')} on "
              "train, chosen among the finalists on validation, then evaluated once on test)."),
            T(["Metric", "Train", "Validation", "Test"], rows), *charts,
            T(["Train rank", "Parameters", "Train score", "Validation score", "Finalist", ""], cand_rows))
        bench = [[s.capitalize(), _f(cmp_[s]["total_return_pct"], 2, "%", True),
                  _f(r["split"][s]["underlying_change_pct"], 2, "%", True)]
                 for s in ("train", "validation", "test")]
    else:
        m = r["oos"]["metrics"]
        fold_rows = [[str(f["index"] + 1), _period(f["train"]), _period(f["test"]), _params(f.get("selected_params")),
                      _f((f.get("train_metrics") or {}).get("sharpe_ratio"), 3),
                      _f((f.get("test_metrics") or {}).get("sharpe_ratio"), 3),
                      _f((f.get("test_metrics") or {}).get("total_return_pct"), 2, "%", True),
                      "skipped" if f.get("skipped") else ""] for f in r["folds"]]
        sec("Performance metrics",
            T(["Metric", "Stitched out-of-sample"], [[lab, _f(m.get(k), nd, suf)] for lab, k, nd, suf in METRIC_ROWS]),
            {"type": "chart", "title": "Stitched out-of-sample equity (all test windows)",
             "series": [("out-of-sample", r["oos"]["equity"])]},
            T(["Fold", "Train period", "Test period", "Selected", "Train Sharpe", "Test Sharpe", "Test return", ""],
              fold_rows))
        bench = [[f"Fold {f['index'] + 1}", _f((f.get("test_metrics") or {}).get("total_return_pct"), 2, "%", True),
                  _f(f["test"]["underlying_change_pct"], 2, "%", True)] for f in r["folds"]]
    sec("Benchmark comparison",
        P("Benchmark = the underlying's own price change over the same segment (BID, buy-and-hold, no costs). It is a "
          "price change, not a sized strategy (the strategy trades a fixed size with leverage and can be long or short), so the "
          "two columns are context, not a like-for-like excess return."),
        T(["Segment", "Strategy return", "Underlying change"], bench))

    # 7. overfitting & stability
    if kind == "optimize":
        dg, st = r["degradation"], r["stability"]
        facts = [f"Sharpe test minus train: {_f(dg.get('sharpe_test_minus_train'), 3, '', True)}; validation minus "
                 f"train: {_f(dg.get('sharpe_val_minus_train'), 3, '', True)}; test Sharpe retention: "
                 f"{_f(dg.get('sharpe_retention_test'), 3)}.",
                 f"Annualised return test minus train: {_f(dg.get('annual_return_test_minus_train'), 2, ' pp', True)}; "
                 f"max drawdown test minus train: {_f(dg.get('max_dd_test_minus_train'), 2, ' pp', True)}.",
                 f"Spearman rank correlation of train vs validation scores across {_f(st.get('n_trials'))} trials: "
                 f"{_f(st.get('spearman_train_validation'), 3)}.",
                 f"Parameter sets profitable in-sample: {_f(st.get('pct_profitable_train'), 1, '%')}; on validation: "
                 f"{_f(st.get('pct_profitable_validation'), 1, '%')}.",
                 f"Neighbour stability around the selected parameters: {_f(st.get('neighbor_stability'), 3)}.",
                 f"Holdout looks before this run (same data and split, same server process): "
                 f"{_f(r.get('holdout_reuse_count'))}."]
    else:
        a = r["aggregate"]
        facts = [f"Profitable test folds: {a['profitable_folds']} of {a['total_folds']}.",
                 f"Mean train Sharpe {_f(a.get('mean_train_sharpe'), 3)} vs mean test Sharpe "
                 f"{_f(a.get('mean_test_sharpe'), 3)}; walk-forward efficiency {_f(a.get('walk_forward_efficiency'), 3)}.",
                 f"Distinct parameter sets chosen across folds: {a.get('distinct_param_sets')} "
                 f"(ranges: {'; '.join(f'{k} {v['min']:g}-{v['max']:g}' for k, v in (a.get('param_ranges') or {}).items()) or 'n/a'})."]
    warns = r.get("warnings") or []
    sec("Overfitting and stability findings", L(facts),
        P("Warnings raised by the research engine:") if warns else P("The research engine raised no warnings."),
        L(warns) if warns else None)

    # 8. limitations & conclusions
    sec("Limitations", L(LIMITATIONS))
    if kind == "optimize":
        t, sp = r["comparison"]["test"], r["split"]["test"]
        concl = [f"On the untouched test segment ({_period(sp)}), the selected parameters returned "
                 f"{_f(t['total_return_pct'], 2, '%', True)} with Sharpe {_f(t['sharpe_ratio'], 3)} and max drawdown "
                 f"{_f(t['max_drawdown_pct'], 2, '%')}, while the underlying moved "
                 f"{_f(sp['underlying_change_pct'], 2, '%', True)}."]
        if (r.get("holdout_reuse_count") or 0) > 0:
            concl.append("The test segment had already been evaluated by earlier experiments, so this test result "
                         "is optimistic and is not a clean out-of-sample estimate.")
    else:
        a = r["aggregate"]
        concl = [f"{a['profitable_folds']} of {a['total_folds']} out-of-sample windows were profitable; the stitched "
                 f"out-of-sample return was {_f(r['oos']['metrics'].get('total_return_pct'), 2, '%', True)} "
                 f"(Sharpe {_f(r['oos']['metrics'].get('sharpe_ratio'), 3)}). The walk-forward region's underlying "
                 f"moved {_f(r['region']['underlying_change_pct'], 2, '%', True)}."]
    concl.append("These are descriptions of one historical path under the stated assumptions. They do not show that the "
                 "strategy is profitable or reliable, and they are not a forecast or investment advice.")
    sec("Conclusions", L(concl))

    title = f"{sname} on {ds['symbol']} {tf}: {'optimization & overfitting' if kind == 'optimize' else 'walk-forward'} report"
    return {"title": title, "id": d["id"], "kind": kind, "generated_at": _now(), "sections": S}


# ---------------------------------------------------------------- renderers
DISCLAIMER = ("Personal, non-commercial historical research (GoldQuant Lab). Simulated results on historical data only; "
              "not investment advice. No live prices, no real trading. Market data is not included or redistributed.")


def _md_cell(s: str) -> str:
    return str(s).replace("|", "\\|").replace("\n", " ")


def render_markdown(d: dict) -> str:
    m = build(d)
    out = [f"# {m['title']}", "", f"> {DISCLAIMER}", "",
           f"Report for experiment `{m['id']}` · generated {m['generated_at']} from the saved result file.", ""]
    for i, s in enumerate(m["sections"], 1):
        out += [f"## {i}. {s['title']}", ""]
        for b in s["blocks"]:
            if b["type"] == "p":
                out += [b["text"], ""]
            elif b["type"] == "list":
                out += [f"- {x}" for x in b["items"]] + [""]
            elif b["type"] == "table":
                out += ["| " + " | ".join(_md_cell(h) for h in b["head"]) + " |",
                        "|" + "|".join("---" for _ in b["head"]) + "|"]
                out += ["| " + " | ".join(_md_cell(c) for c in row) + " |" for row in b["rows"]] + [""]
            elif b["type"] == "chart":
                pts = b["series"][0][1]
                out += [f"*Chart omitted in Markdown: {b['title']} ({len(pts):,} points, "
                        f"{_f(pts[0]['equity'])} → {_f(pts[-1]['equity'])} USD). See the HTML report.*", ""]
    return "\n".join(out)


def _svg(series, w=760, h=220) -> str:
    pts = series[0][1]
    if len(pts) < 2:
        return ""
    step = max(1, len(pts) // MAX_POINTS)
    sub = pts[::step] + ([pts[-1]] if (len(pts) - 1) % step else [])
    t0, t1 = sub[0]["t"], sub[-1]["t"]
    ys = [p["equity"] for p in sub]
    lo, hi = min(ys), max(ys)
    pad = (hi - lo) * 0.05 or 1.0
    lo, hi = lo - pad, hi + pad
    L, R, T, B = 64, 10, 10, 24
    X = lambda t: L + (t - t0) / ((t1 - t0) or 1) * (w - L - R)   # noqa: E731
    Y = lambda v: T + (hi - v) / (hi - lo) * (h - T - B)           # noqa: E731
    line = " ".join(f"{X(p['t']):.1f},{Y(p['equity']):.1f}" for p in sub)
    base = sub[0]["equity"]
    grid = "".join(f'<line x1="{L}" x2="{w - R}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" class="g"/>'
                   f'<text x="{L - 6}" y="{Y(v) + 4:.1f}" text-anchor="end">{v:,.0f}</text>'
                   for v in (lo + (hi - lo) * k / 4 for k in range(5)))
    d0 = datetime.fromtimestamp(t0, timezone.utc).strftime("%Y-%m-%d")
    d1 = datetime.fromtimestamp(t1, timezone.utc).strftime("%Y-%m-%d")
    base_line = (f'<line x1="{L}" x2="{w - R}" y1="{Y(base):.1f}" y2="{Y(base):.1f}" class="b"/>'
                 if lo <= base <= hi else "")
    return (f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="equity curve from {d0} to {d1}">{grid}{base_line}'
            f'<polyline points="{line}" class="l"/>'
            f'<text x="{L}" y="{h - 6}">{d0}</text><text x="{w - R}" y="{h - 6}" text-anchor="end">{d1}</text></svg>')


CSS = """
:root{--bg:#0b0d10;--panel:#12151a;--line:#262b33;--text:#e6e8eb;--mute:#9aa3ad;--gold:#d4a72c}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);
font:14px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:900px;margin:0 auto;padding:32px 24px 64px}
h1{font-size:24px;margin:0 0 8px;color:var(--gold)}h2{font-size:17px;margin:32px 0 10px;
border-bottom:1px solid var(--line);padding-bottom:6px}
.meta{color:var(--mute);font-size:12px}.warn{border:1px solid #6b5416;background:#1d1708;color:#e9cf7a;
padding:10px 12px;border-radius:6px;font-size:13px;margin:16px 0}
table{border-collapse:collapse;width:100%;margin:10px 0;font-variant-numeric:tabular-nums;font-size:13px}
th,td{border:1px solid var(--line);padding:5px 8px;text-align:left;vertical-align:top}
th{background:var(--panel);color:var(--mute);font-weight:600}
figure{margin:14px 0;background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:10px}
figcaption{color:var(--mute);font-size:12px;margin-bottom:4px}
svg{width:100%;height:auto;display:block}svg text{fill:var(--mute);font-size:11px}
svg .g{stroke:var(--line);stroke-width:1}svg .b{stroke:var(--mute);stroke-dasharray:4 4;stroke-width:1}
svg .l{fill:none;stroke:var(--gold);stroke-width:1.6}
.tip{color:var(--mute);font-size:12px}
@media print{:root{--bg:#fff;--panel:#f3f4f6;--line:#cfd4da;--text:#111;--mute:#555;--gold:#7a5a00}
.tip{display:none}main{padding:0;max-width:none}h2{break-after:avoid}table,figure{break-inside:avoid}
.warn{background:#fff8e1;color:#5c4400;border-color:#c9a227}}
"""


def render_html(d: dict) -> str:
    m = build(d)
    e = html.escape
    body = [f"<h1>{e(m['title'])}</h1>",
            f'<p class="meta">Experiment <code>{e(m["id"])}</code> · report generated {e(m["generated_at"])} from the '
            "saved result file</p>",
            f'<div class="warn">{e(DISCLAIMER)}</div>',
            '<p class="tip">To save as PDF: use your browser\'s Print command and choose "Save as PDF".</p>']
    for i, s in enumerate(m["sections"], 1):
        body.append(f"<section><h2>{i}. {e(s['title'])}</h2>")
        for b in s["blocks"]:
            if b["type"] == "p":
                body.append(f"<p>{e(b['text'])}</p>")
            elif b["type"] == "list":
                body.append("<ul>" + "".join(f"<li>{e(x)}</li>" for x in b["items"]) + "</ul>")
            elif b["type"] == "table":
                body.append("<table><thead><tr>" + "".join(f"<th>{e(h)}</th>" for h in b["head"]) + "</tr></thead><tbody>"
                            + "".join("<tr>" + "".join(f"<td>{e(str(c))}</td>" for c in row) + "</tr>"
                                      for row in b["rows"]) + "</tbody></table>")
            elif b["type"] == "chart":
                svg = _svg(b["series"])
                if svg:
                    body.append(f"<figure><figcaption>{e(b['title'])} (USD)</figcaption>{svg}</figure>")
        body.append("</section>")
    return ("<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\">"
            "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
            f"<title>{e(m['title'])}</title><style>{CSS}</style></head><body><main>"
            + "".join(body) + "</main></body></html>\n")


# ---------------------------------------------------------------- CLI
def main(argv: list[str] | None = None) -> int:
    """uv run python -m goldquant.research.reports [--list] [ID --format html|md --out PATH]"""
    import argparse

    from ..config import data_dir

    ap = argparse.ArgumentParser(prog="python -m goldquant.research.reports",
                                 description="Generate a research report from a saved research result.")
    ap.add_argument("id", nargs="?", help="research job id, e.g. rj_184ee571")
    ap.add_argument("--list", action="store_true", help="list saved results")
    ap.add_argument("--format", choices=("html", "md"), default="html")
    ap.add_argument("--out", help="output file (default: data/reports/goldquant-report-ID.EXT)")
    a = ap.parse_args(argv)
    store = ReportStore(data_dir() / "research")
    if a.list or not a.id:
        for s in store.list():
            print(f"{s['id']}  {s['kind']:<12} {s['timeframe']:<3} {s['strategy_id']:<14} {s['created_at']}")
        return 0
    try:
        d = store.load(a.id)
    except ResearchError as ex:
        print(ex.message)
        return 1
    text = render_html(d) if a.format == "html" else render_markdown(d)
    out = Path(a.out) if a.out else data_dir() / "reports" / f"goldquant-report-{a.id}.{a.format}"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text, encoding="utf-8")
    print(f"Wrote {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
