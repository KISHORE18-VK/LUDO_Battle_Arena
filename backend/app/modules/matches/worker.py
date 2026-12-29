"""Durable MongoDB-backed lifecycle worker.

The worker has two complementary responsibilities:

1. Claim and execute persisted lifecycle jobs from ``match_jobs`` using an
   atomic conditional claim (lease owner + lease expiry) so multiple API
   instances never double-execute the same due job.
2. Run an idempotent reconciliation sweep on every tick, which makes missing
   or stale jobs harmless (standalone MongoDB has no multi-document
   transactions or change streams).

Leader election is advisory: a lease in ``worker_leases`` avoids duplicate
sweeps, while per-match conditional updates and idempotency keys guarantee
safety even if two workers ever run concurrently.
"""

from __future__ import annotations

import asyncio
import logging
import os
import socket
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from app.core.config import settings

logger = logging.getLogger(__name__)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class MatchWorker:
    """Durable lifecycle worker with atomic job claims and leader lease."""

    def __init__(
        self,
        service: Any,
        repo: Any,
        *,
        worker_id: Optional[str] = None,
        clock: Optional[Any] = None,
        interval_seconds: Optional[float] = None,
        lease_seconds: Optional[int] = None,
        batch_size: int = 25,
    ) -> None:
        self.service = service
        self.repo = repo
        self.worker_id = worker_id or (
            f"worker-{socket.gethostname()}-{os.getpid()}-{uuid.uuid4().hex[:8]}"
        )
        self._clock = clock or _utcnow
        self.interval_seconds = float(
            interval_seconds if interval_seconds is not None else settings.worker_interval_seconds
        )
        self.lease_seconds = int(
            lease_seconds if lease_seconds is not None else settings.worker_lease_seconds
        )
        self.batch_size = batch_size
        self._stop = asyncio.Event()
        self._task: Optional[asyncio.Task[None]] = None
        self._is_leader = False
        self.last_run_at: Optional[datetime] = None
        self.last_error: Optional[str] = None

    def now(self) -> datetime:
        value = self._clock()
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

    @property
    def is_leader(self) -> bool:
        return self._is_leader

    @property
    def running(self) -> bool:
        return self._task is not None and not self._task.done()

    def start(self) -> None:
        if self.running:
            return
        self._stop.clear()
        self._task = asyncio.create_task(self._run_forever(), name="match-lifecycle-worker")

    async def stop(self) -> None:
        self._stop.set()
        task = self._task
        if task is not None:
            task.cancel()
            try:
                await task
            except (asyncio.CancelledError, Exception):
                pass
            self._task = None
        try:
            await self.repo.release_leader_lease(self.worker_id)
        except Exception:  # noqa: BLE001
            pass
        self._is_leader = False

    async def _run_forever(self) -> None:  # pragma: no cover - background loop
        while not self._stop.is_set():
            try:
                await self.tick()
                self.last_error = None
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001 - never let the worker die
                self.last_error = str(exc)
                logger.exception("Match worker tick failed")
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=self.interval_seconds)
            except asyncio.TimeoutError:
                pass

    async def tick(self, now: Optional[datetime] = None) -> dict[str, Any]:
        """Run one worker cycle. Safe to invoke directly in tests."""
        current = now or self.now()
        self.last_run_at = current
        leader = False
        try:
            leader = await self.repo.acquire_leader_lease(
                self.worker_id, current, self.lease_seconds
            )
        except Exception:  # noqa: BLE001
            logger.exception("Unable to acquire worker leader lease")
            leader = False
        self._is_leader = bool(leader)
        if not leader:
            return {"leader": False, "jobs": [], "sweep": None}

        processed: list[str] = []
        for _ in range(self.batch_size):
            job = await self.repo.claim_due_job(
                self.worker_id, current, self.lease_seconds
            )
            if job is None:
                break
            job_id = job.get("job_id", "")
            try:
                await self.service.process_job(job, current)
                await self.repo.complete_job(
                    job_id, self.worker_id, "done", current
                )
                processed.append(job_id)
            except Exception as exc:  # noqa: BLE001 - persist failure, retry later
                logger.exception("Lifecycle job %s failed", job_id)
                attempts = int(job.get("attempts", 1) or 1)
                status = "failed" if attempts >= 5 else "pending"
                try:
                    await self.repo.complete_job(
                        job_id, self.worker_id, status, current, error=str(exc)[:500]
                    )
                except Exception:  # noqa: BLE001
                    logger.exception("Unable to record job failure for %s", job_id)
                break

        sweep_result = await self.service.sweep(current)

        try:
            cutoff = current - timedelta(days=0, seconds=int(settings.worker_job_retention_seconds))
            await self.repo.delete_completed_jobs_before(cutoff)
        except Exception:  # noqa: BLE001 - cleanup is best effort
            logger.debug("Completed job cleanup skipped")

        return {"leader": True, "jobs": processed, "sweep": sweep_result}
