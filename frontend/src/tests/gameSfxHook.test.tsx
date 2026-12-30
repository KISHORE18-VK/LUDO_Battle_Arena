/* Trigger tests for useGameSfx: authoritative dice/coin sequence lifecycle,
 * resync/mute handling, gesture unlock and unmount cleanup. Audio playback
 * itself is mocked; the pure plans and WebAudio engine have dedicated tests. */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  useGameSfx,
  type GameSfxCoinSource,
  type GameSfxDiceSource,
} from "@/animations/gameAudio/useGameSfx";
import type { CoinMovementSequence } from "@/animations/coins/hooks/useCoinMovement";
import type { DiceRollSequence } from "@/animations/dice/constants/diceConfig";
import GameScreen, { type GameScreenProps } from "@/features/game/GameScreen";
import type { ActionResponse, EventView, MatchView, SyncPayload } from "@/types";
import fixture from "./fixtures/backendViews.json";

const audioMocks = vi.hoisted(() => ({
  playDiceRoll: vi.fn((_value?: number | null) => true),
  playDiceSettle: vi.fn((_value?: number | null) => true),
  playCoinSteps: vi.fn((_input: unknown) => true),
  stopGameSfx: vi.fn((_channel?: string) => undefined),
  unlockGameAudio: vi.fn(() => undefined),
  readGameSfxMuted: vi.fn(() => false),
  writeGameSfxMuted: vi.fn((_muted: boolean) => undefined),
}));

vi.mock("@/animations/gameAudio/gameAudio", () => audioMocks);

const IDLE_DICE: GameSfxDiceSource = { sequence: null, phase: "IDLE" };
const IDLE_COIN: GameSfxCoinSource = { sequence: null, phase: "IDLE" };

function diceSequence(overrides: Partial<DiceRollSequence> = {}): DiceRollSequence {
  return {
    id: 1,
    value: 6,
    rollKey: "match:evt:1",
    startedAt: 0,
    animate: true,
    ...overrides,
  };
}

function coinSequence(
  overrides: Partial<CoinMovementSequence> = {},
): CoinMovementSequence {
  return {
    id: 1,
    key: "match:move:1",
    eventSeq: 7,
    eventType: "TokenMoved",
    tokenId: "team_2:token:2",
    teamId: "team_2",
    houseIndex: 1,
    tokenIndex: 2,
    stateVersion: 4,
    steps: [],
    from: { x: 0, y: 0 },
    cells: [
      { x: 10, y: 10 },
      { x: 20, y: 20 },
      { x: 30, y: 30 },
    ],
    stepMs: 180,
    settleMs: 250,
    durationMs: 790,
    startedAt: 0,
    animate: true,
    ...overrides,
  };
}

function Harness({
  dice,
  coinMovement,
}: {
  dice: GameSfxDiceSource;
  coinMovement: GameSfxCoinSource;
}) {
  const sfx = useGameSfx({ dice, coinMovement });
  return (
    <div>
      <span data-testid="muted">{String(sfx.muted)}</span>
      <button type="button" onClick={sfx.toggleMuted}>
        toggle
      </button>
      <button type="button" onClick={() => sfx.setMuted(true)}>
        mute
      </button>
    </div>
  );
}

function renderHarness(
  initial: {
    dice?: GameSfxDiceSource;
    coinMovement?: GameSfxCoinSource;
  } = {},
) {
  const props = {
    dice: initial.dice ?? IDLE_DICE,
    coinMovement: initial.coinMovement ?? IDLE_COIN,
  };
  const view = render(<Harness {...props} />);
  const set = (next: {
    dice?: GameSfxDiceSource;
    coinMovement?: GameSfxCoinSource;
  }) => {
    if (next.dice) props.dice = next.dice;
    if (next.coinMovement) props.coinMovement = next.coinMovement;
    view.rerender(<Harness {...props} />);
  };
  return { ...view, set };
}

beforeEach(() => {
  vi.clearAllMocks();
  audioMocks.readGameSfxMuted.mockReturnValue(false);
  audioMocks.playDiceRoll.mockReturnValue(true);
  audioMocks.playDiceSettle.mockReturnValue(true);
  audioMocks.playCoinSteps.mockReturnValue(true);
});

describe("useGameSfx dice triggers", () => {
  it("plays one full tumble per new roll, ignores phase updates and stops when settled", () => {
    const { set } = renderHarness();
    vi.clearAllMocks();
    const first = diceSequence({ id: 1, value: 6 });

    set({ dice: { sequence: first, phase: "ROLLING" } });
    expect(audioMocks.playDiceRoll).toHaveBeenCalledTimes(1);
    expect(audioMocks.playDiceRoll).toHaveBeenCalledWith(6);
    expect(audioMocks.playDiceSettle).not.toHaveBeenCalled();

    // Phase changes within the same roll must not retrigger the plan.
    set({ dice: { sequence: first, phase: "BOUNCING" } });
    set({ dice: { sequence: first, phase: "SETTLING" } });
    set({ dice: { sequence: { ...first }, phase: "SETTLING" } });
    expect(audioMocks.playDiceRoll).toHaveBeenCalledTimes(1);
    expect(audioMocks.stopGameSfx).not.toHaveBeenCalledWith("dice");

    // Result display ends the tumble channel (normal end or early finishNow).
    set({ dice: { sequence: first, phase: "RESULT_DISPLAYED" } });
    expect(audioMocks.stopGameSfx).toHaveBeenCalledWith("dice");

    // Same sequence never replays while fading/hidden/cleared.
    vi.clearAllMocks();
    set({ dice: { sequence: first, phase: "FADING_OUT" } });
    set({ dice: { sequence: first, phase: "HIDDEN" } });
    set({ dice: { sequence: null, phase: "HIDDEN" } });
    expect(audioMocks.playDiceRoll).not.toHaveBeenCalled();
    expect(audioMocks.playDiceSettle).not.toHaveBeenCalled();
  });

  it("uses a single settle clack for reduced-motion/instant rolls and plays new sequences again", () => {
    const instant = diceSequence({ id: 1, value: 3, animate: false });
    const { set } = renderHarness({
      dice: { sequence: instant, phase: "RESULT_DISPLAYED" },
    });
    expect(audioMocks.playDiceSettle).toHaveBeenCalledTimes(1);
    expect(audioMocks.playDiceSettle).toHaveBeenCalledWith(3);
    expect(audioMocks.playDiceRoll).not.toHaveBeenCalled();

    set({ dice: { sequence: instant, phase: "FADING_OUT" } });
    expect(audioMocks.playDiceSettle).toHaveBeenCalledTimes(1);

    const next = diceSequence({ id: 2, value: 5, rollKey: "match:evt:2" });
    set({ dice: { sequence: next, phase: "ROLLING" } });
    expect(audioMocks.playDiceRoll).toHaveBeenCalledTimes(1);
    expect(audioMocks.playDiceRoll).toHaveBeenCalledWith(5);

    // Superseding roll while still rolling starts its own plan.
    const third = diceSequence({ id: 3, value: 2, rollKey: "match:evt:3" });
    set({ dice: { sequence: third, phase: "ROLLING" } });
    expect(audioMocks.playDiceRoll).toHaveBeenCalledTimes(2);
    expect(audioMocks.playDiceRoll).toHaveBeenLastCalledWith(2);
  });
});

describe("useGameSfx coin triggers", () => {
  it("plays one house-tuned step plan per authoritative move and stops when it clears", () => {
    const { set } = renderHarness();
    vi.clearAllMocks();
    const move = coinSequence({ id: 4, houseIndex: 1, tokenIndex: 2, cells: [
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ] });

    set({ coinMovement: { sequence: move, phase: "MOVING" } });
    expect(audioMocks.playCoinSteps).toHaveBeenCalledTimes(1);
    expect(audioMocks.playCoinSteps).toHaveBeenCalledWith({
      houseId: "DRAKONIS",
      tokenIndex: 2,
      stepCount: 3,
      stepMs: 180,
    });

    // Re-rendering the same sequence (even a new object) never restarts taps.
    set({ coinMovement: { sequence: { ...move }, phase: "MOVING" } });
    expect(audioMocks.playCoinSteps).toHaveBeenCalledTimes(1);

    // A newer move supersedes the old one with its own plan.
    const next = coinSequence({
      id: 5,
      houseIndex: 4,
      tokenIndex: 0,
      cells: [{ x: 4, y: 4 }, { x: 5, y: 5 }],
      stepMs: 180,
    });
    set({ coinMovement: { sequence: next, phase: "MOVING" } });
    expect(audioMocks.playCoinSteps).toHaveBeenCalledTimes(2);
    expect(audioMocks.playCoinSteps).toHaveBeenLastCalledWith({
      houseId: "ARCANUM",
      tokenIndex: 0,
      stepCount: 2,
      stepMs: 180,
    });

    // Controller completion/cancel/resync clears the sequence -> stop pending taps.
    vi.clearAllMocks();
    set({ coinMovement: { sequence: null, phase: "IDLE" } });
    expect(audioMocks.stopGameSfx).toHaveBeenCalledWith("coin");
    expect(audioMocks.playCoinSteps).not.toHaveBeenCalled();
  });

  it("never plays when the controller is not in MOVING phase", () => {
    renderHarness({
      coinMovement: { sequence: coinSequence({ id: 9 }), phase: "IDLE" },
    });
    expect(audioMocks.playCoinSteps).not.toHaveBeenCalled();
    expect(audioMocks.stopGameSfx).toHaveBeenCalledWith("coin");
  });
});

describe("useGameSfx mute persistence, unlock and cleanup", () => {
  it("unlocks audio on mount and user gestures", () => {
    renderHarness();
    expect(audioMocks.unlockGameAudio).toHaveBeenCalled();
    vi.clearAllMocks();
    fireEvent.pointerDown(window);
    fireEvent.keyDown(window, { key: "Enter" });
    expect(audioMocks.unlockGameAudio).toHaveBeenCalledTimes(2);
  });

  it("toggling mute persists, silences active sounds and suppresses later triggers", () => {
    const { set } = renderHarness();
    const toggle = screen.getByRole("button", { name: "toggle" });
    vi.clearAllMocks();

    fireEvent.click(toggle);
    expect(screen.getByTestId("muted")).toHaveTextContent("true");
    expect(audioMocks.writeGameSfxMuted).toHaveBeenCalledWith(true);
    expect(audioMocks.stopGameSfx).toHaveBeenCalledWith();

    vi.clearAllMocks();
    const roll = diceSequence({ id: 2, value: 4 });
    set({ dice: { sequence: roll, phase: "ROLLING" } });
    const move = coinSequence({ id: 2 });
    set({ coinMovement: { sequence: move, phase: "MOVING" } });
    expect(audioMocks.playDiceRoll).not.toHaveBeenCalled();
    expect(audioMocks.playDiceSettle).not.toHaveBeenCalled();
    expect(audioMocks.playCoinSteps).not.toHaveBeenCalled();
    expect(audioMocks.stopGameSfx).toHaveBeenCalledWith("dice");
    expect(audioMocks.stopGameSfx).toHaveBeenCalledWith("coin");

    // Unmuting unlocks the context and lets the next authoritative actions play.
    fireEvent.click(toggle);
    expect(screen.getByTestId("muted")).toHaveTextContent("false");
    expect(audioMocks.writeGameSfxMuted).toHaveBeenLastCalledWith(false);
    expect(audioMocks.unlockGameAudio).toHaveBeenCalled();

    vi.clearAllMocks();
    const nextRoll = diceSequence({ id: 3, value: 1 });
    set({ dice: { sequence: nextRoll, phase: "ROLLING" } });
    expect(audioMocks.playDiceRoll).toHaveBeenCalledWith(1);
    const nextMove = coinSequence({ id: 3, cells: [{ x: 1, y: 1 }] });
    set({ coinMovement: { sequence: nextMove, phase: "MOVING" } });
    expect(audioMocks.playCoinSteps).toHaveBeenCalledTimes(1);
  });

  it("starts muted when the persisted preference is set", () => {
    audioMocks.readGameSfxMuted.mockReturnValue(true);
    const { set } = renderHarness();
    expect(screen.getByTestId("muted")).toHaveTextContent("true");
    expect(audioMocks.unlockGameAudio).not.toHaveBeenCalled();
    vi.clearAllMocks();
    set({ dice: { sequence: diceSequence({ id: 1 }), phase: "ROLLING" } });
    expect(audioMocks.playDiceRoll).not.toHaveBeenCalled();
  });

  it("stops all scheduled sounds on unmount", () => {
    const { unmount } = renderHarness({
      dice: { sequence: diceSequence({ id: 1 }), phase: "ROLLING" },
      coinMovement: { sequence: coinSequence({ id: 1 }), phase: "MOVING" },
    });
    vi.clearAllMocks();
    unmount();
    expect(audioMocks.stopGameSfx).toHaveBeenCalledWith();
  });
});

/* ------------------------- GameScreen integration ------------------------- */

interface FixtureShape {
  started: MatchView;
  rolled: ActionResponse;
  sync_snapshot: SyncPayload;
}

const views = fixture as unknown as FixtureShape;
const HOST = "player-host";

function eventsUpTo(seq: number): EventView[] {
  return views.sync_snapshot.events
    .filter((event) => event.seq <= seq)
    .map((event) => JSON.parse(JSON.stringify(event)) as EventView);
}

function gameScreenProps(overrides: Partial<GameScreenProps> = {}): GameScreenProps {
  return {
    match: views.started,
    events: eventsUpTo(views.started.last_event_seq),
    viewerPlayerId: HOST,
    canAct: true,
    connection: "open",
    onRoll: vi.fn(),
    onMove: vi.fn(),
    onSkip: vi.fn(),
    onLeave: vi.fn(),
    ...overrides,
  };
}

describe("GameScreen game sound controls", () => {
  it("shows the sound toggle in the header and persists mute from the UI", () => {
    render(<GameScreen {...gameScreenProps()} />);
    const toggle = screen.getByTestId("game-sound-toggle");
    expect(toggle).toHaveTextContent("Sound on");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggle).toHaveAccessibleName("Mute game sounds");

    fireEvent.click(toggle);
    expect(toggle).toHaveTextContent("Sound off");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(toggle).toHaveAccessibleName("Turn game sounds on");
    expect(audioMocks.writeGameSfxMuted).toHaveBeenCalledWith(true);
    expect(audioMocks.stopGameSfx).toHaveBeenCalledWith();

    fireEvent.click(toggle);
    expect(toggle).toHaveTextContent("Sound on");
    expect(audioMocks.writeGameSfxMuted).toHaveBeenLastCalledWith(false);
  });

  it("wires a new authoritative GameScreen roll to the dice sound", () => {
    const initial = gameScreenProps();
    const view = render(<GameScreen {...initial} />);
    vi.clearAllMocks();

    // jsdom has no WebGL, so the real controller takes the instant-settle path
    // and the hook must still play the single-clack settle cue for the new roll.
    view.rerender(
      <GameScreen
        {...initial}
        match={views.rolled.match}
        events={eventsUpTo(views.rolled.match.last_event_seq)}
      />,
    );
    expect(audioMocks.playDiceSettle).toHaveBeenCalledTimes(1);
    expect(audioMocks.playDiceSettle).toHaveBeenCalledWith(6);
  });
});
