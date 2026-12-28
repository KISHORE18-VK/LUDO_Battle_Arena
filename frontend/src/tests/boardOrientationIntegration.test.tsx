/* Viewer-anchored orientation integration across the board SVG rotor, 3D coin
 * actors/paths, dice placement, capture cinematics and GameScreen identity
 * resolution. The 3D canvas is replaced with a data-recording stub so the exact
 * actor coordinates delivered by Board can be asserted in jsdom. */

import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Board from "@/components/Board";
import Dice3D from "@/animations/dice/components/Dice3D";
import { dicePointToGround } from "@/animations/dice/components/DiceCanvas";
import { DICE_BOARD } from "@/animations/dice/constants/diceConfig";
import { createBoardProjection } from "@/animations/dice/utils/boardProjection";
import {
  CaptureCinematicOverlay,
  CinematicOverlayHost,
  baseSlotPercent,
  buildPreviewCaptureDescriptor,
  captureCellPercent,
} from "@/animations/coins/cinematics";
import { boardPointToPercent } from "@/animations/coins/cinematics/cinematicAnchors";
import type {
  CharacterCoinCanvasProps,
  CoinMovementSequence,
} from "@/animations/coins";
import GameScreen, { type GameScreenProps } from "@/features/game/GameScreen";
import { HOUSE_GEOMETRIES } from "@/features/game/board/boardGeometry";
import { trackCellAt } from "@/features/game/board/boardLayout";
import { rotateBoardPoint } from "@/features/game/board/boardOrientation";
import type {
  EventView,
  LegalMove,
  MatchView,
  TeamView,
  TokenView,
} from "@/types";
import fixture from "./fixtures/backendViews.json";

const shared = vi.hoisted(() => ({ webgl: true }));

vi.mock("@/animations/shared/animationUtils", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/animations/shared/animationUtils")>();
  return {
    ...actual,
    isWebGLAvailable: () => shared.webgl,
    getAdaptiveDpr: () => 1,
  };
});

vi.mock("@/animations/coins/components/CharacterCoinCanvas", () => ({
  default: ({ actors, sequence, phase, rotationDegrees }: CharacterCoinCanvasProps) => (
    <div
      data-testid="mock-coin-canvas"
      data-phase={phase}
      data-rotation-degrees={String(rotationDegrees ?? 0)}
      data-actors={JSON.stringify(
        actors.map((actor) => ({
          tokenId: actor.tokenId,
          teamId: actor.teamId,
          houseIndex: actor.houseIndex,
          tokenIndex: actor.tokenIndex,
          x: actor.x,
          y: actor.y,
          scale: actor.scale,
          colourHex: actor.colourHex,
          movable: actor.movable,
          selected: actor.selected,
        })),
      )}
      data-sequence={JSON.stringify(
        sequence
          ? {
              id: sequence.id,
              tokenId: sequence.tokenId,
              from: sequence.from,
              cells: sequence.cells,
              animate: sequence.animate,
            }
          : null,
      )}
    />
  ),
}));

interface FixtureShape {
  started: MatchView;
}

const views = fixture as unknown as FixtureShape;
const started = views.started;

interface ActorSummary {
  tokenId: string;
  teamId: string;
  houseIndex: number;
  tokenIndex: number;
  x: number;
  y: number;
  scale: number;
  colourHex: string;
  movable: boolean;
  selected: boolean;
}

function makeToken(
  teamId: string,
  index: number,
  patch: Partial<TokenView> = {},
): TokenView {
  return {
    id: `${teamId}:token:${index}`,
    index,
    team_id: teamId,
    state: "BASE",
    progress: null,
    cell: null,
    ...patch,
  };
}

function makeTeams(): TeamView[] {
  return [
    {
      id: "team_1",
      name: "Valkyrie",
      house_index: 0,
      house_id: "VALKYRIE",
      house_name: "Valkyrie",
      colour: "Red",
      colour_hex: "#e63946",
      abandoned: false,
      completed: false,
      finished_count: 0,
      progress_score: 0,
      players: [
        { id: "p1", display_name: "P1", team_id: "team_1", seat: 0 },
      ],
      tokens: [
        makeToken("team_1", 0),
        // Two tokens share track cell 0 to exercise stack offsets + scale.
        makeToken("team_1", 1, { state: "MAIN_TRACK", progress: 0, cell: 0 }),
        makeToken("team_1", 2, { state: "MAIN_TRACK", progress: 0, cell: 0 }),
        makeToken("team_1", 3, {
          state: "HOME_LANE",
          progress: 75,
          cell: null,
        }),
      ],
    },
    {
      id: "team_2",
      name: "Eldergrove",
      house_index: 3,
      house_id: "ELDERGROVE",
      house_name: "Eldergrove",
      colour: "Yellow",
      colour_hex: "#e0b414",
      abandoned: false,
      completed: false,
      finished_count: 0,
      progress_score: 0,
      players: [
        { id: "p2", display_name: "P2", team_id: "team_2", seat: 0 },
      ],
      tokens: [0, 1, 2, 3].map((index) => makeToken("team_2", index)),
    },
  ];
}

function actorSummaries(): ActorSummary[] {
  return JSON.parse(
    screen.getByTestId("mock-coin-canvas").getAttribute("data-actors") ?? "[]",
  ) as ActorSummary[];
}

function tokenTransform(tokenId: string): string {
  const token = screen
    .getAllByTestId("token")
    .find((node) => node.getAttribute("data-token-id") === tokenId);
  if (!token) throw new Error(`Missing token ${tokenId}`);
  return token.getAttribute("transform") ?? "";
}

function badgeTransform(tokenId: string): string {
  const token = screen
    .getAllByTestId("token")
    .find((node) => node.getAttribute("data-token-id") === tokenId);
  const badge = token?.querySelector(".character-coin__badge");
  if (!badge) throw new Error(`Missing badge for ${tokenId}`);
  return badge.getAttribute("transform") ?? "";
}

function badgeUpright(tokenId: string): SVGElement {
  const token = screen
    .getAllByTestId("token")
    .find((node) => node.getAttribute("data-token-id") === tokenId);
  const upright = token?.querySelector<SVGElement>(".character-coin__badge-upright");
  if (!upright) throw new Error(`Missing upright badge wrapper for ${tokenId}`);
  return upright;
}

const moveTarget: LegalMove = {
  token_index: 1,
  token_id: "team_1:token:1",
  team_id: "team_1",
  route: "MAIN_TRACK",
  from_state: "MAIN_TRACK",
  from_progress: 0,
  from_cell: 0,
  to_state: "MAIN_TRACK",
  to_progress: 5,
  to_cell: 5,
  to_lane_index: null,
  dice_value: 5,
  finishes: false,
  exits_base: false,
  enters_lane: false,
  captures: [],
};

afterEach(() => {
  shared.webgl = true;
});

describe("Board SVG rotor and 3D actor consistency", () => {
  it("preserves canonical 0-degree geometry, transforms and glyphs by default", () => {
    const teams = makeTeams();
    render(<Board teams={teams} legalMoves={[moveTarget]} />);

    const board = screen.getByTestId("arena-board");
    const rotor = screen.getByTestId("board-rotor");
    expect(board).toHaveAttribute("data-rotation-degrees", "0");
    expect(board).not.toHaveAttribute("data-viewer-house");
    expect(rotor).toHaveAttribute("data-rotation-degrees", "0");
    expect(rotor.style.transform).toBe("rotate(0deg)");
    expect(rotor.style.transformOrigin).toBe("300px 300px");
    expect(rotor.style.transformBox).toBe("view-box");
    expect(rotor).toContainElement(screen.getAllByTestId("token")[0]);
    expect(rotor).toContainElement(screen.getAllByTestId("track-cell")[0]);
    expect(rotor).toContainElement(screen.getByTestId("move-target"));

    const actors = actorSummaries();
    expect(actors).toHaveLength(8);
    const canvas = screen.getByTestId("mock-coin-canvas");
    expect(canvas).toHaveAttribute("data-rotation-degrees", "0");

    // Base token keeps its exact canonical slot anchor.
    const baseActor = actors.find((actor) => actor.tokenId === "team_1:token:0")!;
    expect(baseActor.x).toBe(HOUSE_GEOMETRIES[0].slots[0].x);
    expect(baseActor.y).toBe(HOUSE_GEOMETRIES[0].slots[0].y);
    expect(tokenTransform(baseActor.tokenId)).toBe(`translate(${baseActor.x} ${baseActor.y})`);

    // Shared-cell tokens preserve dynamic scale and fan-out offsets.
    const stackA = actors.find((actor) => actor.tokenId === "team_1:token:1")!;
    const stackB = actors.find((actor) => actor.tokenId === "team_1:token:2")!;
    expect(stackA.x !== stackB.x || stackA.y !== stackB.y).toBe(true);
    expect(stackA.scale).toBeLessThan(1);
    expect(stackA.scale).toBe(stackB.scale);

    // Move target stays at the canonical cell transform inside the rotor.
    const target = screen.getByTestId("move-target");
    expect(target).toHaveAttribute(
      "transform",
      `translate(${trackCellAt(5).center.x} ${trackCellAt(5).center.y})`,
    );

    // At canonical 0 degrees the badge keeps its exact legacy transform and
    // the upright wrapper applies no counter-rotation.
    for (const actor of actors) {
      expect(badgeTransform(actor.tokenId)).toMatch(/^translate\([^)]+\) scale\([^)]+\)$/);
      expect(badgeUpright(actor.tokenId)).not.toHaveAttribute("data-counter-rotation");
      expect(badgeUpright(actor.tokenId).getAttribute("style")).toBeNull();
    }
  });

  it("rotates the rotor, 3D actors, movement paths and hit targets together while counter-rotating badges", () => {
    const teams = makeTeams();
    const first = render(<Board teams={teams} legalMoves={[moveTarget]} />);
    const canonicalActors = actorSummaries();
    const canonicalTokenStrings = Object.fromEntries(
      canonicalActors.map((actor) => [actor.tokenId, tokenTransform(actor.tokenId)]),
    );
    const canonicalScales = Object.fromEntries(
      canonicalActors.map((actor) => [actor.tokenId, actor.scale]),
    );
    first.unmount();

    render(
      <Board
        teams={teams}
        legalMoves={[moveTarget]}
        viewerHouseIndex={0}
      />,
    );

    const board = screen.getByTestId("arena-board");
    const rotor = screen.getByTestId("board-rotor");
    expect(board).toHaveAttribute("data-rotation-degrees", "180");
    expect(board).toHaveAttribute("data-viewer-house", "0");
    expect(rotor).toHaveAttribute("data-rotation-degrees", "180");
    expect(rotor.style.transform).toBe("rotate(180deg)");
    expect(rotor.style.transformOrigin).toBe("300px 300px");
    expect(screen.getByTestId("mock-coin-canvas")).toHaveAttribute(
      "data-rotation-degrees",
      "180",
    );

    const rotatedActors = actorSummaries();
    expect(rotatedActors).toHaveLength(canonicalActors.length);
    for (const canonical of canonicalActors) {
      const rotated = rotatedActors.find((actor) => actor.tokenId === canonical.tokenId)!;
      const expected = rotateBoardPoint(
        { x: canonical.x, y: canonical.y },
        180,
      );
      expect(rotated.x).toBeCloseTo(expected.x, 5);
      expect(rotated.y).toBeCloseTo(expected.y, 5);
      expect(rotated.scale).toBe(canonicalScales[canonical.tokenId]);
      expect(rotated.houseIndex).toBe(canonical.houseIndex);
      expect(rotated.colourHex).toBe(canonical.colourHex);
      // SVG token transforms stay canonical inside the rotated rotor.
      expect(tokenTransform(rotated.tokenId)).toBe(canonicalTokenStrings[rotated.tokenId]);
      // The outer badge keeps its legacy translate/scale contract while the
      // inner wrapper counter-rotates the glyph so it stays upright on screen.
      expect(badgeTransform(rotated.tokenId)).toMatch(/^translate\([^)]+\) scale\([^)]+\)$/);
      expect(badgeUpright(rotated.tokenId)).toHaveAttribute("data-counter-rotation", "-180");
      expect(badgeUpright(rotated.tokenId).style.transform).toBe("rotate(-180deg)");
    }

    // Targets and cells remain children of the single rigid rotor.
    expect(rotor).toContainElement(screen.getByTestId("move-target"));
    expect(rotor).toContainElement(screen.getAllByTestId("track-cell")[0]);

    // The shared-cell offset vector is rotated rigidly with the board.
    const beforeA = canonicalActors.find((actor) => actor.tokenId === "team_1:token:1")!;
    const beforeB = canonicalActors.find((actor) => actor.tokenId === "team_1:token:2")!;
    const afterA = rotatedActors.find((actor) => actor.tokenId === "team_1:token:1")!;
    const afterB = rotatedActors.find((actor) => actor.tokenId === "team_1:token:2")!;
    expect(afterA.x - afterB.x).toBeCloseTo(-(beforeA.x - beforeB.x), 5);
    expect(afterA.y - afterB.y).toBeCloseTo(-(beforeA.y - beforeB.y), 5);
  });

  it("rotates authoritative movement paths into the same visual space", () => {
    const teams = makeTeams();
    const sequence: CoinMovementSequence = {
      id: 7,
      key: "team_1:token:1:7",
      eventSeq: 7,
      eventType: "TokenMoved",
      tokenId: "team_1:token:1",
      teamId: "team_1",
      houseIndex: 0,
      tokenIndex: 1,
      stateVersion: 3,
      steps: [
        { state: "MAIN_TRACK", progress: 1, cell: 0, lane_index: null },
        { state: "MAIN_TRACK", progress: 2, cell: 1, lane_index: null },
      ],
      from: { x: 100, y: 200 },
      cells: [
        { x: 110, y: 200 },
        { x: 120, y: 200 },
      ],
      stepMs: 100,
      settleMs: 100,
      durationMs: 400,
      startedAt: 0,
      animate: true,
    };
    const canonical = render(
      <Board teams={teams} coinMovement={{ sequence, phase: "MOVING" }} />,
    );
    const canonicalSequence = JSON.parse(
      screen.getByTestId("mock-coin-canvas").getAttribute("data-sequence") ?? "null",
    );
    expect(canonicalSequence.from).toEqual(sequence.from);
    canonical.unmount();

    render(
      <Board
        teams={teams}
        coinMovement={{ sequence, phase: "MOVING" }}
        rotationDegrees={60}
      />,
    );
    const canvas = screen.getByTestId("mock-coin-canvas");
    expect(canvas).toHaveAttribute("data-rotation-degrees", "60");
    const rotatedSequence = JSON.parse(canvas.getAttribute("data-sequence") ?? "null");
    expect(rotatedSequence.id).toBe(sequence.id);
    expect(rotatedSequence.from).toEqual(rotateBoardPoint(sequence.from, 60));
    expect(rotatedSequence.cells).toEqual(
      sequence.cells.map((cell) => rotateBoardPoint(cell, 60)),
    );
    // The controller-owned input object is never mutated.
    expect(sequence.from).toEqual({ x: 100, y: 200 });
    expect(sequence.cells).toEqual([
      { x: 110, y: 200 },
      { x: 120, y: 200 },
    ]);

    // Badge counter-rotation uses the opposite signed angle so its CSS
    // transition stays in lockstep with the rotor.
    expect(badgeUpright("team_1:token:1")).toHaveAttribute("data-counter-rotation", "-60");
    expect(badgeUpright("team_1:token:1").style.transform).toBe("rotate(-60deg)");
    expect(badgeTransform("team_1:token:1")).not.toContain("rotate");
  });

  it("falls back to canonical 0 degrees for invalid rotation or viewer input without NaN", () => {
    const teams = makeTeams();
    const { container } = render(
      <Board
        teams={teams}
        rotationDegrees={Number.NaN}
        viewerHouseIndex={99}
      />,
    );
    const board = screen.getByTestId("arena-board");
    const rotor = screen.getByTestId("board-rotor");
    expect(board).toHaveAttribute("data-rotation-degrees", "0");
    expect(board).not.toHaveAttribute("data-viewer-house");
    expect(rotor.style.transform).toBe("rotate(0deg)");
    expect(container.innerHTML).not.toContain("NaN");
    expect(container.innerHTML).not.toContain("rotate(-NaNdeg)");
    for (const actor of actorSummaries()) {
      expect(badgeTransform(actor.tokenId)).not.toContain("rotate");
      expect(badgeUpright(actor.tokenId)).not.toHaveAttribute("data-counter-rotation");
    }
  });

  it("lets an explicit normalized rotation override the viewer-house derivation", () => {
    render(
      <Board
        teams={makeTeams()}
        rotationDegrees={420}
        viewerHouseIndex={1}
      />,
    );
    const board = screen.getByTestId("arena-board");
    expect(board).toHaveAttribute("data-rotation-degrees", "60");
    expect(board).toHaveAttribute("data-viewer-house", "1");
    expect(screen.getByTestId("board-rotor").style.transform).toBe("rotate(60deg)");
  });
});

describe("dice placement under viewer orientation", () => {
  it("rotates dice board points around the exact board centre before projection", () => {
    const projection = createBoardProjection();
    const relativeX = 42;
    const relativeY = -31;
    const absolute = {
      x: DICE_BOARD.centerX + relativeX,
      y: DICE_BOARD.centerY + relativeY,
    };

    const canonical = dicePointToGround(relativeX, relativeY, 0, projection);
    const direct = projection.boardToGround(absolute.x, absolute.y);
    expect(canonical.x).toBeCloseTo(direct.x, 10);
    expect(canonical.z).toBeCloseTo(direct.z, 10);

    const rotatedAbsolute = rotateBoardPoint(absolute, 180);
    const rotated = dicePointToGround(relativeX, relativeY, 180, projection);
    const directRotated = projection.boardToGround(
      rotatedAbsolute.x,
      rotatedAbsolute.y,
    );
    expect(rotated.x).toBeCloseTo(directRotated.x, 10);
    expect(rotated.z).toBeCloseTo(directRotated.z, 10);
    expect(rotated.x).not.toBeCloseTo(canonical.x, 2);

    const rotated120 = dicePointToGround(relativeX, relativeY, 120, projection);
    const direct120 = projection.boardToGround(
      rotateBoardPoint(absolute, 120).x,
      rotateBoardPoint(absolute, 120).y,
    );
    expect(rotated120.x).toBeCloseTo(direct120.x, 10);
    expect(rotated120.z).toBeCloseTo(direct120.z, 10);
  });

  it("passes normalized rotation to the WebGL wrapper and keeps the 2D fallback upright", () => {
    shared.webgl = true;
    const webgl = render(
      <Dice3D
        value={6}
        phase="RESULT_DISPLAYED"
        sequence={null}
        rotationDegrees={420}
      />,
    );
    expect(screen.getByTestId("dice")).toHaveAttribute("data-renderer", "webgl");
    expect(screen.getByTestId("dice")).toHaveAttribute("data-rotation-degrees", "60");
    webgl.unmount();

    shared.webgl = false;
    render(
      <Dice3D
        value={6}
        phase="RESULT_DISPLAYED"
        sequence={null}
        rotationDegrees={Number.NaN}
      />,
    );
    const fallback = document.querySelector(".dice-fallback-layer");
    expect(fallback).toHaveAttribute("data-rotation-degrees", "0");
    expect(fallback?.getAttribute("style") ?? "").not.toContain("rotate");
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6");
  });
});

describe("cinematic anchors under viewer orientation", () => {
  const descriptor = buildPreviewCaptureDescriptor({
    capturerHouseId: "DRAKONIS",
    capturerRole: "wise",
    victimHouseId: "NORTHWOLF",
    victimRole: "fighter",
    seq: 501,
    cell: 12,
  });

  it("rotates capture-cell and base-slot anchors while keeping fallbacks centred", () => {
    const cellNumber = descriptor.cell ?? 12;
    const cellCanonical = captureCellPercent(descriptor.cell);
    const cell180 = captureCellPercent(descriptor.cell, 180);
    expect(cellCanonical).toEqual(
      boardPointToPercent(trackCellAt(cellNumber).center),
    );
    expect(cell180).toEqual(
      boardPointToPercent(
        rotateBoardPoint(trackCellAt(cellNumber).center, 180),
      ),
    );
    expect(cell180).not.toEqual(cellCanonical);
    expect(captureCellPercent(null, 180)).toEqual({ left: 50, top: 50 });
    expect(captureCellPercent(511, 60).left).toBeGreaterThanOrEqual(3);
    expect(captureCellPercent(511, 60).left).toBeLessThanOrEqual(97);

    for (const houseId of ["VALKYRIE", "DRAKONIS", "ELDERGROVE", "IRONCLAD"]) {
      const base0 = baseSlotPercent(houseId, 2);
      const base180 = baseSlotPercent(houseId, 2, 180);
      const expected = boardPointToPercent(
        rotateBoardPoint(baseSlotPoint(houseId, 2), 180),
      );
      expect(base0).toEqual(
        boardPointToPercent(baseSlotPoint(houseId, 2)),
      );
      expect(base180).toEqual(expected);
    }
  });

  it("stages the capture overlay from rotated anchors and marks the rotation", () => {
    render(
      <CaptureCinematicOverlay
        descriptor={descriptor}
        reducedMotion
        muted
        onToggleMuted={() => undefined}
        onSkip={() => undefined}
        rotationDegrees={180}
      />,
    );
    const layer = screen.getByTestId("cinematic-capture");
    expect(layer).toHaveAttribute("data-rotation-degrees", "180");

    const cell = captureCellPercent(descriptor.cell, 180);
    const attacker = baseSlotPercent(
      descriptor.house.houseId,
      descriptor.capturer.tokenIndex,
      180,
    );
    const victim = baseSlotPercent(
      descriptor.victimHouse.houseId,
      descriptor.victim.tokenIndex,
      180,
    );
    expect(layer.style.getPropertyValue("--cine-cell-x")).toBe(`${cell.left}%`);
    expect(layer.style.getPropertyValue("--cine-cell-y")).toBe(`${cell.top}%`);
    expect(layer.style.getPropertyValue("--cine-attacker-base-x")).toBe(
      `${attacker.left}%`,
    );
    expect(layer.style.getPropertyValue("--cine-attacker-base-y")).toBe(
      `${attacker.top}%`,
    );
    expect(layer.style.getPropertyValue("--cine-victim-base-x")).toBe(
      `${victim.left}%`,
    );
    expect(layer.style.getPropertyValue("--cine-victim-base-y")).toBe(
      `${victim.top}%`,
    );
  });

  it("passes rotation through CinematicOverlayHost and keeps text outside rotation", () => {
    render(
      <CinematicOverlayHost
        current={descriptor}
        reducedMotion
        muted
        onToggleMuted={() => undefined}
        onSkip={() => undefined}
        rotationDegrees={120}
      />,
    );
    expect(screen.getByTestId("cinematic-host")).toHaveAttribute(
      "data-rotation-degrees",
      "120",
    );
    expect(screen.getByTestId("cinematic-capture")).toHaveAttribute(
      "data-rotation-degrees",
      "120",
    );
    expect(screen.getByTestId("cinematic-attacker")).toHaveTextContent(
      descriptor.capturer.displayName,
    );
  });
});

function baseSlotPoint(houseId: string, slotIndex: number) {
  const index = ["VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM", "IRONCLAD"].indexOf(
    houseId,
  );
  return HOUSE_GEOMETRIES[index].slots[slotIndex];
}

describe("GameScreen orientation resolution", () => {
  function renderGameScreen(overrides: Partial<GameScreenProps> = {}) {
    const props: GameScreenProps = {
      match: started,
      events: [] as EventView[],
      viewerPlayerId: "player-host",
      canAct: true,
      onRoll: () => undefined,
      onMove: () => undefined,
      onSkip: () => undefined,
      onLeave: () => undefined,
      ...overrides,
    };
    return render(<GameScreen {...props} />);
  }

  it.each([
    ["player-host", "0", "180"],
    ["player-4", "1", "120"],
    ["player-5", "2", "60"],
  ])(
    "anchors online viewer %s to house %s (%s degrees)",
    (viewerPlayerId, house, rotation) => {
      renderGameScreen({ viewerPlayerId });
      const stage = screen.getByRole("region", { name: "Game board" });
      expect(stage).toHaveAttribute("data-rotation-degrees", rotation);
      expect(stage).toHaveAttribute("data-viewer-house", house);
      expect(screen.getByTestId("arena-board")).toHaveAttribute(
        "data-rotation-degrees",
        rotation,
      );
      expect(screen.getByTestId("board-rotor").style.transform).toBe(
        `rotate(${rotation}deg)`,
      );
      expect(screen.getByTestId("character-coin-layer")).toHaveAttribute(
        "data-rotation-degrees",
        rotation,
      );
      expect(screen.getByTestId("cinematic-host")).toHaveAttribute(
        "data-rotation-degrees",
        rotation,
      );
    },
  );

  it("keeps spectators and unresolved identities at canonical 0 degrees", () => {
    const spectator = renderGameScreen({ viewerPlayerId: "not-a-player" });
    let stage = screen.getByRole("region", { name: "Game board" });
    expect(stage).toHaveAttribute("data-rotation-degrees", "0");
    expect(stage).not.toHaveAttribute("data-viewer-house");
    expect(screen.getByTestId("board-rotor").style.transform).toBe("rotate(0deg)");
    spectator.unmount();

    renderGameScreen({ viewerPlayerId: null });
    stage = screen.getByRole("region", { name: "Game board" });
    expect(stage).toHaveAttribute("data-rotation-degrees", "0");
    expect(stage).not.toHaveAttribute("data-viewer-house");
  });

  it("uses the explicit local house anchor in local mode and stays canonical without one", () => {
    const local = renderGameScreen({
      localMode: true,
      viewerPlayerId: null,
      localHouseIndex: 2,
    });
    let stage = screen.getByRole("region", { name: "Game board" });
    expect(stage).toHaveAttribute("data-rotation-degrees", "60");
    expect(stage).toHaveAttribute("data-viewer-house", "2");
    local.unmount();

    renderGameScreen({ localMode: true, viewerPlayerId: null });
    stage = screen.getByRole("region", { name: "Game board" });
    expect(stage).toHaveAttribute("data-rotation-degrees", "0");
    expect(stage).not.toHaveAttribute("data-viewer-house");
  });

  it("ignores localHouseIndex outside local mode and keeps online identity authoritative", () => {
    renderGameScreen({
      viewerPlayerId: "player-4",
      localHouseIndex: 3,
      onMove: () => undefined,
    });
    const stage = screen.getByRole("region", { name: "Game board" });
    expect(stage).toHaveAttribute("data-rotation-degrees", "120");
    expect(stage).toHaveAttribute("data-viewer-house", "1");
  });
});
