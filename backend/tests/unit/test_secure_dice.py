"""Security, compatibility, and distribution tests for authoritative dice."""

from __future__ import annotations

import asyncio
from collections import Counter
from datetime import datetime, timezone

import pytest
from pydantic import ValidationError

from app.game_engine.six_house import (
    ArenaEngine,
    EngineDice,
    LEGACY_DICE_RNG_VERSION,
    ProductionDiceSource,
    roll_die,
    state_from_dict,
    state_to_dict,
    state_to_public_dict,
)
from app.game_engine.six_house.scenarios import make_teams
from app.modules.matches import (
    InMemoryMatchRepository,
    MatchForbiddenError,
    MatchService,
    MatchConflictError,
)
from app.modules.matches.schemas import CreateMatchRequest, RollRequest


def test_production_source_uses_secrets_randbelow_without_modulo(monkeypatch):
    import app.game_engine.six_house.dice as dice_module

    calls: list[int] = []

    def fake_randbelow(upper_bound: int) -> int:
        calls.append(upper_bound)
        return len(calls) - 1

    monkeypatch.setattr(dice_module.secrets, "randbelow", fake_randbelow)
    source = ProductionDiceSource()

    assert source.roll(0xBAD)[0] == 1
    assert source.roll(0xBAD)[0] == 2
    assert calls == [6, 6]
    assert source.roll(0xBAD)[1] == 0xBAD


def test_production_source_distribution_is_within_tolerance():
    source = ProductionDiceSource()
    sample_size = 120_000
    counts: Counter[int] = Counter()

    for _ in range(sample_size):
        value, _ = source.roll(0)
        counts[value] += 1

    expected = sample_size / 6
    assert set(counts) == {1, 2, 3, 4, 5, 6}
    # A 5% per-face tolerance is far wider than ordinary sampling noise while
    # still detecting meaningful systematic skew in this large sample.
    assert all(abs(counts[face] - expected) < expected * 0.05 for face in range(1, 7))


def test_legacy_state_without_rng_version_keeps_splitmix_stream():
    legacy_creator = ArenaEngine(dice=EngineDice())
    created = legacy_creator.create_match(
        match_id="pre-versioned-match",
        seed=98123,
        teams=make_teams(composition=(1, 1)),
    )
    old_document = state_to_dict(created.state)
    old_document["config"].pop("dice_rng_version")
    restored = state_from_dict(old_document)

    assert restored.config.dice_rng_version == LEGACY_DICE_RNG_VERSION
    expected_value, expected_state = roll_die(restored.rng_state)
    # A post-upgrade engine with the secure default still routes legacy states
    # through the original persisted deterministic generator.
    resumed = ArenaEngine(dice=ProductionDiceSource()).roll_dice(
        restored, restored.current_player_id
    )
    assert resumed.dice_value == expected_value
    assert resumed.state.rng_state == expected_state


def test_secure_match_state_does_not_persist_or_publish_dice_entropy():
    secure_engine = ArenaEngine(dice=ProductionDiceSource())
    state = secure_engine.create_match(
        match_id="secure-match",
        seed=45,
        teams=make_teams(composition=(1, 1)),
    ).state

    assert state.config.dice_rng_version == 2
    assert state.rng_state == 0
    public = state_to_public_dict(state)
    assert "rng_state" not in public
    assert "seed" not in public

    rolled = secure_engine.roll_dice(state, state.current_player_id)
    assert rolled.state.rng_state == 0
    assert rolled.state.roll_count == state.roll_count + 1


@pytest.mark.asyncio
async def test_online_service_uses_secure_roll_and_guards_roll_requests(monkeypatch):
    import app.game_engine.six_house.dice as dice_module

    draws: list[int] = []

    def fake_randbelow(upper_bound: int) -> int:
        draws.append(upper_bound)
        return 5  # face six; the client cannot supply this value

    repository = InMemoryMatchRepository()
    service = MatchService(
        repository,
        clock=lambda: datetime(2026, 12, 25, tzinfo=timezone.utc),
        seed_factory=lambda: 13245,
    )
    created = await service.create_room(
        "alice",
        CreateMatchRequest(
            teams=[
                {"house": "VALKYRIE", "players": [{"player_id": "alice"}]},
                {"house": "DRAKONIS", "players": [{"player_id": "bob"}]},
            ]
        ),
    )
    await service.start_match("alice", created["match_id"])
    monkeypatch.setattr(dice_module.secrets, "randbelow", fake_randbelow)

    assert isinstance(service.engine._dice, ProductionDiceSource)
    match_id = created["match_id"]
    with pytest.raises(MatchForbiddenError):
        await service.roll_dice(match_id, "not-a-player", "unauthorized")
    with pytest.raises(MatchForbiddenError):
        await service.roll_dice(match_id, "bob", "wrong-turn")
    assert draws == []

    roll_request = RollRequest(client_action_id="forged", expected_version=1)
    assert roll_request.client_action_id == "forged"
    with pytest.raises(ValidationError):
        RollRequest.model_validate(
            {"client_action_id": "forged-die", "dice": 6, "expected_version": 1}
        )

    outcomes = await asyncio.gather(
        service.roll_dice(match_id, "alice", "roll-a", expected_version=1),
        service.roll_dice(match_id, "alice", "roll-b", expected_version=1),
        return_exceptions=True,
    )
    successful = [outcome for outcome in outcomes if isinstance(outcome, dict)]
    rejected = [outcome for outcome in outcomes if isinstance(outcome, Exception)]
    assert len(successful) == len(rejected) == 1
    assert isinstance(rejected[0], MatchConflictError)
    assert rejected[0].code == "STALE_STATE"
    first = successful[0]
    assert first["dice_value"] == 6
    assert draws == [6]

    # A retry with the winning idempotency key returns the committed die and
    # does not consume another secure draw.
    winning_key = next(
        key for key, outcome in zip(("roll-a", "roll-b"), outcomes) if outcome is first
    )
    retried = await service.roll_dice(
        match_id, "alice", winning_key, expected_version=1
    )
    assert retried["replayed"] is True
    assert retried["dice_value"] == first["dice_value"]
    assert draws == [6]

    stored = await repository.get_match(match_id)
    assert stored["state"]["config"]["dice_rng_version"] == 2
    assert stored["state"]["rng_state"] == 0
    assert stored["state"]["roll_count"] == 1
    roll_events = [
        event
        for event in await repository.get_events(match_id)
        if event["type"] == "DiceRolled"
    ]
    assert len(roll_events) == 1
    assert roll_events[0]["payload"]["dice"] == 6
