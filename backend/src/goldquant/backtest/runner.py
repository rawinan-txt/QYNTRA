"""Glue: validated request + candle frame -> contract-shaped backtest response."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from .config import BacktestRequest
from .engine import EngineConfig, run_engine
from .metrics import compute_metrics, drawdown_series
from .strategies import Strategy


class InsufficientData(Exception):
    pass


def iso(ts: int) -> str:
    return pd.Timestamp(int(ts), unit="s", tz="UTC").strftime("%Y-%m-%dT%H:%M:%SZ")


def _r(x, nd):
    return None if x is None else round(float(x), nd)


def assumptions(req: BacktestRequest, params: dict) -> list[str]:
    c, r = req.costs, req.risk
    out = [
        f"BID candles; ASK modelled as BID + constant spread ({c.spread:g} USD/oz).",
        "Signals evaluated on candle close; orders fill at the next candle open.",
        f"Slippage {c.slippage:g} USD/oz on signal, stop-loss and gap fills (none on take-profit or end-of-data exits); "
        f"commission {c.commission_per_lot:g} USD per lot per side.",
        "If SL and TP are both touched in one candle, SL is assumed to fill first.",
    ]
    sl = f"{r.stop_loss:g} USD/oz" if r.stop_loss is not None else "disabled"
    tp = f"{r.take_profit:g} USD/oz" if r.take_profit is not None else "disabled"
    out.append(f"Stop loss: {sl}; take profit: {tp} (distance from the entry fill price).")
    s = req.sizing
    out.append({
        "fixed_lots": f"Position size: fixed {s.lots:g} lots, rounded down to 0.01.",
        "risk_percent": f"Position size: risk {s.risk_percent:g}% of equity per trade (via stop loss), rounded down to 0.01 lots; entries below 0.01 lots are skipped.",
        "percent_equity": f"Position size: {s.percent:g}% of equity at the fill-bar open, rounded down to 0.01 lots; entries below 0.01 lots are skipped.",
    }[s.mode])
    out += [
        f"Order size capped at {s.max_leverage:g}x leverage (notional / equity at entry) and 100 lots; capped orders are counted.",
        "Stop-out: if equity would reach 0, the position is liquidated at that price (or the open on a gap) and trading halts.",
        f"Direction: {req.direction}. One position at a time; initial capital {req.initial_capital:g} USD.",
        "1 lot = 100 oz. No swap or financing; no margin model other than the leverage cap and stop-out.",
        "Historical simulation only. Past performance does not guarantee future results.",
    ]
    return out


def run(req: BacktestRequest, strat: Strategy, params: dict, df: pd.DataFrame,
        start: int | None, end: int | None, retrieved_at: str, provider: str) -> dict:
    if start is not None:
        df = df[df.ts >= start]
    if end is not None:
        df = df[df.ts <= end]
    df = df.reset_index(drop=True)
    need = max(strat.warmup(params) + 2, 3)
    if len(df) < need:
        raise InsufficientData(f"Need at least {need} candles for this strategy, found {len(df)} in range")
    ts = df.ts.to_numpy()
    o, h, l, c = (df[k].to_numpy(dtype=float) for k in ("open", "high", "low", "close"))
    target = strat.target(df, params)
    cfg = EngineConfig(
        direction=req.direction, initial_capital=float(req.initial_capital),
        sizing_mode=req.sizing.mode, lots=req.sizing.lots, risk_percent=req.sizing.risk_percent,
        percent=req.sizing.percent, spread=req.costs.spread, slippage=req.costs.slippage,
        commission_per_lot=req.costs.commission_per_lot,
        stop_loss=req.risk.stop_loss, take_profit=req.risk.take_profit, max_leverage=req.sizing.max_leverage)
    res = run_engine(ts, o, h, l, c, target, cfg)
    m = compute_metrics(ts, res.equity, res.trades, cfg.initial_capital, res.bars_in_position, res.skipped_entries,
                        res.capped_entries, res.stopped_out)
    dd = drawdown_series(res.equity)

    money = ("initial_capital", "final_equity", "net_profit_usd", "max_drawdown_usd", "avg_trade_usd", "avg_win_usd",
             "avg_loss_usd", "largest_win_usd", "largest_loss_usd", "total_commission_usd")
    pct4 = ("total_return_pct", "cagr_pct", "max_drawdown_pct")
    for k in money:
        m[k] = _r(m[k], 2)
    for k in pct4:
        m[k] = _r(m[k], 4)
    m["win_rate_pct"] = _r(m["win_rate_pct"], 2)
    m["exposure_pct"] = _r(m["exposure_pct"], 2)
    m["profit_factor"] = _r(m["profit_factor"], 3)
    m["sharpe_ratio"] = _r(m["sharpe_ratio"], 3)

    trades = []
    for t in res.trades:
        t = dict(t)
        t["lots"] = round(t["lots"], 2)
        t["qty_oz"] = round(t["qty_oz"], 2)
        for k in ("entry_price", "exit_price", "stop_loss", "take_profit"):
            t[k] = _r(t[k], 3)
        for k in ("gross_pnl", "commission", "net_pnl"):
            t[k] = round(t[k], 2)
        t["return_pct"] = round(t["return_pct"], 3)
        trades.append(t)

    config = req.model_dump()
    config["strategy"] = {"id": strat.id, "params": params}
    config["start"] = None if start is None else iso(start)
    config["end"] = None if end is None else iso(end)
    return {
        "id": "bt_" + uuid.uuid4().hex[:8],
        "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "config": config,
        "data": {"symbol": req.symbol, "timeframe": req.timeframe, "price_side": "bid",
                 "source": {"provider": provider, "retrieved_at": retrieved_at},
                 "bars": int(len(df)), "first": iso(ts[0]), "last": iso(ts[-1])},
        "metrics": m,
        "equity": [{"t": int(t), "equity": round(float(e), 2), "drawdown_pct": round(float(d), 4)}
                   for t, e, d in zip(ts, res.equity, dd)],
        "trades": trades,
        "assumptions": assumptions(req, params),
    }
