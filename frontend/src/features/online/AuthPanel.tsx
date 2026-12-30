/* Dedicated sign in / create account page for the player account. */

import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { HOUSE_CINEMATIC_IDENTITIES } from "@/animations/coins/cinematics/houseCinematicIdentity";
import { HouseSigil } from "@/animations/coins/cinematics/components/CinematicArt";
import { ApiError, authApi } from "@/services/api";
import type { HouseId, PlayerProfile, TokenResponse } from "@/types";

export interface AuthPanelProps {
  onAuthenticated: (tokens: TokenResponse, profile: PlayerProfile) => void;
  /** Optional: lets the shell tint the nebula while a house banner is previewed. */
  onHouseFocus?: (houseId: HouseId | null) => void;
}

type Mode = "login" | "register";

const HOUSE_ORDER: readonly HouseId[] = [
  "VALKYRIE",
  "DRAKONIS",
  "NORTHWOLF",
  "ELDERGROVE",
  "ARCANUM",
  "IRONCLAD",
];

/* Expose a house's palette as CSS custom properties so one stylesheet can
 * theme every tile, sigil and glow without per-house rules. */
function houseVars(houseId: HouseId, index: number): CSSProperties {
  const { palette } = HOUSE_CINEMATIC_IDENTITIES[houseId];
  return {
    ["--h-primary" as string]: palette.primary,
    ["--h-secondary" as string]: palette.secondary,
    ["--h-glow" as string]: palette.glow,
    ["--h-ink" as string]: palette.ink,
    ["--h-accent" as string]: palette.accent,
    ["--h-paper" as string]: palette.paper,
    ["--h-index" as string]: index,
  };
}

export default function AuthPanel({ onAuthenticated, onHouseFocus }: AuthPanelProps) {
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoverHouse, setHoverHouse] = useState<HouseId | null>(null);
  const [pinnedHouse, setPinnedHouse] = useState<HouseId | null>(null);

  const activeHouse = hoverHouse ?? pinnedHouse;
  const activeIdentity = activeHouse ? HOUSE_CINEMATIC_IDENTITIES[activeHouse] : null;
  const heroVars = activeIdentity
    ? ({
        ["--auth-tint" as string]: activeIdentity.palette.glow,
        ["--auth-tint-deep" as string]: activeIdentity.palette.primary,
      } as CSSProperties)
    : ({
        ["--auth-tint" as string]: "#e8c67a",
        ["--auth-tint-deep" as string]: "#7d5ce0",
      } as CSSProperties);

  useEffect(() => {
    onHouseFocus?.(activeHouse);
  }, [activeHouse, onHouseFocus]);

  useEffect(() => () => onHouseFocus?.(null), [onHouseFocus]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setError("Enter your username and password.");
      return;
    }
    if (mode === "register" && !email.trim()) {
      setError("Enter an email address to create your account.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const tokens =
        mode === "login"
          ? await authApi.login(cleanUsername, password)
          : await authApi.register({
              username: cleanUsername,
              email: email.trim(),
              password,
              displayName: displayName.trim() || undefined,
            });
      const profile = await authApi.me(tokens.access_token);
      onAuthenticated(tokens, profile);
    } catch (cause) {
      if (cause instanceof ApiError) {
        setError(cause.message);
      } else {
        setError("Unable to reach the arena server. Is the backend running?");
      }
    } finally {
      setBusy(false);
    }
  };

  const spotlightHouse = activeHouse ? HOUSE_CINEMATIC_IDENTITIES[activeHouse] : null;

  return (
    <div className="screen auth-screen" data-testid="auth-panel">
      <div className="auth-hero" style={heroVars} data-active-house={activeHouse ?? "none"}>
        <div className="auth-hero__head">
          <p className="eyebrow">The Citadel Gates · Six houses await</p>
          <h2>Enter the battle hall</h2>
          <p className="auth-hero__lead">
            Six rival houses guard the citadel ring — storm-winged Valkyrie, ember-born
            Drakonis, winter-prowling Northwolf, ancient Eldergrove, star-crowned Arcanum and
            iron-forged Ironclad. Preview a banner below, then sign in to lead its champions
            across the board.
          </p>
        </div>

        <ul className="auth-houses" aria-label="The six houses of the arena">
          {HOUSE_ORDER.map((houseId, index) => {
            const identity = HOUSE_CINEMATIC_IDENTITIES[houseId];
            const active = activeHouse === houseId;
            return (
              <li key={houseId} className="auth-house" style={houseVars(houseId, index)}>
                <button
                  type="button"
                  className={`auth-house__card ${active ? "auth-house__card--active" : ""}`}
                  aria-pressed={pinnedHouse === houseId}
                  aria-label={`${identity.name} — ${identity.motto}`}
                  onClick={() => setPinnedHouse((pinned) => (pinned === houseId ? null : houseId))}
                  onMouseEnter={() => setHoverHouse(houseId)}
                  onMouseLeave={() => setHoverHouse(null)}
                  onFocus={() => setHoverHouse(houseId)}
                  onBlur={() => setHoverHouse(null)}
                >
                  <span className="auth-house__sigil" aria-hidden="true">
                    <HouseSigil sigil={identity.sigil} />
                  </span>
                  <span className="auth-house__text">
                    <span className="auth-house__name">{identity.name}</span>
                    <span className="auth-house__epithet">{identity.epithet}</span>
                  </span>
                  <span className="auth-house__gem" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>

        <div
          className="auth-spotlight"
          aria-live="polite"
          data-testid="auth-house-spotlight"
          style={activeHouse ? houseVars(activeHouse, 0) : undefined}
        >
          {spotlightHouse ? (
            <>
              <span className="auth-spotlight__sigil" aria-hidden="true">
                <HouseSigil sigil={spotlightHouse.sigil} />
              </span>
              <div>
                <strong>{spotlightHouse.name}</strong>{" "}
                <em>“{spotlightHouse.motto}”</em>
                <p>
                  {spotlightHouse.expression} <span className="auth-spotlight__cry">{spotlightHouse.battleCry}</span>
                </p>
              </div>
            </>
          ) : (
            <>
              <span className="auth-spotlight__crest" aria-hidden="true">
                ♛
              </span>
              <div>
                <strong>Six banners. One citadel.</strong>
                <p>
                  Hover, focus or tap a house banner to hear its oath. Your house will be chosen
                  at the board — here, every banner fights for the same crown.
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      <form className="panel auth-card" onSubmit={handleSubmit} noValidate>
        <div className="auth-card__crest">
          <span className="auth-card__seal" aria-hidden="true">
            ♛
          </span>
          <div>
            <strong>{mode === "login" ? "Return to your citadel" : "Claim your seat at the table"}</strong>
            <span className="auth-card__hint">
              {mode === "login"
                ? "Sign in once — your session stays on this device until you sign out."
                : "Create a commander profile to track battles, stats and rivals."}
            </span>
          </div>
        </div>

        <div className="tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            className={`tab ${mode === "login" ? "tab--active" : ""}`}
            onClick={() => switchMode("login")}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            className={`tab ${mode === "register" ? "tab--active" : ""}`}
            onClick={() => switchMode("register")}
          >
            Create account
          </button>
        </div>

        <label className="field">
          <span>Username</span>
          <input
            type="text"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="e.g. valkyrie_ace"
            maxLength={30}
          />
        </label>

        {mode === "register" && (
          <>
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <label className="field">
              <span>Display name (optional)</span>
              <input
                type="text"
                autoComplete="nickname"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Shown to other commanders"
                maxLength={50}
              />
            </label>
          </>
        )}

        <label className="field">
          <span>Password</span>
          <input
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={mode === "register" ? "At least 8 characters" : "Your password"}
          />
        </label>

        {error && (
          <p className="banner banner--error" role="alert" data-testid="auth-error">
            {error}
          </p>
        )}

        <button type="submit" className="btn btn--primary btn--lg auth-card__submit" disabled={busy}>
          {busy ? "Signing in…" : mode === "login" ? "Enter the arena" : "Create account & enter"}
        </button>
        <p className="auth-card__footnote">
          <span aria-hidden="true">⚜</span>
          {mode === "login" ? (
            <>
              New to the arena? Choose <strong>Create account</strong> above.
            </>
          ) : (
            <>Your password is hashed and never stored in plain text.</>
          )}
        </p>
      </form>
    </div>
  );
}
