/* Typed API service layer for the FastAPI backend.

All gameplay actions travel either over REST (fallback) or WebSocket; payloads
are validated server-side and nothing in this module invents authoritative
gameplay state. Error bodies shaped as ``{"detail": {"code", "message",
"details"}}`` are surfaced as :class:`ApiError`.
*/

import type {
  ActionResponse,
  ApiErrorPayload,
  CreateMatchInput,
  InvitePreview,
  MatchView,
  MoveRoute,
  PlayerProfile,
  QueueStatus,
  TokenResponse,
} from "@/types";

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

export const API_BASE_URL = normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL ?? "");
const configuredWsBase = normalizeBaseUrl(import.meta.env.VITE_WS_BASE_URL ?? "");

if (import.meta.env.PROD && (!API_BASE_URL || !configuredWsBase)) {
  throw new Error("Production API configuration is missing VITE_API_BASE_URL or VITE_WS_BASE_URL");
}
if (import.meta.env.PROD && (!API_BASE_URL.startsWith("https://") || !configuredWsBase.startsWith("wss://"))) {
  throw new Error("Production API URLs must use HTTPS and WSS");
}

export const WS_BASE_URL = configuredWsBase
  ? configuredWsBase.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:")
  : API_BASE_URL.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
export const API_PREFIX = "/api/v1";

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

async function request<T>(path: string, { method = "GET", body, token }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Network request failed";
    throw new ApiError(`Unable to reach the arena server: ${message}`, 0, "NETWORK_ERROR");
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
  recoverActive(token: string, matchId?: string): Promise<{ status: string; match?: MatchView }> {
    const hint = matchId ? `?match_id=${encodeURIComponent(matchId)}` : "";
    return api.get<{ status: string; match?: MatchView }>(`${API_PREFIX}/matches/me/active${hint}`, token);
  },
  createRoom(input: CreateMatchInput, token: string): Promise<MatchView> {
    return api.post<MatchView>(`${API_PREFIX}/matches`, input, token);
  },
  join(code: string, token: string, options: { displayName?: string; teamId?: string } = {}): Promise<MatchView> {
    return api.post<MatchView>(
      `${API_PREFIX}/matches/join`,
      {
        invite_code: code,
        ...(options.displayName ? { display_name: options.displayName } : {}),
        ...(options.teamId ? { team_id: options.teamId } : {}),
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
  get(matchId: string, token: string): Promise<MatchView> {
    return api.get<MatchView>(`${API_PREFIX}/matches/${encodeURIComponent(matchId)}`, token);
  },
  start(matchId: string, token: string): Promise<MatchView> {
    return api.post<MatchView>(`${API_PREFIX}/matches/${encodeURIComponent(matchId)}/start`, undefined, token);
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
  const base = WS_BASE_URL || `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}`;
  return `${base}${API_PREFIX}/ws/matches/${encodeURIComponent(matchId)}?token=${encodeURIComponent(
    token,
  )}&since_seq=${Math.max(0, Math.floor(sinceSeq))}`;
}
