/* Session persistence, REST client error handling and the online auth gate. */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuthPanel from "@/features/online/AuthPanel";
import {
  SESSION_STORAGE_KEY,
  clearSession,
  loadSession,
  saveSession,
  sessionFromAuth,
} from "@/features/online/session";
import {
  API_BASE_URL,
  ApiError,
  api,
  authApi,
  matchApi,
  queueApi,
  websocketUrl,
} from "@/services/api";
import type { PlayerProfile, TokenResponse } from "@/types";
import { installFetch } from "./testUtils";

const TOKENS: TokenResponse = {
  access_token: "access-1",
  refresh_token: "refresh-1",
  token_type: "bearer",
  expires_in: 3600,
};

const apiGet = api.get;
const apiPost = api.post;

const PROFILE: PlayerProfile = {
  id: "player-1",
  username: "astra",
  display_name: "Astra",
  email: "astra@example.com",
  avatar_url: null,
  account_status: "ACTIVE",
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("session persistence", () => {
  it("builds a session from auth tokens and profile with display name fallbacks", () => {
    expect(sessionFromAuth(TOKENS, PROFILE)).toEqual({
      token: "access-1",
      refreshToken: "refresh-1",
      playerId: "player-1",
      username: "astra",
      displayName: "Astra",
    });
    expect(sessionFromAuth(TOKENS, { ...PROFILE, display_name: "   " }).displayName).toBe(
      "astra",
    );
    expect(sessionFromAuth(TOKENS, { ...PROFILE, display_name: null }).displayName).toBe(
      "astra",
    );
  });

  it("round-trips a session through localStorage and clears it", () => {
    expect(loadSession()).toBeNull();
    const session = sessionFromAuth(TOKENS, PROFILE);
    saveSession(session);
    expect(JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY)!)).toEqual(session);
    expect(loadSession()).toEqual(session);

    clearSession();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(loadSession()).toBeNull();
  });

  it("rejects corrupt or incomplete stored sessions", () => {
    localStorage.setItem(SESSION_STORAGE_KEY, "{not json");
    expect(loadSession()).toBeNull();

    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ username: "astra" }));
    expect(loadSession()).toBeNull();

    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: "", refreshToken: "r", playerId: "p", username: "u" }),
    );
    expect(loadSession()).toBeNull();

    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: "t", refreshToken: "r", playerId: "p", username: "u" }),
    );
    expect(loadSession()).toEqual({
      token: "t",
      refreshToken: "r",
      playerId: "p",
      username: "u",
      displayName: "u",
    });
  });
});

describe("REST api client", () => {
  it("sends JSON requests to the configured backend with auth headers", async () => {
    const { calls } = installFetch((call) => {
      if (call.path === "/api/v1/echo") return { body: { ok: true } };
      return { body: { method: call.method } };
    });

    const echo = await apiGet<{ ok: boolean }>("/api/v1/echo");
    expect(echo).toEqual({ ok: true });
    const post = await apiPost<{ method: string }>("/api/v1/thing", { a: 1 }, "tok-1");
    expect(post).toEqual({ method: "POST" });

    expect(calls[0].url).toBe(`${API_BASE_URL}/api/v1/echo`);
    expect(calls[0].method).toBe("GET");
    expect(calls[0].headers).toEqual({ Accept: "application/json" });

    expect(calls[1].url).toBe(`${API_BASE_URL}/api/v1/thing`);
    expect(calls[1].body).toEqual({ a: 1 });
    expect(calls[1].headers).toEqual({
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: "Bearer tok-1",
    });
  });

  it("returns undefined for an empty 204 response", async () => {
    installFetch(() => ({ status: 204, raw: "" }));
    await expect(matchApi.start("m1", "tok")).resolves.toBeUndefined();
  });

  it("surfaces a network failure as a NETWORK_ERROR ApiError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("connection refused");
      }),
    );
    const failure = await apiGet("/api/v1/auth/me").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
      message: "Unable to reach the arena server: connection refused",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw "not an Error";
      }),
    );
    await expect(apiGet("/api/v1/auth/me")).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
      message: "Unable to reach the arena server: Network request failed",
    });
  });

  it("parses structured, string, validation and malformed error bodies", async () => {
    const errors: unknown[] = [];
    installFetch((call) => {
      if (call.path === "/structured") {
        return {
          status: 409,
          body: { detail: { code: "STALE_STATE", message: "Stale state", details: { current: 4 } } },
        };
      }
      if (call.path === "/partial") {
        return { status: 400, body: { detail: { message: "Only a message" } } };
      }
      if (call.path === "/string") {
        return { status: 403, body: { detail: "Not allowed here" } };
      }
      if (call.path === "/validation") {
        return {
          status: 422,
          body: {
            detail: [
              { loc: ["body", "username"], msg: "Field required", type: "missing" },
              { loc: ["body", "teams", 0], msg: "Too short", type: "too_short" },
              { msg: "Plain issue", type: "value_error" },
            ],
          },
        };
      }
      if (call.path === "/raw") return { status: 500, raw: "<html>boom</html>" };
      if (call.path === "/empty-error") return { status: 502, raw: "" };
      if (call.path === "/not-object") {
        return { status: 400, body: { detail: { weird: true } } };
      }
      if (call.path === "/bad-json-success") return { raw: "not json" };
      return undefined;
    });

    for (const path of [
      "/structured",
      "/partial",
      "/string",
      "/validation",
      "/raw",
      "/empty-error",
      "/not-object",
      "/bad-json-success",
    ]) {
      errors.push(await apiGet(path).catch((error: unknown) => error));
    }

    expect(errors[0]).toBeInstanceOf(ApiError);
    expect(errors[0]).toMatchObject({
      name: "ApiError",
      status: 409,
      code: "STALE_STATE",
      message: "Stale state",
      details: { current: 4 },
    });
    expect(errors[1]).toMatchObject({
      status: 400,
      code: "REQUEST_FAILED",
      message: "Only a message",
      details: {},
    });
    expect(errors[2]).toMatchObject({
      status: 403,
      code: "REQUEST_FAILED",
      message: "Not allowed here",
    });
    expect(errors[3]).toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "username: Field required; teams.0: Too short; Plain issue",
    });
    expect(errors[4]).toMatchObject({
      status: 500,
      code: "REQUEST_FAILED",
      message: "<html>boom</html>",
    });
    expect(errors[5]).toMatchObject({
      status: 502,
      code: "REQUEST_FAILED",
      message: "Request failed (502)",
    });
    // Unknown object details fall through to the generic structured fallback.
    expect(errors[6]).toMatchObject({
      status: 400,
      code: "REQUEST_FAILED",
      message: "Request failed (400)",
    });
    expect(errors[7]).toMatchObject({
      status: 200,
      code: "BAD_RESPONSE",
      message: "Unexpected response from server",
    });
  });

  it("wraps auth, match and queue endpoints with their payload shapes", async () => {
    const { calls } = installFetch((call) => {
      if (call.path === "/api/v1/auth/register") return { body: TOKENS };
      if (call.path === "/api/v1/auth/login") return { body: TOKENS };
      if (call.path === "/api/v1/auth/me") return { body: PROFILE };
      if (call.path === "/api/v1/auth/refresh") return { body: TOKENS };
      if (call.path === "/api/v1/auth/logout") return { body: { message: "bye" } };
      if (call.path === "/api/v1/matches") return { body: { matches: [] } };
      if (call.path === "/api/v1/matches/join") return { body: { match_id: "m1" } };
      if (call.path === "/api/v1/matches/m-1/start") return { body: { match_id: "m-1" } };
      if (call.path === "/api/v1/matches/invite/ABC123") return { body: { match_id: "m1" } };
      if (call.path === "/api/v1/matches/m-1") return { body: { match_id: "m-1" } };
      if (call.path === "/api/v1/matches/m-1/events") {
        return { body: { match_id: "m-1", events: [], last_event_seq: 0, state_version: 0 } };
      }
      if (call.path === "/api/v1/matches/m-1/actions/roll") return { body: { action: "roll" } };
      if (call.path === "/api/v1/matchmaking/queue") {
        return { body: { status: call.method === "DELETE" ? "cancelled" : "waiting" } };
      }
      if (call.path === "/api/v1/matchmaking/status") {
        return { body: { status: "waiting", position: 1 } };
      }
      return undefined;
    });

    await expect(
      authApi.register({
        username: "astra",
        email: "a@example.com",
        password: "secret123",
        displayName: "Astra",
      }),
    ).resolves.toEqual(TOKENS);
    expect(calls.at(-1)).toMatchObject({
      method: "POST",
      path: "/api/v1/auth/register",
      body: {
        username: "astra",
        email: "a@example.com",
        password: "secret123",
        display_name: "Astra",
      },
    });

    await authApi.register({ username: "astra", email: "a@example.com", password: "secret123" });
    expect(calls.at(-1)!.body).toEqual({
      username: "astra",
      email: "a@example.com",
      password: "secret123",
    });

    await authApi.login("astra", "secret123");
    expect(calls.at(-1)!.body).toEqual({ username: "astra", password: "secret123" });

    await authApi.me("access-1");
    expect(calls.at(-1)).toMatchObject({
      method: "GET",
      path: "/api/v1/auth/me",
      headers: { Authorization: "Bearer access-1" },
    });

    await authApi.refresh("refresh-1");
    expect(calls.at(-1)).toMatchObject({
      method: "POST",
      path: "/api/v1/auth/refresh",
      body: { refresh_token: "refresh-1" },
    });

    await authApi.logout("refresh-1");
    expect(calls.at(-1)).toMatchObject({
      method: "POST",
      path: "/api/v1/auth/logout",
      body: { refresh_token: "refresh-1" },
    });

    await matchApi.listMine("tok");
    expect(calls.at(-1)).toMatchObject({
      method: "GET",
      path: "/api/v1/matches",
      headers: { Authorization: "Bearer tok" },
    });

    await matchApi.join("ABC123", "tok", { displayName: "Astra", teamId: "team_2" });
    expect(calls.at(-1)).toMatchObject({
      method: "POST",
      path: "/api/v1/matches/join",
      body: { invite_code: "ABC123", display_name: "Astra", team_id: "team_2" },
    });

    await matchApi.join("ABC123", "tok");
    expect(calls.at(-1)!.body).toEqual({ invite_code: "ABC123" });

    await matchApi.previewInvite("ABC123");
    expect(calls.at(-1)).toMatchObject({ method: "GET", path: "/api/v1/matches/invite/ABC123" });

    await matchApi.get("m-1", "tok");
    expect(calls.at(-1)).toMatchObject({
      method: "GET",
      path: "/api/v1/matches/m-1",
      headers: { Authorization: "Bearer tok" },
    });

    await matchApi.start("m-1", "tok");
    expect(calls.at(-1)).toMatchObject({
      method: "POST",
      path: "/api/v1/matches/m-1/start",
      body: undefined,
    });

    await matchApi.events("m-1", "tok", 7);
    expect(calls.at(-1)!.url).toBe(`${API_BASE_URL}/api/v1/matches/m-1/events?since_seq=7`);

    await matchApi.act(
      "m-1",
      "roll",
      "client-1",
      { expected_version: 3 },
      "tok",
    );
    expect(calls.at(-1)).toMatchObject({
      method: "POST",
      path: "/api/v1/matches/m-1/actions/roll",
      body: { client_action_id: "client-1", expected_version: 3 },
    });

    await queueApi.enqueue(
      {
        team_count: 3,
        friendly_fire: true,
        time_limit_seconds: 5400,
        display_name: "Astra",
      },
      "tok",
    );
    expect(calls.at(-1)).toMatchObject({
      method: "POST",
      path: "/api/v1/matchmaking/queue",
      body: {
        team_count: 3,
        friendly_fire: true,
        time_limit_seconds: 5400,
        display_name: "Astra",
      },
    });

    await queueApi.status("tok");
    expect(calls.at(-1)).toMatchObject({ method: "GET", path: "/api/v1/matchmaking/status" });

    await queueApi.cancel("tok");
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/api/v1/matchmaking/queue" });
  });

  it("builds websocket URLs from the HTTP backend base and clamps since_seq", () => {
    expect(websocketUrl("m 1", "tok/+/=", 12)).toBe(
      `${API_BASE_URL.replace(/^http/i, "ws")}/api/v1/ws/matches/m%201?token=${encodeURIComponent("tok/+/=")}&since_seq=12`,
    );
    expect(websocketUrl("m1", "tok", -5)).toContain("since_seq=0");
    expect(websocketUrl("m1", "tok", 3.9)).toContain("since_seq=3");
    expect(websocketUrl("m1", "tok")).toContain("since_seq=0");
  });
});

/* --------------------------------- Auth ---------------------------------- */

describe("AuthPanel", () => {
  it("validates required credentials before calling the backend", () => {
    const { calls } = installFetch(() => undefined);
    render(<AuthPanel onAuthenticated={vi.fn()} />);

    expect(screen.getByTestId("auth-panel")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Enter the battle hall");
    expect(screen.getByRole("tab", { name: "Sign in" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Create account" })).toHaveAttribute(
      "aria-selected",
      "false",
    );

    fireEvent.click(screen.getByRole("button", { name: "Enter the arena" }));
    expect(screen.getByTestId("auth-error")).toHaveTextContent(
      "Enter your username and password.",
    );

    fireEvent.click(screen.getByRole("tab", { name: "Create account" }));
    expect(screen.getByRole("tab", { name: "Create account" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Display name (optional)")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "astra" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account & enter" }));
    expect(screen.getByTestId("auth-error")).toHaveTextContent(
      "Enter an email address to create your account.",
    );
    expect(calls).toHaveLength(0);
  });

  it("signs in with username and password, then loads the profile", async () => {
    const onAuthenticated = vi.fn();
    const { calls } = installFetch((call) => {
      if (call.path === "/api/v1/auth/login" && call.method === "POST") return { body: TOKENS };
      if (call.path === "/api/v1/auth/me" && call.method === "GET") return { body: PROFILE };
      return undefined;
    });
    render(<AuthPanel onAuthenticated={onAuthenticated} />);

    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "  astra  " } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Enter the arena" }));

    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith(TOKENS, PROFILE));
    expect(calls.map((call) => [call.method, call.path])).toEqual([
      ["POST", "/api/v1/auth/login"],
      ["GET", "/api/v1/auth/me"],
    ]);
    expect(calls[0].body).toEqual({ username: "astra", password: "secret123" });
    expect(calls[1].headers.Authorization).toBe("Bearer access-1");
  });

  it("creates an account with all fields and optional display name handling", async () => {
    const onAuthenticated = vi.fn();
    const { calls } = installFetch((call) => {
      if (call.path === "/api/v1/auth/register") return { body: TOKENS };
      if (call.path === "/api/v1/auth/me") return { body: PROFILE };
      return undefined;
    });
    render(<AuthPanel onAuthenticated={onAuthenticated} />);

    fireEvent.click(screen.getByRole("tab", { name: "Create account" }));
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "astra" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " a@example.com " } });
    fireEvent.change(screen.getByLabelText("Display name (optional)"), {
      target: { value: " Astra " },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account & enter" }));

    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith(TOKENS, PROFILE));
    expect(calls[0].body).toEqual({
      username: "astra",
      email: "a@example.com",
      password: "secret123",
      display_name: "Astra",
    });
  });

  it("shows server errors and network fallbacks, then recovers", async () => {
    let mode: "error" | "network" | "ok" = "error";
    let attempts = 0;
    const onAuthenticated = vi.fn();
    installFetch((call) => {
      if (call.path === "/api/v1/auth/login") {
        attempts += 1;
        if (mode === "error") {
          return {
            status: 401,
            body: { detail: { code: "INVALID_CREDENTIALS", message: "Wrong username or password", details: {} } },
          };
        }
        return { body: TOKENS };
      }
      if (call.path === "/api/v1/auth/me") return { body: PROFILE };
      return undefined;
    });
    render(<AuthPanel onAuthenticated={onAuthenticated} />);
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "astra" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "bad-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Enter the arena" }));

    await waitFor(() =>
      expect(screen.getByTestId("auth-error")).toHaveTextContent("Wrong username or password"),
    );

    mode = "ok";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Enter the arena" }));
    await waitFor(() =>
      expect(screen.getByTestId("auth-error")).toHaveTextContent(
        "Unable to reach the arena server: offline",
      ),
    );

    // A transport layer that throws a raw Error uses the friendly connection copy.
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      status: 200,
      text: async () => {
        throw new Error("body stream failed");
      },
    }));
    fireEvent.click(screen.getByRole("button", { name: "Enter the arena" }));
    await waitFor(() =>
      expect(screen.getByTestId("auth-error")).toHaveTextContent(
        "Unable to reach the arena server. Is the backend running?",
      ),
    );
    expect(attempts).toBe(1);
    expect(onAuthenticated).not.toHaveBeenCalled();

    // Switching tabs clears the error; a fresh login succeeds.
    fireEvent.click(screen.getByRole("tab", { name: "Create account" }));
    expect(screen.queryByTestId("auth-error")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Sign in" }));
    mode = "ok";
    installFetch((call) => {
      if (call.path === "/api/v1/auth/login") return { body: TOKENS };
      if (call.path === "/api/v1/auth/me") return { body: PROFILE };
      return undefined;
    });
    fireEvent.click(screen.getByRole("button", { name: "Enter the arena" }));
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalled());
  });
});
