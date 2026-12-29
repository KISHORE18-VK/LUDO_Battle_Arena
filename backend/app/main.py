"""Ludo Battle Arena backend application entry point.

Creates the FastAPI application, registers routers and configures middleware.
Database connectivity is managed via lifespan events: MongoDB is connected on
startup and disconnected on shutdown. The application starts successfully even
if MongoDB is unavailable; the /health endpoint reports database status.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.logging import configure_logging
from app.core.observability import (
    ensure_observability_indexes,
    metrics_snapshot,
    record_error_event,
)
from app.api.router import api_router
from app.infrastructure.database.client import mongodb_client

logger = logging.getLogger(__name__)
configure_logging()


async def _sweeper_loop(interval: float) -> None:
    """Application-clock sweeper: time-limit termination + reconnect auto-skip.

    The pure engine has no timers; this background task periodically asks the
    match service to apply lifecycle rules using the application clock.
    """
    from app.modules.matches.dependencies import get_match_service

    while True:  # pragma: no cover - background loop covered via service tests
        await asyncio.sleep(interval)
        try:
            service = await get_match_service()
            result = await service.sweep()
            if result["time_limit_terminated"] or result["disconnect_skipped"]:
                logger.info("Match sweeper applied lifecycle rules: %s", result)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - never let the sweeper die
            logger.debug("Match sweeper skipped: %s", exc)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Application lifespan: connect to MongoDB on startup, disconnect on shutdown.

    MongoDB is required in production and optional in local development.
    When connected, additive
    indexes for match collections are ensured and the match sweeper runs.
    """
    # --- startup ---
    sweeper_task: asyncio.Task[None] | None = None
    worker = None
    try:
        await mongodb_client.connect()
    except Exception as exc:  # noqa: BLE001 - don't block startup on DB
        logger.exception("MongoDB connection failed during startup")
        if settings.environment.lower() == "production":
            raise RuntimeError("MongoDB is required in production; startup aborted") from exc
        logger.warning("Continuing without MongoDB in development")
    if mongodb_client.is_connected:
        try:
            from app.modules.matches.dependencies import get_match_service

            service = await get_match_service()
            try:
                await ensure_observability_indexes(mongodb_client.database)
            except Exception:  # noqa: BLE001 - diagnostics index best effort
                logger.debug("Observability indexes not ensured")
            if settings.worker_enabled:
                # Dedicated durable worker owns lifecycle decisions; the
                # in-process sweeper is intentionally not started alongside it.
                from app.modules.matches.worker import MatchWorker

                worker = MatchWorker(service, service.repo)
                worker.start()
                app.state.worker = worker
            elif settings.in_process_sweeper_enabled:
                sweeper_task = asyncio.create_task(
                    _sweeper_loop(settings.sweeper_interval_seconds)
                )
        except Exception as exc:  # noqa: BLE001 - additive index creation best effort
            logger.warning("Match infrastructure startup incomplete: %s", exc)
    yield
    # --- shutdown ---
    if worker is not None:
        await worker.stop()
        app.state.worker = None
    if sweeper_task is not None:
        sweeper_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await sweeper_task
    try:
        await mongodb_client.disconnect()
    except Exception:  # noqa: BLE001 - best effort disconnect
        pass


def create_app() -> FastAPI:
    """Application factory.

    Returns a configured FastAPI instance. Kept as a factory so tests and
    alternative deployment entry points can build isolated app instances.
    """
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        debug=settings.debug,
        description="Ludo Battle Arena - deterministic multiplayer Ludo server.",
        lifespan=lifespan,
    )

    # ------------------------------------------------------------------
    # CORS
    # ------------------------------------------------------------------
    origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # ------------------------------------------------------------------
    # Routers
    # ------------------------------------------------------------------
    app.include_router(api_router, prefix=settings.api_v1_prefix)

    # ------------------------------------------------------------------
    # Health / root
    # ------------------------------------------------------------------
    @app.get("/", tags=["health"])
    async def root():
        return {
            "name": settings.app_name,
            "version": settings.app_version,
            "environment": settings.environment,
            "status": "ok",
        }

    @app.get("/health", tags=["health"])
    async def health():
        db_healthy = await mongodb_client.health_check()
        content = {
            "status": "healthy" if db_healthy else "degraded",
            "database": "connected" if db_healthy else "disconnected",
            "database_name": settings.mongodb_database,
            "worker_enabled": bool(settings.worker_enabled),
        }
        return content if db_healthy else JSONResponse(status_code=503, content=content)

    @app.get("/health/metrics", tags=["health"])
    @app.get("/metrics", tags=["health"])
    async def health_metrics() -> dict:
        db_healthy = await mongodb_client.health_check()
        worker = getattr(app.state, "worker", None)
        return {
            "status": "healthy" if db_healthy else "degraded",
            "database": "connected" if db_healthy else "disconnected",
            **metrics_snapshot(),
            "worker": {
                "enabled": bool(settings.worker_enabled),
                "running": bool(worker.running) if worker is not None else False,
                "is_leader": bool(worker.is_leader) if worker is not None else False,
                "last_run_at": (
                    worker.last_run_at.isoformat()
                    if worker is not None and worker.last_run_at is not None
                    else None
                ),
                "last_error": worker.last_error if worker is not None else None,
            },
        }

    @app.exception_handler(Exception)
    async def _unhandled_exception(request, exc):  # pragma: no cover - safety net
        logger.exception("Unhandled request error on %s", request.url.path)
        await record_error_event(
            mongodb_client.database if mongodb_client.is_connected else None,
            source="unhandled_exception",
            message=str(exc),
            details={"path": request.url.path, "method": request.method},
        )
        return JSONResponse(
            status_code=500,
            content={"detail": {"code": "INTERNAL_ERROR", "message": "Unexpected server error"}},
        )

    return app


app = create_app()
