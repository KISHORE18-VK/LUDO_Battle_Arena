/* GameScreen integration tests for the 3D dice lifecycle. WebGL is simulated
 * (with the canvas mocked out) so jsdom can exercise the real gated animation
 * path and its timers without touching the existing synchronous tests. */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DiceCanvasProps } from "@/animations/dice/components/DiceCanvas";
import { DICE_TIMING } from "@/animations/dice/constants/diceConfig";
import GameScreen, { type GameScreenProps } from "@/features/game/GameScreen";
import fixture from "./fixtures/backendViews.json";
import type {
  ActionResponse,
  EventView,
  MatchView,
  PublicState,
  SyncPayload,
} from "@/types";

vi.mock("@/animations/shared/animationUtils", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/animations/shared/animationUtils")>();
  return {
    ...actual,
    isWebGLAvailable: () => true,
    getAdaptiveDpr: () => 1,
  };
});

vi.mock("@/animations/dice/components/DiceCanvas", () => ({
  default: ({ phase, sequence, value }: DiceCanvasProps) => (
    <div
      data-testid="mock-dice-canvas"
      data-phase={phase}
      data-sequence-id={sequence ? String(sequence.id) : ""}
      data-face={value ?? ""}
    />
  ),
}));

interface FixtureShape {
  started: MatchView;
  rolled: ActionResponse;
  sync_snapshot: SyncPayload;
}

const views = fixture as unknown as FixtureShape;
const HOST = "player-host";

function cloneMatch(match: MatchView): MatchView {
  return JSON.parse(JSON.stringify(match)) as MatchView;
}

function eventsUpTo(seq: number): EventView[] {
  return views.sync_snapshot.events
    .filter((event) => event.seq <= seq)
    .map((event) => JSON.parse(JSON.stringify(event)) as EventView);
}

function renderScreen(overrides: Partial<GameScreenProps> = {}) {
  const handlers = {
    onRoll: vi.fn(),
    onMove: vi.fn(),
    onSkip: vi.fn(),
    onLeave: vi.fn(),
    onResync: vi.fn(),
  };
  const props: GameScreenProps = {
    match: views.started,
    events: eventsUpTo(views.started.last_event_seq),
    viewerPlayerId: HOST,
    canAct: true,
    connection: "open",
    ...handlers,
    ...overrides,
  };
  const view = render(<GameScreen {...props} />);
  const rerenderWith = (next: Partial<GameScreenProps>) => {
    const merged = { ...props, ...handlers, ...next };
    Object.assign(props, merged);
    view.rerender(<GameScreen {...merged} />);
    return merged;
  };
  return { ...handlers, props, rerenderWith, ...view };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("GameScreen 3D dice lifecycle", () => {
  it("does not animate a roll that already existed on mount and leaves the board clean", () => {
    renderScreen({
      match: views.rolled.match,
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });
    const die = screen.getByTestId("dice");
    expect(die).toHaveAttribute("data-value", "6");
    expect(die).toHaveAttribute("data-phase", "IDLE");
    expect(die).toHaveAttribute("data-renderer", "webgl");
    expect(die).toHaveClass("dice--hidden");
    // No permanent 3D scene on the board for an already-settled snapshot.
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
    // The result lives in the existing player panel instead.
    expect(screen.getByTestId("dice-result")).toHaveTextContent("6");
    expect(screen.getByText(/Rolled/)).toHaveTextContent(
      "Rolled 6. Choose a highlighted token or target on the board.",
    );
    // Settled snapshot: move buttons are immediately usable.
    const options = screen.getAllByTestId("move-option");
    expect(options).toHaveLength(4);
    expect(options.every((option) => !(option as HTMLButtonElement).disabled)).toBe(true);
  });

  it("auto-moves the single legal move only after the roll animation settles", () => {
    vi.useFakeTimers();
    const single = cloneMatch(views.rolled.match);
    single.legal_moves = [single.legal_moves[0]];
    const { rerenderWith, onMove } = renderScreen();
    rerenderWith({ match: single, events: eventsUpTo(single.last_event_seq) });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "ROLLING");
    expect(onMove).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.rollMs + DICE_TIMING.bounceMs);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "SETTLING");
    expect(onMove).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.settleMs);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "RESULT_DISPLAYED");
    expect(onMove).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith(single.legal_moves[0]);

    // Finishing the result hold/fade never resubmits the same move.
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.resultHoldMs + DICE_TIMING.fadeOutMs);
    });
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("animates only on a new authoritative roll, holds the result, fades out and leaves the board clean", () => {
    vi.useFakeTimers();
    const { rerenderWith, onMove } = renderScreen();
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "IDLE");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();

    rerenderWith({
      match: views.rolled.match,
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });

    const die = screen.getByTestId("dice");
    expect(die).toHaveAttribute("data-phase", "ROLLING");
    expect(die).toHaveAttribute("data-value", "6");
    expect(die).toHaveClass("dice", "dice--lg", "dice--3d", "dice--rolling");
    expect(screen.getByTestId("mock-dice-canvas")).toHaveAttribute("data-face", "6");
    // The six-streak notice is part of the roll result: it must wait until the
    // die has finished rolling instead of showing up before the roll settles.
    expect(screen.queryByText("Six streak 1/3")).not.toBeInTheDocument();
    expect(screen.queryByText(/Six streak/)).not.toBeInTheDocument();

    const locked = screen.getAllByTestId("move-option");
    expect(locked).toHaveLength(4);
    expect(locked.every((option) => (option as HTMLButtonElement).disabled)).toBe(true);
    fireEvent.click(locked[0]);
    expect(onMove).not.toHaveBeenCalled();
    const skip = screen.getByTestId("skip-button");
    expect(skip).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.rollMs);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "BOUNCING");
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.bounceMs);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "SETTLING");
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.settleMs);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "RESULT_DISPLAYED");
    expect(screen.getByTestId("dice")).not.toHaveClass("dice--rolling");
    expect(screen.getByTestId("mock-dice-canvas")).toHaveAttribute("data-face", "6");
    expect(screen.getByTestId("dice-result")).toHaveTextContent("6");
    expect(screen.getByText("Six streak 1/3")).toBeInTheDocument();

    // Settled result stays visible briefly; moves unlock immediately.
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.resultHoldMs - 1);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "RESULT_DISPLAYED");
    expect(screen.getByTestId("mock-dice-canvas")).toBeInTheDocument();
    const unlocked = screen.getAllByTestId("move-option");
    expect(unlocked.every((option) => !(option as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.getByTestId("skip-button")).toBeEnabled();
    fireEvent.click(unlocked[0]);
    expect(onMove).toHaveBeenCalledTimes(1);

    // Fade-out keeps the die on the board for the fade duration.
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "FADING_OUT");
    expect(screen.getByTestId("dice")).toHaveClass("dice--fading-out");
    expect(screen.getByTestId("mock-dice-canvas")).toHaveAttribute("data-face", "6");
    expect(screen.getByTestId("dice-result")).toHaveTextContent("6");

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.fadeOutMs - 1);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "FADING_OUT");
    expect(screen.getByTestId("mock-dice-canvas")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    // Hidden: the WebGL scene is unmounted, the board is unobstructed, and
    // the authoritative result remains in the player panel.
    const hidden = screen.getByTestId("dice");
    expect(hidden).toHaveAttribute("data-phase", "HIDDEN");
    expect(hidden).toHaveAttribute("data-value", "6");
    expect(hidden).toHaveClass("dice--hidden");
    expect(hidden).not.toHaveClass("dice--fading-out");
    expect(hidden).not.toHaveClass("dice--rolling");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("dice")).toHaveLength(1);
    expect(screen.getByTestId("dice-result")).toHaveTextContent("6");
    expect(screen.getByText(/Rolled/)).toHaveTextContent(
      "Rolled 6. Choose a highlighted token or target on the board.",
    );

    // Coin selection keeps working after the die has disappeared.
    const afterHide = screen.getAllByTestId("move-option");
    const enabled = afterHide.find((option) => !(option as HTMLButtonElement).disabled)!;
    fireEvent.click(enabled);
    expect(onMove).toHaveBeenCalledTimes(2);

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "HIDDEN");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
  });

  it("reveals the six-streak notice only after the die has settled on six", () => {
    vi.useFakeTimers();
    const { rerenderWith } = renderScreen();
    rerenderWith({
      match: views.rolled.match,
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "ROLLING");
    expect(screen.queryByText("Six streak 1/3")).not.toBeInTheDocument();
    expect(screen.queryByText(/Six streak/)).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.totalMs);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "RESULT_DISPLAYED");
    expect(screen.getByTestId("dice-result")).toHaveTextContent("6");
    expect(screen.getByText("Six streak 1/3")).toBeInTheDocument();
  });

  it("animates a no-legal-move roll from its event, blocks the next roll until settled, then hides", () => {
    vi.useFakeTimers();
    const { rerenderWith, onRoll } = renderScreen();
    const passed = cloneMatch(views.started);
    const state = passed.state as PublicState;
    state.version = 2;
    state.roll_count = 1;
    state.dice_value = null;
    state.phase = "AWAITING_ROLL";
    const events: EventView[] = [
      ...eventsUpTo(views.started.last_event_seq),
      {
        seq: 4,
        type: "DiceRolled",
        payload: { dice: 2, player_id: HOST, team_id: "team_1" },
      } as EventView,
      {
        seq: 5,
        type: "OpportunityEnded",
        payload: { reason: "NO_LEGAL_MOVE" },
      } as EventView,
    ];

    rerenderWith({ match: passed, events });
    const die = screen.getByTestId("dice");
    expect(die).toHaveAttribute("data-phase", "ROLLING");
    expect(die).toHaveAttribute("data-value", "2");
    expect(screen.getByTestId("mock-dice-canvas")).toHaveAttribute("data-face", "2");

    const roll = screen.getByTestId("roll-button");
    expect(roll).toBeDisabled();
    expect(roll).toHaveClass("board-roll-button--hidden");
    // While tumbling the turn card announces the roll, not the next prompt.
    expect(screen.getByText("Rolling the dice…")).toBeInTheDocument();
    expect(screen.queryByTestId("last-roll-result")).not.toBeInTheDocument();
    fireEvent.click(roll);
    expect(onRoll).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.totalMs);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "RESULT_DISPLAYED");
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "");
    expect(screen.getByTestId("mock-dice-canvas")).toHaveAttribute("data-face", "2");
    // The rolled number is shown and the centre button stays hidden over the
    // settled die instead of appearing partially transparent on top of it.
    const lastRoll = screen.getByTestId("last-roll-result");
    expect(lastRoll).toHaveTextContent("Rolled 2. No legal move — turn passed.");
    expect(screen.getByTestId("dice-result")).toHaveTextContent("2");
    expect(screen.getByTestId("roll-button")).toHaveClass("board-roll-button--hidden");

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.resultHoldMs);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "FADING_OUT");
    expect(screen.getByTestId("mock-dice-canvas")).toBeInTheDocument();
    expect(screen.getByTestId("roll-button")).toHaveClass("board-roll-button--hidden");
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.fadeOutMs);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "HIDDEN");
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
    // A short settle beat after the overlay clears before the button reappears.
    expect(screen.getByTestId("roll-button")).toHaveClass("board-roll-button--hidden");
    act(() => {
      vi.advanceTimersByTime(349);
    });
    expect(screen.getByTestId("roll-button")).toHaveClass("board-roll-button--hidden");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    const enabledRoll = screen.getByTestId("roll-button");
    expect(enabledRoll).not.toHaveClass("board-roll-button--hidden");
    expect(enabledRoll).toBeEnabled();
    fireEvent.click(enabledRoll);
    expect(onRoll).toHaveBeenCalledTimes(1);
  });

  it("ignores historical event backfill for a roll already reflected in state", () => {
    vi.useFakeTimers();
    const { rerenderWith } = renderScreen({
      match: views.rolled.match,
      events: [],
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "IDLE");
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();

    // Full history arrives later (socket sync); the roll is not replayed.
    rerenderWith({
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });
    const die = screen.getByTestId("dice");
    expect(die).toHaveAttribute("data-phase", "IDLE");
    expect(die).toHaveAttribute("data-value", "6");
    expect(die).not.toHaveClass("dice--rolling");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
    expect(screen.getByTestId("dice-result")).toHaveTextContent("6");
  });

  it("settles on turn change and hides on match completion", () => {
    vi.useFakeTimers();
    const first = renderScreen();
    first.rerenderWith({
      match: views.rolled.match,
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "ROLLING");

    const turnChanged = cloneMatch(views.rolled.match);
    const turnState = turnChanged.state as PublicState;
    turnState.current_player_id = "player-2";
    turnState.current_team_id = "team_2";
    turnState.version = 3;
    first.rerenderWith({ match: turnChanged });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "RESULT_DISPLAYED");
    expect(screen.getByTestId("dice")).not.toHaveClass("dice--rolling");
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.resultHoldMs + DICE_TIMING.fadeOutMs);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "HIDDEN");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
    first.unmount();

    const second = renderScreen();
    second.rerenderWith({
      match: views.rolled.match,
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "ROLLING");

    const finished = cloneMatch(views.rolled.match);
    finished.status = "COMPLETED";
    finished.state_version = views.rolled.match.state_version + 1;
    const finishedState = finished.state as PublicState;
    finishedState.status = "COMPLETED";
    finishedState.phase = "COMPLETED";
    finishedState.version = views.rolled.match.state_version + 2;
    second.rerenderWith({ match: finished });
    const settledDie = screen.getByTestId("dice");
    expect(settledDie).toHaveAttribute("data-phase", "RESULT_DISPLAYED");
    expect(settledDie).not.toHaveClass("dice--rolling");
    expect(screen.getAllByTestId("dice")).toHaveLength(1);
    expect(screen.getByText("The arena is sealed. Start a new battle or return to the hub.")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "HIDDEN");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
  });

  it("snaps to the authoritative result on reconnect/resync instead of replaying", () => {
    vi.useFakeTimers();
    const { rerenderWith } = renderScreen();
    rerenderWith({ connection: "reconnecting" });
    rerenderWith({
      connection: "open",
      match: views.rolled.match,
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });
    const die = screen.getByTestId("dice");
    expect(die).toHaveAttribute("data-phase", "IDLE");
    expect(die).toHaveAttribute("data-value", "6");
    expect(die).toHaveClass("dice--hidden");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
    expect(screen.getByTestId("dice-result")).toHaveTextContent("6");
    const options = screen.getAllByTestId("move-option");
    expect(options.every((option) => !(option as HTMLButtonElement).disabled)).toBe(true);
  });

  it("surfaces errors as ERROR without inventing a result, then clears to IDLE", () => {
    const { rerenderWith } = renderScreen();
    rerenderWith({ error: "Network unavailable" });
    const failed = screen.getByTestId("dice");
    expect(failed).toHaveAttribute("data-phase", "ERROR");
    expect(failed).toHaveAttribute("data-value", "");
    expect(failed).toHaveClass("dice", "dice--3d", "dice--error");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
    expect(screen.getByText("!")).toBeInTheDocument();

    rerenderWith({ error: null });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "IDLE");
    expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
  });

  it("honours prefers-reduced-motion by skipping the tumble without locking moves, then hides", () => {
    vi.useFakeTimers();
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    try {
      const { rerenderWith } = renderScreen();
      rerenderWith({
        match: views.rolled.match,
        events: eventsUpTo(views.rolled.match.last_event_seq),
      });
      const die = screen.getByTestId("dice");
      expect(die).toHaveAttribute("data-phase", "RESULT_DISPLAYED");
      expect(die).toHaveAttribute("data-value", "6");
      expect(die).not.toHaveClass("dice--rolling");
      expect(screen.getByTestId("mock-dice-canvas")).toHaveAttribute("data-face", "6");
      expect(screen.getByTestId("dice-result")).toHaveTextContent("6");
      const options = screen.getAllByTestId("move-option");
      expect(options.every((option) => !(option as HTMLButtonElement).disabled)).toBe(true);
      act(() => {
        vi.advanceTimersByTime(DICE_TIMING.resultHoldMs);
      });
      expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "FADING_OUT");
      act(() => {
        vi.advanceTimersByTime(DICE_TIMING.fadeOutMs);
      });
      expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "HIDDEN");
      expect(screen.queryByTestId("mock-dice-canvas")).not.toBeInTheDocument();
      expect(screen.getByTestId("dice-result")).toHaveTextContent("6");
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: originalMatchMedia,
      });
    }
  });

  it("renders exactly one dice overlay inside the board surface, not the sidebar", () => {
    renderScreen();
    const dice = screen.getAllByTestId("dice");
    expect(dice).toHaveLength(1);
    const surface = document.querySelector(".board-surface");
    expect(surface).not.toBeNull();
    expect(surface?.querySelector('[data-testid="arena-board"]')).not.toBeNull();
    expect(surface?.querySelector(".board-dice-layer")).not.toBeNull();
    expect(surface?.querySelector('[data-testid="dice"]')).toBe(dice[0]);
    expect(document.querySelector(".turn-card [data-testid='dice']")).toBeNull();
    expect(document.querySelector(".turn-card__dice-info")).not.toBeNull();
  });

  it("cleans up safely when unmounted mid-roll", () => {
    vi.useFakeTimers();
    const { rerenderWith, unmount } = renderScreen();
    rerenderWith({
      match: views.rolled.match,
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "ROLLING");
    unmount();
    expect(() => {
      act(() => {
        vi.advanceTimersByTime(5000);
      });
    }).not.toThrow();
  });
});
