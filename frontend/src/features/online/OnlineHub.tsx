/* Online hub: public matchmaking queue, private room creation, invite-code
 * joining and a list of the player's recent battles. */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ApiError, authApi, matchApi, playerApi, queueApi, resolveMediaUrl } from "@/services/api";
import type {
  CreateMatchInput,
  HouseId,
  InvitePreview,
  MatchView,
  PlayerProfile,
  QueueCriteria,
  QueueStatus,
  Session,
  SessionInfo,
} from "@/types";
import { BALANCED_HOUSES, HOUSES } from "@/game/board";
import { formatMinutes, houseById, statusLabel } from "@/game/format";

export interface OnlineHubProps {
  session: Session;
  onOpenMatch: (match: MatchView) => void;
  onSessionExpired: () => void;
  /** Called after profile display name / avatar changes so the shell updates. */
  onProfileUpdated?: (profile: PlayerProfile) => void;
  notice?: string | null;
  onDismissNotice?: () => void;
}

function statNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatSessionDate(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return "—";
  return new Date(parsed).toLocaleString();
}

const AVATAR_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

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
  onProfileUpdated,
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
  const onProfileUpdatedRef = useRef(onProfileUpdated);
  onProfileUpdatedRef.current = onProfileUpdated;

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

  /* --------------------------- profile & sessions ------------------------- */
  const [accountOpen, setAccountOpen] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [accountSessions, setAccountSessions] = useState<SessionInfo[]>([]);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [displayNameDraft, setDisplayNameDraft] = useState(session.displayName);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const applyProfile = useCallback((next: PlayerProfile, notifyProfile = false) => {
    setProfile(next);
    setDisplayNameDraft(next.display_name?.trim() || next.username);
    if (notifyProfile) onProfileUpdatedRef.current?.(next);
  }, []);

  const loadAccount = useCallback(async () => {
    setAccountLoading(true);
    setAccountError(null);
    try {
      const [me, sessions] = await Promise.all([
        authApi.me(session.token),
        authApi.sessions(session.token),
      ]);
      applyProfile(me);
      setAccountSessions(Array.isArray(sessions) ? sessions : []);
    } catch (cause) {
      setAccountError(handleApiError(cause, "Unable to load account details."));
    } finally {
      setAccountLoading(false);
    }
  }, [applyProfile, handleApiError, session.token]);

  useEffect(() => {
    if (!accountOpen) return;
    void loadAccount();
  }, [accountOpen, loadAccount]);

  const handleSaveDisplayName = async (event: FormEvent) => {
    event.preventDefault();
    if (accountBusy) return;
    const trimmed = displayNameDraft.trim();
    if (!trimmed) {
      setAccountError("Display name cannot be blank.");
      return;
    }
    setAccountBusy(true);
    setAccountError(null);
    setAccountNotice(null);
    try {
      const next = await authApi.updateProfile(session.token, { displayName: trimmed });
      applyProfile(next, true);
      setAccountNotice("Display name updated.");
    } catch (cause) {
      setAccountError(handleApiError(cause, "Unable to update your profile."));
    } finally {
      setAccountBusy(false);
    }
  };

  const handleAvatarSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || accountBusy) return;
    if (!AVATAR_TYPES.has(file.type)) {
      setAccountError("Choose a PNG, JPEG or WebP image.");
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setAccountError("Avatar must be 2 MB or smaller.");
      return;
    }
    setAccountBusy(true);
    setAccountError(null);
    setAccountNotice(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("Unable to read the selected image."));
        reader.readAsDataURL(file);
      });
      await playerApi.uploadAvatar(dataUrl, session.token);
      const next = await authApi.me(session.token);
      applyProfile(next, true);
      setAccountNotice("Avatar updated.");
    } catch (cause) {
      setAccountError(handleApiError(cause, "Unable to upload your avatar."));
    } finally {
      setAccountBusy(false);
    }
  };

  const handleAvatarDelete = async () => {
    if (accountBusy) return;
    setAccountBusy(true);
    setAccountError(null);
    setAccountNotice(null);
    try {
      await playerApi.deleteAvatar(session.token);
      const next = await authApi.me(session.token);
      applyProfile(next, true);
      setAccountNotice("Avatar removed.");
    } catch (cause) {
      setAccountError(handleApiError(cause, "Unable to remove your avatar."));
    } finally {
      setAccountBusy(false);
    }
  };

  const handleRevokeSession = async (target: SessionInfo) => {
    if (accountBusy) return;
    setAccountBusy(true);
    setAccountError(null);
    setAccountNotice(null);
    try {
      await authApi.revokeSession(target.session_id, session.token);
      if (target.current) {
        onSessionExpiredRef.current();
        return;
      }
      setAccountSessions((previous) =>
        previous.map((candidate) =>
          candidate.session_id === target.session_id
            ? {
                ...candidate,
                active: false,
                revoked_at: new Date().toISOString(),
                revoke_reason: "USER_REVOKED",
              }
            : candidate,
        ),
      );
      setAccountNotice("Session revoked.");
    } catch (cause) {
      setAccountError(handleApiError(cause, "Unable to revoke that session."));
    } finally {
      setAccountBusy(false);
    }
  };

  const handleLogoutEverywhere = async () => {
    if (accountBusy) return;
    setAccountBusy(true);
    setAccountError(null);
    setAccountNotice(null);
    try {
      await authApi.logoutAll(session.token);
      onSessionExpiredRef.current();
    } catch (cause) {
      setAccountError(handleApiError(cause, "Unable to sign out all sessions."));
      setConfirmLogoutAll(false);
      setAccountBusy(false);
    }
  };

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
      teams: roomDrafts.map((draft) => ({
        ...(roomAssignmentMode === "MANUAL" ? { house: draft.house } : {}),
        // The host is auto-seated into the first open seat on the server.
        players: Array.from({ length: draft.players }, () => ({})),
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
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => {
            setAccountOpen((open) => !open);
            setConfirmLogoutAll(false);
          }}
          aria-expanded={accountOpen}
          aria-controls="hub-account-panel"
          data-testid="account-toggle"
        >
          {accountOpen ? "Close account" : "Account & security"}
        </button>
      </header>

      {accountOpen && (
        <section
          className="panel account-panel"
          id="hub-account-panel"
          aria-label="Account and security"
          data-testid="account-panel"
        >
          <div className="account-panel__columns">
            <div className="account-panel__profile">
              <p className="eyebrow">Commander profile</p>
              <div className="account-panel__identity">
                <span className="account-avatar" aria-hidden="true">
                  {resolveMediaUrl(profile?.avatar_url ?? session.avatarUrl) ? (
                    <img
                      src={resolveMediaUrl(profile?.avatar_url ?? session.avatarUrl) ?? undefined}
                      alt=""
                    />
                  ) : (
                    session.displayName.slice(0, 1).toUpperCase()
                  )}
                </span>
                <div>
                  <strong>{profile?.display_name?.trim() || session.displayName}</strong>
                  <p className="muted small">
                    @{profile?.username ?? session.username}
                    {profile?.account_status ? ` · ${profile.account_status}` : ""}
                  </p>
                </div>
              </div>

              {accountLoading && !profile && (
                <p className="muted small">Loading account details…</p>
              )}

              {profile && (
                <dl className="account-stats" data-testid="account-stats">
                  <div>
                    <dt>Ranked games</dt>
                    <dd>{statNumber(profile.match_stats?.games_played)}</dd>
                  </div>
                  <div>
                    <dt>Wins</dt>
                    <dd>{statNumber(profile.match_stats?.wins ?? profile.win_stats?.total_wins)}</dd>
                  </div>
                  <div>
                    <dt>Losses</dt>
                    <dd>{statNumber(profile.match_stats?.losses)}</dd>
                  </div>
                  <div>
                    <dt>Win rate</dt>
                    <dd>{statNumber(profile.win_stats?.win_percentage).toFixed(1)}%</dd>
                  </div>
                  <div>
                    <dt>Ranking</dt>
                    <dd>{profile.ranking ?? "—"}</dd>
                  </div>
                </dl>
              )}

              <form className="account-panel__form" onSubmit={handleSaveDisplayName} noValidate>
                <label className="field">
                  <span>Display name</span>
                  <input
                    type="text"
                    maxLength={50}
                    value={displayNameDraft}
                    onChange={(event) => setDisplayNameDraft(event.target.value)}
                    disabled={accountBusy}
                    data-testid="display-name-input"
                  />
                </label>
                <button
                  type="submit"
                  className="btn btn--primary btn--sm"
                  disabled={accountBusy || accountLoading}
                  data-testid="save-display-name"
                >
                  Save name
                </button>
              </form>

              <div className="account-panel__avatar">
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="visually-hidden"
                  onChange={(event) => void handleAvatarSelected(event)}
                  data-testid="avatar-input"
                  tabIndex={-1}
                />
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={accountBusy}
                  data-testid="upload-avatar"
                >
                  Upload avatar
                </button>
                {(profile?.avatar_url ?? session.avatarUrl) && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => void handleAvatarDelete()}
                    disabled={accountBusy}
                    data-testid="remove-avatar"
                  >
                    Remove avatar
                  </button>
                )}
                <span className="muted small">PNG, JPEG or WebP · max 2 MB</span>
              </div>
            </div>

            <div className="account-panel__sessions">
              <p className="eyebrow">Active sessions</p>
              {accountSessions.length === 0 && !accountLoading && (
                <p className="muted small">No session records returned.</p>
              )}
              <ul className="session-list" data-testid="session-list">
                {accountSessions.map((entry) => (
                  <li key={entry.session_id} className="session-row" data-testid="session-row">
                    <div>
                      <strong>
                        {entry.session_id.slice(0, 10)}…
                        {entry.current && <span className="badge badge--gold">this device</span>}
                        {!entry.active && <span className="badge">revoked</span>}
                      </strong>
                      <small className="muted">
                        Last used {formatSessionDate(entry.last_used_at)} · expires{" "}
                        {formatSessionDate(entry.expires_at)}
                      </small>
                    </div>
                    {entry.active && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => void handleRevokeSession(entry)}
                        disabled={accountBusy}
                        data-testid="revoke-session"
                      >
                        {entry.current ? "Sign out" : "Revoke"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <div className="account-panel__danger">
                {confirmLogoutAll ? (
                  <>
                    <span className="muted small">
                      Sign out of every device, including this one?
                    </span>
                    <div className="button-row">
                      <button
                        type="button"
                        className="btn btn--danger btn--sm"
                        onClick={() => void handleLogoutEverywhere()}
                        disabled={accountBusy}
                        data-testid="confirm-logout-all"
                      >
                        Sign out everywhere
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => setConfirmLogoutAll(false)}
                        disabled={accountBusy}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => setConfirmLogoutAll(true)}
                    disabled={accountBusy}
                    data-testid="logout-all"
                  >
                    Sign out of all devices
                  </button>
                )}
              </div>
            </div>
          </div>
          {accountError && (
            <p className="banner banner--error" role="alert" data-testid="account-error">
              {accountError}
            </p>
          )}
          {accountNotice && (
            <p className="banner banner--info" role="status" data-testid="account-notice">
              {accountNotice}
            </p>
          )}
        </section>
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
