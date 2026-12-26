/* Browser persistence for the authenticated player session. */

import type { PlayerProfile, Session, TokenResponse } from "@/types";

export const SESSION_STORAGE_KEY = "ludo-battle-arena.session.v1";
export const ACTIVE_MATCH_STORAGE_KEY = "ludo-battle-arena.active-match.v1";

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
    return {
      token: parsed.token,
      refreshToken: parsed.refreshToken,
      playerId: parsed.playerId,
      username: parsed.username,
      displayName:
        typeof parsed.displayName === "string" && parsed.displayName.trim()
          ? parsed.displayName
          : parsed.username,
    };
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
