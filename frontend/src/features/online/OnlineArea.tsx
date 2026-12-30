/* Online area controller: online hub, recent-battle discovery and match room. */

import { useCallback, useEffect, useRef, useState } from "react";
import type { MatchView, Session } from "@/types";
import OnlineHub from "./OnlineHub";
import OnlineMatchRoom from "./OnlineMatchRoom";
import {
  clearActiveMatchId,
  loadActiveMatchId,
  saveActiveMatchId,
} from "./session";
import { ApiError, matchApi } from "@/services/api";

export interface OnlineAreaProps {
  session: Session;
  onSessionExpired: () => void;
  onOpenProfile?: () => void;
}

interface ActiveMatch {
  matchId: string;
  initialMatch: MatchView | null;
}

/** Only offer a shortcut back into a battle that was active in the last 30 minutes. */
const RECENT_ACTIVE_WINDOW_MS = 30 * 60 * 1000;

function isRecentActiveMatch(match: MatchView | null | undefined): match is MatchView {
  if (!match) return false;
  if (match.status !== "LOBBY" && match.status !== "IN_PROGRESS") return false;
  const updated = Date.parse(match.updated_at ?? match.started_at ?? match.created_at ?? "");
  if (!Number.isFinite(updated)) return true;
  const serverNow = Date.parse(match.server_time ?? "");
  const now = Number.isFinite(serverNow) ? serverNow : Date.now();
  return now - updated <= RECENT_ACTIVE_WINDOW_MS;
}

export default function OnlineArea({
  session,
  onSessionExpired,
  onOpenProfile,
}: OnlineAreaProps) {
  const [active, setActive] = useState<ActiveMatch | null>(null);
  const [resumeMatch, setResumeMatch] = useState<MatchView | null>(null);
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryAttempt, setRecoveryAttempt] = useState(0);
  const [hubNotice, setHubNotice] = useState<string | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const onSessionExpiredRef = useRef(onSessionExpired);
  onSessionExpiredRef.current = onSessionExpired;

  useEffect(() => {
    // Signing out or switching accounts always drops any open room.
    setActive(null);
    setResumeMatch(null);
    setRecoveryError(null);
    setHubNotice(null);
  }, [session.playerId]);

  useEffect(() => {
    let cancelled = false;
    setRecoveryLoading(true);
    setRecoveryError(null);
    setResumeMatch(null);

    const recover = async () => {
      try {
        const hint = loadActiveMatchId();
        let result;
        if (hint) {
          try {
            result = await matchApi.recoverActive(sessionRef.current.token, hint);
          } catch (cause) {
            // A stale local hint must not prevent authenticated server discovery.
            if (!(cause instanceof ApiError) || ![403, 404].includes(cause.status)) throw cause;
            clearActiveMatchId();
          }
        }
        result ??= await matchApi.recoverActive(sessionRef.current.token);
        if (cancelled) return;
        if (isRecentActiveMatch(result.match)) {
          saveActiveMatchId(result.match.match_id);
          setResumeMatch(result.match);
        } else {
          clearActiveMatchId();
          setResumeMatch(null);
        }
      } catch (cause) {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 401) {
          onSessionExpiredRef.current();
        } else {
          setRecoveryError(
            cause instanceof Error ? cause.message : "Unable to check for a recent battle.",
          );
        }
      } finally {
        if (!cancelled) setRecoveryLoading(false);
      }
    };

    void recover();
    return () => {
      cancelled = true;
    };
  }, [session.playerId, recoveryAttempt]);

  const handleCancelled = useCallback((notice: string) => {
    clearActiveMatchId();
    setActive(null);
    setResumeMatch(null);
    setHubNotice(notice);
  }, []);

  const handleLeave = useCallback(() => {
    clearActiveMatchId();
    setActive(null);
    setResumeMatch(null);
    setRecoveryAttempt((attempt) => attempt + 1);
  }, []);

  const openMatch = useCallback((match: MatchView) => {
    setHubNotice(null);
    setResumeMatch(null);
    saveActiveMatchId(match.match_id);
    setActive({ matchId: match.match_id, initialMatch: match });
  }, []);

  if (active) {
    return (
      <OnlineMatchRoom
        key={active.matchId}
        session={session}
        matchId={active.matchId}
        initialMatch={active.initialMatch}
        onLeave={handleLeave}
        onCancelled={handleCancelled}
        onSessionExpired={() => onSessionExpiredRef.current()}
      />
    );
  }

  return (
    <OnlineHub
      session={session}
      notice={hubNotice}
      onDismissNotice={() => setHubNotice(null)}
      onOpenProfile={onOpenProfile}
      resumeMatch={resumeMatch}
      resumeLoading={recoveryLoading}
      resumeError={recoveryError}
      onRetryResume={() => {
        setRecoveryError(null);
        setRecoveryAttempt((attempt) => attempt + 1);
      }}
      onOpenMatch={openMatch}
      onSessionExpired={() => onSessionExpiredRef.current()}
    />
  );
}
