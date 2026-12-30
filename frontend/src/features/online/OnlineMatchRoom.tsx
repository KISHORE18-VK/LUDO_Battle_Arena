/* Live match room for private lobbies and in-progress/completed battles. */

import { useEffect, useMemo } from "react";
import type { ActionRequestFields } from "@/services/api";
import type { LegalMove, MatchView, Session } from "@/types";
import GameScreen from "@/features/game/GameScreen";
import LobbyView from "./LobbyView";
import VoiceChatControl from "./VoiceChatControl";
import { useMatchChannel } from "./useMatchChannel";
import { useVoiceChat } from "./useVoiceChat";

export interface OnlineMatchRoomProps {
  session: Session;
  matchId: string;
  initialMatch?: MatchView | null;
  onLeave: () => void;
  onSessionExpired: () => void;
  onCancelled?: (notice: string) => void;
}

export function cancellationNotice(cancellationReason?: string | null): string {
  const reason = cancellationReason?.trim();
  return reason
    ? `Online Arena cancelled by the host: ${reason}. You are back in the Online Arena lobby.`
    : "Online Arena cancelled by the host. You are back in the Online Arena lobby.";
}

export default function OnlineMatchRoom({
  session,
  matchId,
  initialMatch = null,
  onLeave,
  onSessionExpired,
  onCancelled,
}: OnlineMatchRoomProps) {
  const channel = useMatchChannel({
    matchId,
    token: session.token,
    initialMatch,
    onSessionExpired,
  });
  const { match, events, connection, loading, submitting, error, notice, dismissError, sendAction, startMatch, addBot, cancelMatch, resync, refresh, sendVoiceSignal, subscribeVoiceSignals } = channel;

  const participantNames = useMemo(() => {
    const names: Record<string, string> = {};
    for (const player of match?.players ?? []) {
      names[player.player_id] = player.display_name || "Player";
    }
    for (const team of match?.teams ?? []) {
      for (const player of team.players ?? []) {
        if (!names[player.id]) names[player.id] = player.display_name || "Player";
      }
    }
    return names;
  }, [match?.players, match?.teams]);
  const botIds = useMemo(() => {
    const ids = new Set<string>();
    for (const player of match?.players ?? []) {
      if (player.is_bot) ids.add(player.player_id);
    }
    for (const team of match?.teams ?? []) {
      for (const player of team.players ?? []) {
        if (player.is_bot) ids.add(player.id);
      }
    }
    return ids;
  }, [match?.players, match?.teams]);
  const participantIds = useMemo(
    () => Object.keys(participantNames).filter((playerId) => !botIds.has(playerId)),
    [participantNames, botIds],
  );
  const voice = useVoiceChat({
    matchId: match?.match_id ?? matchId,
    viewerPlayerId: session.playerId,
    participantIds,
    connection,
    sendSignal: sendVoiceSignal,
    subscribeSignals: subscribeVoiceSignals,
  });
  const stopVoice = voice.stop;
  const hasOtherPlayers = participantIds.some((playerId) => playerId !== session.playerId);
  const voiceControl = match ? (
    <VoiceChatControl
      voice={voice}
      participantNames={participantNames}
      hasOtherPlayers={hasOtherPlayers}
    />
  ) : null;

  const matchStatus = match?.status;
  const cancellationReason = match?.cancellation_reason ?? null;
  useEffect(() => {
    if (matchStatus !== "CANCELLED" || !onCancelled) return;
    onCancelled(cancellationNotice(cancellationReason));
  }, [matchStatus, cancellationReason, onCancelled]);
  useEffect(() => {
    if (matchStatus === "CANCELLED") stopVoice();
  }, [matchStatus, stopVoice]);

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

  if (match.status === "CANCELLED") {
    return (
      <div className="screen" data-testid="match-cancelled">
        <div className="panel empty-panel">
          <h2>Online Arena cancelled</h2>
          <p className="muted">
            {match.cancellation_reason
              ? `Reason: ${match.cancellation_reason}`
              : "The host cancelled this waiting arena."}
          </p>
          <button type="button" className="btn btn--primary" onClick={onLeave}>
            Back to Online Arena lobby
          </button>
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
        headerExtra={voiceControl}
        onDismissError={dismissError}
        onStart={() => void startMatch()}
        onAddBot={(options) => addBot(options)}
        onCancel={(reason) => cancelMatch(reason)}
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
      headerExtra={voiceControl}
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
