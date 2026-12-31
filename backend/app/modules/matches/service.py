"""Match application service.

Orchestrates the pure domain engine (:mod:`app.game_engine.six_house`) with
persistence, authentication identity, idempotent/versioned actions, private
invite rooms, public matchmaking (H-1 balanced houses), auditing and the
application-clock sweeper (optional time limit + 60 s reconnect window).

The engine contains no timers or I/O; this service owns all time and storage.
"""

from __future__ import annotations

import asyncio
import copy
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Awaitable, Callable, Optional

from app.game_engine.six_house import (
    DEFAULT_BOARD,
    SYSTEM_ACTOR,
    ArenaEngine,
    ArenaEngineError,
    BoardConfiguration,
    BoardConfigurationError,
    CreationResult,
    InvalidActionError,
    MatchCompleteError,
    PlayerSpec,
    ProductionDiceSource,
    StateInvariantError,
    TeamSpec,
    TurnPhase,
    UnauthorizedActionError,
    choose_bot_action,
    state_from_dict,
    state_to_dict,
    state_to_public_dict,
    balanced_house_ids,
)
from app.game_engine.six_house.events import DomainEvent

from app.core.config import settings
from .errors import (
    MatchConflictError,
    MatchForbiddenError,
    MatchNotFoundError,
    MatchServiceError,
    MatchValidationError,
)
from .repository import MatchRepository
from .schemas import CreateMatchRequest, EnqueueRequest
from .stats import InMemoryStatsRepository, MongoStatsRepository

logger = logging.getLogger(__name__)

_INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I ambiguity
_MAX_ACTION_ID_LENGTH = 128


def _as_utc(value: datetime) -> datetime:
    """Normalize Mongo's naive UTC datetimes to timezone-aware UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _iso(value: Optional[datetime]) -> Optional[str]:
    return _as_utc(value).isoformat() if value is not None else None


def map_engine_error(exc: ArenaEngineError) -> MatchServiceError:
    """Translate a pure engine rejection into an HTTP-aware service error."""
    if isinstance(exc, UnauthorizedActionError):
        return MatchForbiddenError(exc.message, code=exc.code, details=exc.details)
    if isinstance(exc, MatchCompleteError):
        return MatchConflictError(exc.message, code=exc.code)
    if isinstance(exc, StateInvariantError):
        return MatchServiceError(exc.message, code=exc.code, status_code=500)
    if isinstance(exc, InvalidActionError):
        cls = MatchValidationError
        return cls(exc.message, code=exc.code)
    return MatchServiceError(exc.message, code=getattr(exc, "code", "ENGINE_ERROR"), status_code=400)


class MatchService:
    """Authoritative application layer for matches and matchmaking."""

    def __init__(
        self,
        repository: MatchRepository,
        *,
        board: BoardConfiguration = DEFAULT_BOARD,
        engine: Optional[ArenaEngine] = None,
        clock: Optional[Callable[[], datetime]] = None,
        seed_factory: Optional[Callable[[], int]] = None,
        stats_repository: Any = None,
        bot_roll_delay_seconds: Optional[float] = None,
        bot_move_delay_seconds: Optional[float] = None,
    ) -> None:
        self.repo = repository
        self.stats = stats_repository or InMemoryStatsRepository()
        self.board = board
        # This explicit default is the production path. Tests and simulations
        # may inject deterministic sources through an ArenaEngine instance.
        self.engine = engine or ArenaEngine(board=board, dice=ProductionDiceSource())
        self._clock = clock or (lambda: datetime.now(timezone.utc))
        self._seed_factory = seed_factory or (lambda: secrets.randbits(63))
        self._assignment_rng = secrets.SystemRandom()
        self._locks: dict[str, asyncio.Lock] = {}
        self._lobby_locks: dict[str, asyncio.Lock] = {}
        self._queue_lock = asyncio.Lock()
        # Guards bot-only advance loops so concurrent triggers (action + sweep)
        # never spin against each other; per-action idempotency is the final
        # safety net across worker processes.
        self._bot_locks: dict[str, asyncio.Lock] = {}
        # Pacing matches local pass-and-play so each bot roll/move is a distinct
        # realtime update that clients can animate.
        self._bot_roll_delay = max(
            0.0,
            float(
                settings.bot_roll_delay_seconds
                if bot_roll_delay_seconds is None
                else bot_roll_delay_seconds
            ),
        )
        self._bot_move_delay = max(
            0.0,
            float(
                settings.bot_move_delay_seconds
                if bot_move_delay_seconds is None
                else bot_move_delay_seconds
            ),
        )
        # One background runner per match drives AI turns one action at a time.
        self._bot_tasks: dict[str, asyncio.Task[None]] = {}
        # Application-layer subscribers (e.g. the realtime WebSocket hub).
        # Listeners receive committed snapshots only and never influence rules.
        self._listeners: list[
            Callable[[str, dict[str, Any], list[dict[str, Any]], str], Awaitable[None]]
        ] = []

    # ------------------------------------------------------------------
    # helpers
    # ------------------------------------------------------------------
    def now(self) -> datetime:
        return _as_utc(self._clock())

    # ------------------------------------------------------------------
    # durable lifecycle jobs (best-effort enqueue; sweep is reconciliation)
    # ------------------------------------------------------------------
    async def _enqueue_job(
        self,
        job_type: str,
        match_id: str,
        due_at: datetime,
        *,
        idempotency_key: Optional[str] = None,
        payload: Optional[dict[str, Any]] = None,
    ) -> None:
        enqueue = getattr(self.repo, "enqueue_job", None)
        if enqueue is None:
            return
        now = self.now()
        job_id = "j_" + uuid.uuid4().hex[:20]
        try:
            await enqueue(
                {
                    "job_id": job_id,
                    "type": job_type,
                    "match_id": match_id,
                    "payload": payload or {},
                    "status": "pending",
                    "attempts": 0,
                    "lease_owner": None,
                    "lease_until": None,
                    "due_at": _as_utc(due_at),
                    "idempotency_key": idempotency_key
                    or f"{job_type}:{match_id}:{_as_utc(due_at).isoformat()}",
                    "created_at": now,
                    "updated_at": now,
                    "completed_at": None,
                    "last_error": None,
                }
            )
        except Exception:  # noqa: BLE001 - reconciliation sweep remains authoritative
            logger.debug("Unable to enqueue lifecycle job %s for %s", job_type, match_id)

    async def _schedule_waiting_job(self, match_id: str, created_at: datetime) -> None:
        due = _as_utc(created_at) + timedelta(
            seconds=int(settings.waiting_room_expiry_seconds)
        )
        await self._enqueue_job(
            "waiting_expiry",
            match_id,
            due,
            idempotency_key=f"waiting_expiry:{match_id}",
        )

    async def _schedule_active_jobs(
        self,
        match_id: str,
        started_at: datetime,
        last_activity_at: datetime,
        turn_deadline_at: Optional[datetime] = None,
        *,
        version: int = 0,
    ) -> None:
        started = _as_utc(started_at)
        if int(settings.max_match_duration_seconds) > 0:
            await self._enqueue_job(
                "max_lifetime",
                match_id,
                started + timedelta(seconds=int(settings.max_match_duration_seconds)),
                idempotency_key=f"max_lifetime:{match_id}",
            )
        if int(settings.no_progress_timeout_seconds) > 0:
            await self._enqueue_job(
                "no_progress",
                match_id,
                _as_utc(last_activity_at)
                + timedelta(seconds=int(settings.no_progress_timeout_seconds)),
                idempotency_key=f"no_progress:{match_id}:{_as_utc(last_activity_at).isoformat()}",
            )
        if turn_deadline_at is not None:
            await self._enqueue_job(
                "turn_deadline",
                match_id,
                turn_deadline_at,
                idempotency_key=f"turn_deadline:{match_id}:{version}",
            )

    async def _schedule_offline_jobs(
        self, match_id: str, offline_since: dict[str, Any]
    ) -> None:
        for player_id, raw in offline_since.items():
            since = _as_utc(raw)
            await self._enqueue_job(
                "offline_elimination",
                match_id,
                since + timedelta(seconds=int(settings.offline_elimination_seconds)),
                idempotency_key=f"offline_elim:{match_id}:{player_id}:{since.isoformat()}",
                payload={"player_id": player_id},
            )
        if offline_since:
            latest = max(_as_utc(value) for value in offline_since.values())
            await self._enqueue_job(
                "all_offline",
                match_id,
                latest + timedelta(seconds=int(settings.all_offline_abandon_seconds)),
                idempotency_key=f"all_offline:{match_id}:{latest.isoformat()}",
            )

    def _forget_bot_task(self, match_id: str, task: asyncio.Task[None]) -> None:
        if self._bot_tasks.get(match_id) is task:
            self._bot_tasks.pop(match_id, None)
        if task.cancelled():
            return
        try:
            exc = task.exception()
        except Exception:  # noqa: BLE001 - callback must never raise
            exc = None
        if exc is not None:
            logger.warning("Bot turn task failed for %s: %s", match_id, exc)

    def _schedule_bot_advance(self, match_id: str) -> None:
        """Start one background AI runner for a match if none is active."""
        existing = self._bot_tasks.get(match_id)
        if existing is not None and not existing.done():
            return
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        task = loop.create_task(
            self._run_bot_turns(match_id), name=f"bot-turn:{match_id}"
        )
        self._bot_tasks[match_id] = task
        task.add_done_callback(
            lambda done, mid=match_id: self._forget_bot_task(mid, done)
        )

    async def wait_for_bots(self, match_id: str) -> None:
        """Await the in-process AI runner until the human turn or completion."""
        while True:
            task = self._bot_tasks.get(match_id)
            if task is None:
                return
            try:
                await task
            except asyncio.CancelledError:
                return
            if self._bot_tasks.get(match_id) is task:
                self._bot_tasks.pop(match_id, None)
                return

    def _bot_decision_delay(self, doc: dict[str, Any]) -> float:
        phase = (doc.get("state") or {}).get("phase")
        if phase == TurnPhase.AWAITING_MOVE.value:
            return self._bot_move_delay
        return self._bot_roll_delay

    async def _run_bot_turns(self, match_id: str) -> None:
        """Play an AI turn one observable step at a time.

        Each roll/move is a separate committed action + realtime update,
        spaced like local pass-and-play so the dice roll and coin movement can
        animate before the next AI decision.
        """
        while True:
            doc = await self.repo.get_match(match_id)
            if not self._doc_has_bot_turn(doc):
                return
            delay = self._bot_decision_delay(doc)
            if delay > 0:
                await asyncio.sleep(delay)
            # If another trigger advanced the state while we waited, loop and
            # re-apply the pacing delay to the new state instead of accelerating.
            doc = await self.repo.get_match(match_id)
            if not self._doc_has_bot_turn(doc):
                return
            expected_version = int((doc.get("state") or {}).get("version", 0))
            outcome = await self._advance_bots_once(
                match_id, expected_version=expected_version
            )
            if outcome == "retry":
                await asyncio.sleep(0)
                continue
            if outcome == "stale":
                continue
            if outcome != "done":
                return

    async def process_job(self, job: dict[str, Any], now: Optional[datetime] = None) -> None:
        """Execute one claimed lifecycle job; handlers are idempotent."""
        current = _as_utc(now or self.now())
        match_id = job.get("match_id")
        if not match_id:
            return
        job_type = job.get("type")
        if job_type == "waiting_expiry":
            await self._expire_waiting_room(match_id, current)
        elif job_type == "max_lifetime":
            await self._terminate_for_time_limit(match_id, current)
        elif job_type == "no_progress":
            await self._abandon_for_no_progress(match_id, current)
        elif job_type == "turn_deadline":
            await self._expire_decision_for_match(match_id, current)
        elif job_type == "offline_elimination":
            payload = job.get("payload") or {}
            player_id = payload.get("player_id")
            if player_id:
                await self._eliminate_offline_player(match_id, player_id, current)
        elif job_type == "all_offline":
            await self._abandon_if_all_offline(match_id, current)
        elif job_type == "finalize_stats":
            doc = await self.repo.get_match(match_id)
            if doc is not None:
                await self._finalize_stats(doc, current)
        # Reconciliation safety net: if it is now an AI player's turn, schedule
        # the paced bot runner (never resolve the whole turn inside the job).
        try:
            doc = await self.repo.get_match(match_id)
            if self._doc_has_bot_turn(doc):
                self._schedule_bot_advance(match_id)
        except Exception:  # noqa: BLE001 - never fail a claimed job on bot play
            logger.exception("Bot advance after job failed for %s", match_id)

    # ------------------------------------------------------------------
    # update listeners (realtime push; observational only)
    # ------------------------------------------------------------------
    UpdateListener = Callable[
        [str, dict[str, Any], list[dict[str, Any]], str], Awaitable[None]
    ]

    def add_listener(self, listener: "UpdateListener") -> None:
        if listener not in self._listeners:
            self._listeners.append(listener)

    def remove_listener(self, listener: "UpdateListener") -> None:
        if listener in self._listeners:
            self._listeners.remove(listener)

    async def _notify(
        self,
        match_id: str,
        doc: dict[str, Any],
        events: list[dict[str, Any]],
        cause: str,
    ) -> None:
        """Notify subscribers after state has been durably committed.

        Listener failures are logged and never roll back or fail gameplay.
        """
        for listener in tuple(self._listeners):
            try:
                await listener(
                    match_id,
                    copy.deepcopy(doc),
                    copy.deepcopy(events),
                    cause,
                )
            except Exception:  # noqa: BLE001 - push is best-effort
                logger.exception("Match update listener failed for %s", match_id)

    def view_for(self, doc: dict[str, Any], viewer_player_id: str) -> dict[str, Any]:
        """Public wrapper used by the realtime hub to render per-viewer views."""
        return self._view(doc, viewer_player_id)

    async def get_sync_snapshot(
        self, match_id: str, viewer_player_id: str, since_seq: int = 0
    ) -> dict[str, Any]:
        """Atomic snapshot for WebSocket connect/reconnect restoration.

        Returns the per-viewer match view plus sequential events after
        ``since_seq`` read under the same per-match lock as actions.
        """
        async with self._lock_for(match_id):
            doc = await self.repo.get_match(match_id)
            if doc is None:
                raise MatchNotFoundError("Match not found")
            if viewer_player_id not in doc.get("player_ids", []):
                raise MatchForbiddenError("You are not a participant in this match")
            stored_events = await self.repo.get_events(
                match_id, since_seq=max(0, int(since_seq))
            )
            # Persisted events may carry datetime objects (Mongo/in-memory);
            # normalize to JSON-safe transport shape for WebSocket delivery.
            events = [
                {
                    "seq": int(event["seq"]),
                    "type": event["type"],
                    "payload": event.get("payload", {}),
                    "state_version": int(event.get("state_version", 0)),
                    "created_at": _iso(event["created_at"])
                    if isinstance(event.get("created_at"), datetime)
                    else event.get("created_at"),
                }
                for event in stored_events
            ]
            view = self._view(doc, viewer_player_id)
            return {
                "match": view,
                "events": events,
                "state_version": int(doc.get("state_version", 0)),
                "last_event_seq": int(doc.get("last_event_seq", 0)),
                "reconnect_window_seconds": int(
                    doc.get("config", {}).get("reconnect_window_seconds", 60)
                ),
                "server_time": view["server_time"],
            }

    def _lock_for(self, match_id: str) -> asyncio.Lock:
        lock = self._locks.get(match_id)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[match_id] = lock
        return lock

    def _bot_lock_for(self, match_id: str) -> asyncio.Lock:
        lock = self._bot_locks.get(match_id)
        if lock is None:
            lock = asyncio.Lock()
            self._bot_locks[match_id] = lock
        return lock

    def _new_match_id(self) -> str:
        return f"m_{uuid.uuid4().hex[:16]}"

    @staticmethod
    def _new_bot_id() -> str:
        return f"bot_{uuid.uuid4().hex[:12]}"

    @staticmethod
    def _bot_ids(doc: dict[str, Any]) -> set[str]:
        """Player ids controlled by the AI for a match document."""
        ids = set(doc.get("bot_player_ids") or [])
        for team in doc.get("teams") or []:
            for seat in team.get("seats") or []:
                if seat.get("is_bot") and seat.get("player_id"):
                    ids.add(seat["player_id"])
        return ids

    def _doc_has_bot_turn(self, doc: Optional[dict[str, Any]]) -> bool:
        if doc is None or doc.get("status") != "IN_PROGRESS":
            return False
        state = doc.get("state") or {}
        current_player = state.get("current_player_id")
        return bool(current_player) and current_player in self._bot_ids(doc)

    @staticmethod
    def _bot_turn_in_view(view: Any) -> bool:
        if not isinstance(view, dict) or view.get("status") != "IN_PROGRESS":
            return False
        state = view.get("state") or {}
        current_player = state.get("current_player_id")
        if not current_player:
            return False
        for team in state.get("teams") or []:
            for player in team.get("players") or []:
                if player.get("id") == current_player:
                    return bool(player.get("is_bot"))
        return False

    async def _new_invite_code(self) -> str:
        for _ in range(40):
            code = "".join(secrets.choice(_INVITE_ALPHABET) for _ in range(8))
            if await self.repo.get_match_by_invite_code(code) is None:
                return code
        raise MatchServiceError("Unable to allocate invite code", code="INVITE_CODE_EXHAUSTED", status_code=500)

    async def _audit(
        self,
        match_id: Optional[str],
        actor_id: Optional[str],
        action: str,
        created_at: datetime,
        details: Optional[dict[str, Any]] = None,
    ) -> None:
        await self.repo.append_audit(
            {
                "match_id": match_id,
                "actor_id": actor_id,
                "action": action,
                "details": details or {},
                "created_at": created_at,
            }
        )

    def _event_docs(
        self, match_id: str, events: tuple[DomainEvent, ...], state_version: int, created_at: datetime
    ) -> list[dict[str, Any]]:
        return [
            {
                "match_id": match_id,
                "seq": event.seq,
                "type": event.type,
                "payload": copy.deepcopy(event.payload),
                "state_version": state_version,
                "created_at": created_at,
            }
            for event in events
        ]

    def _lobby_team(self, team: dict[str, Any], *, hide_player_ids: bool = False) -> dict[str, Any]:
        house = self.board.houses[team["house_index"]]
        seats = []
        for seat in team["seats"]:
            filled = bool(seat.get("player_id"))
            seats.append(
                {
                    "seat": seat["seat"],
                    "player_id": None if hide_player_ids else seat.get("player_id"),
                    "display_name": seat.get("display_name") or (seat.get("player_id") if not hide_player_ids else None),
                    "filled": filled,
                    "is_bot": bool(seat.get("is_bot")),
                }
            )
        return {
            "id": team["id"],
            "name": team["name"],
            "house_index": house.index,
            "house_id": house.id,
            "house_name": house.name,
            "colour": house.colour,
            "colour_hex": house.colour_hex,
            "abandoned": False,
            "completed": False,
            "finished_count": 0,
            "progress_score": 0,
            "players": [
                {
                    "player_id": s["player_id"],
                    "display_name": s["display_name"] or s["player_id"],
                    "team_id": team["id"],
                    "seat": s["seat"],
                    "is_bot": bool(s.get("is_bot")),
                }
                for s in team["seats"]
                if s.get("player_id")
            ],
            "seats": seats,
            "tokens": [],
        }

    def _view(self, doc: dict[str, Any], viewer_player_id: str) -> dict[str, Any]:
        """Build the participant-facing match view (includes invite code)."""
        public_state: Optional[dict[str, Any]] = None
        legal_moves: list[dict[str, Any]] = []
        bot_ids = self._bot_ids(doc)
        state_dict = doc.get("state")
        if state_dict is not None:
            state = state_from_dict(state_dict)
            public_state = state_to_public_dict(state, self.board)
            for team in public_state["teams"]:
                for player in team["players"]:
                    player["is_bot"] = player.get("id") in bot_ids
            if state.phase == TurnPhase.AWAITING_MOVE and not state.is_complete:
                legal_moves = [option.to_dict() for option in self.engine.legal_moves(state)]

        if public_state is not None:
            teams = public_state["teams"]
            players = [
                {
                    "player_id": p["id"],
                    "display_name": p["display_name"],
                    "team_id": p["team_id"],
                    "seat": p["seat"],
                    "is_bot": p["id"] in bot_ids,
                    "eliminated": bool(p.get("eliminated", False)),
                    "elimination_reason": p.get("elimination_reason"),
                }
                for team in teams
                for p in team["players"]
            ]
        else:
            teams = [self._lobby_team(t) for t in doc.get("teams", [])]
            players = [
                {
                    "player_id": s["player_id"],
                    "display_name": s["display_name"] or s["player_id"],
                    "team_id": t["id"],
                    "seat": s["seat"],
                    "is_bot": bool(s.get("is_bot")) or s["player_id"] in bot_ids,
                }
                for t in doc.get("teams", [])
                for s in t["seats"]
                if s.get("player_id")
            ]

        config = doc.get("config", {})
        eliminated_ids = set(public_state.get("eliminated_player_ids", [])) if public_state else set()
        presence: dict[str, dict[str, Any]] = {}
        elimination_deadlines: dict[str, str] = {}
        if doc.get("status") == "IN_PROGRESS":
            window = int(config.get("reconnect_window_seconds", 60))
            opp_raw = doc.get("opportunity_started_at")
            opp_started = _as_utc(opp_raw) if opp_raw is not None else None
            offline_map = doc.get("offline_since") or {}
            offline_remove = int(settings.offline_elimination_seconds)
            for pid in doc.get("player_ids", []):
                if pid in bot_ids:
                    presence[pid] = {
                        "online": True,
                        "offline_since": None,
                        "reconnect_deadline": None,
                    }
                    continue
                if pid in offline_map:
                    since = _as_utc(offline_map[pid])
                    reference = max(since, opp_started) if opp_started is not None else since
                    presence[pid] = {
                        "online": False,
                        "offline_since": since.isoformat(),
                        "reconnect_deadline": (reference + timedelta(seconds=window)).isoformat(),
                    }
                    if offline_remove > 0:
                        elimination_deadlines[pid] = (
                            since + timedelta(seconds=offline_remove)
                        ).isoformat()
                else:
                    presence[pid] = {
                        "online": True,
                        "offline_since": None,
                        "reconnect_deadline": None,
                    }
        created_at = doc.get("created_at")
        started_at = doc.get("started_at")
        last_activity_at = doc.get("last_activity_at") or started_at or created_at
        waiting_expires_at = None
        if doc.get("status") == "LOBBY" and created_at is not None:
            waiting_expires_at = _iso(
                _as_utc(created_at)
                + timedelta(seconds=int(settings.waiting_room_expiry_seconds))
            )
        max_match_end_at = None
        if started_at is not None and int(settings.max_match_duration_seconds) > 0:
            max_match_end_at = _iso(
                _as_utc(started_at)
                + timedelta(seconds=int(settings.max_match_duration_seconds))
            )
        no_progress_deadline_at = None
        if (
            doc.get("status") == "IN_PROGRESS"
            and last_activity_at is not None
            and int(settings.no_progress_timeout_seconds) > 0
        ):
            no_progress_deadline_at = _iso(
                _as_utc(last_activity_at)
                + timedelta(seconds=int(settings.no_progress_timeout_seconds))
            )
        all_offline_abandon_at = None
        if doc.get("status") == "IN_PROGRESS":
            active_pids = [
                p.get("player_id")
                for p in players
                if not p.get("eliminated")
                and p.get("player_id")
                and p.get("player_id") not in bot_ids
            ]
            offline_map = doc.get("offline_since") or {}
            if active_pids and all(pid in offline_map for pid in active_pids):
                latest = max(_as_utc(offline_map[pid]) for pid in active_pids)
                all_offline_abandon_at = _iso(
                    latest
                    + timedelta(seconds=int(settings.all_offline_abandon_seconds))
                )
        return {
            "match_id": doc["match_id"],
            "name": doc.get("name") or "Ludo Battle Arena",
            "mode": doc.get("mode", "private"),
            "status": doc.get("status"),
            "ranked": bool(config.get("ranked", False)),
            "invite_code": doc.get("invite_code"),
            "host_player_id": doc.get("host_player_id"),
            "friendly_fire": bool(config.get("friendly_fire", False)),
            "time_limit_seconds": int(config.get("time_limit_seconds", 0)),
            "assignment_mode": config.get("assignment_mode", "MANUAL" if doc.get("mode") == "private" else None),
            "reconnect_window_seconds": int(config.get("reconnect_window_seconds", 60)),
            "board_version": config.get("board_version", self.board.version),
            "config": {
                "friendly_fire": bool(config.get("friendly_fire", False)),
                "time_limit_seconds": int(config.get("time_limit_seconds", 0)),
                "assignment_mode": config.get("assignment_mode", "MANUAL" if doc.get("mode") == "private" else None),
                "reconnect_window_seconds": int(config.get("reconnect_window_seconds", 60)),
                "board_version": config.get("board_version", self.board.version),
                "ranked": bool(config.get("ranked", False)),
            },
            "created_at": _iso(doc.get("created_at")),
            "started_at": _iso(doc.get("started_at")),
            "finished_at": _iso(doc.get("finished_at")),
            "updated_at": _iso(doc.get("updated_at")),
            "state_version": int(doc.get("state_version", 0)),
            "last_event_seq": int(doc.get("last_event_seq", 0)),
            "termination_reason": doc.get("termination_reason"),
            "cancelled_by": doc.get("cancelled_by"),
            "cancelled_at": _iso(doc.get("cancelled_at")),
            "cancellation_reason": doc.get("cancellation_reason"),
            "teams": teams,
            "players": players,
            "state": public_state,
            "legal_moves": legal_moves,
            "viewer_player_id": viewer_player_id,
            "presence": presence,
            "elimination_deadlines": elimination_deadlines,
            "eliminated_player_ids": sorted(eliminated_ids),
            "is_spectator": viewer_player_id in eliminated_ids,
            "waiting_expires_at": waiting_expires_at,
            "max_match_end_at": max_match_end_at,
            "no_progress_deadline_at": no_progress_deadline_at,
            "all_offline_abandon_at": all_offline_abandon_at,
            "stats_finalized_at": _iso(doc.get("stats_finalized_at")),
            "opportunity_started_at": _iso(doc.get("opportunity_started_at")),
            "turn_timeout_seconds": int(doc.get("turn_timeout_seconds") or settings.turn_timeout_seconds),
            "turn_started_at": _iso(doc.get("turn_started_at")),
            "turn_deadline_at": _iso(doc.get("turn_deadline_at")),
            "active_decision_id": doc.get("active_decision_id"),
            "decision_type": doc.get("decision_type"),
            "server_time": self.now().isoformat(),
        }

    def _preview(self, doc: dict[str, Any]) -> dict[str, Any]:
        teams = [self._lobby_team(t, hide_player_ids=True) for t in doc.get("teams", [])]
        open_seats = sum(1 for t in teams for s in t["seats"] if not s["filled"])
        config = doc.get("config", {})
        return {
            "match_id": doc["match_id"],
            "name": doc.get("name") or "Ludo Battle Arena",
            "mode": doc.get("mode", "private"),
            "status": doc.get("status"),
            "friendly_fire": bool(config.get("friendly_fire", False)),
            "time_limit_seconds": int(config.get("time_limit_seconds", 0)),
            "assignment_mode": config.get("assignment_mode", "MANUAL"),
            "teams": [
                {
                    key: team[key]
                    for key in (
                        "id",
                        "name",
                        "house_index",
                        "house_id",
                        "house_name",
                        "colour",
                        "colour_hex",
                        "seats",
                    )
                }
                for team in teams
            ],
            "open_seats": open_seats,
            "total_seats": sum(len(t["seats"]) for t in teams),
        }

    # ------------------------------------------------------------------
    # private rooms (lobby + invite code)
    # ------------------------------------------------------------------
    async def create_room(self, host_player_id: str, request: CreateMatchRequest) -> dict[str, Any]:
        if not host_player_id:
            raise MatchForbiddenError("Authentication required")
        now = self.now()
        teams_docs: list[dict[str, Any]] = []
        used_houses: set[int] = set()
        seen_players: set[str] = set()
        bot_player_ids: list[str] = []
        bot_count = 0
        random_houses = (
            self._assignment_rng.sample(range(self.board.house_count), len(request.teams))
            if request.assignment_mode == "RANDOM"
            else []
        )

        for idx, team_in in enumerate(request.teams, start=1):
            if request.assignment_mode == "RANDOM":
                house_index = random_houses[idx - 1]
            else:
                try:
                    house_index = self.board.house_index(team_in.house)
                except BoardConfigurationError as exc:
                    raise MatchValidationError(str(exc), code="UNKNOWN_HOUSE") from exc
            if house_index in used_houses:
                raise MatchValidationError(
                    "Active teams must occupy distinct houses", code="DUPLICATE_HOUSE"
                )
            used_houses.add(house_index)
            if not 1 <= len(team_in.players) <= 2:
                raise MatchValidationError("Each team must have 1 or 2 seats", code="INVALID_SEATS")
            seats: list[dict[str, Any]] = []
            seat_specs = list(team_in.players)
            if request.assignment_mode == "RANDOM":
                self._assignment_rng.shuffle(seat_specs)
            for seat_idx, seat in enumerate(seat_specs):
                display = (seat.display_name or "").strip() or None
                if seat.is_bot:
                    bot_count += 1
                    pid = self._new_bot_id()
                    while pid in seen_players:
                        pid = self._new_bot_id()
                    seen_players.add(pid)
                    bot_player_ids.append(pid)
                    display = display or f"AI Bot {bot_count}"
                    seats.append(
                        {
                            "seat": seat_idx,
                            "player_id": pid,
                            "display_name": display,
                            "is_bot": True,
                        }
                    )
                    continue
                pid = seat.player_id.strip() if isinstance(seat.player_id, str) else None
                pid = pid or None
                if pid is not None:
                    if pid in seen_players:
                        raise MatchValidationError(
                            f"Player {pid} is assigned to more than one seat",
                            code="DUPLICATE_PLAYER",
                        )
                    seen_players.add(pid)
                seats.append(
                    {
                        "seat": seat_idx,
                        "player_id": pid,
                        "display_name": display,
                        "is_bot": False,
                    }
                )
            house = self.board.houses[house_index]
            teams_docs.append(
                {
                    "id": f"team_{idx}",
                    "name": (team_in.name or "").strip() or house.name,
                    "house_index": house_index,
                    "house_id": house.id,
                    "seats": seats,
                }
            )

        # Auto-seat the host in the first open seat when not explicitly listed.
        if host_player_id not in seen_players:
            open_seats = [
                (team, seat)
                for team in teams_docs
                for seat in team["seats"]
                if seat["player_id"] is None
            ]
            if request.assignment_mode == "RANDOM" and open_seats:
                _, host_seat = self._assignment_rng.choice(open_seats)
                host_seat["player_id"] = host_player_id
                host_seat["display_name"] = (request.host_display_name or "").strip() or None
                seated = True
            else:
                seated = False
                # Manual mode keeps the established first-open-seat behavior.
                for team in teams_docs:
                    for seat in team["seats"]:
                        if seat["player_id"] is None:
                            seat["player_id"] = host_player_id
                            seat["display_name"] = (request.host_display_name or "").strip() or None
                            seated = True
                            break
                    if seated:
                        break
            if not seated:
                raise MatchValidationError(
                    "Host must occupy a seat or leave one open", code="HOST_NOT_SEATED"
                )
        else:
            for team in teams_docs:
                for seat in team["seats"]:
                    if seat["player_id"] == host_player_id and not seat["display_name"]:
                        seat["display_name"] = (request.host_display_name or "").strip() or None

        player_ids = [
            seat["player_id"]
            for team in teams_docs
            for seat in team["seats"]
            if seat["player_id"]
        ]
        if len(player_ids) > self.board.max_players:
            raise MatchValidationError("Maximum of 12 players exceeded", code="TOO_MANY_PLAYERS")

        match_id = self._new_match_id()
        invite_code = await self._new_invite_code()
        doc: dict[str, Any] = {
            "match_id": match_id,
            "name": (request.name or "").strip() or f"{host_player_id}'s Battle",
            "mode": "private",
            "invite_code": invite_code,
            "host_player_id": host_player_id,
            "player_ids": list(dict.fromkeys(player_ids)),
            "bot_player_ids": list(dict.fromkeys(bot_player_ids)),
            "status": "LOBBY",
            "revision": 0,
            "state_version": 0,
            "last_event_seq": 0,
            "config": {
                "seed": self._seed_factory(),
                "friendly_fire": bool(request.friendly_fire),
                "time_limit_seconds": int(request.time_limit_seconds),
                "assignment_mode": request.assignment_mode,
                "reconnect_window_seconds": 60,
                "board_version": self.board.version,
                "ranked": False,
            },
            "teams": teams_docs,
            "state": None,
            "created_at": now,
            "updated_at": now,
            "started_at": None,
            "finished_at": None,
            "termination_reason": None,
            "opportunity_started_at": None,
            "last_activity_at": now,
            "offline_since": {},
            "turn_timeout_seconds": int(settings.turn_timeout_seconds),
            "turn_started_at": None,
            "turn_deadline_at": None,
            "active_decision_id": None,
            "decision_type": None,
        }
        await self.repo.insert_match(doc)
        await self._audit(
            match_id,
            host_player_id,
            "ROOM_CREATED",
            now,
            {
                "houses": [t["house_id"] for t in teams_docs],
                "friendly_fire": doc["config"]["friendly_fire"],
            },
        )
        await self._schedule_waiting_job(match_id, now)
        await self._notify(match_id, doc, [], "room_created")
        return self._view(doc, host_player_id)

    async def add_bot(
        self,
        actor_player_id: str,
        match_id: str,
        *,
        team_id: Optional[str] = None,
        seat_index: Optional[int] = None,
        display_name: Optional[str] = None,
    ) -> dict[str, Any]:
        """Fill one open lobby seat with an AI-controlled player (host only)."""
        async with self._lock_for(match_id):
            doc = await self.repo.get_match(match_id)
            if doc is None:
                raise MatchNotFoundError("Match not found")
            if actor_player_id != doc.get("host_player_id"):
                raise MatchForbiddenError("Only the host may add AI players", code="HOST_ONLY")
            if doc.get("status") != "LOBBY":
                raise MatchConflictError(
                    "AI players can only be added while the room is waiting",
                    code="ROOM_NOT_IN_LOBBY",
                )
            now = self.now()
            teams = copy.deepcopy(doc["teams"])
            assignment_mode = doc.get("config", {}).get("assignment_mode", "MANUAL")
            target: Optional[dict[str, Any]] = None
            chosen: Optional[dict[str, Any]] = None
            if assignment_mode == "RANDOM":
                if team_id is not None or seat_index is not None:
                    raise MatchValidationError(
                        "Seat selection is disabled for random assignment",
                        code="RANDOM_ASSIGNMENT_LOCKED",
                    )
                open_seats = [
                    (team, seat)
                    for team in teams
                    for seat in team["seats"]
                    if seat.get("player_id") is None
                ]
                if not open_seats:
                    raise MatchConflictError("Room is full", code="ROOM_FULL")
                target, chosen = self._assignment_rng.choice(open_seats)
            elif team_id:
                target = next((t for t in teams if t["id"] == team_id), None)
                if target is None:
                    raise MatchValidationError(f"Unknown team: {team_id}", code="UNKNOWN_TEAM")
                if seat_index is not None:
                    chosen = next(
                        (
                            s
                            for s in target["seats"]
                            if s.get("player_id") is None and s["seat"] == seat_index
                        ),
                        None,
                    )
                    if chosen is None:
                        raise MatchConflictError(
                            "Selected seat is unavailable", code="SEAT_UNAVAILABLE"
                        )
                else:
                    chosen = next(
                        (s for s in target["seats"] if s.get("player_id") is None), None
                    )
                    if chosen is None:
                        raise MatchConflictError("Team is full", code="TEAM_FULL")
            elif seat_index is not None:
                raise MatchValidationError("Choose a team before choosing a seat", code="TEAM_REQUIRED")
            else:
                target = next(
                    (
                        t
                        for t in teams
                        if any(s.get("player_id") is None for s in t["seats"])
                    ),
                    None,
                )
                if target is None:
                    raise MatchConflictError("Room is full", code="ROOM_FULL")
                chosen = next(s for s in target["seats"] if s.get("player_id") is None)

            existing_ids = {
                s["player_id"] for t in teams for s in t["seats"] if s.get("player_id")
            }
            bot_id = self._new_bot_id()
            while bot_id in existing_ids:
                bot_id = self._new_bot_id()
            existing_bots = self._bot_ids({**doc, "teams": teams})
            bot_name = (display_name or "").strip() or f"AI Bot {len(existing_bots) + 1}"
            chosen["player_id"] = bot_id
            chosen["display_name"] = bot_name
            chosen["is_bot"] = True
            player_ids = [
                s["player_id"] for t in teams for s in t["seats"] if s.get("player_id")
            ]
            bot_player_ids = list(
                dict.fromkeys([*(doc.get("bot_player_ids") or []), bot_id])
            )
            updated = await self.repo.update_match(
                match_id,
                doc["revision"],
                {
                    "teams": teams,
                    "player_ids": player_ids,
                    "bot_player_ids": bot_player_ids,
                    "updated_at": now,
                },
            )
            if not updated:
                raise MatchConflictError("Concurrent update; retry", code="CONCURRENT_UPDATE")
            await self._audit(
                match_id,
                actor_player_id,
                "BOT_ADDED",
                now,
                {"team_id": target["id"], "seat": chosen["seat"], "bot_player_id": bot_id},
            )
            new_doc = {
                **doc,
                "teams": teams,
                "player_ids": player_ids,
                "bot_player_ids": bot_player_ids,
                "updated_at": now,
                "revision": doc["revision"] + 1,
            }
            await self._notify(match_id, new_doc, [], "bot_added")
            return self._view(new_doc, actor_player_id)

    async def preview_invite(self, invite_code: str) -> dict[str, Any]:
        doc = await self.repo.get_match_by_invite_code(invite_code.strip().upper())
        if doc is None:
            raise MatchNotFoundError("Invalid invite code", code="INVITE_NOT_FOUND")
        return self._preview(doc)

    async def join_by_invite_code(
        self,
        player_id: str,
        invite_code: str,
        *,
        team_id: Optional[str] = None,
        seat_index: Optional[int] = None,
        display_name: Optional[str] = None,
    ) -> dict[str, Any]:
        found = await self.repo.get_match_by_invite_code(invite_code.strip().upper())
        if found is None:
            raise MatchNotFoundError("Invalid invite code", code="INVITE_NOT_FOUND")
        match_id = found["match_id"]
        async with self._lock_for(match_id):
            doc = await self.repo.get_match(match_id)
            if doc is None:
                raise MatchNotFoundError("Match not found")
            now = self.now()
            if player_id in doc.get("player_ids", []):
                # Already seated: refresh a missing display name, then return the view.
                clean_name = (display_name or "").strip() or None
                if clean_name:
                    teams = copy.deepcopy(doc["teams"])
                    changed = False
                    for team in teams:
                        for seat in team["seats"]:
                            if seat["player_id"] == player_id and not seat.get("display_name"):
                                seat["display_name"] = clean_name
                                changed = True
                    if changed:
                        updated = await self.repo.update_match(
                            match_id, doc["revision"], {"teams": teams, "updated_at": now}
                        )
                        if updated:
                            doc = {**doc, "teams": teams, "updated_at": now, "revision": doc["revision"] + 1}
                            await self._notify(match_id, doc, [], "player_joined")
                return self._view(doc, player_id)

            if doc.get("status") != "LOBBY":
                raise MatchConflictError(
                    "Room is no longer accepting players", code="ROOM_NOT_IN_LOBBY"
                )
            teams = copy.deepcopy(doc["teams"])
            target: Optional[dict[str, Any]] = None
            if doc.get("config", {}).get("assignment_mode", "MANUAL") == "RANDOM":
                if team_id is not None or seat_index is not None:
                    raise MatchValidationError(
                        "Team selection is disabled for random assignment",
                        code="RANDOM_ASSIGNMENT_LOCKED",
                    )
                open_seats = [
                    (team, seat)
                    for team in teams
                    for seat in team["seats"]
                    if seat.get("player_id") is None
                ]
                if not open_seats:
                    raise MatchConflictError("Room is full", code="ROOM_FULL")
                target, seat = self._assignment_rng.choice(open_seats)
            elif team_id:
                target = next((t for t in teams if t["id"] == team_id), None)
                if target is None:
                    raise MatchValidationError(f"Unknown team: {team_id}", code="UNKNOWN_TEAM")
                if all(seat.get("player_id") for seat in target["seats"]):
                    raise MatchConflictError("Team is full", code="TEAM_FULL")
                if seat_index is not None and not any(
                    seat["seat"] == seat_index and seat.get("player_id") is None
                    for seat in target["seats"]
                ):
                    raise MatchConflictError("Selected seat is unavailable", code="SEAT_UNAVAILABLE")
            elif seat_index is not None:
                raise MatchValidationError("Choose a team before choosing a seat", code="TEAM_REQUIRED")
            else:
                target = next(
                    (t for t in teams if any(seat.get("player_id") is None for seat in t["seats"])),
                    None,
                )
                if target is None:
                    raise MatchConflictError("Room is full", code="ROOM_FULL")
            if doc.get("config", {}).get("assignment_mode", "MANUAL") != "RANDOM":
                seat = next(
                    s for s in target["seats"]
                    if s.get("player_id") is None
                    and (seat_index is None or s["seat"] == seat_index)
                )
            seat["player_id"] = player_id
            seat["display_name"] = (display_name or "").strip() or None
            player_ids = [
                s["player_id"]
                for t in teams
                for s in t["seats"]
                if s.get("player_id")
            ]
            updated = await self.repo.update_match(
                match_id,
                doc["revision"],
                {"teams": teams, "player_ids": player_ids, "updated_at": now},
            )
            if not updated:
                raise MatchConflictError("Concurrent update; retry", code="CONCURRENT_UPDATE")
            await self._audit(
                match_id, player_id, "PLAYER_JOINED", now, {"team_id": target["id"], "seat": seat["seat"]}
            )
            new_doc = {
                **doc,
                "teams": teams,
                "player_ids": player_ids,
                "updated_at": now,
                "revision": doc["revision"] + 1,
            }
            await self._notify(match_id, new_doc, [], "player_joined")
            return self._view(new_doc, player_id)

    async def start_match(self, actor_player_id: str, match_id: str) -> dict[str, Any]:
        view = await self._start_match_locked(actor_player_id, match_id)
        if self._bot_turn_in_view(view):
            self._schedule_bot_advance(match_id)
        return view

    async def _start_match_locked(
        self, actor_player_id: str, match_id: str
    ) -> dict[str, Any]:
        async with self._lock_for(match_id):
            doc = await self.repo.get_match(match_id)
            if doc is None:
                raise MatchNotFoundError("Match not found")
            if actor_player_id != doc.get("host_player_id"):
                raise MatchForbiddenError("Only the host may start the match", code="HOST_ONLY")
            if doc.get("status") == "IN_PROGRESS":
                return self._view(doc, actor_player_id)
            if doc.get("status") != "LOBBY":
                raise MatchConflictError("Room is closed", code="ROOM_CLOSED")

            kept_teams: list[dict[str, Any]] = []
            team_specs: list[TeamSpec] = []
            for team in doc.get("teams", []):
                filled = sorted(
                    (s for s in team["seats"] if s.get("player_id")),
                    key=lambda s: s["seat"],
                )
                if not filled:
                    continue
                players = tuple(
                    PlayerSpec(
                        id=s["player_id"],
                        name=(s.get("display_name") or "").strip() or s["player_id"],
                    )
                    for s in filled
                )
                team_specs.append(
                    TeamSpec(
                        id=team["id"],
                        name=team["name"],
                        house=team["house_index"],
                        players=players,
                    )
                )
                kept_teams.append(
                    {
                        "id": team["id"],
                        "name": team["name"],
                        "house_index": team["house_index"],
                        "house_id": team["house_id"],
                        "seats": [
                            {
                                "seat": seat_idx,
                                "player_id": player.id,
                                "display_name": player.name,
                                "is_bot": bool(filled[seat_idx].get("is_bot")),
                            }
                            for seat_idx, player in enumerate(players)
                        ],
                    }
                )
            if len(team_specs) < 2:
                raise MatchValidationError(
                    "At least two teams with at least one player are required to start",
                    code="NOT_ENOUGH_TEAMS",
                )
            player_ids = [
                s["player_id"] for team in kept_teams for s in team["seats"] if s.get("player_id")
            ]
            bot_player_ids = [
                s["player_id"]
                for team in kept_teams
                for s in team["seats"]
                if s.get("player_id") and s.get("is_bot")
            ]
            config = doc["config"]
            try:
                result: CreationResult = self.engine.create_match(
                    match_id=match_id,
                    seed=int(config["seed"]),
                    teams=team_specs,
                    friendly_fire=bool(config.get("friendly_fire", False)),
                    time_limit_seconds=int(config.get("time_limit_seconds", 0)),
                    reconnect_window_seconds=int(config.get("reconnect_window_seconds", 60)),
                )
            except ArenaEngineError as exc:
                raise map_engine_error(exc) from exc

            now = self.now()
            set_fields: dict[str, Any] = {
                "teams": kept_teams,
                "player_ids": player_ids,
                "bot_player_ids": bot_player_ids,
                "state": state_to_dict(result.state),
                "status": "IN_PROGRESS",
                "state_version": result.state.version,
                "last_event_seq": result.state.last_event_seq,
                "started_at": now,
                "updated_at": now,
                "last_activity_at": now,
                "opportunity_started_at": now,
                "offline_since": {},
                "turn_timeout_seconds": int(settings.turn_timeout_seconds),
                "turn_started_at": now,
                "turn_deadline_at": (now + timedelta(seconds=int(settings.turn_timeout_seconds))),
                "active_decision_id": str(uuid.uuid4()),
                "decision_type": "ROLL_DICE",
            }
            updated = await self.repo.update_match(match_id, doc["revision"], set_fields)
            if not updated:
                raise MatchConflictError("Concurrent update; retry", code="CONCURRENT_UPDATE")
            events = self._event_docs(match_id, result.events, result.state.version, now)
            await self.repo.insert_events(events)
            await self._audit(
                match_id,
                actor_player_id,
                "MATCH_STARTED",
                now,
                {"houses": [t["house_id"] for t in kept_teams], "players": len(player_ids)},
            )
            await self._schedule_active_jobs(
                match_id,
                now,
                now,
                set_fields["turn_deadline_at"],
                version=result.state.version,
            )
            new_doc = {**doc, **set_fields, "revision": doc["revision"] + 1}
            await self._notify(
                match_id,
                new_doc,
                [event.to_dict() for event in result.events],
                "match_started",
            )
            return self._view(new_doc, actor_player_id)

    async def cancel_match(
        self,
        actor_player_id: str,
        match_id: str,
        *,
        reason: Optional[str] = None,
    ) -> dict[str, Any]:
        """Cancel a waiting (LOBBY) arena. Host-only and atomic.

        Only the host may cancel, and only while the arena is still waiting.
        A repeat cancellation by the host is idempotent and returns the
        originally stored cancellation metadata without overwriting it.
        """
        async with self._lock_for(match_id):
            doc = await self.repo.get_match(match_id)
            if doc is None:
                raise MatchNotFoundError("Match not found")
            if actor_player_id != doc.get("host_player_id"):
                raise MatchForbiddenError(
                    "Only the arena host may cancel it", code="HOST_ONLY"
                )
            status = doc.get("status")
            if status == "CANCELLED":
                return self._view(doc, actor_player_id)
            if status != "LOBBY":
                raise MatchConflictError(
                    "Only a waiting arena can be cancelled", code="MATCH_NOT_CANCELLABLE"
                )

            now = self.now()
            clean_reason = (reason or "").strip() or None
            if clean_reason is not None and len(clean_reason) > 200:
                raise MatchValidationError(
                    "Cancellation reason must be at most 200 characters",
                    code="REASON_TOO_LONG",
                )
            set_fields: dict[str, Any] = {
                "status": "CANCELLED",
                "cancelled_by": actor_player_id,
                "cancelled_at": now,
                "cancellation_reason": clean_reason,
                "updated_at": now,
                "last_activity_at": now,
                # Monotonic snapshot version so late lobby broadcasts can
                # never overwrite the terminal CANCELLED view on clients.
                "state_version": int(doc.get("state_version", 0)) + 1,
            }
            updated = await self.repo.cancel_match(match_id, actor_player_id, set_fields)
            if not updated:
                # A concurrent transition won the race (start/join/cancel).
                latest = await self.repo.get_match(match_id)
                if latest is None:
                    raise MatchNotFoundError("Match not found")
                if actor_player_id != latest.get("host_player_id"):
                    raise MatchForbiddenError(
                        "Only the arena host may cancel it", code="HOST_ONLY"
                    )
                if latest.get("status") == "CANCELLED":
                    return self._view(latest, actor_player_id)
                raise MatchConflictError(
                    "Only a waiting arena can be cancelled", code="MATCH_NOT_CANCELLABLE"
                )

            new_doc = {
                **doc,
                **set_fields,
                "revision": int(doc.get("revision", 0)) + 1,
            }
            await self._audit(
                match_id,
                actor_player_id,
                "ARENA_CANCELLED",
                now,
                {"reason": clean_reason},
            )
            # Broadcast only after the durable conditional update commits.
            await self._notify(match_id, new_doc, [], "arena_cancelled")
            return self._view(new_doc, actor_player_id)

    # ------------------------------------------------------------------
    # public matchmaking (H-1 balanced houses)
    # ------------------------------------------------------------------
    async def enqueue(self, player_id: str, request: EnqueueRequest) -> dict[str, Any]:
        async with self._queue_lock:
            now = self.now()
            existing = await self.repo.get_queue_entry(player_id)
            clean_name = (request.display_name or "").strip() or None
            same_criteria = (
                existing is not None
                and existing.get("status") == "waiting"
                and existing.get("team_count") == request.team_count
                and existing.get("friendly_fire") == request.friendly_fire
                and existing.get("time_limit_seconds") == request.time_limit_seconds
            )
            if same_criteria:
                if clean_name and clean_name != existing.get("display_name"):
                    existing = {
                        **existing,
                        "display_name": clean_name,
                        "updated_at": now,
                        "revision": int(existing.get("revision", 0)) + 1,
                    }
                    await self.repo.upsert_queue_entry(existing)
            else:
                entry: dict[str, Any] = {
                    "player_id": player_id,
                    "display_name": clean_name or (existing or {}).get("display_name"),
                    "team_count": int(request.team_count),
                    "friendly_fire": bool(request.friendly_fire),
                    "time_limit_seconds": int(request.time_limit_seconds),
                    "status": "waiting",
                    "match_id": None,
                    "joined_at": now,
                    "updated_at": now,
                    "revision": int((existing or {}).get("revision", -1)) + 1,
                }
                await self.repo.upsert_queue_entry(entry)
            await self._matchmake_locked(now)
            return await self._queue_status(player_id, include_match=True)

    async def queue_status(self, player_id: str) -> dict[str, Any]:
        async with self._queue_lock:
            return await self._queue_status(player_id, include_match=True)

    async def _queue_status(self, player_id: str, *, include_match: bool = False) -> dict[str, Any]:
        entry = await self.repo.get_queue_entry(player_id)
        if entry is None or entry.get("status") in ("cancelled",):
            return {"status": "idle", "player_id": player_id}
        status = entry.get("status")
        if status == "waiting":
            waiting = await self.repo.list_waiting_queue()
            position = next(
                (i + 1 for i, e in enumerate(waiting) if e["player_id"] == player_id), 1
            )
            return {
                "status": "waiting",
                "player_id": player_id,
                "position": position,
                "queue_size": len(waiting),
                "criteria": {
                    "team_count": entry["team_count"],
                    "friendly_fire": entry["friendly_fire"],
                    "time_limit_seconds": entry["time_limit_seconds"],
                },
            }
        match_id = entry.get("match_id")
        if match_id:
            doc = await self.repo.get_match(match_id)
            if doc is not None and player_id in doc.get("player_ids", []):
                if include_match:
                    return {
                        "status": "matched",
                        "player_id": player_id,
                        "match_id": match_id,
                        "match": self._view(doc, player_id),
                    }
                return {"status": "matched", "player_id": player_id, "match_id": match_id}
        return {"status": status or "idle", "player_id": player_id, "match_id": match_id}

    async def cancel_queue(self, player_id: str) -> dict[str, Any]:
        async with self._queue_lock:
            entry = await self.repo.get_queue_entry(player_id)
            if entry is None or entry.get("status") in ("cancelled",):
                return {"status": "idle", "player_id": player_id}
            if entry.get("status") in ("matching", "matched"):
                raise MatchConflictError(
                    "Already matched; cancel is no longer possible", code="ALREADY_MATCHED"
                )
            await self.repo.cancel_queue_entry(player_id)
            return {"status": "cancelled", "player_id": player_id}

    async def _matchmake_locked(self, now: datetime) -> list[str]:
        created: list[str] = []
        while True:
            entries = await self.repo.list_waiting_queue()
            if len(entries) < 2:
                break
            chosen: Optional[tuple[dict[str, Any], list[dict[str, Any]]]] = None
            for anchor in entries:
                need = int(anchor["team_count"])
                compatible = [
                    e
                    for e in entries
                    if e["team_count"] == need
                    and e["friendly_fire"] == anchor["friendly_fire"]
                    and e["time_limit_seconds"] == anchor["time_limit_seconds"]
                ]
                if len(compatible) >= need:
                    chosen = (anchor, compatible[:need])
                    break
            if chosen is None:
                break
            anchor, selected = chosen
            match_id = self._new_match_id()
            claimed = await self.repo.claim_queue_entries(
                [e["player_id"] for e in selected], match_id
            )
            if not claimed:
                continue
            try:
                doc, result = self._build_public_match(match_id, anchor, selected, now)
                await self.repo.insert_match(doc)
                await self.repo.insert_events(
                    self._event_docs(match_id, result.events, result.state.version, now)
                )
                await self.repo.mark_queue_entries_matched(match_id)
                await self._audit(
                    match_id,
                    anchor["player_id"],
                    "PUBLIC_MATCH_CREATED",
                    now,
                    {
                        "team_count": anchor["team_count"],
                        "houses": [t["house_id"] for t in doc["teams"]],
                        "friendly_fire": anchor["friendly_fire"],
                    },
                )
                await self._schedule_active_jobs(
                    match_id,
                    now,
                    now,
                    doc.get("turn_deadline_at"),
                    version=result.state.version,
                )
                created.append(match_id)
            except Exception:
                await self.repo.release_queue_entries(match_id)
                raise
        return created

    def _build_public_match(
        self,
        match_id: str,
        anchor: dict[str, Any],
        selected: list[dict[str, Any]],
        now: datetime,
    ) -> tuple[dict[str, Any], CreationResult]:
        team_count = int(anchor["team_count"])
        # Public matchmaking keeps the established H-1 balanced house order.
        house_ids = balanced_house_ids(team_count, self.board)
        team_specs: list[TeamSpec] = []
        teams_docs: list[dict[str, Any]] = []
        player_ids: list[str] = []
        for idx, (entry, house_id) in enumerate(zip(selected, house_ids), start=1):
            house_index = self.board.house_index(house_id)
            house = self.board.houses[house_index]
            pid = entry["player_id"]
            display = (entry.get("display_name") or "").strip() or f"Player {idx}"
            team_id = f"team_{idx}"
            team_specs.append(
                TeamSpec(
                    id=team_id,
                    name=house.name,
                    house=house_index,
                    players=(PlayerSpec(id=pid, name=display),),
                )
            )
            teams_docs.append(
                {
                    "id": team_id,
                    "name": house.name,
                    "house_index": house_index,
                    "house_id": house.id,
                    "seats": [{"seat": 0, "player_id": pid, "display_name": display}],
                }
            )
            player_ids.append(pid)

        seed = int(self._seed_factory())
        try:
            result = self.engine.create_match(
                match_id=match_id,
                seed=seed,
                teams=team_specs,
                friendly_fire=bool(anchor["friendly_fire"]),
                time_limit_seconds=int(anchor["time_limit_seconds"]),
                reconnect_window_seconds=60,
            )
        except ArenaEngineError as exc:
            raise map_engine_error(exc) from exc

        doc: dict[str, Any] = {
            "match_id": match_id,
            "name": "Public Battle",
            "mode": "public",
            "host_player_id": anchor["player_id"],
            "player_ids": player_ids,
            "status": "IN_PROGRESS",
            "revision": 0,
            "state_version": result.state.version,
            "last_event_seq": result.state.last_event_seq,
            "config": {
                "seed": seed,
                "friendly_fire": bool(anchor["friendly_fire"]),
                "time_limit_seconds": int(anchor["time_limit_seconds"]),
                "reconnect_window_seconds": 60,
                "board_version": self.board.version,
                "ranked": True,
                "assignment_mode": "RANDOM",
            },
            "teams": teams_docs,
            "state": state_to_dict(result.state),
            "created_at": now,
            "updated_at": now,
            "started_at": now,
            "finished_at": None,
            "termination_reason": None,
            "opportunity_started_at": now,
            "last_activity_at": now,
            "offline_since": {},
            "turn_timeout_seconds": int(settings.turn_timeout_seconds),
            "turn_started_at": now,
            "turn_deadline_at": now + timedelta(seconds=int(settings.turn_timeout_seconds)),
            "active_decision_id": str(uuid.uuid4()),
            "decision_type": "ROLL_DICE",
            "cancelled_by": None,
            "cancelled_at": None,
            "cancellation_reason": None,
            "stats_finalized_at": None,
        }
        return doc, result

    # ------------------------------------------------------------------
    # reads
    # ------------------------------------------------------------------
    async def get_match(self, match_id: str, viewer_player_id: str) -> dict[str, Any]:
        doc = await self.repo.get_match(match_id)
        if doc is None:
            raise MatchNotFoundError("Match not found")
        if viewer_player_id not in doc.get("player_ids", []):
            raise MatchForbiddenError("You are not a participant in this match")
        return self._view(doc, viewer_player_id)

    async def list_matches(self, player_id: str) -> list[dict[str, Any]]:
        docs = await self.repo.list_matches_for_player(player_id)
        return [self._view(doc, player_id) for doc in docs]

    async def recover_active_match(
        self, player_id: str, *, match_id: Optional[str] = None
    ) -> dict[str, Any]:
        """Return an authenticated player's authoritative recoverable match.

        A supplied browser hint is never sufficient for access: membership is
        checked against Mongo's match document before building the view.
        Without a hint, prefer a lobby or live game over historical matches.
        """
        hinted_doc: Optional[dict[str, Any]] = None
        if match_id:
            hinted_doc = await self.repo.get_match(match_id)
            if hinted_doc is None:
                raise MatchNotFoundError("Match not found")
            if player_id not in hinted_doc.get("player_ids", []):
                raise MatchForbiddenError("You are not a participant in this match")

        active = await self.repo.find_active_match_for_player(player_id)
        if active is not None:
            return {
                "status": str(active["status"]).lower(),
                "match": self._view(active, player_id),
            }

        # A client hint may recover the completed result after a refresh, but
        # it must not shadow a newer active match or revive cancelled/expired
        # records. Membership remains mandatory for every hinted document.
        if hinted_doc is not None and hinted_doc.get("status") in ("COMPLETED", "ABANDONED"):
            return {
                "status": str(hinted_doc["status"]).lower(),
                "match": self._view(hinted_doc, player_id),
            }
        return {"status": "none"}

    async def get_events(
        self, match_id: str, viewer_player_id: str, since_seq: int = 0
    ) -> dict[str, Any]:
        doc = await self.repo.get_match(match_id)
        if doc is None:
            raise MatchNotFoundError("Match not found")
        if viewer_player_id not in doc.get("player_ids", []):
            raise MatchForbiddenError("You are not a participant in this match")
        events = await self.repo.get_events(match_id, since_seq=max(0, int(since_seq)))
        return {
            "match_id": match_id,
            "events": events,
            "last_event_seq": int(doc.get("last_event_seq", 0)),
            "state_version": int(doc.get("state_version", 0)),
        }

    async def get_audit(self, match_id: str, viewer_player_id: str) -> list[dict[str, Any]]:
        doc = await self.repo.get_match(match_id)
        if doc is None:
            raise MatchNotFoundError("Match not found")
        if viewer_player_id not in doc.get("player_ids", []):
            raise MatchForbiddenError("You are not a participant in this match")
        return await self.repo.list_audit(match_id)

    # ------------------------------------------------------------------
    # player actions (idempotent + optimistic concurrency)
    # ------------------------------------------------------------------
    async def roll_dice(
        self,
        match_id: str,
        player_id: str,
        client_action_id: str,
        expected_version: Optional[int] = None,
    ) -> dict[str, Any]:
        return await self._action(
            match_id=match_id,
            actor_player_id=player_id,
            client_action_id=client_action_id,
            action="roll_dice",
            payload={},
            expected_version=expected_version,
            apply_fn=lambda state: self.engine.roll_dice(state, player_id),
        )

    async def move_token(
        self,
        match_id: str,
        player_id: str,
        client_action_id: str,
        token_index: int,
        route: Optional[str] = None,
        expected_version: Optional[int] = None,
    ) -> dict[str, Any]:
        def apply(state):
            effective_route = self._resolve_route(state, token_index, route)
            return self.engine.move_token(state, player_id, token_index, effective_route)

        return await self._action(
            match_id=match_id,
            actor_player_id=player_id,
            client_action_id=client_action_id,
            action="move_token",
            payload={"token_index": token_index, "route": route},
            expected_version=expected_version,
            apply_fn=apply,
        )

    def _resolve_route(self, state, token_index: int, route: Optional[str]) -> str:
        if state.phase != TurnPhase.AWAITING_MOVE or state.dice_value is None:
            raise MatchValidationError(
                "No pending dice value; roll first", code="NO_PENDING_ROLL"
            )
        if route is not None:
            return route
        options = [o for o in self.engine.legal_moves(state) if o.token_index == token_index]
        routes = {o.route.value for o in options}
        if len(routes) == 1:
            return next(iter(routes))
        if not routes:
            raise MatchValidationError(
                "No legal move exists for that token", code="INVALID_ACTION"
            )
        raise MatchValidationError(
            "Multiple routes are legal for that token; specify route",
            code="ROUTE_REQUIRED",
            details={"routes": sorted(routes)},
        )

    async def skip_turn(
        self,
        match_id: str,
        player_id: str,
        client_action_id: str,
        expected_version: Optional[int] = None,
    ) -> dict[str, Any]:
        return await self._action(
            match_id=match_id,
            actor_player_id=player_id,
            client_action_id=client_action_id,
            action="skip_turn",
            payload={},
            expected_version=expected_version,
            apply_fn=lambda state: self.engine.skip_turn(state, player_id, reason="SKIP"),
        )

    async def abandon_team(
        self,
        match_id: str,
        player_id: str,
        client_action_id: str,
        team_id: Optional[str] = None,
        expected_version: Optional[int] = None,
    ) -> dict[str, Any]:
        def apply(state):
            own_team = state.team_of_player(player_id)
            resolved = team_id or (own_team.id if own_team is not None else None)
            if resolved is None:
                raise MatchValidationError("No team specified", code="TEAM_REQUIRED")
            if own_team is None or own_team.id != resolved:
                raise MatchForbiddenError(
                    "Players may only abandon their own team", code="OWN_TEAM_ONLY"
                )
            # Explicit abandon removes this player only; a duo teammate keeps
            # playing and the team retires only when all members have abandoned.
            return self.engine.abandon_player(state, player_id, player_id, reason="ABANDONED")

        return await self._action(
            match_id=match_id,
            actor_player_id=player_id,
            client_action_id=client_action_id,
            action="abandon_team",
            payload={"team_id": team_id},
            expected_version=expected_version,
            apply_fn=apply,
            audit_action="TEAM_ABANDONED",
        )

    async def terminate_match(
        self,
        match_id: str,
        player_id: str,
        client_action_id: str,
        reason: str = "ADMIN",
        expected_version: Optional[int] = None,
    ) -> dict[str, Any]:
        if reason != "ADMIN":
            raise MatchValidationError(
                "Only ADMIN termination is accepted from players", code="UNSUPPORTED_REASON"
            )

        def guard(doc: dict[str, Any]) -> None:
            if player_id != doc.get("host_player_id"):
                raise MatchForbiddenError(
                    "Only the room host may terminate with ADMIN", code="HOST_ONLY"
                )

        return await self._action(
            match_id=match_id,
            actor_player_id=player_id,
            client_action_id=client_action_id,
            action="terminate_match",
            payload={"reason": "ADMIN"},
            expected_version=expected_version,
            apply_fn=lambda state: self.engine.terminate_match(state, player_id, reason="ADMIN"),
            guard=guard,
            audit_action="MATCH_TERMINATED",
            audit_details={"reason": "ADMIN"},
        )

    def _replay(
        self,
        existing: dict[str, Any],
        actor_player_id: str,
        action: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        if (
            existing.get("actor_player_id") != actor_player_id
            or existing.get("action") != action
            or existing.get("payload") != payload
        ):
            raise MatchConflictError(
                "client_action_id was already used for a different action",
                code="IDEMPOTENCY_KEY_REUSED",
            )
        if not existing.get("response"):
            raise MatchConflictError(
                "An action with this client_action_id is still being processed",
                code="ACTION_IN_FLIGHT",
            )
        return {**copy.deepcopy(existing["response"]), "replayed": True}

    async def _action(
        self,
        *,
        match_id: str,
        actor_player_id: str,
        client_action_id: str,
        action: str,
        payload: dict[str, Any],
        expected_version: Optional[int],
        apply_fn: Callable[[Any], Any],
        guard: Optional[Callable[[dict[str, Any]], None]] = None,
        audit_action: Optional[str] = None,
        audit_details: Optional[dict[str, Any]] = None,
        system: bool = False,
        advance_bots: bool = True,
    ) -> dict[str, Any]:
        """Apply one action, then let any consecutive AI turns play out.

        Bot advancement happens after the per-match action lock has been
        released so the bot loop can safely re-enter ``_action``.
        """
        response = await self._apply_action(
            match_id=match_id,
            actor_player_id=actor_player_id,
            client_action_id=client_action_id,
            action=action,
            payload=payload,
            expected_version=expected_version,
            apply_fn=apply_fn,
            guard=guard,
            audit_action=audit_action,
            audit_details=audit_details,
            system=system,
        )
        if advance_bots and self._bot_turn_in_view(response.get("match")):
            self._schedule_bot_advance(match_id)
        return response

    async def _advance_bots_once(
        self, match_id: str, *, expected_version: Optional[int] = None
    ) -> str:
        """Commit at most one AI action; return done/idle/retry/stale.

        Selection only uses engine-generated legal moves, so a bot can never
        perform an illegal action.  Action ids are deterministic per state
        version and action kind, making retries and multi-process sweeps
        idempotent.
        """
        async with self._bot_lock_for(match_id):
            doc = await self.repo.get_match(match_id)
            if not self._doc_has_bot_turn(doc):
                return "idle"
            state_dict = doc.get("state") or {}
            if expected_version is not None and int(state_dict.get("version", 0)) != expected_version:
                return "stale"
            current_player = state_dict.get("current_player_id")
            state = state_from_dict(state_dict)
            try:
                choice = choose_bot_action(state, self.board)
            except Exception:  # noqa: BLE001 - never crash action/sweep paths
                logger.exception("Bot decision failed for %s", match_id)
                return "idle"
            if choice is None:
                return "idle"
            kind, option = choice
            action_id = f"auto-bot:{match_id}:{state.version}:{kind}"
            try:
                if kind == "roll_dice":
                    await self._action(
                        match_id=match_id,
                        actor_player_id=current_player,
                        client_action_id=action_id,
                        action="roll_dice",
                        payload={},
                        expected_version=None,
                        apply_fn=lambda s, pid=current_player: self.engine.roll_dice(s, pid),
                        system=True,
                        advance_bots=False,
                    )
                elif kind == "move_token" and option is not None:
                    token_index = option.token_index
                    route = option.route.value
                    await self._action(
                        match_id=match_id,
                        actor_player_id=current_player,
                        client_action_id=action_id,
                        action="move_token",
                        payload={"token_index": token_index, "route": route},
                        expected_version=None,
                        apply_fn=lambda s, pid=current_player, ti=token_index, r=route: (
                            self.engine.move_token(s, pid, ti, r)
                        ),
                        system=True,
                        advance_bots=False,
                    )
                else:
                    await self._action(
                        match_id=match_id,
                        actor_player_id=current_player,
                        client_action_id=action_id,
                        action="skip_turn",
                        payload={},
                        expected_version=None,
                        apply_fn=lambda s, pid=current_player: self.engine.skip_turn(
                            s, pid, reason="SKIP"
                        ),
                        system=True,
                        advance_bots=False,
                    )
            except MatchServiceError as exc:
                if exc.code == "CONCURRENT_UPDATE":
                    return "retry"
                if exc.code in (
                    "MATCH_COMPLETE",
                    "MATCH_NOT_ACTIVE",
                    "ACTION_IN_FLIGHT",
                    "STALE_STATE",
                ):
                    return "idle"
                logger.warning(
                    "Bot action failed for %s (%s): %s",
                    match_id,
                    current_player,
                    exc,
                )
                return "idle"
            except ArenaEngineError as exc:
                logger.warning("Bot engine action failed for %s: %s", match_id, exc)
                return "idle"
            return "done"

    async def _apply_action(
        self,
        *,
        match_id: str,
        actor_player_id: str,
        client_action_id: str,
        action: str,
        payload: dict[str, Any],
        expected_version: Optional[int],
        apply_fn: Callable[[Any], Any],
        guard: Optional[Callable[[dict[str, Any]], None]] = None,
        audit_action: Optional[str] = None,
        audit_details: Optional[dict[str, Any]] = None,
        system: bool = False,
    ) -> dict[str, Any]:
        if not isinstance(client_action_id, str) or not 1 <= len(client_action_id) <= _MAX_ACTION_ID_LENGTH:
            raise MatchValidationError("client_action_id is required", code="INVALID_ACTION_ID")
        async with self._lock_for(match_id):
            doc = await self.repo.get_match(match_id)
            if doc is None:
                raise MatchNotFoundError("Match not found")
            existing = await self.repo.get_action(match_id, client_action_id)
            if existing is not None:
                return self._replay(existing, actor_player_id, action, payload)

            status = doc.get("status")
            if status == "LOBBY":
                raise MatchConflictError("Match has not started", code="MATCH_NOT_STARTED")
            if status == "COMPLETED":
                raise MatchConflictError("Match is already complete", code="MATCH_COMPLETE")
            if status != "IN_PROGRESS":
                raise MatchConflictError(f"Match is not active ({status})", code="MATCH_NOT_ACTIVE")
            if not system and actor_player_id not in doc.get("player_ids", []):
                raise MatchForbiddenError("You are not a participant in this match")
            if guard is not None:
                guard(doc)
            if expected_version is not None and int(expected_version) != int(doc.get("state_version", 0)):
                raise MatchConflictError(
                    "Stale state_version; refresh the match state before acting",
                    code="STALE_STATE",
                    details={
                        "expected_version": int(expected_version),
                        "current_version": int(doc.get("state_version", 0)),
                    },
                )

            now = self.now()

            # Reject late player actions when the turn decision has already
            # expired. The background sweeper owns actually expiring decisions;
            # this guard only prevents stale client requests from executing.
            # System actions (time limit / disconnect sweep) must still be able
            # to apply after a decision deadline has passed.
            if not system and self._is_decision_expired(doc, now):
                raise MatchValidationError(
                    "Turn decision expired; the turn passed to another player",
                    code="DECISION_EXPIRED",
                )

            claimed = await self.repo.insert_action(
                {
                    "match_id": match_id,
                    "client_action_id": client_action_id,
                    "actor_player_id": actor_player_id,
                    "action": action,
                    "payload": payload,
                    "status": "pending",
                    "response": None,
                    "state_version": int(doc.get("state_version", 0)),
                    "created_at": now,
                }
            )
            if not claimed:  # concurrent duplicate outside this process
                existing = await self.repo.get_action(match_id, client_action_id)
                if existing is None:  # pragma: no cover - defensive
                    raise MatchConflictError("Concurrent action conflict", code="CONCURRENT_ACTION")
                return self._replay(existing, actor_player_id, action, payload)

            try:
                state = state_from_dict(doc["state"])
                result = apply_fn(state)
                new_state = result.state
                old_opportunity = (doc.get("state") or {}).get("opportunity_number")
                set_fields: dict[str, Any] = {
                    "state": state_to_dict(new_state),
                    "state_version": new_state.version,
                    "last_event_seq": new_state.last_event_seq,
                    "updated_at": now,
                    "last_activity_at": now,
                }
                if new_state.opportunity_number != old_opportunity:
                    set_fields["opportunity_started_at"] = now
                # Start a fresh decision window whenever the engine leaves the
                # match awaiting a player decision (roll or token selection).
                if new_state.phase in (TurnPhase.AWAITING_ROLL, TurnPhase.AWAITING_MOVE):
                    set_fields.update(self._start_decision_fields(now, new_state.phase))
                if new_state.is_complete:
                    set_fields.update(
                        {
                            "status": "ABANDONED" if new_state.is_abandoned else "COMPLETED",
                            "finished_at": now,
                            "termination_reason": new_state.termination_reason,
                            "turn_started_at": now,
                            "turn_deadline_at": None,
                            "active_decision_id": None,
                            "decision_type": None,
                        }
                    )
                updated = await self.repo.update_match(match_id, doc["revision"], set_fields)
                if not updated:
                    raise MatchConflictError(
                        "Concurrent match update; retry", code="CONCURRENT_UPDATE"
                    )
                event_docs = self._event_docs(match_id, result.events, new_state.version, now)
                await self.repo.insert_events(event_docs)
                new_doc = {**doc, **set_fields, "revision": doc["revision"] + 1}
                response: dict[str, Any] = {
                    "match": self._view(new_doc, actor_player_id),
                    "action": action,
                    "events": [event.to_dict() for event in result.events],
                    "dice_value": result.dice_value,
                    "legal_moves": [option.to_dict() for option in result.legal_moves],
                    "move": result.move.to_dict() if result.move is not None else None,
                    "captures": [cap.to_dict() for cap in result.captures],
                    "bonus": result.bonus.to_dict() if result.bonus is not None else None,
                    "replayed": False,
                }
                await self.repo.complete_action(
                    match_id, client_action_id, response, new_state.version
                )
                if audit_action:
                    await self._audit(
                        match_id,
                        actor_player_id,
                        audit_action,
                        now,
                        {
                            **(audit_details or {}),
                            "state_version": new_state.version,
                            "termination_reason": new_state.termination_reason,
                        },
                    )
                if new_state.is_complete:
                    await self._finalize_stats(new_doc, now)
                else:
                    await self._schedule_active_jobs(
                        match_id,
                        now,
                        now,
                        set_fields.get("turn_deadline_at"),
                        version=new_state.version,
                    )
                await self._notify(
                    match_id,
                    new_doc,
                    [event.to_dict() for event in result.events],
                    action,
                )
                return response
            except MatchServiceError:
                await self.repo.delete_action(match_id, client_action_id)
                raise
            except ArenaEngineError as exc:
                await self.repo.delete_action(match_id, client_action_id)
                raise map_engine_error(exc) from exc
            except Exception:
                await self.repo.delete_action(match_id, client_action_id)
                raise

    # ------------------------------------------------------------------
    # presence + application-clock sweeper (no timers in engine)
    # ------------------------------------------------------------------
    async def register_connection(
        self, connection_id: str, match_id: str, player_id: str
    ) -> None:
        """Persist a short-lived connection lease for cross-process presence."""
        now = self.now()
        expires = now + timedelta(seconds=int(settings.connection_lease_seconds))
        try:
            await self.repo.upsert_connection(
                {
                    "connection_id": connection_id,
                    "match_id": match_id,
                    "player_id": player_id,
                    "connected_at": now,
                    "last_seen_at": now,
                    "expires_at": expires,
                }
            )
        except Exception:  # noqa: BLE001 - presence lease is best effort
            logger.debug("Unable to persist connection lease %s", connection_id)

    async def touch_connection(self, connection_id: str) -> None:
        now = self.now()
        expires = now + timedelta(seconds=int(settings.connection_lease_seconds))
        try:
            await self.repo.touch_connection(connection_id, now, expires)
        except Exception:  # noqa: BLE001
            logger.debug("Unable to touch connection lease %s", connection_id)

    async def remove_connection(self, connection_id: str) -> None:
        try:
            await self.repo.remove_connection(connection_id)
        except Exception:  # noqa: BLE001
            logger.debug("Unable to remove connection lease %s", connection_id)

    async def has_other_active_connection(
        self, match_id: str, player_id: str, exclude_connection_id: Optional[str] = None
    ) -> bool:
        """Check durable presence leases (excluding the disconnecting socket)."""
        now = self.now()
        try:
            active = await self.repo.active_connection_player_ids(match_id, now)
            if player_id not in active:
                return False
            count = await self.repo.active_connection_count(match_id, player_id, now)
            return count > 1 if exclude_connection_id else count > 0
        except Exception:  # noqa: BLE001
            return False

    async def _update_presence_map(
        self, match_id: str, mutate: Callable[[dict[str, Any]], bool]
    ) -> bool:
        for _ in range(5):
            async with self._lock_for(match_id):
                doc = await self.repo.get_match(match_id)
                if doc is None or doc.get("status") != "IN_PROGRESS":
                    return False
                offline = dict(doc.get("offline_since") or {})
                if not mutate(offline):
                    return False
                updated = await self.repo.update_match(
                    match_id, doc["revision"], {"offline_since": offline}
                )
                if updated:
                    return True
        return False

    async def mark_offline(
        self, match_id: str, player_id: str, now: Optional[datetime] = None
    ) -> None:
        stamp = _as_utc(now or self.now())
        current = await self.repo.get_match(match_id)
        if current is not None and player_id in self._bot_ids(current):
            return

        def mutate(offline: dict[str, Any]) -> bool:
            if player_id in offline:
                return False
            offline[player_id] = stamp
            return True

        changed = await self._update_presence_map(match_id, mutate)
        if changed:
            doc = await self.repo.get_match(match_id)
            if doc is not None:
                await self._schedule_offline_jobs(
                    match_id, doc.get("offline_since") or {}
                )

    async def mark_online(self, match_id: str, player_id: str) -> None:
        def mutate(offline: dict[str, Any]) -> bool:
            if player_id not in offline:
                return False
            del offline[player_id]
            return True

        changed = await self._update_presence_map(match_id, mutate)
        if changed:
            # Reconnect cancels pending abandonment windows.
            try:
                async with self._lock_for(match_id):
                    doc = await self.repo.get_match(match_id)
                    if doc is None or doc.get("status") != "IN_PROGRESS":
                        return
                    now = self.now()
                    updated = await self.repo.update_match(
                        match_id,
                        doc["revision"],
                        {"last_activity_at": now, "updated_at": now},
                    )
                    if updated:
                        await self._schedule_active_jobs(
                            match_id,
                            doc.get("started_at") or now,
                            now,
                            doc.get("turn_deadline_at"),
                            version=int(doc.get("state_version", 0)),
                        )
            except Exception:  # noqa: BLE001 - presence bookkeeping is best effort
                logger.debug("Unable to refresh activity after reconnect for %s", match_id)

    # ------------------------------------------------------------------
    # turn decision timer lifecycle
    # ------------------------------------------------------------------
    @staticmethod
    def _decision_type_for_phase(phase: Any) -> Optional[str]:
        """Map an engine turn phase to the active decision type."""
        if phase is None:
            return None
        phase_value = phase.value if hasattr(phase, "value") else str(phase)
        if phase_value == "AWAITING_ROLL":
            return "ROLL_DICE"
        if phase_value == "AWAITING_MOVE":
            return "SELECT_TOKEN"
        return None

    @staticmethod
    def _is_decision_expired(doc: dict[str, Any], now: datetime) -> bool:
        """Return True when the current turn decision has passed its deadline."""
        deadline = doc.get("turn_deadline_at")
        if deadline is None:
            return False
        deadline_utc = _as_utc(deadline)
        return (now - deadline_utc).total_seconds() >= 0

    def _start_decision_fields(self, now: datetime, phase: Any) -> dict[str, Any]:
        """Build the timer field patch for a freshly started decision."""
        decision_type = self._decision_type_for_phase(phase)
        timeout = int(settings.turn_timeout_seconds)
        return {
            "turn_timeout_seconds": timeout,
            "turn_started_at": now,
            "turn_deadline_at": now + timedelta(seconds=timeout),
            "active_decision_id": str(uuid.uuid4()),
            "decision_type": decision_type,
        }

    async def _expire_current_decision(
        self, match_id: str, doc: dict[str, Any], now: datetime
    ) -> Optional[dict[str, Any]]:
        updated = await self._expire_decision_locked(match_id, now)
        if updated is None:
            return None
        if self._doc_has_bot_turn(updated):
            self._schedule_bot_advance(match_id)
        return updated

    async def _expire_decision_locked(
        self, match_id: str, now: datetime
    ) -> Optional[dict[str, Any]]:
        """Auto-skip the expired decision and advance to the next player.

        Uses the existing engine skip path so turn order, duo scheduling and
        completion rules are preserved. Returns the updated match document,
        or ``None`` when the match is no longer active or the decision is no
        longer expired.
        """
        async with self._lock_for(match_id):
            fresh = await self.repo.get_match(match_id)
            if fresh is None or fresh.get("status") != "IN_PROGRESS":
                return None
            if not self._is_decision_expired(fresh, now):
                return None
            doc = fresh
            current_player = (doc.get("state") or {}).get("current_player_id")
            if not current_player:
                return None
            state = state_from_dict(doc["state"])
            try:
                result = self.engine.skip_turn(state, SYSTEM_ACTOR, reason="DECISION_TIMEOUT")
            except ArenaEngineError as exc:
                if isinstance(exc, MatchCompleteError):
                    return None
                raise map_engine_error(exc)
            new_state = result.state
            set_fields: dict[str, Any] = {
                "state": state_to_dict(new_state),
                "state_version": new_state.version,
                "last_event_seq": new_state.last_event_seq,
                "updated_at": now,
                "last_activity_at": now,
            }
            old_opportunity = (doc.get("state") or {}).get("opportunity_number")
            if new_state.opportunity_number != old_opportunity:
                set_fields["opportunity_started_at"] = now
            if new_state.is_complete:
                set_fields.update(
                    {
                        "status": "ABANDONED" if new_state.is_abandoned else "COMPLETED",
                        "finished_at": now,
                        "termination_reason": new_state.termination_reason,
                        "turn_started_at": now,
                        "turn_deadline_at": None,
                        "active_decision_id": None,
                        "decision_type": None,
                    }
                )
            elif new_state.phase in (TurnPhase.AWAITING_ROLL, TurnPhase.AWAITING_MOVE):
                set_fields.update(self._start_decision_fields(now, new_state.phase))
            else:
                set_fields.update(
                    {
                        "turn_started_at": now,
                        "turn_deadline_at": None,
                        "active_decision_id": None,
                        "decision_type": None,
                    }
                )
            updated = await self.repo.update_match(match_id, doc["revision"], set_fields)
            if not updated:
                raise MatchConflictError(
                    "Concurrent match update during timeout", code="CONCURRENT_UPDATE"
                )
            event_docs = self._event_docs(match_id, result.events, new_state.version, now)
            await self.repo.insert_events(event_docs)
            await self._audit(
                match_id,
                SYSTEM_ACTOR,
                "TURN_TIMEOUT",
                now,
                {
                    "reason": "DECISION_TIMEOUT",
                    "player_id": current_player,
                    "source": "APPLICATION_CLOCK",
                    "state_version": new_state.version,
                    "termination_reason": new_state.termination_reason,
                },
            )
            new_doc = {**doc, **set_fields, "revision": doc["revision"] + 1}
            if new_state.is_complete:
                await self._finalize_stats(new_doc, now)
            else:
                await self._schedule_active_jobs(
                    match_id,
                    now,
                    now,
                    set_fields.get("turn_deadline_at"),
                    version=new_state.version,
                )
            await self._notify(
                match_id,
                new_doc,
                [event.to_dict() for event in result.events],
                "turn_timeout",
            )
            return new_doc

    # ------------------------------------------------------------------
    # Phase 4 lifecycle policies
    # ------------------------------------------------------------------
    def _active_player_ids(self, doc: dict[str, Any]) -> list[str]:
        bot_ids = self._bot_ids(doc)
        state_dict = doc.get("state")
        if state_dict:
            try:
                state = state_from_dict(state_dict)
                return [
                    p.id
                    for team in state.teams
                    for p in team.players
                    if not p.eliminated and p.id not in bot_ids
                ]
            except Exception:  # noqa: BLE001 - legacy/incomplete state
                pass
        return [pid for pid in (doc.get("player_ids") or []) if pid not in bot_ids]

    def _is_player_eliminated(self, doc: dict[str, Any], player_id: str) -> bool:
        state_dict = doc.get("state")
        if not state_dict:
            return False
        try:
            state = state_from_dict(state_dict)
        except Exception:  # noqa: BLE001
            return False
        return player_id in state.eliminated_player_ids

    def _time_limit_due(self, doc: dict[str, Any], now: datetime) -> bool:
        started = doc.get("started_at")
        if started is None:
            return False
        elapsed = (now - _as_utc(started)).total_seconds()
        config = doc.get("config") or {}
        configured = int(config.get("time_limit_seconds", 0))
        if configured > 0 and elapsed >= configured:
            return True
        maximum = int(settings.max_match_duration_seconds)
        return maximum > 0 and elapsed >= maximum

    def _no_progress_due(self, doc: dict[str, Any], now: datetime) -> bool:
        timeout = int(settings.no_progress_timeout_seconds)
        if timeout <= 0:
            return False
        reference = doc.get("last_activity_at") or doc.get("started_at")
        if reference is None:
            return False
        return (now - _as_utc(reference)).total_seconds() >= timeout

    async def _finalize_stats(self, doc: dict[str, Any], now: datetime) -> bool:
        if doc.get("status") != "COMPLETED":
            return False
        if not (doc.get("config") or {}).get("ranked"):
            return False
        if doc.get("stats_finalized_at") is not None:
            return False
        state_dict = doc.get("state")
        if not state_dict:
            return False
        try:
            state = state_from_dict(state_dict)
        except Exception:  # noqa: BLE001
            logger.exception("Unable to decode state for stats of %s", doc.get("match_id"))
            return False
        if state.status.value != "COMPLETED":
            return False
        match_id = doc["match_id"]
        try:
            await self.stats.finalize_match(doc, state, now)
            await self.repo.mark_stats_finalized(match_id, now)
            doc["stats_finalized_at"] = now
            await self._audit(
                match_id,
                SYSTEM_ACTOR,
                "STATS_FINALIZED",
                now,
                {"match_id": match_id, "players": len(doc.get("player_ids") or [])},
            )
            return True
        except Exception:  # noqa: BLE001 - retried by reconciliation/worker
            logger.exception("Stats finalization failed for match %s", match_id)
            return False

    async def _system_abandon(
        self, match_id: str, reason: str, now: datetime
    ) -> bool:
        try:
            await self._action(
                match_id=match_id,
                actor_player_id=SYSTEM_ACTOR,
                client_action_id=f"auto-abandon:{reason}:{match_id}",
                action="abandon_match",
                payload={"reason": reason},
                expected_version=None,
                apply_fn=lambda state: self.engine.abandon_match(
                    state, SYSTEM_ACTOR, reason=reason
                ),
                audit_action="MATCH_ABANDONED",
                audit_details={"reason": reason, "source": "APPLICATION_CLOCK"},
                system=True,
            )
            return True
        except MatchServiceError as exc:
            if exc.code not in ("MATCH_COMPLETE",):
                logger.warning("Abandon sweep failed for %s: %s", match_id, exc)
            return False

    async def _expire_waiting_room(self, match_id: str, now: datetime) -> bool:
        async with self._lock_for(match_id):
            doc = await self.repo.get_match(match_id)
            if doc is None or doc.get("status") != "LOBBY":
                return False
            created = doc.get("created_at")
            if created is None:
                return False
            timeout = int(settings.waiting_room_expiry_seconds)
            if timeout <= 0 or (now - _as_utc(created)).total_seconds() < timeout:
                return False
            set_fields: dict[str, Any] = {
                "status": "CANCELLED",
                "cancelled_by": None,
                "cancelled_at": now,
                "cancellation_reason": "WAITING_EXPIRED",
                "termination_reason": "WAITING_EXPIRED",
                "updated_at": now,
                "last_activity_at": now,
                "state_version": int(doc.get("state_version", 0)) + 1,
            }
            updated = await self.repo.expire_waiting_match(match_id, set_fields)
            if not updated:
                return False
            new_doc = {
                **doc,
                **set_fields,
                "revision": int(doc.get("revision", 0)) + 1,
            }
            await self._audit(
                match_id,
                None,
                "ROOM_EXPIRED",
                now,
                {"reason": "WAITING_EXPIRED", "source": "APPLICATION_CLOCK"},
            )
            await self._notify(match_id, new_doc, [], "arena_cancelled")
            return True

    async def _terminate_for_time_limit(self, match_id: str, now: datetime) -> bool:
        doc = await self.repo.get_match(match_id)
        if doc is None or doc.get("status") != "IN_PROGRESS":
            return False
        if not self._time_limit_due(doc, now):
            return False
        try:
            await self._action(
                match_id=match_id,
                actor_player_id=SYSTEM_ACTOR,
                client_action_id=f"auto-time-limit:{match_id}",
                action="terminate_match",
                payload={"reason": "TIME_LIMIT"},
                expected_version=None,
                apply_fn=lambda state: self.engine.terminate_match(
                    state, SYSTEM_ACTOR, reason="TIME_LIMIT"
                ),
                audit_action="MATCH_TERMINATED",
                audit_details={"reason": "TIME_LIMIT", "source": "APPLICATION_CLOCK"},
                system=True,
            )
            return True
        except MatchServiceError as exc:
            if exc.code != "MATCH_COMPLETE":
                logger.warning("Time-limit sweep failed for %s: %s", match_id, exc)
            return False

    async def _abandon_for_no_progress(self, match_id: str, now: datetime) -> bool:
        doc = await self.repo.get_match(match_id)
        if doc is None or doc.get("status") != "IN_PROGRESS":
            return False
        if not self._no_progress_due(doc, now):
            return False
        return await self._system_abandon(match_id, "NO_PROGRESS", now)

    async def _eliminate_offline_player(
        self, match_id: str, player_id: str, now: datetime
    ) -> bool:
        doc = await self.repo.get_match(match_id)
        if doc is None or doc.get("status") != "IN_PROGRESS":
            return False
        if player_id in self._bot_ids(doc):
            return False
        offline = doc.get("offline_since") or {}
        if player_id not in offline:
            return False
        since = _as_utc(offline[player_id])
        timeout = int(settings.offline_elimination_seconds)
        if timeout <= 0 or (now - since).total_seconds() < timeout:
            return False
        if self._is_player_eliminated(doc, player_id):
            return False
        try:
            await self._action(
                match_id=match_id,
                actor_player_id=SYSTEM_ACTOR,
                client_action_id=(
                    f"auto-offline-elim:{match_id}:{player_id}:{since.isoformat()}"
                ),
                action="eliminate_player",
                payload={"player_id": player_id},
                expected_version=None,
                apply_fn=lambda state: self.engine.eliminate_player(
                    state, SYSTEM_ACTOR, player_id, reason="OFFLINE_ELIMINATION"
                ),
                audit_action="PLAYER_ELIMINATED",
                audit_details={
                    "player_id": player_id,
                    "reason": "OFFLINE_ELIMINATION",
                    "source": "APPLICATION_CLOCK",
                },
                system=True,
            )
            return True
        except MatchServiceError as exc:
            if exc.code != "MATCH_COMPLETE":
                logger.warning(
                    "Offline elimination sweep failed for %s/%s: %s",
                    match_id,
                    player_id,
                    exc,
                )
            return False

    async def _abandon_if_all_offline(self, match_id: str, now: datetime) -> bool:
        doc = await self.repo.get_match(match_id)
        if doc is None or doc.get("status") != "IN_PROGRESS":
            return False
        active = self._active_player_ids(doc)
        if not active:
            return False
        offline = doc.get("offline_since") or {}
        if not all(pid in offline for pid in active):
            return False
        latest = max(_as_utc(offline[pid]) for pid in active)
        timeout = int(settings.all_offline_abandon_seconds)
        if timeout <= 0 or (now - latest).total_seconds() < timeout:
            return False
        return await self._system_abandon(match_id, "ALL_OFFLINE", now)

    async def _expire_decision_for_match(
        self, match_id: str, now: datetime
    ) -> bool:
        doc = await self.repo.get_match(match_id)
        if doc is None or doc.get("status") != "IN_PROGRESS":
            return False
        if not self._is_decision_expired(doc, now):
            return False
        # Preserve disconnect-timeout semantics when the scheduled player is
        # offline and their reconnect window has elapsed.
        current_player = (doc.get("state") or {}).get("current_player_id")
        offline = doc.get("offline_since") or {}
        if current_player and current_player in offline:
            since = _as_utc(offline[current_player])
            opp_raw = doc.get("opportunity_started_at")
            reference = (
                max(since, _as_utc(opp_raw)) if opp_raw is not None else since
            )
            window = int((doc.get("config") or {}).get("reconnect_window_seconds", 60))
            if (now - reference).total_seconds() >= window:
                return await self._reconnect_skip(match_id, doc, now)
        updated = await self._expire_current_decision(match_id, doc, now)
        return updated is not None

    async def _reconnect_skip(
        self, match_id: str, doc: dict[str, Any], now: datetime
    ) -> bool:
        current_player = (doc.get("state") or {}).get("current_player_id")
        try:
            await self._action(
                match_id=match_id,
                actor_player_id=SYSTEM_ACTOR,
                client_action_id=(
                    f"auto-disconnect-skip:{match_id}:{doc.get('state_version', 0)}"
                ),
                action="skip_turn",
                payload={"reason": "DISCONNECT_TIMEOUT"},
                expected_version=None,
                apply_fn=lambda state: self.engine.skip_turn(
                    state, SYSTEM_ACTOR, reason="DISCONNECT_TIMEOUT"
                ),
                audit_action="DISCONNECT_AUTO_SKIP",
                audit_details={"player_id": current_player},
                system=True,
            )
            return True
        except MatchServiceError as exc:
            if exc.code != "MATCH_COMPLETE":
                logger.warning("Disconnect sweep failed for %s: %s", match_id, exc)
            return False

    async def sweep(self, now: Optional[datetime] = None) -> dict[str, list[str]]:
        """Apply all application-clock lifecycle policies.

        Reconciliation entry point used by the durable worker and directly in
        tests. The return shape is kept backwards compatible with the original
        two keys; additional lifecycle transitions are recorded in audits,
        events and ``match_jobs``.
        """
        current = _as_utc(now or self.now())
        terminated: list[str] = []
        skipped: list[str] = []

        # Waiting rooms expire after the configured lobby timeout.
        try:
            waiting_matches = await self.repo.list_waiting_matches()
        except AttributeError:  # pragma: no cover - legacy repository
            waiting_matches = []
        for waiting in waiting_matches:
            try:
                await self._expire_waiting_room(waiting["match_id"], current)
            except Exception:  # noqa: BLE001 - keep sweeping other rooms
                logger.exception("Waiting expiry sweep failed for %s", waiting.get("match_id"))

        active = await self.repo.list_active_matches()
        for original in active:
            match_id = original["match_id"]
            try:
                doc = await self.repo.get_match(match_id)
            except Exception:  # noqa: BLE001
                doc = None
            if doc is None or doc.get("status") != "IN_PROGRESS":
                continue

            # --- time limit / maximum active lifetime -------------------
            if self._time_limit_due(doc, current):
                if await self._terminate_for_time_limit(match_id, current):
                    terminated.append(match_id)
                continue

            # --- 30 minute no-progress watchdog -------------------------
            if self._no_progress_due(doc, current):
                if await self._abandon_for_no_progress(match_id, current):
                    continue

            # --- offline player elimination (independent 5 min timer) ---
            offline = dict(doc.get("offline_since") or {})
            elimination_timeout = int(settings.offline_elimination_seconds)
            if elimination_timeout > 0:
                for player_id, raw_since in list(offline.items()):
                    since = _as_utc(raw_since)
                    if (current - since).total_seconds() < elimination_timeout:
                        continue
                    await self._eliminate_offline_player(match_id, player_id, current)
                    doc = await self.repo.get_match(match_id)
                    if doc is None or doc.get("status") != "IN_PROGRESS":
                        break
                    offline = dict(doc.get("offline_since") or {})
            if doc is None or doc.get("status") != "IN_PROGRESS":
                continue

            # --- all-offline abandonment (2 min, cancelled on reconnect) -
            if await self._abandon_if_all_offline(match_id, current):
                continue
            doc = await self.repo.get_match(match_id)
            if doc is None or doc.get("status") != "IN_PROGRESS":
                continue

            # --- 60 second reconnect window auto-skip --------------------
            offline = doc.get("offline_since") or {}
            config = doc.get("config", {})
            current_player = (doc.get("state") or {}).get("current_player_id")
            if current_player and current_player in offline:
                since = _as_utc(offline[current_player])
                opp_started = doc.get("opportunity_started_at")
                reference = (
                    max(since, _as_utc(opp_started))
                    if opp_started is not None
                    else since
                )
                window = int(config.get("reconnect_window_seconds", 60))
                if (current - reference).total_seconds() >= window:
                    if await self._reconnect_skip(match_id, doc, current):
                        skipped.append(match_id)
                    continue

            # --- turn decision timeout auto-skip --------------------------
            deadline = doc.get("turn_deadline_at")
            if not deadline or not current_player:
                continue
            if not self._is_decision_expired(doc, current):
                continue
            try:
                expired_doc = await self._expire_current_decision(match_id, doc, current)
                if expired_doc is not None:
                    skipped.append(match_id)
            except MatchServiceError as exc:
                if exc.code != "MATCH_COMPLETE":
                    logger.warning("Turn timeout sweep failed for %s: %s", match_id, exc)

        # --- AI turn reconciliation -------------------------------------
        for original in active:
            match_id = original["match_id"]
            try:
                doc = await self.repo.get_match(match_id)
                if self._doc_has_bot_turn(doc):
                    self._schedule_bot_advance(match_id)
            except Exception:  # noqa: BLE001 - keep sweeping other rooms
                logger.exception("Bot advance sweep failed for %s", match_id)

        # --- idempotent ranked stats reconciliation ----------------------
        try:
            unfinalized = await self.repo.list_completed_ranked_unfinalized()
        except Exception:  # noqa: BLE001
            unfinalized = []
        for doc in unfinalized:
            await self._finalize_stats(doc, current)

        return {"time_limit_terminated": terminated, "disconnect_skipped": skipped}
