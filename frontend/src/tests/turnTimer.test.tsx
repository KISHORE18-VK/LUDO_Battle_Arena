/* 60-second turn decision timer: live countdown, local auto-skip and online
 * authority boundaries. */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TurnTimer from "@/features/game/components/TurnTimer";
import GameScreen from "@/features/game/GameScreen";
import LocalGame from "@/features/game/LocalGame";
import {
  createLocalMatch,
  localMove,
  localRoll,
  localSkip,
  mulberry32,
} from "@/game/localEngine";
import type { MatchView } from "@/types";
import fixture from "./fixtures/backendViews.json";

vi.mock("@/features/game/board/Board", () => ({
  default: function MockArenaBoard() {
    return <svg className="arena-board" data-testid="mock-arena-board" />;
  },
}));

vi.mock("@/animations/dice/components/Dice3D", () => ({
  default: function MockDice3D() {
    return <div data-testid="mock-dice-3d" />;
  },
}));

interface FixtureShape {
  started: MatchView;
}

const views = fixture as unknown as FixtureShape;
const BASE = new Date("2026-12-28T12:00:00.000Z").getTime();

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function timedMatch(deadlineMs: number, decisionId = "dec-test"): MatchView {
  const match = clone(views.started);
  const nowIso = new Date(Date.now()).toISOString();
  const deadlineIso = new Date(deadlineMs).toISOString();
  match.server_time = nowIso;
  match.turn_timeout_seconds = 60;
  match.turn_started_at = nowIso;
  match.turn_deadline_at = deadlineIso;
  match.active_decision_id = decisionId;
  match.decision_type = "ROLL_DICE";
  if (match.state) {
    match.state.turn_timeout_seconds = 60;
    match.state.turn_started_at = nowIso;
    match.state.turn_deadline_at = deadlineIso;
    match.state.active_decision_id = decisionId;
    match.state.decision_type = "ROLL_DICE";
  }
  return match;
}

function localMatch() {
  return createLocalMatch({
    matchId: "m_timer_test",
    seed: 7,
    rng: mulberry32(7),
    teams: [
      { house: "VALKYRIE", players: [{ name: "Astra" }] },
      { house: "DRAKONIS", players: [{ name: "Boreas" }] },
    ],
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(BASE);
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("TurnTimer", () => {
  it("counts down with the live clock and fires onExpired once per decision", () => {
    const onExpired = vi.fn();
    const { rerender } = render(
      <TurnTimer match={timedMatch(BASE + 60_000, "dec-1")} onExpired={onExpired} />,
    );
    const timer = screen.getByTestId("turn-timer");
    expect(timer).toHaveAttribute("data-remaining", "60");
    expect(timer).toHaveTextContent("01:00");

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(timer).toHaveAttribute("data-remaining", "59");
    expect(timer).toHaveTextContent("00:59");

    act(() => {
      vi.advanceTimersByTime(58_000);
    });
    expect(timer).toHaveAttribute("data-remaining", "1");
    expect(onExpired).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(timer).toHaveAttribute("data-remaining", "0");
    expect(timer).toHaveAttribute("data-state", "expired");
    expect(timer).toHaveTextContent("00:00");
    expect(onExpired).toHaveBeenCalledTimes(1);

    // Further ticks do not re-fire for the same decision.
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onExpired).toHaveBeenCalledTimes(1);

    // The next decision resets the deadline and may expire once more.
    rerender(
      <TurnTimer match={timedMatch(Date.now() + 60_000, "dec-2")} onExpired={onExpired} />,
    );
    expect(screen.getByTestId("turn-timer")).toHaveAttribute("data-remaining", "60");
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(onExpired).toHaveBeenCalledTimes(2);
  });

  it("does not throw when visibility toggles between completed and active states", () => {
    const match = timedMatch(BASE + 30_000, "dec-visible");
    const { rerender } = render(<TurnTimer match={match} />);
    expect(screen.getByTestId("turn-timer")).toHaveAttribute("data-remaining", "30");

    const completed = clone(match);
    completed.status = "COMPLETED";
    completed.state!.status = "COMPLETED";
    rerender(<TurnTimer match={completed} />);
    expect(screen.queryByTestId("turn-timer")).not.toBeInTheDocument();

    const active = timedMatch(Date.now() + 20_000, "dec-again");
    rerender(<TurnTimer match={active} />);
    expect(screen.getByTestId("turn-timer")).toHaveAttribute("data-remaining", "20");
  });
});

describe("local engine timer lifecycle", () => {
  it("resets the decision deadline and type for a bonus roll", () => {
    const match = localMatch();
    expect(match.state).toMatchObject({
      phase: "AWAITING_ROLL",
      decision_type: "ROLL_DICE",
      turn_timeout_seconds: 60,
      current_player_id: "team_1_p1",
    });
    expect(Date.parse(match.state!.turn_deadline_at!)).toBe(BASE + 60_000);

    const dieSix = () => (6 - 0.5) / 6;
    const rolled = localRoll(match, dieSix);
    expect(rolled.match.state).toMatchObject({
      phase: "AWAITING_MOVE",
      decision_type: "SELECT_TOKEN",
      current_player_id: "team_1_p1",
    });
    const selectDecisionId = rolled.match.state!.active_decision_id;
    expect(selectDecisionId).not.toBe(match.state!.active_decision_id);
    expect(Date.parse(rolled.match.state!.turn_deadline_at!)).toBe(BASE + 60_000);

    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    const moved = localMove(rolled.match, 0, "BASE_EXIT");
    expect(moved.move?.exits_base).toBe(true);
    expect(moved.match.state).toMatchObject({
      phase: "AWAITING_ROLL",
      bonus_pending: true,
      current_player_id: "team_1_p1",
      decision_type: "ROLL_DICE",
    });
    expect(moved.match.state!.active_decision_id).not.toBe(selectDecisionId);
    // Bonus roll gets a full fresh 60 seconds rather than the 40 s left on the move.
    expect(Date.parse(moved.match.state!.turn_deadline_at!)).toBe(BASE + 80_000);
  });

  it("records DECISION_TIMEOUT when the timer skips to the next player", () => {
    const match = localMatch();
    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    const skipped = localSkip(match, "DECISION_TIMEOUT");
    const skippedEvent = skipped.events.find((event) => event.type === "PlayerSkipped");
    expect(skippedEvent?.payload).toMatchObject({
      player_id: "team_1_p1",
      reason: "DECISION_TIMEOUT",
    });
    expect(skipped.match.state).toMatchObject({
      phase: "AWAITING_ROLL",
      current_player_id: "team_2_p1",
      decision_type: "ROLL_DICE",
    });
    expect(Date.parse(skipped.match.state!.turn_deadline_at!)).toBe(BASE + 61_000 + 60_000);
    expect(skipped.match.state!.active_decision_id).not.toBe(match.state!.active_decision_id);

    // The next player can immediately roll.
    const nextRoll = localRoll(skipped.match, () => (2 - 0.5) / 6);
    expect(nextRoll.dice).toBe(2);
  });
});

describe("online timer authority", () => {
  it("counts down without client-side skip and resets from authoritative state sync", () => {
    const onSkip = vi.fn();
    const props = {
      viewerPlayerId: "player-host",
      canAct: true,
      localMode: false,
      connection: "open" as const,
      onRoll: vi.fn(),
      onMove: vi.fn(),
      onSkip,
      onLeave: vi.fn(),
    };
    const { rerender } = render(
      <GameScreen
        {...props}
        match={timedMatch(BASE + 60_000, "online-dec-1")}
        events={[]}
      />,
    );
    const timer = screen.getByTestId("turn-timer");
    expect(timer).toHaveAttribute("data-remaining", "60");

    act(() => {
      vi.advanceTimersByTime(70_000);
    });
    expect(screen.getByTestId("turn-timer")).toHaveAttribute("data-remaining", "0");
    expect(onSkip).not.toHaveBeenCalled();

    // Server sweeper advances the turn and pushes a state_sync view with a new
    // active player and deadline; the client merely renders the result.
    const synced = timedMatch(Date.now() + 60_000, "online-dec-2");
    synced.state!.current_player_id = "player-2";
    synced.state!.version = (synced.state!.version ?? 0) + 1;
    rerender(<GameScreen {...props} match={synced} events={[]} />);
    expect(screen.getByTestId("turn-timer")).toHaveAttribute("data-remaining", "60");
    expect(onSkip).not.toHaveBeenCalled();
  });
});

describe("LocalGame auto-skip", () => {
  it("skips the active local turn after 60 seconds and lets the next player act", () => {
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.123456);
    render(<LocalGame onExit={vi.fn()} />);
    fireEvent.click(screen.getByTestId("start-local"));
    expect(screen.getByText("Player 1's turn")).toBeInTheDocument();
    const timer = screen.getByTestId("turn-timer");
    expect(timer).toHaveAttribute("data-remaining", "60");

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(timer).toHaveAttribute("data-remaining", "30");
    expect(screen.getByText("Player 1's turn")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(screen.getByText("Player 2's turn")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("log-toggle"));
    const log = screen.getByTestId("event-log");
    expect(log).toHaveTextContent("Player 1's turn was skipped (turn timer expired).");
    expect(screen.getByTestId("roll-button")).toBeEnabled();

    // The new turn has its own fresh countdown and the next player can roll.
    const nextRemaining = Number(screen.getByTestId("turn-timer").getAttribute("data-remaining"));
    expect(nextRemaining).toBeGreaterThanOrEqual(58);
    expect(nextRemaining).toBeLessThanOrEqual(60);
    fireEvent.click(screen.getByTestId("roll-button"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(log).toHaveTextContent(/Player 2 rolled a [1-6]\./);
    randomSpy.mockRestore();
  });
});
