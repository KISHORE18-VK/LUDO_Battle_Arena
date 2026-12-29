"""Phase 4 ranked stats projection tests."""

from __future__ import annotations

from datetime import datetime, timezone

from app.game_engine.six_house.scenarios import new_match
from app.modules.matches.stats import (
    InMemoryStatsRepository,
    build_stat_rows,
)

T0 = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)


def _doc(match_id, *, ranked=True, status="COMPLETED"):
    return {
        "match_id": match_id,
        "config": {"ranked": ranked},
        "status": status,
        "finished_at": T0,
    }


def _completed_with_eliminated_teammate():
    engine, state, _ = new_match(composition=[2, 1], seed=11, match_id="m_ranked")
    eliminated = engine.eliminate_player(state, "system", "p1").state
    finished = engine.terminate_match(eliminated, "system", reason="TIME_LIMIT").state
    return eliminated, finished


def test_build_stat_rows_includes_eliminated_teammate_with_shared_team_result():
    eliminated, finished = _completed_with_eliminated_teammate()
    rows = build_stat_rows(_doc("m_ranked"), finished)
    assert len(rows) == 3
    by_player = {row["player_id"]: row for row in rows}
    assert set(by_player) == {"p1", "p2", "p3"}

    # The eliminated teammate (p1) shares the team's place and win/loss result.
    assert by_player["p1"]["team_id"] == by_player["p2"]["team_id"] == "t1"
    assert by_player["p1"]["place"] == by_player["p2"]["place"]
    assert by_player["p1"]["result"] == by_player["p2"]["result"]
    assert by_player["p1"]["method"] == by_player["p2"]["method"] == "PROGRESS"
    assert by_player["p1"]["won"] == by_player["p2"]["won"]

    # The opposing team gets the other result and place.
    assert by_player["p3"]["place"] != by_player["p1"]["place"]
    assert by_player["p3"]["result"] != by_player["p1"]["result"]
    assert by_player["p3"]["won"] == (not by_player["p1"]["won"])
    expected_wins = 2 if by_player["p1"]["won"] else 1
    assert sum(1 for row in rows if row["won"]) == expected_wins
    assert all(row["ranked"] is True and row["match_id"] == "m_ranked" for row in rows)

    # Eliminated state still reports the player as eliminated in the engine.
    assert "p1" in eliminated.eliminated_player_ids


def test_build_stat_rows_ignores_unranked_incomplete_and_abandoned_matches():
    engine, state, _ = new_match(composition=[2, 1], seed=11)
    finished = engine.terminate_match(state, "system", reason="TIME_LIMIT").state
    abandoned = engine.abandon_match(state, "system", reason="ALL_OFFLINE").state

    assert build_stat_rows(_doc("m1", ranked=False), finished) == []
    assert build_stat_rows(_doc("m2", ranked=True), state) == []
    assert build_stat_rows(_doc("m3", ranked=True), abandoned) == []
    assert abandoned.is_abandoned


async def test_in_memory_stats_finalize_is_idempotent_and_per_player():
    _, finished = _completed_with_eliminated_teammate()
    doc = _doc("m_ranked")
    stats = InMemoryStatsRepository()

    applied = await stats.finalize_match(doc, finished, T0)
    assert applied == 3
    assert len(stats.stat_entries) == 3
    assert len(stats.participants) == 3
    snapshot = {
        player_id: dict(row) for player_id, row in stats.player_stats.items()
    }
    assert set(snapshot) == {"p1", "p2", "p3"}
    for player_id, row in snapshot.items():
        assert row["games_played"] == 1
        assert row["applied_stat_matches"] == ["m_ranked"]
        assert row["win_percentage"] in (0.0, 100.0)
        assert row["wins"] + row["losses"] == 1
    assert snapshot["p1"]["wins"] == snapshot["p2"]["wins"]
    assert snapshot["p1"]["losses"] == snapshot["p2"]["losses"]
    assert snapshot["p3"]["wins"] == snapshot["p2"]["losses"]

    # Replaying the projection does not double-count any participant.
    assert await stats.finalize_match(doc, finished, T0) == 0
    for player_id, row in stats.player_stats.items():
        assert row["games_played"] == 1
        assert row["wins"] + row["losses"] == 1
        assert row["applied_stat_matches"] == ["m_ranked"]
    assert stats.stat_entries[("m_ranked", "p1")]["result"] == stats.stat_entries[("m_ranked", "p2")]["result"]

    # A second ranked match accumulates one more game for each participant.
    engine, state, _ = new_match(composition=[2, 1], seed=12, match_id="m_ranked_2")
    second = engine.terminate_match(state, "system", reason="ADMIN").state
    assert await stats.finalize_match(_doc("m_ranked_2"), second, T0) == 3
    for row in stats.player_stats.values():
        assert row["games_played"] == 2
        assert sorted(row["applied_stat_matches"]) == ["m_ranked", "m_ranked_2"]


async def test_in_memory_stats_unranked_and_abandoned_are_noops():
    engine, state, _ = new_match(composition=[1, 1], seed=1)
    finished = engine.terminate_match(state, "system", reason="TIME_LIMIT").state
    abandoned = engine.abandon_match(state, "system", reason="NO_PROGRESS").state
    stats = InMemoryStatsRepository()
    assert await stats.finalize_match(_doc("u", ranked=False), finished) == 0
    assert await stats.finalize_match(_doc("a", ranked=True), abandoned) == 0
    assert stats.stat_entries == {} and stats.player_stats == {}
