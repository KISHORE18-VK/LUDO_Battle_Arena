/* Runtime procedural biome ground maps.
 *
 * Each house polygon is painted in board SVG space as a 2D canvas texture that
 * is UV-mapped onto the full-polygon terrain mesh. The four coin anchors are
 * cut out of the alpha channel so the SVG token halos/badges above the terrain
 * area remain visible through the WebGL overlay. Pure function of the layout;
 * returns null outside the browser (tests/jsdom). */

import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  type Texture,
} from "three";
import type { Point } from "@/features/game/board/boardGeometry";
import type { HouseId } from "@/types";
import {
  BIOME_COIN_HOLE_RADIUS_PX,
  BIOME_GROUND_Y,
  signedDistanceToConvexPolygon,
} from "./biomeTerrain";
import type {
  HouseBiomeLayout,
  MiniatureDimensions,
  MiniatureLocalPoint,
} from "./houseMiniatureTypes";

const BOARD_PX = 600;
const TEXTURE_SIZE = 900;

interface Painter {
  readonly ctx: CanvasRenderingContext2D;
  readonly layout: HouseBiomeLayout;
  readonly dims: MiniatureDimensions;
  readonly rng: () => number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

function createRng(seed: number): () => number {
  let state = (Math.floor(seed) % 2147483646) + 1 || 1;
  return () => {
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function project(painter: Painter, x: number, z: number): Point {
  return painter.layout.projectLocal(x, BIOME_GROUND_Y, z);
}

function tracePath(
  painter: Painter,
  ctx: CanvasRenderingContext2D,
  points: readonly MiniatureLocalPoint[],
  close = true,
): void {
  ctx.beginPath();
  points.forEach((point, index) => {
    const board = project(painter, point.x, point.z);
    if (index === 0) ctx.moveTo(board.x, board.y);
    else ctx.lineTo(board.x, board.y);
  });
  if (close) ctx.closePath();
}

function strokeLocal(
  painter: Painter,
  ctx: CanvasRenderingContext2D,
  points: readonly MiniatureLocalPoint[],
  color: string,
  width: number,
  dash: number[] = [],
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash(dash);
  tracePath(painter, ctx, points, false);
  ctx.stroke();
  ctx.restore();
}

function ringPoints(
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  wobble = 0,
  frequency = 3,
  phase = 0,
  samples = 72,
): MiniatureLocalPoint[] {
  const points: MiniatureLocalPoint[] = [];
  for (let index = 0; index < samples; index += 1) {
    const angle = (index / samples) * Math.PI * 2;
    const factor = 1 + Math.sin(angle * frequency + phase) * wobble;
    points.push({
      x: cx + Math.cos(angle) * rx * factor,
      z: cz + Math.sin(angle) * rz * factor,
    });
  }
  return points;
}

function localPoint(painter: Painter, margin: number): MiniatureLocalPoint | null {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const x = painter.minX + painter.rng() * (painter.maxX - painter.minX);
    const z = painter.minZ + painter.rng() * (painter.maxZ - painter.minZ);
    const point = { x, z };
    if (signedDistanceToConvexPolygon(point, painter.layout.groundPolygon) >= margin) {
      return point;
    }
  }
  return null;
}

function fillSoftBlob(
  painter: Painter,
  ctx: CanvasRenderingContext2D,
  x: number,
  z: number,
  boardRadius: number,
  color: string,
  edgeColor: string,
): void {
  const board = project(painter, x, z);
  const gradient = ctx.createRadialGradient(board.x, board.y, 0, board.x, board.y, boardRadius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, edgeColor);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(board.x, board.y, boardRadius, 0, Math.PI * 2);
  ctx.fill();
}

function fillGlow(painter: Painter, ctx: CanvasRenderingContext2D, color: string, edge: string, radiusPx: number): void {
  const board = project(painter, 0, 0);
  const gradient = ctx.createRadialGradient(board.x, board.y, 0, board.x, board.y, radiusPx);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, edge);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, BOARD_PX, BOARD_PX);
}

function drawSpeckles(
  painter: Painter,
  ctx: CanvasRenderingContext2D,
  count: number,
  colors: readonly string[],
  minRadius: number,
  maxRadius: number,
  margin = 0.012,
): void {
  for (let index = 0; index < count; index += 1) {
    const point = localPoint(painter, margin);
    if (!point) continue;
    const board = project(painter, point.x, point.z);
    ctx.fillStyle = colors[Math.floor(painter.rng() * colors.length) % colors.length];
    ctx.beginPath();
    ctx.arc(board.x, board.y, minRadius + painter.rng() * (maxRadius - minRadius), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(0.6, size * 0.22);
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.5, size * 0.3), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWindCurves(
  painter: Painter,
  ctx: CanvasRenderingContext2D,
  count: number,
  colors: readonly string[],
  width: number,
): void {
  for (let index = 0; index < count; index += 1) {
    const start = localPoint(painter, 0.02);
    if (!start) continue;
    const length = 0.14 + painter.rng() * 0.14;
    const angle = painter.rng() * Math.PI * 2;
    const bend = (painter.rng() - 0.5) * 0.08;
    const points: MiniatureLocalPoint[] = [];
    for (let step = 0; step <= 8; step += 1) {
      const t = step / 8;
      const along = (t - 0.5) * length;
      const across = Math.sin(t * Math.PI) * bend;
      points.push({
        x: start.x + Math.cos(angle) * along - Math.sin(angle) * across,
        z: start.z + Math.sin(angle) * along + Math.cos(angle) * across,
      });
    }
    ctx.save();
    ctx.globalAlpha = 0.35 + painter.rng() * 0.35;
    strokeLocal(
      painter,
      ctx,
      points,
      colors[index % colors.length],
      width * (0.65 + painter.rng() * 0.6),
    );
    ctx.restore();
  }
}

function cutCoinHoles(painter: Painter): void {
  const { ctx, layout } = painter;
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000";
  for (const coin of layout.coins) {
    const board = project(painter, coin.x, coin.z);
    ctx.beginPath();
    ctx.arc(board.x, board.y, BIOME_COIN_HOLE_RADIUS_PX, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------- VALKYRIE -------------------------------- */

function paintCloudBank(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  shade: string,
): void {
  // Soft blue-grey under-shadow gives each cumulus cloud volume.
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.ellipse(x + scale * 0.12, y + scale * 0.35, scale * 1.35, scale * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  // Overlapping white puffs along the bank.
  const puffs: Array<readonly [number, number, number]> = [
    [-0.95, 0.12, 0.52],
    [-0.42, -0.12, 0.68],
    [0.14, -0.24, 0.78],
    [0.72, -0.02, 0.6],
    [1.12, 0.2, 0.44],
    [0.02, 0.24, 0.62],
  ];
  for (const [dx, dy, radius] of puffs) {
    const gradient = ctx.createRadialGradient(
      x + dx * scale - radius * scale * 0.25,
      y + dy * scale - radius * scale * 0.3,
      0,
      x + dx * scale,
      y + dy * scale,
      radius * scale,
    );
    gradient.addColorStop(0, "rgba(255,255,255,.98)");
    gradient.addColorStop(0.7, "rgba(244,249,255,.94)");
    gradient.addColorStop(1, "rgba(216,233,250,.72)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x + dx * scale, y + dy * scale, radius * scale, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Sample a point whose distance to the wedge outline lies in [margin, maxDepth]. */
function edgePoint(painter: Painter, margin: number, maxDepth: number): MiniatureLocalPoint | null {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const x = painter.minX + painter.rng() * (painter.maxX - painter.minX);
    const z = painter.minZ + painter.rng() * (painter.maxZ - painter.minZ);
    const distance = signedDistanceToConvexPolygon({ x, z }, painter.layout.groundPolygon);
    if (distance >= margin && distance <= maxDepth) return { x, z };
  }
  return null;
}

function paintValkyrie(painter: Painter): void {
  const { ctx } = painter;
  // Clear sky-blue floor so the white cumulus banks stand out; the gradient
  // stays in one blue family so the rim does not read as a separate colour.
  fillGlow(painter, ctx, "#3ec8ff", "#0a8be0", 150);
  // Faint wind swirls breathing across the sky.
  drawWindCurves(painter, ctx, 16, ["rgba(255,255,255,.6)", "rgba(198,225,250,.55)"], 4.5);
  // Fluffy cumulus cloud banks drifting all around the citadel, kept compact
  // so clear blue sky shows between them.
  for (let index = 0; index < 11; index += 1) {
    const point = localPoint(painter, 0.025);
    if (!point) continue;
    const board = project(painter, point.x, point.z);
    paintCloudBank(
      ctx,
      board.x,
      board.y,
      4.2 + painter.rng() * 5.4,
      index % 2 === 0 ? "rgba(70,124,188,.62)" : "rgba(96,148,206,.5)",
    );
  }
  // Extra cloud banks hugging the wedge outline so the lower/outer edge is
  // also a cloud sea rather than a flat coloured strip.
  for (let index = 0; index < 14; index += 1) {
    const point = edgePoint(painter, 0.004, 0.05);
    if (!point) continue;
    const board = project(painter, point.x, point.z);
    paintCloudBank(ctx, board.x, board.y, 4 + painter.rng() * 4.5, "rgba(40,110,184,.45)");
  }
  // A few tiny isolated puffs between the banks.
  for (let index = 0; index < 10; index += 1) {
    const point = localPoint(painter, 0.02);
    if (!point) continue;
    const board = project(painter, point.x, point.z);
    const r = 3 + painter.rng() * 3.6;
    ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.beginPath();
    ctx.arc(board.x - r * 0.6, board.y + r * 0.15, r * 0.72, 0, Math.PI * 2);
    ctx.arc(board.x + r * 0.1, board.y - r * 0.2, r * 0.95, 0, Math.PI * 2);
    ctx.arc(board.x + r * 0.78, board.y + r * 0.2, r * 0.66, 0, Math.PI * 2);
    ctx.fill();
  }
  // Gilded celestial orbits and rays around the citadel.
  ctx.save();
  ctx.globalAlpha = 0.78;
  strokeLocal(painter, ctx, ringPoints(0, 0, 0.23, 0.21, 0.02, 3, 0.4), "#ffe09a", 1.8, [5, 4]);
  strokeLocal(painter, ctx, ringPoints(0, 0, 0.3, 0.27, 0.015, 4, 1.1), "#ffd57a", 1.4);
  strokeLocal(painter, ctx, ringPoints(0, 0, 0.165, 0.155, 0.025, 5, 2.2), "rgba(255,240,200,.85)", 1.2, [2, 4]);
  ctx.restore();
  for (let ray = 0; ray < 16; ray += 1) {
    const angle = (ray / 16) * Math.PI * 2;
    const inner = 0.235;
    const outer = 0.28 + (ray % 2) * 0.025;
    strokeLocal(
      painter,
      ctx,
      [
        { x: Math.cos(angle) * inner, z: Math.sin(angle) * inner },
        { x: Math.cos(angle) * outer, z: Math.sin(angle) * outer },
      ],
      "rgba(255,224,154,.78)",
      1.3,
    );
  }
  // Falling stardust, pearls and tiny golden stars.
  drawSpeckles(painter, ctx, 30, ["rgba(255,255,255,.92)", "rgba(255,228,160,.9)"], 0.7, 1.7, 0.012);
  for (let index = 0; index < 14; index += 1) {
    const point = localPoint(painter, 0.02);
    if (!point) continue;
    const board = project(painter, point.x, point.z);
    drawStar(ctx, board.x, board.y, 2.0 + painter.rng() * 2.0, index % 3 === 0 ? "#ffe19a" : "#ffffff");
  }
}

/* ------------------------------- DRAKONIS -------------------------------- */

function paintDrakonis(painter: Painter): void {
  const { ctx, dims } = painter;
  fillGlow(painter, ctx, "#3d2a22", "#1d1310", 190);
  // Scorched basalt patches and ash drifts.
  for (let index = 0; index < 10; index += 1) {
    const point = localPoint(painter, 0.015);
    if (!point) continue;
    fillSoftBlob(
      painter,
      ctx,
      point.x,
      point.z,
      12 + painter.rng() * 18,
      index % 2 === 0 ? "rgba(84,56,44,.4)" : "rgba(18,11,9,.45)",
      "rgba(20,12,10,0)",
    );
  }
  drawSpeckles(painter, ctx, 70, ["rgba(118,84,64,.45)", "rgba(12,8,7,.55)", "rgba(160,90,50,.32)"], 0.5, 1.7, 0.01);

  // Molten river encircling the citadel with dark basalt banks, bright core
  // and glowing tributary cracks fanning out to the wedge corners.
  const rx = dims.width * 0.66;
  const rz = dims.depth * 0.76;
  const outerBank = ringPoints(0, 0.005, rx * 1.24, rz * 1.22, 0.045, 3, 0.6);
  const riverOuter = ringPoints(0, 0.005, rx * 1.12, rz * 1.1, 0.055, 3, 0.6);
  const riverInner = ringPoints(0, 0.005, rx * 0.86, rz * 0.87, 0.055, 3, 0.6);
  ctx.save();
  ctx.globalAlpha = 0.34;
  tracePath(painter, ctx, outerBank);
  ctx.fillStyle = "#ff5a18";
  ctx.fill();
  ctx.restore();

  const riverGradient = ctx.createLinearGradient(0, 0, BOARD_PX, BOARD_PX);
  riverGradient.addColorStop(0, "#ff4a0a");
  riverGradient.addColorStop(0.5, "#ff8a1e");
  riverGradient.addColorStop(1, "#c72806");
  tracePath(painter, ctx, riverOuter);
  ctx.fillStyle = "#120b09";
  ctx.fill();
  // Fill the river band using the outer ring minus the inner ring.
  ctx.beginPath();
  const traceSub = (points: readonly MiniatureLocalPoint[], reverse: boolean) => {
    const ordered = reverse ? [...points].reverse() : points;
    ordered.forEach((point, index) => {
      const board = project(painter, point.x, point.z);
      if (index === 0) ctx.moveTo(board.x, board.y);
      else ctx.lineTo(board.x, board.y);
    });
    ctx.closePath();
  };
  traceSub(riverOuter, false);
  traceSub(riverInner, true);
  ctx.fillStyle = riverGradient;
  ctx.fill("evenodd");

  strokeLocal(painter, ctx, riverOuter, "#0d0807", 2.2);
  strokeLocal(painter, ctx, riverInner, "#0d0807", 2.2);
  const riverCore = ringPoints(0, 0.005, rx * 0.99, rz * 0.985, 0.055, 3, 0.6);
  strokeLocal(painter, ctx, riverCore, "#ffe6a0", 1.25, [3, 5]);

  // Glowing tributaries branching to the wedge edges.
  for (let branch = 0; branch < 10; branch += 1) {
    const angle = (branch / 10) * Math.PI * 2 + 0.25;
    const start = {
      x: Math.cos(angle) * rx * 1.02,
      z: 0.005 + Math.sin(angle) * rz * 1.02,
    };
    const end = {
      x: Math.cos(angle + (painter.rng() - 0.5) * 0.5) * rx * 1.75,
      z: 0.005 + Math.sin(angle + (painter.rng() - 0.5) * 0.5) * rz * 1.7,
    };
    const mid = {
      x: (start.x + end.x) * 0.5 + (painter.rng() - 0.5) * 0.06,
      z: (start.z + end.z) * 0.5 + (painter.rng() - 0.5) * 0.06,
    };
    strokeLocal(painter, ctx, [start, mid, end], "rgba(255,104,28,.85)", 2.0);
    strokeLocal(painter, ctx, [start, mid, end], "rgba(255,220,140,.85)", 0.7);
  }
  drawSpeckles(painter, ctx, 16, ["rgba(255,150,54,.8)", "rgba(255,214,130,.7)"], 0.7, 1.5, 0.012);
}

/* ------------------------------- NORTHWOLF ------------------------------- */

/** Build an irregular ragged snow-sheet outline (multi-harmonic wobble). */
function northwolfSheet(
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  phase: number,
): MiniatureLocalPoint[] {
  const points: MiniatureLocalPoint[] = [];
  const samples = 44;
  for (let index = 0; index < samples; index += 1) {
    const angle = (index / samples) * Math.PI * 2;
    const wobble =
      1 +
      Math.sin(angle * 2 + phase) * 0.14 +
      Math.sin(angle * 3 + phase * 1.7) * 0.12 +
      Math.sin(angle * 5 + phase * 0.6) * 0.06;
    points.push({
      x: cx + Math.cos(angle) * rx * wobble,
      z: cz + Math.sin(angle) * rz * wobble,
    });
  }
  return points;
}

function appendNorthwolfLoop(
  painter: Painter,
  ctx: CanvasRenderingContext2D,
  points: readonly MiniatureLocalPoint[],
): void {
  points.forEach((point, index) => {
    const board = project(painter, point.x, point.z);
    if (index === 0) ctx.moveTo(board.x, board.y);
    else ctx.lineTo(board.x, board.y);
  });
  ctx.closePath();
}

/** Paint one merged snow field: a single shadow silhouette under the union of
 *  all loops, then one continuous snow fill so loops read as one drift. */
function drawNorthwolfField(
  painter: Painter,
  loops: readonly (readonly MiniatureLocalPoint[])[],
): void {
  const { ctx } = painter;
  ctx.save();
  ctx.translate(0, 1.2);
  ctx.beginPath();
  loops.forEach((points) => appendNorthwolfLoop(painter, ctx, points));
  ctx.fillStyle = "rgba(82,130,180,.48)";
  ctx.fill();
  ctx.restore();

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const loop of loops) {
    for (const point of loop) {
      const board = project(painter, point.x, point.z);
      minX = Math.min(minX, board.x);
      maxX = Math.max(maxX, board.x);
      minY = Math.min(minY, board.y);
      maxY = Math.max(maxY, board.y);
    }
  }
  const gradient = ctx.createLinearGradient(minX, minY, maxX, maxY);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(0.55, "#f4fbff");
  gradient.addColorStop(1, "#d4e8fa");
  ctx.beginPath();
  loops.forEach((points) => appendNorthwolfLoop(painter, ctx, points));
  ctx.fillStyle = gradient;
  ctx.fill();

  // Soft wind highlight along the upper crest of the whole field.
  const highlight = ctx.createRadialGradient(
    minX + (maxX - minX) * 0.42,
    minY + (maxY - minY) * 0.3,
    1,
    minX + (maxX - minX) * 0.42,
    minY + (maxY - minY) * 0.3,
    Math.max(6, (maxX - minX) * 0.34),
  );
  highlight.addColorStop(0, "rgba(255,255,255,.92)");
  highlight.addColorStop(1, "rgba(255,255,255,0)");
  ctx.beginPath();
  loops.forEach((points) => appendNorthwolfLoop(painter, ctx, points));
  ctx.fillStyle = highlight;
  ctx.fill();
}

function paintNorthwolf(painter: Painter): void {
  const { ctx } = painter;
  // Cold alpine tundra: vivid grass green with wind-scoured snow fields.
  fillGlow(painter, ctx, "#65a652", "#24543a", 160);
  // Grass texture: blades, tufts and mossy flecks across the green ground.
  for (let index = 0; index < 230; index += 1) {
    const point = localPoint(painter, 0.008);
    if (!point) continue;
    const board = project(painter, point.x, point.z);
    const length = 2 + painter.rng() * 3.2;
    const lean = (painter.rng() - 0.5) * 2.4;
    ctx.strokeStyle = [
      "rgba(176,218,120,.88)",
      "rgba(84,148,80,.9)",
      "rgba(32,84,58,.84)",
      "rgba(212,234,156,.66)",
    ][Math.floor(painter.rng() * 4) % 4];
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.moveTo(board.x, board.y);
    ctx.lineTo(board.x + lean, board.y - length);
    ctx.stroke();
  }
  drawSpeckles(painter, ctx, 120, ["rgba(116,170,94,.72)", "rgba(34,88,60,.64)", "rgba(176,212,128,.58)"], 0.6, 2.0, 0.008);

  // Broad, ragged snow sheets covering roughly half the tundra, with green
  // grass lanes and melt hollows running between them. A side drift is welded
  // onto some sheets so the silhouettes stay asymmetric and organic.
  const sheets: Array<{ cx: number; cz: number; rx: number; rz: number; phase: number }> = [];
  for (let attempt = 0; attempt < 140 && sheets.length < 8; attempt += 1) {
    const point = localPoint(painter, 0.045);
    if (!point) continue;
    const rx = 0.048 + painter.rng() * 0.03;
    const rz = 0.034 + painter.rng() * 0.022;
    const crowded = sheets.some(
      (sheet) =>
        Math.hypot(sheet.cx - point.x, sheet.cz - point.z) < (sheet.rx + rx) * 0.58,
    );
    if (crowded) continue;
    sheets.push({ cx: point.x, cz: point.z, rx, rz, phase: painter.rng() * 6 });
  }
  for (const sheet of sheets) {
    const loops: MiniatureLocalPoint[][] = [
      northwolfSheet(sheet.cx, sheet.cz, sheet.rx, sheet.rz, sheet.phase),
    ];
    if (sheet.phase > 3.1) {
      loops.push(
        northwolfSheet(
          sheet.cx + sheet.rx * 0.7,
          sheet.cz + sheet.rz * 0.2,
          sheet.rx * 0.62,
          sheet.rz * 0.72,
          sheet.phase + 1.4,
        ),
      );
    }
    drawNorthwolfField(painter, loops);
  }
  // A few small melting snow caps on the open grass.
  for (let index = 0; index < 8; index += 1) {
    const point = localPoint(painter, 0.03);
    if (!point) continue;
    const rx = 0.01 + painter.rng() * 0.012;
    const rz = rx * (0.62 + painter.rng() * 0.2);
    drawNorthwolfField(painter, [
      northwolfSheet(point.x, point.z, rx, rz, painter.rng() * 6),
    ]);
  }
  // Grass blades poking back through thin snow edges.
  for (let index = 0; index < 42; index += 1) {
    const point = localPoint(painter, 0.012);
    if (!point) continue;
    const board = project(painter, point.x, point.z);
    const length = 1.8 + painter.rng() * 2.2;
    const lean = (painter.rng() - 0.5) * 2;
    ctx.strokeStyle = index % 2 === 0 ? "rgba(84,144,78,.74)" : "rgba(42,98,62,.72)";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(board.x, board.y);
    ctx.lineTo(board.x + lean, board.y - length);
    ctx.stroke();
  }
  // Frosted tips and tiny ice sparkles.
  drawSpeckles(painter, ctx, 40, ["rgba(255,255,255,.95)", "rgba(196,230,252,.8)"], 0.5, 1.3, 0.01);
  for (let index = 0; index < 12; index += 1) {
    const point = localPoint(painter, 0.02);
    if (!point) continue;
    const board = project(painter, point.x, point.z);
    drawStar(ctx, board.x, board.y, 1.3 + painter.rng() * 1.3, "rgba(255,255,255,.95)");
  }
}

/* ------------------------------- ELDERGROVE ------------------------------ */

function paintEldergrove(painter: Painter): void {
  const { ctx } = painter;
  fillGlow(painter, ctx, "#497a3c", "#1f4224", 190);
  for (let index = 0; index < 16; index += 1) {
    const point = localPoint(painter, 0.015);
    if (!point) continue;
    fillSoftBlob(
      painter,
      ctx,
      point.x,
      point.z,
      12 + painter.rng() * 18,
      index % 2 === 0 ? "rgba(112,164,76,.35)" : "rgba(20,48,26,.4)",
      "rgba(30,60,30,0)",
    );
  }
  // Mossy dirt trail looping around the sanctuary tree.
  const path = ringPoints(0, 0, 0.26, 0.25, 0.12, 3, 0.4, 60);
  ctx.save();
  ctx.globalAlpha = 0.42;
  strokeLocal(painter, ctx, path, "#8a6a44", 5.5);
  ctx.globalAlpha = 0.35;
  strokeLocal(painter, ctx, path, "#c3a36c", 1.6, [3, 5]);
  ctx.restore();
  // Grass blades and leafy flecks.
  for (let index = 0; index < 110; index += 1) {
    const point = localPoint(painter, 0.008);
    if (!point) continue;
    const board = project(painter, point.x, point.z);
    const length = 2 + painter.rng() * 3.2;
    const lean = (painter.rng() - 0.5) * 2.4;
    ctx.strokeStyle = ["rgba(122,182,72,.75)", "rgba(79,138,58,.8)", "rgba(224,177,68,.55)"][
      Math.floor(painter.rng() * 3) % 3
    ];
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(board.x, board.y);
    ctx.lineTo(board.x + lean, board.y - length);
    ctx.stroke();
  }
  // Wildflower clusters and glowing spores.
  drawSpeckles(painter, ctx, 46, ["rgba(242,160,184,.95)", "rgba(240,210,120,.9)", "rgba(255,246,230,.85)", "rgba(168,255,240,.8)"], 0.8, 2.0, 0.01);
  // Fallen leaves.
  drawSpeckles(painter, ctx, 26, ["rgba(224,177,68,.75)", "rgba(122,182,72,.7)", "rgba(129,96,63,.55)"], 0.7, 1.6, 0.01);
}

/* -------------------------------- ARCANUM -------------------------------- */

function paintArcanum(painter: Painter): void {
  const { ctx } = painter;
  fillGlow(painter, ctx, "#3c2d68", "#18112b", 195);
  // Faceted obsidian floor patches.
  for (let index = 0; index < 28; index += 1) {
    const point = localPoint(painter, 0.018);
    if (!point) continue;
    const a = project(painter, point.x, point.z);
    const b = project(painter, point.x + 0.025 + painter.rng() * 0.035, point.z + (painter.rng() - 0.5) * 0.05);
    const c = project(painter, point.x + (painter.rng() - 0.5) * 0.05, point.z + 0.025 + painter.rng() * 0.035);
    ctx.fillStyle = index % 2 === 0 ? "rgba(96,72,164,.22)" : "rgba(12,8,24,.3)";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.fill();
  }
  // Layered rune circles and astral ticking.
  ctx.save();
  ctx.globalAlpha = 0.62;
  strokeLocal(painter, ctx, ringPoints(0, 0, 0.255, 0.235, 0.01, 2, 0.2), "#a78bfa", 1.7);
  strokeLocal(painter, ctx, ringPoints(0, 0, 0.232, 0.214, 0.012, 3, 0.9), "#67e8f9", 1.1, [5, 4]);
  strokeLocal(painter, ctx, ringPoints(0, 0, 0.195, 0.18, 0.014, 4, 0.3), "#e879f9", 1.0, [2, 4]);
  ctx.restore();
  for (let tick = 0; tick < 24; tick += 1) {
    const angle = (tick / 24) * Math.PI * 2;
    const inner = 0.24;
    const outer = tick % 2 === 0 ? 0.272 : 0.258;
    strokeLocal(
      painter,
      ctx,
      [
        { x: Math.cos(angle) * inner, z: Math.sin(angle) * inner * 0.92 },
        { x: Math.cos(angle) * outer, z: Math.sin(angle) * outer * 0.92 },
      ],
      tick % 2 === 0 ? "rgba(196,181,253,.75)" : "rgba(103,232,249,.65)",
      1,
    );
  }
  // Constellation lines + starlight dust.
  const constellation = Array.from({ length: 9 }, () => localPoint(painter, 0.02)).filter(
    (point): point is MiniatureLocalPoint => point !== null,
  );
  for (let index = 0; index + 1 < constellation.length; index += 1) {
    strokeLocal(painter, ctx, [constellation[index], constellation[index + 1]], "rgba(147,197,253,.32)", 0.8);
  }
  for (const point of constellation) {
    const board = project(painter, point.x, point.z);
    drawStar(ctx, board.x, board.y, 2.0 + painter.rng() * 1.6, "rgba(233,213,255,.9)");
  }
  drawSpeckles(painter, ctx, 40, ["rgba(196,181,253,.8)", "rgba(103,232,249,.7)", "rgba(244,114,182,.6)"], 0.6, 1.6, 0.01);
}

/* -------------------------------- IRONCLAD ------------------------------- */

function paintIronclad(painter: Painter): void {
  const { ctx } = painter;
  fillGlow(painter, ctx, "#1c7490", "#0a3647", 190);
  // Deep current patches.
  for (let index = 0; index < 12; index += 1) {
    const point = localPoint(painter, 0.015);
    if (!point) continue;
    fillSoftBlob(
      painter,
      ctx,
      point.x,
      point.z,
      14 + painter.rng() * 20,
      index % 2 === 0 ? "rgba(8,52,70,.4)" : "rgba(42,140,164,.3)",
      "rgba(10,60,80,0)",
    );
  }
  // Concentric swell rings around the fortress.
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (let ring = 0; ring < 4; ring += 1) {
    const rx = 0.22 + ring * 0.045;
    const rz = 0.2 + ring * 0.042;
    strokeLocal(
      painter,
      ctx,
      ringPoints(0, 0, rx, rz, 0.035, 3 + ring, ring * 1.3),
      ring % 2 === 0 ? "rgba(125,211,252,.5)" : "rgba(230,251,255,.5)",
      1.2,
      [7, 5],
    );
  }
  ctx.restore();
  // Rolling wave crests and foam caps.
  drawWindCurves(painter, ctx, 26, ["rgba(125,211,252,.55)", "rgba(230,251,255,.65)", "rgba(14,116,144,.75)"], 2.2);
  drawSpeckles(painter, ctx, 55, ["rgba(230,251,255,.75)", "rgba(125,211,252,.55)", "rgba(255,255,255,.55)"], 0.5, 1.4, 0.008);
  // Foam flecks.
  for (let index = 0; index < 18; index += 1) {
    const point = localPoint(painter, 0.012);
    if (!point) continue;
    const board = project(painter, point.x, point.z);
    ctx.fillStyle = "rgba(230,251,255,.7)";
    ctx.beginPath();
    ctx.ellipse(board.x, board.y, 2.4 + painter.rng() * 1.8, 0.8, painter.rng() * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

const PAINTERS: Readonly<
  Record<HouseId, (painter: Painter) => void>
> = {
  VALKYRIE: paintValkyrie,
  DRAKONIS: paintDrakonis,
  NORTHWOLF: paintNorthwolf,
  ELDERGROVE: paintEldergrove,
  ARCANUM: paintArcanum,
  IRONCLAD: paintIronclad,
};

/** Base terrain colours shared with the SVG fallback and texture painter. */
export const BIOME_TERRAIN_BASES: Readonly<Record<HouseId, string>> = {
  VALKYRIE: "#0a8be0",
  DRAKONIS: "#231612",
  NORTHWOLF: "#24543a",
  ELDERGROVE: "#284d2f",
  ARCANUM: "#1d1533",
  IRONCLAD: "#0d4257",
};

export function createBiomeTerrainTexture(
  houseId: HouseId,
  layout: HouseBiomeLayout,
  dims: MiniatureDimensions,
): Texture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const polygon = layout.groundPolygon;
  const xs = polygon.map((point) => point.x);
  const zs = polygon.map((point) => point.z);
  const painter: Painter = {
    ctx,
    layout,
    dims,
    rng: createRng(houseId.split("").reduce((hash, char) => hash * 31 + char.charCodeAt(0), 7) || 1),
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  };

  ctx.save();
  ctx.scale(TEXTURE_SIZE / BOARD_PX, TEXTURE_SIZE / BOARD_PX);
  ctx.fillStyle = BIOME_TERRAIN_BASES[houseId];
  ctx.fillRect(0, 0, BOARD_PX, BOARD_PX);
  PAINTERS[houseId](painter);
  cutCoinHoles(painter);
  ctx.restore();

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  // Mipmaps + anisotropic filtering keep the ground crisp on the oblique
  // camera angle instead of shimmering or blurring during minification.
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
