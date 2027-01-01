/* Live online match room: authoritative WebSocket actions, REST fallback and
 * rescue, reconnect/resync, presence, conflict refresh and terminal closes. */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OnlineMatchRoom from "@/features/online/OnlineMatchRoom";
import type {
  ActionResponse,
  InvitePreview,
  MatchView,
  Session,
  SyncPayload,
} from "@/types";
import fixture from "./fixtures/backendViews.json";
import {
  apiError,
  FakeWebSocket,
  installFetch,
  installWebSocket,
  type FetchCall,
} from "./testUtils";

interface FixtureShape {
  matchId: string;
  lobby_host: MatchView;
  lobby_joined: MatchView;
  preview: InvitePreview;
  started: MatchView;
  rolled: ActionResponse;
  moved: ActionResponse;
  bonus_rolled: ActionResponse;
  bonus_moved: ActionResponse;
  team2_turn: MatchView;
  team2_view_turn: MatchView;
  sync_snapshot: SyncPayload;
  abandoned: ActionResponse;
  after_abandon: MatchView;
  terminated: ActionResponse;
}

const views = fixture as unknown as FixtureShape;
const MATCH = views.matchId;
const HOST = "player-host";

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

interface ResyncMessage {
  type: "resync";
  clientMsgId: string;
  payload: { since_seq: number };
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

function renderRoom(
  overrides: Partial<React.ComponentProps<typeof OnlineMatchRoom>> = {},
) {
  const onLeave = vi.fn();
  const onSessionExpired = vi.fn();
  const props: React.ComponentProps<typeof OnlineMatchRoom> = {
    session: SESSION,
    matchId: MATCH,
    initialMatch: views.started,
    onLeave,
    onSessionExpired,
    ...overrides,
  };
  const view = render(<OnlineMatchRoom {...props} />);
  return { onLeave, onSessionExpired, props, ...view };
}

function socketAt(index = 0): FakeWebSocket {
  const socket = FakeWebSocket.instances[index];
  if (!socket) throw new Error(`No fake socket at index ${index}`);
  return socket;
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

function lastAction(socket: FakeWebSocket): ActionMessage {
  const messages = actionMessages(socket);
  const message = messages.at(-1);
  if (!message) throw new Error("No action message was sent over the socket");
  return message;
}

function resyncMessages(socket: FakeWebSocket): ResyncMessage[] {
  return socket
    .messages()
    .filter((message) => message.type === "resync") as unknown as ResyncMessage[];
}

function paths(calls: FetchCall[]): string[] {
  return calls.map((call) => `${call.method} ${call.path}`);
}

/* ------------------------------- Lobby/start ------------------------------ */

describe("OnlineMatchRoom lobby and initial load", () => {
  it("renders an initial lobby immediately, starts over REST and resyncs over the socket", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "POST" && call.path === `/api/v1/matches/${MATCH}/start`) {
        return { body: views.started };
      }
      return undefined;
    });
    const { onLeave } = renderRoom({ initialMatch: views.lobby_host });

    // The provided initial view avoids a redundant fetch.
    expect(calls).toHaveLength(0);
    expect(screen.getByTestId("lobby-screen")).toBeInTheDocument();
    expect(screen.getByTestId("invite-code")).toHaveTextContent(views.lobby_host.invite_code!);
    const socket = socketAt();
    expect(socket.url).toBe(
      `ws://localhost:8000/api/v1/ws/matches/${MATCH}?token=${encodeURIComponent(SESSION.token)}&since_seq=0`,
    );
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "connecting");

    fireEvent.click(screen.getByRole("button", { name: /Leave lobby/ }));
    expect(onLeave).toHaveBeenCalledTimes(1);

    await openSocket(socket);
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "open");
    expect(screen.getByTestId("connection-status")).toHaveTextContent("Live");

    fireEvent.click(screen.getByTestId("start-match"));
    await waitFor(() => expect(screen.getByTestId("game-screen")).toBeInTheDocument());

    const startCall = calls.find((call) => call.path === `/api/v1/matches/${MATCH}/start`)!;
    expect(startCall).toMatchObject({
      method: "POST",
      body: undefined,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${SESSION.token}`,
      },
    });
    expect(screen.getByRole("heading", { level: 2, name: "Friday Night Arena" })).toBeInTheDocument();
    expect(screen.getByText("Astra's turn")).toBeInTheDocument();

    // Starting the battle pulls the freshly emitted history over the open socket.
    const resync = resyncMessages(socket);
    expect(resync).toHaveLength(1);
    expect(resync[0].payload).toEqual({ since_seq: 0 });
    expect(typeof resync[0].clientMsgId).toBe("string");

    await emit(socket, {
      type: "sync",
      clientMsgId: resync[0].clientMsgId,
      payload: {
        match: views.started,
        events: [],
        state_version: views.started.state_version,
        last_event_seq: views.started.last_event_seq,
        reason: "resync",
      },
    });
    expect(screen.getByTestId("game-notice")).toHaveTextContent("Battle state synchronized.");
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "");
  });

  it("shows a loading state for a deep link and enters the battle after the REST load", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === `/api/v1/matches/${MATCH}`) {
        return { body: views.started };
      }
      return undefined;
    });
    renderRoom({ initialMatch: null });

    expect(screen.getByTestId("match-loading")).toBeInTheDocument();
    expect(screen.getByText("Entering the arena…")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("game-screen")).toBeInTheDocument());
    const load = calls.find((call) => call.method === "GET" && call.path === `/api/v1/matches/${MATCH}`)!;
    expect(load.headers.Authorization).toBe(`Bearer ${SESSION.token}`);
    expect(calls.some((call) => call.path.endsWith("/start"))).toBe(false);
    // The socket is opened for the deep link with since_seq=0.
    expect(socketAt().url).toContain("since_seq=0");
  });

  it("shows an unavailable state with retry after a load failure and can go back", async () => {
    let fail = true;
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === `/api/v1/matches/${MATCH}`) {
        if (fail) return apiError(503, "ARENA_UNAVAILABLE", "The arena is overloaded");
        return { body: views.team2_turn };
      }
      return undefined;
    });
    const { unmount } = renderRoom({ initialMatch: null });
    await waitFor(() => expect(screen.getByTestId("match-unavailable")).toBeInTheDocument());
    expect(screen.getByTestId("match-unavailable")).toHaveTextContent("The arena is overloaded");

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByTestId("game-screen")).toBeInTheDocument());
    expect(screen.getByText("Ddraig's turn")).toBeInTheDocument();
    expect(paths(calls).filter((entry) => entry === `GET /api/v1/matches/${MATCH}`)).toHaveLength(2);
    unmount();

    // The back button is available on the error screen as well.
    fail = true;
    const { onLeave: onLeaveFromError } = renderRoom({ initialMatch: null });
    await waitFor(() => expect(screen.getByTestId("match-unavailable")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Back to hub" }));
    expect(onLeaveFromError).toHaveBeenCalledTimes(1);
  });

  it("expires the session when the initial load returns 401", async () => {
    installFetch((call) => {
      if (call.method === "GET" && call.path === `/api/v1/matches/${MATCH}`) {
        return apiError(401, "TOKEN_EXPIRED", "Token expired");
      }
      return undefined;
    });
    const { onSessionExpired } = renderRoom({ initialMatch: null });
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("match-unavailable")).toHaveTextContent(
      "This battle could not be loaded.",
    );
  });
});

/* --------------------------- Authoritative actions ------------------------ */

describe("OnlineMatchRoom WebSocket actions", () => {
  it("plays roll, base exit, bonus roll and bonus move with versioned WS actions", async () => {
    installFetch(() => undefined);
    renderRoom();
    const socket = socketAt();
    await openSocket(socket);

    // Roll: AWAITING_ROLL -> AWAITING_MOVE.
    fireEvent.click(screen.getByTestId("roll-button"));
    const roll = lastAction(socket);
    expect(roll.payload).toEqual({ action: "roll", expected_version: 1 });
    expect(roll.clientMsgId).toEqual(expect.any(String));
    expect(screen.getByTestId("roll-button")).toBeDisabled();

    await emit(socket, { type: "ack", clientMsgId: roll.clientMsgId, payload: views.rolled });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6");
    const exits = screen.getAllByTestId("move-option");
    expect(exits).toHaveLength(4);
    expect(exits.every((option) => option.getAttribute("data-route") === "BASE_EXIT")).toBe(true);
    expect(screen.queryByTestId("roll-button")).not.toBeInTheDocument();

    // Move a token out of base; the six grants a bonus roll to the same player.
    fireEvent.click(exits[0]);
    const move = lastAction(socket);
    expect(move.clientMsgId).not.toBe(roll.clientMsgId);
    expect(move.payload).toEqual({
      action: "move",
      expected_version: 2,
      token_index: 0,
      route: "BASE_EXIT",
    });

    await emit(socket, { type: "ack", clientMsgId: move.clientMsgId, payload: views.moved });
    expect(screen.getByText("Bonus roll ready")).toBeInTheDocument();
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "");
    expect(screen.getByTestId("roll-button")).toHaveTextContent("Roll bonus die");
    const token0 = () =>
      screen
        .getAllByTestId("token")
        .find((token) => token.getAttribute("data-token-id") === "team_1:token:0")!;
    expect(token0()).toHaveAttribute("data-token-state", "MAIN_TRACK");
    expect(token0()).toHaveAttribute("data-cell", "0");

    // Bonus roll: version increments and the bonus die exposes one track move.
    fireEvent.click(screen.getByTestId("roll-button"));
    const bonusRoll = lastAction(socket);
    expect(bonusRoll.payload).toEqual({ action: "roll", expected_version: 3 });
    await emit(socket, {
      type: "ack",
      clientMsgId: bonusRoll.clientMsgId,
      payload: views.bonus_rolled,
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "2");
    // Exactly one legal move: sent automatically without a second click.
    await waitFor(() => {
      expect(actionMessages(socket).filter((m) => m.payload.action === "move")).toHaveLength(2);
    });
    const bonusMove = lastAction(socket);
    expect(bonusMove.clientMsgId).not.toBe(bonusRoll.clientMsgId);
    expect(bonusMove.payload).toEqual({
      action: "move",
      expected_version: 4,
      token_index: 0,
      route: "MAIN_TRACK",
    });
    await emit(socket, {
      type: "ack",
      clientMsgId: bonusMove.clientMsgId,
      payload: views.bonus_moved,
    });
    expect(token0()).toHaveAttribute("data-cell", "2");
    // The schedule moved on to the next house; this viewer now has no control.
    expect(screen.getByText("Ddraig's turn")).toBeInTheDocument();
    expect(screen.getByTestId("roll-button")).toBeDisabled();
    expect(screen.getByText("Waiting for Ddraig (Drakonis) to act.")).toBeInTheDocument();
    expect(screen.queryByTestId("skip-button")).not.toBeInTheDocument();
  });

  it("sends skip, abandon and host terminate actions with the current version", async () => {
    installFetch(() => undefined);
    const { unmount } = renderRoom();
    const skipSocket = socketAt();
    await openSocket(skipSocket);
    await emit(skipSocket, {
      type: "state_sync",
      payload: {
        match: views.rolled.match,
        events: views.rolled.events,
        last_event_seq: views.rolled.match.last_event_seq,
        state_version: views.rolled.match.state_version,
      },
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6");
    fireEvent.click(screen.getByTestId("skip-button"));
    const skip = lastAction(skipSocket);
    expect(skip.payload).toEqual({ action: "skip", expected_version: 2 });
    unmount();

    // Abandoning the viewer's own house.
    FakeWebSocket.instances.length = 0;
    const second = renderRoom({ initialMatch: views.team2_turn });
    const dangerSocket = socketAt();
    await openSocket(dangerSocket);
    const startVersion = views.team2_turn.state!.version;
    expect(screen.getByText("Ddraig's turn")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Abandon my team" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("match-menu-toggle"));
    fireEvent.click(screen.getByRole("button", { name: "Abandon my team" }));
    expect(screen.getByText("Abandon with Valkyrie? You will be ranked last.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm abandon" }));
    const abandon = lastAction(dangerSocket);
    expect(abandon.payload).toEqual({
      action: "abandon",
      expected_version: startVersion,
      team_id: "team_1",
    });
    expect(abandon.clientMsgId).toEqual(expect.any(String));

    await emit(dangerSocket, {
      type: "ack",
      clientMsgId: abandon.clientMsgId,
      payload: views.abandoned,
    });
    fireEvent.click(screen.getByTestId("houses-toggle"));
    expect(
      screen.getAllByTestId("standing-row").some((row) => row.textContent?.includes("abandoned")),
    ).toBe(true);

    // Host termination ends the battle and shows the final placements.
    fireEvent.click(screen.getByTestId("match-menu-toggle"));
    expect(screen.queryByRole("button", { name: "Confirm abandon" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "End battle (host)" }));
    expect(screen.getByText("End the battle for every player right now?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm end battle" }));
    const terminate = lastAction(dangerSocket);
    expect(terminate.payload).toEqual({
      action: "terminate",
      expected_version: 6,
      reason: "ADMIN",
    });
    await emit(dangerSocket, {
      type: "ack",
      clientMsgId: terminate.clientMsgId,
      payload: views.terminated,
    });
    const card = screen.getByTestId("result-card");
    expect(within(card).getByRole("heading", { level: 3 })).toHaveTextContent("Victory — Drakonis");
    expect(within(card).getAllByTestId("placement-row")).toHaveLength(3);
    expect(card).toHaveTextContent("Ended: terminated by host · by player-host");
    expect(screen.queryByTestId("roll-button")).not.toBeInTheDocument();
    second.unmount();
  });
});

/* -------------------------- REST fallback + rescue ------------------------ */

describe("OnlineMatchRoom REST fallback and rescue", () => {
  it("falls back to REST with the same idempotency key when the socket is not open", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "POST" && call.path === `/api/v1/matches/${MATCH}/actions/roll`) {
        return { body: { ...views.rolled, replayed: true } };
      }
      return undefined;
    });
    renderRoom();
    const socket = socketAt();
    expect(socket.readyState).toBe(0);

    fireEvent.click(screen.getByTestId("roll-button"));
    await waitFor(() => expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6"));
    const post = calls.find((call) => call.method === "POST")!;
    expect(post.path).toBe(`/api/v1/matches/${MATCH}/actions/roll`);
    expect(post.headers.Authorization).toBe(`Bearer ${SESSION.token}`);
    const body = post.body as { client_action_id: string; expected_version: number; action?: string };
    expect(body.client_action_id).toEqual(expect.any(String));
    expect(body).toEqual({ client_action_id: body.client_action_id, expected_version: 1 });
    expect(screen.getByTestId("game-notice")).toHaveTextContent(
      "Action confirmed (replayed from history).",
    );
    expect(screen.getAllByTestId("move-option")).toHaveLength(4);
    expect(actionMessages(socket)).toHaveLength(0);
  });

  it("refreshes authoritative state after a REST conflict and surfaces auth expiry", async () => {
    let rollMode: "conflict" | "unauthorized" = "conflict";
    const { calls } = installFetch((call) => {
      if (call.method === "POST" && call.path === `/api/v1/matches/${MATCH}/actions/roll`) {
        if (rollMode === "conflict") {
          return apiError(409, "STALE_STATE", "Stale state; refresh the match state before acting");
        }
        return apiError(401, "TOKEN_EXPIRED", "Token expired");
      }
      if (call.method === "GET" && call.path === `/api/v1/matches/${MATCH}`) {
        return { body: views.rolled.match };
      }
      return undefined;
    });
    const { onSessionExpired } = renderRoom();

    fireEvent.click(screen.getByTestId("roll-button"));
    await waitFor(() =>
      expect(screen.getByTestId("game-error")).toHaveTextContent("Stale state"),
    );
    await waitFor(() => expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6"));
    expect(paths(calls)).toContain(`GET /api/v1/matches/${MATCH}`);
    expect(screen.getAllByTestId("move-option")).toHaveLength(4);

    // Refresh moved the state to AWAITING_MOVE (version 2): roll is no longer possible.
    rollMode = "unauthorized";
    await emit(socketAt(), {
      type: "state_sync",
      payload: {
        match: views.moved.match,
        events: [],
        last_event_seq: 11,
        state_version: 3,
      },
    });
    // A bonus roll is now available; trigger an unauthorized REST fallback.
    fireEvent.click(screen.getByTestId("roll-button"));
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(2);
  });

  it("rescues an in-flight WebSocket action over REST when the socket drops", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "POST" && call.path === `/api/v1/matches/${MATCH}/actions/roll`) {
        return { body: views.rolled };
      }
      return undefined;
    });
    renderRoom();
    const socket = socketAt();
    await openSocket(socket);

    fireEvent.click(screen.getByTestId("roll-button"));
    const pending = lastAction(socket);
    expect(screen.getByTestId("roll-button")).toBeDisabled();

    await act(async () => {
      socket.serverClose(1006, "network lost");
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "reconnecting");
    expect(screen.getByTestId("reconnect-banner")).toBeInTheDocument();

    await waitFor(() => expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6"));
    const post = calls.find((call) => call.method === "POST")!;
    expect(post.path).toBe(`/api/v1/matches/${MATCH}/actions/roll`);
    expect(post.headers.Authorization).toBe(`Bearer ${SESSION.token}`);
    expect(post.body).toEqual({
      client_action_id: pending.clientMsgId,
      expected_version: 1,
    });
    // The rescued response clears the pending action.
    expect(screen.getAllByTestId("move-option")).toHaveLength(4);
    expect(screen.queryByTestId("roll-button")).not.toBeInTheDocument();
  });

  it("rescues an unanswered WebSocket action after the six-second timeout", async () => {
    vi.useFakeTimers();
    const { calls } = installFetch((call) => {
      if (call.method === "POST" && call.path === `/api/v1/matches/${MATCH}/actions/roll`) {
        return { body: views.rolled };
      }
      return undefined;
    });
    renderRoom();
    const socket = socketAt();
    await openSocket(socket);
    fireEvent.click(screen.getByTestId("roll-button"));
    const pending = lastAction(socket);
    expect(screen.getByTestId("roll-button")).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_999);
    });
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(0);
    expect(screen.getByTestId("roll-button")).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    const post = calls.find((call) => call.method === "POST")!;
    expect(post.body).toEqual({
      client_action_id: pending.clientMsgId,
      expected_version: 1,
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6");
    expect(screen.getAllByTestId("move-option")).toHaveLength(4);
  });
});

/* ----------------------- Sync, presence and reconnection ------------------ */

describe("OnlineMatchRoom sync, presence and reconnection", () => {
  it("applies contiguous state syncs, detects gaps and requests a resync", async () => {
    installFetch(() => undefined);
    renderRoom();
    const socket = socketAt();
    await openSocket(socket);

    await emit(socket, {
      type: "sync",
      payload: {
        match: views.started,
        events: [],
        last_event_seq: 3,
        state_version: 1,
        reason: "connected",
      },
    });
    expect(screen.queryByTestId("game-notice")).not.toBeInTheDocument();

    // First broadcast after the baseline is contiguous: applied without resync.
    await emit(socket, {
      type: "state_sync",
      payload: {
        match: views.rolled.match,
        events: views.rolled.events,
        last_event_seq: views.rolled.match.last_event_seq,
        state_version: views.rolled.match.state_version,
      },
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6");
    expect(screen.getAllByTestId("move-option")).toHaveLength(4);
    expect(resyncMessages(socket)).toHaveLength(0);

    // A broadcast that skips sequence numbers triggers a resync from the last seen seq.
    // The rolled snapshot above ended at event sequence 4.
    await emit(socket, {
      type: "state_sync",
      payload: {
        match: views.moved.match,
        events: [{ ...views.moved.events[0], seq: 30 }],
        last_event_seq: 30,
        state_version: views.moved.match.state_version,
      },
    });
    const resync = resyncMessages(socket);
    expect(resync).toHaveLength(1);
    expect(resync[0].payload).toEqual({ since_seq: 4 });
    expect(resync[0].clientMsgId).toEqual(expect.any(String));
  });

  it("patches presence from presence broadcasts and clears the warning on reconnect", async () => {
    installFetch(() => undefined);
    renderRoom();
    const socket = socketAt();
    await openSocket(socket);
    await emit(socket, {
      type: "sync",
      payload: {
        match: views.team2_turn,
        events: [],
        last_event_seq: views.team2_turn.last_event_seq,
        state_version: views.team2_turn.state_version,
      },
    });
    expect(screen.getByText("Ddraig's turn")).toBeInTheDocument();

    await emit(socket, {
      type: "presence",
      payload: {
        match_id: MATCH,
        player_id: "player-4",
        online: false,
        offline_since: "2026-12-25T11:59:30.000Z",
        reconnect_deadline: "2026-12-25T12:01:00.000Z",
        reconnect_window_seconds: 60,
      },
    });
    const banner = screen.getByTestId("offline-banner");
    expect(banner).toHaveTextContent(/Ddraig lost connection — auto-skip in \d+s\./);
    fireEvent.click(screen.getByTestId("houses-toggle"));
    const rows = screen.getAllByTestId("standing-row");
    expect(rows[1]).toHaveTextContent("offline");

    await emit(socket, {
      type: "presence",
      payload: {
        match_id: MATCH,
        player_id: "player-4",
        online: true,
        offline_since: null,
        reconnect_deadline: null,
        reconnect_window_seconds: 60,
      },
    });
    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("standing-row")[1]).not.toHaveTextContent("offline");
  });

  it("reconnects with backoff using the last seen sequence and announces restoration", async () => {
    vi.useFakeTimers();
    installFetch(() => undefined);
    renderRoom();
    const first = socketAt();
    await openSocket(first);
    await emit(first, {
      type: "sync",
      payload: {
        match: views.started,
        events: [],
        last_event_seq: 3,
        state_version: 1,
        reason: "connected",
      },
    });

    await act(async () => {
      first.serverClose(1006, "network lost");
    });
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "reconnecting");
    expect(screen.getByTestId("reconnect-banner")).toHaveTextContent("Connection interrupted");
    expect(FakeWebSocket.instances).toHaveLength(1);

    // First backoff delay is 500 ms.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(499);
    });
    expect(FakeWebSocket.instances).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    const second = socketAt(1);
    expect(second.url).toBe(
      `ws://localhost:8000/api/v1/ws/matches/${MATCH}?token=${encodeURIComponent(SESSION.token)}&since_seq=3`,
    );
    expect(second.readyState).toBe(0);

    await openSocket(second);
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "open");
    expect(screen.getByTestId("game-notice")).toHaveTextContent(
      "Connection restored — battle state synced.",
    );

    await emit(second, {
      type: "sync",
      payload: {
        match: views.moved.match,
        events: views.moved.events,
        last_event_seq: views.moved.match.last_event_seq,
        state_version: views.moved.match.state_version,
        reason: "connected",
      },
    });
    expect(screen.getByText("Bonus roll ready")).toBeInTheDocument();
    expect(screen.queryByTestId("reconnect-banner")).not.toBeInTheDocument();
  });

  it("answers an unexpected close with the reconnect banner and a manual resync control", async () => {
    installFetch(() => undefined);
    renderRoom();
    const socket = socketAt();
    await openSocket(socket);
    await act(async () => {
      socket.serverClose(1006, "gone");
    });
    const banner = screen.getByTestId("reconnect-banner");
    expect(banner).toBeInTheDocument();
    fireEvent.click(within(banner).getByRole("button", { name: "Resync now" }));
    // The socket is not open while reconnecting, so resync refreshes over REST.
    // (No GET is mocked, so the failed refresh sets an error without crashing.)
    await waitFor(() => expect(screen.getByTestId("game-error")).toBeInTheDocument());
  });
});

/* ---------------------------- Errors and closes --------------------------- */

describe("OnlineMatchRoom errors and terminal closes", () => {
  it("clears the pending action and refreshes the snapshot on a conflict error", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === `/api/v1/matches/${MATCH}`) {
        return { body: views.rolled.match };
      }
      return undefined;
    });
    renderRoom();
    const socket = socketAt();
    await openSocket(socket);
    fireEvent.click(screen.getByTestId("roll-button"));
    const pending = lastAction(socket);
    expect(screen.getByTestId("roll-button")).toBeDisabled();

    await emit(socket, {
      type: "error",
      clientMsgId: pending.clientMsgId,
      payload: { code: "STALE_STATE", message: "Stale state", details: { current_version: 2 } },
    });
    expect(screen.getByTestId("game-error")).toHaveTextContent("Stale state");
    await waitFor(() => expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6"));
    const refresh = calls.find((call) => call.method === "GET")!;
    expect(refresh.path).toBe(`/api/v1/matches/${MATCH}`);
    expect(refresh.headers.Authorization).toBe(`Bearer ${SESSION.token}`);
    expect(screen.getAllByTestId("move-option")).toHaveLength(4);
    expect(screen.queryByTestId("roll-button")).not.toBeInTheDocument();

    // Dismissing the error banner clears it.
    const error = screen.getByTestId("game-error");
    fireEvent.click(within(error).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("game-error")).not.toBeInTheDocument();
  });

  it("surfaces an action error for an older pending id without applying stale snapshots", async () => {
    installFetch(() => undefined);
    renderRoom();
    const socket = socketAt();
    await openSocket(socket);

    fireEvent.click(screen.getByTestId("roll-button"));
    const pending = lastAction(socket);
    // An error frame with a different message id does not clear the pending action.
    await emit(socket, {
      type: "error",
      clientMsgId: "someone-else",
      payload: { code: "ACTION_REJECTED", message: "Not allowed", details: {} },
    });
    expect(screen.getByTestId("game-error")).toHaveTextContent("Not allowed");
    expect(screen.getByTestId("roll-button")).toBeDisabled();

    // A newer committed snapshot from an older timed-out action may still apply.
    await emit(socket, {
      type: "ack",
      clientMsgId: "older-id",
      payload: views.rolled,
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6");
    expect(screen.queryByTestId("roll-button")).not.toBeInTheDocument();
    expect(pending.clientMsgId).not.toBe("older-id");

    // The matching ack clears the pending state and applies its own view.
    await emit(socket, {
      type: "ack",
      clientMsgId: pending.clientMsgId,
      payload: views.moved,
    });
    expect(screen.getByText("Bonus roll ready")).toBeInTheDocument();
    expect(screen.getByTestId("roll-button")).toBeEnabled();

    // A delayed older snapshot must never roll the board back.
    await emit(socket, {
      type: "ack",
      clientMsgId: "late-older-id",
      payload: views.rolled,
    });
    expect(screen.getByText("Bonus roll ready")).toBeInTheDocument();
    expect(screen.getByTestId("roll-button")).toBeEnabled();
  });

  it("handles session expiry and forbidden/not-found terminal error frames", async () => {
    installFetch(() => undefined);
    const first = renderRoom();
    const socket = socketAt();
    await openSocket(socket);

    await emit(socket, {
      type: "error",
      payload: { code: "SESSION_EXPIRED", message: "Session expired", details: {} },
    });
    expect(first.onSessionExpired).toHaveBeenCalledTimes(1);
    first.unmount();

    FakeWebSocket.instances.length = 0;
    const second = renderRoom();
    const secondSocket = socketAt();
    await openSocket(secondSocket);
    await emit(secondSocket, {
      type: "error",
      payload: { code: "FORBIDDEN", message: "You are not a participant in this match.", details: {} },
    });
    expect(second.onSessionExpired).not.toHaveBeenCalled();
    expect(screen.getByTestId("game-error")).toHaveTextContent(
      "You are not a participant in this match.",
    );
    second.unmount();
  });

  it("closes on 4401 with session expiry and on 4403/4404 with an error and disconnected state", async () => {
    installFetch(() => undefined);

    // 4401: token rejected during the WebSocket handshake.
    const expired = renderRoom();
    const expiredSocket = socketAt();
    await openSocket(expiredSocket);
    await act(async () => {
      expiredSocket.serverClose(4401, "invalid token");
    });
    expect(expired.onSessionExpired).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "closed");
    expect(screen.getByTestId("connection-status")).toHaveTextContent("Disconnected");
    expect(screen.getByTestId("reconnect-banner")).toHaveTextContent("The live channel is closed.");
    expired.unmount();

    for (const [code, message] of [
      [4403, "You are not a participant in this match."],
      [4404, "This match is no longer available."],
    ] as const) {
      FakeWebSocket.instances.length = 0;
      const view = renderRoom();
      const socket = socketAt();
      await openSocket(socket);
      await act(async () => {
        socket.serverClose(code, "rejected");
      });
      expect(view.onSessionExpired).not.toHaveBeenCalled();
      expect(screen.getByTestId("game-error")).toHaveTextContent(message);
      expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "closed");
      // Terminal closes never schedule an automatic reconnect.
      expect(FakeWebSocket.instances).toHaveLength(1);
      expect(socket.closeCalls).toHaveLength(0);
      view.unmount();
    }
  });

  it("keeps the stale/forbidden connection closed without retrying", async () => {
    vi.useFakeTimers();
    installFetch(() => undefined);
    renderRoom();
    const socket = socketAt();
    await openSocket(socket);
    await act(async () => {
      socket.serverClose(4403, "forbidden");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "closed");
  });
});

/* --------------------------- Host arena cancel -------------------------- */

const cancelledLobby: MatchView = {
  ...views.lobby_host,
  status: "CANCELLED",
  state_version: 1,
  cancelled_by: HOST,
  cancelled_at: "2026-12-25T12:05:00.000Z",
  cancellation_reason: "Not enough players",
};

describe("OnlineMatchRoom host cancellation", () => {
  it("shows CANCEL ARENA only to the host while the arena is waiting", () => {
    installFetch(() => undefined);
    const host = renderRoom({ initialMatch: views.lobby_host });
    expect(screen.getByTestId("cancel-arena")).toHaveTextContent("CANCEL ARENA");
    expect(screen.getByTestId("cancel-arena")).toBeEnabled();
    host.unmount();

    FakeWebSocket.instances.length = 0;
    const participant = renderRoom({
      session: { ...SESSION, playerId: "player-2" },
      initialMatch: views.lobby_host,
    });
    expect(screen.queryByTestId("cancel-arena")).not.toBeInTheDocument();
    expect(screen.queryByTestId("start-match")).not.toBeInTheDocument();
    expect(screen.getByText("Waiting for the host")).toBeInTheDocument();
    participant.unmount();

    FakeWebSocket.instances.length = 0;
    const started = renderRoom({ initialMatch: views.started });
    expect(screen.getByTestId("game-screen")).toBeInTheDocument();
    expect(screen.queryByTestId("cancel-arena")).not.toBeInTheDocument();
    started.unmount();

    FakeWebSocket.instances.length = 0;
    const cancelled = renderRoom({ initialMatch: cancelledLobby });
    expect(screen.getByTestId("match-cancelled")).toBeInTheDocument();
    expect(screen.getByText(/Not enough players/)).toBeInTheDocument();
    expect(screen.queryByTestId("cancel-arena")).not.toBeInTheDocument();
    expect(screen.queryByTestId("start-match")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to Online Arena lobby" }));
    expect(cancelled.onLeave).toHaveBeenCalledTimes(1);
  });

  it("confirms in a modal, makes no call before confirming and protects against duplicates", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "POST" && call.path === `/api/v1/matches/${MATCH}/cancel`) {
        return { body: cancelledLobby };
      }
      return undefined;
    });
    const onCancelled = vi.fn();
    renderRoom({ initialMatch: views.lobby_host, onCancelled });
    const socket = socketAt();
    await openSocket(socket);

    fireEvent.click(screen.getByTestId("cancel-arena"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { level: 2 })).toHaveTextContent(
      "Cancel Online Arena?",
    );
    expect(dialog).toHaveTextContent(/notify all waiting players/i);
    expect(dialog).toHaveTextContent(/Online Arena lobby/i);
    expect(screen.getByRole("button", { name: "Keep Waiting" })).toBeInTheDocument();
    expect(screen.getByTestId("confirm-dialog-confirm")).toHaveTextContent(
      "Confirm Cancellation",
    );
    // Opening the dialog never calls the API by itself.
    expect(calls).toHaveLength(0);
    expect(onCancelled).not.toHaveBeenCalled();

    // Keep Waiting (or Escape) closes the modal without any request.
    fireEvent.click(screen.getByRole("button", { name: "Keep Waiting" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);

    fireEvent.click(screen.getByTestId("cancel-arena"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);

    // Confirm once; a rapid second click in the same tick is ignored.
    fireEvent.click(screen.getByTestId("cancel-arena"));
    fireEvent.change(screen.getByTestId("cancel-reason"), {
      target: { value: "  Not enough players  " },
    });
    const confirmButton = screen.getByTestId("confirm-dialog-confirm");
    await act(async () => {
      confirmButton.click();
      confirmButton.click();
    });

    await waitFor(() => expect(onCancelled).toHaveBeenCalledTimes(1));
    const cancelCalls = calls.filter(
      (call) => call.method === "POST" && call.path === `/api/v1/matches/${MATCH}/cancel`,
    );
    expect(cancelCalls).toHaveLength(1);
    expect(cancelCalls[0].headers.Authorization).toBe(`Bearer ${SESSION.token}`);
    expect(cancelCalls[0].body).toEqual({ reason: "Not enough players" });

    expect(onCancelled).toHaveBeenCalledWith(
      "Online Arena cancelled by the host: Not enough players. You are back in the Online Arena lobby.",
    );
    expect(screen.getByTestId("match-cancelled")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByTestId("cancel-arena")).not.toBeInTheDocument();
  });

  it("surfaces an API error, keeps the arena waiting and allows a retry", async () => {
    let fail = true;
    const { calls } = installFetch((call) => {
      if (call.method === "POST" && call.path === `/api/v1/matches/${MATCH}/cancel`) {
        if (fail) return apiError(409, "MATCH_NOT_CANCELLABLE", "Only a waiting arena can be cancelled");
        return { body: cancelledLobby };
      }
      if (call.method === "GET" && call.path === `/api/v1/matches/${MATCH}`) {
        return { body: views.lobby_host };
      }
      return undefined;
    });
    const onCancelled = vi.fn();
    renderRoom({ initialMatch: views.lobby_host, onCancelled });
    await openSocket(socketAt());

    fireEvent.click(screen.getByTestId("cancel-arena"));
    fireEvent.click(screen.getByTestId("confirm-dialog-confirm"));

    await waitFor(() =>
      expect(screen.getByTestId("lobby-error")).toHaveTextContent(
        "Only a waiting arena can be cancelled",
      ),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("lobby-screen")).toBeInTheDocument();
    expect(onCancelled).not.toHaveBeenCalled();
    // A 409 triggers an authoritative refresh.
    await waitFor(() =>
      expect(calls.some((call) => call.method === "GET" && call.path === `/api/v1/matches/${MATCH}`)).toBe(true),
    );

    fail = false;
    fireEvent.click(screen.getByTestId("cancel-arena"));
    fireEvent.click(screen.getByTestId("confirm-dialog-confirm"));
    await waitFor(() => expect(onCancelled).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("match-cancelled")).toBeInTheDocument();
  });

  it("returns a waiting participant to the lobby on a realtime cancellation and ignores stale snapshots", async () => {
    installFetch(() => undefined);
    const onCancelled = vi.fn();
    const onLeave = vi.fn();
    renderRoom({
      session: { ...SESSION, playerId: "player-2" },
      initialMatch: views.lobby_host,
      onCancelled,
      onLeave,
    });
    const socket = socketAt();
    await openSocket(socket);

    // Broadcast state_sync with cause arena_cancelled (as emitted by the hub).
    await emit(socket, {
      type: "state_sync",
      payload: {
        match: { ...cancelledLobby, viewer_player_id: "player-2" },
        events: [],
        state_version: 1,
        last_event_seq: 0,
        cause: "arena_cancelled",
      },
    });
    await waitFor(() => expect(onCancelled).toHaveBeenCalledTimes(1));
    expect(onCancelled.mock.calls[0][0]).toContain("Not enough players");
    expect(screen.getByTestId("match-cancelled")).toBeInTheDocument();

    // Duplicate/out-of-date lobby snapshots and events cannot resurrect the arena.
    await emit(socket, {
      type: "state_sync",
      payload: {
        match: views.lobby_host,
        events: [],
        state_version: 0,
        last_event_seq: 0,
        cause: "player_joined",
      },
    });
    await emit(socket, {
      type: "arena_cancelled",
      payload: {
        match_id: MATCH,
        cancelled_by: HOST,
        cancelled_at: "2026-12-25T12:05:00.000Z",
        reason: "Not enough players",
        cancellation_reason: "Not enough players",
        state_version: 1,
        last_event_seq: 0,
        match: { ...cancelledLobby, viewer_player_id: "player-2" },
      },
    });
    await emit(socket, {
      type: "sync",
      payload: {
        match: views.lobby_host,
        events: [],
        last_event_seq: 0,
        state_version: 0,
        reason: "resync",
      },
    });
    expect(screen.getByTestId("match-cancelled")).toBeInTheDocument();
    // The room stays cancelled; onCancelled may re-run with the same notice.
    expect(onCancelled.mock.calls.every(([notice]) => String(notice).includes("Not enough players"))).toBe(
      true,
    );
    expect(onLeave).not.toHaveBeenCalled();
  });

  it("handles an explicit arena_cancelled event for a host without a duplicate notice loop", async () => {
    installFetch(() => undefined);
    const onCancelled = vi.fn();
    renderRoom({ initialMatch: views.lobby_host, onCancelled });
    const socket = socketAt();
    await openSocket(socket);

    const event = {
      type: "arena_cancelled",
      payload: {
        match_id: MATCH,
        cancelled_by: HOST,
        cancelled_at: "2026-12-25T12:05:00.000Z",
        reason: null,
        cancellation_reason: null,
        state_version: 1,
        last_event_seq: 0,
        match: { ...cancelledLobby, cancellation_reason: null },
      },
    };
    await emit(socket, event);
    await waitFor(() => expect(onCancelled).toHaveBeenCalledTimes(1));
    expect(onCancelled).toHaveBeenCalledWith(
      "Online Arena cancelled by the host. You are back in the Online Arena lobby.",
    );
    await emit(socket, event);
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });
});
