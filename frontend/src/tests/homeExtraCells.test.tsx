/* Focused verification for the two inserted home-path cells in all six houses.
 * Covers shared geometry, layout metadata, token placement, local engine
 * movement, authoritative animation path mapping and SVG rendering. */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type {
  EventView,
  LegalMove,
  LocalMatchView,
  MoveStepView,
  TokenView,
} from "@/types";
import Board from "@/components/Board";
import BoardCells from "@/features/game/board/BoardCells";
import {
  BOARD_CENTER,
  CENTRAL_TRIANGLE_POLYGONS,
  FINISH_ANCHOR_RADIUS,
  HOME_EXTRA_CELL_GEOMETRY,
  HOME_EXTRA_CELL_SIZE,
  HOME_EXTRA_GAP,
  HOME_EXTRA_RADII,
  HOME_LANE_COORDINATES,
  HOME_LANE_LENGTH,
  HOUSE_CORRIDOR_ANGLES,
  HOUSE_CORRIDOR_GEOMETRY,
  finishPointForHouse,
  homeExtraPointForHouse,
  rotatePointAroundCenter,
  type Point,
} from "@/features/game/board/boardGeometry";
import {
  HOME_LANE_LAYOUT,
  laneCellAt,
} from "@/features/game/board/homeLaneLayout";
import { computeTokenLayout } from "@/features/game/board/tokenLayout";
import { tokenPosition } from "@/features/game/board/tokenPosition";
import {
  FINISH_PROGRESS,
  HOME_EXTRA_LANE_INDICES,
  HOME_LANE_CORRIDOR_CELLS,
  HOUSES,
  LANE_PROGRESS_OFFSET,
  homeLaneCellId,
  homeLaneCellIds,
} from "@/game/board";
import {
  createLocalMatch,
  localMove,
  localMoveSteps,
  localRoll,
  type LocalMatchConfig,
} from "@/game/localEngine";
import {
  resolveCoinMove,
  stepBoardPoint,
} from "@/animations/coins/utils/coinMovePlan";
import {
  createCoinPath,
  evaluateCoinMove,
} from "@/animations/coins/utils/coinPathAnimator";

const die = (value: number) => () => (value - 0.5) / 6;

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function pointInTriangle(point: Point, triangle: readonly Point[]): boolean {
  const [a, b, c] = triangle;
  const area = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const total = area(a, b, c);
  const s1 = area(point, a, b);
  const s2 = area(point, b, c);
  const s3 = area(point, c, a);
  const inside =
    (s1 <= 0 && s2 <= 0 && s3 <= 0) || (s1 >= 0 && s2 >= 0 && s3 >= 0);
  return (
    inside &&
    Math.abs(Math.abs(s1) + Math.abs(s2) + Math.abs(s3) - Math.abs(total)) < 1
  );
}

function token(patch: Partial<TokenView> = {}): TokenView {
  return {
    id: "team_1:token:0",
    index: 0,
    team_id: "team_1",
    state: "BASE",
    progress: null,
    cell: null,
    ...patch,
  };
}

function makeConfig(): LocalMatchConfig {
  return {
    matchId: "home_extra_match",
    name: "Home Extra Arena",
    rng: () => 0.5,
    teams: [
      { house: "VALKYRIE", name: "Valkyrie", players: [{ name: "Astra" }] },
      { house: "DRAKONIS", name: "Drakonis", players: [{ name: "Boreas" }] },
    ],
  };
}

function setToken(
  match: LocalMatchView,
  teamId: string,
  tokenIndex: number,
  patch: Partial<TokenView>,
): void {
  const team = match.state?.teams.find((candidate) => candidate.id === teamId);
  if (!team) throw new Error(`Unknown team ${teamId}`);
  team.tokens[tokenIndex] = { ...team.tokens[tokenIndex], ...patch };
}

function makeMovementEvent(steps: MoveStepView[]): EventView {
  return {
    seq: 1,
    type: "TokenEnteredHomeLane",
    payload: {
      team_id: "t1",
      token_id: "team_1:token_0",
      token_index: 0,
      from_state: "HOME_LANE",
      from_progress: LANE_PROGRESS_OFFSET + 4,
      from_cell: null,
      to_state: steps[steps.length - 1].state,
      to_progress: steps[steps.length - 1].progress,
      steps,
    },
  };
}

describe("six-house home extra cell geometry", () => {
  it("places two extra cells per house between H4 and the finish with stable ids", () => {
    expect(HOME_LANE_LENGTH).toBe(8);
    expect(HOME_LANE_CORRIDOR_CELLS).toBe(5);
    expect(HOME_EXTRA_LANE_INDICES).toEqual([5, 6]);
    expect(LANE_PROGRESS_OFFSET).toBe(75);
    expect(FINISH_PROGRESS).toBe(82);
    expect(HOME_EXTRA_CELL_GEOMETRY).toHaveLength(12);

    for (let houseIndex = 0; houseIndex < 6; houseIndex += 1) {
      const house = HOUSES[houseIndex];
      const entries = HOME_EXTRA_CELL_GEOMETRY.filter(
        (entry) => entry.houseIndex === houseIndex,
      );
      expect(entries.map((entry) => entry.cellId)).toEqual([
        `${house.id}_HOME_EXTRA_1`,
        `${house.id}_HOME_EXTRA_2`,
      ]);
      expect(entries.map((entry) => entry.extraIndex)).toEqual([1, 2]);
      expect(entries.map((entry) => entry.laneIndex)).toEqual([5, 6]);
      expect(entries.map((entry) => entry.progress)).toEqual([80, 81]);
      expect(entries.every((entry) => entry.size === HOME_EXTRA_CELL_SIZE)).toBe(true);
      expect(entries.map((entry) => entry.radius)).toEqual([...HOME_EXTRA_RADII]);
      expect(entries.map((entry) => entry.center)).toEqual([
        homeExtraPointForHouse(houseIndex, 1),
        homeExtraPointForHouse(houseIndex, 2),
      ]);
      expect(entries.map((entry) => entry.rotationDegrees)).toEqual([
        houseIndex * 60,
        houseIndex * 60,
      ]);
      expect(HOME_LANE_COORDINATES[houseIndex]).toHaveLength(8);
      expect(HOME_LANE_COORDINATES[houseIndex][5]).toEqual(entries[0].center);
      expect(HOME_LANE_COORDINATES[houseIndex][6]).toEqual(entries[1].center);
      expect(HOME_LANE_COORDINATES[houseIndex][7]).toEqual(
        finishPointForHouse(houseIndex),
      );
      expect(HOUSE_CORRIDOR_ANGLES[houseIndex]).toBe((270 + houseIndex * 60) % 360);
      expect(HOUSE_CORRIDOR_GEOMETRY[houseIndex].tangentAngle).toBe(houseIndex * 60);
    }
  });

  it("keeps all 12 extra cells unique, inside their own wedge and non-overlapping", () => {
    const centers = HOME_EXTRA_CELL_GEOMETRY.map(
      ({ center }) => `${center.x}:${center.y}`,
    );
    expect(new Set(centers).size).toBe(12);

    for (const entry of HOME_EXTRA_CELL_GEOMETRY) {
      const triangle = CENTRAL_TRIANGLE_POLYGONS[entry.houseIndex];
      expect(pointInTriangle(entry.center, triangle)).toBe(true);
      expect(distance(entry.center, BOARD_CENTER)).toBeCloseTo(entry.radius, 2);
      // Every cell stays inside the central triangle radius, away from the
      // outer edge where H4 sits.
      expect(entry.radius + entry.size / 2).toBeLessThan(
        distance(triangle[1], BOARD_CENTER),
      );
    }

    for (let i = 0; i < HOME_EXTRA_CELL_GEOMETRY.length; i += 1) {
      for (let j = i + 1; j < HOME_EXTRA_CELL_GEOMETRY.length; j += 1) {
        const a = HOME_EXTRA_CELL_GEOMETRY[i];
        const b = HOME_EXTRA_CELL_GEOMETRY[j];
        const separation = distance(a.center, b.center);
        expect(separation).toBeGreaterThan(HOME_EXTRA_CELL_SIZE);
        if (a.houseIndex === b.houseIndex) {
          expect(a.extraIndex < b.extraIndex).toBe(true);
          expect(separation).toBeCloseTo(HOME_EXTRA_CELL_SIZE + HOME_EXTRA_GAP, 2);
        }
      }
    }

    // Radial ordering: H4 -> EXTRA_1 -> EXTRA_2 -> FINISH.
    for (let houseIndex = 0; houseIndex < 6; houseIndex += 1) {
      const h4 = HOME_LANE_COORDINATES[houseIndex][4];
      const extra1 = HOME_LANE_COORDINATES[houseIndex][5];
      const extra2 = HOME_LANE_COORDINATES[houseIndex][6];
      const finish = HOME_LANE_COORDINATES[houseIndex][7];
      const radii = [h4, extra1, extra2, finish].map((point) =>
        distance(point, BOARD_CENTER),
      );
      expect(radii[0]).toBeGreaterThan(radii[1]);
      expect(radii[1]).toBeGreaterThan(radii[2]);
      expect(radii[2]).toBeGreaterThan(radii[3]);
      expect(distance(finish, BOARD_CENTER)).toBeCloseTo(FINISH_ANCHOR_RADIUS, 3);
      // Gap between H4 and extra 1; extra 2 still clears the finish ring.
      expect(radii[0] - radii[1]).toBeGreaterThan(HOME_EXTRA_CELL_SIZE / 2 + 0.89);
      expect(radii[2] - radii[3]).toBeGreaterThan(13.4);
    }
  });

  it("derives all six houses by symmetric 60-degree rotations of the canonical house", () => {
    for (let houseIndex = 1; houseIndex < 6; houseIndex += 1) {
      const rotation = houseIndex * 60;
      for (let laneIndex = 0; laneIndex < HOME_LANE_LENGTH; laneIndex += 1) {
        const canonical = rotatePointAroundCenter(
          HOME_LANE_COORDINATES[0][laneIndex],
          rotation,
        );
        const rotated = HOME_LANE_COORDINATES[houseIndex][laneIndex];
        expect(distance(canonical, rotated)).toBeLessThan(0.02);
      }
    }
  });

  it("exports ordered eight-position layout metadata with extras as smaller cells", () => {
    expect(HOME_LANE_LAYOUT).toHaveLength(6);
    for (let houseIndex = 0; houseIndex < 6; houseIndex += 1) {
      const house = HOUSES[houseIndex];
      const cells = HOME_LANE_LAYOUT[houseIndex];
      expect(cells).toHaveLength(8);
      expect(cells.map((cell) => cell.cellId)).toEqual(homeLaneCellIds(house.id));
      expect(cells.map((cell) => cell.laneIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      expect(cells.map((cell) => cell.progress)).toEqual([75, 76, 77, 78, 79, 80, 81, 82]);
      expect(cells.map((cell) => cell.isExtra)).toEqual([
        false, false, false, false, false, true, true, false,
      ]);
      expect(cells.map((cell) => cell.extraIndex)).toEqual([
        null, null, null, null, null, 1, 2, null,
      ]);
      expect(cells.map((cell) => cell.isFinish)).toEqual([
        false, false, false, false, false, false, false, true,
      ]);
      expect(cells.map((cell) => cell.cellSize)).toEqual([
        29.5, 29.5, 29.5, 29.5, 29.5, HOME_EXTRA_CELL_SIZE, HOME_EXTRA_CELL_SIZE, 29.5,
      ]);
      expect(cells.map((cell) => cell.center)).toEqual([
        ...HOME_LANE_COORDINATES[houseIndex],
      ]);
      expect(cells.every((cell) => cell.angle === houseIndex * 60)).toBe(true);
      expect(cells[5].cellId).toBe(`${house.id}_HOME_EXTRA_1`);
      expect(cells[6].cellId).toBe(`${house.id}_HOME_EXTRA_2`);
      expect(cells[7].cellId).toBe(`${house.id}_HOME_FINISH`);
      expect(homeLaneCellId(house.id, 5)).toBe(cells[5].cellId);
      expect(homeLaneCellId(house.id, 6)).toBe(cells[6].cellId);
      expect(laneCellAt(houseIndex, 5).center).toEqual(cells[5].center);
      expect(laneCellAt(houseIndex, 6).center).toEqual(cells[6].center);
    }
  });
});

describe("tokens on extra home-path cells", () => {
  it("positions HOME_LANE tokens on extras with extra metadata and finishes at the anchor", () => {
    for (let houseIndex = 0; houseIndex < 6; houseIndex += 1) {
      const extra1 = tokenPosition(
        houseIndex,
        token({ state: "HOME_LANE", progress: 80 }),
      );
      expect(extra1).toEqual({
        kind: "lane",
        ...homeExtraPointForHouse(houseIndex, 1),
        groupKey: `lane:${houseIndex}:5`,
        cellSize: HOME_EXTRA_CELL_SIZE,
        isExtra: true,
      });
      const extra2 = tokenPosition(
        houseIndex,
        token({ state: "HOME_LANE", progress: 81 }),
      );
      expect(extra2).toEqual({
        kind: "lane",
        ...homeExtraPointForHouse(houseIndex, 2),
        groupKey: `lane:${houseIndex}:6`,
        cellSize: HOME_EXTRA_CELL_SIZE,
        isExtra: true,
      });
      const finished = tokenPosition(
        houseIndex,
        token({ state: "FINISHED", progress: FINISH_PROGRESS }),
      );
      expect(finished).toMatchObject({
        kind: "finished",
        ...finishPointForHouse(houseIndex),
        groupKey: `finished:${houseIndex}`,
      });
      expect(finished.isExtra).toBeUndefined();
    }
  });

  it("lays out single and stacked tokens inside the smaller extra cell", () => {
    const single = computeTokenLayout({
      cellKind: "extra",
      cellSize: HOME_EXTRA_CELL_SIZE,
      tokens: [{ tokenId: "t1", teamId: "team_1", index: 0 }],
    });
    expect(single).toEqual([
      { tokenId: "t1", teamId: "team_1", x: 0, y: 0, scale: 0.58 },
    ]);
    const stacked = computeTokenLayout({
      cellKind: "extra",
      cellSize: HOME_EXTRA_CELL_SIZE,
      tokens: [
        { tokenId: "t1", teamId: "team_1", index: 0 },
        { tokenId: "t2", teamId: "team_1", index: 1 },
        { tokenId: "t3", teamId: "team_1", index: 2 },
        { tokenId: "t4", teamId: "team_1", index: 3 },
      ],
    });
    expect(stacked).toHaveLength(4);
    expect(stacked.every((entry) => entry.scale < 0.58)).toBe(true);
    expect(new Set(stacked.map(({ x, y }) => `${x}:${y}`)).size).toBe(4);
    // A scale-0.24 coin spans 0.24 * 0.72 * CELL_SIZE diameter; keep every
    // stacked coin fully inside the 16.5-unit extra square.
    const coinRadius = (0.24 * 0.72 * 29.5) / 2;
    for (const entry of stacked) {
      expect(Math.abs(entry.x) + coinRadius).toBeLessThan(HOME_EXTRA_CELL_SIZE / 2);
      expect(Math.abs(entry.y) + coinRadius).toBeLessThan(HOME_EXTRA_CELL_SIZE / 2);
    }
  });
});

describe("movement through both extra cells", () => {
  it("local engine steps visit EXTRA_1, EXTRA_2 and FINISH individually", () => {
    for (let houseIndex = 0; houseIndex < 6; houseIndex += 1) {
      const house = HOUSES[houseIndex];
      const move: LegalMove = {
        token_index: 0,
        token_id: `${house.id}_token_0`,
        team_id: "t1",
        route: "HOME_LANE",
        from_state: "HOME_LANE",
        from_progress: 79,
        from_cell: null,
        to_state: "FINISHED",
        to_progress: FINISH_PROGRESS,
        to_cell: null,
        to_lane_index: 7,
        dice_value: 3,
        finishes: true,
        exits_base: false,
        enters_lane: false,
        captures: [],
      };
      expect(localMoveSteps(move, houseIndex)).toEqual([
        {
          state: "HOME_LANE",
          progress: 80,
          cell: null,
          lane_index: 5,
          cell_id: `${house.id}_HOME_EXTRA_1`,
        },
        {
          state: "HOME_LANE",
          progress: 81,
          cell: null,
          lane_index: 6,
          cell_id: `${house.id}_HOME_EXTRA_2`,
        },
        {
          state: "FINISHED",
          progress: 82,
          cell: null,
          lane_index: 7,
          cell_id: `${house.id}_HOME_FINISH`,
        },
      ]);
    }
  });

  it("local engine refuses premature finish and overshoot from extras", () => {
    const match = createLocalMatch(makeConfig());
    setToken(match, "team_1", 0, { state: "HOME_LANE", progress: 79, cell: null });
    const rolled = localRoll(match, die(2));
    const move = rolled.match.legal_moves.find((candidate) => candidate.token_index === 0);
    expect(move).toMatchObject({
      route: "HOME_LANE",
      to_state: "HOME_LANE",
      to_progress: 81,
      to_lane_index: 6,
      finishes: false,
    });
    const moved = localMove(rolled.match, 0, "HOME_LANE");
    expect(moved.match.state!.teams[0].tokens[0]).toMatchObject({
      state: "HOME_LANE",
      progress: 81,
      cell: null,
    });
    const event = moved.events.find((candidate) => candidate.type === "TokenMoved")!;
    expect(event.payload.steps).toEqual([
      {
        state: "HOME_LANE",
        progress: 80,
        cell: null,
        lane_index: 5,
        cell_id: "VALKYRIE_HOME_EXTRA_1",
      },
      {
        state: "HOME_LANE",
        progress: 81,
        cell: null,
        lane_index: 6,
        cell_id: "VALKYRIE_HOME_EXTRA_2",
      },
    ]);

    // From EXTRA_2 only a 1 reaches the finish exactly; a 2 overshoots.
    const atExtra2 = createLocalMatch(makeConfig());
    setToken(atExtra2, "team_1", 0, { state: "HOME_LANE", progress: 81, cell: null });
    expect(
      localRoll(atExtra2, die(1)).match.legal_moves.filter(
        (candidate) => candidate.token_index === 0,
      ),
    ).toHaveLength(1);
    const overshoot = localRoll(atExtra2, die(2));
    expect(overshoot.match.legal_moves).toHaveLength(0);
    expect(overshoot.match.state?.current_team_id).toBe("team_2");
  });

  it("local engine finishes exactly from H4 after traversing both extras", () => {
    const match = createLocalMatch(makeConfig());
    setToken(match, "team_1", 0, { state: "HOME_LANE", progress: 79, cell: null });
    const rolled = localRoll(match, die(3));
    const move = rolled.match.legal_moves.find((candidate) => candidate.token_index === 0);
    expect(move).toMatchObject({
      route: "HOME_LANE",
      to_state: "FINISHED",
      to_progress: FINISH_PROGRESS,
      to_lane_index: 7,
      finishes: true,
    });
    const finished = localMove(rolled.match, 0, "HOME_LANE");
    const event = finished.events.find(
      (candidate) => candidate.type === "TokenMoved",
    )!;
    const emittedSteps = event.payload.steps as MoveStepView[];
    expect(emittedSteps.map((step) => step.cell_id)).toEqual([
      "VALKYRIE_HOME_EXTRA_1",
      "VALKYRIE_HOME_EXTRA_2",
      "VALKYRIE_HOME_FINISH",
    ]);
    expect(finished.match.state!.teams[0].tokens[0]).toMatchObject({
      state: "FINISHED",
      progress: FINISH_PROGRESS,
    });
    expect(finished.match.teams[0].progress_score).toBe(84);
  });

  it("animation path maps every authoritative step to its own extra cell centre", () => {
    for (let houseIndex = 0; houseIndex < 6; houseIndex += 1) {
      const house = HOUSES[houseIndex];
      const steps = [
        { state: "HOME_LANE", progress: 80, cell: null, lane_index: 5, cell_id: `${house.id}_HOME_EXTRA_1` },
        { state: "HOME_LANE", progress: 81, cell: null, lane_index: 6, cell_id: `${house.id}_HOME_EXTRA_2` },
        { state: "FINISHED", progress: 82, cell: null, lane_index: 7, cell_id: `${house.id}_HOME_FINISH` },
      ];
      const event = makeMovementEvent(steps);
      const resolved = resolveCoinMove(houseIndex, event);
      expect(resolved).not.toBeNull();
      expect(resolved!.from).toEqual(laneCellAt(houseIndex, 4).center);
      expect(resolved!.cells).toEqual([
        homeExtraPointForHouse(houseIndex, 1),
        homeExtraPointForHouse(houseIndex, 2),
        finishPointForHouse(houseIndex),
      ]);
      expect(resolved!.cells).toHaveLength(3);
      expect(resolved!.cells[0]).not.toEqual(resolved!.from);
      expect(resolved!.cells[1]).not.toEqual(resolved!.cells[0]);
      expect(resolved!.cells[2]).not.toEqual(resolved!.cells[1]);
      steps.forEach((step, index) => {
        expect(stepBoardPoint(houseIndex, step)).toEqual(resolved!.cells[index]);
      });
    }
  });

  it("physically hops onto EXTRA_1, EXTRA_2 and FINISH without skipping either extra cell", () => {
    for (let houseIndex = 0; houseIndex < 6; houseIndex += 1) {
      const house = HOUSES[houseIndex];
      const steps = [
        { state: "HOME_LANE", progress: 80, cell: null, lane_index: 5, cell_id: `${house.id}_HOME_EXTRA_1` },
        { state: "HOME_LANE", progress: 81, cell: null, lane_index: 6, cell_id: `${house.id}_HOME_EXTRA_2` },
        { state: "FINISHED", progress: 82, cell: null, lane_index: 7, cell_id: `${house.id}_HOME_FINISH` },
      ];
      const resolved = resolveCoinMove(houseIndex, makeMovementEvent(steps));
      expect(resolved).not.toBeNull();
      const path = {
        ...createCoinPath(resolved!.from, resolved!.cells),
        stepMs: 100,
        settleMs: 50,
      };
      const extra1 = homeExtraPointForHouse(houseIndex, 1);
      const extra2 = homeExtraPointForHouse(houseIndex, 2);
      const finish = finishPointForHouse(houseIndex);

      // At each hop boundary the animated miniature is exactly on the
      // authoritative cell centre, including both extra cells in order.
      const atExtra1 = evaluateCoinMove(path, 100);
      expect(atExtra1.x).toBeCloseTo(extra1.x, 6);
      expect(atExtra1.y).toBeCloseTo(extra1.y, 6);
      const atExtra2 = evaluateCoinMove(path, 200);
      expect(atExtra2.x).toBeCloseTo(extra2.x, 6);
      expect(atExtra2.y).toBeCloseTo(extra2.y, 6);
      const atFinish = evaluateCoinMove(path, 300);
      expect(atFinish.x).toBeCloseTo(finish.x, 6);
      expect(atFinish.y).toBeCloseTo(finish.y, 6);

      // Visual stacked-anchor overrides must not collapse the intermediate hops.
      const withOverrides = evaluateCoinMove(
        path,
        200,
        {
          start: laneCellAt(houseIndex, 4).center,
          end: finish,
        },
      );
      expect(withOverrides.x).toBeCloseTo(extra2.x, 6);
      expect(withOverrides.y).toBeCloseTo(extra2.y, 6);
    }
  });
});

describe("extra cell SVG rendering", () => {
  it("renders all 12 extra cells alongside 48 ordered lane cells and six finish anchors", () => {
    render(
      <svg>
        <BoardCells />
      </svg>,
    );
    expect(screen.getAllByTestId("home-lane")).toHaveLength(6);
    const laneCells = screen.getAllByTestId("lane-cell");
    expect(laneCells).toHaveLength(48);
    const extraCells = screen.getAllByTestId("home-extra-cell");
    expect(extraCells).toHaveLength(12);
    expect(extraCells.every((cell) => cell.getAttribute("width") === "16.5")).toBe(true);
    expect(extraCells.every((cell) => cell.getAttribute("height") === "16.5")).toBe(true);
    expect(screen.getAllByTestId("home-finish-anchor")).toHaveLength(6);

    for (const house of HOUSES) {
      const cells = laneCells.filter(
        (cell) => cell.getAttribute("data-house") === house.id,
      );
      expect(cells).toHaveLength(8);
      expect(cells.map((cell) => cell.getAttribute("data-cell-id"))).toEqual(
        homeLaneCellIds(house.id),
      );
      expect(cells.map((cell) => Number(cell.getAttribute("data-lane-index")))).toEqual([
        0, 1, 2, 3, 4, 5, 6, 7,
      ]);
      const extras = cells.filter((cell) => cell.getAttribute("data-extra") === "true");
      expect(extras).toHaveLength(2);
      expect(extras.map((cell) => cell.getAttribute("data-cell-id"))).toEqual([
        `${house.id}_HOME_EXTRA_1`,
        `${house.id}_HOME_EXTRA_2`,
      ]);
      expect(extras.map((cell) => cell.getAttribute("data-extra-index"))).toEqual(["1", "2"]);
      expect(extras.map((cell) => cell.getAttribute("data-cell-size"))).toEqual([
        "16.5", "16.5",
      ]);
      expect(
        cells.filter((cell) => cell.getAttribute("data-finish") === "true"),
      ).toHaveLength(1);
    }
  });

  it("paints extra cells above the central sector so none are visually hidden", () => {
    render(<Board teams={[]} />);
    const board = screen.getByTestId("arena-board");
    const sectors = new Map(
      Array.from(board.querySelectorAll('[data-testid="central-sector"]')).map(
        (sector) => [sector.getAttribute("data-house"), sector],
      ),
    );
    const extras = Array.from(
      board.querySelectorAll('[data-testid="home-extra-cell"]'),
    );
    expect(extras).toHaveLength(12);
    for (const extra of extras) {
      const house = extra.closest('[data-testid="lane-cell"]')?.getAttribute("data-house");
      const sector = sectors.get(house ?? "");
      expect(sector).toBeDefined();
      // DOCUMENT_POSITION_FOLLOWING means the extra is later in SVG paint
      // order than its opaque central wedge polygon.
      expect(
        sector!.compareDocumentPosition(extra) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).not.toBe(0);
    }
  });

  it("renders tokens standing on extra cells at the extra cell centres", () => {
    const teams = [
      {
        id: "team_1",
        name: "Valkyrie",
        house_index: 0,
        colour_hex: "#e63946",
        tokens: [
          token({ id: "team_1:token:0", index: 0, team_id: "team_1", state: "HOME_LANE", progress: 80 }),
          token({ id: "team_1:token:1", index: 1, team_id: "team_1", state: "HOME_LANE", progress: 81 }),
          token({ id: "team_1:token:2", index: 2, team_id: "team_1", state: "FINISHED", progress: FINISH_PROGRESS }),
          token({ id: "team_1:token:3", index: 3, team_id: "team_1" }),
        ],
      },
    ];
    render(<Board teams={teams} activeHouseIndices={[0]} />);
    const rendered = screen.getAllByTestId("token");
    const byId = (id: string) =>
      rendered.find((element) => element.getAttribute("data-token-id") === id)!;
    const extra1 = homeExtraPointForHouse(0, 1);
    const extra2 = homeExtraPointForHouse(0, 2);
    const finish = finishPointForHouse(0);
    const t0 = byId("team_1:token:0");
    const t1 = byId("team_1:token:1");
    const t2 = byId("team_1:token:2");
    expect(t0.getAttribute("transform")).toBe(`translate(${extra1.x} ${extra1.y})`);
    expect(t1.getAttribute("transform")).toBe(`translate(${extra2.x} ${extra2.y})`);
    expect(t2.getAttribute("transform")).toBe(`translate(${finish.x} ${finish.y})`);
    expect(t0).toHaveClass("token--lane");
    expect(t1).toHaveClass("token--lane");
    expect(t2).toHaveClass("token--finished");
  });
});
