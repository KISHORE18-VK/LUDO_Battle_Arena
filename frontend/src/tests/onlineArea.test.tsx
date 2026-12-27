/* App-level online wiring: auth saves a session, the hub opens a lobby room,
 * and signing out from a room drops back to the auth gate. */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/app/App";
import OnlineArea from "@/features/online/OnlineArea";
import { SESSION_STORAGE_KEY } from "@/features/online/session";
import type {
  MatchView,
  PlayerProfile,
  Session,
  TokenResponse,
} from "@/types";
import fixture from "./fixtures/backendViews.json";
import { apiError, installFetch, installWebSocket } from "./testUtils";

const views = fixture as unknown as { matchId: string; lobby_host: MatchView };

const SESSION: Session = {
  token: "access-token-1",
  refreshToken: "refresh-token-1",
  playerId: "player-host",
  username: "astra",
  displayName: "Astra",
};

const TOKENS: TokenResponse = {
  access_token: "access-token-1",
  refresh_token: "refresh-token-1",
  token_type: "bearer",
  expires_in: 3600,
};

const PROFILE: PlayerProfile = {
  id: "player-host",
  username: "astra",
  display_name: "Astra",
  email: "astra@example.com",
  avatar_url: null,
  account_status: "ACTIVE",
};

let ws: ReturnType<typeof installWebSocket>;

beforeEach(() => {
  ws = installWebSocket();
  localStorage.clear();
});

afterEach(() => {
  ws.restore();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("OnlineArea auth wiring", () => {
  it("shows the auth gate when logged out and persists the session after sign in", async () => {
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") return { body: { status: "none" } };
      if (call.method === "POST" && call.path === "/api/v1/auth/login") return { body: TOKENS };
      if (call.method === "GET" && call.path === "/api/v1/auth/me") return { body: PROFILE };
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      return undefined;
    });
    const onSessionChange = vi.fn();
    const { rerender } = render(
      <OnlineArea session={null} onSessionChange={onSessionChange} />,
    );
    expect(screen.getByTestId("auth-panel")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "astra" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Enter the arena" }));

    await waitFor(() => expect(onSessionChange).toHaveBeenCalledWith(SESSION));
    expect(JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY)!)).toEqual(SESSION);

    rerender(<OnlineArea session={SESSION} onSessionChange={onSessionChange} />);
    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByText(/No battles yet\./)).toBeInTheDocument(),
    );
  });
});

describe("App online flow", () => {
  it("lets a signed-in player reach room setup when active-match recovery fails", async () => {
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") {
        return apiError(503, "DATABASE_UNAVAILABLE", "Arena server unavailable");
      }
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      return undefined;
    });
    render(<OnlineArea session={SESSION} onSessionChange={vi.fn()} />);

    await waitFor(() => expect(screen.getByTestId("recovery-failed")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Continue to room setup" }));
    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument());
    expect(screen.getByTestId("hub-notice")).toHaveTextContent(
      "Room creation still requires a reachable arena server",
    );
  });

  it("restores a server-confirmed active match on refresh without rendering the hub", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") {
        return { body: { status: "lobby", match: views.lobby_host } };
      }
      return undefined;
    });
    render(<App />);
    expect(screen.getByTestId("session-recovery")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("lobby-screen")).toBeInTheDocument());
    expect(screen.queryByTestId("online-hub")).not.toBeInTheDocument();
    expect(localStorage.getItem("ludo-battle-arena.active-match.v1")).toBe(views.matchId);
    expect(ws.sockets).toHaveLength(1);
  });

  it("opens a recent battle from the hub into its live lobby and back again", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") return { body: { status: "none" } };
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [views.lobby_host] } };
      }
      return undefined;
    });
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId("recent-match")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("recent-match"));

    expect(screen.getByTestId("lobby-screen")).toBeInTheDocument();
    expect(screen.getByTestId("invite-code")).toHaveTextContent(views.lobby_host.invite_code!);
    expect(ws.sockets).toHaveLength(1);
    expect(ws.sockets[0].url).toContain(`/api/v1/ws/matches/${views.matchId}?`);
    expect(ws.sockets[0].url).toContain("since_seq=0");

    // Opening the socket shows the live connection pill in the lobby.
    await act(async () => {
      ws.sockets[0].open();
    });
    expect(screen.getByTestId("connection-status")).toHaveTextContent("Live");

    // Leaving the lobby returns to the hub.
    fireEvent.click(screen.getByRole("button", { name: /Leave lobby/ }));
    expect(screen.getByTestId("online-hub")).toBeInTheDocument();
    // The lobby socket is closed when the room unmounts.
    expect(ws.sockets[0].closeCalls.length).toBeGreaterThan(0);
  });

  it("signing out from a live room returns to the auth gate and clears the stored session", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") return { body: { status: "none" } };
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [views.lobby_host] } };
      }
      if (call.method === "POST" && call.path === "/api/v1/auth/logout") {
        return { body: { message: "Logged out" } };
      }
      return undefined;
    });
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("recent-match")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("recent-match"));
    expect(screen.getByTestId("lobby-screen")).toBeInTheDocument();

    const chip = screen.getByTestId("user-chip");
    fireEvent.click(chip.querySelector("button")!);
    await waitFor(() => expect(screen.getByTestId("auth-panel")).toBeInTheDocument());
    expect(screen.queryByTestId("lobby-screen")).not.toBeInTheDocument();
    expect(screen.queryByTestId("user-chip")).not.toBeInTheDocument();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it("returns to the home screen when signing out from local pass-and-play", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    installFetch((call) => {
      if (call.method === "POST" && call.path === "/api/v1/auth/logout") {
        return { body: { message: "Logged out" } };
      }
      return undefined;
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Pass & Play" }));
    expect(screen.getByTestId("local-setup")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("user-chip").querySelector("button")!);
    await waitFor(() => expect(screen.queryByTestId("user-chip")).not.toBeInTheDocument());
    // The current screen stays on local setup; only the session chip disappears.
    expect(screen.getByTestId("local-setup")).toBeInTheDocument();
  });
});

describe("OnlineArena host cancellation flow", () => {
  const cancelledView: MatchView = {
    ...views.lobby_host,
    status: "CANCELLED",
    state_version: 1,
    cancelled_by: "player-host",
    cancelled_at: "2026-12-25T12:05:00.000Z",
    cancellation_reason: "Waiting for players",
  };

  it("host cancels a waiting arena from the lobby and returns to the hub with a notice", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") return { body: { status: "none" } };
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [views.lobby_host] } };
      }
      if (call.method === "POST" && call.path === `/api/v1/matches/${views.matchId}/cancel`) {
        return { body: cancelledView };
      }
      return undefined;
    });
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("recent-match")).toBeInTheDocument(), {
      timeout: 4000,
    });
    fireEvent.click(screen.getByTestId("recent-match"));
    expect(screen.getByTestId("lobby-screen")).toBeInTheDocument();
    expect(localStorage.getItem("ludo-battle-arena.active-match.v1")).toBe(views.matchId);
    await act(async () => {
      ws.sockets[0].open();
    });

    // The modal opens locally; nothing is sent until the host confirms.
    fireEvent.click(screen.getByTestId("cancel-arena"));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Cancel Online Arena?");
    expect(dialog).toHaveTextContent(/notify all waiting players/i);
    expect(calls.some((call) => call.path.endsWith("/cancel"))).toBe(false);
    expect(localStorage.getItem("ludo-battle-arena.active-match.v1")).toBe(views.matchId);

    fireEvent.click(screen.getByRole("button", { name: "Keep Waiting" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("lobby-screen")).toBeInTheDocument();
    expect(calls.some((call) => call.path.endsWith("/cancel"))).toBe(false);

    fireEvent.click(screen.getByTestId("cancel-arena"));
    fireEvent.change(screen.getByTestId("cancel-reason"), {
      target: { value: "Waiting for players" },
    });
    fireEvent.click(screen.getByTestId("confirm-dialog-confirm"));

    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument(), {
      timeout: 4000,
    });
    expect(screen.queryByTestId("lobby-screen")).not.toBeInTheDocument();
    expect(screen.getByTestId("hub-notice")).toHaveTextContent(
      "Online Arena cancelled by the host: Waiting for players. You are back in the Online Arena lobby.",
    );
    expect(localStorage.getItem("ludo-battle-arena.active-match.v1")).toBeNull();
    const cancelCalls = calls.filter(
      (call) => call.method === "POST" && call.path === `/api/v1/matches/${views.matchId}/cancel`,
    );
    expect(cancelCalls).toHaveLength(1);
    expect(cancelCalls[0].body).toEqual({ reason: "Waiting for players" });
    expect(cancelCalls[0].headers.Authorization).toBe(`Bearer ${SESSION.token}`);
    expect(ws.sockets[0].closeCalls.length).toBeGreaterThan(0);

    // The cancellation notice can be dismissed without losing the hub.
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("hub-notice")).not.toBeInTheDocument();
  });

  it("returns a waiting participant to the hub with a notice when the host cancels over the socket", async () => {
    const participant: Session = {
      ...SESSION,
      playerId: "player-2",
      username: "boreas",
      displayName: "Boreas",
    };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(participant));
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") return { body: { status: "none" } };
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [views.lobby_host] } };
      }
      return undefined;
    });
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("recent-match")).toBeInTheDocument(), {
      timeout: 4000,
    });
    fireEvent.click(screen.getByTestId("recent-match"));
    expect(screen.getByTestId("lobby-screen")).toBeInTheDocument();
    expect(screen.queryByTestId("cancel-arena")).not.toBeInTheDocument();
    await act(async () => {
      ws.sockets[0].open();
    });

    await act(async () => {
      ws.sockets[0].emit({
        type: "state_sync",
        payload: {
          match: { ...cancelledView, viewer_player_id: "player-2" },
          events: [],
          state_version: 1,
          last_event_seq: 0,
          cause: "arena_cancelled",
        },
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument(), {
      timeout: 4000,
    });
    expect(screen.queryByTestId("lobby-screen")).not.toBeInTheDocument();
    expect(screen.getByTestId("hub-notice")).toHaveTextContent(
      "Online Arena cancelled by the host: Waiting for players.",
    );
    expect(localStorage.getItem("ludo-battle-arena.active-match.v1")).toBeNull();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("clears a stale active-match hint on refresh when the server has no active arena", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    localStorage.setItem("ludo-battle-arena.active-match.v1", views.matchId);
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") {
        return { body: { status: "none" } };
      }
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [{ ...cancelledView }] } };
      }
      return undefined;
    });
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument());
    expect(screen.queryByTestId("lobby-screen")).not.toBeInTheDocument();
    expect(screen.queryByTestId("game-screen")).not.toBeInTheDocument();
    expect(localStorage.getItem("ludo-battle-arena.active-match.v1")).toBeNull();
    const recovery = calls.find((call) => call.path === "/api/v1/matches/me/active")!;
    expect(recovery.url).toContain(`match_id=${views.matchId}`);
  });
});
