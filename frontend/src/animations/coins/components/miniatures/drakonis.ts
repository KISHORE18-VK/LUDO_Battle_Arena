/* HOUSE 1 — DRAKONIS: The Volcanic Dragon Citadel.
 * A basalt mountain fortress carved into an active volcano: dragon-winged
 * central spire, bronze-arched gatehouse bridged over a lava chasm, dragon
 * guardian statue, broken watchtower and glowing magma seams. */

import { Path, Shape } from "three";
import {
  archedWindow,
  bannerShape,
  crenellateLine,
  crenellateLineZ,
  crenellateRing,
  mirroredWingShape,
  stairs,
  wingShape,
} from "./generatorTypes";
import { MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import { footprintBounds, type MiniatureGenerator } from "./generatorTypes";

function drakonisTower(
  b: MiniBuilder,
  x: number,
  z: number,
  radius: number,
  towerH: number,
  U: number,
  W: number,
): void {
  const shaft = towerH * 0.72;
  const roofHeight = towerH - shaft;
  b.cyl("stone", radius * 0.84, radius, shaft, 10, x, 0, z);
  b.cyl("stoneLight", radius * 1.06, radius * 1.02, U * 1.2, 10, x, shaft * 0.44, z);
  b.torus("bronze", radius * 0.9, U * 0.55, x, shaft, z, { rx: Math.PI / 2 });
  crenellateRing(b, "stoneLight", x, shaft, z, radius * 0.86, radius * 0.4, U * 2.2, 8);
  b.cone("roof", radius * 1.16, roofHeight * 0.8, 9, x, shaft, z);
  b.cone("roofDark", radius * 0.7, roofHeight * 0.36, 8, x, shaft + roofHeight * 0.64, z);
  b.sphere("bronze", Math.max(U * 0.7, radius * 0.13), x, shaft + roofHeight * 0.98, z, { segments: 8 });
  // Ember slit windows around the shaft.
  [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach((angle) => {
    b.box(
      "glowEmber",
      radius * 0.34,
      towerH * 0.09,
      U * 0.5,
      x + Math.sin(angle) * radius * 0.86,
      shaft * 0.62,
      z + Math.cos(angle) * radius * 0.86,
      { ry: angle },
    );
  });
  // Two corbels per tower.
  [0.35, 0.65].forEach((t) => {
    b.box("stoneDark", radius * 0.6, U * 1.4, radius * 0.6, x, towerH * t, z + radius * 0.85);
  });
  void W;
}

function drakonisDragonStatue(b: MiniBuilder, x: number, z: number, s: number, H: number, U: number): void {
  b.rock("stoneDark", s * 1.1, x, s * 0.3, z, { sy: 0.55 });
  b.box("stoneLight", s * 1.15, s * 0.24, s * 1.0, x, s * 0.42, z);
  const y = s * 0.62;
  b.sphere("metal", s * 0.36, x, y + s * 0.34, z, { sx: 0.82, sy: 1.18, sz: 0.9 });
  b.sphere("metal", s * 0.25, x, y + s * 0.74, z - s * 0.02, { sy: 1.25 });
  b.sphere("bronze", s * 0.2, x, y + s * 1.08, z + s * 0.12, { sx: 1.08, sy: 0.86 });
  b.box("bronze", s * 0.24, s * 0.14, s * 0.34, x, y + s * 1.02, z + s * 0.32);
  // Horns and ember eyes.
  [-1, 1].forEach((side) => {
    b.cone("bronze", s * 0.07, s * 0.34, 5, x + side * s * 0.12, y + s * 1.16, z, { rz: side * -0.38 });
    b.octa("glowEmber", s * 0.062, x + side * s * 0.1, y + s * 1.1, z + s * 0.28, { sz: 0.6 });
  });
  // Folded wings and a curled tail behind the pedestal.
  b.extrude("metal", wingShape(s * 1.25, s * 0.95, 3), s * 0.09, x + s * 0.12, y + s * 0.58, z - s * 0.12, {
    ry: 0.48,
    rz: 0.2,
  });
  b.extrude("metal", mirroredWingShape(s * 1.25, s * 0.95, 3), s * 0.09, x - s * 0.12, y + s * 0.58, z - s * 0.12, {
    ry: -0.48,
    rz: -0.2,
  });
  b.tube(
    "metal",
    [
      [0, 0, 0],
      [s * 0.3, s * 0.05, -s * 0.3],
      [s * 0.55, s * 0.26, -s * 0.2],
      [s * 0.5, s * 0.42, s * 0.05],
    ].map(([px, py, pz]) => [x + px, y + py, z + pz] as [number, number, number]),
    s * 0.055,
    0,
    0,
    0,
    { segments: 8, radialSegments: 5 },
  );
  void H;
  void U;
}

export const buildDrakonis: MiniatureGenerator = (b, dims) => {
  const { W, D, H, U } = footprintBounds(dims);

  /* ------------------------------- terrain ------------------------------- */
  b.cyl("stoneDark", W * 0.3, W * 0.38, H * 0.07, 9, 0, 0, -D * 0.06);
  const outcrops: Array<[number, number, number, number]> = [
    [-0.39, 0.16, 0.12, 0.62], [-0.33, 0.32, 0.085, 0.5], [-0.14, 0.39, 0.075, 0.42],
    [0.15, 0.39, 0.08, 0.46], [0.34, 0.31, 0.1, 0.54], [0.4, 0.1, 0.115, 0.66],
    [0.35, -0.18, 0.12, 0.72], [-0.37, -0.15, 0.12, 0.68], [-0.18, -0.36, 0.1, 0.84],
    [0.17, -0.37, 0.11, 0.88], [0.01, -0.4, 0.12, 0.76], [-0.3, 0.03, 0.075, 0.52],
    [0.29, 0.39, 0.055, 0.4], [-0.26, 0.37, 0.05, 0.36],
  ];
  outcrops.forEach(([nx, nz, size, heightFactor], index) => {
    b.rock(
      index % 3 === 0 ? "stoneLight" : "stoneDark",
      W * size,
      nx * W,
      H * heightFactor * 0.26,
      nz * D,
      { sy: 0.72 + (index % 3) * 0.12, ry: index * 0.83 },
    );
  });

  // Jagged basalt pinnacles framing the rear flanks.
  const pinnacles: Array<[number, number, number, number]> = [
    [-0.31, -0.27, 0.34, 0.07], [0.31, -0.26, 0.4, 0.072],
    [-0.39, -0.04, 0.25, 0.05], [0.4, -0.02, 0.28, 0.052],
    [-0.25, 0.27, 0.18, 0.04], [0.27, 0.26, 0.2, 0.042],
  ];
  pinnacles.forEach(([nx, nz, heightFactor, radiusFactor], index) => {
    const peak = H * heightFactor;
    const tilt = (index % 2 ? 1 : -1) * 0.07;
    b.cyl("stoneDark", radiusFactor * W * 0.34, radiusFactor * W, peak * 0.7, 6, nx * W, 0, nz * D, { rz: tilt });
    b.cone("stoneDark", radiusFactor * W * 0.34, peak * 0.36, 6, nx * W, peak * 0.7, nz * D, { rz: tilt });
    if (index < 2) {
      b.octa("glowHot", radiusFactor * W * 0.3, nx * W + tilt * peak * 0.4, peak * 0.82, nz * D, { sy: 1.8, sz: 0.5 });
    }
  });

  // Molten channels cut between raised banks and a lava pool before the gate.
  const channels: Array<[number, number, number, number]> = [
    [-0.18, 0.2, 0.34, 0.5], [0.2, 0.19, 0.3, -0.62],
    [-0.36, 0.08, 0.25, 1.0], [0.35, 0.12, 0.22, -0.85], [0.02, -0.28, 0.2, 0.15],
  ];
  channels.forEach(([nx, nz, lengthFactor, angle]) => {
    const length = W * lengthFactor;
    const cx = nx * W;
    const cz = nz * D;
    b.slab("lava", length, U * 2.9, U * 0.8, cx, U * 0.14, cz, { ry: angle });
    b.slab("glowHot", length * 0.6, U * 1.15, U * 0.78, cx, U * 0.42, cz, { ry: angle });
    [-1, 1].forEach((side) => {
      const ox = Math.cos(angle) * side * U * 2.9;
      const oz = -Math.sin(angle) * side * U * 2.9;
      b.box("stoneDark", length * 0.9, U * 1.7, U * 1.5, cx + ox, U * 0.2, cz + oz, { ry: angle });
    });
  });
  b.cyl("lava", W * 0.105, W * 0.12, U * 0.72, 10, 0, U * 0.08, D * 0.33);
  b.cyl("glowHot", W * 0.055, W * 0.06, U * 0.82, 9, 0, U * 0.11, D * 0.33);
  for (let index = 0; index < 5; index += 1) {
    const angle = (index / 5) * Math.PI * 2 + 0.4;
    b.rock("stoneDark", U * 2.4, Math.cos(angle) * W * 0.115, U * 0.7, D * 0.33 + Math.sin(angle) * W * 0.115, {
      sy: 0.6,
    });
  }

  /* ------------------------------ volcano -------------------------------- */
  const craterZ = -D * 0.17;
  const volcanoH = H * 0.46;
  b.cone("stoneDark", W * 0.3, volcanoH, 9, 0, 0, craterZ, { ry: 0.25 });
  b.cone("stoneDark", W * 0.2, volcanoH * 0.82, 8, -W * 0.13, 0, craterZ + D * 0.03, { ry: 0.8 });
  b.cone("stone", W * 0.15, volcanoH * 0.68, 7, W * 0.14, 0, craterZ + D * 0.04, { ry: -0.3 });
  b.cyl("lava", W * 0.072, W * 0.08, U * 1.3, 9, 0, volcanoH * 0.86, craterZ);
  b.octa("glowHot", W * 0.055, 0, volcanoH * 0.97, craterZ, { sy: 1.8, sz: 0.8 });
  b.tube(
    "glowHot",
    [
      [-W * 0.04, volcanoH * 0.86, craterZ + W * 0.06],
      [-W * 0.11, volcanoH * 0.62, craterZ + W * 0.14],
      [-W * 0.19, volcanoH * 0.34, craterZ + W * 0.18],
      [-W * 0.25, H * 0.06, craterZ + W * 0.24],
    ],
    U * 1.15,
    0,
    0,
    0,
    { segments: 10, radialSegments: 5 },
  );
  // Magma veins streaking the volcano flanks.
  [-0.55, 0.15, 0.8].forEach((angle, index) => {
    const r = W * 0.22;
    b.box(
      "glowEmber",
      U * 1.3,
      volcanoH * (0.3 - index * 0.05),
      U * 0.7,
      Math.sin(angle) * r * 0.55,
      volcanoH * 0.34,
      craterZ + Math.cos(angle) * r * 0.55,
      { ry: angle, rz: angle * 0.3 },
    );
  });

  /* ------------------------------- keep ---------------------------------- */
  const keepW = W * 0.42;
  const keepD = D * 0.3;
  const keepH = H * 0.38;
  const keepZ = -D * 0.02;
  const keepY = H * 0.06;
  b.box("stoneDark", keepW * 1.12, H * 0.07, keepD * 1.14, 0, 0, keepZ);
  b.box("stone", keepW, keepH, keepD, 0, keepY, keepZ);
  b.box("stoneLight", keepW * 1.035, H * 0.03, keepD * 1.05, 0, keepY + keepH * 0.32, keepZ);
  b.box("stoneLight", keepW * 1.07, U * 2.0, keepD * 1.09, 0, keepY + keepH, keepZ);
  crenellateLine(b, "stoneLight", 0, keepY + keepH + U * 2, keepZ + keepD * 0.52, keepW * 1.02, W * 0.036, U * 2.2, W * 0.03, 6);
  crenellateLine(b, "stoneLight", 0, keepY + keepH + U * 2, keepZ - keepD * 0.52, keepW * 1.02, W * 0.036, U * 2.2, W * 0.03, 6);
  [-1, 1].forEach((side) => {
    crenellateLineZ(b, "stone", side * keepW * 0.51, keepY + keepH + U * 2, keepZ, keepD * 0.96, W * 0.03, U * 2.1, W * 0.03, 4);
  });

  const frontZ = keepZ + keepD * 0.5;
  // Stone block relief around the gateway.
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      if (col === 2 || col === 3) continue;
      if (row === 0) continue;
      const bw = keepW * 0.13;
      const bx = -keepW * 0.42 + col * keepW * 0.14 + (row % 2 ? bw * 0.42 : 0);
      if (Math.abs(bx) + bw * 0.5 > keepW * 0.48) continue;
      b.box(
        row % 2 ? "stoneLight" : "stone",
        bw,
        keepH * 0.1,
        U * 1.5,
        bx,
        keepY + keepH * (0.1 + row * 0.16),
        frontZ + U * 0.5,
      );
    }
  }

  // Arched gateway cut into the front wall, with bronze surround and portcullis.
  const gateHalf = keepW * 0.15;
  const gateH = keepH * 0.62;
  const facade = new Shape();
  facade.moveTo(-keepW * 0.3, 0);
  facade.lineTo(keepW * 0.3, 0);
  facade.lineTo(keepW * 0.3, keepH * 0.86);
  facade.lineTo(-keepW * 0.3, keepH * 0.86);
  facade.closePath();
  const gateHole = new Path();
  gateHole.moveTo(-gateHalf, 0);
  gateHole.lineTo(gateHalf, 0);
  gateHole.lineTo(gateHalf, gateH - gateHalf);
  gateHole.absarc(0, gateH - gateHalf, gateHalf, 0, Math.PI, false);
  gateHole.lineTo(-gateHalf, 0);
  facade.holes.push(gateHole);
  b.extrude("stoneLight", facade, U * 2.0, 0, keepY, frontZ + U * 0.4, { bevel: U * 0.4 });
  const gateSpring = keepY + gateH - gateHalf;
  b.box("stoneDark", gateHalf * 2.05, gateH * 0.96, U * 1.1, 0, keepY, frontZ + U * 0.1);
  b.box("glowEmber", gateHalf * 0.7, gateH * 0.3, U * 0.5, 0, keepY + gateH * 0.06, frontZ + U * 0.9);
  b.torus("bronze", gateHalf + U * 1.4, U * 0.85, 0, gateSpring, frontZ + U * 2.7, { arc: Math.PI });
  [-1, 1].forEach((side) => {
    b.box("bronze", U * 1.9, gateSpring - keepY, U * 1.8, side * (gateHalf + U * 1.2), keepY, frontZ + U * 2.7);
    b.octa("glowEmber", U * 1.1, side * (gateHalf + U * 2.9), keepY + gateH * 0.84, frontZ + U * 2.7, { sy: 1.5 });
  });
  for (let bar = -2; bar <= 2; bar += 1) {
    b.box("metal", U * 0.72, gateH * 0.66, U * 0.7, bar * gateHalf * 0.36, keepY + gateH * 0.1, frontZ + U * 2.3);
  }
  b.box("metal", gateHalf * 1.75, U * 0.8, U * 0.8, 0, keepY + gateH * 0.38, frontZ + U * 2.3);
  b.box("metal", gateHalf * 1.75, U * 0.8, U * 0.8, 0, keepY + gateH * 0.14, frontZ + U * 2.3);
  stairs(b, "stone", 0, keepY + H * 0.04, frontZ + U * 3.2, keepW * 0.34, 4, D * 0.035, H * 0.025);

  // Glowing lancet windows above the gate and on the flanks.
  archedWindow(b, "stoneLight", "glowEmber", W * 0.06, keepH * 0.3, 0, keepY + keepH * 0.58, frontZ + U * 1.9);
  [-1, 1].forEach((side) => {
    archedWindow(b, "stoneLight", "glowEmber", W * 0.05, keepH * 0.34, side * keepW * 0.36, keepY + keepH * 0.46, frontZ + U * 1.1);
    // Hanging dragon banners.
    b.extrude("banner", bannerShape(W * 0.048, H * 0.14), U * 0.6, side * keepW * 0.3, keepY + keepH * 0.42, frontZ + U * 1.7);
  });

  // Four gate/rear towers with distinct heights.
  drakonisTower(b, -keepW * 0.58, keepZ + keepD * 0.42, W * 0.062, H * 0.45, U, W);
  drakonisTower(b, keepW * 0.58, keepZ + keepD * 0.42, W * 0.058, H * 0.42, U, W);
  drakonisTower(b, -keepW * 0.5, keepZ - keepD * 0.42, W * 0.056, H * 0.53, U, W);
  drakonisTower(b, keepW * 0.5, keepZ - keepD * 0.42, W * 0.052, H * 0.5, U, W);

  // Central dragon spire: tapered tower, spread bronze wings, ember crown.
  const spireZ = keepZ - D * 0.03;
  const spireShaft = H * 0.56;
  b.cyl("stone", W * 0.055, W * 0.074, spireShaft, 10, 0, keepY + keepH * 0.55, spireZ);
  b.torus("metal", W * 0.07, U * 0.85, 0, keepY + keepH * 0.55 + spireShaft * 0.66, spireZ, { rx: Math.PI / 2 });
  b.cyl("stoneLight", W * 0.085, W * 0.078, U * 2.4, 10, 0, keepY + keepH * 0.55 + spireShaft * 0.72, spireZ);
  crenellateRing(b, "stoneLight", 0, keepY + keepH * 0.55 + spireShaft * 0.8, spireZ, W * 0.06, W * 0.03, U * 2.5, 7);
  const spireTop = keepY + keepH * 0.55 + spireShaft * 0.8;
  b.cone("roof", W * 0.092, H * 0.24, 9, 0, spireTop, spireZ);
  b.sphere("bronze", U * 1.5, 0, spireTop + H * 0.26, spireZ, { segments: 8 });
  const wingRootY = spireTop - H * 0.16;
  b.extrude("metal", wingShape(W * 0.25, H * 0.24, 4), U * 1.5, W * 0.035, wingRootY, spireZ - U * 2, {
    rz: 0.28,
    ry: -0.18,
    bevel: U * 0.3,
  });
  b.extrude("metal", mirroredWingShape(W * 0.25, H * 0.24, 4), U * 1.5, -W * 0.035, wingRootY, spireZ - U * 2, {
    rz: -0.28,
    ry: 0.18,
    bevel: U * 0.3,
  });
  archedWindow(b, "stoneLight", "glowEmber", W * 0.05, H * 0.15, 0, keepY + keepH * 0.62 + spireShaft * 0.3, spireZ + W * 0.068);
  b.octa("glowEmber", U * 1.2, 0, wingRootY + H * 0.19, spireZ + W * 0.07, { sy: 1.7 });

  /* --------------------------- curtain walls ----------------------------- */
  [-1, 1].forEach((side) => {
    b.box("stone", W * 0.03, H * 0.22, D * 0.28, side * W * 0.3, 0, keepZ - D * 0.02, { ry: side * -0.1 });
    crenellateLineZ(b, "stoneLight", side * W * 0.3, H * 0.22, keepZ - D * 0.02, D * 0.26, W * 0.036, U * 1.9, W * 0.03, 5);
    b.box("stone", W * 0.026, H * 0.17, D * 0.2, side * W * 0.25, 0, keepZ - D * 0.18, { ry: side * 0.3 });
    // Wall torches.
    b.cyl("bronze", U * 0.9, U * 0.9, U * 1.4, 6, side * W * 0.24, H * 0.1, frontZ + U * 2.6);
    b.cone("glowHot", U * 1.6, H * 0.055, 6, side * W * 0.24, H * 0.1 + U * 1.4, frontZ + U * 2.6);
  });

  /* ------------------------- bridge & lava pool -------------------------- */
  const bridgeZ = keepZ + keepD * 0.5 + D * 0.16;
  b.box("stoneLight", W * 0.24, U * 2.2, D * 0.2, 0, H * 0.06, bridgeZ);
  [-1, 1].forEach((side) => {
    b.box("stone", W * 0.028, U * 2.6, D * 0.21, side * W * 0.12, H * 0.06 + U * 2.2, bridgeZ);
    b.box("stoneDark", W * 0.05, H * 0.1, W * 0.05, side * W * 0.11, 0, bridgeZ + D * 0.04);
    b.box("stoneDark", W * 0.05, H * 0.1, W * 0.05, side * W * 0.11, 0, bridgeZ - D * 0.08);
    b.cyl("bronze", U * 1.1, U * 0.8, H * 0.09, 6, side * W * 0.14, H * 0.06 + U * 2.2, bridgeZ + D * 0.08);
    b.cone("glowHot", U * 1.55, H * 0.065, 6, side * W * 0.14, H * 0.06 + U * 2.2 + H * 0.09, bridgeZ + D * 0.08);
  });
  // Broken bridge planks tumbling toward the lava pool.
  [0.07, 0.14, 0.2].forEach((offset, index) => {
    b.box("stone", W * 0.18 - index * W * 0.03, U * 0.9, D * 0.03, index % 2 ? W * 0.02 : -W * 0.015, H * 0.045 - index * U * 0.2, bridgeZ + D * (0.14 + offset), {
      rz: (index % 2 ? 1 : -1) * 0.12,
    });
  });

  /* --------------------- secondary landmarks & props --------------------- */
  drakonisDragonStatue(b, -W * 0.31, D * 0.22, W * 0.09, H, U);

  // Ruined watchtower on the right flank with a glowing fissure.
  const ruinX = W * 0.31;
  const ruinZ = -D * 0.12;
  b.cyl("stoneDark", W * 0.06, W * 0.072, H * 0.27, 8, ruinX, 0, ruinZ, { rz: 0.06 });
  crenellateRing(b, "stoneDark", ruinX, H * 0.26, ruinZ, W * 0.058, W * 0.03, U * 2.0, 4);
  b.box("glowEmber", U * 1.15, H * 0.085, U * 0.7, ruinX - W * 0.035, H * 0.11, ruinZ + W * 0.05, { rz: 0.38 });
  b.rock("stoneDark", W * 0.055, ruinX + W * 0.08, H * 0.025, ruinZ + D * 0.05);
  b.rock("stoneLight", W * 0.04, ruinX + W * 0.1, H * 0.018, ruinZ - D * 0.03);

  // Ember brazier shrine front-right.
  const shrineX = W * 0.3;
  const shrineZ = D * 0.19;
  b.cyl("stone", U * 3.2, U * 4.6, H * 0.07, 6, shrineX, 0, shrineZ);
  b.cyl("bronze", U * 2.9, U * 2.1, H * 0.05, 6, shrineX, H * 0.07, shrineZ);
  b.cone("glowEmber", U * 3.2, H * 0.14, 6, shrineX, H * 0.12, shrineZ);
  b.sphere("glowHot", U * 1.4, shrineX, H * 0.25, shrineZ, { segments: 8 });

  // Drifting embers and cinders above the lava field.
  for (let index = 0; index < 14; index += 1) {
    const angle = index * 2.399;
    const radius = Math.sqrt((index + 1) / 14) * W * 0.36;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius * 0.82;
    const y = H * (0.16 + ((index * 37) % 23) / 100);
    b.octa("glowEmber", U * (0.8 + (index % 3) * 0.35), x, y, z, { sy: 1.7, sz: 0.55 });
  }
};
