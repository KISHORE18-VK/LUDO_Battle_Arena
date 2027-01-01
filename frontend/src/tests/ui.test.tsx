/* Component tests against real backend-shaped MatchView fixtures:
 * Dice, Board (SVG geometry + interaction), GameScreen and LobbyView. */

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Board from "@/components/Board";
import { LANE_PROGRESS_OFFSET, SAFE_CELLS } from "@/game/board";
import { laneCellAt } from "@/features/game/board/homeLaneLayout";
import Dice from "@/components/Dice";
import GameScreen, { type GameScreenProps } from "@/features/game/GameScreen";
import LobbyView from "@/features/online/LobbyView";
import fixture from "./fixtures/backendViews.json";
import type {
  ActionResponse,
  CapturePrediction,
  EventView,
  InvitePreview,
  LegalMove,
  MatchView,
  SyncPayload,
} from "@/types";

interface FixtureShape {
  matchId: string;
  lobby_host: MatchView;
  lobby_joined: MatchView;
  preview: InvitePreview;
  started: MatchView;
  rolled: ActionResponse;
  moved: ActionResponse;
  bonus_rolled: ActionResponse;
  bonus_moved: ActionResponse;
  team2_turn: MatchView;
  team2_view_turn: MatchView;
  sync_snapshot: SyncPayload;
  terminated: ActionResponse;
}

const views = fixture as unknown as FixtureShape;
const HOST = "player-host";
const SECOND = "player-2";
const TEAM2_PLAYER = "player-4";

function eventsUpTo(seq: number): EventView[] {
  return views.sync_snapshot.events.filter((event) => event.seq <= seq);
}

function cloneMatch(match: MatchView): MatchView {
  return JSON.parse(JSON.stringify(match)) as MatchView;
}

function capturePrediction(patch: Partial<CapturePrediction> = {}): CapturePrediction {
  return {
    kind: "OPPONENT",
    team_id: "team_2",
    token_id: "team_2:token:0",
    token_index: 0,
    cell: 5,
    from_progress: 5,
    ...patch,
  };
}

/* ------------------------------- Dice ---------------------------------- */

describe("Dice", () => {
  it("shows a question mark and an accessible label before a roll", () => {
    render(<Dice value={null} />);
    const die = screen.getByTestId("dice");
    expect(die).toHaveAttribute("data-value", "");
    expect(die).toHaveAttribute("aria-label", "Die not rolled");
    expect(die).toHaveClass("dice", "dice--lg");
    expect(die.querySelector("text")?.textContent).toBe("?");
    expect(die.querySelectorAll("circle")).toHaveLength(0);
  });

  it.each([1, 2, 3, 4, 5, 6])("draws two pips per value for a %i", (value) => {
    render(<Dice value={value} />);
    const die = screen.getByTestId("dice");
    expect(die).toHaveAttribute("data-value", String(value));
    expect(die).toHaveAttribute("aria-label", `Die showing ${value}`);
    expect(die.querySelectorAll("circle")).toHaveLength(value * 2);
    expect(die.querySelector("text")).toBeNull();
  });

  it("applies size, rolling and custom label props", () => {
    render(<Dice value={6} size="md" rolling label="Bonus die" />);
    const die = screen.getByTestId("dice");
    expect(die).toHaveClass("dice--md", "dice--rolling");
    expect(die).toHaveAttribute("aria-label", "Bonus die");
  });
});

/* ------------------------------- Board --------------------------------- */

describe("Board geometry", () => {
  const teams = views.started.teams;

  it("renders 60 square-grid cells, 12 safe cells, 6 house triangles, 6 bases and 36 lane cells", () => {
    render(<Board teams={teams} />);
    expect(screen.getByTestId("arena-board")).toHaveAttribute("aria-label", "Ludo Battle Arena board");

    const cells = screen.getAllByTestId("track-cell");
    expect(cells).toHaveLength(60);
    expect(cells.map((cell) => Number(cell.getAttribute("data-cell")))).toEqual(
      Array.from({ length: 60 }, (_, index) => index),
    );
    const safe = cells
      .filter((cell) => cell.getAttribute("data-safe") === "true")
      .map((cell) => Number(cell.getAttribute("data-cell")));
    expect(safe).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
    const sectors = new Set(cells.map((cell) => Number(cell.getAttribute("data-sector"))));
    expect([...sectors].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    const trackSections = screen.getAllByTestId("track-section");
    expect(trackSections).toHaveLength(6);
    for (const sector of sectors) {
      expect(cells.filter((cell) => cell.getAttribute("data-sector") === String(sector))).toHaveLength(10);
      expect(trackSections.find((section) => section.getAttribute("data-sector") === String(sector))?.querySelectorAll("[data-testid='track-cell']")).toHaveLength(10);
    }
    expect(screen.getAllByTestId("safe-star").map((star) => Number(star.getAttribute("data-cell")))).toEqual(
      [...SAFE_CELLS].filter((cell) => cell % 10 !== 0).sort((a, b) => a - b),
    );
    expect(screen.getAllByTestId("start-marker").map((marker) => Number(marker.getAttribute("data-cell")))).toEqual(
      [0, 10, 20, 30, 40, 50],
    );
    expect(screen.getAllByTestId("gateway-marker").map((marker) => Number(marker.getAttribute("data-cell")))).toEqual(
      [9, 19, 29, 39, 49, 59],
    );

    const houseSectors = screen.getAllByTestId("house-sector");
    expect(houseSectors.map((sector) => sector.getAttribute("data-house"))).toEqual([
      "VALKYRIE",
      "DRAKONIS",
      "NORTHWOLF",
      "ELDERGROVE",
      "ARCANUM",
      "IRONCLAD",
    ]);
    // The started fixture only uses three houses, so the other three are dimmed.
    expect(houseSectors.map((sector) => sector.getAttribute("data-active"))).toEqual([
      "true",
      "true",
      "true",
      "false",
      "false",
      "false",
    ]);
    expect(screen.getAllByTestId("house-sector")).toHaveLength(6);
    expect(screen.getAllByTestId("central-sector")).toHaveLength(6);
    expect(screen.getAllByTestId("home-lane")).toHaveLength(6);
    const laneCells = screen.getAllByTestId("lane-cell");
    expect(laneCells).toHaveLength(36);
    for (const house of ["VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM", "IRONCLAD"]) {
      const lane = laneCells.filter((cell) => cell.getAttribute("data-house") === house);
      expect(lane).toHaveLength(6);
      expect(lane.filter((cell) => cell.getAttribute("data-lane-index") === "5")).toHaveLength(1);
      expect(lane.filter((cell) => cell.getAttribute("data-lane-index") !== "5")).toHaveLength(5);
    }
  });

  it("draws one token per team token anchored on base slots", () => {
    render(<Board teams={teams} />);
    const tokens = screen.getAllByTestId("token");
    expect(tokens).toHaveLength(12);
    expect(tokens.every((token) => token.getAttribute("data-token-state") === "BASE")).toBe(true);

    // Base tokens occupy four distinct slots per house, so transforms differ.
    const team1 = tokens.filter((token) => token.getAttribute("data-team-id") === "team_1");
    expect(team1).toHaveLength(4);
    expect(new Set(team1.map((token) => token.getAttribute("transform"))).size).toBe(4);

    // Base tokens are not interactive without legal moves.
    expect(tokens.every((token) => token.getAttribute("role") === null)).toBe(true);
    expect(tokens[0].getAttribute("aria-label")).toBe("Valkyrie token 1 (base)");
  });

  it("dims inactive houses when activeHouseIndices excludes them", () => {
    render(<Board teams={teams} activeHouseIndices={[0, 2]} />);
    const houseSectors = screen.getAllByTestId("house-sector");
    expect(houseSectors.map((sector) => sector.getAttribute("data-active"))).toEqual([
      "true",
      "false",
      "true",
      "false",
      "false",
      "false",
    ]);
  });

  it("marks tokens movable and renders one shared base-exit marker on the start cell", () => {
    const onTokenClick = vi.fn();
    render(
      <Board
        teams={teams}
        legalMoves={views.rolled.match.legal_moves}
        onTokenClick={onTokenClick}
      />,
    );
    const tokens = screen.getAllByTestId("token");
    const movable = tokens.filter((token) => token.classList.contains("token--movable"));
    expect(movable).toHaveLength(4);
    expect(movable.every((token) => token.getAttribute("role") === "button")).toBe(true);
    expect(movable.every((token) => token.getAttribute("tabindex") === "0")).toBe(true);
    expect(movable.every((token) => token.querySelector(".token-halo") !== null)).toBe(true);

    // All four base exits land on the team's start cell: one shared destination marker.
    expect(screen.getAllByTestId("move-target")).toHaveLength(1);

    const token2 = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:2")!;
    fireEvent.click(token2);
    expect(onTokenClick).toHaveBeenCalledWith("team_1", 2);

    const token0 = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:0")!;
    fireEvent.keyDown(token0, { key: "Enter" });
    expect(onTokenClick).toHaveBeenLastCalledWith("team_1", 0);
    fireEvent.keyDown(token0, { key: " " });
    expect(onTokenClick).toHaveBeenLastCalledWith("team_1", 0);
    fireEvent.keyDown(token0, { key: "Escape" });
    expect(onTokenClick).toHaveBeenCalledTimes(3);
  });

  it("does not make tokens interactive when no click handler is provided", () => {
    render(<Board teams={teams} legalMoves={views.rolled.match.legal_moves} />);
    expect(
      screen.getAllByTestId("token").every((token) => token.getAttribute("role") === null),
    ).toBe(true);
  });

  it("shows selection, capture-highlight and last-moved classes with a selected halo", () => {
    const movedTeams = views.moved.match.teams;
    render(
      <Board
        teams={movedTeams}
        legalMoves={views.bonus_rolled.match.legal_moves}
        selectedTokenId="team_1:token:0"
        highlightedTokenIds={["team_2:token:1"]}
        lastMovedTokenId="team_1:token:0"
        onTokenClick={() => undefined}
      />,
    );
    const tokens = screen.getAllByTestId("token");
    const selected = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:0")!;
    expect(selected).toHaveClass("token--movable", "token--selected", "token--moved");
    expect(selected.querySelector(".token-halo--selected")).not.toBeNull();
    expect(selected.getAttribute("aria-label")).toBe("Valkyrie token 1 (main track)");
    expect(selected.getAttribute("data-cell")).toBe("0");

    const captured = tokens.find((token) => token.getAttribute("data-token-id") === "team_2:token:1")!;
    expect(captured).toHaveClass("token--captured");
  });

  it("fans same-team stacks on a track cell and handles lane/finish destination markers", () => {
    const stacked = cloneMatch(views.started);
    const team1 = stacked.teams[0];
    team1.tokens[0] = { ...team1.tokens[0], state: "MAIN_TRACK", progress: 5, cell: 5 };
    team1.tokens[1] = { ...team1.tokens[1], state: "MAIN_TRACK", progress: 5, cell: 5 };
    team1.tokens[2] = { ...team1.tokens[2], state: "HOME_LANE", progress: 62, cell: null };
    team1.tokens[3] = { ...team1.tokens[3], state: "FINISHED", progress: 65, cell: null };
    const laneMove: LegalMove = {
      token_index: 2,
      token_id: "team_1:token:2",
      team_id: "team_1",
      route: "HOME_LANE",
      from_state: "HOME_LANE",
      from_progress: 62,
      from_cell: null,
      to_state: "FINISHED",
      to_progress: 65,
      to_cell: null,
      to_lane_index: 5,
      dice_value: 3,
      finishes: true,
      exits_base: false,
      enters_lane: false,
      captures: [],
    };
    render(<Board teams={stacked.teams} legalMoves={[laneMove]} />);
    const tokens = screen.getAllByTestId("token");
    const t0 = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:0")!;
    const t1 = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:1")!;
    expect(t0.getAttribute("transform")).not.toBe(t1.getAttribute("transform"));
    // Track stack offsets are radial fans around cell 5 (radius 300, angle 33deg).
    expect(t0.getAttribute("transform")).toMatch(/^translate\([\d.]+ [\d.]+\)$/);

    const t2 = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:2")!;
    expect(t2).toHaveClass("token--lane", "token--movable");
    expect(t2.querySelector(".token-halo")).not.toBeNull();
    const t3 = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:3")!;
    expect(t3).toHaveClass("token--finished");
    expect(t3.textContent).toContain("★");
    // One destination marker at the citadel lane finish.
    expect(screen.getAllByTestId("move-target")).toHaveLength(1);
  });
});

/* ----------------------------- GameScreen ------------------------------ */

interface GameHandlers {
  onRoll: ReturnType<typeof vi.fn>;
  onMove: ReturnType<typeof vi.fn>;
  onSkip: ReturnType<typeof vi.fn>;
  onLeave: ReturnType<typeof vi.fn>;
  onAbandon: ReturnType<typeof vi.fn>;
  onTerminate: ReturnType<typeof vi.fn>;
  onResync: ReturnType<typeof vi.fn>;
  onRematch: ReturnType<typeof vi.fn>;
  onDismissError: ReturnType<typeof vi.fn>;
}

function renderGame(overrides: Partial<GameScreenProps> = {}) {
  const handlers: GameHandlers = {
    onRoll: vi.fn(),
    onMove: vi.fn(),
    onSkip: vi.fn(),
    onLeave: vi.fn(),
    onAbandon: vi.fn(),
    onTerminate: vi.fn(),
    onResync: vi.fn(),
    onRematch: vi.fn(),
    onDismissError: vi.fn(),
  };
  const props: GameScreenProps = {
    match: views.started,
    events: eventsUpTo(views.started.last_event_seq),
    viewerPlayerId: HOST,
    canAct: true,
    connection: "open",
    ...handlers,
    ...overrides,
  };
  const view = render(<GameScreen {...props} />);
  return { ...handlers, props, ...view };
}

describe("GameScreen on the viewer's turn", () => {
  it("shows the arena header, live connection pill, dice and roll control", () => {
    const { onRoll } = renderGame();
    expect(screen.getByTestId("game-screen")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Friday Night Arena" })).toBeInTheDocument();
    expect(screen.getByText("Private Room")).toBeInTheDocument();
    expect(screen.getByText("Round 1 · Turn 1")).toBeInTheDocument();
    const status = screen.getByTestId("connection-status");
    expect(status).toHaveAttribute("data-status", "open");
    expect(status).toHaveTextContent("Live");
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "");
    expect(screen.getByTestId("match-clock")).toHaveTextContent("Battle clock");
    expect(screen.getByTestId("match-clock")).toHaveTextContent("limit 90 min");
    expect(screen.getByText("Astra's turn")).toBeInTheDocument();
    expect(screen.getByText("Roll the dice to begin the turn.")).toBeInTheDocument();

    const roll = screen.getByTestId("roll-button");
    expect(roll).toHaveTextContent("Roll dice");
    expect(roll).toBeEnabled();
    fireEvent.click(roll);
    expect(onRoll).toHaveBeenCalledTimes(1);
    // No move options or reconnect/offline banners in a healthy live turn.
    expect(screen.queryByTestId("move-list")).not.toBeInTheDocument();
    expect(screen.queryByTestId("reconnect-banner")).not.toBeInTheDocument();
    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();

    // Standings live in an on-demand Houses dropdown.
    expect(screen.queryByTestId("standing-row")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("houses-toggle"));
    const rows = screen.getAllByTestId("standing-row");
    expect(rows.map((row) => row.getAttribute("data-team-id"))).toEqual([
      "team_1",
      "team_2",
      "team_3",
    ]);
    expect(within(rows[0]).getByText("turn")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Astra · Boreas")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Ddraig · Ceto")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Eir")).toBeInTheDocument();

    // The battle log is a dropdown that narrates startup events (newest first).
    expect(screen.queryByTestId("event-log")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("log-toggle"));
    expect(screen.getByTestId("houses-toggle")).toHaveAttribute("aria-expanded", "false");
    const log = screen.getByTestId("event-log");
    const items = within(log).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Astra's turn — round 1.");
    expect(items[2]).toHaveTextContent("The battle begins — 3 houses enter the arena.");
  });

  it("places the roll control and move options directly on the board, not in the sidebar", () => {
    renderGame();
    const surface = document.querySelector(".board-surface");
    expect(surface).not.toBeNull();
    const roll = screen.getByTestId("roll-button");
    expect(surface?.contains(roll)).toBe(true);
    expect(document.querySelector(".game-sidebar [data-testid='roll-button']")).toBeNull();
  });

  it("removes the sidebar and keeps skip plus on-demand dropdowns in the top toolbar", () => {
    const { onSkip } = renderGame();
    expect(document.querySelector(".game-sidebar")).toBeNull();
    const toolbar = screen.getByRole("region", { name: "Battle controls" });
    expect(toolbar).toContainElement(screen.getByTestId("skip-button"));
    expect(toolbar).toContainElement(screen.getByTestId("log-toggle"));
    expect(toolbar).toContainElement(screen.getByTestId("houses-toggle"));
    expect(toolbar).toContainElement(screen.getByTestId("match-menu-toggle"));
    // The action log is closed until requested.
    expect(screen.queryByTestId("event-log")).not.toBeInTheDocument();
    expect(screen.getByTestId("log-toggle")).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(screen.getByTestId("log-toggle"));
    expect(screen.getByTestId("log-toggle")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("event-log")).toBeInTheDocument();

    // Opening another popover swaps the active panel.
    fireEvent.click(screen.getByTestId("houses-toggle"));
    expect(screen.getByTestId("log-toggle")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("event-log")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("standing-row").length).toBeGreaterThan(0);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("standing-row")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("skip-button"));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("renders clickable destination options inside the board surface", () => {
    renderGame({
      match: views.rolled.match,
      events: [...eventsUpTo(3), ...views.rolled.events],
    });
    const surface = document.querySelector(".board-surface");
    const options = screen.getAllByTestId("move-option");
    expect(options).toHaveLength(4);
    expect(options.every((option) => surface?.contains(option))).toBe(true);
    expect(document.querySelector(".game-sidebar [data-testid='move-option']")).toBeNull();
  });

  it("disables the roll button and shows a waiting hint for other viewers", () => {
    const { onRoll } = renderGame({ viewerPlayerId: SECOND });
    expect(screen.getByTestId("roll-button")).toBeDisabled();
    expect(screen.getByText("Waiting for Astra (Valkyrie) to act.")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("roll-button"));
    expect(onRoll).not.toHaveBeenCalled();
    expect(screen.queryByTestId("skip-button")).not.toBeInTheDocument();
  });

  it("disables the roll button when the viewer may not act at all", () => {
    renderGame({ canAct: false });
    expect(screen.getByTestId("roll-button")).toBeDisabled();
    expect(screen.getByText("Please wait…")).toBeInTheDocument();
  });

  it("lets the player choose a move from the legal move list after rolling a six", () => {
    const { onMove, onSkip } = renderGame({
      match: views.rolled.match,
      events: [...eventsUpTo(3), ...views.rolled.events],
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6");
    expect(screen.getByText(/Rolled/)).toHaveTextContent(
      "Rolled 6. Choose a highlighted token or target on the board.",
    );
    expect(screen.queryByTestId("roll-button")).not.toBeInTheDocument();

    const options = screen.getAllByTestId("move-option");
    expect(options).toHaveLength(4);
    expect(options.map((option) => option.getAttribute("data-token-id"))).toEqual([
      "team_1:token:0",
      "team_1:token:1",
      "team_1:token:2",
      "team_1:token:3",
    ]);
    expect(options.every((option) => option.getAttribute("data-route") === "BASE_EXIT")).toBe(true);
    expect(options[0]).toHaveTextContent("Token 1");
    expect(options[0]).toHaveTextContent("Leave base");
    expect(options[0]).not.toHaveTextContent("captures");

    fireEvent.click(options[2]);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0][0]).toMatchObject({
      token_index: 2,
      route: "BASE_EXIT",
      exits_base: true,
      dice_value: 6,
      to_cell: 0,
    });

    // The board's movable tokens are also buttons and dispatch the matching move.
    const boardToken = screen
      .getAllByTestId("token")
      .find((token) => token.getAttribute("data-token-id") === "team_1:token:1")!;
    fireEvent.click(boardToken);
    expect(onMove).toHaveBeenCalledTimes(2);
    expect(onMove.mock.calls[1][0]).toMatchObject({ token_index: 1, route: "BASE_EXIT" });

    // A waiting player sees no usable moves even though the server sent them.
    fireEvent.click(screen.getByTestId("skip-button"));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("does not offer moves to a viewer who is not the current player", () => {
    renderGame({
      match: views.rolled.match,
      events: views.rolled.events,
      viewerPlayerId: SECOND,
    });
    expect(screen.queryByTestId("move-list")).not.toBeInTheDocument();
    expect(screen.getByText(/Waiting for Astra to move\./)).toBeInTheDocument();
    expect(
      screen.getAllByTestId("token").every((token) => token.getAttribute("role") === null),
    ).toBe(true);
  });

  it("narrates captures on move options", () => {
    const match = cloneMatch(views.rolled.match);
    match.state!.phase = "AWAITING_MOVE";
    match.state!.dice_value = 3;
    match.legal_moves = [
      {
        token_index: 0,
        token_id: "team_1:token:0",
        team_id: "team_1",
        route: "MAIN_TRACK",
        from_state: "MAIN_TRACK",
        from_progress: 2,
        from_cell: 2,
        to_state: "MAIN_TRACK",
        to_progress: 5,
        to_cell: 5,
        to_lane_index: null,
        dice_value: 3,
        finishes: false,
        exits_base: false,
        enters_lane: false,
        captures: [
          capturePrediction(),
          capturePrediction({
            kind: "FRIENDLY_FIRE",
            team_id: "team_1",
            token_id: "team_1:token:1",
            token_index: 1,
            from_progress: 4,
          }),
        ],
      },
    ];
    const { onMove } = renderGame({ match, events: [] });
    const option = screen.getByTestId("move-option");
    expect(option).toHaveTextContent("Advance on track");
    expect(option).toHaveTextContent("captures 2");
    fireEvent.click(option);
    expect(onMove.mock.calls[0][0].captures).toHaveLength(2);
  });

  it("requires picking a token when it has more than one legal route", () => {
    const match = cloneMatch(views.rolled.match);
    const state = match.state!;
    state.phase = "AWAITING_MOVE";
    state.dice_value = 6;
    const token0 = state.teams[0].tokens[0];
    token0.state = "MAIN_TRACK";
    token0.progress = 59;
    token0.cell = 59;
    const base = {
      token_index: 0,
      token_id: "team_1:token:0",
      team_id: "team_1",
      from_state: "MAIN_TRACK" as const,
      from_progress: 59,
      from_cell: 59,
      dice_value: 6,
      exits_base: false,
      captures: [],
    };
    match.legal_moves = [
      {
        ...base,
        route: "MAIN_TRACK",
        to_state: "MAIN_TRACK",
        to_progress: 5,
        to_cell: 5,
        to_lane_index: null,
        finishes: false,
        enters_lane: false,
      },
      {
        ...base,
        route: "ENTER_LANE",
        to_state: "FINISHED",
        to_progress: 65,
        to_cell: null,
        to_lane_index: 5,
        finishes: true,
        enters_lane: true,
      },
    ];
    const { onMove } = renderGame({ match, events: [] });
    const options = screen.getAllByTestId("move-option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent("Advance on track");
    expect(options[1]).toHaveTextContent("Reach citadel");

    const token = screen
      .getAllByTestId("token")
      .find((candidate) => candidate.getAttribute("data-token-id") === "team_1:token:0")!;
    // First click only selects the token (two possible routes).
    fireEvent.click(token);
    expect(onMove).not.toHaveBeenCalled();
    expect(
      screen.getAllByTestId("move-option").every((option) => option.className.includes("move-option--selected")),
    ).toBe(true);
    expect(screen.getByText("Selected token highlighted on the board.")).toBeInTheDocument();

    // Clicking the already-selected token deselects it.
    fireEvent.click(token);
    expect(
      screen.getAllByTestId("move-option").every((option) => !option.className.includes("move-option--selected")),
    ).toBe(true);
    expect(screen.queryByText("Selected token highlighted on the board.")).not.toBeInTheDocument();
  });

  it("moves a home-lane coin directly when that coin is clicked on the board", () => {
    const match = cloneMatch(views.rolled.match);
    const state = match.state!;
    state.phase = "AWAITING_MOVE";
    state.dice_value = 2;
    const team = state.teams[0];
    const firstProgress = LANE_PROGRESS_OFFSET + 2;
    const secondProgress = LANE_PROGRESS_OFFSET + 3;
    team.tokens[2] = { ...team.tokens[2], state: "HOME_LANE", progress: firstProgress, cell: null };
    team.tokens[3] = { ...team.tokens[3], state: "HOME_LANE", progress: secondProgress, cell: null };
    const laneMove = (tokenIndex: number, fromProgress: number): LegalMove => ({
      token_index: tokenIndex,
      token_id: `team_1:token:${tokenIndex}`,
      team_id: "team_1",
      route: "HOME_LANE",
      from_state: "HOME_LANE",
      from_progress: fromProgress,
      from_cell: null,
      to_state: "HOME_LANE",
      to_progress: fromProgress + 2,
      to_cell: null,
      to_lane_index: fromProgress + 2 - LANE_PROGRESS_OFFSET,
      dice_value: 2,
      finishes: false,
      exits_base: false,
      enters_lane: false,
      captures: [],
    });
    match.legal_moves = [laneMove(2, firstProgress), laneMove(3, secondProgress)];
    const { onMove } = renderGame({ match, events: [] });

    const token = screen
      .getAllByTestId("token")
      .find((candidate) => candidate.getAttribute("data-token-id") === "team_1:token:2")!;
    const lane = laneCellAt(0, 2);
    expect(token.getAttribute("transform")).toBe(`translate(${lane.center.x} ${lane.center.y})`);
    expect(token).toHaveClass("token--lane", "token--movable");

    fireEvent.click(token);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0][0]).toMatchObject({
      token_index: 2,
      route: "HOME_LANE",
      to_progress: firstProgress + 2,
    });
  });

  it("resolves overlapping home-lane tap targets to the nearest coin anchor", () => {
    const teams = JSON.parse(JSON.stringify(views.started.teams)) as MatchView["teams"];
    const team = teams[0];
    const firstProgress = LANE_PROGRESS_OFFSET + 2;
    const secondProgress = LANE_PROGRESS_OFFSET + 3;
    team.tokens[2] = { ...team.tokens[2], state: "HOME_LANE", progress: firstProgress, cell: null };
    team.tokens[3] = { ...team.tokens[3], state: "HOME_LANE", progress: secondProgress, cell: null };
    const laneMove = (tokenIndex: number, fromProgress: number): LegalMove => ({
      token_index: tokenIndex,
      token_id: `team_1:token:${tokenIndex}`,
      team_id: "team_1",
      route: "HOME_LANE",
      from_state: "HOME_LANE",
      from_progress: fromProgress,
      from_cell: null,
      to_state: "HOME_LANE",
      to_progress: fromProgress + 2,
      to_cell: null,
      to_lane_index: fromProgress + 2 - LANE_PROGRESS_OFFSET,
      dice_value: 2,
      finishes: false,
      exits_base: false,
      enters_lane: false,
      captures: [],
    });
    const onTokenClick = vi.fn();
    render(
      <Board
        teams={teams}
        legalMoves={[laneMove(2, firstProgress), laneMove(3, secondProgress)]}
        rotationDegrees={0}
        onTokenClick={onTokenClick}
      />,
    );
    const tokens = screen.getAllByTestId("token");
    const first = tokens.find((candidate) => candidate.getAttribute("data-token-id") === "team_1:token:2")!;
    const second = tokens.find((candidate) => candidate.getAttribute("data-token-id") === "team_1:token:3")!;
    const board = screen.getByTestId("arena-board");
    const target = laneCellAt(0, 2).center;
    Object.defineProperty(board, "getScreenCTM", {
      configurable: true,
      value: () => ({ inverse: () => ({}) }),
    });
    const originalDOMPoint = globalThis.DOMPoint;
    class FakeDOMPoint {
      constructor(public x: number, public y: number) {}
      matrixTransform() {
        return { x: this.x, y: this.y };
      }
    }
    (globalThis as unknown as { DOMPoint: unknown }).DOMPoint = FakeDOMPoint;
    try {
      // The click fires on token 3's element (painted last) but lands on token 2.
      fireEvent.click(second, { clientX: target.x, clientY: target.y });
      expect(onTokenClick).toHaveBeenCalledTimes(1);
      expect(onTokenClick).toHaveBeenCalledWith("team_1", 2);
      expect(first).toBeInTheDocument();
    } finally {
      (globalThis as unknown as { DOMPoint: unknown }).DOMPoint = originalDOMPoint;
    }
  });

  it("offers move buttons for every route including home-lane advances and finishes", () => {
    const match = cloneMatch(views.rolled.match);
    match.state!.phase = "AWAITING_MOVE";
    match.state!.dice_value = 5;
    match.legal_moves = [
      {
        token_index: 0,
        token_id: "team_1:token:0",
        team_id: "team_1",
        route: "HOME_LANE",
        from_state: "HOME_LANE",
        from_progress: 60,
        from_cell: null,
        to_state: "FINISHED",
        to_progress: 65,
        to_cell: null,
        to_lane_index: 5,
        dice_value: 5,
        finishes: true,
        exits_base: false,
        enters_lane: false,
        captures: [],
      },
      {
        token_index: 1,
        token_id: "team_1:token:1",
        team_id: "team_1",
        route: "HOME_LANE",
        from_state: "HOME_LANE",
        from_progress: 60,
        from_cell: null,
        to_state: "HOME_LANE",
        to_progress: 62,
        to_cell: null,
        to_lane_index: 2,
        dice_value: 5,
        finishes: false,
        exits_base: false,
        enters_lane: false,
        captures: [],
      },
    ];
    renderGame({ match, events: [] });
    const options = screen.getAllByTestId("move-option");
    expect(options[0]).toHaveTextContent("Reach citadel");
    expect(options[1]).toHaveTextContent("Advance in lane");
  });
});

describe("GameScreen bonus, presence and connection feedback", () => {
  it("shows the bonus roll prompt and bonus die after a six", () => {
    const { onRoll } = renderGame({
      match: views.moved.match,
      events: [...eventsUpTo(3), ...views.rolled.events, ...views.moved.events],
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "");
    expect(
      screen.getByText("Bonus roll earned — same player rolls again."),
    ).toBeInTheDocument();
    expect(screen.getByText("Bonus roll ready")).toBeInTheDocument();
    expect(screen.getByTestId("roll-button")).toHaveTextContent("Roll bonus die");
    fireEvent.click(screen.getByTestId("roll-button"));
    expect(onRoll).toHaveBeenCalledTimes(1);

    // The log contains the bonus narration (several events mention the bonus).
    fireEvent.click(screen.getByTestId("log-toggle"));
    const log = screen.getByTestId("event-log");
    expect(within(log).getAllByText(/earns an extra roll/).length).toBeGreaterThan(0);
  });

  it("renders the bonus die value and the single legal token move", () => {
    const { onMove } = renderGame({
      match: views.bonus_rolled.match,
      events: [...eventsUpTo(3), ...views.bonus_rolled.events],
    });
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "2");
    const options = screen.getAllByTestId("move-option");
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveAttribute("data-route", "MAIN_TRACK");
    fireEvent.click(options[0]);
    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({ token_index: 0, route: "MAIN_TRACK", to_progress: 2, to_cell: 2 }),
    );
  });

  it("hands the turn to the next scheduled player after the bonus action", () => {
    const { onRoll } = renderGame({
      match: views.bonus_moved.match,
      events: [...eventsUpTo(3), ...views.bonus_moved.events],
      viewerPlayerId: TEAM2_PLAYER,
    });
    expect(screen.getByText("Ddraig's turn")).toBeInTheDocument();
    // A fresh opportunity starts without a dice value; the roll button is live.
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "");
    expect(screen.getByTestId("roll-button")).toHaveTextContent("Roll dice");
    expect(screen.getByTestId("roll-button")).toBeEnabled();
    fireEvent.click(screen.getByTestId("roll-button"));
    expect(onRoll).toHaveBeenCalledTimes(1);
  });

  it("shows a reconnect banner with a working Resync now button", () => {
    const { onResync } = renderGame({ connection: "reconnecting" });
    const banner = screen.getByTestId("reconnect-banner");
    expect(banner).toHaveTextContent("Connection interrupted");
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "reconnecting");
    expect(screen.getByTestId("connection-status")).toHaveTextContent("Reconnecting…");
    fireEvent.click(within(banner).getByRole("button", { name: "Resync now" }));
    expect(onResync).toHaveBeenCalledTimes(1);
  });

  it("explains a closed channel and omits Resync when no handler is given", () => {
    renderGame({ connection: "closed", onResync: undefined });
    const banner = screen.getByTestId("reconnect-banner");
    expect(banner).toHaveTextContent("The live channel is closed.");
    expect(within(banner).queryByRole("button")).not.toBeInTheDocument();
  });

  it("hides the reconnect banner while open, idle or on the first connection attempt", () => {
    const { rerender, props } = renderGame({ connection: "open" });
    expect(screen.queryByTestId("reconnect-banner")).not.toBeInTheDocument();
    rerender(<GameScreen {...props} connection="idle" />);
    expect(screen.queryByTestId("reconnect-banner")).not.toBeInTheDocument();
    rerender(<GameScreen {...props} connection="connecting" />);
    expect(screen.queryByTestId("reconnect-banner")).not.toBeInTheDocument();
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "connecting");
  });

  it("warns when an opponent is offline and counts down the reconnect window", () => {
    const match = cloneMatch(views.team2_turn);
    match.presence = {
      [TEAM2_PLAYER]: {
        online: false,
        offline_since: "2026-12-25T11:59:30.000Z",
        reconnect_deadline: "2026-12-25T12:01:00.000Z",
      },
    };
    renderGame({ match, events: [] });
    const banner = screen.getByTestId("offline-banner");
    expect(banner).toHaveTextContent(/Ddraig lost connection — auto-skip in \d+s\./);
    fireEvent.click(screen.getByTestId("houses-toggle"));
    const rows = screen.getAllByTestId("standing-row");
    expect(rows[1]).toHaveTextContent("offline");
  });

  it("never lists the viewer as offline in the banner", () => {
    const match = cloneMatch(views.team2_turn);
    match.presence = {
      [TEAM2_PLAYER]: {
        online: false,
        offline_since: "2026-12-25T11:59:30.000Z",
        reconnect_deadline: null,
      },
    };
    renderGame({ match, events: [], viewerPlayerId: TEAM2_PLAYER });
    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();
  });

  it("renders notice and dismissible error banners", () => {
    const { onDismissError, rerender, props } = renderGame({
      notice: "Connection restored — battle state synced.",
      error: "Stale state; refresh the match state before acting",
    });
    expect(screen.getByTestId("game-notice")).toHaveTextContent(
      "Connection restored — battle state synced.",
    );
    const error = screen.getByTestId("game-error");
    expect(error).toHaveTextContent("Stale state");
    fireEvent.click(within(error).getByRole("button", { name: "Dismiss" }));
    expect(onDismissError).toHaveBeenCalledTimes(1);

    rerender(<GameScreen {...props} error={null} onDismissError={undefined} />);
    expect(screen.queryByTestId("game-error")).not.toBeInTheDocument();
  });

  it("disables the roll control while an action is submitting", () => {
    renderGame({ submitting: true });
    expect(screen.getByTestId("roll-button")).toBeDisabled();
    expect(screen.getByTestId("dice")).toHaveClass("dice--rolling");
  });
});

describe("GameScreen match completion and danger controls", () => {
  it("renders the result card with ordered placements, winner and termination details", () => {
    const match = views.terminated.match;
    const { onRematch, onLeave } = renderGame({
      match,
      events: [...eventsUpTo(views.started.last_event_seq), ...views.terminated.events],
      canAct: false,
    });

    const card = screen.getByTestId("result-card");
    expect(within(card).getByRole("heading", { level: 3 })).toHaveTextContent("Victory — Drakonis");
    const rows = within(card).getAllByTestId("placement-row");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("#1");
    expect(rows[0]).toHaveTextContent("Drakonis");
    expect(rows[0]).toHaveTextContent("Ranked by progress");
    expect(rows[0]).toHaveTextContent("0/4 · 0 pts");
    expect(rows[1]).toHaveTextContent("#2");
    expect(rows[1]).toHaveTextContent("Northwolf");
    expect(rows[1]).toHaveTextContent("0/4 · 0 pts");
    // The abandoned house is ranked after the playing houses even with more progress.
    expect(rows[2]).toHaveTextContent("#3");
    expect(rows[2]).toHaveTextContent("Valkyrie");
    expect(rows[2]).toHaveTextContent("Abandoned");
    expect(rows[2]).toHaveTextContent("0/4 · 3 pts");
    expect(card).toHaveTextContent("Ended: terminated by host · by player-host");

    // Host controls disappear once the battle is complete.
    expect(screen.queryByTestId("roll-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("skip-button")).not.toBeInTheDocument();
    expect(screen.queryByText("End battle (host)")).not.toBeInTheDocument();
    expect(screen.getByText(/The arena is sealed\./)).toBeInTheDocument();

    // Standings show placement badges; the log ends with the match summary.
    fireEvent.click(screen.getByTestId("houses-toggle"));
    const standings = screen.getAllByTestId("standing-row");
    expect(standings[0]).toHaveTextContent("#1");
    expect(standings[1]).toHaveTextContent("#2");
    fireEvent.click(screen.getByTestId("log-toggle"));
    const log = screen.getByTestId("event-log");
    expect(log).toHaveTextContent("Battle concluded — terminated by host.");

    fireEvent.click(within(card).getByRole("button", { name: "Rematch" }));
    expect(onRematch).toHaveBeenCalledTimes(1);
    fireEvent.click(within(card).getByRole("button", { name: "Leave arena" }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("uses custom leave labels and omits Rematch without a handler", () => {
    const onLeave = vi.fn();
    renderGame({
      match: views.terminated.match,
      events: [],
      onRematch: undefined,
      onLeave,
      leaveLabel: "Back to hub",
    });
    expect(screen.queryByRole("button", { name: "Rematch" })).not.toBeInTheDocument();
    const leaveButtons = screen.getAllByRole("button", { name: /Back to hub/ });
    expect(leaveButtons).toHaveLength(2);
    for (const button of leaveButtons) fireEvent.click(button);
    expect(onLeave).toHaveBeenCalledTimes(2);
  });

  it("abandons only after inline confirmation and offers cancel", () => {
    const { onAbandon } = renderGame();
    expect(screen.queryByRole("button", { name: "Abandon my team" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("match-menu-toggle"));
    expect(screen.queryByRole("button", { name: "Confirm abandon" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Abandon my team" }));
    expect(screen.getByText("Abandon with Valkyrie? You will be ranked last.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("button", { name: "Confirm abandon" })).not.toBeInTheDocument();
    expect(onAbandon).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Abandon my team" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm abandon" }));
    expect(onAbandon).toHaveBeenCalledTimes(1);
  });

  it("terminates only after inline confirmation for the host", () => {
    const { onTerminate } = renderGame();
    fireEvent.click(screen.getByTestId("match-menu-toggle"));
    fireEvent.click(screen.getByRole("button", { name: "End battle (host)" }));
    expect(screen.getByText("End the battle for every player right now?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm end battle" }));
    expect(onTerminate).toHaveBeenCalledTimes(1);
  });

  it("hides host termination and abandon for non-hosts and in local mode", () => {
    const { unmount } = renderGame({ viewerPlayerId: TEAM2_PLAYER });
    fireEvent.click(screen.getByTestId("match-menu-toggle"));
    expect(screen.queryByRole("button", { name: "End battle (host)" })).not.toBeInTheDocument();
    // A member of team_2 can still abandon their own team.
    expect(screen.getByRole("button", { name: "Abandon my team" })).toBeInTheDocument();
    unmount();

    renderGame({ viewerPlayerId: "spectator" });
    expect(screen.queryByRole("button", { name: "Abandon my team" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "End battle (host)" })).not.toBeInTheDocument();
  });

  it("hides both danger controls in local hot-seat mode", () => {
    renderGame({ localMode: true });
    expect(screen.queryByRole("button", { name: "End battle (host)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Abandon my team" })).not.toBeInTheDocument();
  });

  it("closes the danger panel when abandon/terminate callbacks are not supplied", () => {
    renderGame({ onAbandon: undefined, onTerminate: undefined });
    expect(screen.queryByRole("button", { name: "Abandon my team" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "End battle (host)" })).not.toBeInTheDocument();
  });

  it("renders a placeholder when no authoritative state is available yet", () => {
    const match = cloneMatch(views.started);
    match.state = null;
    const { onLeave } = renderGame({ match, events: [] });
    expect(screen.getByText("Preparing the arena…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Leave arena" }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("shows the six-streak hint while a roll is pending", () => {
    const match = cloneMatch(views.moved.match);
    match.state!.consecutive_sixes = 2;
    match.state!.bonus_pending = false;
    renderGame({ match, events: [] });
    expect(screen.getByText(/Six streak 2\/3 — a third six forfeits the turn\./)).toBeInTheDocument();
    expect(screen.getByText("Six streak 2/3")).toBeInTheDocument();
    expect(screen.getByTestId("roll-button")).toHaveTextContent("Roll dice");
  });

  it("flags Friendly Fire houses in the header chips", () => {
    const match = cloneMatch(views.started);
    match.friendly_fire = true;
    match.state!.friendly_fire = true;
    renderGame({ match, events: [] });
    expect(screen.getByText("Friendly Fire", { selector: ".chip" })).toBeInTheDocument();
  });
});

/* ------------------------------ LobbyView ------------------------------ */

describe("LobbyView", () => {
  const INVITE_CODE = views.lobby_host.invite_code!;

  it("shows the invite code, seats and a start control for the host", () => {
    const onStart = vi.fn();
    const onLeave = vi.fn();
    render(
      <LobbyView
        match={views.lobby_host}
        viewerPlayerId={HOST}
        connection="open"
        onStart={onStart}
        onLeave={onLeave}
      />,
    );
    expect(screen.getByTestId("lobby-screen")).toBeInTheDocument();
    expect(screen.getByTestId("invite-code")).toHaveTextContent(INVITE_CODE);
    expect(screen.getByRole("heading", { level: 2, name: "Friday Night Arena" })).toBeInTheDocument();
    expect(screen.getByText("Private room")).toBeInTheDocument();
    expect(screen.getByText("5/6 seats filled")).toBeInTheDocument();
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "open");

    const teams = screen.getAllByTestId("lobby-team");
    expect(teams).toHaveLength(3);
    const seats = screen.getAllByTestId("lobby-seat");
    expect(seats).toHaveLength(6);
    const filled = seats.filter((seat) => seat.getAttribute("data-filled") === "true");
    expect(filled).toHaveLength(5);
    expect(filled[0]).toHaveTextContent("Astra");
    expect(filled[0]).toHaveTextContent("host");
    expect(filled[0]).toHaveTextContent("you");
    expect(filled[1]).toHaveTextContent("Boreas");
    expect(filled[1]).not.toHaveTextContent("host");
    const open = seats.find((seat) => seat.getAttribute("data-filled") === "false")!;
    expect(open).toHaveTextContent("Open seat — waiting for a challenger");

    const start = screen.getByTestId("start-match");
    expect(start).toBeEnabled();
    fireEvent.click(start);
    expect(onStart).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /Leave lobby/ }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("gives non-host players a waiting message and no start button", () => {
    render(
      <LobbyView
        match={views.lobby_joined}
        viewerPlayerId={SECOND}
        onStart={vi.fn()}
        onLeave={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("start-match")).not.toBeInTheDocument();
    expect(screen.getByText("Waiting for the host")).toBeInTheDocument();
    const seats = screen.getAllByTestId("lobby-seat");
    expect(seats[1]).toHaveTextContent("Boreas");
    expect(seats[1]).toHaveTextContent("you");
    expect(seats[1]).not.toHaveTextContent("host");
  });

  it("disables start until two houses have a seated player", () => {
    const lonely = cloneMatch(views.lobby_host);
    for (const team of lonely.teams.slice(1)) {
      for (const seat of team.seats ?? []) {
        seat.player_id = null;
        seat.display_name = null;
        seat.filled = false;
      }
    }
    render(
      <LobbyView match={lonely} viewerPlayerId={HOST} onStart={vi.fn()} onLeave={vi.fn()} />,
    );
    expect(screen.getByTestId("start-match")).toBeDisabled();
    expect(screen.getByText(/At least two houses need a seated player/)).toBeInTheDocument();
  });

  it("shows errors, notices and the submitting state", () => {
    const onDismissError = vi.fn();
    render(
      <LobbyView
        match={views.lobby_host}
        viewerPlayerId={HOST}
        submitting
        notice="A challenger approaches."
        error="Room is full"
        onDismissError={onDismissError}
        onStart={vi.fn()}
        onLeave={vi.fn()}
      />,
    );
    expect(screen.getByText("A challenger approaches.")).toBeInTheDocument();
    const error = screen.getByTestId("lobby-error");
    expect(error).toHaveTextContent("Room is full");
    fireEvent.click(within(error).getByRole("button", { name: "Dismiss" }));
    expect(onDismissError).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("start-match")).toBeDisabled();
    expect(screen.getByTestId("start-match")).toHaveTextContent("Starting…");
  });

  it("copies the invite code to the clipboard when available", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const original = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    try {
      render(
        <LobbyView
          match={views.lobby_host}
          viewerPlayerId={HOST}
          onStart={vi.fn()}
          onLeave={vi.fn()}
        />,
      );
      fireEvent.click(screen.getByTestId("copy-code"));
      expect(writeText).toHaveBeenCalledWith(INVITE_CODE);
      expect(await screen.findByText("Copied!")).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, "clipboard", {
        value: original,
        configurable: true,
      });
    }
  });
});
