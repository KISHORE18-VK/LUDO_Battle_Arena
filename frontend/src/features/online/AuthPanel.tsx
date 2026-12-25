/* Sign in / create account panel for the online arena. */

import { useState, type FormEvent } from "react";
import { ApiError, authApi } from "@/services/api";
import type { PlayerProfile, TokenResponse } from "@/types";

export interface AuthPanelProps {
  onAuthenticated: (tokens: TokenResponse, profile: PlayerProfile) => void;
}

type Mode = "login" | "register";

export default function AuthPanel({ onAuthenticated }: AuthPanelProps) {
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="screen auth-screen" data-testid="auth-panel">
      <div className="auth-hero">
        <p className="eyebrow">Online Arena</p>
        <h2>Enter the battle hall</h2>
        <p className="muted">
          Sign in to command a house online. Every roll, move and capture is resolved by the
          authoritative arena server — then streamed to every player in real time. If your
          connection drops, your seat is held for a 60-second reconnect window.
        </p>
        <ul className="feature-list">
          <li>Private rooms with invite codes for 2–6 houses</li>
          <li>Deterministic public matchmaking with balanced houses</li>
          <li>Live dice, bonus rolls, standings and battle log</li>
        </ul>
      </div>

      <form className="panel auth-card" onSubmit={handleSubmit} noValidate>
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

        <button type="submit" className="btn btn--primary btn--lg" disabled={busy}>
          {busy ? "Signing in…" : mode === "login" ? "Enter the arena" : "Create account & enter"}
        </button>
        {mode === "login" && (
          <p className="muted small">
            New to the arena? Choose <strong>Create account</strong> above.
          </p>
        )}
      </form>
    </div>
  );
}
