/* Offline pass-and-play engine rules: setup, movement, captures, bonus rules,
 * three-six forfeits, gateway/lane finishing, scheduling, placements,
 * abandonment, termination and full-match simulation. */

import { describe, expect, it } from "vitest";
import {
  computeLocalLegalMoves,
  createLocalMatch,
  localAbandonTeam,
  localCurrentPlayerName,
  localCurrentTeam,
  localEvents,
  localMove,
  localRoll,
  localSkip,
  localTerminate,
  mulberry32,
  type LocalMatchConfig,
} from "@/game/localEngine";
import type { EventView, LegalMove, LocalMatchView, TokenState, TokenView } from "@/types";

const fixedRng = (value = 0.5) => () => value;
const die = (value: number) => () => (value - 0.5) / 6;

function makeConfig(overrides: Partial<LocalMatchConfig> = {}): LocalMatchConfig {
  return {
    matchId: "match_test",
    name: "Test Arena",
    rng: fixedRng(0.5),
    teams: [
      { house: "VALKYRIE", name: "Valkyrie", players: [{ name: "Astra" }] },
      { house: "DRAKONIS", name: "Drakonis", players: [{ name: "Boreas" }] },
    ],
    ...overrides,
  };
}

function makeMatch(overrides: Partial<LocalMatchConfig> = {}): LocalMatchView {
  return createLocalMatch(makeConfig(overrides));
}

function setToken(
  match: LocalMatchView,
  teamId: string,
  tokenIndex: number,
  patch: Partial<TokenView>,
): void {
  const team = match.state?.teams.find((candidate) => candidate.id === teamId);
  if (!team) throw new Error(`Unknown team ${teamId}`);
  team.tokens[tokenIndex] = { ...team.tokens[tokenIndex], ...patch };
}

function tokenPatch(state: TokenState, progress: number | null, cell: number | null = null): Partial<TokenView> {
  return { state, progress, cell };
}

function moveFor(moves: LegalMove[], tokenIndex: number, route?: LegalMove["route"]): LegalMove | undefined {
  return moves.find(
    (move) => move.token_index === tokenIndex && (route === undefined || move.route === route),
  );
}

describe("createLocalMatch", () => {
  it("builds a six-house duo battle with 24 shared tokens and 12 players", () => {
    const rng = mulberry32(12345);
    const match = createLocalMatch({
      matchId: "six_house",
      seed: 12345,
      rng,
      name: "Grand Battle",
      teams: [
        { house: "VALKYRIE", players: [{ name: "A1" }, { name: "A2" }] },
        { house: "DRAKONIS", players: [{ name: "B1" }, { name: "B2" }] },
        { house: "NORTHWOLF", players: [{ name: "C1" }, { name: "C2" }] },
        { house: "ELDERGROVE", players: [{ name: "D1" }, { name: "D2" }] },
        { house: "ARCANUM", players: [{ name: "E1" }, { name: "E2" }] },
        { house: "IRONCLAD", players: [{ name: "F1" }, { name: "F2" }] },
      ],
    });
    expect(match.mode).toBe("local");
    expect(match.status).toBe("IN_PROGRESS");
    expect(match.state_version).toBe(1);
    expect(match.state?.version).toBe(1);
    expect(match.state?.board_version).toBe("g2-balanced-60-v1");
    expect(match.state?.phase).toBe("AWAITING_ROLL");
    expect(match.state?.round_number).toBe(1);
    expect(match.state?.opportunity_number).toBe(1);
    expect(match.state?.active_house_indices).toEqual([0, 1, 2, 3, 4, 5]);
    expect(match.state?.team_order).toEqual([
      "team_1",
      "team_2",
      "team_3",
      "team_4",
      "team_5",
      "team_6",
    ]);
    expect(match.teams).toHaveLength(6);
    expect(match.players).toHaveLength(12);
    expect(match.teams.flatMap((team) => team.tokens)).toHaveLength(24);
    expect(match.teams.map((team) => team.house_id)).toEqual([
      "VALKYRIE",
      "DRAKONIS",
      "NORTHWOLF",
      "ELDERGROVE",
      "ARCANUM",
      "IRONCLAD",
    ]);
    expect(match.teams.every((team) => team.tokens.every((token) => token.state === "BASE"))).toBe(true);
    for (const team of match.teams) {
      const order = match.seat_orders[team.id];
      expect(order).toHaveLength(2);
      expect(new Set(order)).toEqual(new Set(team.players.map((player) => player.id)));
    }
    // Seeded duo order: deterministic for the same seed, and both players are scheduled.
    const firstRound = match.seat_orders["team_1"][0];
    const replay = createLocalMatch({
      matchId: "six_house",
      rng: mulberry32(12345),
      teams: [
        { house: "VALKYRIE", players: [{ name: "A1" }, { name: "A2" }] },
        { house: "DRAKONIS", players: [{ name: "B1" }, { name: "B2" }] },
        { house: "NORTHWOLF", players: [{ name: "C1" }, { name: "C2" }] },
        { house: "ELDERGROVE", players: [{ name: "D1" }, { name: "D2" }] },
        { house: "ARCANUM", players: [{ name: "E1" }, { name: "E2" }] },
        { house: "IRONCLAD", players: [{ name: "F1" }, { name: "F2" }] },
      ],
    });
    expect(replay.seat_orders).toEqual(match.seat_orders);
    expect(replay.tie_break_order).toEqual(match.tie_break_order);
    expect(match.state?.current_player_id).toBe(firstRound);
    expect(localCurrentPlayerName(match)).toBe(
      firstRound === "team_1_p1" ? "A1" : "A2",
    );
    expect(localCurrentTeam(match)?.id).toBe("team_1");
  });

  it("emits MatchStarted, PlayerScheduled and TurnStarted as contiguous setup events", () => {
    const match = makeMatch();
    const events = localEvents(match);
    expect(events.map((event) => event.type)).toEqual([
      "MatchStarted",
      "PlayerScheduled",
      "TurnStarted",
    ]);
    expect(events.map((event) => event.seq)).toEqual([1, 2, 3]);
    expect(events.every((event) => event.state_version === 1)).toBe(true);
    expect(match.state?.last_event_seq).toBe(3);
    expect(events[0].payload).toMatchObject({
      match_id: "match_test",
      board_version: "g2-balanced-60-v1",
      team_count: 2,
      active_house_indices: [0, 1],
      team_order: ["team_1", "team_2"],
    });
    expect(events[1].payload).toMatchObject({
      player_id: "team_1_p1",
      team_id: "team_1",
      round: 1,
      opportunity_number: 1,
    });
    expect(events[2].payload).toMatchObject({
      phase: "AWAITING_ROLL",
      opportunity_number: 1,
    });
  });

  it("rejects invalid configurations", () => {
    expect(() => makeMatch({ teams: [{ house: "VALKYRIE", players: [{ name: "A" }] }] })).toThrow(
      /between 2 and 6 teams/,
    );
    expect(() =>
      makeMatch({
        teams: Array.from({ length: 7 }, (_, index) => ({
          house: "VALKYRIE" as const,
          players: [{ name: `P${index}` }],
        })),
      }),
    ).toThrow(/between 2 and 6 teams/);
    expect(() =>
      makeMatch({
        teams: [
          { house: "VALKYRIE", players: [{ name: "A" }] },
          { house: "VALKYRIE", players: [{ name: "B" }] },
        ],
      }),
    ).toThrow(/distinct house/);
    expect(() =>
      makeMatch({
        teams: [
          { house: "VALKYRIE", players: [] },
          { house: "DRAKONIS", players: [{ name: "B" }] },
        ],
      }),
    ).toThrow(/one or two players/);
    expect(() =>
      makeMatch({
        teams: [
          { house: "VALKYRIE", players: [{ name: "A" }, { name: "B" }, { name: "C" }] },
          { house: "DRAKONIS", players: [{ name: "D" }] },
        ],
      }),
    ).toThrow(/one or two players/);
    expect(() =>
      makeMatch({
        teams: [
          { house: "UNKNOWN" as never, players: [{ name: "A" }] },
          { house: "DRAKONIS", players: [{ name: "B" }] },
        ],
      }),
    ).toThrow(/Unknown house/);
    expect(() =>
      makeMatch({
        teams: [
          { id: "dup", house: "VALKYRIE", players: [{ name: "A" }] },
          { id: "dup", house: "DRAKONIS", players: [{ name: "B" }] },
        ],
      }),
    ).toThrow(/Duplicate team id/);
  });
});

describe("rolls, base exits and the two-round scheduler", () => {
  it("interleaves round 1 and round 2 for two solo teams, then cycles", () => {
    let match = makeMatch();
    const seen: Array<[string, string, number]> = [];
    for (let step = 0; step < 8; step += 1) {
      seen.push([
        match.state!.current_team_id!,
        match.state!.current_player_id!,
        match.state!.round_number,
      ]);
      match = localSkip(match).match;
    }
    expect(seen).toEqual([
      ["team_1", "team_1_p1", 1],
      ["team_2", "team_2_p1", 1],
      ["team_1", "team_1_p1", 2],
      ["team_2", "team_2_p1", 2],
      ["team_1", "team_1_p1", 1],
      ["team_2", "team_2_p1", 1],
      ["team_1", "team_1_p1", 2],
      ["team_2", "team_2_p1", 2],
    ]);
    expect(match.state?.opportunity_number).toBe(9);
    expect(match.state?.version).toBe(9);
  });

  it("interleaves duo teammates using the seeded persisted order", () => {
    const match = createLocalMatch({
      matchId: "duo_test",
      rng: fixedRng(0.1), // duo seat flip is true for every team
      teams: [
        { house: "VALKYRIE", players: [{ name: "Astra" }, { name: "Atlas" }] },
        { house: "DRAKONIS", players: [{ name: "Boreas" }, { name: "Brine" }] },
      ],
    });
    expect(match.seat_orders["team_1"]).toEqual(["team_1_p2", "team_1_p1"]);
    expect(match.seat_orders["team_2"]).toEqual(["team_2_p2", "team_2_p1"]);
    let current = match;
    const schedule: string[] = [];
    for (let step = 0; step < 4; step += 1) {
      schedule.push(`${current.state!.current_team_id}:${current.state!.current_player_id}:${current.state!.round_number}`);
      current = localSkip(current).match;
    }
    expect(schedule).toEqual([
      "team_1:team_1_p2:1",
      "team_2:team_2_p2:1",
      "team_1:team_1_p1:2",
      "team_2:team_2_p1:2",
    ]);
    // After four skips the cycle wraps back to team 1's round-1 player.
    expect(localCurrentPlayerName(current)).toBe("Atlas");
  });

  it("auto-ends the opportunity when a low roll has no legal move", () => {
    const match = makeMatch();
    const outcome = localRoll(match, die(2));
    expect(outcome.dice).toBe(2);
    expect(outcome.events.map((event) => event.type)).toEqual([
      "DiceRolled",
      "OpportunityEnded",
      "PlayerScheduled",
      "TurnStarted",
    ]);
    expect(outcome.events.find((event) => event.type === "DiceRolled")?.payload).toMatchObject({
      dice: 2,
      is_bonus_roll: false,
      consecutive_sixes: 0,
    });
    expect(outcome.events.find((event) => event.type === "OpportunityEnded")?.payload).toMatchObject({
      reason: "NO_LEGAL_MOVE",
      player_id: "team_1_p1",
    });
    expect(outcome.match.state?.current_team_id).toBe("team_2");
    expect(outcome.match.state?.phase).toBe("AWAITING_ROLL");
    expect(outcome.match.state?.dice_value).toBeNull();
    expect(outcome.events.some((event) => event.type === "BonusGranted")).toBe(false);
  });

  it("releases a token from base on a 1 or 6 and shows every legal choice", () => {
    const match = makeMatch();
    const rolled = localRoll(match, die(1));
    expect(rolled.match.state?.phase).toBe("AWAITING_MOVE");
    expect(rolled.match.state?.dice_value).toBe(1);
    expect(rolled.match.legal_moves).toHaveLength(4);
    expect(rolled.match.legal_moves.every((move) => move.route === "BASE_EXIT")).toBe(true);
    expect(rolled.match.legal_moves[0]).toMatchObject({
      token_index: 0,
      token_id: "team_1:token:0",
      from_state: "BASE",
      to_state: "MAIN_TRACK",
      to_progress: 0,
      to_cell: 0,
      exits_base: true,
      dice_value: 1,
    });
    const moved = localMove(rolled.match, 0, "BASE_EXIT");
    expect(moved.captures).toBe(0);
    const token = moved.match.state!.teams[0].tokens[0];
    expect(token).toMatchObject({ state: "MAIN_TRACK", progress: 0, cell: 0 });
    expect(moved.events[0]).toMatchObject({ type: "PhaseChanged" });
    expect(moved.events.find((event) => event.type === "TokenExitedBase")?.payload).toMatchObject({
      token_id: "team_1:token:0",
      to_cell: 0,
      round: 1,
      opportunity_number: 1,
    });
    expect(moved.events.some((event) => event.type === "BonusGranted")).toBe(false);
    expect(moved.events.some((event) => event.type === "OpportunityEnded")).toBe(true);
    expect(moved.match.state?.current_team_id).toBe("team_2");
    expect(moved.match.state?.phase).toBe("AWAITING_ROLL");
  });

  it("grants one bonus roll on a six to the same player and keeps the opportunity", () => {
    const rolled = localRoll(makeMatch(), die(6));
    expect(rolled.match.state?.consecutive_sixes).toBe(1);
    const moved = localMove(rolled.match, 0, "BASE_EXIT");
    expect(moved.match.state).toMatchObject({
      phase: "AWAITING_ROLL",
      bonus_pending: true,
      current_team_id: "team_1",
      current_player_id: "team_1_p1",
      opportunity_number: 1,
      dice_value: null,
    });
    expect(moved.events.filter((event) => event.type === "BonusGranted")).toHaveLength(1);
    expect(moved.events.find((event) => event.type === "BonusGranted")?.payload).toMatchObject({
      player_id: "team_1_p1",
      team_id: "team_1",
      sources: ["SIX"],
      primary: "SIX",
      granted_roll: true,
    });
    expect(moved.events.some((event) => event.type === "OpportunityEnded")).toBe(false);

    const bonus = localRoll(moved.match, die(3));
    expect(bonus.events.find((event) => event.type === "DiceRolled")?.payload).toMatchObject({
      dice: 3,
      is_bonus_roll: true,
      consecutive_sixes: 0,
    });
    const bonusMove = localMove(bonus.match, 0, "MAIN_TRACK");
    expect(bonusMove.match.state?.current_team_id).toBe("team_2");
    expect(bonusMove.match.state?.phase).toBe("AWAITING_ROLL");
    expect(bonusMove.match.state?.bonus_pending).toBe(false);
  });

  it("moves an existing token on a 1 or 6 as an alternative to leaving base", () => {
    const rolled = localRoll(makeMatch(), die(6));
    // Put a token on the track first (also exercises a bonus after leaving base).
    const out = localMove(rolled.match, 0, "BASE_EXIT");
    const bonus = localRoll(out.match, die(6));
    expect(moveFor(bonus.match.legal_moves, 0, "MAIN_TRACK")).toBeDefined();
    expect(moveFor(bonus.match.legal_moves, 1, "BASE_EXIT")).toBeDefined();
    const moved = localMove(bonus.match, 0, "MAIN_TRACK");
    expect(moved.match.state!.teams[0].tokens[0]).toMatchObject({ progress: 6, cell: 6 });
    expect(moved.match.state?.consecutive_sixes).toBe(2);
    expect(moved.match.state?.bonus_pending).toBe(true);
  });

  it("forfeits the turn and cancels the move on the third consecutive six", () => {
    let match = makeMatch();
    match = localRoll(match, die(6)).match;
    match = localMove(match, 0).match;
    expect(match.state?.bonus_pending).toBe(true);
    match = localRoll(match, die(6)).match;
    match = localMove(match, 1).match;
    expect(match.state?.consecutive_sixes).toBe(2);
    expect(match.state?.current_team_id).toBe("team_1");
    expect(match.state?.bonus_pending).toBe(true);

    const third = localRoll(match, die(6));
    expect(third.dice).toBe(6);
    expect(third.match.state).toMatchObject({
      phase: "AWAITING_ROLL",
      current_team_id: "team_2",
      current_player_id: "team_2_p1",
      dice_value: null,
      consecutive_sixes: 0,
      bonus_pending: false,
      round_number: 1,
    });
    // Tokens 0 and 1 stay where they were; no third token was released.
    expect(third.match.state!.teams[0].tokens.filter((token) => token.state === "MAIN_TRACK")).toHaveLength(2);
    expect(third.events.find((event) => event.type === "TurnForfeited")?.payload).toMatchObject({
      player_id: "team_1_p1",
      reason: "THREE_CONSECUTIVE_SIXES",
      dice: 6,
    });
    expect(third.events.find((event) => event.type === "OpportunityEnded")?.payload).toMatchObject({
      reason: "THREE_CONSECUTIVE_SIXES",
    });
    expect(third.events.some((event) => event.type === "BonusGranted")).toBe(false);
    expect(third.match.state?.opportunity_number).toBe(2);
  });

  it("resets the consecutive-six count after a non-six action", () => {
    let match = makeMatch();
    match = localMove(localRoll(match, die(6)).match, 0).match;
    expect(match.state?.consecutive_sixes).toBe(1);
    match = localRoll(match, die(3)).match;
    expect(match.state?.consecutive_sixes).toBe(0);
    const moved = localMove(match, 0);
    expect(moved.match.state?.consecutive_sixes).toBe(0);
    expect(moved.match.state?.current_team_id).toBe("team_2");
  });
});

describe("gateway stop and private home lane", () => {
  function gatewayMatch(friendlyFire = false): LocalMatchView {
    const match = makeMatch({ friendlyFire });
    setToken(match, "team_1", 0, tokenPatch("MAIN_TRACK", 59, 59));
    return match;
  }

  it("offers continuing on the track before entering the lane at the gateway", () => {
    const match = gatewayMatch();
    const rolled = localRoll(match, die(2));
    const token0 = rolled.match.legal_moves.filter((move) => move.token_index === 0);
    expect(token0.map((move) => move.route)).toEqual(["MAIN_TRACK", "ENTER_LANE"]);
    expect(token0[0]).toMatchObject({
      from_progress: 59,
      from_cell: 59,
      to_state: "MAIN_TRACK",
      to_progress: 1,
      to_cell: 1,
      exits_base: false,
      enters_lane: false,
    });
    expect(token0[1]).toMatchObject({
      route: "ENTER_LANE",
      to_state: "HOME_LANE",
      to_progress: 61,
      to_lane_index: 1,
      to_cell: null,
      enters_lane: true,
      finishes: false,
    });
    const entered = localMove(rolled.match, 0, "ENTER_LANE");
    expect(entered.match.state!.teams[0].tokens[0]).toMatchObject({
      state: "HOME_LANE",
      progress: 61,
      cell: null,
    });
    expect(entered.events.find((event) => event.type === "TokenEnteredHomeLane")?.payload).toMatchObject({
      from_state: "MAIN_TRACK",
      from_progress: 59,
      to_state: "HOME_LANE",
      to_progress: 61,
      lane_index: 1,
      finished: false,
    });
    expect(entered.match.state?.current_team_id).toBe("team_2");
  });

  it("continues around the ring when the player declines the gateway entry", () => {
    const rolled = localRoll(gatewayMatch(), die(2));
    const declined = localMove(rolled.match, 0, "MAIN_TRACK");
    expect(declined.match.state!.teams[0].tokens[0]).toMatchObject({
      state: "MAIN_TRACK",
      progress: 1,
      cell: 1,
    });
    expect(declined.events.find((event) => event.type === "TokenMoved")?.payload).toMatchObject({
      from_progress: 59,
      from_cell: 59,
      to_progress: 1,
      to_cell: 1,
    });
    expect(declined.match.state?.current_team_id).toBe("team_2");
  });

  it("finishes directly from the gateway on a six and records SIX and FINISH sources", () => {
    const rolled = localRoll(gatewayMatch(), die(6));
    const token0 = rolled.match.legal_moves.filter((move) => move.token_index === 0);
    expect(token0.map((move) => move.route)).toEqual(["MAIN_TRACK", "ENTER_LANE"]);
    expect(token0[1]).toMatchObject({
      route: "ENTER_LANE",
      to_state: "FINISHED",
      to_progress: 65,
      to_lane_index: 5,
      finishes: true,
    });
    expect(token0[0]).toMatchObject({ to_state: "MAIN_TRACK", to_progress: 5, to_cell: 5 });
    const finished = localMove(rolled.match, 0, "ENTER_LANE");
    expect(finished.match.state!.teams[0].tokens[0]).toMatchObject({
      state: "FINISHED",
      progress: 65,
      cell: null,
    });
    const types = finished.events.map((event) => event.type);
    expect(types.indexOf("TokenEnteredHomeLane")).toBeLessThan(types.indexOf("TokenFinished"));
    const bonus = finished.events.find((event) => event.type === "BonusGranted");
    expect(bonus?.payload).toMatchObject({
      sources: ["SIX", "FINISH"],
      primary: "SIX",
      granted_roll: true,
    });
    expect(finished.match.state?.bonus_pending).toBe(true);
    expect(finished.match.state?.current_team_id).toBe("team_1");
    const team = finished.match.teams[0];
    expect(team.finished_count).toBe(1);
    expect(team.completed).toBe(false);
    // 67 for the finished token plus 0 for the other base tokens.
    expect(team.progress_score).toBe(67);
  });

  it("allows exact lane finishes and rejects overshooting rolls as no legal move", () => {
    const match = makeMatch();
    setToken(match, "team_1", 0, tokenPatch("HOME_LANE", 64, null));
    setToken(match, "team_1", 1, tokenPatch("FINISHED", 65, null));
    setToken(match, "team_1", 2, tokenPatch("FINISHED", 65, null));
    setToken(match, "team_1", 3, tokenPatch("FINISHED", 65, null));

    const teams = match.state!.teams;
    expect(
      computeLocalLegalMoves(teams, "team_1", 2, "AWAITING_MOVE").filter(
        (move) => move.token_index === 0,
      ),
    ).toHaveLength(0);
    expect(moveFor(computeLocalLegalMoves(teams, "team_1", 1, "AWAITING_MOVE"), 0)).toMatchObject({
      route: "HOME_LANE",
      to_state: "FINISHED",
      to_progress: 65,
      finishes: true,
    });

    const overshoot = localRoll(match, die(2));
    expect(overshoot.match.legal_moves).toHaveLength(0);
    expect(overshoot.events.find((event) => event.type === "OpportunityEnded")?.payload).toMatchObject({
      reason: "NO_LEGAL_MOVE",
    });
    expect(overshoot.match.state?.current_team_id).toBe("team_2");
  });

  it("advances inside the lane and grants a finish bonus for a non-fourth token", () => {
    const match = makeMatch();
    setToken(match, "team_1", 0, tokenPatch("HOME_LANE", 60, null));
    const rolled = localRoll(match, die(5));
    expect(moveFor(rolled.match.legal_moves, 0)).toMatchObject({
      route: "HOME_LANE",
      to_state: "FINISHED",
      to_progress: 65,
      finishes: true,
      dice_value: 5,
    });
    const finished = localMove(rolled.match, 0);
    expect(finished.events.find((event) => event.type === "BonusGranted")?.payload).toMatchObject({
      sources: ["FINISH"],
      primary: "FINISH",
    });
    expect(finished.match.state).toMatchObject({
      phase: "AWAITING_ROLL",
      bonus_pending: true,
      current_team_id: "team_1",
      opportunity_number: 1,
    });
  });

  it("keeps lane stacks safe and exempt from friendly fire", () => {
    const match = makeMatch({ friendlyFire: true });
    setToken(match, "team_1", 0, tokenPatch("HOME_LANE", 61, null));
    setToken(match, "team_1", 1, tokenPatch("HOME_LANE", 61, null));
    const rolled = localRoll(match, die(1));
    const move = moveFor(rolled.match.legal_moves, 0, "HOME_LANE");
    expect(move).toBeDefined();
    expect(move?.captures).toEqual([]);
    const moved = localMove(rolled.match, 0, "HOME_LANE");
    expect(moved.match.state!.teams[0].tokens[0]).toMatchObject({ state: "HOME_LANE", progress: 62 });
    expect(moved.match.state!.teams[0].tokens[1]).toMatchObject({ state: "HOME_LANE", progress: 61 });
  });
});

describe("stacking, shared safe cells, blocking and captures", () => {
  it("shares start cells across teams without blocking base exit or capturing", () => {
    const match = makeMatch();
    setToken(match, "team_1", 0, tokenPatch("MAIN_TRACK", 0, 0));
    const rolled = localRoll(match, die(1));
    const exits = rolled.match.legal_moves.filter(
      (move) => move.token_index > 0 && move.route === "BASE_EXIT",
    );
    expect(exits).toHaveLength(3);
    expect(exits.every((move) => move.to_cell === 0 && move.captures.length === 0)).toBe(true);
    const stacked = localMove(rolled.match, 1, "BASE_EXIT");
    const onStart = stacked.match.state!.teams[0].tokens.filter(
      (token) => token.state === "MAIN_TRACK" && token.cell === 0,
    );
    expect(onStart).toHaveLength(2);
    expect(stacked.captures).toBe(0);

    // An opponent token on Valkyrie's start (cell 0) never blocks base exit
    // and is not captured: both teams share the start cell.
    const shared = makeMatch();
    setToken(shared, "team_2", 0, tokenPatch("MAIN_TRACK", 65, 0)); // Drakonis start 13 + 65 = 0 (mod 78)
    const sharedRoll = localRoll(shared, die(1));
    expect(sharedRoll.match.legal_moves).toHaveLength(4);
    expect(
      sharedRoll.match.legal_moves.every(
        (move) => move.route === "BASE_EXIT" && move.to_cell === 0 && move.captures.length === 0,
      ),
    ).toBe(true);
    const sharedMove = localMove(sharedRoll.match, 0, "BASE_EXIT");
    expect(sharedMove.captures).toBe(0);
    expect(sharedMove.match.state!.teams[0].tokens[0]).toMatchObject({
      state: "MAIN_TRACK",
      progress: 0,
      cell: 0,
    });
    expect(sharedMove.match.state!.teams[1].tokens[0]).toMatchObject({
      state: "MAIN_TRACK",
      progress: 65,
      cell: 0,
    });
    expect(sharedMove.events.some((event) => event.type === "TokenCaptured")).toBe(false);
    expect(sharedMove.match.state?.current_team_id).toBe("team_2");
  });

  it("captures all opponent tokens on a non-safe cell and grants one capture bonus", () => {
    const match = makeMatch();
    setToken(match, "team_1", 0, tokenPatch("MAIN_TRACK", 1, 1));
    setToken(match, "team_2", 0, tokenPatch("MAIN_TRACK", 53, 3));
    setToken(match, "team_2", 1, tokenPatch("MAIN_TRACK", 53, 3));
    const rolled = localRoll(match, die(2));
    const move = moveFor(rolled.match.legal_moves, 0, "MAIN_TRACK");
    expect(move?.to_cell).toBe(3);
    expect(move?.captures.map((capture) => [capture.kind, capture.token_index])).toEqual([
      ["OPPONENT", 0],
      ["OPPONENT", 1],
    ]);
    const result = localMove(rolled.match, 0, "MAIN_TRACK");
    expect(result.captures).toBe(2);
    expect(result.match.state!.teams[0].tokens[0]).toMatchObject({
      state: "MAIN_TRACK",
      progress: 3,
      cell: 3,
    });
    expect(result.match.state!.teams[1].tokens[0]).toMatchObject({
      state: "BASE",
      progress: null,
      cell: null,
    });
    expect(result.match.state!.teams[1].tokens[1]).toMatchObject({ state: "BASE", progress: null });
    expect(result.match.state!.teams[1].progress_score).toBe(0);
    expect(result.events.filter((event) => event.type === "TokenCaptured")).toHaveLength(2);
    const capturedEvents = result.events.filter((event) => event.type === "TokenCaptured");
    expect(capturedEvents[0].payload).toMatchObject({
      kind: "OPPONENT",
      cell: 3,
      captured_team_id: "team_2",
      captured_token_id: "team_2:token:0",
      captured_by_team_id: "team_1",
      captured_by_token_id: "team_1:token:0",
      captured_by_player_id: "team_1_p1",
    });
    expect(result.events.find((event) => event.type === "BonusGranted")?.payload).toMatchObject({
      sources: ["OPPONENT_CAPTURE"],
      primary: "CAPTURE",
      granted_roll: true,
    });
    expect(result.match.state).toMatchObject({
      phase: "AWAITING_ROLL",
      bonus_pending: true,
      current_team_id: "team_1",
      current_player_id: "team_1_p1",
    });
  });

  it("shares star cells with opponents, blocks them on home-safe gateways, and allows own stacking", () => {
    // Star cell 8: team_1 token 0 is on cell 7 (progress 7); team_2 token 0
    // is already on star cell 8 (Drakonis start 13 + 73 = 8 mod 78).
    const match = makeMatch();
    setToken(match, "team_1", 0, tokenPatch("MAIN_TRACK", 7, 7));
    setToken(match, "team_2", 0, tokenPatch("MAIN_TRACK", 73, 8));
    const rolled = localRoll(match, die(1));
    const sharedMove = moveFor(rolled.match.legal_moves, 0, "MAIN_TRACK");
    expect(sharedMove).toMatchObject({ to_cell: 8, captures: [] });
    const moved = localMove(rolled.match, 0, "MAIN_TRACK");
    expect(moved.captures).toBe(0);
    expect(moved.match.state!.teams[0].tokens[0]).toMatchObject({ state: "MAIN_TRACK", cell: 8 });
    expect(moved.match.state!.teams[1].tokens[0]).toMatchObject({
      state: "MAIN_TRACK",
      progress: 73,
      cell: 8,
    });
    expect(moved.events.some((event) => event.type === "TokenCaptured")).toBe(false);

    // Own teammate on the star cell: landing is legal and capture-free.
    const own = makeMatch();
    setToken(own, "team_1", 0, tokenPatch("MAIN_TRACK", 7, 7));
    setToken(own, "team_1", 1, tokenPatch("MAIN_TRACK", 8, 8));
    const ownRoll = localRoll(own, die(1));
    const safeMove = moveFor(ownRoll.match.legal_moves, 0, "MAIN_TRACK");
    expect(safeMove).toMatchObject({ to_cell: 8, captures: [] });
    const ownMoved = localMove(ownRoll.match, 0, "MAIN_TRACK");
    expect(ownMoved.match.state!.teams[0].tokens[0]).toMatchObject({ cell: 8 });
    expect(ownMoved.match.state!.teams[0].tokens[1]).toMatchObject({ cell: 8, state: "MAIN_TRACK" });

    // Home-safe gateway cell 74 is not shared: an opponent blocks landing.
    // team_1 token 0 is on progress 73; team_2 token 0 is on cell 74
    // (Drakonis start 13 + 61 = 74 mod 78).
    const gateway = makeMatch();
    setToken(gateway, "team_1", 0, tokenPatch("MAIN_TRACK", 73, 73));
    setToken(gateway, "team_2", 0, tokenPatch("MAIN_TRACK", 61, 74));
    const gatewayRoll = localRoll(gateway, die(1));
    expect(moveFor(gatewayRoll.match.legal_moves, 0, "MAIN_TRACK")).toBeUndefined();

    // Own teammate on the gateway cell: landing is legal and capture-free.
    const gatewayOwn = makeMatch();
    setToken(gatewayOwn, "team_1", 0, tokenPatch("MAIN_TRACK", 73, 73));
    setToken(gatewayOwn, "team_1", 1, tokenPatch("MAIN_TRACK", 74, 74));
    const gatewayOwnRoll = localRoll(gatewayOwn, die(1));
    expect(moveFor(gatewayOwnRoll.match.legal_moves, 0, "MAIN_TRACK")).toMatchObject({
      to_cell: 74,
      captures: [],
    });
  });

  it("captures opponents while sparing teammates when Friendly Fire is off", () => {
    const match = makeMatch();
    setToken(match, "team_1", 0, tokenPatch("MAIN_TRACK", 1, 1));
    setToken(match, "team_1", 1, tokenPatch("MAIN_TRACK", 3, 3));
    setToken(match, "team_2", 0, tokenPatch("MAIN_TRACK", 53, 3));
    const rolled = localRoll(match, die(2));
    const move = moveFor(rolled.match.legal_moves, 0, "MAIN_TRACK");
    expect(move?.captures.map((capture) => capture.kind)).toEqual(["OPPONENT"]);
    const moved = localMove(rolled.match, 0, "MAIN_TRACK");
    expect(moved.match.state!.teams[0].tokens[1]).toMatchObject({
      state: "MAIN_TRACK",
      progress: 3,
      cell: 3,
    });
    expect(moved.match.state!.teams[1].tokens[0].state).toBe("BASE");
    expect(moved.captures).toBe(1);
  });

  it("applies Friendly Fire to every teammate on a non-safe landing cell and records both sources", () => {
    const match = makeMatch({ friendlyFire: true });
    setToken(match, "team_1", 0, tokenPatch("MAIN_TRACK", 1, 1));
    setToken(match, "team_1", 1, tokenPatch("MAIN_TRACK", 3, 3));
    setToken(match, "team_2", 0, tokenPatch("MAIN_TRACK", 53, 3));
    const rolled = localRoll(match, die(2));
    const move = moveFor(rolled.match.legal_moves, 0, "MAIN_TRACK");
    expect(move?.captures.map((capture) => [capture.kind, capture.team_id, capture.token_id])).toEqual([
      ["FRIENDLY_FIRE", "team_1", "team_1:token:1"],
      ["OPPONENT", "team_2", "team_2:token:0"],
    ]);
    const result = localMove(rolled.match, 0, "MAIN_TRACK");
    expect(result.captures).toBe(2);
    expect(result.match.state!.teams[0].tokens[0]).toMatchObject({ cell: 3, state: "MAIN_TRACK" });
    expect(result.match.state!.teams[0].tokens[1]).toMatchObject({
      state: "BASE",
      progress: null,
      cell: null,
    });
    expect(result.match.state!.teams[1].tokens[0]).toMatchObject({ state: "BASE", progress: null });
    expect(result.events.filter((event) => event.type === "TokenCaptured")).toHaveLength(1);
    expect(result.events.filter((event) => event.type === "FriendlyFireCapture")).toHaveLength(1);
    expect(result.events.find((event) => event.type === "FriendlyFireCapture")?.payload).toMatchObject({
      kind: "FRIENDLY_FIRE",
      captured_team_id: "team_1",
      captured_token_id: "team_1:token:1",
      captured_by_team_id: "team_1",
      cell: 3,
    });
    expect(result.events.find((event) => event.type === "BonusGranted")?.payload).toMatchObject({
      sources: ["OPPONENT_CAPTURE", "FRIENDLY_FIRE_CAPTURE"],
      primary: "CAPTURE",
    });
    expect(result.match.state?.bonus_pending).toBe(true);
  });

  it("protects teammates on shared safe cells from Friendly Fire", () => {
    const match = makeMatch({ friendlyFire: true });
    setToken(match, "team_1", 0, tokenPatch("MAIN_TRACK", 7, 7));
    setToken(match, "team_1", 1, tokenPatch("MAIN_TRACK", 8, 8));
    const rolled = localRoll(match, die(1));
    const move = moveFor(rolled.match.legal_moves, 0, "MAIN_TRACK");
    expect(move?.to_cell).toBe(8);
    expect(move?.captures).toEqual([]);
    const moved = localMove(rolled.match, 0, "MAIN_TRACK");
    expect(moved.match.state!.teams[0].tokens[1]).toMatchObject({ state: "MAIN_TRACK", cell: 8 });
    expect(moved.events.some((event) => event.type === "FriendlyFireCapture")).toBe(false);
  });

  it("passes through occupied intermediate cells without blockades", () => {
    const match = makeMatch();
    setToken(match, "team_1", 0, tokenPatch("MAIN_TRACK", 1, 1));
    setToken(match, "team_2", 0, tokenPatch("MAIN_TRACK", 52, 2)); // cell 2
    setToken(match, "team_2", 1, tokenPatch("MAIN_TRACK", 54, 4)); // cell 4
    const rolled = localRoll(match, die(3));
    const move = moveFor(rolled.match.legal_moves, 0, "MAIN_TRACK");
    expect(move).toMatchObject({ to_cell: 4, captures: [{ kind: "OPPONENT", team_id: "team_2", token_index: 1 }] });
    const moved = localMove(rolled.match, 0, "MAIN_TRACK");
    expect(moved.match.state!.teams[1].tokens[0]).toMatchObject({ state: "MAIN_TRACK", cell: 2 });
    expect(moved.match.state!.teams[1].tokens[1].state).toBe("BASE");
  });
});

describe("placements, abandonment and termination", () => {
  function nearWin(match: LocalMatchView, teamId: string): void {
    setToken(match, teamId, 0, tokenPatch("HOME_LANE", 64, null));
    setToken(match, teamId, 1, tokenPatch("FINISHED", 65, null));
    setToken(match, teamId, 2, tokenPatch("FINISHED", 65, null));
    setToken(match, teamId, 3, tokenPatch("FINISHED", 65, null));
  }

  it("wins and finalizes a two-team battle when the first team brings all four tokens home", () => {
    const match = makeMatch();
    nearWin(match, "team_1");
    setToken(match, "team_2", 0, tokenPatch("MAIN_TRACK", 5, 15));
    const rolled = localRoll(match, die(1));
    const move = moveFor(rolled.match.legal_moves, 0, "HOME_LANE");
    expect(move).toMatchObject({ finishes: true, to_state: "FINISHED" });
    const result = localMove(rolled.match, 0, "HOME_LANE");
    const events = result.events;
    const types = events.map((event) => event.type);
    expect(types).toContain("TokenFinished");
    expect(types).toContain("TeamCompleted");
    expect(types).toContain("TeamPlaced");
    expect(types).toContain("MatchFinished");
    expect(types).not.toContain("BonusGranted");
    expect(types.indexOf("TokenFinished")).toBeLessThan(types.indexOf("TeamCompleted"));
    expect(types.indexOf("TeamCompleted")).toBeLessThan(types.indexOf("TeamPlaced"));
    expect(events.find((event) => event.type === "TeamPlaced")?.payload).toMatchObject({
      place: 1,
      team_id: "team_1",
      method: "FINISHED",
      finished_tokens: 4,
    });
    expect(result.match.state).toMatchObject({
      status: "COMPLETED",
      phase: "MATCH_COMPLETE",
      termination_reason: "PLACEMENTS_DETERMINED",
      termination_actor: "system",
      bonus_pending: false,
      dice_value: null,
    });
    expect(result.match.status).toBe("COMPLETED");
    const placements = result.match.state!.placements;
    expect(placements.map((placement) => [placement.place, placement.team_id, placement.method])).toEqual([
      [1, "team_1", "FINISHED"],
      [2, "team_2", "REMAINING"],
    ]);
    expect(events.find((event) => event.type === "MatchFinished")?.payload).toMatchObject({
      reason: "PLACEMENTS_DETERMINED",
      winner_team_id: "team_1",
    });
    expect(result.match.teams[0]).toMatchObject({ finished_count: 4, completed: true, progress_score: 268 });
    expect(() => localRoll(result.match, die(1))).toThrow(/already over/);
    expect(() => localMove(result.match, 0)).toThrow(/already over/);
    expect(() => localSkip(result.match)).toThrow(/already over/);
  });

  it("keeps a three-team battle going after first place and stops scheduling the completed team", () => {
    const match = createLocalMatch({
      matchId: "three_teams",
      rng: fixedRng(0.5),
      teams: [
        { house: "VALKYRIE", name: "Valkyrie", players: [{ name: "Astra" }] },
        { house: "DRAKONIS", name: "Drakonis", players: [{ name: "Boreas" }] },
        { house: "NORTHWOLF", name: "Northwolf", players: [{ name: "Ceto" }] },
      ],
    });
    nearWin(match, "team_1");
    const first = localMove(localRoll(match, die(1)).match, 0, "HOME_LANE");
    expect(first.match.state).toMatchObject({
      status: "IN_PROGRESS",
      phase: "AWAITING_ROLL",
      current_team_id: "team_2",
      round_number: 1,
    });
    expect(first.match.state!.placements.map((placement) => [placement.place, placement.team_id, placement.method])).toEqual([
      [1, "team_1", "FINISHED"],
    ]);
    expect(first.events.some((event) => event.type === "MatchFinished")).toBe(false);
    expect(first.events.some((event) => event.type === "BonusGranted")).toBe(false);

    // Round 1 continues with team 3, then team 1 is skipped in round 2 (team 2 then team 3).
    const skipToRound2 = localSkip(first.match);
    expect(skipToRound2.match.state).toMatchObject({ current_team_id: "team_3", round_number: 1 });
    const round2 = localSkip(skipToRound2.match);
    expect(round2.match.state).toMatchObject({ current_team_id: "team_2", round_number: 2 });
    const afterTeam2Round2 = localSkip(round2.match);
    expect(afterTeam2Round2.match.state).toMatchObject({
      current_team_id: "team_3",
      round_number: 2,
    });
    const backToRound1 = localSkip(afterTeam2Round2.match);
    expect(backToRound1.match.state).toMatchObject({
      current_team_id: "team_2",
      round_number: 1,
    });

    // Now it is team 2's turn; complete its fourth token and finalize team 3 as REMAINING.
    nearWin(round2.match, "team_2");
    const second = localMove(localRoll(round2.match, die(1)).match, 0, "HOME_LANE");
    expect(second.match.state?.status).toBe("COMPLETED");
    expect(second.match.state?.placements.map((placement) => [placement.place, placement.team_id, placement.method])).toEqual([
      [1, "team_1", "FINISHED"],
      [2, "team_2", "FINISHED"],
      [3, "team_3", "REMAINING"],
    ]);
    expect(second.events.find((event) => event.type === "MatchFinished")?.payload).toMatchObject({
      reason: "PLACEMENTS_DETERMINED",
      winner_team_id: "team_1",
    });
  });

  it("records a winning action on a six without granting a bonus roll", () => {
    const match = makeMatch();
    setToken(match, "team_1", 0, tokenPatch("MAIN_TRACK", 59, 59));
    setToken(match, "team_1", 1, tokenPatch("FINISHED", 65, null));
    setToken(match, "team_1", 2, tokenPatch("FINISHED", 65, null));
    setToken(match, "team_1", 3, tokenPatch("FINISHED", 65, null));
    const rolled = localRoll(match, die(6));
    const move = moveFor(rolled.match.legal_moves, 0, "ENTER_LANE");
    expect(move).toMatchObject({ finishes: true, to_state: "FINISHED" });
    const result = localMove(rolled.match, 0, "ENTER_LANE");
    expect(result.events.find((event) => event.type === "BonusGranted")).toBeUndefined();
    expect(result.events.find((event) => event.type === "TeamCompleted")?.payload).toMatchObject({
      team_id: "team_1",
      place: 1,
      finished_count: 4,
    });
    expect(result.match.state).toMatchObject({
      status: "COMPLETED",
      bonus_pending: false,
      phase: "MATCH_COMPLETE",
    });
  });

  it("abandons the current team, advancing only the current opportunity and ranking it last", () => {
    const match = createLocalMatch({
      matchId: "abandon_two",
      rng: fixedRng(0.5),
      teams: [
        { house: "VALKYRIE", name: "Valkyrie", players: [{ name: "Astra" }] },
        { house: "DRAKONIS", name: "Drakonis", players: [{ name: "Boreas" }] },
      ],
    });
    setToken(match, "team_2", 0, tokenPatch("MAIN_TRACK", 12, 22));
    const result = localAbandonTeam(match, "team_1", "team_1_p1");
    expect(result.match.state).toMatchObject({
      status: "COMPLETED",
      termination_reason: "PLACEMENTS_DETERMINED",
      termination_actor: "system",
    });
    expect(result.match.teams[0].abandoned).toBe(true);
    expect(result.match.state!.placements.map((placement) => [placement.place, placement.team_id, placement.method])).toEqual([
      [1, "team_2", "REMAINING"],
      [2, "team_1", "ABANDONED"],
    ]);
    expect(result.events.map((event) => event.type)).toEqual(
      expect.arrayContaining(["TeamAbandoned", "OpportunityEnded", "TeamPlaced", "MatchFinished"]),
    );
    expect(result.events.find((event) => event.type === "TeamAbandoned")?.payload).toMatchObject({
      team_id: "team_1",
      actor: "team_1_p1",
      reason: "ABANDONED",
    });
    expect(result.events.find((event) => event.type === "OpportunityEnded")?.payload).toMatchObject({
      reason: "TEAM_ABANDONED",
    });
  });

  it("abandoning a non-current team keeps the pending move and skips it later", () => {
    const match = createLocalMatch({
      matchId: "abandon_three",
      rng: fixedRng(0.5),
      teams: [
        { house: "VALKYRIE", name: "Valkyrie", players: [{ name: "Astra" }] },
        { house: "DRAKONIS", name: "Drakonis", players: [{ name: "Boreas" }] },
        { house: "NORTHWOLF", name: "Northwolf", players: [{ name: "Ceto" }] },
      ],
    });
    const pending = localRoll(match, die(1)).match;
    const abandoned = localAbandonTeam(pending, "team_3", "team_3_p1");
    expect(abandoned.match.state).toMatchObject({
      status: "IN_PROGRESS",
      phase: "AWAITING_MOVE",
      dice_value: 1,
      current_team_id: "team_1",
      current_player_id: "team_1_p1",
    });
    expect(abandoned.match.teams[2].abandoned).toBe(true);
    expect(abandoned.match.state!.placements).toEqual([]);
    expect(abandoned.match.legal_moves.length).toBe(4);

    // Advance to team 2 and ensure the abandoned team 3 is skipped.
    const moved = localMove(abandoned.match, 0, "BASE_EXIT");
    expect(moved.match.state?.current_team_id).toBe("team_2");
    const afterTeam2 = localSkip(moved.match);
    expect(afterTeam2.match.state).toMatchObject({ current_team_id: "team_1", round_number: 2 });
    // A team may not abandon twice.
    expect(() => localAbandonTeam(abandoned.match, "team_3")).toThrow(/no longer abandon/);
  });

  it("terminates a battle with deterministic progress rankings, tie-break and abandoned teams last", () => {
    const match = createLocalMatch({
      matchId: "terminate_three",
      rng: fixedRng(0.5),
      teams: [
        { house: "VALKYRIE", name: "Valkyrie", players: [{ name: "Astra" }] },
        { house: "DRAKONIS", name: "Drakonis", players: [{ name: "Boreas" }] },
        { house: "NORTHWOLF", name: "Northwolf", players: [{ name: "Ceto" }] },
      ],
    });
    // Team 1: one finished token (67) + token at progress 10 (11) = 60, no finished-token lead over team 2's score.
    setToken(match, "team_1", 0, tokenPatch("FINISHED", 65, null));
    setToken(match, "team_1", 1, tokenPatch("MAIN_TRACK", 9, 9));
    // Team 2: two tokens deep on the track: 30 + 30 = 60, fewer finished tokens than team 1? no,
    // Use team 2 with higher raw score (20+20=40) but zero finished tokens -> team 1 ranks ahead on finished tokens.
    setToken(match, "team_2", 0, tokenPatch("MAIN_TRACK", 20, 20));
    setToken(match, "team_2", 1, tokenPatch("MAIN_TRACK", 20, 20));
    // Team 3 is abandoned and must rank after both playing teams.
    setToken(match, "team_3", 0, tokenPatch("FINISHED", 65, null));
    setToken(match, "team_3", 1, tokenPatch("FINISHED", 65, null));
    setToken(match, "team_3", 2, tokenPatch("FINISHED", 65, null));
    setToken(match, "team_3", 3, tokenPatch("FINISHED", 65, null));
    // Patch derived team counters to match token states, then abandon team 3 while it is not current.
    const patchTeam = (teamId: string, finished: number, score: number) => {
      const team = match.state!.teams.find((candidate) => candidate.id === teamId)!;
      team.finished_count = finished;
      team.progress_score = score;
    };
    patchTeam("team_1", 1, 60);
    patchTeam("team_2", 0, 40);
    patchTeam("team_3", 4, 268);
    const afterAbandon = localAbandonTeam(match, "team_3", "team_3_p1").match;
    expect(afterAbandon.state?.status).toBe("IN_PROGRESS");

    const finished = localTerminate(afterAbandon, "ADMIN", "host-1");
    expect(finished.match.state).toMatchObject({
      status: "COMPLETED",
      phase: "MATCH_COMPLETE",
      termination_reason: "ADMIN",
      termination_actor: "host-1",
      dice_value: null,
      bonus_pending: false,
    });
    expect(finished.match.state!.placements.map((placement) => [placement.place, placement.team_id, placement.method])).toEqual([
      [1, "team_1", "PROGRESS"],
      [2, "team_2", "PROGRESS"],
      [3, "team_3", "ABANDONED"],
    ]);
    expect(finished.match.state!.placements[0]).toMatchObject({
      finished_tokens: 1,
      progress_score: 60,
    });
    expect(finished.events.find((event) => event.type === "MatchFinished")?.payload).toMatchObject({
      reason: "ADMIN",
      actor: "host-1",
      winner_team_id: "team_1",
    });
    expect(() => localTerminate(finished.match)).toThrow(/already over/);

    // Equal progress resolves through the seeded tie-break order.
    const tied = makeMatch();
    tied.tie_break_order = ["team_2", "team_1"];
    const tiedResult = localTerminate(tied, "ADMIN", "host-1");
    expect(tiedResult.match.state!.placements.map((placement) => placement.team_id)).toEqual([
      "team_2",
      "team_1",
    ]);
  });

  it("supports time-limit termination", () => {
    const result = localTerminate(makeMatch(), "TIME_LIMIT", "system");
    expect(result.match.state?.termination_reason).toBe("TIME_LIMIT");
    expect(result.match.state?.placements).toHaveLength(2);
  });
});

describe("skip and full-match simulation", () => {
  it("skip consumes only the current opportunity and increments opportunities", () => {
    const match = makeMatch();
    const pending = localRoll(match, die(1)).match;
    const skipped = localSkip(pending);
    expect(skipped.match.state).toMatchObject({
      phase: "AWAITING_ROLL",
      dice_value: null,
      consecutive_sixes: 0,
      bonus_pending: false,
      current_team_id: "team_2",
      opportunity_number: 2,
    });
    expect(skipped.match.legal_moves).toEqual([]);
    expect(skipped.events[0].type).toBe("PlayerSkipped");
    expect(skipped.events[0].payload).toMatchObject({
      player_id: "team_1_p1",
      team_id: "team_1",
      reason: "SKIP",
      dice_value: 1,
    });
    expect(skipped.events.map((event) => event.type)).toEqual([
      "PlayerSkipped",
      "OpportunityEnded",
      "PlayerScheduled",
      "TurnStarted",
    ]);
  });

  it("plays full seeded matches to completion with contiguous events and increasing versions", () => {
    for (const seed of [1, 7, 20261225]) {
      const rng = mulberry32(seed);
      let match = createLocalMatch({
        matchId: `sim_${seed}`,
        rng: mulberry32(seed),
        friendlyFire: seed % 2 === 1,
        teams: [
          {
            house: "VALKYRIE",
            players: [{ name: "Astra" }, { name: "Atlas" }],
          },
          { house: "DRAKONIS", players: [{ name: "Boreas" }] },
          { house: "NORTHWOLF", players: [{ name: "Ceto" }] },
        ],
      });
      const allEvents: EventView[] = [...localEvents(match)];
      let lastVersion = match.state!.version;
      let lastSeq = match.state!.last_event_seq;
      let actions = 0;

      while (match.state?.status === "IN_PROGRESS") {
        actions += 1;
        expect(actions).toBeLessThan(50_000);
        let outcome: { match: LocalMatchView; events: EventView[] };
        if (match.state!.phase === "AWAITING_ROLL") {
          outcome = localRoll(match, rng);
        } else {
          const moves = match.legal_moves;
          expect(moves.length).toBeGreaterThan(0);
          const choice = moves[Math.floor(rng() * moves.length)];
          outcome = localMove(match, choice.token_index, choice.route);
        }
        const version = outcome.match.state!.version;
        expect(version).toBe(lastVersion + 1);
        expect(outcome.match.state!.last_event_seq).toBeGreaterThan(lastSeq);
        for (const event of outcome.events) {
          expect(event.state_version).toBe(version);
        }
        allEvents.push(...outcome.events);
        lastVersion = version;
        lastSeq = outcome.match.state!.last_event_seq;
        match = outcome.match;
      }

      expect(match.state?.status).toBe("COMPLETED");
      expect(match.state?.phase).toBe("MATCH_COMPLETE");
      expect(match.state?.placements).toHaveLength(3);
      expect(match.state!.placements.map((placement) => placement.place)).toEqual([1, 2, 3]);
      expect(new Set(match.state!.placements.map((placement) => placement.team_id)).size).toBe(3);
      const winner = match.state!.placements[0];
      expect(["FINISHED", "PROGRESS"]).toContain(winner.method);
      // Every committed event received a contiguous sequence number.
      allEvents.forEach((event, index) => {
        expect(event.seq).toBe(index + 1);
      });
      expect(allEvents.at(-1)?.type).toBe("MatchFinished");
      expect(match.players).toHaveLength(4);
    }
  });

  it("leaves the input match untouched when an action fails", () => {
    const match = makeMatch();
    const before = JSON.stringify(match);
    expect(() => localMove(match, 0)).toThrow(/Roll the dice first/);
    const pending = localRoll(match, die(1)).match;
    const pendingBefore = JSON.stringify(pending);
    expect(() => localMove(pending, 0, "HOME_LANE")).toThrow(/cannot make that move/);
    expect(() => localRoll(pending, die(3))).toThrow(/move is pending/);
    expect(JSON.stringify(match)).toBe(before);
    expect(JSON.stringify(pending)).toBe(pendingBefore);

    const completed = localTerminate(match);
    const frozen = JSON.stringify(completed.match);
    expect(() => localRoll(completed.match)).toThrow(/already over/);
    expect(() => localMove(completed.match, 0)).toThrow(/already over/);
    expect(() => localSkip(completed.match)).toThrow(/already over/);
    expect(() => localAbandonTeam(completed.match, "team_1")).toThrow(/already over/);
    expect(() => localTerminate(completed.match)).toThrow(/already over/);
    expect(JSON.stringify(completed.match)).toBe(frozen);
  });
});
