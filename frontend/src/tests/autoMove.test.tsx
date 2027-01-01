/* Single-legal-move auto-move: exactly one legal move is submitted
 * automatically once per state version, while any genuine choice (a 1 or 6
 * that can either leave base or move a track token, a token with two routes,
 * or several base tokens) always stays with the player. */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GameScreen, { type GameScreenProps } from "@/features/game/GameScreen";
import OnlineMatchRoom from "@/features/online/OnlineMatchRoom";
import type {
  ActionResponse,
  EventView,
  LegalMove,
  MatchView,
  Session,
  SyncPayload,
} from "@/types";
import fixture from "./fixtures/backendViews.json";
import {
  FakeWebSocket,
  installFetch,
  installWebSocket,
} from "./testUtils";

interface FixtureShape {
  matchId: string;
  started: MatchView;
  rolled: ActionResponse;
  moved: ActionResponse;
  bonus_rolled: ActionResponse;
  bonus_moved: ActionResponse;
  sync_snapshot: SyncPayload;
}

const views = fixture as unknown as FixtureShape;
const HOST = "player-host";
const SECOND = "player-2";

function cloneMatch(match: MatchView): MatchView {
  return JSON.parse(JSON.stringify(match)) as MatchView;
}

function eventsUpTo(seq: number): EventView[] {
  return views.sync_snapshot.events
    .filter((event) => event.seq <= seq)
    .map((event) => JSON.parse(JSON.stringify(event)) as EventView);
}

function renderGame(overrides: Partial<GameScreenProps> = {}) {
  const handlers = {
    onRoll: vi.fn(),
    onMove: vi.fn(),
    onSkip: vi.fn(),
    onLeave: vi.fn(),
    onAbandon: vi.fn(),
    onTerminate: vi.fn(),
    onResync: vi.fn(),
    onRematch: vi.fn(),
    onDismissError: vi.fn(),
  };
  const props: GameScreenProps = {
    match: views.bonus_rolled.match,
    events: eventsUpTo(views.bonus_rolled.match.last_event_seq),
    viewerPlayerId: HOST,
    canAct: true,
    connection: "open",
    ...handlers,
    ...overrides,
  };
  const view = render(<GameScreen {...props} />);
  return { ...handlers, props, ...view };
}

/* Build a 1-or-6 choice: one coin in base can leave while one coin on the
 * track can advance. Both are legal, so the player must choose. */
function baseExitAndTrackChoice(): { match: MatchView; moves: LegalMove[] } {
  const match = cloneMatch(views.bonus_rolled.match);
  const state = match.state!;
  state.dice_value = 6;
  const trackMove: LegalMove = {
    ...views.bonus_rolled.match.legal_moves[0],
    dice_value: 6,
  };
  const baseMove: LegalMove = {
    ...views.rolled.match.legal_moves[1],
    token_index: 1,
    token_id: "team_1:token:1",
    dice_value: 6,
  };
  match.legal_moves = [trackMove, baseMove];
  return { match, moves: match.legal_moves };
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

describe("GameScreen automatic single move", () => {
  it("submits the only legal move automatically exactly once", async () => {
    const { onMove, rerender, props } = renderGame();
    const match = props.match;
    const onlyMove = match.legal_moves[0];
    expect(match.legal_moves).toHaveLength(1);
    await waitFor(() => expect(onMove).toHaveBeenCalledTimes(1));
    expect(onMove).toHaveBeenCalledWith(onlyMove);
    expect(screen.getByText(/Only one legal move/)).toBeInTheDocument();

    // Same authoritative state re-rendered: never resubmits.
    rerender(<GameScreen {...props} />);
    await flush();
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("auto-moves the single remaining coin when all others are in the citadel", async () => {
    const match = cloneMatch(views.bonus_rolled.match);
    const state = match.state!;
    const tokens = state.teams[0].tokens;
    for (const token of tokens) {
      if (token.index === 0) continue;
      token.state = "FINISHED";
      token.progress = 65;
      token.cell = null;
    }
    state.dice_value = 6;
    match.legal_moves = [
      {
        ...views.bonus_rolled.match.legal_moves[0],
        dice_value: 6,
        from_state: "MAIN_TRACK",
        to_state: "MAIN_TRACK",
      },
    ];
    const { onMove } = renderGame({
      match,
      events: eventsUpTo(match.last_event_seq),
    });
    await waitFor(() => expect(onMove).toHaveBeenCalledTimes(1));
    expect(onMove).toHaveBeenCalledWith(match.legal_moves[0]);
  });

  it("auto-moves a lone base exit when it is the only legal move on a 1", async () => {
    const match = cloneMatch(views.rolled.match);
    const state = match.state!;
    const tokens = state.teams[0].tokens;
    for (const token of tokens) {
      token.state = token.index === 0 ? "BASE" : "FINISHED";
      token.progress = token.index === 0 ? null : 65;
      token.cell = null;
    }
    state.dice_value = 1;
    match.legal_moves = [
      {
        ...views.rolled.match.legal_moves[0],
        dice_value: 1,
      },
    ];
    const { onMove } = renderGame({
      match,
      events: eventsUpTo(match.last_event_seq),
    });
    await waitFor(() => expect(onMove).toHaveBeenCalledTimes(1));
    expect(onMove.mock.calls[0][0].route).toBe("BASE_EXIT");
  });

  it("keeps a 1-or-6 base exit vs track move as a player choice", async () => {
    const { match, moves } = baseExitAndTrackChoice();
    const { onMove } = renderGame({
      match,
      events: eventsUpTo(match.last_event_seq),
    });
    await flush();
    expect(onMove).not.toHaveBeenCalled();
    const options = screen.getAllByTestId("move-option");
    expect(options).toHaveLength(2);
    expect(options.map((option) => option.getAttribute("data-route"))).toEqual([
      "MAIN_TRACK",
      "BASE_EXIT",
    ]);
    expect(options.every((option) => !(option as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.getByText(/Choose a highlighted token or target on the board/)).toBeInTheDocument();

    fireEvent.click(options[1]);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith(moves[1]);
  });

  it("requires a choice when several base coins can leave on a 6", async () => {
    const { onMove } = renderGame({
      match: views.rolled.match,
      events: eventsUpTo(views.rolled.match.last_event_seq),
    });
    await flush();
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("move-option")).toHaveLength(4);
    expect(screen.getByText(/Choose a highlighted token or target on the board/)).toBeInTheDocument();
  });

  it("waits for the pending submission guard to clear before auto-moving", async () => {
    const { onMove, rerender, props } = renderGame({ submitting: true });
    await flush();
    expect(onMove).not.toHaveBeenCalled();
    rerender(<GameScreen {...props} submitting={false} />);
    await waitFor(() => expect(onMove).toHaveBeenCalledTimes(1));
    expect(onMove).toHaveBeenCalledWith(props.match.legal_moves[0]);
  });

  it("never auto-moves for a spectator, non-current viewer or disabled controls", async () => {
    const spectator = cloneMatch(views.bonus_rolled.match);
    spectator.is_spectator = true;
    const first = renderGame({ match: spectator });
    await flush();
    expect(first.onMove).not.toHaveBeenCalled();
    first.unmount();

    const second = renderGame({ viewerPlayerId: SECOND });
    await flush();
    expect(second.onMove).not.toHaveBeenCalled();
    second.unmount();

    const third = renderGame({ canAct: false });
    await flush();
    expect(third.onMove).not.toHaveBeenCalled();
    third.unmount();
  });
});

/* ------------------------- Online socket submission ---------------------- */

const MATCH = views.matchId;
const SESSION: Session = {
  token: "access-token-1",
  refreshToken: "refresh-token-1",
  playerId: HOST,
  username: "astra",
  displayName: "Astra",
};

interface ActionMessage {
  type: "action";
  clientMsgId: string;
  payload: Record<string, unknown>;
}

let ws: ReturnType<typeof installWebSocket>;

beforeEach(() => {
  ws = installWebSocket();
});

afterEach(() => {
  ws.restore();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

function renderRoom(initialMatch: MatchView) {
  const props: React.ComponentProps<typeof OnlineMatchRoom> = {
    session: SESSION,
    matchId: MATCH,
    initialMatch,
    onLeave: vi.fn(),
    onSessionExpired: vi.fn(),
  };
  return render(<OnlineMatchRoom {...props} />);
}

async function openSocket(socket: FakeWebSocket): Promise<void> {
  await act(async () => {
    socket.open();
    await Promise.resolve();
  });
}

async function emit(socket: FakeWebSocket, message: unknown): Promise<void> {
  await act(async () => {
    socket.emit(message);
    await Promise.resolve();
    await Promise.resolve();
  });
}

function actionMessages(socket: FakeWebSocket): ActionMessage[] {
  return socket
    .messages()
    .filter((message) => message.type === "action") as unknown as ActionMessage[];
}

describe("OnlineMatchRoom automatic single move", () => {
  it("auto-submits the only legal bonus move over the socket once", async () => {
    installFetch(() => undefined);
    renderRoom(views.moved.match);
    const socket = FakeWebSocket.instances[0];
    await openSocket(socket);

    expect(screen.getByTestId("roll-button")).toHaveTextContent("Roll bonus die");
    fireEvent.click(screen.getByTestId("roll-button"));
    const roll = actionMessages(socket).at(-1)!;
    expect(roll.payload).toEqual({ action: "roll", expected_version: 3 });

    await emit(socket, { type: "ack", clientMsgId: roll.clientMsgId, payload: views.bonus_rolled });
    await waitFor(() => {
      expect(actionMessages(socket).filter((m) => m.payload.action === "move")).toHaveLength(1);
    });
    const move = actionMessages(socket).at(-1)!;
    expect(move.clientMsgId).not.toBe(roll.clientMsgId);
    expect(move.payload).toEqual({
      action: "move",
      expected_version: 4,
      token_index: 0,
      route: "MAIN_TRACK",
    });

    // The ack advances the turn; the single move is never resubmitted.
    await emit(socket, { type: "ack", clientMsgId: move.clientMsgId, payload: views.bonus_moved });
    expect(actionMessages(socket).filter((m) => m.payload.action === "move")).toHaveLength(1);
    expect(screen.getByText("Ddraig's turn")).toBeInTheDocument();
    expect(screen.getByTestId("roll-button")).toBeDisabled();
  });

  it("does not auto-submit when the roll offers multiple moves", async () => {
    installFetch(() => undefined);
    renderRoom(views.rolled.match);
    const socket = FakeWebSocket.instances[0];
    await openSocket(socket);

    const options = screen.getAllByTestId("move-option");
    expect(options).toHaveLength(4);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(actionMessages(socket)).toHaveLength(0);

    fireEvent.click(options[0]);
    const moves = actionMessages(socket);
    expect(moves).toHaveLength(1);
    expect(moves[0].payload).toEqual({
      action: "move",
      expected_version: 2,
      token_index: 0,
      route: "BASE_EXIT",
    });
  });
});
