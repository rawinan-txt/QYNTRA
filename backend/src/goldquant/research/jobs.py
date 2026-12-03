"""Single-worker background job manager for research (docs/RESEARCH.md section 7)."""
from __future__ import annotations

import json
import queue
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from .errors import BudgetExceeded, JobCancelled, ResearchError
from .optimize import run_optimize
from .plan import Plan
from .walkforward import run_walk_forward

KEEP_JOBS = 10


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class Job:
    def __init__(self, plan: Plan):
        self.plan = plan
        self.id = "rj_" + uuid.uuid4().hex[:8]
        self.kind = plan.kind
        self.status = "queued"
        self.created_at = _now()
        self.started_at = self.finished_at = None
        self.phase, self.done, self.total = "queued", 0, plan.estimate["evaluations"]
        self.t0: float | None = None
        self.elapsed_end: float | None = None
        self.error = None
        self.result = None
        self.cancel_requested = False
        self.finished = threading.Event()

    def elapsed(self) -> float:
        if self.t0 is None:
            return 0.0
        return round((self.elapsed_end or time.monotonic()) - self.t0, 2)

    def check(self) -> None:
        if self.cancel_requested:
            raise JobCancelled()
        if time.monotonic() - self.t0 > self.plan.time_budget_s:
            raise BudgetExceeded()

    def progress(self, phase: str, done: int, total: int) -> None:
        self.phase, self.done, self.total = phase, done, total

    def to_dict(self, full: bool = True) -> dict:
        d = {"id": self.id, "kind": self.kind, "status": self.status, "created_at": self.created_at,
             "started_at": self.started_at, "finished_at": self.finished_at,
             "progress": {"phase": self.phase, "done": self.done, "total": self.total, "elapsed_s": self.elapsed()},
             "estimate": self.plan.estimate, "error": self.error}
        if full:
            d["request"] = self.plan.request
            d["result"] = self.result
        return d


class JobManager:
    def __init__(self, results_dir: Path | None = None):
        self.results_dir = results_dir
        self._lock = threading.Lock()
        self._jobs: dict[str, Job] = {}
        self._queue: queue.Queue = queue.Queue()
        self._worker: threading.Thread | None = None
        self._reuse: dict[tuple, int] = {}

    # -- public API
    def submit(self, plan: Plan) -> Job:
        with self._lock:
            if any(j.status in ("queued", "running") for j in self._jobs.values()):
                raise ResearchError("RESEARCH_BUSY", "A research job is already queued or running; wait or cancel it")
            job = Job(plan)
            self._jobs[job.id] = job
            self._prune()
            if self._worker is None or not self._worker.is_alive():
                self._worker = threading.Thread(target=self._loop, name="research-worker", daemon=True)
                self._worker.start()
        self._queue.put(job)
        return job

    def get(self, job_id: str) -> Job:
        with self._lock:
            j = self._jobs.get(job_id)
        if j is None:
            raise ResearchError("JOB_NOT_FOUND", f"Research job '{job_id}' not found")
        return j

    def list(self) -> list[Job]:
        with self._lock:
            return list(reversed(list(self._jobs.values())))

    def cancel(self, job_id: str) -> Job:
        j = self.get(job_id)
        with self._lock:
            if j.status == "queued":
                j.status, j.finished_at = "cancelled", _now()
                j.finished.set()
            elif j.status == "running":
                j.cancel_requested = True
        return j

    def wait(self, job_id: str, timeout: float = 30.0) -> Job:
        """Block until the job reaches a terminal state (for tests and scripts)."""
        j = self.get(job_id)
        if not j.finished.wait(timeout):
            raise TimeoutError(f"job {job_id} did not finish in {timeout}s")
        return j

    # -- internals
    def _prune(self) -> None:
        while len(self._jobs) > KEEP_JOBS:
            old = next((k for k, v in self._jobs.items() if v.status not in ("queued", "running")), None)
            if old is None:
                break
            del self._jobs[old]

    def _loop(self) -> None:
        while True:
            job = self._queue.get()
            if job.status == "cancelled":
                continue
            self._run(job)

    def _run(self, job: Job) -> None:
        with self._lock:
            job.status, job.started_at, job.t0 = "running", _now(), time.monotonic()
        try:
            job.check()
            if job.kind == "optimize":
                key = job.plan.holdout_key
                reuse = self._reuse.get(key, 0)
                result = run_optimize(job.plan, job, reuse)
            else:
                result = run_walk_forward(job.plan, job)
            job.result = result
            self._persist(job)
            if job.kind == "optimize":
                with self._lock:
                    self._reuse[key] = self._reuse.get(key, 0) + 1
            status, err = "completed", None
        except JobCancelled:
            status, err = "cancelled", None
        except BudgetExceeded:
            status, err = "failed", {"code": "BUDGET_EXCEEDED", "message":
                                     f"Time budget of {job.plan.time_budget_s:g}s exceeded; no partial results are returned"}
        except Exception as ex:  # noqa: BLE001 - job boundary
            status, err = "failed", {"code": "INTERNAL", "message": f"{type(ex).__name__}: {ex}"}
        with self._lock:
            job.elapsed_end = time.monotonic()
            job.error, job.finished_at, job.status = err, _now(), status
            if status != "completed":
                job.result = None
        job.finished.set()

    def _persist(self, job: Job) -> None:
        if self.results_dir is None:
            return
        try:
            self.results_dir.mkdir(parents=True, exist_ok=True)
            payload = {"id": job.id, "created_at": job.created_at, "request": job.plan.request, "result": job.result}
            (self.results_dir / f"{job.id}.json").write_text(json.dumps(payload), encoding="utf-8")
        except OSError:
            pass  # results stay available in memory
