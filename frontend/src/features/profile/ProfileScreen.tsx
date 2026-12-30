/* Dedicated player profile page: identity, avatar, career stats, active
 * sessions and account sign-out. */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ApiError, authApi, playerApi, resolveMediaUrl } from "@/services/api";
import type { PlayerProfile, Session, SessionInfo } from "@/types";

export interface ProfileScreenProps {
  session: Session;
  onProfileUpdated?: (profile: PlayerProfile) => void;
  onSessionExpired: () => void;
  onLogout: () => void | Promise<void>;
  onBackToHome?: () => void;
  onEnterArena?: () => void;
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

export default function ProfileScreen({
  session,
  onProfileUpdated,
  onSessionExpired,
  onLogout,
  onBackToHome,
  onEnterArena,
}: ProfileScreenProps) {
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [displayNameDraft, setDisplayNameDraft] = useState(session.displayName);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const handleApiError = useCallback(
    (cause: unknown, fallback: string): string => {
      if (cause instanceof ApiError) {
        if (cause.status === 401) {
          onSessionExpired();
          return "Your session expired. Sign in again.";
        }
        return cause.message;
      }
      return fallback;
    },
    [onSessionExpired],
  );

  const applyProfile = useCallback(
    (next: PlayerProfile, notify = false) => {
      setProfile(next);
      setDisplayNameDraft(next.display_name?.trim() || next.username);
      if (notify) onProfileUpdated?.(next);
    },
    [onProfileUpdated],
  );

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [me, activeSessions] = await Promise.all([
        authApi.me(session.token),
        authApi.sessions(session.token),
      ]);
      applyProfile(me);
      setSessions(Array.isArray(activeSessions) ? activeSessions : []);
    } catch (cause) {
      setError(handleApiError(cause, "Unable to load your player profile."));
    } finally {
      setLoading(false);
    }
  }, [applyProfile, handleApiError, session.token]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const handleSaveDisplayName = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = displayNameDraft.trim();
    if (!trimmed) {
      setError("Display name cannot be blank.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await authApi.updateProfile(session.token, { displayName: trimmed });
      applyProfile(next, true);
      setNotice("Display name updated.");
    } catch (cause) {
      setError(handleApiError(cause, "Unable to update your profile."));
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy) return;
    if (!AVATAR_TYPES.has(file.type)) {
      setError("Choose a PNG, JPEG or WebP image.");
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setError("Avatar must be 2 MB or smaller.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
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
      setNotice("Avatar updated.");
    } catch (cause) {
      setError(handleApiError(cause, "Unable to upload your avatar."));
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarDelete = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await playerApi.deleteAvatar(session.token);
      const next = await authApi.me(session.token);
      applyProfile(next, true);
      setNotice("Avatar removed.");
    } catch (cause) {
      setError(handleApiError(cause, "Unable to remove your avatar."));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSession = async (target: SessionInfo) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await authApi.revokeSession(target.session_id, session.token);
      if (target.current) {
        onSessionExpired();
        return;
      }
      setSessions((previous) =>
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
      setNotice("Session revoked.");
    } catch (cause) {
      setError(handleApiError(cause, "Unable to revoke that session."));
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutEverywhere = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await authApi.logoutAll(session.token);
      onSessionExpired();
    } catch (cause) {
      setError(handleApiError(cause, "Unable to sign out all sessions."));
      setConfirmLogoutAll(false);
      setBusy(false);
    }
  };

  const displayName = profile?.display_name?.trim() || session.displayName;
  const username = profile?.username ?? session.username;
  const avatarUrl = resolveMediaUrl(profile?.avatar_url ?? session.avatarUrl);
  const accountStatus = profile?.account_status ?? "ACTIVE";
  const gamesPlayed = statNumber(profile?.match_stats?.games_played);
  const wins = statNumber(profile?.match_stats?.wins ?? profile?.win_stats?.total_wins);
  const losses = statNumber(profile?.match_stats?.losses);
  const winRate = statNumber(profile?.win_stats?.win_percentage);

  return (
    <div className="screen profile-screen" data-testid="profile-screen">
      <section className="panel profile-banner">
        <div className="profile-banner__identity">
          <span className="profile-avatar" data-testid="profile-avatar">
            {avatarUrl ? (
              <img src={avatarUrl} alt="" />
            ) : (
              displayName.slice(0, 1).toUpperCase()
            )}
          </span>
          <div className="profile-banner__text">
            <p className="eyebrow">Player profile</p>
            <h2>{displayName}</h2>
            <p className="profile-banner__meta">
              <span className="muted">@{username}</span>
              <span className={`pill pill--status-${accountStatus.toLowerCase()}`}>
                {accountStatus}
              </span>
              {profile?.ranking != null && (
                <span className="pill pill--gold">Rank #{profile.ranking}</span>
              )}
            </p>
          </div>
        </div>
        <div className="profile-banner__actions">
          {onBackToHome && (
            <button type="button" className="btn btn--ghost" onClick={onBackToHome}>
              Back to home
            </button>
          )}
          {onEnterArena && (
            <button type="button" className="btn btn--primary" onClick={onEnterArena}>
              Enter Online Arena
            </button>
          )}
          <button
            type="button"
            className="btn btn--danger"
            onClick={() => void onLogout()}
            data-testid="profile-logout"
          >
            Sign out
          </button>
        </div>
      </section>

      {error && (
        <p className="banner banner--error" role="alert" data-testid="account-error">
          {error}
        </p>
      )}
      {notice && (
        <p className="banner banner--info" role="status" data-testid="account-notice">
          {notice}
        </p>
      )}
      {loading && !profile && (
        <p className="muted small profile-loading">Loading your player profile…</p>
      )}

      <div className="profile-layout">
        <div className="profile-main">
          <section className="panel profile-card" aria-labelledby="profile-stats-title">
            <p className="eyebrow">Battle record</p>
            <h3 id="profile-stats-title">Career statistics</h3>
            {profile ? (
              <dl className="profile-stat-grid account-stats" data-testid="account-stats">
                <div className="profile-stat">
                  <dt>Ranked games</dt>
                  <dd>{gamesPlayed}</dd>
                </div>
                <div className="profile-stat">
                  <dt>Wins</dt>
                  <dd>{wins}</dd>
                </div>
                <div className="profile-stat">
                  <dt>Losses</dt>
                  <dd>{losses}</dd>
                </div>
                <div className="profile-stat">
                  <dt>Win rate</dt>
                  <dd>{winRate.toFixed(1)}%</dd>
                </div>
                <div className="profile-stat">
                  <dt>Ranking</dt>
                  <dd>{profile.ranking ?? "—"}</dd>
                </div>
              </dl>
            ) : (
              <p className="muted small">Loading account details…</p>
            )}
          </section>

          <section className="panel profile-card" aria-labelledby="profile-identity-title">
            <p className="eyebrow">Identity</p>
            <h3 id="profile-identity-title">Name &amp; avatar</h3>

            <form className="account-panel__form profile-form" onSubmit={handleSaveDisplayName} noValidate>
              <label className="field">
                <span>Display name</span>
                <input
                  type="text"
                  maxLength={50}
                  value={displayNameDraft}
                  onChange={(event) => setDisplayNameDraft(event.target.value)}
                  disabled={busy}
                  data-testid="display-name-input"
                />
              </label>
              <button
                type="submit"
                className="btn btn--primary"
                disabled={busy || loading}
                data-testid="save-display-name"
              >
                Save name
              </button>
            </form>

            <div className="account-panel__avatar profile-avatar-controls">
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
                disabled={busy}
                data-testid="upload-avatar"
              >
                Upload avatar
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => void handleAvatarDelete()}
                  disabled={busy}
                  data-testid="remove-avatar"
                >
                  Remove avatar
                </button>
              )}
              <span className="muted small">PNG, JPEG or WebP · max 2 MB</span>
            </div>
          </section>
        </div>

        <section
          className="panel profile-card profile-sessions"
          aria-labelledby="profile-sessions-title"
        >
          <div>
            <p className="eyebrow">Security</p>
            <h3 id="profile-sessions-title">Active sessions</h3>
            <p className="muted small">
              Devices currently signed in to your account. Revoke any session you do not recognise.
            </p>
          </div>
          {sessions.length === 0 && !loading && (
            <p className="muted small">No session records returned.</p>
          )}
          <ul className="session-list" data-testid="session-list">
            {sessions.map((entry) => (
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
                    disabled={busy}
                    data-testid="revoke-session"
                  >
                    {entry.current ? "Sign out" : "Revoke"}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="account-panel__danger profile-danger">
            {confirmLogoutAll ? (
              <>
                <span className="muted small">Sign out of every device, including this one?</span>
                <div className="button-row">
                  <button
                    type="button"
                    className="btn btn--danger btn--sm"
                    onClick={() => void handleLogoutEverywhere()}
                    disabled={busy}
                    data-testid="confirm-logout-all"
                  >
                    Sign out everywhere
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => setConfirmLogoutAll(false)}
                    disabled={busy}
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
                disabled={busy}
                data-testid="logout-all"
              >
                Sign out of all devices
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
