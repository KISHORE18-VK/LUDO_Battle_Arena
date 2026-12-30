/* Typed API service layer for the FastAPI backend.

All gameplay actions travel either over REST (fallback) or WebSocket; payloads
are validated server-side and nothing in this module invents authoritative
gameplay state. Error bodies shaped as ``{"detail": {"code", "message",
"details"}}`` are surfaced as :class:`ApiError`.
*/

import type {
  ActionResponse,
  ApiErrorPayload,
  AvatarUploadResponse,
  CreateMatchInput,
  InvitePreview,
  LeaderboardEntry,
  MatchView,
  MoveRoute,
  PlayerProfile,
  PublicPlayerProfile,
  PublicPlayerStats,
  QueueStatus,
  SessionInfo,
  TokenResponse,
} from "@/types";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ?? ""
).replace(/\/+$/, "");
export const API_PREFIX = "/api/v1";

/** Resolve server-relative media URLs (e.g. avatar paths) against the API base. */
export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${API_BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(message: string, status = 0, code = "NETWORK_ERROR", details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type HttpMethod = "GET" | "POST" | "PUT" | "DELETE";

interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  token?: string;
  /** Internal: skip a second automatic refresh attempt. */
  skipRefresh?: boolean;
}

/* -------------------- session refresh coordination -------------------- */

export interface SessionRefreshHooks {
  /** Current persisted access token, if any. */
  currentAccessToken: () => string | null;
  /** Refresh token matching the failed access token, if still current. */
  getRefreshToken: (failedAccessToken: string) => string | null;
  /** Persist rotated tokens after a successful refresh. */
  applyTokens: (tokens: TokenResponse, failedAccessToken: string) => void;
  /** Called once when refresh fails or is revoked. */
  onRefreshFailed: (failedAccessToken: string) => void;
}

let sessionRefreshHooks: SessionRefreshHooks | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function configureSessionRefresh(hooks: SessionRefreshHooks | null): void {
  sessionRefreshHooks = hooks;
  refreshInFlight = null;
}

/** Endpoints that establish/end credentials must never trigger a refresh loop. */
function refreshAllowedForPath(path: string): boolean {
  const bare = path.split("?")[0];
  return !(
    bare === `${API_PREFIX}/auth/register` ||
    bare === `${API_PREFIX}/auth/login` ||
    bare === `${API_PREFIX}/auth/refresh` ||
    bare === `${API_PREFIX}/auth/logout` ||
    bare === `${API_PREFIX}/auth/logout-all`
  );
}

/** True when a refresh token is available for the failed access token. */
export function canRefreshAccessToken(failedToken: string): boolean {
  const hooks = sessionRefreshHooks;
  if (!hooks || !failedToken) return false;
  const current = hooks.currentAccessToken();
  if (current && current !== failedToken) return true;
  return Boolean(hooks.getRefreshToken(failedToken));
}

/**
 * Single-flight refresh: concurrent callers share one refresh request, and
 * callers whose old token was already rotated retry with the current token.
 */
export function refreshAccessToken(failedToken: string): Promise<string | null> {
  const hooks = sessionRefreshHooks;
  if (!hooks) return Promise.resolve(null);
  if (refreshInFlight) return refreshInFlight;
  const current = hooks.currentAccessToken();
  if (current && current !== failedToken) return Promise.resolve(current);
  const refreshToken = hooks.getRefreshToken(failedToken);
  if (!refreshToken) return Promise.resolve(null);

  const run = (async () => {
    try {
      const tokens = await request<TokenResponse>(`${API_PREFIX}/auth/refresh`, {
        method: "POST",
        body: { refresh_token: refreshToken },
        skipRefresh: true,
      });
      if (!tokens || typeof tokens.access_token !== "string") {
        throw new ApiError("Invalid refresh response", 502, "BAD_RESPONSE");
      }
      // Only apply if the session has not changed to another account meanwhile.
      hooks.applyTokens(tokens, failedToken);
      return tokens.access_token;
    } catch {
      hooks.onRefreshFailed(failedToken);
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  refreshInFlight = run;
  return run;
}

function parseErrorBody(raw: string, status: number): ApiError {
  let payload: unknown;
  try {
    payload = raw ? JSON.parse(raw) : null;
  } catch {
    payload = null;
  }
  const detail = (payload as { detail?: unknown } | null)?.detail;
  if (Array.isArray(detail)) {
    // FastAPI validation errors: [{loc, msg, type}]
    const message = detail
      .map((item) => {
        if (item && typeof item === "object" && "msg" in item) {
          const record = item as { loc?: unknown[]; msg?: string };
          const where = Array.isArray(record.loc)
            ? record.loc.filter((part) => part !== "body").join(".")
            : "";
          return where ? `${where}: ${record.msg}` : record.msg;
        }
        return String(item);
      })
      .join("; ");
    return new ApiError(message || "Validation failed", status, "VALIDATION_ERROR");
  }
  if (detail && typeof detail === "object") {
    const structured = detail as Partial<ApiErrorPayload>;
    return new ApiError(
      typeof structured.message === "string" ? structured.message : `Request failed (${status})`,
      status,
      typeof structured.code === "string" ? structured.code : "REQUEST_FAILED",
      structured.details && typeof structured.details === "object" ? structured.details : {},
    );
  }
  if (typeof detail === "string") {
    return new ApiError(detail, status, "REQUEST_FAILED");
  }
  return new ApiError(raw || `Request failed (${status})`, status, "REQUEST_FAILED");
}

async function sendRequest(
  path: string,
  method: HttpMethod,
  body: unknown,
  token: string | undefined,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Network request failed";
    throw new ApiError(`Unable to reach the arena server: ${message}`, 0, "NETWORK_ERROR");
  }
}

async function request<T>(
  path: string,
  { method = "GET", body, token, skipRefresh = false }: RequestOptions = {},
): Promise<T> {
  let activeToken = token;
  let response = await sendRequest(path, method, body, activeToken);

  if (
    response.status === 401 &&
    activeToken &&
    !skipRefresh &&
    refreshAllowedForPath(path) &&
    canRefreshAccessToken(activeToken)
  ) {
    // Drain the failed response body before retrying so connections are reused.
    try {
      await response.text();
    } catch {
      // ignore body read failures on the discarded 401 response
    }
    const refreshed = await refreshAccessToken(activeToken);
    if (refreshed) {
      activeToken = refreshed;
      response = await sendRequest(path, method, body, activeToken);
    }
  }

  const raw = await response.text();
  if (!response.ok) {
    throw parseErrorBody(raw, response.status);
  }
  if (response.status === 204 || !raw) {
    return undefined as T;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new ApiError("Unexpected response from server", response.status, "BAD_RESPONSE");
  }
}

export const api = {
  get: <T = unknown>(path: string, token?: string) => request<T>(path, { method: "GET", token }),
  post: <T = unknown>(path: string, body?: unknown, token?: string) =>
    request<T>(path, { method: "POST", body, token }),
  put: <T = unknown>(path: string, body?: unknown, token?: string) =>
    request<T>(path, { method: "PUT", body, token }),
  delete: <T = unknown>(path: string, token?: string) => request<T>(path, { method: "DELETE", token }),
};

/* ------------------------------- auth ---------------------------------- */

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
  displayName?: string;
}

export const authApi = {
  register(input: RegisterInput): Promise<TokenResponse> {
    return api.post<TokenResponse>(`${API_PREFIX}/auth/register`, {
      username: input.username,
      email: input.email,
      password: input.password,
      ...(input.displayName ? { display_name: input.displayName } : {}),
    });
  },
  login(username: string, password: string): Promise<TokenResponse> {
    return api.post<TokenResponse>(`${API_PREFIX}/auth/login`, { username, password });
  },
  me(token: string): Promise<PlayerProfile> {
    return api.get<PlayerProfile>(`${API_PREFIX}/auth/me`, token);
  },
  refresh(refreshToken: string): Promise<TokenResponse> {
    return api.post<TokenResponse>(`${API_PREFIX}/auth/refresh`, { refresh_token: refreshToken });
  },
  logout(refreshToken: string): Promise<{ message: string }> {
    return api.post<{ message: string }>(`${API_PREFIX}/auth/logout`, { refresh_token: refreshToken });
  },
  logoutAll(token: string): Promise<{ message: string }> {
    return api.post<{ message: string }>(`${API_PREFIX}/auth/logout-all`, undefined, token);
  },
  sessions(token: string): Promise<SessionInfo[]> {
    return api.get<SessionInfo[]>(`${API_PREFIX}/auth/sessions`, token);
  },
  revokeSession(sessionId: string, token: string): Promise<{ message: string }> {
    return api.delete<{ message: string }>(
      `${API_PREFIX}/auth/sessions/${encodeURIComponent(sessionId)}`,
      token,
    );
  },
  updateProfile(
    token: string,
    input: { displayName?: string | null; avatarUrl?: string | null },
  ): Promise<PlayerProfile> {
    return api.put<PlayerProfile>(
      `${API_PREFIX}/auth/me`,
      {
        ...(input.displayName !== undefined ? { display_name: input.displayName } : {}),
        ...(input.avatarUrl !== undefined ? { avatar_url: input.avatarUrl } : {}),
      },
      token,
    );
  },
};

/* ------------------------------- players ------------------------------- */

export const playerApi = {
  get(playerId: string): Promise<PublicPlayerProfile> {
    return api.get<PublicPlayerProfile>(`${API_PREFIX}/players/${encodeURIComponent(playerId)}`);
  },
  stats(playerId: string): Promise<PublicPlayerStats> {
    return api.get<PublicPlayerStats>(
      `${API_PREFIX}/players/${encodeURIComponent(playerId)}/stats`,
    );
  },
  leaderboard(limit = 50): Promise<{ entries: LeaderboardEntry[]; limit: number }> {
    return api.get<{ entries: LeaderboardEntry[]; limit: number }>(
      `${API_PREFIX}/leaderboard?limit=${Math.max(1, Math.min(100, Math.floor(limit)))}`,
    );
  },
  uploadAvatar(dataUrlOrBase64: string, token: string): Promise<AvatarUploadResponse> {
    return api.post<AvatarUploadResponse>(
      `${API_PREFIX}/players/me/avatar`,
      { data_base64: dataUrlOrBase64 },
      token,
    );
  },
  deleteAvatar(token: string): Promise<AvatarUploadResponse> {
    return api.delete<AvatarUploadResponse>(`${API_PREFIX}/players/me/avatar`, token);
  },
  avatarUrl(playerId: string): string {
    return `${API_BASE_URL}${API_PREFIX}/players/${encodeURIComponent(playerId)}/avatar`;
  },
};

/* ------------------------------ matches -------------------------------- */

export type ActionName = "roll" | "move" | "skip" | "abandon" | "terminate";

export interface ActionRequestFields {
  expected_version?: number;
  token_index?: number;
  route?: MoveRoute;
  team_id?: string;
  reason?: "ADMIN";
}

export const matchApi = {
  createRoom(input: CreateMatchInput, token: string): Promise<MatchView> {
    return api.post<MatchView>(`${API_PREFIX}/matches`, input, token);
  },
  join(code: string, token: string, options: { displayName?: string; teamId?: string; seat?: number } = {}): Promise<MatchView> {
    return api.post<MatchView>(
      `${API_PREFIX}/matches/join`,
      {
        invite_code: code,
        ...(options.displayName ? { display_name: options.displayName } : {}),
        ...(options.teamId ? { team_id: options.teamId } : {}),
        ...(options.seat !== undefined ? { seat: options.seat } : {}),
      },
      token,
    );
  },
  previewInvite(code: string): Promise<InvitePreview> {
    return api.get<InvitePreview>(`${API_PREFIX}/matches/invite/${encodeURIComponent(code)}`);
  },
  listMine(token: string): Promise<{ matches: MatchView[] }> {
    return api.get<{ matches: MatchView[] }>(`${API_PREFIX}/matches`, token);
  },
  recoverActive(token: string, matchId?: string): Promise<{ match: MatchView | null }> {
    const query = matchId ? `?match_id=${encodeURIComponent(matchId)}` : "";
    return api.get<{ match: MatchView | null }>(`${API_PREFIX}/matches/me/active${query}`, token);
  },
  get(matchId: string, token: string): Promise<MatchView> {
    return api.get<MatchView>(`${API_PREFIX}/matches/${encodeURIComponent(matchId)}`, token);
  },
  start(matchId: string, token: string): Promise<MatchView> {
    return api.post<MatchView>(`${API_PREFIX}/matches/${encodeURIComponent(matchId)}/start`, undefined, token);
  },
  addBot(
    matchId: string,
    token: string,
    options: { teamId?: string; seat?: number; displayName?: string } = {},
  ): Promise<MatchView> {
    return api.post<MatchView>(
      `${API_PREFIX}/matches/${encodeURIComponent(matchId)}/bots`,
      {
        ...(options.teamId ? { team_id: options.teamId } : {}),
        ...(options.seat !== undefined ? { seat: options.seat } : {}),
        ...(options.displayName ? { display_name: options.displayName } : {}),
      },
      token,
    );
  },
  cancel(matchId: string, token: string, reason?: string): Promise<MatchView> {
    const trimmed = reason?.trim();
    return api.post<MatchView>(
      `${API_PREFIX}/matches/${encodeURIComponent(matchId)}/cancel`,
      trimmed ? { reason: trimmed } : undefined,
      token,
    );
  },
  events(matchId: string, token: string, sinceSeq = 0) {
    return api.get<{ match_id: string; events: unknown[]; last_event_seq: number; state_version: number }>(
      `${API_PREFIX}/matches/${encodeURIComponent(matchId)}/events?since_seq=${sinceSeq}`,
      token,
    );
  },
  act(
    matchId: string,
    action: ActionName,
    clientActionId: string,
    fields: ActionRequestFields,
    token: string,
  ): Promise<ActionResponse> {
    return api.post<ActionResponse>(
      `${API_PREFIX}/matches/${encodeURIComponent(matchId)}/actions/${action}`,
      { client_action_id: clientActionId, ...fields },
      token,
    );
  },
};

/* ---------------------------- matchmaking ------------------------------ */

export interface EnqueueInput {
  team_count: number;
  friendly_fire: boolean;
  time_limit_seconds: number;
  display_name?: string;
}

export const queueApi = {
  enqueue(input: EnqueueInput, token: string): Promise<QueueStatus> {
    return api.post<QueueStatus>(`${API_PREFIX}/matchmaking/queue`, input, token);
  },
  status(token: string): Promise<QueueStatus> {
    return api.get<QueueStatus>(`${API_PREFIX}/matchmaking/status`, token);
  },
  cancel(token: string): Promise<QueueStatus> {
    return api.delete<QueueStatus>(`${API_PREFIX}/matchmaking/queue`, token);
  },
};

export function websocketUrl(matchId: string, token: string, sinceSeq = 0): string {
  const base = API_BASE_URL.replace(/^http/i, "ws");
  return `${base}${API_PREFIX}/ws/matches/${encodeURIComponent(matchId)}?token=${encodeURIComponent(
    token,
  )}&since_seq=${Math.max(0, Math.floor(sinceSeq))}`;
}
