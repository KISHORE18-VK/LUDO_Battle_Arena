/* Phase 4 frontend hardening: single-flight token refresh, realtime auth
 * recovery, lifecycle UX (abandoned/eliminated/countdowns) and the account
 * panel (profile, avatar, session management). */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GameScreen from "@/features/game/GameScreen";
import { useMatchChannel } from "@/features/online/useMatchChannel";
import OnlineMatchRoom from "@/features/online/OnlineMatchRoom";
import OnlineHub from "@/features/online/OnlineHub";
import {
  clearSession,
  loadSession,
  saveSession,
  subscribeSession,
} from "@/features/online/session";
import { api, API_BASE_URL, resolveMediaUrl } from "@/services/api";
import type { MatchView, PlayerProfile, Session, SessionInfo, TokenResponse } from "@/types";
import fixture from "./fixtures/backendViews.json";
import {
  apiError,
  installFetch,
  installWebSocket,
  type FetchCall,
} from "./testUtils";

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
  matchId: string;
  lobby_host: MatchView;
  started: MatchView;
}

const views = fixture as unknown as FixtureShape;
const BASE_MS = Date.parse("2026-12-28T12:00:00.000Z");
const BASE_ISO = new Date(BASE_MS).toISOString();

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const SESSION: Session = {
  token: "old-access",
  refreshToken: "refresh-1",
  playerId: "player-host",
  username: "astra",
  displayName: "Astra",
};

function seedSession(overrides: Partial<Session> = {}): Session {
  const session = { ...SESSION, ...overrides };
  saveSession(session);
  return session;
}

let ws: ReturnType<typeof installWebSocket> | null = null;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  ws?.restore();
  ws = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  clearSession();
  localStorage.clear();
});

/* ------------------------- API token refresh ---------------------------- */

describe("API session refresh", () => {
  it("refreshes once for concurrent 401s and retries both requests with the new token", async () => {
    seedSession();
    let refreshCount = 0;
    const { calls } = installFetch((call) => {
      if (call.method === "POST" && call.path === "/api/v1/auth/refresh") {
        refreshCount += 1;
        return {
          body: {
            access_token: "new-access",
            refresh_token: "refresh-2",
            token_type: "bearer",
            expires_in: 3600,
          } satisfies TokenResponse,
        };
      }
      if (call.path === "/api/v1/matches") {
        if (call.headers.Authorization === "Bearer new-access") return { body: { matches: [] } };
        return apiError(401, "TOKEN_EXPIRED", "Token expired");
      }
      return undefined;
    });
    const notified: Array<Session | null> = [];
    const unsubscribe = subscribeSession((session) => notified.push(session));

    const [a, b] = await Promise.all([
      api.get<{ matches: unknown[] }>("/api/v1/matches", "old-access"),
      api.get<{ matches: unknown[] }>("/api/v1/matches", "old-access"),
    ]);
    unsubscribe();
    expect(a).toEqual({ matches: [] });
    expect(b).toEqual({ matches: [] });
    expect(refreshCount).toBe(1);
    expect(loadSession()).toMatchObject({
      token: "new-access",
      refreshToken: "refresh-2",
    });
    expect(notified.at(-1)).toMatchObject({ token: "new-access" });
    expect(
      calls.filter((call) => call.path === "/api/v1/matches").map((call) => call.headers.Authorization),
    ).toEqual([
      "Bearer old-access",
      "Bearer old-access",
      "Bearer new-access",
      "Bearer new-access",
    ]);
  });

  it("clears the persisted session when refresh fails, and never refreshes auth endpoints", async () => {
    seedSession();
    const { calls } = installFetch((call) => {
      if (call.method === "POST" && call.path === "/api/v1/auth/refresh") {
        return apiError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token");
      }
      if (call.path === "/api/v1/matches") {
        return apiError(401, "TOKEN_EXPIRED", "Token expired");
      }
      if (call.method === "POST" && call.path === "/api/v1/auth/login") {
        return apiError(401, "INVALID_CREDENTIALS", "Invalid credentials");
      }
      return undefined;
    });
    await expect(api.get("/api/v1/matches", "old-access")).rejects.toMatchObject({
      status: 401,
      code: "TOKEN_EXPIRED",
    });
    expect(loadSession()).toBeNull();
    expect(calls.map((call) => call.path)).toEqual([
      "/api/v1/matches",
      "/api/v1/auth/refresh",
    ]);

    // Auth endpoints themselves never loop through refresh even with a 401.
    seedSession();
    const before = calls.length;
    await expect(
      api.post("/api/v1/auth/login", { username: "a", password: "b" }),
    ).rejects.toMatchObject({ status: 401 });
    expect(calls.length).toBe(before + 1);
    expect(calls.at(-1)?.path).toBe("/api/v1/auth/login");
  });

  it("resolves server-relative media URLs against the API base", () => {
    expect(resolveMediaUrl("/api/v1/players/p1/avatar?v=2")).toBe(
      `${API_BASE_URL}/api/v1/players/p1/avatar?v=2`,
    );
    expect(resolveMediaUrl("https://cdn.example.com/a.png")).toBe("https://cdn.example.com/a.png");
    expect(resolveMediaUrl("data:image/png;base64,abc")).toBe("data:image/png;base64,abc");
    expect(resolveMediaUrl(null)).toBeNull();
  });
});

/* ----------------------- realtime auth recovery ------------------------- */

function ChannelHarness({
  onSessionExpired,
}: {
  onSessionExpired: () => void;
}) {
  const channel = useMatchChannel({
    matchId: views.matchId,
    token: SESSION.token,
    initialMatch: views.started,
    onSessionExpired,
  });
  return <div data-testid="connection">{channel.connection}</div>;
}

describe("realtime session recovery", () => {
  it("refreshes on SESSION_EXPIRED and reconnects with the rotated token", async () => {
    ws = installWebSocket();
    seedSession();
    const { calls } = installFetch((call) => {
      if (call.method === "POST" && call.path === "/api/v1/auth/refresh") {
        return {
          body: {
            access_token: "fresh-access",
            refresh_token: "refresh-2",
            token_type: "bearer",
            expires_in: 3600,
          },
        };
      }
      return undefined;
    });
    const onSessionExpired = vi.fn();
    render(<ChannelHarness onSessionExpired={onSessionExpired} />);
    expect(ws.sockets).toHaveLength(1);
    expect(ws.sockets[0].url).toContain(`token=${SESSION.token}`);

    await act(async () => {
      ws!.sockets[0].open();
    });
    await act(async () => {
      ws!.sockets[0].emit({
        type: "error",
        payload: { code: "SESSION_EXPIRED", message: "Token expired", details: {} },
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => expect(ws!.sockets).toHaveLength(2));
    expect(calls.some((call) => call.path === "/api/v1/auth/refresh")).toBe(true);
    expect(loadSession()).toMatchObject({ token: "fresh-access", refreshToken: "refresh-2" });
    expect(ws!.sockets[1].url).toContain("token=fresh-access");
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it("expires the session when no refresh token exists", async () => {
    ws = installWebSocket();
    const onSessionExpired = vi.fn();
    render(<ChannelHarness onSessionExpired={onSessionExpired} />);
    await act(async () => {
      ws!.sockets[0].open();
      ws!.sockets[0].emit({
        type: "error",
        payload: { code: "AUTH_EXPIRED", message: "Token expired", details: {} },
      });
    });
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
  });
});

/* -------------------------- GameScreen Phase 4 -------------------------- */

function baseGameProps(match: MatchView, viewer = "player-host") {
  return {
    match,
    events: [],
    viewerPlayerId: viewer,
    canAct: true,
    onRoll: vi.fn(),
    onMove: vi.fn(),
    onSkip: vi.fn(),
    onAbandon: vi.fn(),
    onTerminate: vi.fn(),
    onLeave: vi.fn(),
  };
}

describe("GameScreen Phase 4 states", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(BASE_MS);
  });

  it("renders a no-contest abandoned result without winner or placements", () => {
    const match = clone(views.started);
    match.status = "ABANDONED";
    match.termination_reason = "ALL_OFFLINE";
    match.finished_at = BASE_ISO;
    match.state = {
      ...match.state!,
      status: "ABANDONED",
      phase: "MATCH_COMPLETE",
      termination_reason: "ALL_OFFLINE",
      placements: [],
    };
    const props = baseGameProps(match);
    render(<GameScreen {...props} />);
    expect(screen.getByTestId("abandoned-card")).toHaveTextContent("No contest");
    expect(screen.getByTestId("abandoned-card")).toHaveTextContent(
      "No ranked stats were recorded",
    );
    expect(screen.queryByTestId("result-card")).not.toBeInTheDocument();
    expect(screen.queryByTestId("roll-button")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /Leave arena/ })[0]);
    expect(props.onLeave).toHaveBeenCalled();
  });

  it("turns an eliminated player into a spectator with actions disabled", () => {
    const match = clone(views.started);
    const viewer = "player-host";
    const team = match.state!.teams[0];
    team.is_eliminated = true;
    team.players = team.players.map((player) => ({
      ...player,
      eliminated: true,
      elimination_reason: "OFFLINE_ELIMINATION",
    }));
    match.state!.eliminated_player_ids = [viewer];
    match.state!.current_player_id = viewer;
    match.state!.current_team_id = team.id;
    match.state!.phase = "AWAITING_ROLL";
    match.is_spectator = true;
    const props = baseGameProps(match, viewer);
    render(<GameScreen {...props} />);
    expect(screen.getByTestId("spectator-banner")).toHaveTextContent(
      "You were eliminated and are now spectating",
    );
    expect(screen.getByTestId("turn-waiting-hint")).toHaveTextContent("You are eliminated");
    const roll = screen.getByTestId("roll-button");
    expect(roll).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Abandon my team" })).not.toBeInTheDocument();
    const row = screen
      .getAllByTestId("standing-row")
      .find((element) => element.getAttribute("data-team-id") === team.id)!;
    expect(row).toHaveTextContent("eliminated");
    expect(row).toHaveTextContent("(out)");
  });

  it("shows reconnect/elimination, max-lifetime and no-progress countdowns", () => {
    const match = clone(views.started);
    match.server_time = BASE_ISO;
    const opponent = match.state!.teams[1].players[0].id;
    match.presence = {
      ...match.presence,
      [opponent]: {
        online: false,
        offline_since: new Date(BASE_MS - 1_000).toISOString(),
        reconnect_deadline: new Date(BASE_MS + 45_000).toISOString(),
      },
    };
    match.elimination_deadlines = {
      [opponent]: new Date(BASE_MS + 180_000).toISOString(),
    };
    match.max_match_end_at = new Date(BASE_MS + 600_000).toISOString();
    match.no_progress_deadline_at = new Date(BASE_MS + 90_000).toISOString();
    render(<GameScreen {...baseGameProps(match)} />);
    const offline = screen.getByTestId("offline-banner");
    expect(offline).toHaveTextContent("auto-skip in 45s");
    expect(offline).toHaveTextContent("Elimination in 180s unless they return.");
    expect(screen.getByTestId("max-lifetime-countdown")).toHaveTextContent("Match ends in 600s");
    expect(screen.getByTestId("no-progress-countdown")).toHaveTextContent(
      "No-progress end in 90s",
    );
  });
});

/* ----------------------------- LobbyView -------------------------------- */

describe("LobbyView waiting expiry", () => {
  it("renders the server-relative waiting-room expiry countdown", async () => {
    ws = installWebSocket();
    vi.useFakeTimers();
    vi.setSystemTime(BASE_MS);
    const match = clone(views.lobby_host);
    match.server_time = BASE_ISO;
    match.waiting_expires_at = new Date(BASE_MS + 600_000).toISOString();
    render(
      <OnlineMatchRoom
        session={SESSION}
        matchId={match.match_id}
        initialMatch={match}
        onLeave={vi.fn()}
        onSessionExpired={vi.fn()}
      />,
    );
    expect(screen.getByTestId("waiting-expiry")).toHaveTextContent("Room expires in 10:00");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId("waiting-expiry")).toHaveTextContent("Room expires in 09:59");
  });
});

/* ------------------------------ Account UI ------------------------------ */

const PROFILE: PlayerProfile = {
  id: SESSION.playerId,
  username: "astra",
  display_name: "Astra",
  email: "astra@example.com",
  avatar_url: "/api/v1/players/player-host/avatar?v=1",
  account_status: "ACTIVE",
  match_stats: { games_played: 4, wins: 3, losses: 1 },
  win_stats: { total_wins: 3, win_percentage: 75 },
  ranking: 2,
};

const SESSIONS: SessionInfo[] = [
  {
    session_id: "session-current-123456",
    created_at: BASE_ISO,
    last_used_at: BASE_ISO,
    expires_at: "2027-01-01T00:00:00.000Z",
    revoked_at: null,
    revoke_reason: null,
    active: true,
    current: true,
  },
  {
    session_id: "session-other-987654",
    created_at: BASE_ISO,
    last_used_at: BASE_ISO,
    expires_at: "2027-01-01T00:00:00.000Z",
    revoked_at: null,
    revoke_reason: null,
    active: true,
    current: false,
  },
];

function renderHub(overrides: Partial<React.ComponentProps<typeof OnlineHub>> = {}) {
  const onOpenMatch = vi.fn();
  const onSessionExpired = vi.fn();
  const onProfileUpdated = vi.fn();
  render(
    <OnlineHub
      session={SESSION}
      onOpenMatch={onOpenMatch}
      onSessionExpired={onSessionExpired}
      onProfileUpdated={onProfileUpdated}
      {...overrides}
    />,
  );
  return { onOpenMatch, onSessionExpired, onProfileUpdated };
}

function hubFetch(call: FetchCall): ReturnType<Parameters<typeof installFetch>[0]> {
  if (call.method === "GET" && call.path === "/api/v1/matches") return { body: { matches: [] } };
  if (call.method === "GET" && call.path === "/api/v1/auth/me") return { body: PROFILE };
  if (call.method === "GET" && call.path === "/api/v1/auth/sessions") return { body: SESSIONS };
  if (call.method === "PUT" && call.path === "/api/v1/auth/me") {
    const body = (call.body ?? {}) as { display_name?: string };
    return { body: { ...PROFILE, display_name: body.display_name ?? PROFILE.display_name } };
  }
  if (call.method === "POST" && call.path === "/api/v1/players/me/avatar") {
    return { body: { player_id: PROFILE.id, avatar_url: "/api/v1/players/player-host/avatar?v=2" } };
  }
  if (call.method === "DELETE" && call.path === "/api/v1/players/me/avatar") {
    return { body: { player_id: PROFILE.id, avatar_url: null } };
  }
  if (call.method === "POST" && call.path === "/api/v1/auth/logout-all") {
    return { body: { message: "Logged out from all sessions" } };
  }
  if (call.method === "DELETE" && call.path.startsWith("/api/v1/auth/sessions/")) {
    return { body: { message: "Session revoked" } };
  }
  return undefined;
}

describe("OnlineHub account and security panel", () => {
  it("opens on demand and shows profile stats, avatar and sessions", async () => {
    const { calls } = installFetch(hubFetch);
    renderHub();
    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument());
    expect(screen.queryByTestId("account-panel")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("account-toggle"));
    await waitFor(() => expect(screen.getByTestId("account-stats")).toBeInTheDocument());
    expect(screen.getByTestId("account-stats")).toHaveTextContent("Ranked games");
    expect(screen.getByTestId("account-stats")).toHaveTextContent("75.0%");
    expect(screen.getAllByTestId("session-row")).toHaveLength(2);
    expect(screen.getAllByTestId("session-row")[0]).toHaveTextContent("this device");
    const avatar = screen.getByTestId("account-panel").querySelector("img");
    expect(avatar?.getAttribute("src")).toBe(`${API_BASE_URL}/api/v1/players/player-host/avatar?v=1`);
    expect(calls.some((call) => call.method === "GET" && call.path === "/api/v1/auth/sessions")).toBe(
      true,
    );
  });

  it("updates the display name and notifies the shell", async () => {
    const { calls } = installFetch(hubFetch);
    const { onProfileUpdated } = renderHub();
    fireEvent.click(screen.getByTestId("account-toggle"));
    await waitFor(() => expect(screen.getByTestId("display-name-input")).toHaveValue("Astra"));
    fireEvent.change(screen.getByTestId("display-name-input"), {
      target: { value: "Astra Prime" },
    });
    fireEvent.click(screen.getByTestId("save-display-name"));
    await waitFor(() => expect(screen.getByTestId("account-notice")).toHaveTextContent(
      "Display name updated.",
    ));
    const put = calls.find((call) => call.method === "PUT" && call.path === "/api/v1/auth/me");
    expect(put?.body).toEqual({ display_name: "Astra Prime" });
    expect(onProfileUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ display_name: "Astra Prime" }),
    );
  });

  it("validates avatar type client-side and uploads a valid image", async () => {
    const { calls } = installFetch(hubFetch);
    const { onProfileUpdated } = renderHub();
    fireEvent.click(screen.getByTestId("account-toggle"));
    await waitFor(() => expect(screen.getByTestId("account-panel")).toBeInTheDocument());

    const input = screen.getByTestId("avatar-input") as HTMLInputElement;
    const bad = new File(["plain"], "notes.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [bad] } });
    await waitFor(() =>
      expect(screen.getByTestId("account-error")).toHaveTextContent(
        "Choose a PNG, JPEG or WebP image.",
      ),
    );
    expect(calls.some((call) => call.path === "/api/v1/players/me/avatar")).toBe(false);

    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "avatar.png", {
      type: "image/png",
    });
    fireEvent.change(input, { target: { files: [png] } });
    await waitFor(() =>
      expect(screen.getByTestId("account-notice")).toHaveTextContent("Avatar updated."),
    );
    const upload = calls.find(
      (call) => call.method === "POST" && call.path === "/api/v1/players/me/avatar",
    );
    expect((upload?.body as { data_base64: string }).data_base64).toMatch(
      /^data:image\/png;base64,/,
    );
    expect(onProfileUpdated).toHaveBeenCalled();
    expect(screen.getByTestId("remove-avatar")).toBeInTheDocument();
  });

  it("revokes another session and signs out everywhere after confirmation", async () => {
    const { calls } = installFetch(hubFetch);
    const { onSessionExpired } = renderHub();
    fireEvent.click(screen.getByTestId("account-toggle"));
    await waitFor(() => expect(screen.getAllByTestId("session-row")).toHaveLength(2));

    fireEvent.click(screen.getAllByTestId("revoke-session")[1]);
    await waitFor(() => expect(screen.getByTestId("account-notice")).toHaveTextContent(
      "Session revoked.",
    ));
    const revoke = calls.find(
      (call) => call.method === "DELETE" && call.path.startsWith("/api/v1/auth/sessions/"),
    );
    expect(revoke).toBeTruthy();
    expect(screen.getAllByTestId("session-row")[1]).toHaveTextContent("revoked");
    expect(onSessionExpired).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("logout-all"));
    expect(calls.some((call) => call.path === "/api/v1/auth/logout-all")).toBe(false);
    expect(screen.getByText(/Sign out of every device/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("confirm-logout-all"));
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    expect(calls.some((call) => call.path === "/api/v1/auth/logout-all")).toBe(true);
  });

  it("surfaces account load errors without crashing the hub", async () => {
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") return { body: { matches: [] } };
      if (call.path === "/api/v1/auth/me") return apiError(503, "UNAVAILABLE", "Profile offline");
      if (call.path === "/api/v1/auth/sessions") return { body: [] };
      return undefined;
    });
    renderHub();
    fireEvent.click(screen.getByTestId("account-toggle"));
    await waitFor(() =>
      expect(screen.getByTestId("account-error")).toHaveTextContent("Profile offline"),
    );
    expect(screen.getByTestId("online-hub")).toBeInTheDocument();
  });
});
