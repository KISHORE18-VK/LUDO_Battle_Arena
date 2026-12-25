/* Online area controller: authentication gate and active match routing. */

import { useCallback, useEffect, useState } from "react";
import type { MatchView, PlayerProfile, Session, TokenResponse } from "@/types";
import AuthPanel from "./AuthPanel";
import OnlineHub from "./OnlineHub";
import OnlineMatchRoom from "./OnlineMatchRoom";
import { clearSession, saveSession, sessionFromAuth } from "./session";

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
  const sessionToken = session?.token ?? null;

  useEffect(() => {
    // Signing out or switching accounts always drops any open room.
    setActive(null);
  }, [sessionToken]);

  const handleAuthenticated = (tokens: TokenResponse, profile: PlayerProfile) => {
    const next = sessionFromAuth(tokens, profile);
    saveSession(next);
    onSessionChange(next);
  };

  const handleExpired = useCallback(() => {
    clearSession();
    onSessionChange(null);
  }, [onSessionChange]);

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
        onLeave={() => setActive(null)}
        onSessionExpired={handleExpired}
      />
    );
  }

  return (
    <OnlineHub
      session={session}
      onOpenMatch={(match) => setActive({ matchId: match.match_id, initialMatch: match })}
      onSessionExpired={handleExpired}
    />
  );
}
