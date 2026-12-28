/* Event log, labels, clocks, standings and event merging tests. */

import { describe, expect, it } from "vitest";
import { mergeEvents } from "@/game/events";
import {
  bonusSourceLabel,
  createEventContext,
  describeEvent,
  formatClock,
  formatMinutes,
  formatRouteLabel,
  formatSeconds,
  houseById,
  liveStandings,
  placementTeamName,
  reasonLabel,
  statusLabel,
  teamById,
} from "@/game/format";
import type { EventView, LegalMove, MatchView, TeamView } from "@/types";

const ctx = createEventContext({
  players: [
    { player_id: "p1", display_name: "Astra", team_id: "t1", seat: 0 },
    { player_id: "p2", display_name: "Boreas", team_id: "t2", seat: 0 },
  ],
  teams: [
    {
      id: "t1",
      name: "Valkyrie",
      house_index: 0,
      house_id: "VALKYRIE",
      house_name: "Valkyrie",
      colour: "Red",
      colour_hex: "#e63946",
      abandoned: false,
      completed: false,
      finished_count: 0,
      progress_score: 0,
      players: [],
      tokens: [],
    },
    {
      id: "t2",
      name: "Drakonis",
      house_index: 1,
      house_id: "DRAKONIS",
      house_name: "Drakonis",
      colour: "Blue",
      colour_hex: "#2f6fed",
      abandoned: false,
      completed: false,
      finished_count: 0,
      progress_score: 0,
      players: [],
      tokens: [],
    },
  ],
});

function event(type: string, payload: Record<string, unknown> = {}): EventView {
  return { seq: 1, type, payload };
}

describe("describeEvent", () => {
  it("describes setup, turns and rolls including bonus rolls", () => {
    expect(describeEvent(event("MatchStarted", { team_count: 4 }), ctx)).toBe(
      "The battle begins — 4 houses enter the arena.",
    );
    expect(describeEvent(event("MatchStarted"), ctx)).toBe("The battle begins.");
    expect(describeEvent(event("PlayerScheduled", { player_id: "p1", round: 1 }), ctx)).toBe(
      "Astra is called to the dice (round 1).",
    );
    expect(describeEvent(event("TurnStarted", { player_id: "p2", round: 2 }), ctx)).toBe(
      "Boreas's turn — round 2.",
    );
    expect(describeEvent(event("DiceRolled", { player_id: "p1", dice: 6 }), ctx)).toBe(
      "Astra rolled a 6.",
    );
    expect(
      describeEvent(event("DiceRolled", { player_id: "p2", dice: 3, is_bonus_roll: true }), ctx),
    ).toBe("Boreas rolled a bonus 3.");
    expect(describeEvent(event("DiceRolled", { player_id: "ghost", dice: 2 }), ctx)).toBe(
      "ghost rolled a 2.",
    );
  });

  it("describes movement, lane entry, finishes and captures", () => {
    expect(describeEvent(event("TokenExitedBase", { team_id: "t1", to_cell: 0 }), ctx)).toBe(
      "Valkyrie releases a token from base onto cell 0.",
    );
    expect(
      describeEvent(
        event("TokenMoved", { team_id: "t1", from_cell: 3, to_cell: 9 }),
        ctx,
      ),
    ).toBe("Valkyrie advances a token from cell 3 to cell 9.");
    expect(describeEvent(event("TokenMoved", { team_id: "t2" }), ctx)).toBe(
      "Drakonis advances a token.",
    );
    expect(
      describeEvent(event("TokenEnteredHomeLane", { team_id: "t1", lane_index: 2 }), ctx),
    ).toBe("Valkyrie enters the private home lane (step 3/6).");
    expect(
      describeEvent(
        event("TokenEnteredHomeLane", { team_id: "t1", lane_index: 5, finished: true }),
        ctx,
      ),
    ).toBe("Valkyrie enters the home lane and reaches the citadel!");
    expect(
      describeEvent(
        event("TokenFinished", { team_id: "t1", token_index: 2, finished_count: 3 }),
        ctx,
      ),
    ).toBe("Valkyrie brings token 3 home (3/4 finished).");
    expect(
      describeEvent(
        event("TokenCaptured", { captured_team_id: "t2", captured_by_team_id: "t1", cell: 7 }),
        ctx,
      ),
    ).toBe("Valkyrie captures a Drakonis token on cell 7 and sends it back to base.");
    expect(
      describeEvent(
        event("TokenCaptured", { team_id: "t2", captured_by_team_id: "t1", cell: 7 }),
        ctx,
      ),
    ).toBe("Valkyrie captures a Drakonis token on cell 7 and sends it back to base.");
    expect(
      describeEvent(
        event("FriendlyFireCapture", { team_id: "t1", captured_by_team_id: "t1" }),
        ctx,
      ),
    ).toBe("Valkyrie turns on a teammate — a Valkyrie token is sent back to base!");
    expect(
      describeEvent(
        event("FriendlyFireCapture", {
          captured_team_id: "t1",
          captured_by_team_id: "t1",
        }),
        ctx,
      ),
    ).toBe("Valkyrie turns on a teammate — a Valkyrie token is sent back to base!");
  });

  it("describes bonus, forfeits, skips, placements and match completion", () => {
    expect(
      describeEvent(
        event("BonusGranted", { player_id: "p1", sources: ["SIX", "OPPONENT_CAPTURE"] }),
        ctx,
      ),
    ).toBe("Astra earns an extra roll (rolled a six & captured a rival).");
    expect(describeEvent(event("BonusGranted", { player_id: "p1" }), ctx)).toBe(
      "Astra earns an extra roll.",
    );
    expect(describeEvent(event("TurnForfeited", { player_id: "p1" }), ctx)).toBe(
      "Astra rolled three sixes in a row — turn forfeited.",
    );
    expect(
      describeEvent(event("PlayerSkipped", { player_id: "p1", reason: "DISCONNECT_TIMEOUT" }), ctx),
    ).toBe("Astra's turn was skipped (reconnect window expired).");
    expect(describeEvent(event("OpportunityEnded", { reason: "NO_LEGAL_MOVE" }), ctx)).toBe(
      "Turn ends — no legal move.",
    );
    expect(describeEvent(event("TeamAbandoned", { team_id: "t2" }), ctx)).toBe(
      "Drakonis abandons the arena.",
    );
    expect(describeEvent(event("TeamCompleted", { team_id: "t1", place: 1 }), ctx)).toBe(
      "Valkyrie brings all four tokens home and claims place #1!",
    );
    expect(describeEvent(event("TeamPlaced", { team_id: "t1", place: 1, method: "FINISHED" }), ctx)).toBe(
      "Valkyrie is placed #1 (all four tokens home).",
    );
    expect(describeEvent(event("MatchFinished", { reason: "ADMIN" }), ctx)).toBe(
      "Battle concluded — terminated by host.",
    );
    expect(describeEvent(event("PhaseChanged", { phase: "EVALUATING_BONUS" }), ctx)).toBeNull();
    expect(describeEvent(event("SomethingNew", {}), ctx)).toBeNull();
  });

  it("resolves system and unknown names gracefully", () => {
    expect(ctx.playerName(null)).toBe("System");
    expect(ctx.playerName("system")).toBe("Arena clock");
    expect(ctx.playerName("p9")).toBe("p9");
    expect(ctx.teamName(null)).toBe("Unknown house");
    expect(ctx.teamName("t2")).toBe("Drakonis");
    expect(ctx.teamName("t9")).toBe("t9");
  });
});

describe("labels and formatters", () => {
  it("formats clocks, minutes, seconds and reasons", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(65.9)).toBe("01:05");
    expect(formatClock(-20)).toBe("00:00");
    expect(formatMinutes(5400)).toBe("90 min");
    expect(formatMinutes(900)).toBe("15 min");
    expect(formatSeconds(0)).toBe("0s");
    expect(formatSeconds(1)).toBe("1s");
    expect(formatSeconds(59_200)).toBe("60s");
    expect(reasonLabel("THREE_CONSECUTIVE_SIXES")).toBe("three sixes in a row");
    expect(reasonLabel("SOMETHING_CUSTOM")).toBe("something custom");
    expect(reasonLabel(null)).toBe("");
    expect(bonusSourceLabel("SIX")).toBe("rolled a six");
    expect(bonusSourceLabel("OPPONENT_CAPTURE")).toBe("captured a rival");
    expect(bonusSourceLabel("FRIENDLY_FIRE_CAPTURE")).toBe("friendly-fire capture");
    expect(bonusSourceLabel("FINISH")).toBe("token reached home");
    expect(bonusSourceLabel("CAPTURE")).toBe("captured a rival");
    expect(bonusSourceLabel("UNKNOWN_SOURCE")).toBe("unknown source");
    expect(statusLabel("LOBBY")).toBe("Gathering heroes");
    expect(statusLabel("IN_PROGRESS")).toBe("Battle in progress");
    expect(statusLabel("COMPLETED")).toBe("Battle complete");
    expect(statusLabel("WEIRD")).toBe("WEIRD");
  });

  it("formats move labels by route and effect", () => {
    const base = (patch: Partial<Pick<LegalMove, "route" | "exits_base" | "enters_lane" | "finishes">>) =>
      patch as Pick<LegalMove, "route" | "exits_base" | "enters_lane" | "finishes">;
    expect(formatRouteLabel(base({ route: "BASE_EXIT", exits_base: false, enters_lane: false, finishes: false }))).toBe(
      "Leave base",
    );
    expect(formatRouteLabel(base({ route: "MAIN_TRACK", exits_base: false, enters_lane: false, finishes: false }))).toBe(
      "Advance on track",
    );
    expect(formatRouteLabel(base({ route: "ENTER_LANE", exits_base: false, enters_lane: true, finishes: false }))).toBe(
      "Enter home lane",
    );
    expect(formatRouteLabel(base({ route: "HOME_LANE", exits_base: false, enters_lane: false, finishes: false }))).toBe(
      "Advance in lane",
    );
    expect(formatRouteLabel(base({ route: "HOME_LANE", exits_base: false, enters_lane: false, finishes: true }))).toBe(
      "Reach citadel",
    );
  });

  it("looks up houses by id with Valkyrie as fallback", () => {
    expect(houseById("ARCANUM").name).toBe("Arcanum");
    expect(houseById("IRONCLAD").colourHex).toBe("#ef7d1a");
    expect(houseById("UNKNOWN").id).toBe("VALKYRIE");
    expect(houseById(null).id).toBe("VALKYRIE");
  });
});

function team(id: string, patch: Partial<TeamView> = {}): TeamView {
  return {
    id,
    name: id,
    house_index: 0,
    house_id: "VALKYRIE",
    house_name: "Valkyrie",
    colour: "Red",
    colour_hex: "#e63946",
    abandoned: false,
    completed: false,
    finished_count: 0,
    progress_score: 0,
    players: [],
    tokens: [],
    ...patch,
  };
}

describe("standings and placements", () => {
  it("orders teams by placements, abandonment, finished tokens, score and team order", () => {
    const teams = [
      team("a", { progress_score: 40, finished_count: 1 }),
      team("b", { progress_score: 40, finished_count: 1 }),
      team("c", { progress_score: 55, finished_count: 2 }),
      team("d", { abandoned: true, progress_score: 30 }),
      team("e", { progress_score: 12 }),
    ];
    const state = {
      team_order: ["b", "a", "c", "d", "e"],
      teams,
      placements: [],
    } as unknown as MatchView["state"];
    expect(liveStandings({ teams, state }).map((entry) => entry.id)).toEqual([
      "c",
      "b",
      "a",
      "e",
      "d",
    ]);

    const placedState = {
      ...state,
      placements: [
        { place: 2, team_id: "a", method: "REMAINING", finished_tokens: 0, progress_score: 0, at_event_seq: 1 },
        { place: 1, team_id: "e", method: "FINISHED", finished_tokens: 4, progress_score: 268, at_event_seq: 2 },
      ],
    } as unknown as MatchView["state"];
    expect(liveStandings({ teams, state: placedState }).map((entry) => entry.id)).toEqual([
      "e",
      "a",
      "c",
      "b",
      "d",
    ]);
    expect(liveStandings({ teams, state: null }).map((entry) => entry.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
    ]);
  });

  it("resolves team names for placements and team lookups", () => {
    const match = { teams: [team("a", { name: "Valkyrie" }), team("b", { name: "Drakonis" })] };
    expect(teamById(match, "b")?.name).toBe("Drakonis");
    expect(teamById(match, null)).toBeUndefined();
    expect(
      placementTeamName(match, {
        place: 1,
        team_id: "b",
        method: "FINISHED",
        finished_tokens: 4,
        progress_score: 268,
        at_event_seq: 9,
      }),
    ).toBe("Drakonis");
    expect(
      placementTeamName(match, {
        place: 2,
        team_id: "zzz",
        method: "ABANDONED",
        finished_tokens: 0,
        progress_score: 0,
        at_event_seq: 10,
      }),
    ).toBe("zzz");
  });
});

describe("mergeEvents", () => {
  const ev = (seq: number, type = "DiceRolled"): EventView => ({ seq, type, payload: {} });

  it("deduplicates by sequence, sorts ascending and prefers existing copies", () => {
    const existing = [ev(3), ev(1)];
    const incoming = [ev(2), { ...ev(3), type: "Replacement" }, ev(4)];
    const merged = mergeEvents(existing, incoming);
    expect(merged.map((item) => item.seq)).toEqual([1, 2, 3, 4]);
    expect(merged.find((item) => item.seq === 3)?.type).toBe("DiceRolled");
  });

  it("returns the existing list untouched for empty batches and drops malformed entries", () => {
    const existing = [ev(1)];
    expect(mergeEvents(existing, [])).toBe(existing);
    const merged = mergeEvents(existing, [
      { seq: Number.NaN, type: "Broken", payload: {} },
      ev(2),
    ]);
    expect(merged.map((item) => item.seq)).toEqual([1, 2]);
  });

  it("keeps only the latest events when the limit is exceeded", () => {
    const merged = mergeEvents([ev(1), ev(2)], [ev(3), ev(4), ev(5)], 3);
    expect(merged.map((item) => item.seq)).toEqual([3, 4, 5]);
    expect(mergeEvents([], [ev(1), ev(2)], 10).map((item) => item.seq)).toEqual([1, 2]);
  });
});
