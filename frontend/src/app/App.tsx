/* Ludo Battle Arena application shell: home, offline pass-and-play and the
 * online arena (authentication, hub, lobby and realtime battle screen). */

import { useState } from "react";
import LocalGame from "@/features/game/LocalGame";
import OnlineArea from "@/features/online/OnlineArea";
import { clearSession, loadSession } from "@/features/online/session";
import { authApi } from "@/services/api";
import type { Session } from "@/types";

type Screen = "home" | "local" | "online";

const FEATURES: Array<{ title: string; body: string; accent: string }> = [
  {
    title: "Six rival houses",
    accent: "#e63946",
    body: "Valkyrie, Drakonis, Northwolf, Eldergrove, Arcanum and Ironclad fight around a 78-cell ring with private home lanes and protected safe cells.",
  },
  {
    title: "Live, server-authoritative battles",
    accent: "#2f6fed",
    body: "Dice, moves, captures, bonus rolls and placements are decided on the arena server, streamed over WebSockets and restored automatically after a dropped connection.",
  },
  {
    title: "Fair by design",
    accent: "#e0b414",
    body: "Roll a six, capture a rival or bring a token home to earn one bonus roll. Three sixes in a row forfeit the turn. First house home takes first place while the others battle on.",
  },
];

export default function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  // A persisted authenticated session enters the online recovery gate first,
  // preventing a refresh from briefly routing the player to the home screen.
  const [screen, setScreen] = useState<Screen>(() => (session ? "online" : "home"));

  const handleLogout = async () => {
    const current = session;
    clearSession();
    setSession(null);
    if (current) {
      try {
        await authApi.logout(current.refreshToken);
      } catch {
        // Best-effort token revocation; the local session is already cleared.
      }
    }
  };

  return (
    <div className="app-shell">
      <div className="app-backdrop" aria-hidden="true">
        <span className="app-backdrop__orb app-backdrop__orb--one" />
        <span className="app-backdrop__orb app-backdrop__orb--two" />
        <span className="app-backdrop__orb app-backdrop__orb--three" />
      </div>

      <header className="app-header">
        <button
          type="button"
          className="brand"
          onClick={() => setScreen("home")}
          aria-label="Ludo Battle Arena home"
        >
          <span className="brand__crest" aria-hidden="true">
            ♛
          </span>
          <span className="brand__title">Ludo Battle Arena</span>
        </button>

        <nav className="app-nav" aria-label="Primary">
          <button
            type="button"
            className={`nav-link ${screen === "home" ? "nav-link--active" : ""}`}
            onClick={() => setScreen("home")}
            aria-current={screen === "home" ? "page" : undefined}
          >
            Home
          </button>
          <button
            type="button"
            className={`nav-link ${screen === "local" ? "nav-link--active" : ""}`}
            onClick={() => setScreen("local")}
            aria-current={screen === "local" ? "page" : undefined}
          >
            Pass &amp; Play
          </button>
          <button
            type="button"
            className={`nav-link ${screen === "online" ? "nav-link--active" : ""}`}
            onClick={() => setScreen("online")}
            aria-current={screen === "online" ? "page" : undefined}
          >
            Online Arena
          </button>
        </nav>

        {session && (
          <div className="user-chip" data-testid="user-chip">
            <span className="user-chip__avatar" aria-hidden="true">
              {session.displayName.slice(0, 1).toUpperCase()}
            </span>
            <span className="user-chip__name">{session.displayName}</span>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => void handleLogout()}>
              Sign out
            </button>
          </div>
        )}
      </header>

      <main className="app-main">
        {screen === "home" && (
          <section className="home" data-testid="home-screen">
            <div className="home-hero">
              <p className="eyebrow">Six houses · One citadel</p>
              <h1>
                Ludo Battle Arena
                <span className="home-hero__sub">Command your house. Claim the citadel.</span>
              </h1>
              <p className="home-hero__lead">
                A premium battle-royale twist on classic Ludo. Rally your house around the ring,
                outroll your rivals, capture their tokens and race all four home before anyone else.
                Play offline on one device or command your house online against friends anywhere.
              </p>
              <div className="home-hero__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--lg"
                  onClick={() => setScreen("online")}
                >
                  Enter Online Arena
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--lg"
                  onClick={() => setScreen("local")}
                >
                  Play Local Pass &amp; Play
                </button>
              </div>
              <ul className="home-hero__chips" aria-label="Highlights">
                <li>2–6 houses</li>
                <li>Up to 2 players per team</li>
                <li>78-cell balanced board</li>
                <li>60-second reconnect shield</li>
              </ul>
            </div>

            <div className="home-hero__emblem" aria-hidden="true">
              <div className="emblem-ring emblem-ring--outer" />
              <div className="emblem-ring emblem-ring--middle" />
              <div className="emblem-ring emblem-ring--inner" />
              <div className="emblem-core">♛</div>
              <span className="emblem-gem emblem-gem--red" />
              <span className="emblem-gem emblem-gem--blue" />
              <span className="emblem-gem emblem-gem--green" />
              <span className="emblem-gem emblem-gem--yellow" />
              <span className="emblem-gem emblem-gem--purple" />
              <span className="emblem-gem emblem-gem--orange" />
            </div>

            <div className="home-features">
              {FEATURES.map((feature) => (
                <article
                  key={feature.title}
                  className="feature-card"
                  style={{ ["--feature-accent" as string]: feature.accent }}
                >
                  <span className="feature-card__mark" aria-hidden="true" />
                  <h2>{feature.title}</h2>
                  <p>{feature.body}</p>
                </article>
              ))}
            </div>

            <section className="home-rules panel" aria-label="How to play">
              <h2>How a turn unfolds</h2>
              <ol className="rules-list">
                <li>
                  <strong>Roll the dice.</strong> A 1 or 6 lets you release a token from base —
                  or advance a token already on the board.
                </li>
                <li>
                  <strong>Move a token.</strong> Land on a rival on a non-safe cell to send it back
                  to base. Safe cells protect every token standing on them.
                </li>
                <li>
                  <strong>Earn bonus rolls.</strong> Rolling a six, capturing a rival or bringing a
                  token home grants one extra roll. Three sixes in a row forfeit the turn.
                </li>
                <li>
                  <strong>Enter your lane.</strong> Pass your house's home entry, then march down your
                  private lane — exact rolls only — to bring all four tokens home.
                </li>
                <li>
                  <strong>Rank the houses.</strong> The first house home takes first place; the
                  battle continues until every placement is decided.
                </li>
              </ol>
            </section>
          </section>
        )}

        {screen === "local" && <LocalGame onExit={() => setScreen("home")} />}

        {screen === "online" && (
          <OnlineArea session={session} onSessionChange={setSession} />
        )}
      </main>

      <footer className="app-footer">
        <span>Ludo Battle Arena · G-2 Balanced 78 board</span>
        <span>Local mode runs entirely in your browser. Online battles are decided by the arena server.</span>
      </footer>
    </div>
  );
}
