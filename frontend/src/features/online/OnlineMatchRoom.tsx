/* Live match room for private lobbies and in-progress/completed battles. */

import type { ActionRequestFields } from "@/services/api";
import type { LegalMove, MatchView, Session } from "@/types";
import GameScreen from "@/features/game/GameScreen";
import LobbyView from "./LobbyView";
import { useMatchChannel } from "./useMatchChannel";

export interface OnlineMatchRoomProps {
  session: Session;
  matchId: string;
  initialMatch?: MatchView | null;
  onLeave: () => void;
  onSessionExpired: () => void;
}

export default function OnlineMatchRoom({
  session,
  matchId,
  initialMatch = null,
  onLeave,
  onSessionExpired,
}: OnlineMatchRoomProps) {
  const channel = useMatchChannel({
    matchId,
    token: session.token,
    initialMatch,
    onSessionExpired,
  });
  const { match, events, connection, loading, submitting, error, notice, dismissError, sendAction, startMatch, resync, refresh } = channel;

  if (!match && loading) {
    return (
      <div className="screen" data-testid="match-loading">
        <div className="panel empty-panel">
          <div className="spinner" aria-hidden="true" />
          <h2>Entering the arena…</h2>
          <p className="muted">Loading the battle state from the server.</p>
        </div>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="screen" data-testid="match-unavailable">
        <div className="panel empty-panel">
          <h2>The arena is out of reach</h2>
          <p className="muted">{error ?? "This battle could not be loaded."}</p>
          <div className="button-row">
            <button type="button" className="btn btn--primary" onClick={() => void refresh()}>
              Try again
            </button>
            <button type="button" className="btn btn--ghost" onClick={onLeave}>
              Back to hub
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (match.status === "LOBBY") {
    return (
      <LobbyView
        match={match}
        viewerPlayerId={session.playerId}
        connection={connection}
        submitting={submitting}
        error={error}
        notice={notice}
        onDismissError={dismissError}
        onStart={() => void startMatch()}
        onLeave={onLeave}
      />
    );
  }

  const state = match.state;
  const act = (action: Parameters<typeof sendAction>[0], fields: ActionRequestFields = {}) => {
    void sendAction(action, fields);
  };

  const handleRoll = () => {
    if (!state) return;
    act("roll", { expected_version: state.version });
  };

  const handleMove = (move: LegalMove) => {
    if (!state) return;
    act("move", {
      expected_version: state.version,
      token_index: move.token_index,
      route: move.route,
    });
  };

  const handleSkip = () => {
    if (!state) return;
    act("skip", { expected_version: state.version });
  };

  const handleAbandon = () => {
    if (!state) return;
    const viewerTeam = state.teams.find((team) =>
      team.players.some((player) => player.id === session.playerId),
    );
    if (!viewerTeam) return;
    act("abandon", { expected_version: state.version, team_id: viewerTeam.id });
  };

  const handleTerminate = () => {
    if (!state) return;
    act("terminate", { expected_version: state.version, reason: "ADMIN" });
  };

  return (
    <GameScreen
      match={match}
      events={events}
      viewerPlayerId={session.playerId}
      canAct
      connection={connection}
      submitting={submitting}
      error={error}
      notice={notice}
      onDismissError={dismissError}
      onRoll={handleRoll}
      onMove={handleMove}
      onSkip={handleSkip}
      onAbandon={handleAbandon}
      onTerminate={handleTerminate}
      onLeave={onLeave}
      onResync={resync}
      leaveLabel="Back to hub"
    />
  );
}
