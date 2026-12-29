"""Server-authoritative orchestrator for a six-house Ludo Battle Arena match.

Public operations are deterministic transitions over immutable ``GameState``
values.  Rejected operations raise :class:`ArenaEngineError` subclasses and
never mutate the input state.  Accepted operations emit structured domain
events and validate all invariants before returning.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from typing import Iterable, Optional, Union

from .board import (
    BOARD_VERSION,
    BoardConfiguration,
    BoardConfigurationError,
    DEFAULT_BOARD,
)
from .bonus import BonusEvaluation, evaluate_bonus
from .dice import (
    CURRENT_DICE_RNG_VERSION,
    LEGACY_DICE_RNG_VERSION,
    DiceSource,
    EngineDice,
    initial_rng_state,
    setup_rng_state,
    splitmix64,
)
from .errors import (
    ArenaEngineError,
    InvalidActionError,
    MatchCompleteError,
    UnauthorizedActionError,
)
from .events import DomainEvent, EventEmitter, EventType
from .invariants import validate_state
from .models import (
    SYSTEM_ACTOR,
    CaptureKind,
    GameState,
    MatchConfiguration,
    MatchStatus,
    MoveRoute,
    PlacementMethod,
    PlacementRecord,
    Player,
    Team,
    TerminationReason,
    Token,
    TokenState,
    TurnPhase,
    team_progress_score,
)
from .movement import (
    MoveEvaluation,
    MoveOption,
    CapturePrediction,
    coerce_route,
    evaluate_move,
    legal_move_options,
    move_steps,
)
from .scheduler import next_slot


# ----------------------------------------------------------------------
# public result/spec objects
# ----------------------------------------------------------------------
@dataclass(frozen=True)
class PlayerSpec:
    id: str
    name: str


@dataclass(frozen=True)
class TeamSpec:
    id: str
    name: str
    house: Union[int, str]
    players: tuple[PlayerSpec, ...]


@dataclass(frozen=True)
class CaptureRecord:
    kind: CaptureKind
    team_id: str
    token_id: str
    token_index: int
    cell: int
    from_progress: int
    captured_by_team_id: str
    captured_by_token_id: str
    captured_by_player_id: str

    def to_dict(self) -> dict:
        return {
            "kind": self.kind.value,
            "team_id": self.team_id,
            "token_id": self.token_id,
            "token_index": self.token_index,
            "cell": self.cell,
            "from_progress": self.from_progress,
            "captured_by_team_id": self.captured_by_team_id,
            "captured_by_token_id": self.captured_by_token_id,
            "captured_by_player_id": self.captured_by_player_id,
        }


@dataclass(frozen=True)
class ActionResult:
    state: GameState
    events: tuple[DomainEvent, ...]
    action: str
    actor_player_id: str
    dice_value: Optional[int] = None
    legal_moves: tuple[MoveOption, ...] = ()
    move: Optional[MoveOption] = None
    captures: tuple[CaptureRecord, ...] = ()
    bonus: Optional[BonusEvaluation] = None


@dataclass(frozen=True)
class CreationResult:
    state: GameState
    events: tuple[DomainEvent, ...]


# ----------------------------------------------------------------------
# engine
# ----------------------------------------------------------------------
class ArenaEngine:
    """Authoritative game engine for the adopted G-2 six-house ruleset."""

    def __init__(
        self,
        board: BoardConfiguration | None = None,
        dice: DiceSource | None = None,
    ) -> None:
        self.board: BoardConfiguration = board or DEFAULT_BOARD
        self._dice: DiceSource = dice or EngineDice()

    def is_safe_position(
        self, position: int, team_id: Optional[Union[str, int]] = None
    ) -> bool:
        """Centralized capture-protection check delegated to the board."""
        return self.board.is_safe_position(position, team_id)

    # ------------------------------------------------------------------
    # match creation
    # ------------------------------------------------------------------
    def create_match(
        self,
        *,
        match_id: str,
        seed: int,
        teams: Iterable[TeamSpec],
        friendly_fire: bool = False,
        time_limit_seconds: int = 0,
        reconnect_window_seconds: int = 60,
        dice_rng_version: int = CURRENT_DICE_RNG_VERSION,
    ) -> CreationResult:
        """Validate configuration and build the initial authoritative state."""
        if not isinstance(match_id, str) or not match_id.strip():
            raise InvalidActionError("match_id is required")
        if not isinstance(seed, int) or isinstance(seed, bool):
            raise InvalidActionError("seed must be an integer")
        if not isinstance(friendly_fire, bool):
            raise InvalidActionError("friendly_fire must be a boolean")
        if not isinstance(time_limit_seconds, int) or isinstance(time_limit_seconds, bool) or time_limit_seconds < 0:
            raise InvalidActionError("time_limit_seconds must be a non-negative integer")
        if (
            not isinstance(reconnect_window_seconds, int)
            or isinstance(reconnect_window_seconds, bool)
            or reconnect_window_seconds <= 0
        ):
            raise InvalidActionError("reconnect_window_seconds must be a positive integer")
        if (
            not isinstance(dice_rng_version, int)
            or isinstance(dice_rng_version, bool)
            or dice_rng_version not in (LEGACY_DICE_RNG_VERSION, CURRENT_DICE_RNG_VERSION)
        ):
            raise InvalidActionError("Unsupported dice RNG version")

        specs = list(teams)
        if not 2 <= len(specs) <= self.board.house_count:
            raise InvalidActionError("Between 2 and 6 active teams are required")

        team_ids: set[str] = set()
        houses: set[int] = set()
        player_ids: set[str] = set()
        total_players = 0
        for spec in specs:
            if not spec.id or not str(spec.id).strip():
                raise InvalidActionError("Team id must not be empty")
            if spec.id in team_ids:
                raise InvalidActionError(f"Duplicate team id: {spec.id}")
            team_ids.add(spec.id)
            try:
                house_index = self.board.house_index(spec.house)
            except BoardConfigurationError as exc:
                raise InvalidActionError(str(exc)) from exc
            if house_index in houses:
                raise InvalidActionError("Active teams must occupy distinct houses")
            houses.add(house_index)
            if not 1 <= len(spec.players) <= 2:
                raise InvalidActionError("Each team must have 1 or 2 players")
            total_players += len(spec.players)
            for player in spec.players:
                if not player.id or not str(player.id).strip():
                    raise InvalidActionError("Player id must not be empty")
                if player.id in player_ids:
                    raise InvalidActionError(f"Player {player.id} is assigned to more than one team")
                player_ids.add(player.id)
        if total_players > self.board.max_players:
            raise InvalidActionError("Maximum of 12 players exceeded")

        # Seeded setup stream: duo teammate order + tie-break draw, fixed forever.
        setup_rng = setup_rng_state(seed)
        ordered_specs: list[tuple[TeamSpec, list[PlayerSpec], int]] = []
        for spec in specs:
            house_index = self.board.house_index(spec.house)
            players_list = list(spec.players)
            if len(players_list) == 2:
                draw, setup_rng = splitmix64(setup_rng)
                if draw & 1:
                    players_list = [players_list[1], players_list[0]]
            ordered_specs.append((spec, players_list, house_index))

        team_order = [spec.id for spec, _, _ in ordered_specs]
        drawn_indices = list(range(len(ordered_specs)))
        for i in range(len(drawn_indices) - 1, 0, -1):
            draw, setup_rng = splitmix64(setup_rng)
            j = draw % (i + 1)
            drawn_indices[i], drawn_indices[j] = drawn_indices[j], drawn_indices[i]
        tie_break_order = tuple(team_order[i] for i in drawn_indices)

        built_teams: list[Team] = []
        for spec, players_list, house_index in ordered_specs:
            players = tuple(
                Player(
                    id=player.id,
                    display_name=player.name or player.id,
                    team_id=spec.id,
                    seat=seat,
                )
                for seat, player in enumerate(players_list)
            )
            tokens = tuple(
                Token(
                    id=f"{spec.id}:token:{index}",
                    team_id=spec.id,
                    index=index,
                    state=TokenState.BASE,
                    progress=None,
                )
                for index in range(self.board.tokens_per_team)
            )
            built_teams.append(
                Team(
                    id=spec.id,
                    name=spec.name or spec.id,
                    house_index=house_index,
                    players=players,
                    tokens=tokens,
                )
            )

        config = MatchConfiguration(
            match_id=match_id,
            seed=seed,
            friendly_fire=friendly_fire,
            time_limit_seconds=time_limit_seconds,
            reconnect_window_seconds=reconnect_window_seconds,
            board_version=BOARD_VERSION,
            dice_rng_version=dice_rng_version,
        )

        first_team = built_teams[0]
        first_player = first_team.players[0]
        state = GameState(
            match_id=match_id,
            config=config,
            teams=tuple(built_teams),
            active_house_indices=tuple(t.house_index for t in built_teams),
            team_order=tuple(team_order),
            tie_break_order=tie_break_order,
            status=MatchStatus.IN_PROGRESS,
            phase=TurnPhase.AWAITING_ROLL,
            version=1,
            last_event_seq=0,
            # A stateless production source does not need a persisted seed-derived
            # stream position. Stateful sources retain it for replayable tests.
            rng_state=(
                initial_rng_state(seed)
                if dice_rng_version == LEGACY_DICE_RNG_VERSION
                or getattr(self._dice, "stateful", True)
                else 0
            ),
            roll_count=0,
            round_number=1,
            current_team_id=first_team.id,
            current_player_id=first_player.id,
            opportunity_number=1,
            dice_value=None,
            consecutive_sixes=0,
            bonus_pending=False,
            placements=(),
            termination_reason=None,
            termination_actor=None,
        )

        emitter = EventEmitter(0)
        emitter.emit(
            EventType.MATCH_STARTED,
            match_id=match_id,
            board_version=BOARD_VERSION,
            friendly_fire=friendly_fire,
            time_limit_seconds=time_limit_seconds,
            reconnect_window_seconds=reconnect_window_seconds,
            team_count=len(built_teams),
            active_house_indices=list(state.active_house_indices),
            team_order=list(team_order),
            tie_break_order=list(tie_break_order),
            teams=[
                {
                    "id": t.id,
                    "name": t.name,
                    "house_index": t.house_index,
                    "house_id": self.board.houses[t.house_index].id,
                    "players": [
                        {"id": p.id, "display_name": p.display_name, "seat": p.seat}
                        for p in t.players
                    ],
                    "token_ids": [tok.id for tok in t.tokens],
                }
                for t in built_teams
            ],
        )
        emitter.emit(
            EventType.PLAYER_SCHEDULED,
            player_id=first_player.id,
            team_id=first_team.id,
            round=1,
            seat=0,
            opportunity_number=1,
        )
        emitter.emit(
            EventType.TURN_STARTED,
            player_id=first_player.id,
            team_id=first_team.id,
            round=1,
            seat=0,
            opportunity_number=1,
            phase=TurnPhase.AWAITING_ROLL.value,
        )
        state = replace(state, last_event_seq=emitter.last_seq)
        validate_state(state, self.board)
        return CreationResult(state=state, events=tuple(emitter.events))

    # ------------------------------------------------------------------
    # read-only helpers
    # ------------------------------------------------------------------
    def legal_moves(self, state: GameState) -> tuple[MoveOption, ...]:
        if state.is_complete or state.phase != TurnPhase.AWAITING_MOVE:
            return ()
        return legal_move_options(self.board, state)

    def validate(self, state: GameState) -> None:
        validate_state(state, self.board)

    # ------------------------------------------------------------------
    # internal helpers
    # ------------------------------------------------------------------
    @staticmethod
    def _require_turn(state: GameState, actor_player_id: str) -> None:
        if state.is_complete:
            raise MatchCompleteError("Match is already complete")
        if actor_player_id != state.current_player_id:
            raise UnauthorizedActionError(
                "It is not this player's scheduled opportunity",
                details={"actor_player_id": actor_player_id, "scheduled_player_id": state.current_player_id},
            )

    def _finish(
        self,
        state: GameState,
        emitter: EventEmitter,
        action: str,
        actor_player_id: str,
        *,
        dice_value: Optional[int] = None,
        legal_moves: tuple[MoveOption, ...] = (),
        move: Optional[MoveOption] = None,
        captures: tuple[CaptureRecord, ...] = (),
        bonus: Optional[BonusEvaluation] = None,
    ) -> ActionResult:
        new_state = replace(state, version=state.version + 1, last_event_seq=emitter.last_seq)
        validate_state(new_state, self.board)
        return ActionResult(
            state=new_state,
            events=tuple(emitter.events),
            action=action,
            actor_player_id=actor_player_id,
            dice_value=dice_value,
            legal_moves=tuple(legal_moves),
            move=move,
            captures=captures,
            bonus=bonus,
        )

    def _record_placement(
        self,
        records: list[PlacementRecord],
        emitter: EventEmitter,
        team: Team,
        method: PlacementMethod,
    ) -> PlacementRecord:
        place = len(records) + 1
        progress_score = team_progress_score(team, self.board)
        event = emitter.emit(
            EventType.TEAM_PLACED,
            place=place,
            team_id=team.id,
            team_name=team.name,
            house_index=team.house_index,
            method=method.value,
            finished_tokens=team.finished_count,
            progress_score=progress_score,
        )
        record = PlacementRecord(
            place=place,
            team_id=team.id,
            method=method,
            finished_tokens=team.finished_count,
            progress_score=progress_score,
            at_event_seq=event.seq,
        )
        records.append(record)
        return record

    def _placements_payload(self, records: list[PlacementRecord] | tuple[PlacementRecord, ...]) -> list[dict]:
        return [r.to_dict() for r in records]

    def _emit_match_finished(
        self,
        state: GameState,
        emitter: EventEmitter,
        records: list[PlacementRecord],
        reason: str,
        actor: Optional[str],
        **extra,
    ) -> None:
        emitter.emit(
            EventType.MATCH_FINISHED,
            match_id=state.match_id,
            reason=reason,
            actor=actor,
            placements=self._placements_payload(records),
            winner_team_id=records[0].team_id if records else None,
            **extra,
        )

    def _abandon_no_contest(
        self,
        state: GameState,
        emitter: EventEmitter,
        reason: str,
        actor: Optional[str],
    ) -> GameState:
        """Close a match as ABANDONED with no winner, placements or stats.

        Used for no-eligible-team abandonment (all teams abandoned, all
        players eliminated) and for match-level lifecycle no-contests such as
        all-offline abandonment and the no-progress watchdog.
        """
        final_state = replace(
            state,
            placements=(),
            status=MatchStatus.ABANDONED,
            phase=TurnPhase.MATCH_COMPLETE,
            dice_value=None,
            bonus_pending=False,
            consecutive_sixes=0,
            termination_reason=reason,
            termination_actor=actor,
        )
        emitter.emit(
            EventType.MATCH_ABANDONED,
            match_id=state.match_id,
            reason=reason,
            actor=actor,
            placements=[],
            winner_team_id=None,
        )
        return final_state

    def _try_finalize(
        self,
        state: GameState,
        emitter: EventEmitter,
        reason: TerminationReason = TerminationReason.PLACEMENTS_DETERMINED,
    ) -> Optional[GameState]:
        """Finalize naturally when at most one non-abandoned unplaced team remains."""
        placed_ids = {p.team_id for p in state.placements}
        unplaced = [t for t in state.teams if t.id not in placed_ids]
        playing = [t for t in unplaced if not t.abandoned and bool(t.active_players)]
        if len(playing) > 1:
            return None
        if len(playing) == 0:
            return self._abandon_no_contest(
                state, emitter, TerminationReason.NO_ACTIVE_TEAMS.value, SYSTEM_ACTOR
            )

        records = list(state.placements)
        # The last still-playing team (if any) receives the next available place.
        for team in playing:
            self._record_placement(records, emitter, team, PlacementMethod.REMAINING)

        # Abandoned teams are ranked after playing teams by the deterministic
        # progress formula (finished tokens, total progress, seeded draw).
        tie_rank = {tid: i for i, tid in enumerate(state.tie_break_order)}
        abandoned = sorted(
            [t for t in unplaced if t.abandoned],
            key=lambda t: (-team_progress_score(t, self.board), -t.finished_count, tie_rank[t.id]),
        )
        for team in abandoned:
            self._record_placement(records, emitter, team, PlacementMethod.ABANDONED)

        actual_reason = reason.value
        final_state = replace(
            state,
            placements=tuple(records),
            status=MatchStatus.COMPLETED,
            phase=TurnPhase.MATCH_COMPLETE,
            dice_value=None,
            bonus_pending=False,
            consecutive_sixes=0,
            termination_reason=actual_reason,
            termination_actor=SYSTEM_ACTOR,
        )
        self._emit_match_finished(final_state, emitter, records, actual_reason, SYSTEM_ACTOR)
        return final_state

    def _finalize_by_progress(
        self,
        state: GameState,
        emitter: EventEmitter,
        reason: TerminationReason,
        actor: str,
    ) -> GameState:
        """Force final placements for every remaining team using the formula."""
        records = list(state.placements)
        placed_ids = {p.team_id for p in records}
        tie_rank = {tid: i for i, tid in enumerate(state.tie_break_order)}
        remaining = [t for t in state.teams if t.id not in placed_ids]
        ordered = sorted(
            remaining,
            key=lambda t: (
                1 if t.abandoned else 0,
                -t.finished_count,
                -team_progress_score(t, self.board),
                tie_rank[t.id],
            ),
        )
        for team in ordered:
            method = PlacementMethod.ABANDONED if team.abandoned else PlacementMethod.PROGRESS
            self._record_placement(records, emitter, team, method)

        final_state = replace(
            state,
            placements=tuple(records),
            status=MatchStatus.COMPLETED,
            phase=TurnPhase.MATCH_COMPLETE,
            dice_value=None,
            bonus_pending=False,
            consecutive_sixes=0,
            termination_reason=reason.value,
            termination_actor=actor,
        )
        self._emit_match_finished(final_state, emitter, records, reason.value, actor)
        return final_state

    def _advance_opportunity(
        self,
        state: GameState,
        emitter: EventEmitter,
        end_reason: str,
    ) -> GameState:
        """End the current opportunity and either schedule the next or finish."""
        emitter.emit(
            EventType.OPPORTUNITY_ENDED,
            reason=end_reason,
            player_id=state.current_player_id,
            team_id=state.current_team_id,
            round=state.round_number,
            opportunity_number=state.opportunity_number,
            dice_value=state.dice_value,
        )
        s = replace(
            state,
            dice_value=None,
            consecutive_sixes=0,
            bonus_pending=False,
        )
        finalized = self._try_finalize(s, emitter)
        if finalized is not None:
            return finalized

        slot = next_slot(s)
        if slot is None:  # pragma: no cover - defensive; finalize would have returned
            return self._finalize_by_progress(
                s, emitter, TerminationReason.NO_ACTIVE_TEAMS, SYSTEM_ACTOR
            )
        s = replace(
            s,
            round_number=slot.round_number,
            current_team_id=slot.team_id,
            current_player_id=slot.player_id,
            opportunity_number=s.opportunity_number + 1,
            phase=TurnPhase.AWAITING_ROLL,
        )
        seat = s.team(slot.team_id).players[0].seat
        if seat != 0:  # pragma: no cover - defensive, players[0].seat is always 0
            seat = 0
        scheduled = s.player(slot.player_id)
        seat = scheduled.seat if scheduled is not None else 0
        emitter.emit(
            EventType.PLAYER_SCHEDULED,
            player_id=slot.player_id,
            team_id=slot.team_id,
            round=slot.round_number,
            seat=seat,
            opportunity_number=s.opportunity_number,
        )
        emitter.emit(
            EventType.TURN_STARTED,
            player_id=slot.player_id,
            team_id=slot.team_id,
            round=slot.round_number,
            seat=seat,
            opportunity_number=s.opportunity_number,
            phase=TurnPhase.AWAITING_ROLL.value,
        )
        return s

    # ------------------------------------------------------------------
    # public transitions
    # ------------------------------------------------------------------
    def roll_dice(self, state: GameState, actor_player_id: str) -> ActionResult:
        """Roll the authoritative die for the scheduled player."""
        self._require_turn(state, actor_player_id)
        if state.phase != TurnPhase.AWAITING_ROLL:
            raise InvalidActionError("A move is pending; resolve the pending move before rolling", code="MOVE_PENDING")

        emitter = EventEmitter(state.last_event_seq)
        # Version 1 is the pre-CSPRNG SplitMix64 contract; keep it unchanged for
        # matches restored from older documents. New matches use the injected
        # source (ProductionDiceSource in MatchService).
        source = (
            EngineDice()
            if state.config.dice_rng_version == LEGACY_DICE_RNG_VERSION
            else self._dice
        )
        value, new_rng = source.roll(state.rng_state)
        if not isinstance(value, int) or isinstance(value, bool) or not 1 <= value <= 6:
            raise InvalidActionError("Dice source produced an invalid value", code="DICE_SOURCE_ERROR")

        was_bonus_roll = state.bonus_pending
        streak = state.consecutive_sixes + 1 if value == 6 else 0
        s = replace(
            state,
            dice_value=value,
            bonus_pending=False,
            rng_state=new_rng,
            roll_count=state.roll_count + 1,
            consecutive_sixes=streak,
        )
        emitter.emit(
            EventType.DICE_ROLLED,
            player_id=s.current_player_id,
            team_id=s.current_team_id,
            dice=value,
            is_bonus_roll=was_bonus_roll,
            round=s.round_number,
            opportunity_number=s.opportunity_number,
            consecutive_sixes=streak,
        )

        # Third consecutive six: cancel this move and all bonus, end the opportunity.
        if streak >= 3:
            emitter.emit(
                EventType.TURN_FORFEITED,
                player_id=s.current_player_id,
                team_id=s.current_team_id,
                reason="THREE_CONSECUTIVE_SIXES",
                dice=value,
                round=s.round_number,
                opportunity_number=s.opportunity_number,
            )
            s = self._advance_opportunity(s, emitter, "THREE_CONSECUTIVE_SIXES")
            return self._finish(s, emitter, "roll_dice", actor_player_id, dice_value=value)

        s = replace(s, phase=TurnPhase.AWAITING_MOVE)
        options = legal_move_options(self.board, s, s.current_team)
        if not options:
            # No legal move: automatically end the current opportunity (no bonus).
            s = self._advance_opportunity(s, emitter, "NO_LEGAL_MOVE")
            return self._finish(s, emitter, "roll_dice", actor_player_id, dice_value=value)

        return self._finish(
            s,
            emitter,
            "roll_dice",
            actor_player_id,
            dice_value=value,
            legal_moves=options,
        )

    def move_token(
        self,
        state: GameState,
        actor_player_id: str,
        token_index: int,
        route: Union[str, MoveRoute],
    ) -> ActionResult:
        """Validate and atomically resolve one pending move."""
        self._require_turn(state, actor_player_id)
        if state.phase != TurnPhase.AWAITING_MOVE or state.dice_value is None:
            raise InvalidActionError("No pending dice value; roll first", code="NO_PENDING_ROLL")
        if not isinstance(token_index, int) or isinstance(token_index, bool) or not 0 <= token_index < self.board.tokens_per_team:
            raise InvalidActionError("Invalid token index")
        try:
            move_route = coerce_route(route)
        except ValueError as exc:
            raise InvalidActionError(str(exc)) from exc

        team = state.current_team
        if team is None:  # pragma: no cover - invariants guarantee a team
            raise InvalidActionError("No scheduled team")
        token = team.tokens[token_index]
        dice = state.dice_value
        evaluation: MoveEvaluation = evaluate_move(self.board, state, team, token, dice, move_route)
        if not evaluation.legal or evaluation.option is None:
            raise InvalidActionError(evaluation.reason or "Illegal move")
        option = evaluation.option

        emitter = EventEmitter(state.last_event_seq)
        emitter.emit(
            EventType.PHASE_CHANGED,
            phase=TurnPhase.RESOLVING_ACTION.value,
            action="move_token",
            player_id=actor_player_id,
            team_id=team.id,
            token_id=token.id,
            route=option.route.value,
        )

        # --- apply movement + captures atomically (copy-on-write) -----------
        capture_by_key = {(c.team_id, c.token_id): c for c in option.captures}
        new_teams: list[Team] = []
        for t in state.teams:
            if t.id == team.id or any(c.team_id == t.id for c in option.captures):
                tokens: list[Token] = []
                for tok in t.tokens:
                    if t.id == team.id and tok.index == token.index:
                        tokens.append(replace(tok, state=option.to_state, progress=option.to_progress))
                    elif (t.id, tok.id) in capture_by_key:
                        tokens.append(replace(tok, state=TokenState.BASE, progress=None))
                    else:
                        tokens.append(tok)
                new_teams.append(replace(t, tokens=tuple(tokens)))
            else:
                new_teams.append(t)
        s = replace(state, teams=tuple(new_teams))

        # --- movement events -------------------------------------------------
        steps = move_steps(self.board, team.house_index, option)
        if option.exits_base:
            emitter.emit(
                EventType.TOKEN_EXITED_BASE,
                team_id=team.id,
                token_id=token.id,
                token_index=token.index,
                dice=dice,
                from_state=TokenState.BASE.value,
                to_state=option.to_state.value,
                to_progress=option.to_progress,
                to_cell=option.to_cell,
                steps=steps,
                round=s.round_number,
                opportunity_number=s.opportunity_number,
            )
        elif option.enters_lane:
            emitter.emit(
                EventType.TOKEN_ENTERED_HOME_LANE,
                team_id=team.id,
                token_id=token.id,
                token_index=token.index,
                dice=dice,
                from_state=TokenState.MAIN_TRACK.value,
                from_progress=option.from_progress,
                from_cell=option.from_cell,
                to_state=option.to_state.value,
                to_progress=option.to_progress,
                lane_index=option.to_lane_index,
                finished=option.finishes,
                steps=steps,
                round=s.round_number,
                opportunity_number=s.opportunity_number,
            )
        else:
            emitter.emit(
                EventType.TOKEN_MOVED,
                team_id=team.id,
                token_id=token.id,
                token_index=token.index,
                dice=dice,
                route=option.route.value,
                from_state=option.from_state.value,
                from_progress=option.from_progress,
                from_cell=option.from_cell,
                to_state=option.to_state.value,
                to_progress=option.to_progress,
                to_cell=option.to_cell,
                lane_index=option.to_lane_index,
                steps=steps,
                round=s.round_number,
                opportunity_number=s.opportunity_number,
            )

        # --- captures (all atomic, deterministic order) ----------------------
        emitter.emit(
            EventType.PHASE_CHANGED,
            phase=TurnPhase.RESOLVING_CAPTURE.value,
            player_id=actor_player_id,
            team_id=team.id,
            token_id=token.id,
            capture_count=len(option.captures),
        )
        team_order_index = {t.id: i for i, t in enumerate(s.teams)}
        captures: list[CaptureRecord] = []
        ordered_captures = sorted(
            option.captures, key=lambda c: (team_order_index[c.team_id], c.token_index)
        )
        for capture in ordered_captures:
            record = CaptureRecord(
                kind=capture.kind,
                team_id=capture.team_id,
                token_id=capture.token_id,
                token_index=capture.token_index,
                cell=capture.cell,
                from_progress=capture.from_progress,
                captured_by_team_id=team.id,
                captured_by_token_id=token.id,
                captured_by_player_id=actor_player_id,
            )
            captures.append(record)
            payload = dict(
                captured_team_id=capture.team_id,
                captured_token_id=capture.token_id,
                captured_token_index=capture.token_index,
                captured_by_team_id=team.id,
                captured_by_token_id=token.id,
                captured_by_player_id=actor_player_id,
                cell=capture.cell,
                from_state=TokenState.MAIN_TRACK.value,
                from_progress=capture.from_progress,
                to_state=TokenState.BASE.value,
                kind=capture.kind.value,
                round=s.round_number,
                opportunity_number=s.opportunity_number,
            )
            if capture.kind == CaptureKind.OPPONENT:
                emitter.emit(EventType.TOKEN_CAPTURED, **payload)
            else:
                emitter.emit(EventType.FRIENDLY_FIRE_CAPTURE, **payload)

        # --- finish & placement checks --------------------------------------
        emitter.emit(
            EventType.PHASE_CHANGED,
            phase=TurnPhase.CHECKING_FINISH.value,
            player_id=actor_player_id,
            team_id=team.id,
            token_id=token.id,
            finished=option.finishes,
        )
        team_after = s.team(team.id)
        if option.finishes:
            emitter.emit(
                EventType.TOKEN_FINISHED,
                team_id=team.id,
                token_id=token.id,
                token_index=token.index,
                lane_index=self.board.finish_lane_index,
                progress=self.board.finish_progress,
                finished_count=team_after.finished_count,
                team_completed=team_after.is_completed,
                round=s.round_number,
                opportunity_number=s.opportunity_number,
            )

        emitter.emit(
            EventType.PHASE_CHANGED,
            phase=TurnPhase.CHECKING_PLACEMENTS.value,
            player_id=actor_player_id,
            team_id=team.id,
            finished_count=team_after.finished_count,
            team_completed=team_after.is_completed,
        )
        team_completed = team_after.is_completed
        if team_completed:
            records = list(s.placements)
            place = len(records) + 1
            emitter.emit(
                EventType.TEAM_COMPLETED,
                team_id=team.id,
                team_name=team.name,
                house_index=team.house_index,
                place=place,
                finished_count=team_after.finished_count,
                round=s.round_number,
                opportunity_number=s.opportunity_number,
            )
            record = self._record_placement(records, emitter, team_after, PlacementMethod.FINISHED)
            s = replace(s, placements=tuple(records))
            _ = record

        # --- bonus evaluation (single extra roll, priority Six>Capture>Finish)
        emitter.emit(
            EventType.PHASE_CHANGED,
            phase=TurnPhase.EVALUATING_BONUS.value,
            player_id=actor_player_id,
            team_id=team.id,
            team_completed=team_completed,
        )
        bonus = evaluate_bonus(
            dice_value=dice,
            capture_kinds=[c.kind for c in captures],
            finished_token=option.finishes,
            team_completed=team_completed,
        )

        if bonus.granted:
            # Stay with the same scheduled player and opportunity awaiting a bonus roll.
            s = replace(
                s,
                phase=TurnPhase.AWAITING_ROLL,
                dice_value=None,
                bonus_pending=True,
            )
            emitter.emit(
                EventType.BONUS_GRANTED,
                player_id=s.current_player_id,
                team_id=team.id,
                dice_value=dice,
                sources=[src.value for src in bonus.sources],
                primary=bonus.primary.value if bonus.primary else None,
                granted_roll=True,
                opportunity_number=s.opportunity_number,
                round=s.round_number,
                is_winning_action=False,
            )
            return self._finish(
                s,
                emitter,
                "move_token",
                actor_player_id,
                dice_value=dice,
                move=option,
                captures=tuple(captures),
                bonus=bonus,
            )

        if team_completed:
            s = self._advance_opportunity(s, emitter, "TEAM_COMPLETED")
        else:
            s = self._advance_opportunity(s, emitter, "ACTION_RESOLVED")
        return self._finish(
            s,
            emitter,
            "move_token",
            actor_player_id,
            dice_value=dice,
            move=option,
            captures=tuple(captures),
            bonus=bonus,
        )

    def skip_turn(
        self,
        state: GameState,
        actor_player_id: str,
        reason: str = "SKIP",
    ) -> ActionResult:
        """Consume only the current scheduled opportunity (skip/disconnect)."""
        if state.is_complete:
            raise MatchCompleteError("Match is already complete")
        if actor_player_id not in (state.current_player_id, SYSTEM_ACTOR):
            raise UnauthorizedActionError(
                "Only the scheduled player or the system may skip the current opportunity"
            )
        emitter = EventEmitter(state.last_event_seq)
        emitter.emit(
            EventType.PLAYER_SKIPPED,
            player_id=state.current_player_id,
            team_id=state.current_team_id,
            reason=reason,
            round=state.round_number,
            opportunity_number=state.opportunity_number,
            dice_value=state.dice_value,
            phase=state.phase.value,
        )
        s = self._advance_opportunity(state, emitter, end_reason=reason)
        return self._finish(s, emitter, "skip_turn", actor_player_id)

    def _remove_player(
        self,
        state: GameState,
        actor_id: str,
        player_id: str,
        *,
        reason: str,
        action: str,
        event_type: str,
    ) -> ActionResult:
        """Eliminate or abandon one player; a surviving teammate continues."""
        if state.is_complete:
            raise MatchCompleteError("Match is already complete")
        team = state.team_of_player(player_id)
        if team is None:
            raise InvalidActionError(f"Unknown player: {player_id}")
        target = next((p for p in team.players if p.id == player_id), None)
        if target is None:  # pragma: no cover - defensive
            raise InvalidActionError(f"Unknown player: {player_id}")
        if target.eliminated:
            raise InvalidActionError("Player is already eliminated")
        if team.abandoned or state.placement_for(team.id) is not None:
            raise InvalidActionError("Team is no longer active")

        emitter = EventEmitter(state.last_event_seq)
        emitter.emit(
            event_type,
            player_id=player_id,
            team_id=team.id,
            actor=actor_id,
            reason=reason,
            round=state.round_number,
            opportunity_number=state.opportunity_number,
        )
        new_teams: list[Team] = []
        team_became_abandoned = False
        for existing in state.teams:
            if existing.id != team.id:
                new_teams.append(existing)
                continue
            players = tuple(
                replace(p, eliminated=True, elimination_reason=reason)
                if p.id == player_id
                else p
                for p in existing.players
            )
            updated = replace(existing, players=players)
            if updated.is_eliminated:
                updated = replace(updated, abandoned=True)
                if not existing.abandoned:
                    team_became_abandoned = True
            new_teams.append(updated)
        s = replace(state, teams=tuple(new_teams))
        if team_became_abandoned:
            emitter.emit(
                EventType.TEAM_ABANDONED,
                team_id=team.id,
                actor=actor_id,
                reason=reason,
                round=state.round_number,
                opportunity_number=state.opportunity_number,
            )

        if state.current_player_id == player_id or state.current_team_id == team.id and s.team(team.id).abandoned:
            s = self._advance_opportunity(s, emitter, end_reason=reason)
        else:
            finalized = self._try_finalize(s, emitter)
            if finalized is not None:
                s = finalized
        return self._finish(s, emitter, action, actor_id)

    def eliminate_player(
        self,
        state: GameState,
        actor_id: str,
        player_id: str,
        reason: str = "ELIMINATED",
    ) -> ActionResult:
        """Eliminate one player (e.g. offline timeout); teammate may continue."""
        return self._remove_player(
            state,
            actor_id,
            player_id,
            reason=reason,
            action="eliminate_player",
            event_type=EventType.PLAYER_ELIMINATED,
        )

    def abandon_player(
        self,
        state: GameState,
        actor_id: str,
        player_id: str,
        reason: str = "ABANDONED",
    ) -> ActionResult:
        """Explicitly abandon as one player; team retires only when all do."""
        return self._remove_player(
            state,
            actor_id,
            player_id,
            reason=reason,
            action="abandon_player",
            event_type=EventType.PLAYER_ABANDONED,
        )

    def abandon_match(
        self,
        state: GameState,
        actor_id: str,
        reason: str = TerminationReason.ABANDONED.value,
    ) -> ActionResult:
        """Close an active match as a no-contest ABANDONED record."""
        if state.is_complete:
            raise MatchCompleteError("Match is already complete")
        if not actor_id:
            raise UnauthorizedActionError("Actor is required to abandon a match")
        emitter = EventEmitter(state.last_event_seq)
        final_state = self._abandon_no_contest(state, emitter, reason, actor_id)
        return self._finish(final_state, emitter, "abandon_match", actor_id)

    def abandon_team(
        self,
        state: GameState,
        actor_id: str,
        team_id: str,
        reason: str = "ABANDONED",
    ) -> ActionResult:
        """Explicitly remove a team from the queue; it is placed last by formula."""
        if state.is_complete:
            raise MatchCompleteError("Match is already complete")
        team = state.team_or_none(team_id)
        if team is None:
            raise InvalidActionError(f"Unknown team: {team_id}")
        if state.placement_for(team_id) is not None or team.is_completed:
            raise InvalidActionError("Team is already placed")
        if team.abandoned:
            raise InvalidActionError("Team is already abandoned")

        emitter = EventEmitter(state.last_event_seq)
        emitter.emit(
            EventType.TEAM_ABANDONED,
            team_id=team_id,
            actor=actor_id,
            reason=reason,
            round=state.round_number,
            opportunity_number=state.opportunity_number,
        )
        new_teams = [replace(t, abandoned=True) if t.id == team_id else t for t in state.teams]
        s = replace(state, teams=tuple(new_teams))

        if s.current_team_id == team_id:
            s = self._advance_opportunity(s, emitter, end_reason="TEAM_ABANDONED")
        else:
            finalized = self._try_finalize(s, emitter)
            if finalized is not None:
                s = finalized
        return self._finish(s, emitter, "abandon_team", actor_id)

    def terminate_match(
        self,
        state: GameState,
        actor_id: str,
        reason: str = TerminationReason.ADMIN.value,
    ) -> ActionResult:
        """Administrative or time-limit termination with deterministic placements."""
        if state.is_complete:
            raise MatchCompleteError("Match is already complete")
        if not actor_id:
            raise UnauthorizedActionError("Actor is required to terminate a match")
        try:
            termination_reason = TerminationReason(reason)
        except ValueError as exc:
            raise InvalidActionError(f"Unsupported termination reason: {reason}") from exc
        if termination_reason not in (TerminationReason.ADMIN, TerminationReason.TIME_LIMIT):
            raise InvalidActionError(
                "terminate_match supports ADMIN or TIME_LIMIT; natural finishes are automatic"
            )
        emitter = EventEmitter(state.last_event_seq)
        s = self._finalize_by_progress(state, emitter, termination_reason, actor_id)
        return self._finish(s, emitter, "terminate_match", actor_id)


def _unused_capture_guard() -> None:  # pragma: no cover
    _ = CapturePrediction
    _ = field
    _ = ArenaEngineError
