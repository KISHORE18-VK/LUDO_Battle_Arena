/* Browser persistence for the authenticated player session, including
 * cross-component refresh notifications and the single-flight API refresh hook. */

import {
  configureSessionRefresh,
  refreshAccessToken,
} from "@/services/api";
import type { PlayerProfile, Session, TokenResponse } from "@/types";

export const SESSION_STORAGE_KEY = "ludo-battle-arena.session.v1";
export const ACTIVE_MATCH_STORAGE_KEY = "ludo-battle-arena.active-match.v1";

type SessionListener = (session: Session | null) => void;
const sessionListeners = new Set<SessionListener>();

/** Subscribe to token refreshes / forced session clearing. Returns unsubscribe. */
export function subscribeSession(listener: SessionListener): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

function notifySession(session: Session | null): void {
  for (const listener of Array.from(sessionListeners)) {
    try {
      listener(session);
    } catch {
      // A listener failure must never break auth/session persistence.
    }
  }
}

export function loadActiveMatchId(): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(ACTIVE_MATCH_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveActiveMatchId(matchId: string): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(ACTIVE_MATCH_STORAGE_KEY, matchId);
  } catch {
    // Server-side discovery still recovers the match when storage is unavailable.
  }
}

export function clearActiveMatchId(): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(ACTIVE_MATCH_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function sessionFromAuth(tokens: TokenResponse, profile: PlayerProfile): Session {
  return {
    token: tokens.access_token,
    refreshToken: tokens.refresh_token,
    playerId: profile.id,
    username: profile.username,
    displayName: profile.display_name?.trim() || profile.username,
  };
}

export function loadSession(): Session | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session> | null;
    if (
      !parsed ||
      typeof parsed.token !== "string" ||
      typeof parsed.refreshToken !== "string" ||
      typeof parsed.playerId !== "string" ||
      typeof parsed.username !== "string" ||
      !parsed.token ||
      !parsed.playerId
    ) {
      return null;
    }
    const session: Session = {
      token: parsed.token,
      refreshToken: parsed.refreshToken,
      playerId: parsed.playerId,
      username: parsed.username,
      displayName:
        typeof parsed.displayName === "string" && parsed.displayName.trim()
          ? parsed.displayName
          : parsed.username,
    };
    if (typeof parsed.avatarUrl === "string" && parsed.avatarUrl) {
      session.avatarUrl = parsed.avatarUrl;
    }
    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage may be unavailable (private mode); the session still lives in memory.
  }
}

export function clearSession(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
  clearActiveMatchId();
}

/* ----------------------- automatic token refresh ------------------------ */

configureSessionRefresh({
  currentAccessToken() {
    return loadSession()?.token ?? null;
  },
  getRefreshToken(failedAccessToken) {
    const current = loadSession();
    if (!current || current.token !== failedAccessToken) return null;
    return current.refreshToken || null;
  },
  applyTokens(tokens, failedAccessToken) {
    const current = loadSession();
    if (!current || current.token !== failedAccessToken) return;
    const next: Session = {
      ...current,
      token: tokens.access_token,
      refreshToken: tokens.refresh_token || current.refreshToken,
    };
    saveSession(next);
    notifySession(next);
  },
  onRefreshFailed(failedAccessToken) {
    const current = loadSession();
    if (current && current.token === failedAccessToken) {
      clearSession();
      notifySession(null);
    }
  },
});

/** True when a persisted session can attempt a token refresh synchronously. */
export function canRefreshSession(): boolean {
  const current = loadSession();
  return Boolean(current?.refreshToken);
}

/** Refresh the persisted session's access token (single-flight). */
export function refreshSessionAccessToken(): Promise<string | null> {
  const current = loadSession();
  if (!current) return Promise.resolve(null);
  return refreshAccessToken(current.token);
}
