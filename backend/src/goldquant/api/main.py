"""FastAPI app implementing API contract v1."""
from __future__ import annotations

from datetime import datetime, timezone

import pandas as pd
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from .. import __version__
from ..config import INSTRUMENTS, TIMEFRAMES
from ..backtest.config import BacktestRequest
from ..backtest.runner import InsufficientData, run as run_backtest
from ..backtest.strategies import STRATEGIES, InvalidParams, InvalidStrategy, get_strategy
from ..research.errors import ResearchError
from ..research.jobs import JobManager
from ..research.plan import prepare as prepare_research
from ..research.schemas import config_payload
from ..timeutil import parse_time_value
from ..config import data_dir
from ..market.service import MarketDataService, NoData, UnknownSymbol, UnknownTimeframe

PREFIX = "/api/v1"
STATUS = {"INVALID_SYMBOL": 404, "INVALID_TIMEFRAME": 400, "INVALID_RANGE": 400, "NO_DATA": 404,
          "INVALID_STRATEGY": 400, "INVALID_PARAMS": 400, "INSUFFICIENT_DATA": 400,
          "GRID_TOO_LARGE": 400, "RESEARCH_BUSY": 409, "JOB_NOT_FOUND": 404, "INTERNAL": 500}


class ApiError(Exception):
    def __init__(self, code: str, message: str):
        self.code, self.message = code, message


def error_response(code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=STATUS.get(code, 500), content={"error": {"code": code, "message": message}})


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_time(name: str, value: str) -> int:
    try:
        return parse_time_value(value)
    except Exception:
        raise ApiError("INVALID_RANGE", f"Parameter '{name}' is not a valid ISO-8601 time or epoch seconds: {value!r}")


def create_app(service: MarketDataService | None = None, jobs: JobManager | None = None) -> FastAPI:
    app = FastAPI(title="GoldQuant Lab API", version=__version__)
    svc = service or MarketDataService()
    app.state.service = svc
    jobs = jobs or JobManager((svc.root or data_dir()) / "research")
    app.state.jobs = jobs

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["*"],
    )

    @app.exception_handler(ApiError)
    async def _api_error(_: Request, e: ApiError):
        return error_response(e.code, e.message)

    @app.exception_handler(ResearchError)
    async def _research_error(_: Request, e: ResearchError):
        return error_response(e.code, e.message)

    @app.exception_handler(UnknownSymbol)
    async def _unk_sym(_: Request, e: UnknownSymbol):
        return error_response("INVALID_SYMBOL", f"Symbol '{e}' is not supported. Use one of: {', '.join(INSTRUMENTS)}")

    @app.exception_handler(UnknownTimeframe)
    async def _unk_tf(_: Request, e: UnknownTimeframe):
        return error_response("INVALID_TIMEFRAME", f"Timeframe '{e}' is not supported. Use one of: {', '.join(TIMEFRAMES)}")

    @app.exception_handler(NoData)
    async def _no_data(_: Request, e: NoData):
        return error_response("NO_DATA", f"No data ingested for {e}. Run: uv run python -m goldquant.ingest --symbol {e}")

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, e: StarletteHTTPException):
        code = "INVALID_RANGE" if e.status_code == 422 else ("INVALID_SYMBOL" if e.status_code == 404 else "INTERNAL")
        return JSONResponse(status_code=e.status_code, content={"error": {"code": code, "message": str(e.detail)}})

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, e: RequestValidationError):
        return error_response("INVALID_RANGE", "Invalid or missing query parameters: " + "; ".join(
            f"{'.'.join(str(p) for p in x['loc'][1:])}: {x['msg']}" for x in e.errors()))

    @app.exception_handler(Exception)
    async def _internal(_: Request, e: Exception):
        return error_response("INTERNAL", "Internal server error")

    @app.get(f"{PREFIX}/health")
    def health():
        return {"status": "ok", "version": __version__, "time": _now_iso()}

    @app.get(f"{PREFIX}/instruments")
    def instruments():
        return {
            "instruments": [
                {
                    "symbol": s,
                    "name": i["name"],
                    "price_precision": i["price_precision"],
                    "timeframes": list(TIMEFRAMES),
                    "available": svc.is_available(s),
                }
                for s, i in INSTRUMENTS.items()
            ]
        }

    @app.get(f"{PREFIX}/datasets/{{symbol}}")
    def dataset(symbol: str):
        meta = svc.metadata(symbol)
        return {
            "symbol": symbol,
            "price_side": meta["price_side"],
            "timezone": "UTC",
            "source": meta["source"],
            "retrieved_at": meta["retrieved_at"],
            "timeframes": svc.coverage(symbol),
            "validation": meta["validation"],
        }

    @app.get(f"{PREFIX}/ohlc")
    def ohlc(symbol: str, timeframe: str, start: str | None = None, end: str | None = None, limit: str = "5000"):
        if symbol not in INSTRUMENTS:
            raise UnknownSymbol(symbol)
        if timeframe not in TIMEFRAMES:
            raise UnknownTimeframe(timeframe)
        try:
            lim = int(limit)
        except ValueError:
            raise ApiError("INVALID_RANGE", f"Parameter 'limit' must be an integer 1..20000, got {limit!r}")
        if not 1 <= lim <= 20000:
            raise ApiError("INVALID_RANGE", f"Parameter 'limit' must be between 1 and 20000, got {lim}")
        s = parse_time("start", start) if start else None
        e = parse_time("end", end) if end else None
        if s is not None and e is not None and s > e:
            raise ApiError("INVALID_RANGE", "Parameter 'start' must not be after 'end'")
        meta = svc.metadata(symbol)
        df, truncated = svc.query(symbol, timeframe, s, e, lim)
        candles = [
            {"t": int(t), "o": round(o, 3), "h": round(h, 3), "l": round(l, 3), "c": round(c, 3), "v": round(v, 3)}
            for t, o, h, l, c, v in zip(df.ts, df.open, df.high, df.low, df.close, df.volume)
        ]
        return {
            "symbol": symbol,
            "timeframe": timeframe,
            "price_side": "bid",
            "timezone": "UTC",
            "source": {"provider": meta["source"]["provider"], "retrieved_at": meta["retrieved_at"]},
            "count": len(candles),
            "truncated": truncated,
            "candles": candles,
        }

    @app.get(f"{PREFIX}/strategies")
    def strategies():
        return {"strategies": [
            {"id": st.id, "name": st.name, "description": st.description,
             "params": [p.to_dict() for p in st.params_spec()], "constraints": list(st.constraints)}
            for st in STRATEGIES.values()]}

    @app.post(f"{PREFIX}/backtests")
    async def backtests(request: Request):
        try:
            body = await request.json()
        except Exception:
            raise ApiError("INVALID_PARAMS", "Request body must be valid JSON")
        if not isinstance(body, dict):
            raise ApiError("INVALID_PARAMS", "Request body must be a JSON object")
        try:
            req = BacktestRequest.model_validate(body)
        except ValidationError as e:
            raise ApiError("INVALID_PARAMS", "Invalid request body: " + "; ".join(
                f"{'.'.join(str(p) for p in x['loc']) or 'body'}: {x['msg']}" for x in e.errors()))
        if req.symbol not in INSTRUMENTS:
            raise UnknownSymbol(req.symbol)
        if req.timeframe not in TIMEFRAMES:
            raise UnknownTimeframe(req.timeframe)
        s = parse_time("start", str(req.start)) if req.start is not None else None
        e = parse_time("end", str(req.end)) if req.end is not None else None
        if s is not None and e is not None and s > e:
            raise ApiError("INVALID_RANGE", "Parameter 'start' must not be after 'end'")
        try:
            strat = get_strategy(req.strategy.id)
            params = strat.resolve(req.strategy.params)
        except InvalidStrategy as ex:
            raise ApiError("INVALID_STRATEGY", str(ex))
        except InvalidParams as ex:
            raise ApiError("INVALID_PARAMS", str(ex))
        meta = svc.metadata(req.symbol)
        df = svc.frame(req.symbol, req.timeframe)
        try:
            return await run_in_threadpool(
                run_backtest, req, strat, params, df, s, e, meta["retrieved_at"], meta["source"]["provider"])
        except InsufficientData as ex:
            raise ApiError("INSUFFICIENT_DATA", str(ex))

    @app.get(f"{PREFIX}/research/config")
    def research_config():
        return config_payload()

    @app.post(f"{PREFIX}/research/jobs", status_code=202)
    async def research_submit(request: Request):
        try:
            body = await request.json()
        except Exception:
            raise ResearchError("INVALID_PARAMS", "Request body must be valid JSON")
        plan = await run_in_threadpool(prepare_research, body, svc)
        return {"job": jobs.submit(plan).to_dict()}

    @app.get(f"{PREFIX}/research/jobs")
    def research_list():
        return {"jobs": [j.to_dict(full=False) for j in jobs.list()]}

    @app.get(f"{PREFIX}/research/jobs/{{job_id}}")
    def research_get(job_id: str):
        return {"job": jobs.get(job_id).to_dict()}

    @app.delete(f"{PREFIX}/research/jobs/{{job_id}}")
    def research_cancel(job_id: str):
        return {"job": jobs.cancel(job_id).to_dict()}

    return app


app = create_app()
