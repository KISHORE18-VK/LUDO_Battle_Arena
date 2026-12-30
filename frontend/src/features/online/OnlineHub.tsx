/* Online hub: public matchmaking queue, private room creation, invite-code
 * joining and a list of the player's recent battles. */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { ApiError, matchApi, queueApi } from "@/services/api";
import type {
  CreateMatchInput,
  HouseId,
  InvitePreview,
  MatchView,
  QueueCriteria,
  QueueStatus,
  Session,
} from "@/types";
import { BALANCED_HOUSES, HOUSES } from "@/game/board";
import { formatMinutes, houseById, statusLabel } from "@/game/format";

export interface OnlineHubProps {
  session: Session;
  onOpenMatch: (match: MatchView) => void;
  onSessionExpired: () => void;
  onOpenProfile?: () => void;
  /** Recent active battle discovered on entering the Online Arena, if any. */
  resumeMatch?: MatchView | null;
  resumeLoading?: boolean;
  resumeError?: string | null;
  onRetryResume?: () => void;
  notice?: string | null;
  onDismissNotice?: () => void;
}

type HubTab = "quick" | "create" | "join";

interface QueueUiState {
  status: "idle" | "waiting" | "matched" | "cancelled";
  position?: number;
  queue_size?: number;
  criteria?: QueueCriteria;
}

interface RoomDraft {
  house: HouseId;
  players: 1 | 2;
}

function makeRoomDrafts(count: number, previous: RoomDraft[] = []): RoomDraft[] {
  const balanced = BALANCED_HOUSES[count] ?? BALANCED_HOUSES[2];
  return balanced.map((house, index) => ({
    house,
    players: previous[index]?.players ?? 1,
  }));
}

function teamHasPlayer(team: MatchView["teams"][number]): boolean {
  return (team.seats ?? []).some((seat) => seat.filled) || team.players.length > 0;
}

export default function OnlineHub({
  session,
  onOpenMatch,
  onSessionExpired,
  onOpenProfile,
  resumeMatch = null,
  resumeLoading = false,
  resumeError = null,
  onRetryResume,
  notice,
  onDismissNotice,
}: OnlineHubProps) {
  const [tab, setTab] = useState<HubTab>("quick");
  const [recent, setRecent] = useState<MatchView[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState<string | null>(null);

  const onOpenMatchRef = useRef(onOpenMatch);
  onOpenMatchRef.current = onOpenMatch;
  const onSessionExpiredRef = useRef(onSessionExpired);
  onSessionExpiredRef.current = onSessionExpired;

  const handleApiError = useCallback((cause: unknown, fallback: string): string => {
    if (cause instanceof ApiError) {
      if (cause.status === 401) {
        onSessionExpiredRef.current();
        return "Your session expired. Sign in again.";
      }
      return cause.message;
    }
    return fallback;
  }, []);

  const loadRecent = useCallback(async () => {
    setRecentLoading(true);
    setRecentError(null);
    try {
      const response = await matchApi.listMine(session.token);
      setRecent(Array.isArray(response?.matches) ? response.matches : []);
    } catch (cause) {
      setRecentError(handleApiError(cause, "Unable to load your battles."));
    } finally {
      setRecentLoading(false);
    }
  }, [session.token, handleApiError]);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  /* ------------------------------ quick match ----------------------------- */
  const [quickTeamCount, setQuickTeamCount] = useState(2);
  const [quickFriendly, setQuickFriendly] = useState(false);
  const [queue, setQueue] = useState<QueueUiState>({ status: "idle" });
  const [queueError, setQueueError] = useState<string | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);

  const applyQueueStatus = useCallback(
    (response: QueueStatus): boolean => {
      if (response.status === "matched" && response.match) {
        setQueue({ status: "idle" });
        onOpenMatchRef.current(response.match);
        return true;
      }
      if (response.status === "waiting") {
        setQueue({
          status: "waiting",
          position: response.position,
          queue_size: response.queue_size,
          criteria: response.criteria,
        });
        return false;
      }
      setQueue({ status: "idle" });
      return false;
    },
    [],
  );

  const handleFindMatch = async (event: FormEvent) => {
    event.preventDefault();
    if (queueBusy || queue.status === "waiting") return;
    setQueueBusy(true);
    setQueueError(null);
    try {
      const response = await queueApi.enqueue(
        {
          team_count: quickTeamCount,
          friendly_fire: quickFriendly,
          time_limit_seconds: 0,
          display_name: session.displayName,
        },
        session.token,
      );
      applyQueueStatus(response);
    } catch (cause) {
      setQueueError(handleApiError(cause, "Unable to join matchmaking."));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleCancelQueue = async () => {
    setQueueError(null);
    try {
      await queueApi.cancel(session.token);
      setQueue({ status: "idle" });
    } catch (cause) {
      setQueueError(handleApiError(cause, "Unable to cancel the search."));
    }
  };

  useEffect(() => {
    if (queue.status !== "waiting") return undefined;
    let stopped = false;
    const poll = async () => {
      try {
        const response = await queueApi.status(session.token);
        if (stopped) return;
        if (response.status === "matched" && response.match) {
          setQueue({ status: "idle" });
          onOpenMatchRef.current(response.match);
        } else if (response.status === "waiting") {
          setQueue({
            status: "waiting",
            position: response.position,
            queue_size: response.queue_size,
            criteria: response.criteria,
          });
        } else {
          setQueue({ status: "idle" });
        }
      } catch (cause) {
        if (stopped) return;
        if (cause instanceof ApiError && cause.status === 401) {
          onSessionExpiredRef.current();
          return;
        }
        if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
          setQueueError(cause.message);
          setQueue({ status: "idle" });
          return;
        }
        // Transient failure: keep polling and inform the player.
        setQueueError(
          cause instanceof ApiError ? cause.message : "Connection wobble while searching — retrying…",
        );
      }
    };
    const handle = setInterval(() => {
      void poll();
    }, 1500);
    return () => {
      stopped = true;
      clearInterval(handle);
    };
  }, [queue.status, session.token]);

  /* ----------------------------- create room ------------------------------ */
  const [roomName, setRoomName] = useState("");
  const [roomCount, setRoomCount] = useState(2);
  const [roomDrafts, setRoomDrafts] = useState<RoomDraft[]>(() => makeRoomDrafts(2));
  const [roomFriendly, setRoomFriendly] = useState(false);
  const [roomFillAi, setRoomFillAi] = useState(false);
  const [roomAssignmentMode, setRoomAssignmentMode] = useState<"MANUAL" | "RANDOM">("MANUAL");
  const [roomBusy, setRoomBusy] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  const changeRoomCount = (count: number) => {
    setRoomCount(count);
    setRoomDrafts((previous) => makeRoomDrafts(count, previous));
  };

  const updateRoomDraft = (index: number, patch: Partial<RoomDraft>) => {
    setRoomDrafts((previous) =>
      previous.map((draft, candidate) => (candidate === index ? { ...draft, ...patch } : draft)),
    );
  };

  const handleCreateRoom = async (event: FormEvent) => {
    event.preventDefault();
    if (roomBusy) return;
    const houses = roomDrafts.map((draft) => draft.house);
    if (roomAssignmentMode === "MANUAL" && new Set(houses).size !== houses.length) {
      setRoomError("Each team must use a different house.");
      return;
    }
    setRoomBusy(true);
    setRoomError(null);
    const payload: CreateMatchInput = {
      ...(roomName.trim() ? { name: roomName.trim() } : {}),
      friendly_fire: roomFriendly,
      time_limit_seconds: 0,
      assignment_mode: roomAssignmentMode,
      host_display_name: session.displayName,
      teams: roomDrafts.map((draft, teamIndex) => ({
        ...(roomAssignmentMode === "MANUAL" ? { house: draft.house } : {}),
        // The host is auto-seated into the first open seat on the server, so
        // keep team 1 seat 1 open for them and mark every other seat as AI
        // when "fill with AI" is enabled (solo houses or duo teammates).
        players: Array.from({ length: draft.players }, (_, seat) =>
          roomFillAi && !(teamIndex === 0 && seat === 0)
            ? { is_bot: true }
            : {},
        ),
      })),
    };
    try {
      const created = await matchApi.createRoom(payload, session.token);
      onOpenMatchRef.current(created);
    } catch (cause) {
      setRoomError(handleApiError(cause, "Unable to create the room."));
    } finally {
      setRoomBusy(false);
    }
  };

  /* ------------------------------ join by code ---------------------------- */
  const [joinCode, setJoinCode] = useState("");
  const [joinName, setJoinName] = useState(session.displayName);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [selectedJoinTeam, setSelectedJoinTeam] = useState("");
  const [selectedJoinSeat, setSelectedJoinSeat] = useState<number | "">("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const handleLookup = async () => {
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      setJoinError("Enter an invite code first.");
      return;
    }
    setPreviewBusy(true);
    setJoinError(null);
    try {
      const found = await matchApi.previewInvite(code);
      setPreview(found);
      setSelectedJoinTeam("");
      setSelectedJoinSeat("");
    } catch (cause) {
      setPreview(null);
      setJoinError(handleApiError(cause, "Unable to look up that invite code."));
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleJoin = async (event: FormEvent) => {
    event.preventDefault();
    if (joinBusy) return;
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      setJoinError("Enter the invite code shared by the host.");
      return;
    }
    setJoinBusy(true);
    setJoinError(null);
    try {
      const joined = await matchApi.join(code, session.token, {
        displayName: joinName.trim() || undefined,
        ...(preview?.assignment_mode !== "RANDOM" && selectedJoinTeam
          ? { teamId: selectedJoinTeam, ...(selectedJoinSeat !== "" ? { seat: selectedJoinSeat } : {}) }
          : {}),
      });
      onOpenMatchRef.current(joined);
    } catch (cause) {
      setJoinError(handleApiError(cause, "Unable to join that room."));
    } finally {
      setJoinBusy(false);
    }
  };

  const quickHouses = useMemo(
    () => (BALANCED_HOUSES[quickTeamCount] ?? BALANCED_HOUSES[2]).map((id) => houseById(id)),
    [quickTeamCount],
  );

  const queuedCriteria = queue.status === "waiting" ? queue.criteria : undefined;
  const queueActive = queue.status === "waiting";

  return (
    <div className="screen hub-screen" data-testid="online-hub">
      <header className="hub-header">
        <div>
          <p className="eyebrow">Online Arena</p>
          <h2>Choose your battle, {session.displayName}</h2>
          <p className="muted">
            Queue for a public match, open a private room for friends, or enter an invite code.
            Online games are server-authoritative with realtime updates.
          </p>
        </div>
        {onOpenProfile && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onOpenProfile}
            data-testid="open-profile"
          >
            Player profile
          </button>
        )}
      </header>

      {resumeMatch && (
        <section className="panel active-battle-card" data-testid="active-battle-card">
          <div className="active-battle-card__info">
            <p className="eyebrow">Recent battle found</p>
            <h3>{resumeMatch.name}</h3>
            <p className="muted small">
              {resumeMatch.status === "LOBBY" ? "Waiting lobby" : "Battle in progress"} ·{" "}
              {resumeMatch.mode === "public" ? "Quick Match" : "Private"} ·{" "}
              {resumeMatch.teams.map((team) => team.name).join(" · ")}
            </p>
            <p className="muted small">
              Rejoin where you left off, or start a new match below.
            </p>
          </div>
          <div className="button-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => onOpenMatch(resumeMatch)}
              data-testid="rejoin-active-battle"
            >
              Rejoin battle
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setTab("create")}
              data-testid="new-battle-from-active"
            >
              Create a new match
            </button>
          </div>
        </section>
      )}

      {resumeLoading && !resumeMatch && (
        <p className="banner banner--info" role="status" data-testid="active-battle-checking">
          Checking for a recent battle…
        </p>
      )}

      {resumeError && (
        <div className="banner banner--error" role="alert" data-testid="active-battle-error">
          <span>{resumeError}</span>
          {onRetryResume && (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={onRetryResume}
              data-testid="retry-active-battle"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {notice && (
        <div className="banner banner--info" role="status" data-testid="hub-notice">
          <span>{notice}</span>
          {onDismissNotice && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={onDismissNotice}>
              Dismiss
            </button>
          )}
        </div>
      )}

      {queueActive && tab !== "quick" && (
        <div className="banner banner--info" role="status" data-testid="queue-banner">
          <span>
            Still searching for a {queuedCriteria?.team_count ?? quickTeamCount}-house public
            battle{typeof queue.position === "number" ? ` (position ${queue.position})` : ""}…
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setTab("quick")}>
            View search
          </button>
        </div>
      )}

      <div className="tabs hub-tabs" role="tablist" aria-label="Online modes">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "quick"}
          className={`tab ${tab === "quick" ? "tab--active" : ""}`}
          onClick={() => setTab("quick")}
          data-testid="hub-tab-quick"
        >
          Quick Match
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "create"}
          className={`tab ${tab === "create" ? "tab--active" : ""}`}
          onClick={() => setTab("create")}
          data-testid="hub-tab-create"
        >
          Create Private Room
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "join"}
          className={`tab ${tab === "join" ? "tab--active" : ""}`}
          onClick={() => setTab("join")}
          data-testid="hub-tab-join"
        >
          Join with Code
        </button>
      </div>

      <div className="hub-grid">
        <div className="hub-main">
          {tab === "quick" && (
            <form className="panel hub-card" onSubmit={handleFindMatch} noValidate data-testid="quick-panel">
              <p className="eyebrow">Public matchmaking</p>
              <h3>Find a balanced battle</h3>
              <p className="muted small">
                Players with matching settings are grouped into one shared match. The server
                assigns balanced houses for the chosen house count.
              </p>
              <div className="setup-section">
                <span className="field-label">Houses in the battle</span>
                <div className="segmented" role="group" aria-label="Quick match team count">
                  {[2, 3, 4, 5, 6].map((count) => (
                    <button
                      key={count}
                      type="button"
                      className={`segmented__item ${quickTeamCount === count ? "segmented__item--active" : ""}`}
                      aria-pressed={quickTeamCount === count}
                      onClick={() => setQuickTeamCount(count)}
                      data-testid={`quick-team-count-${count}`}
                      disabled={queueActive}
                    >
                      {count}
                    </button>
                  ))}
                </div>
                <div className="chip-row">
                  {quickHouses.map((house) => (
                    <span key={house.id} className="chip chip--house" style={{ borderColor: house.colourHex }}>
                      <span className="colour-swatch" style={{ background: house.colourHex }} />
                      {house.name}
                    </span>
                  ))}
                </div>
              </div>
              <div className="field-row">
                <label className="field">
                  <span>Match duration</span>
                  <span className="field-value">Unlimited</span>
                </label>
                <label className="toggle toggle--inline">
                  <input
                    type="checkbox"
                    checked={quickFriendly}
                    onChange={(event) => setQuickFriendly(event.target.checked)}
                    disabled={queueActive}
                  />
                  <span>
                    <strong>Friendly Fire</strong>
                    <small>Optional house rule</small>
                  </span>
                </label>
              </div>

              {queueError && (
                <p className="banner banner--error" role="alert" data-testid="queue-error">
                  {queueError}
                </p>
              )}

              {queueActive ? (
                <div className="queue-status" role="status" data-testid="queue-waiting">
                  <div className="spinner spinner--gold" aria-hidden="true" />
                  <div>
                    <strong>
                      Searching for a {queuedCriteria?.team_count ?? quickTeamCount}-house battle…
                    </strong>
                    <p className="muted small">
                      Position {queue.position ?? 1} in queue · {queue.queue_size ?? 1} commander
                      {(queue.queue_size ?? 1) === 1 ? "" : "s"} waiting
                      {queuedCriteria
                        ? ` · ${queuedCriteria.friendly_fire ? "Friendly Fire on" : "Friendly Fire off"} · ${formatMinutes(queuedCriteria.time_limit_seconds)}`
                        : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => void handleCancelQueue()}
                    data-testid="cancel-search"
                  >
                    Cancel search
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  className="btn btn--primary btn--lg"
                  disabled={queueBusy}
                  data-testid="find-match"
                >
                  {queueBusy ? "Opening the gates…" : "Find match"}
                </button>
              )}
            </form>
          )}

          {tab === "create" && (
            <form className="panel hub-card" onSubmit={handleCreateRoom} noValidate data-testid="create-panel">
              <p className="eyebrow">Private room</p>
              <h3>Forge a battle for friends</h3>
              <p className="muted small">
                You take the first seat. Share the invite code with friends so they can claim the
                remaining seats. Each house fields one team of up to two players sharing four tokens.
              </p>
              <label className="field">
                <span>Room name</span>
                <input
                  type="text"
                  maxLength={60}
                  value={roomName}
                  onChange={(event) => setRoomName(event.target.value)}
                  placeholder={`${session.displayName}'s Battle`}
                />
              </label>
              <div className="setup-section">
                <span className="field-label">Houses</span>
                <div className="segmented" role="group" aria-label="Private room team count">
                  {[2, 3, 4, 5, 6].map((count) => (
                    <button
                      key={count}
                      type="button"
                      className={`segmented__item ${roomCount === count ? "segmented__item--active" : ""}`}
                      aria-pressed={roomCount === count}
                      onClick={() => changeRoomCount(count)}
                      data-testid={`room-team-count-${count}`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
              <div className="setup-section">
                <span className="field-label">House and seat assignment</span>
                <div className="segmented" role="group" aria-label="House and seat assignment">
                  {(["MANUAL", "RANDOM"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`segmented__item ${roomAssignmentMode === mode ? "segmented__item--active" : ""}`}
                      aria-pressed={roomAssignmentMode === mode}
                      onClick={() => setRoomAssignmentMode(mode)}
                    >
                      {mode === "MANUAL" ? "Choose houses" : "Random assignment"}
                    </button>
                  ))}
                </div>
                <p className="muted small">
                  {roomAssignmentMode === "RANDOM"
                    ? "The server assigns distinct houses and open player seats when the room is created and players join."
                    : "Choose each team’s house. Players joining by invite can choose an available team and seat."}
                </p>
              </div>
              <div className="setup-teams">
                {roomDrafts.map((draft, index) => {
                  const house = HOUSES.find((candidate) => candidate.id === draft.house) ?? HOUSES[0];
                  return (
                    <fieldset
                      key={index}
                      className="team-draft team-draft--compact"
                      style={{ ["--house-colour" as string]: house.colourHex }}
                      data-testid={`room-team-${index}`}
                    >
                      <legend>
                        <span className="colour-swatch" style={{ background: house.colourHex }} />
                        Team {index + 1}
                        {index === 0 && <small> (you + optional teammate)</small>}
                      </legend>
                      <div className="field-row">
                        <label className="field">
                          <span>House</span>
                          <select
                            aria-label={`Room house for team ${index + 1}`}
                            value={draft.house}
                            disabled={roomAssignmentMode === "RANDOM"}
                            onChange={(event) =>
                              updateRoomDraft(index, { house: event.target.value as HouseId })
                            }
                          >
                            {HOUSES.map((option) => {
                              const takenByOther =
                                option.id !== draft.house &&
                                roomDrafts.some((other) => other.house === option.id);
                              return (
                                <option key={option.id} value={option.id} disabled={takenByOther}>
                                  {option.name} ({option.colour})
                                </option>
                              );
                            })}
                          </select>
                        </label>
                        <div className="field">
                          <span>Seats (shared tokens)</span>
                          <div
                            className="segmented segmented--small"
                            role="group"
                            aria-label={`Room seats for team ${index + 1}`}
                          >
                            {[1, 2].map((count) => (
                              <button
                                key={count}
                                type="button"
                                className={`segmented__item ${draft.players === count ? "segmented__item--active" : ""}`}
                                aria-pressed={draft.players === count}
                                onClick={() => updateRoomDraft(index, { players: count as 1 | 2 })}
                              >
                                {count}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </fieldset>
                  );
                })}
              </div>
              <div className="field-row">
                <label className="field">
                  <span>Match duration</span>
                  <span className="field-value">Unlimited</span>
                </label>
                <label className="toggle toggle--inline">
                  <input
                    type="checkbox"
                    checked={roomFriendly}
                    onChange={(event) => setRoomFriendly(event.target.checked)}
                  />
                  <span>
                    <strong>Friendly Fire</strong>
                    <small>Captures include teammate tokens on non-safe cells</small>
                  </span>
                </label>
              </div>
              <label className="toggle toggle--inline">
                <input
                  type="checkbox"
                  checked={roomFillAi}
                  onChange={(event) => setRoomFillAi(event.target.checked)}
                  data-testid="room-fill-ai"
                />
                <span>
                  <strong>Fill open seats with House AI</strong>
                  <small>
                    Every seat except yours becomes an AI player — solo houses or duo
                    teammates. You can still swap or add more bots in the lobby.
                  </small>
                </span>
              </label>
              {roomError && (
                <p className="banner banner--error" role="alert" data-testid="create-error">
                  {roomError}
                </p>
              )}
              <button
                type="submit"
                className="btn btn--primary btn--lg"
                disabled={roomBusy}
                data-testid="create-room"
              >
                {roomBusy ? "Forging room…" : "Create room & open lobby"}
              </button>
            </form>
          )}

          {tab === "join" && (
            <form className="panel hub-card" onSubmit={handleJoin} noValidate data-testid="join-panel">
              <p className="eyebrow">Invite code</p>
              <h3>Join a friend&apos;s battle</h3>
              <p className="muted small">
                Enter the 8-character code from the host. You will take the next open seat and can
                start playing as soon as the host begins the battle.
              </p>
              <div className="field-row">
                <label className="field">
                  <span>Invite code</span>
                  <input
                    type="text"
                    className="input--code"
                    value={joinCode}
                    onChange={(event) => {
                      setJoinCode(event.target.value.toUpperCase().replace(/\s+/g, ""));
                      setPreview(null);
                    }}
                    placeholder="ABCD1234"
                    maxLength={16}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <label className="field">
                  <span>Display name in this battle</span>
                  <input
                    type="text"
                    value={joinName}
                    onChange={(event) => setJoinName(event.target.value)}
                    maxLength={40}
                  />
                </label>
              </div>
              {joinError && (
                <p className="banner banner--error" role="alert" data-testid="join-error">
                  {joinError}
                </p>
              )}
              {preview && (
                <div className="preview-card" data-testid="invite-preview">
                  <div className="preview-card__head">
                    <div>
                      <strong>{preview.name}</strong>
                      <p className="muted small">
                        {statusLabel(preview.status)} · {formatMinutes(preview.time_limit_seconds)}
                        {preview.friendly_fire ? " · Friendly Fire" : ""}
                      </p>
                    </div>
                    <span className="pill">
                      {preview.open_seats} open of {preview.total_seats} seats
                    </span>
                  </div>
                  <ul className="preview-teams">
                    {preview.teams.map((team) => (
                      <li key={team.id}>
                        <span className="colour-swatch" style={{ background: team.colour_hex }} />
                        <span>{team.house_name}</span>
                        <small className="muted">
                          {(team.seats ?? []).filter((seat) => seat.filled).length}/
                          {(team.seats ?? []).length} seated
                        </small>
                      </li>
                    ))}
                  </ul>
                  {preview.status === "LOBBY" && preview.assignment_mode !== "RANDOM" && (
                    <div className="field-row">
                      <label className="field">
                        <span>Choose a team / house</span>
                        <select
                          value={selectedJoinTeam}
                          onChange={(event) => {
                            setSelectedJoinTeam(event.target.value);
                            setSelectedJoinSeat("");
                          }}
                        >
                          <option value="">Choose an available house</option>
                          {preview.teams.filter((team) => (team.seats ?? []).some((seat) => !seat.filled)).map((team) => (
                            <option key={team.id} value={team.id}>{team.house_name}</option>
                          ))}
                        </select>
                      </label>
                      {selectedJoinTeam && (
                        <label className="field">
                          <span>Choose an open seat</span>
                          <select
                            value={selectedJoinSeat}
                            onChange={(event) => setSelectedJoinSeat(event.target.value === "" ? "" : Number(event.target.value))}
                          >
                            <option value="">First open seat</option>
                            {(preview.teams.find((team) => team.id === selectedJoinTeam)?.seats ?? []).filter((seat) => !seat.filled).map((seat) => (
                              <option key={seat.seat} value={seat.seat}>Seat {seat.seat + 1}</option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              )}
              <div className="button-row">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => void handleLookup()}
                  disabled={previewBusy}
                  data-testid="lookup-code"
                >
                  {previewBusy ? "Looking up…" : "Look up code"}
                </button>
                <button
                  type="submit"
                  className="btn btn--primary btn--lg"
                  disabled={joinBusy}
                  data-testid="join-match"
                >
                  {joinBusy ? "Joining…" : "Join battle"}
                </button>
              </div>
            </form>
          )}
        </div>

        <aside className="panel hub-recent" aria-label="Your battles">
          <div className="hub-recent__head">
            <p className="eyebrow">Your battles</p>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => void loadRecent()}
              disabled={recentLoading}
            >
              Refresh
            </button>
          </div>
          {recentError && (
            <p className="banner banner--error" role="alert">
              {recentError}
            </p>
          )}
          {recentLoading && recent.length === 0 && (
            <p className="muted small">Loading your battles…</p>
          )}
          {!recentLoading && recent.length === 0 && !recentError && (
            <p className="muted small">
              No battles yet. Find a public match, create a private room, or join with a code.
            </p>
          )}
          <ul className="recent-list">
            {recent.map((battle) => {
              const populated = battle.teams.filter(teamHasPlayer);
              const shown = populated.length > 0 ? populated : battle.teams;
              return (
                <li key={battle.match_id}>
                  <button
                    type="button"
                    className="recent-item"
                    onClick={() => onOpenMatchRef.current(battle)}
                    data-testid="recent-match"
                    data-match-id={battle.match_id}
                  >
                    <span className="recent-item__head">
                      <strong>{battle.name}</strong>
                      <span className={`pill pill--status-${battle.status.toLowerCase()}`}>
                        {statusLabel(battle.status)}
                      </span>
                    </span>
                    <span className="recent-item__meta">
                      {battle.mode === "public" ? "Quick Match" : "Private"} ·{" "}
                      {formatMinutes(battle.time_limit_seconds)}
                      {battle.friendly_fire ? " · FF" : ""}
                    </span>
                    <span className="recent-item__teams">
                      {shown.slice(0, 6).map((team) => (
                        <span
                          key={team.id}
                          className="recent-dot"
                          style={{ background: team.colour_hex }}
                          title={team.name}
                        />
                      ))}
                      <span className="muted small">
                        {shown.map((team) => team.name).join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}
