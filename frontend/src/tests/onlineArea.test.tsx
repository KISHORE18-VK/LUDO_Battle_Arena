/* App login/session flow, Online Arena hub discovery and room wiring. */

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

function enterOnlineArena() {
  fireEvent.click(screen.getByRole("button", { name: "Online Arena" }));
}

describe("App login and persisted session flow", () => {
  it("starts on the dedicated login page and moves to home after signing in", async () => {
    installFetch((call) => {
      if (call.method === "POST" && call.path === "/api/v1/auth/login") return { body: TOKENS };
      if (call.method === "GET" && call.path === "/api/v1/auth/me") return { body: PROFILE };
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") {
        return { body: { status: "none" } };
      }
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      return undefined;
    });
    render(<App />);

    expect(screen.getByTestId("auth-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("home-screen")).not.toBeInTheDocument();
    expect(screen.queryByTestId("user-chip")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "astra" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Enter the arena" }));

    await waitFor(() => expect(screen.getByTestId("home-screen")).toBeInTheDocument());
    expect(screen.getByTestId("user-chip")).toHaveTextContent("Astra");
    expect(JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY)!)).toMatchObject({
      playerId: "player-host",
      username: "astra",
    });

    enterOnlineArena();
    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument());
    expect(screen.queryByTestId("auth-panel")).not.toBeInTheDocument();
    expect(screen.getByTestId("quick-panel")).toBeInTheDocument();
  });

  it("keeps a persisted session on home after reopen and only checks active battles inside Online Arena", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") {
        return { body: { status: "none" } };
      }
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      return undefined;
    });
    render(<App />);

    expect(screen.getByTestId("home-screen")).toBeInTheDocument();
    expect(screen.queryByTestId("auth-panel")).not.toBeInTheDocument();
    expect(screen.queryByTestId("online-hub")).not.toBeInTheDocument();
    expect(calls.some((call) => call.path === "/api/v1/matches/me/active")).toBe(false);

    enterOnlineArena();
    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument());
    expect(calls.some((call) => call.path === "/api/v1/matches/me/active")).toBe(true);
  });
});

describe("OnlineArea recent battle discovery", () => {
  it("keeps the hub usable with a retry banner when active-match discovery fails", async () => {
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") {
        return apiError(503, "DATABASE_UNAVAILABLE", "Arena server unavailable");
      }
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      return undefined;
    });
    render(<OnlineArea session={SESSION} onSessionExpired={vi.fn()} />);

    expect(screen.getByTestId("online-hub")).toBeInTheDocument();
    expect(screen.getByTestId("quick-panel")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("active-battle-error")).toHaveTextContent(
        "Arena server unavailable",
      ),
    );
    expect(screen.getByTestId("retry-active-battle")).toBeInTheDocument();
    expect(screen.queryByTestId("recovery-failed")).not.toBeInTheDocument();
    expect(screen.queryByTestId("session-recovery")).not.toBeInTheDocument();
  });

  it("offers a recent battle on the hub instead of auto-opening it", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") {
        return { body: { status: "lobby", match: views.lobby_host } };
      }
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      return undefined;
    });
    render(<App />);
    enterOnlineArena();

    await waitFor(() => expect(screen.getByTestId("active-battle-card")).toBeInTheDocument());
    expect(screen.getByTestId("online-hub")).toBeInTheDocument();
    expect(screen.queryByTestId("lobby-screen")).not.toBeInTheDocument();
    expect(screen.queryByTestId("session-recovery")).not.toBeInTheDocument();
    expect(screen.getByTestId("active-battle-card")).toHaveTextContent("Friday Night Arena");

    // The player can choose to start fresh instead of rejoining.
    fireEvent.click(screen.getByTestId("new-battle-from-active"));
    expect(screen.getByTestId("create-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("lobby-screen")).not.toBeInTheDocument();

    // Or explicitly rejoin the discovered battle.
    fireEvent.click(screen.getByTestId("rejoin-active-battle"));
    expect(screen.getByTestId("lobby-screen")).toBeInTheDocument();
    expect(localStorage.getItem("ludo-battle-arena.active-match.v1")).toBe(views.matchId);
    expect(ws.sockets).toHaveLength(1);
  });

  it("ignores an active battle older than 30 minutes and clears its stored hint", async () => {
    const staleMatch: MatchView = {
      ...views.lobby_host,
      updated_at: "2026-12-25T11:29:00+00:00",
      server_time: "2026-12-25T12:00:00+00:00",
    };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    localStorage.setItem("ludo-battle-arena.active-match.v1", views.matchId);
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") {
        return { body: { status: "lobby", match: staleMatch } };
      }
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      return undefined;
    });
    render(<OnlineArea session={SESSION} onSessionExpired={vi.fn()} />);

    await waitFor(() =>
      expect(calls.some((call) => call.path === "/api/v1/matches/me/active")).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("active-battle-checking")).not.toBeInTheDocument(),
    );
    expect(screen.queryByTestId("active-battle-card")).not.toBeInTheDocument();
    expect(localStorage.getItem("ludo-battle-arena.active-match.v1")).toBeNull();
    expect(screen.getByTestId("quick-panel")).toBeInTheDocument();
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
    enterOnlineArena();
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
    enterOnlineArena();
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

  it("clears a stale active-match hint on entering Online Arena when the server has no active arena", async () => {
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
    enterOnlineArena();
    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument());
    await waitFor(() =>
      expect(localStorage.getItem("ludo-battle-arena.active-match.v1")).toBeNull(),
    );
    expect(screen.queryByTestId("lobby-screen")).not.toBeInTheDocument();
    expect(screen.queryByTestId("game-screen")).not.toBeInTheDocument();
    const recovery = calls.find((call) => call.path === "/api/v1/matches/me/active")!;
    expect(recovery.url).toContain(`match_id=${views.matchId}`);
  });
});
