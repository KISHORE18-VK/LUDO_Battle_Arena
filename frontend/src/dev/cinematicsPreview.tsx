/* Local manual-QA preview harness for the capture/victory cinematics.
 * Not part of the production bundle: runs the real GameScreen + director +
 * overlay host against the repository's real MatchView fixture, with buttons
 * that append authoritative-shaped events so the trigger path can be inspected
 * in a browser. Visit /cinematics-preview.html (optionally ?scene=opponent,
 * friendly, victory or podium). */

import { useCallback, useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import GameScreen, { type GameScreenProps } from "@/features/game/GameScreen";
import type { EventView, MatchView, PublicState } from "@/types";
import { CINEMATIC_TIMING } from "@/animations/coins/cinematics";
import fixture from "@/tests/fixtures/backendViews.json";
import "@/styles/index.css";

const views = fixture as unknown as {
  started: MatchView;
  sync_snapshot: { events: EventView[] };
};

/* QA-only slow-motion (e.g. ?pace=2) so screenshot tools with slow software
 * compositing can capture the mid-choreography frame before auto-advance.
 * Production timings are untouched. */
const paceParam = Number(new URLSearchParams(window.location.search).get("pace"));
const pace = Number.isFinite(paceParam) && paceParam > 1 ? Math.min(paceParam, 8) : 1;
if (pace > 1) {
  const timing = CINEMATIC_TIMING as unknown as Record<string, number>;
  for (const key of Object.keys(timing)) {
    if (key !== "transitionGapMs") timing[key] = Math.round(timing[key] * pace);
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const INITIAL_EVENTS = views.sync_snapshot.events.filter((event) => event.seq <= 3);

type Scene = "opponent" | "friendly" | "victory" | "podium";

function buildScene(scene: Scene): {
  match: MatchView;
  events: EventView[];
} {
  const match = clone(views.started);
  const state = match.state as PublicState;
  const events = clone(INITIAL_EVENTS);

  if (scene === "opponent" || scene === "friendly") {
    state.version = (state.version ?? 0) + 1;
    state.last_event_seq = 4;
    if (scene === "friendly") state.friendly_fire = true;
    events.push({
      seq: 4,
      type: scene === "friendly" ? "FriendlyFireCapture" : "TokenCaptured",
      payload:
        scene === "friendly"
          ? {
              captured_team_id: "team_1",
              captured_token_id: "team_1:token:2",
              captured_token_index: 2,
              captured_by_team_id: "team_1",
              captured_by_token_id: "team_1:token:1",
              cell: 20,
              from_progress: 20,
              kind: "FRIENDLY_FIRE",
            }
          : {
              captured_team_id: "team_2",
              captured_token_id: "team_2:token:1",
              captured_token_index: 1,
              captured_by_team_id: "team_1",
              captured_by_token_id: "team_1:token:2",
              cell: 17,
              from_progress: 17,
              kind: "OPPONENT",
            },
    });
    return { match, events };
  }

  const championId = scene === "victory" ? "team_2" : "team_3";
  const champion = state.teams.find((team) => team.id === championId);
  if (champion) {
    champion.name = scene === "victory" ? "Azure Flight" : "Tundra Pack";
    champion.completed = true;
    champion.finished_count = 4;
  }
  const place = scene === "victory" ? 1 : 2;
  state.placements = [
    {
      place,
      team_id: championId,
      method: scene === "victory" ? "FINISHED" : "REMAINING",
      finished_tokens: 4,
      progress_score: 268,
      at_event_seq: 4,
    } as PublicState["placements"][number],
  ];
  if (scene === "victory") {
    state.status = "COMPLETED";
    state.termination_reason = "PLACEMENTS_DETERMINED";
    match.status = "COMPLETED";
  }
  state.version = (state.version ?? 0) + 1;
  state.last_event_seq = scene === "victory" ? 6 : 5;
  events.push({
    seq: 4,
    type: "TeamCompleted",
    payload: {
      team_id: championId,
      team_name: champion?.name,
      house_index: champion?.house_index,
      place,
      finished_count: 4,
      round: 4,
      opportunity_number: 2,
    },
  });
  events.push({
    seq: 5,
    type: "TeamPlaced",
    payload: {
      place,
      team_id: championId,
      team_name: champion?.name,
      house_index: champion?.house_index,
      method: scene === "victory" ? "FINISHED" : "REMAINING",
      finished_tokens: 4,
      progress_score: 268,
    },
  });
  if (scene === "victory") {
    events.push({
      seq: 6,
      type: "MatchFinished",
      payload: {
        match_id: match.match_id,
        reason: "PLACEMENTS_DETERMINED",
        winner_team_id: championId,
        placements: state.placements,
      },
    });
  }
  return { match, events };
}

function Preview() {
  const initialScene = (() => {
    const value = new URLSearchParams(window.location.search).get("scene");
    return value === "friendly" || value === "victory" || value === "podium"
      ? value
      : value === "opponent"
        ? "opponent"
        : null;
  })();
  // Always mount on the baseline snapshot so the director sees the scene's
  // events as live additions (never as historical backfill).
  const initial = useRef({
    match: clone(views.started),
    events: clone(INITIAL_EVENTS),
  }).current;
  const [session, setSession] = useState(initial);

  const trigger = useCallback((scene: Scene) => {
    setSession(buildScene(scene));
  }, []);

  useEffect(() => {
    if (!initialScene) return undefined;
    const handle = window.setTimeout(() => trigger(initialScene), 120);
    return () => window.clearTimeout(handle);
  }, [initialScene, trigger]);

  const noop = useCallback(() => undefined, []);
  const props: GameScreenProps = {
    match: session.match,
    events: session.events,
    viewerPlayerId: "player-host",
    canAct: true,
    localMode: false,
    connection: "open",
    onRoll: noop,
    onMove: noop,
    onSkip: noop,
    onLeave: noop,
    onAbandon: noop,
    onTerminate: noop,
    onResync: noop,
    onRematch: noop,
    onDismissError: noop,
  };

  const hideNav = new URLSearchParams(window.location.search).get("nav") === "0";
  return (
    <>
      {hideNav ? null : (
      <div
        style={{
          position: "fixed",
          top: 8,
          right: 8,
          zIndex: 1000,
          display: "flex",
          gap: 6,
          flexWrap: "wrap",
          maxWidth: 360,
          fontFamily: "system-ui, sans-serif",
        }}
      >
        {(["opponent", "friendly", "victory", "podium"] as const).map((scene) => (
          <button
            key={scene}
            type="button"
            data-preview-scene={scene}
            onClick={() => trigger(scene)}
            style={{
              padding: "4px 8px",
              fontSize: 12,
              borderRadius: 6,
              border: "1px solid #555",
              background: "#111",
              color: "#eee",
              cursor: "pointer",
            }}
          >
            {scene}
          </button>
        ))}
      </div>
      )}
      <GameScreen {...props} />
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(<Preview />);
