/* GameScreen integration tests for the 3D dice lifecycle. WebGL is simulated
 * (with the canvas mocked out) so jsdom can exercise the real gated animation
 * path and its timers without touching the existing synchronous tests. */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DiceCanvasProps } from "@/animations/dice/components/DiceCanvas";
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
  it("does not animate a roll that already existed on mount", () => {
    renderScreen({
      match: views.rolled.match,
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });
    const die = screen.getByTestId("dice");
    expect(die).toHaveAttribute("data-value", "6");
    expect(die).toHaveAttribute("data-phase", "IDLE");
    expect(die).toHaveAttribute("data-renderer", "webgl");
    // Settled snapshot: move buttons are immediately usable.
    const options = screen.getAllByTestId("move-option");
    expect(options).toHaveLength(4);
    expect(options.every((option) => !(option as HTMLButtonElement).disabled)).toBe(true);
  });

  it("animates only on a new authoritative roll and gates moves until settled", () => {
    vi.useFakeTimers();
    const { rerenderWith, onMove } = renderScreen();
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "IDLE");

    rerenderWith({
      match: views.rolled.match,
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });

    const die = screen.getByTestId("dice");
    expect(die).toHaveAttribute("data-phase", "ROLLING");
    expect(die).toHaveAttribute("data-value", "6");
    expect(die).toHaveClass("dice", "dice--lg", "dice--3d", "dice--rolling");
    expect(screen.getByTestId("mock-dice-canvas")).toHaveAttribute("data-face", "6");

    const locked = screen.getAllByTestId("move-option");
    expect(locked).toHaveLength(4);
    expect(locked.every((option) => (option as HTMLButtonElement).disabled)).toBe(true);
    fireEvent.click(locked[0]);
    expect(onMove).not.toHaveBeenCalled();
    const skip = screen.getByTestId("skip-button");
    expect(skip).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(850);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "BOUNCING");
    act(() => {
      vi.advanceTimersByTime(330);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "SETTLING");
    act(() => {
      vi.advanceTimersByTime(270);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "COMPLETED");
    expect(screen.getByTestId("dice")).not.toHaveClass("dice--rolling");

    const unlocked = screen.getAllByTestId("move-option");
    expect(unlocked.every((option) => !(option as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.getByTestId("skip-button")).toBeEnabled();
    fireEvent.click(unlocked[0]);
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("animates a no-legal-move roll from its event and blocks the next roll until settled", () => {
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
    fireEvent.click(roll);
    expect(onRoll).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1450);
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "COMPLETED");
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "");
    const enabledRoll = screen.getByTestId("roll-button");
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

    // Full history arrives later (socket sync); the roll is not replayed.
    rerenderWith({
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });
    const die = screen.getByTestId("dice");
    expect(die).toHaveAttribute("data-phase", "IDLE");
    expect(die).toHaveAttribute("data-value", "6");
    expect(die).not.toHaveClass("dice--rolling");
  });

  it("settles immediately on turn change and clears the die on match completion", () => {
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
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "COMPLETED");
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
    expect(screen.queryByTestId("dice")).not.toBeInTheDocument();
    expect(screen.getByText("The arena is sealed. Start a new battle or return to the hub.")).toBeInTheDocument();
    expect(() => {
      act(() => {
        vi.advanceTimersByTime(5000);
      });
    }).not.toThrow();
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
    expect(screen.getByTestId("mock-dice-canvas")).toHaveAttribute("data-face", "6");
    const options = screen.getAllByTestId("move-option");
    expect(options.every((option) => !(option as HTMLButtonElement).disabled)).toBe(true);
  });

  it("surfaces errors as ERROR without inventing a result, then clears to IDLE", () => {
    const { rerenderWith } = renderScreen();
    rerenderWith({ error: "Network unavailable" });
    const failed = screen.getByTestId("dice");
    expect(failed).toHaveAttribute("data-phase", "ERROR");
    expect(failed).toHaveAttribute("data-value", "");
    expect(failed).toHaveClass("dice--error");
    expect(screen.getByTestId("mock-dice-canvas")).toHaveAttribute("data-face", "");

    rerenderWith({ error: null });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-phase", "IDLE");
  });

  it("honours prefers-reduced-motion by settling instantly without locking moves", () => {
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
      expect(die).toHaveAttribute("data-phase", "COMPLETED");
      expect(die).toHaveAttribute("data-value", "6");
      expect(die).not.toHaveClass("dice--rolling");
      const options = screen.getAllByTestId("move-option");
      expect(options.every((option) => !(option as HTMLButtonElement).disabled)).toBe(true);
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: originalMatchMedia,
      });
    }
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
