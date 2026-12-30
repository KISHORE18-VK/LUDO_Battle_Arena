/* Offline pass-and-play screen: local setup + hot-seat battle. */

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import GameScreen from "@/features/game/GameScreen";
import { BALANCED_HOUSES, HOUSES } from "@/game/board";
import { mergeEvents } from "@/game/events";
import {
  chooseLocalBotAction,
  isLocalBotTurn,
} from "@/game/localAi";
import {
  createLocalMatch,
  isLocalDecisionExpired,
  localEvents,
  localMove,
  localRoll,
  localSkip,
  mulberry32,
  type LocalTeamInput,
} from "@/game/localEngine";
import type { EventView, HouseId, LocalMatchView, MoveRoute } from "@/types";

export interface LocalGameProps {
  onExit: () => void;
}

interface TeamDraft {
  house: HouseId;
  playerCount: 1 | 2;
  names: [string, string];
  bots: [boolean, boolean];
}

const DEFAULT_NAMES: Array<[string, string]> = [
  ["", ""],
  ["", ""],
  ["", ""],
  ["", ""],
  ["", ""],
  ["", ""],
];

function freshDraft(house: HouseId, index: number): TeamDraft {
  return {
    house,
    playerCount: 1,
    names: [...DEFAULT_NAMES[index]] as [string, string],
    bots: [false, false],
  };
}

function makeDrafts(previous: TeamDraft[], count: number): TeamDraft[] {
  const balanced = BALANCED_HOUSES[count] ?? BALANCED_HOUSES[2];
  const used = new Set<HouseId>();
  const next: TeamDraft[] = [];
  for (let index = 0; index < count; index += 1) {
    const existing = previous[index];
    let draft: TeamDraft;
    if (existing && !used.has(existing.house) && balanced.includes(existing.house)) {
      draft = existing;
    } else {
      const house = balanced.find((candidate) => !used.has(candidate)) ?? HOUSES[index].id;
      draft = existing ? { ...existing, house } : freshDraft(house, index);
    }
    used.add(draft.house);
    next.push(draft);
  }
  return next;
}

function defaultName(index: number, seat: number, playerCount: number): string {
  return playerCount > 1 ? `Player ${index + 1}${seat === 0 ? "A" : "B"}` : `Player ${index + 1}`;
}

const BOT_NAMES_BY_HOUSE: Record<HouseId, [string, string]> = {
  VALKYRIE: ["Sigrun", "Brynhild"],
  DRAKONIS: ["Drakar", "Ember"],
  NORTHWOLF: ["Fenrir", "Skadi"],
  ELDERGROVE: ["Rowan", "Thorne"],
  ARCANUM: ["Rune", "Mystra"],
  IRONCLAD: ["Bastion", "Forge"],
};

function defaultBotName(
  houseId: HouseId,
  _index: number,
  seat: number,
  _playerCount: number,
): string {
  const names = BOT_NAMES_BY_HOUSE[houseId] ?? ["Sigrun", "Brynhild"];
  return names[seat] ?? names[0];
}

function toTeamInputs(drafts: TeamDraft[]): LocalTeamInput[] {
  return drafts.map((draft, index) => {
    const house = HOUSES.find((candidate) => candidate.id === draft.house) ?? HOUSES[0];
    const players = Array.from({ length: draft.playerCount }, (_, seat) => {
      const isBot = draft.bots[seat];
      return {
        name:
          draft.names[seat].trim() ||
          (isBot
            ? defaultBotName(house.id, index, seat, draft.playerCount)
            : defaultName(index, seat, draft.playerCount)),
        is_bot: isBot,
      };
    });
    return { house: house.id, name: house.name, players };
  });
}

export default function LocalGame({ onExit }: LocalGameProps) {
  const [match, setMatch] = useState<LocalMatchView | null>(null);
  const matchRef = useRef<LocalMatchView | null>(null);
  const [events, setEvents] = useState<EventView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const rngRef = useRef<() => number>(Math.random);
  const lastTeamsRef = useRef<LocalTeamInput[] | null>(null);

  // Setup form state
  const [teamCount, setTeamCount] = useState(2);
  const [drafts, setDrafts] = useState<TeamDraft[]>(() => makeDrafts([], 2));
  const [friendlyFire, setFriendlyFire] = useState(false);
  // Chosen/primary local house used for viewer-anchored orientation. "neutral"
  // keeps the canonical top-down view; in battle this can be toggled freely.
  const [setupViewTeam, setSetupViewTeam] = useState<number | "neutral">(0);
  const [viewHouseIndex, setViewHouseIndex] = useState<number | null>(null);

  const houseOptions = useMemo(() => HOUSES.map((house) => house.id), []);

  const changeTeamCount = (count: number) => {
    const clamped = Math.min(6, Math.max(2, count));
    setTeamCount(clamped);
    setDrafts((current) => makeDrafts(current, clamped));
    setSetupViewTeam((current) =>
      typeof current === "number" && current >= clamped ? 0 : current,
    );
  };

  const updateDraft = (index: number, patch: Partial<TeamDraft>) => {
    setDrafts((current) =>
      current.map((draft, candidate) => (candidate === index ? { ...draft, ...patch } : draft)),
    );
  };

  const updateName = (index: number, seat: 0 | 1, value: string) => {
    setDrafts((current) =>
      current.map((draft, candidate) => {
        if (candidate !== index) return draft;
        const names: [string, string] = [draft.names[0], draft.names[1]];
        names[seat] = value;
        return { ...draft, names };
      }),
    );
  };

  const updateBot = (index: number, seat: 0 | 1, value: boolean) => {
    setDrafts((current) =>
      current.map((draft, candidate) => {
        if (candidate !== index) return draft;
        const bots: [boolean, boolean] = [draft.bots[0], draft.bots[1]];
        bots[seat] = value;
        return { ...draft, bots };
      }),
    );
  };

  const beginMatch = (teams: LocalTeamInput[], friendly: boolean) => {
    const seed = Math.floor(Math.random() * 1_000_000_000);
    const rng = mulberry32(seed);
    const created = createLocalMatch({
      teams,
      friendlyFire: friendly,
      seed,
      rng,
      name: "Local Pass & Play",
    });
    rngRef.current = rng;
    lastTeamsRef.current = teams;
    matchRef.current = created;
    setMatch(created);
    setEvents(localEvents(created));
    setError(null);
    const chosenTeam =
      typeof setupViewTeam === "number" ? teams[setupViewTeam] : undefined;
    const chosenHouse = chosenTeam
      ? HOUSES.find((house) => house.id === chosenTeam.house)
      : undefined;
    setViewHouseIndex(typeof chosenHouse?.index === "number" ? chosenHouse.index : null);
  };

  const handleStart = (event: FormEvent) => {
    event.preventDefault();
    const houses = drafts.map((draft) => draft.house);
    if (new Set(houses).size !== houses.length) {
      setError("Each team must control a different house. Pick distinct houses to begin.");
      return;
    }
    try {
      beginMatch(toTeamInputs(drafts), friendlyFire);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to start the local battle");
    }
  };

  const applyOutcome = (next: LocalMatchView, newEvents: EventView[]) => {
    matchRef.current = next;
    setMatch(next);
    setEvents((previous) => mergeEvents(previous, newEvents));
  };

  /** Advance an expired local turn instead of trapping the player on it. */
  const expireIfNeeded = (current: LocalMatchView): boolean => {
    if (!isLocalDecisionExpired(current)) return false;
    const outcome = localSkip(current, "DECISION_TIMEOUT");
    applyOutcome(outcome.match, outcome.events);
    setError(null);
    return true;
  };

  const handleRoll = () => {
    const current = matchRef.current;
    if (!current || isLocalBotTurn(current)) return;
    try {
      if (expireIfNeeded(current)) return;
      const outcome = localRoll(current, rngRef.current);
      applyOutcome(outcome.match, outcome.events);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to roll the dice");
    }
  };

  const handleMove = (tokenIndex: number, route?: MoveRoute) => {
    const current = matchRef.current;
    if (!current || isLocalBotTurn(current)) return;
    try {
      if (expireIfNeeded(current)) return;
      const outcome = localMove(current, tokenIndex, route);
      applyOutcome(outcome.match, outcome.events);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to move that token");
    }
  };

  const handleSkip = () => {
    const current = matchRef.current;
    if (!current || isLocalBotTurn(current)) return;
    try {
      const reason = isLocalDecisionExpired(current) ? "DECISION_TIMEOUT" : "SKIP";
      const outcome = localSkip(current, reason);
      applyOutcome(outcome.match, outcome.events);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to skip the turn");
    }
  };

  const handleRematch = () => {
    if (!lastTeamsRef.current) return;
    beginMatch(lastTeamsRef.current, friendlyFire);
  };

  const handleLeave = () => {
    matchRef.current = null;
    setMatch(null);
    setEvents([]);
    setError(null);
  };

  const localBotTurn = isLocalBotTurn(match);
  const botTurnKey =
    localBotTurn && match?.state
      ? `${match.state.version}:${match.state.phase}:${match.state.current_player_id}`
      : null;

  // Automatically play AI seats with a visible delay so players can see the
  // dice result and coin movement before the next bot action.
  useEffect(() => {
    if (!botTurnKey || !match?.state) return undefined;
    // After a roll: wait for dice animation + result hold so the number is readable.
    // After a move: wait for coin movement before the next roll/action.
    const delayMs = match.state.phase === "AWAITING_MOVE" ? 2800 : 1600;
    const timer = window.setTimeout(() => {
      const live = matchRef.current;
      if (!live || !isLocalBotTurn(live) || !live.state) return;
      try {
        if (isLocalDecisionExpired(live)) {
          const skipped = localSkip(live, "DECISION_TIMEOUT");
          applyOutcome(skipped.match, skipped.events);
          setError(null);
          return;
        }
        const action = chooseLocalBotAction(live);
        if (!action) return;
        if (action.kind === "roll") {
          const outcome = localRoll(live, rngRef.current);
          applyOutcome(outcome.match, outcome.events);
        } else if (action.kind === "move") {
          const outcome = localMove(
            live,
            action.move.token_index,
            action.move.route,
          );
          applyOutcome(outcome.match, outcome.events);
        } else {
          const outcome = localSkip(live, "SKIP");
          applyOutcome(outcome.match, outcome.events);
        }
        setError(null);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Unable to play the AI turn");
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
    // botTurnKey changes on every new decision (version/phase/player).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botTurnKey]);

  if (match) {
    return (
      <GameScreen
        match={match}
        events={events}
        viewerPlayerId={match.state?.current_player_id ?? null}
        canAct={!localBotTurn}
        localMode
        localHouseIndex={viewHouseIndex}
        error={error}
        onDismissError={() => setError(null)}
        onRoll={handleRoll}
        onMove={(move) => handleMove(move.token_index, move.route)}
        onSkip={handleSkip}
        onLeave={handleLeave}
        onRematch={handleRematch}
        leaveLabel="Leave arena"
        sidebarFooter={
          <>
            <p className="muted small local-hint">
              Hot-seat pass &amp; play: hand the device to the player whose name appears above.
              AI seats roll and choose moves automatically.
            </p>
            <div className="local-view-control">
              <label className="field">
                <span>Board view</span>
                <select
                  aria-label="Board view for this device"
                  data-testid="local-board-view"
                  value={viewHouseIndex === null ? "neutral" : String(viewHouseIndex)}
                  onChange={(event) => {
                    const value = event.target.value;
                    setViewHouseIndex(value === "neutral" ? null : Number(value));
                  }}
                >
                  <option value="neutral">Neutral (canonical view)</option>
                  {(match.state?.teams ?? []).map((team) => (
                    <option key={team.id} value={String(team.house_index)}>
                      {team.house_name} at the bottom
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        }
      />
    );
  }

  return (
    <div className="screen setup-screen" data-testid="local-setup">
      <header className="screen-header">
        <div>
          <p className="eyebrow">Offline · single device</p>
          <h2>Local Pass &amp; Play</h2>
          <p className="muted">
            Gather 2–6 houses on one device. Each team shares four tokens; roll, move and capture
            your way to the citadel while the interface keeps score.
          </p>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onExit}>
          ← Back home
        </button>
      </header>

      <form className="panel setup-form" onSubmit={handleStart} noValidate>
        <div className="setup-section">
          <p className="eyebrow">Number of houses</p>
          <div className="segmented" role="group" aria-label="Number of teams">
            {[2, 3, 4, 5, 6].map((count) => (
              <button
                key={count}
                type="button"
                className={`segmented__item ${teamCount === count ? "segmented__item--active" : ""}`}
                aria-pressed={teamCount === count}
                onClick={() => changeTeamCount(count)}
                data-testid={`team-count-${count}`}
              >
                {count}
              </button>
            ))}
          </div>
        </div>

        <div className="setup-teams">
          {drafts.map((draft, index) => {
            const house = HOUSES.find((candidate) => candidate.id === draft.house) ?? HOUSES[0];
            return (
              <fieldset
                key={index}
                className="team-draft"
                style={{ ["--house-colour" as string]: house.colourHex }}
                data-testid={`team-draft-${index}`}
              >
                <legend>
                  <span className="colour-swatch" style={{ background: house.colourHex }} />
                  Team {index + 1}
                </legend>
                <div className="field-row">
                  <label className="field">
                    <span>House</span>
                    <select
                      aria-label={`House for team ${index + 1}`}
                      value={draft.house}
                      onChange={(event) => updateDraft(index, { house: event.target.value as HouseId })}
                    >
                      {houseOptions.map((id) => {
                        const option = HOUSES.find((candidate) => candidate.id === id)!;
                        const takenByOther =
                          id !== draft.house && drafts.some((other) => other.house === id);
                        return (
                          <option key={id} value={id} disabled={takenByOther}>
                            {option.name} ({option.colour})
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <div className="field">
                    <span>Players on this team</span>
                    <div className="segmented segmented--small" role="group" aria-label={`Players for team ${index + 1}`}>
                      {[1, 2].map((count) => (
                        <button
                          key={count}
                          type="button"
                          className={`segmented__item ${draft.playerCount === count ? "segmented__item--active" : ""}`}
                          aria-pressed={draft.playerCount === count}
                          onClick={() => updateDraft(index, { playerCount: count as 1 | 2 })}
                        >
                          {count}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="field-row setup-player-row">
                  {Array.from({ length: draft.playerCount }, (_, seat) => {
                    const isBot = draft.bots[seat];
                    return (
                      <div key={seat} className="setup-player-slot">
                        <label className="field">
                          <span>Player {seat + 1} name</span>
                          <input
                            type="text"
                            maxLength={32}
                            value={draft.names[seat]}
                            placeholder={
                              isBot
                                ? defaultBotName(draft.house, index, seat, draft.playerCount)
                                : defaultName(index, seat, draft.playerCount)
                            }
                            onChange={(event) =>
                              updateName(index, seat as 0 | 1, event.target.value)
                            }
                            aria-label={`Team ${index + 1} player ${seat + 1} name`}
                          />
                        </label>
                        <label className="toggle toggle--inline setup-ai-toggle">
                          <input
                            type="checkbox"
                            checked={isBot}
                            onChange={(event) =>
                              updateBot(index, seat as 0 | 1, event.target.checked)
                            }
                            aria-label={`Team ${index + 1} player ${seat + 1} AI`}
                            data-testid={`team-${index}-player-${seat + 1}-bot`}
                          />
                          <span className="setup-ai-toggle__text">
                            <strong>House AI</strong>
                            <small>Auto-plays this seat</small>
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>

        <div className="field-row">
          <label className="field">
            <span>Your board view</span>
            <select
              aria-label="Your board view"
              data-testid="setup-board-view"
              value={String(setupViewTeam)}
              onChange={(event) => {
                const value = event.target.value;
                setSetupViewTeam(value === "neutral" ? "neutral" : Number(value));
              }}
            >
              <option value="neutral">Neutral (canonical view)</option>
              {drafts.map((draft, index) => {
                const house = HOUSES.find((candidate) => candidate.id === draft.house);
                return (
                  <option key={index} value={String(index)}>
                    Team {index + 1} · {house?.name ?? draft.house} at the bottom
                  </option>
                );
              })}
            </select>
          </label>
        </div>

        <label className="toggle">
          <input
            type="checkbox"
            checked={friendlyFire}
            onChange={(event) => setFriendlyFire(event.target.checked)}
          />
          <span>
            <strong>Enable Friendly Fire</strong>
            <small>Landing on a non-safe cell captures your own teammate&apos;s tokens too.</small>
          </span>
        </label>

        {error && (
          <p className="banner banner--error" role="alert">
            {error}
          </p>
        )}

        <div className="button-row button-row--end">
          <button type="submit" className="btn btn--primary btn--lg" data-testid="start-local">
            Start battle
          </button>
        </div>
      </form>
    </div>
  );
}
