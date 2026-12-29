"""Phase 4 lifecycle policy, presence lease and worker tests."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.core.config import settings
from app.game_engine.six_house import ArenaEngine, EngineDice, ScriptedDice
from app.game_engine.six_house.scenarios import new_match
from app.game_engine.six_house.serialization import state_from_dict
from app.modules.matches import InMemoryMatchRepository, MatchService
from app.modules.matches.schemas import CreateMatchRequest, EnqueueRequest
from app.modules.matches.stats import InMemoryStatsRepository
from app.modules.matches.worker import MatchWorker

T0 = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)


def make_service(dice=None, *, seed=12345, now=T0, repo=None, stats=None):
    repo = repo or InMemoryMatchRepository()
    engine = ArenaEngine(dice=ScriptedDice(dice) if dice is not None else EngineDice())
    clock_box = {"now": now}
    service = MatchService(
        repo,
        engine=engine,
        clock=lambda: clock_box["now"],
        seed_factory=lambda: seed,
        stats_repository=stats,
    )
    return service, repo, clock_box


def two_team_request(**overrides):
    data = {
        "teams": [
            {"house": "VALKYRIE", "players": [{"player_id": "alice", "display_name": "Alice"}]},
            {"house": "DRAKONIS", "players": [{"player_id": "bob", "display_name": "Bob"}]},
        ]
    }
    data.update(overrides)
    return CreateMatchRequest(**data)


async def started_private(monkeypatch, dice=None, **kwargs):
    monkeypatch.setattr(settings, "turn_timeout_seconds", 100_000)
    service, repo, clock_box = make_service(dice=dice, **kwargs)
    view = await service.create_room("alice", two_team_request())
    await service.start_match("alice", view["match_id"])
    return service, repo, clock_box, view["match_id"]


async def started_ranked(monkeypatch, *, time_limit_seconds=0, **kwargs):
    monkeypatch.setattr(settings, "turn_timeout_seconds", 100_000)
    service, repo, clock_box = make_service(**kwargs)
    first = await service.enqueue(
        "p1", EnqueueRequest(team_count=2, time_limit_seconds=time_limit_seconds)
    )
    assert first["status"] == "waiting"
    second = await service.enqueue(
        "p2", EnqueueRequest(team_count=2, time_limit_seconds=time_limit_seconds)
    )
    assert second["status"] == "matched"
    return service, repo, clock_box, second["match_id"]


# ---------------------------------------------------------------------------
# waiting rooms
# ---------------------------------------------------------------------------
async def test_waiting_room_expires_at_ten_minutes_once_idempotently():
    service, repo, clock_box = make_service()
    room = await service.create_room("alice", two_team_request())
    match_id = room["match_id"]
    notifications = []

    async def listener(mid, doc, events, cause):
        notifications.append((mid, doc["status"], cause))

    service.add_listener(listener)

    clock_box["now"] = T0 + timedelta(seconds=599)
    assert (await service.sweep())["time_limit_terminated"] == []
    assert (await repo.get_match(match_id))["status"] == "LOBBY"

    clock_box["now"] = T0 + timedelta(seconds=600)
    await service.sweep()
    doc = await repo.get_match(match_id)
    assert doc["status"] == "CANCELLED"
    assert doc["cancelled_by"] is None
    assert doc["cancellation_reason"] == "WAITING_EXPIRED"
    assert doc["termination_reason"] == "WAITING_EXPIRED"
    assert doc["cancelled_at"] == clock_box["now"]
    assert notifications == [(match_id, "CANCELLED", "arena_cancelled")]
    audit = [a for a in await repo.list_audit(match_id) if a["action"] == "ROOM_EXPIRED"]
    assert len(audit) == 1

    # Idempotent cleanup: repeated sweeps and the durable job do nothing.
    clock_box["now"] += timedelta(seconds=30)
    await service.sweep()
    await service.process_job(
        {"match_id": match_id, "type": "waiting_expiry", "payload": {}},
        now=clock_box["now"],
    )
    assert len(notifications) == 1
    assert len([a for a in await repo.list_audit(match_id) if a["action"] == "ROOM_EXPIRED"]) == 1
    assert (await repo.get_match(match_id))["revision"] == doc["revision"]


# ---------------------------------------------------------------------------
# time limit + ranked stats / no-progress abandonment
# ---------------------------------------------------------------------------
async def test_time_limit_terminates_ranked_match_and_projects_stats_idempotently(monkeypatch):
    stats = InMemoryStatsRepository()
    service, repo, clock_box, match_id = await started_ranked(
        monkeypatch, time_limit_seconds=30, stats=stats
    )
    clock_box["now"] = T0 + timedelta(seconds=30)
    result = await service.sweep()
    assert result["time_limit_terminated"] == [match_id]

    doc = await repo.get_match(match_id)
    assert doc["status"] == "COMPLETED"
    assert doc["termination_reason"] == "TIME_LIMIT"
    assert doc["stats_finalized_at"] == clock_box["now"]
    state = state_from_dict(doc["state"])
    assert state.termination_reason == "TIME_LIMIT"
    assert len(state.placements) == 2
    assert [p.method.value for p in state.placements] == ["PROGRESS", "PROGRESS"]

    # Every participant is projected: one winner and one loser for a 1v1.
    assert len(stats.stat_entries) == 2
    winners = [row for row in stats.stat_entries.values() if row["won"]]
    losers = [row for row in stats.stat_entries.values() if not row["won"]]
    assert len(winners) == 1 and len(losers) == 1
    assert winners[0]["place"] == 1 and winners[0]["result"] == "WIN"
    assert losers[0]["place"] == 2 and losers[0]["result"] == "LOSS"
    for player_id in ("p1", "p2"):
        player = stats.player_stats[player_id]
        assert player["games_played"] == 1
        assert player["win_percentage"] in (0.0, 100.0)

    # Replaying sweep/process_job/finalize_match never double counts.
    clock_box["now"] += timedelta(seconds=60)
    await service.sweep()
    await service.process_job(
        {"match_id": match_id, "type": "finalize_stats", "payload": {}},
        now=clock_box["now"],
    )
    applied = await stats.finalize_match(doc, state, clock_box["now"])
    assert applied == 0
    assert all(p["games_played"] == 1 for p in stats.player_stats.values())
    finalized_audits = [
        a for a in await repo.list_audit(match_id) if a["action"] == "STATS_FINALIZED"
    ]
    assert len(finalized_audits) == 1

    # Reconciliation catches a completed ranked match whose stats flag was lost.
    doc = await repo.get_match(match_id)
    doc["stats_finalized_at"] = None
    repo.matches[match_id]["stats_finalized_at"] = None
    await service.sweep()
    assert all(p["games_played"] == 1 for p in stats.player_stats.values())
    assert (await repo.get_match(match_id))["stats_finalized_at"] is not None


async def test_no_progress_watchdog_abandons_as_no_contest_without_stats(monkeypatch):
    monkeypatch.setattr(settings, "turn_timeout_seconds", 100_000)
    stats = InMemoryStatsRepository()
    service, repo, clock_box = make_service(stats=stats)
    await service.enqueue("p1", EnqueueRequest(team_count=2))
    matched = await service.enqueue("p2", EnqueueRequest(team_count=2))
    match_id = matched["match_id"]
    assert (await repo.get_match(match_id))["config"]["ranked"] is True

    clock_box["now"] = T0 + timedelta(seconds=1799)
    await service.sweep()
    assert (await repo.get_match(match_id))["status"] == "IN_PROGRESS"

    clock_box["now"] = T0 + timedelta(seconds=1800)
    await service.sweep()
    doc = await repo.get_match(match_id)
    assert doc["status"] == "ABANDONED"
    assert doc["termination_reason"] == "NO_PROGRESS"
    assert doc["stats_finalized_at"] is None
    state = state_from_dict(doc["state"])
    assert state.is_abandoned
    assert state.placements == ()
    assert doc.get("winner_team_id") is None
    assert stats.stat_entries == {}
    assert stats.player_stats == {}

    abandon_audits = [
        a for a in await repo.list_audit(match_id) if a["action"] == "MATCH_ABANDONED"
    ]
    assert len(abandon_audits) == 1
    assert abandon_audits[0]["details"]["reason"] == "NO_PROGRESS"

    clock_box["now"] += timedelta(seconds=60)
    await service.sweep()
    assert len(
        [a for a in await repo.list_audit(match_id) if a["action"] == "MATCH_ABANDONED"]
    ) == 1
    assert stats.stat_entries == {}


# ---------------------------------------------------------------------------
# all-offline abandonment / reconnect cancellation
# ---------------------------------------------------------------------------
async def test_all_offline_abandonment_at_two_minutes_and_reconnect_cancels(monkeypatch):
    service, repo, clock_box, match_id = await started_private(monkeypatch)
    await service.mark_offline(match_id, "alice", now=T0 + timedelta(seconds=10))
    await service.mark_offline(match_id, "bob", now=T0 + timedelta(seconds=10))

    clock_box["now"] = T0 + timedelta(seconds=129)
    await service.sweep()
    assert (await repo.get_match(match_id))["status"] == "IN_PROGRESS"

    # Reconnect cancels the abandonment window.
    await service.mark_online(match_id, "alice")
    clock_box["now"] = T0 + timedelta(seconds=130)
    await service.sweep()
    doc = await repo.get_match(match_id)
    assert doc["status"] == "IN_PROGRESS"
    assert "alice" not in doc["offline_since"]
    assert doc["offline_since"]["bob"] == T0 + timedelta(seconds=10)

    # Alice leaving again restarts the all-offline timer from the latest departure.
    await service.mark_offline(match_id, "alice", now=T0 + timedelta(seconds=140))
    clock_box["now"] = T0 + timedelta(seconds=259)
    await service.sweep()
    assert (await repo.get_match(match_id))["status"] == "IN_PROGRESS"

    clock_box["now"] = T0 + timedelta(seconds=260)
    await service.sweep()
    doc = await repo.get_match(match_id)
    assert doc["status"] == "ABANDONED"
    assert doc["termination_reason"] == "ALL_OFFLINE"
    state = state_from_dict(doc["state"])
    assert state.is_abandoned and state.placements == ()
    audits = await repo.list_audit(match_id)
    assert len([a for a in audits if a["action"] == "MATCH_ABANDONED"]) == 1
    assert len([a for a in audits if a["action"] == "MATCH_TERMINATED"]) == 0

    # Already abandoned matches stay untouched and do not produce stats.
    clock_box["now"] += timedelta(seconds=60)
    await service.sweep()
    assert len(
        [a for a in await repo.list_audit(match_id) if a["action"] == "MATCH_ABANDONED"]
    ) == 1


# ---------------------------------------------------------------------------
# offline elimination: duo teammate continues; last member removes team
# ---------------------------------------------------------------------------
async def test_offline_elimination_keeps_duo_teammate_active(monkeypatch):
    monkeypatch.setattr(settings, "turn_timeout_seconds", 100_000)
    service, repo, clock_box = make_service(dice=[6, 2, 3, 4])
    room = await service.create_room(
        "alice",
        CreateMatchRequest(
            teams=[
                {
                    "house": "VALKYRIE",
                    "players": [
                        {"player_id": "alice", "display_name": "Alice"},
                        {"player_id": "dana", "display_name": "Dana"},
                    ],
                },
                {
                    "house": "DRAKONIS",
                    "players": [{"player_id": "bob", "display_name": "Bob"}],
                },
            ]
        ),
    )
    match_id = room["match_id"]
    await service.start_match("alice", match_id)
    assert (await repo.get_match(match_id))["status"] == "IN_PROGRESS"

    await service.mark_offline(match_id, "alice", now=T0 + timedelta(seconds=10))
    clock_box["now"] = T0 + timedelta(seconds=309)
    await service.sweep()
    assert (await repo.get_match(match_id))["status"] == "IN_PROGRESS"
    assert state_from_dict((await repo.get_match(match_id))["state"]).eliminated_player_ids == ()

    clock_box["now"] = T0 + timedelta(seconds=310)
    await service.sweep()
    doc = await repo.get_match(match_id)
    assert doc["status"] == "IN_PROGRESS"
    state = state_from_dict(doc["state"])
    assert state.eliminated_player_ids == ("alice",)
    team = state.team("team_1")
    assert not team.abandoned
    assert [p.id for p in team.active_players] == ["dana"]
    events = await repo.get_events(match_id)
    eliminations = [e for e in events if e["type"] == "PlayerEliminated"]
    assert len(eliminations) == 1
    assert eliminations[0]["payload"]["reason"] == "OFFLINE_ELIMINATION"

    # The surviving teammate can still take their turn and act.
    current = state.current_player_id
    assert current in ("dana", "bob")
    if current == "dana":
        rolled = await service.roll_dice(match_id, "dana", "dana-roll")
        assert rolled["match"]["state"]["current_player_id"] == "dana"

    # When the last member of a team is eliminated the team retires and the
    # remaining eligible team wins with deterministic placements.
    await service.mark_offline(match_id, "dana", now=T0 + timedelta(seconds=320))
    clock_box["now"] = T0 + timedelta(seconds=620)
    await service.sweep()
    doc = await repo.get_match(match_id)
    assert doc["status"] == "COMPLETED"
    state = state_from_dict(doc["state"])
    assert set(state.eliminated_player_ids) == {"alice", "dana"}
    assert state.placements[0].team_id == "team_2"
    assert state.placements[0].place == 1


async def test_solo_offline_elimination_awards_remaining_team_win(monkeypatch):
    service, repo, clock_box, match_id = await started_private(monkeypatch)
    await service.mark_offline(match_id, "alice", now=T0 + timedelta(seconds=10))
    await service.mark_offline(match_id, "bob", now=T0 + timedelta(seconds=10))
    clock_box["now"] = T0 + timedelta(seconds=310)
    await service.sweep()
    doc = await repo.get_match(match_id)
    # Eliminating the first solo player leaves exactly one eligible team, which
    # wins immediately; the offline opponent is not eliminated afterwards.
    assert doc["status"] == "COMPLETED"
    state = state_from_dict(doc["state"])
    assert state.eliminated_player_ids == ("alice",)
    assert state.placements[0].team_id == "team_2"
    assert state.placements[0].place == 1
    assert state.placements[0].method.value == "REMAINING"
    assert state.placements[1].team_id == "team_1"
    assert state.placements[1].method.value == "ABANDONED"


def test_engine_no_eligible_teams_abandons_no_contest():
    from dataclasses import replace

    from app.game_engine.six_house.models import MatchStatus, Team

    engine, state, _ = new_match(composition=[1, 1])
    teams = tuple(
        replace(
            t,
            abandoned=True,
            players=tuple(replace(p, eliminated=True, elimination_reason="OFFLINE") for p in t.players),
        )
        for t in state.teams
    )
    dead = replace(state, teams=teams)
    # ``_try_finalize`` is the single finalization choke point used after every
    # removal; with no eligible team it must record an ABANDONED no-contest.
    from app.game_engine.six_house.events import EventEmitter

    finalized = engine._try_finalize(dead, EventEmitter(dead.last_event_seq))
    assert finalized is not None
    assert finalized.status == MatchStatus.ABANDONED
    assert finalized.placements == ()


async def test_max_lifetime_still_applies_when_activity_is_heartbeated(monkeypatch):
    monkeypatch.setattr(settings, "turn_timeout_seconds", 100_000)
    service, repo, clock_box, match_id = await started_private(monkeypatch)
    for minute in (20, 40, 60, 80, 100):
        at = T0 + timedelta(minutes=minute)
        await service.mark_offline(match_id, "bob", now=at)
        clock_box["now"] = at + timedelta(seconds=1)
        await service.mark_online(match_id, "bob")
    clock_box["now"] = T0 + timedelta(minutes=119, seconds=59)
    await service.sweep()
    assert (await repo.get_match(match_id))["status"] == "IN_PROGRESS"
    clock_box["now"] = T0 + timedelta(hours=2)
    result = await service.sweep()
    assert result["time_limit_terminated"] == [match_id]
    doc = await repo.get_match(match_id)
    assert doc["status"] == "COMPLETED"
    assert doc["termination_reason"] == "TIME_LIMIT"


# ---------------------------------------------------------------------------
# presence connection leases
# ---------------------------------------------------------------------------
async def test_connection_leases_are_per_connection_and_expire(monkeypatch):
    service, repo, clock_box, match_id = await started_private(monkeypatch)
    await service.register_connection("c1", match_id, "bob")
    await service.register_connection("c2", match_id, "bob")
    assert await service.has_other_active_connection(match_id, "bob") is True
    assert await service.has_other_active_connection(match_id, "bob", "c1") is True

    await service.remove_connection("c1")
    assert await repo.active_connection_count(match_id, "bob", T0) == 1
    assert await service.has_other_active_connection(match_id, "bob") is True

    # Touch extends the lease beyond the original expiry.
    clock_box["now"] = T0 + timedelta(seconds=20)
    await service.touch_connection("c2")
    clock_box["now"] = T0 + timedelta(seconds=45)
    assert await service.has_other_active_connection(match_id, "bob") is True
    clock_box["now"] = T0 + timedelta(seconds=51)
    assert await service.has_other_active_connection(match_id, "bob") is False
    assert await repo.active_connection_player_ids(match_id, clock_box["now"]) == set()


# ---------------------------------------------------------------------------
# durable worker: leader lease, claims, retry and cleanup
# ---------------------------------------------------------------------------
async def test_worker_lease_claims_due_job_and_runs_reconciliation():
    service, repo, clock_box = make_service()
    room = await service.create_room("alice", two_team_request())
    match_id = room["match_id"]
    assert len(repo.jobs) == 1  # waiting_expiry job scheduled at creation
    job = next(iter(repo.jobs.values()))
    assert job["type"] == "waiting_expiry"
    assert job["due_at"] == T0 + timedelta(seconds=600)

    worker1 = MatchWorker(
        service, repo, worker_id="worker-1", clock=lambda: clock_box["now"], lease_seconds=15
    )
    worker2 = MatchWorker(
        service, repo, worker_id="worker-2", clock=lambda: clock_box["now"], lease_seconds=15
    )

    # Before the job is due no work happens, but the leader holds the lease.
    result = await worker1.tick()
    assert result["leader"] is True and result["jobs"] == []
    assert worker1.is_leader is True
    assert repo.jobs[job["job_id"]]["status"] == "pending"

    # Another worker cannot sweep while the leader lease is valid.
    clock_box["now"] = T0 + timedelta(seconds=10)
    blocked = await worker2.tick()
    assert blocked == {"leader": False, "jobs": [], "sweep": None}
    assert worker2.is_leader is False

    # Once the lease expires worker2 takes over and claims/completes the job.
    clock_box["now"] = T0 + timedelta(seconds=600)
    result = await worker2.tick()
    assert result["leader"] is True
    assert result["jobs"] == [job["job_id"]]
    assert result["sweep"] == {"time_limit_terminated": [], "disconnect_skipped": []}
    stored = repo.jobs[job["job_id"]]
    assert stored["status"] == "done"
    assert stored["attempts"] == 1
    assert stored["lease_owner"] is None and stored["lease_until"] is None
    assert (await repo.get_match(match_id))["status"] == "CANCELLED"

    # Completed jobs are purged only past the retention cutoff.
    assert await repo.delete_completed_jobs_before(clock_box["now"]) == 0
    assert await repo.delete_completed_jobs_before(
        clock_box["now"] + timedelta(days=2)
    ) == 1


async def test_worker_retries_failed_job_and_duplicate_jobs_are_ignored():
    service, repo, clock_box = make_service()
    room = await service.create_room("alice", two_team_request())
    match_id = room["match_id"]
    now = T0 + timedelta(seconds=5)
    first = await repo.enqueue_job(
        {
            "job_id": "job-a",
            "type": "noop",
            "match_id": match_id,
            "payload": {},
            "status": "pending",
            "attempts": 0,
            "lease_owner": None,
            "lease_until": None,
            "due_at": T0,
            "idempotency_key": "job-a-key",
            "created_at": T0,
            "updated_at": T0,
            "completed_at": None,
            "last_error": None,
        }
    )
    duplicate = await repo.enqueue_job(
        {
            "job_id": "job-b",
            "type": "noop",
            "match_id": match_id,
            "payload": {},
            "status": "pending",
            "attempts": 0,
            "lease_owner": None,
            "lease_until": None,
            "due_at": T0,
            "idempotency_key": "job-a-key",
            "created_at": T0,
            "updated_at": T0,
            "completed_at": None,
            "last_error": None,
        }
    )
    assert first is True and duplicate is False
    assert "job-b" not in repo.jobs

    original = service.process_job
    calls = {"n": 0}

    async def flaky(job, now_arg=None):
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError("transient boom")
        return await original(job, now_arg)

    service.process_job = flaky  # type: ignore[method-assign]
    worker = MatchWorker(
        service, repo, worker_id="worker-x", clock=lambda: clock_box["now"], lease_seconds=15
    )
    clock_box["now"] = now
    result = await worker.tick()
    assert result["leader"] is True
    assert result["jobs"] == []
    stored = repo.jobs["job-a"]
    assert stored["status"] == "pending"
    assert stored["attempts"] == 1
    assert "transient boom" in stored["last_error"]
    assert stored["lease_owner"] is None

    # Next tick (after the claim lease would be clear) succeeds.
    clock_box["now"] = now + timedelta(seconds=20)
    result = await worker.tick()
    assert result["jobs"] == ["job-a"]
    stored = repo.jobs["job-a"]
    assert stored["status"] == "done"
    assert stored["attempts"] == 2
    assert stored["last_error"] is None


async def test_worker_stops_releases_leader_lease():
    service, repo, clock_box = make_service()
    worker = MatchWorker(
        service, repo, worker_id="worker-release", clock=lambda: clock_box["now"],
        lease_seconds=15, interval_seconds=60,
    )
    await worker.tick()
    assert repo.leader is not None and repo.leader["owner"] == "worker-release"
    worker.start()
    assert worker.running is True
    await worker.stop()
    assert worker.running is False
    assert repo.leader is None
    assert worker.is_leader is False
