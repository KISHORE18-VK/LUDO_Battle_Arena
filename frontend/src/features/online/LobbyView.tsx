/* Private room lobby: invite code, live seat list, host start control. */

import { useState } from "react";
import type { MatchView } from "@/types";
import type { ConnectionStatus } from "@/services/realtime";
import { houseById, formatMinutes, statusLabel } from "@/game/format";

export interface LobbyViewProps {
  match: MatchView;
  viewerPlayerId: string;
  connection?: ConnectionStatus;
  submitting?: boolean;
  error?: string | null;
  notice?: string | null;
  onStart: () => void;
  onLeave: () => void;
  onDismissError?: () => void;
}

const CONNECTION_LABEL: Record<ConnectionStatus, string> = {
  idle: "Idle",
  connecting: "Connecting…",
  open: "Live",
  reconnecting: "Reconnecting…",
  closed: "Disconnected",
};

export default function LobbyView({
  match,
  viewerPlayerId,
  connection,
  submitting = false,
  error,
  notice,
  onStart,
  onLeave,
  onDismissError,
}: LobbyViewProps) {
  const [copied, setCopied] = useState(false);
  const isHost = match.host_player_id === viewerPlayerId;
  const populatedTeams = match.teams.filter((team) =>
    (team.seats ?? []).some((seat) => seat.filled),
  );
  const filledSeats = match.teams.reduce(
    (total, team) => total + (team.seats ?? []).filter((seat) => seat.filled).length,
    0,
  );
  const totalSeats = match.teams.reduce((total, team) => total + (team.seats ?? []).length, 0);
  const canStart = isHost && populatedTeams.length >= 2 && !submitting;

  const copyCode = async () => {
    if (!match.invite_code) return;
    try {
      await navigator.clipboard.writeText(match.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="screen lobby-screen" data-testid="lobby-screen">
      <header className="screen-header">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onLeave}>
          ← Leave lobby
        </button>
        <div className="screen-header__main">
          <p className="eyebrow">{statusLabel(match.status)}</p>
          <h2>{match.name}</h2>
          <div className="chip-row">
            <span className="chip">Private room</span>
            {match.friendly_fire && <span className="chip chip--danger">Friendly Fire</span>}
            <span className="chip chip--muted">{formatMinutes(match.time_limit_seconds)} limit</span>
            <span className="chip chip--muted">
              {filledSeats}/{totalSeats} seats filled
            </span>
          </div>
        </div>
        <div className="game-header__aside">
          {connection && (
            <span
              className={`connection-pill connection-pill--${connection}`}
              data-testid="connection-status"
              data-status={connection}
            >
              <i aria-hidden="true" />
              {CONNECTION_LABEL[connection]}
            </span>
          )}
        </div>
      </header>

      {match.invite_code && (
        <section className="panel invite-card" aria-label="Invite code">
          <div>
            <p className="eyebrow">Invite code</p>
            <p className="invite-card__code" data-testid="invite-code">
              {match.invite_code}
            </p>
            <p className="muted small">
              Friends open <strong>Online Arena → Join with code</strong> and enter this code.
              Up to 12 players across 2–6 houses can join.
            </p>
          </div>
          <button type="button" className="btn btn--ghost" onClick={copyCode} data-testid="copy-code">
            {copied ? "Copied!" : "Copy code"}
          </button>
        </section>
      )}

      {notice && (
        <div className="banner banner--info" role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className="banner banner--error" role="alert" data-testid="lobby-error">
          <span>{error}</span>
          {onDismissError && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={onDismissError}>
              Dismiss
            </button>
          )}
        </div>
      )}

      <section className="lobby-teams" aria-label="Houses and seats">
        {match.teams.map((team) => {
          const house = houseById(team.house_id);
          const seats = team.seats ?? [];
          const teamFilled = seats.filter((seat) => seat.filled).length;
          return (
            <article
              key={team.id}
              className={`panel lobby-team ${teamFilled > 0 ? "lobby-team--filled" : "lobby-team--empty"}`}
              style={{ ["--house-colour" as string]: team.colour_hex }}
              data-testid="lobby-team"
              data-team-id={team.id}
            >
              <header>
                <span className="team-emblem" style={{ background: team.colour_hex }}>
                  {house.name.slice(0, 1)}
                </span>
                <div>
                  <h3 style={{ color: team.colour_hex }}>{team.name}</h3>
                  <p className="muted small">
                    {team.house_name} · {team.colour}
                  </p>
                </div>
                <span className="pill">{teamFilled}/{seats.length || 1} seated</span>
              </header>
              <ul className="seat-list">
                {seats.map((seat) => (
                  <li
                    key={seat.seat}
                    className={seat.filled ? "seat seat--filled" : "seat seat--open"}
                    data-testid="lobby-seat"
                    data-filled={seat.filled ? "true" : "false"}
                  >
                    <span className="seat__icon" aria-hidden="true">
                      {seat.filled ? "◆" : "◇"}
                    </span>
                    <span className="seat__name">
                      {seat.filled ? (
                        <>
                          {seat.display_name ?? seat.player_id ?? "Player"}
                          {seat.player_id === match.host_player_id && (
                            <span className="badge badge--gold">host</span>
                          )}
                          {seat.player_id === viewerPlayerId && <span className="badge">you</span>}
                        </>
                      ) : (
                        "Open seat — waiting for a challenger"
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </section>

      <section className="panel lobby-actions">
        {isHost ? (
          <>
            <div>
              <p className="eyebrow">Host controls</p>
              <p className="muted small">
                {populatedTeams.length < 2
                  ? "At least two houses need a seated player before the battle can begin. Share the invite code to fill them."
                  : "Houses without seated players are dropped when the battle starts. Each player controls their house's four shared tokens."}
              </p>
            </div>
            <button
              type="button"
              className="btn btn--primary btn--lg"
              onClick={onStart}
              disabled={!canStart}
              data-testid="start-match"
            >
              {submitting ? "Starting…" : "Start battle"}
            </button>
          </>
        ) : (
          <div>
            <p className="eyebrow">Waiting for the host</p>
            <p className="muted small">
              The battle begins as soon as the host starts it. You can keep this lobby open — it
              updates live.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
