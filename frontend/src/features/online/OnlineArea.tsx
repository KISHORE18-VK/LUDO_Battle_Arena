/* Online area controller: authentication gate and active match routing. */

import { useCallback, useEffect, useRef, useState } from "react";
import type { MatchView, PlayerProfile, Session, TokenResponse } from "@/types";
import AuthPanel from "./AuthPanel";
import OnlineHub from "./OnlineHub";
import OnlineMatchRoom from "./OnlineMatchRoom";
import { clearActiveMatchId, clearSession, loadActiveMatchId, saveActiveMatchId, saveSession, sessionFromAuth } from "./session";
import { ApiError, matchApi } from "@/services/api";

export interface OnlineAreaProps {
  session: Session | null;
  onSessionChange: (session: Session | null) => void;
}

interface ActiveMatch {
  matchId: string;
  initialMatch: MatchView | null;
}

export default function OnlineArea({ session, onSessionChange }: OnlineAreaProps) {
  const [active, setActive] = useState<ActiveMatch | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryAttempt, setRecoveryAttempt] = useState(0);
  const [hubNotice, setHubNotice] = useState<string | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const sessionPlayerId = session?.playerId ?? null;
  const handleExpired = useCallback(() => {
    clearSession();
    onSessionChange(null);
  }, [onSessionChange]);
  const handleCancelled = useCallback((notice: string) => {
    clearActiveMatchId();
    setActive(null);
    setHubNotice(notice);
  }, []);

  useEffect(() => {
    // Signing out or switching accounts always drops any open room. Silent token
    // rotation keeps the same player id, so it must not kick the player out.
    setActive(null);
    setRecoveryError(null);
    setHubNotice(null);
    const current = sessionRef.current;
    if (!current) {
      setRecovering(false);
      return;
    }
    let cancelled = false;
    setRecovering(true);
    const recover = async () => {
      try {
        const hint = loadActiveMatchId();
        let result;
        if (hint) {
          try {
            result = await matchApi.recoverActive(current.token, hint);
          } catch (cause) {
            // A stale local hint must not prevent authenticated server discovery.
            if (!(cause instanceof ApiError) || ![403, 404].includes(cause.status)) throw cause;
            clearActiveMatchId();
          }
        }
        result ??= await matchApi.recoverActive(sessionRef.current?.token ?? current.token);
        if (cancelled) return;
        if (result.match) {
          saveActiveMatchId(result.match.match_id);
          setActive({ matchId: result.match.match_id, initialMatch: result.match });
        } else {
          clearActiveMatchId();
        }
      } catch (cause) {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 401) {
          handleExpired();
        } else {
          setRecoveryError(cause instanceof Error ? cause.message : "Unable to restore your battle.");
        }
      } finally {
        if (!cancelled) setRecovering(false);
      }
    };
    void recover();
    return () => { cancelled = true; };
  }, [sessionPlayerId, recoveryAttempt, handleExpired]);

  const handleAuthenticated = (tokens: TokenResponse, profile: PlayerProfile) => {
    const next = sessionFromAuth(tokens, profile);
    if (profile.avatar_url) next.avatarUrl = profile.avatar_url;
    saveSession(next);
    onSessionChange(next);
  };

  const handleProfileUpdated = useCallback(
    (profile: PlayerProfile) => {
      const current = sessionRef.current;
      if (!current) return;
      const next: Session = {
        ...current,
        displayName: profile.display_name?.trim() || profile.username,
        avatarUrl: profile.avatar_url,
      };
      saveSession(next);
      onSessionChange(next);
    },
    [onSessionChange],
  );

  if (!session) {
    return <AuthPanel onAuthenticated={handleAuthenticated} />;
  }

  if (active) {
    return (
      <OnlineMatchRoom
        key={active.matchId}
        session={session}
        matchId={active.matchId}
        initialMatch={active.initialMatch}
        onLeave={() => { clearActiveMatchId(); setActive(null); }}
        onCancelled={handleCancelled}
        onSessionExpired={handleExpired}
      />
    );
  }

  if (recovering) {
    return <div className="screen" data-testid="session-recovery"><div className="panel empty-panel"><div className="spinner" aria-hidden="true" /><h2>Restoring your battle...</h2><p className="muted">Checking your latest arena state with the server.</p></div></div>;
  }

  if (recoveryError) {
    return (
      <div className="screen" data-testid="recovery-failed">
        <div className="panel empty-panel">
          <h2>Unable to restore your battle</h2>
          <p className="muted">{recoveryError}</p>
          <div className="button-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                setRecoveryError(null);
                setRecovering(true);
                setRecoveryAttempt((attempt) => attempt + 1);
              }}
            >
              Try again
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setRecoveryError(null);
                setHubNotice(
                  "Your last battle could not be checked. Room creation still requires a reachable arena server.",
                );
              }}
            >
              Continue to room setup
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <OnlineHub
      session={session}
      notice={hubNotice}
      onDismissNotice={() => setHubNotice(null)}
      onProfileUpdated={handleProfileUpdated}
      onOpenMatch={(match) => {
        setHubNotice(null);
        saveActiveMatchId(match.match_id);
        setActive({ matchId: match.match_id, initialMatch: match });
      }}
      onSessionExpired={handleExpired}
    />
  );
}
