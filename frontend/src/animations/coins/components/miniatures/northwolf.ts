/* HOUSE 2 — NORTHWOLF: Frostfang Hold, the Frozen Citadel.
 * A snow-buried northern keep with a carved wolf-head gatehouse, ice-crowned
 * watchtower, glacier cliff with frozen waterfall, snow pines, glowing
 * braziers and aurora ribbons across the sky. */

import { MiniBuilder, crystalShard } from "@/animations/coins/environment/miniatureBuilder";
import {
  archedWindow,
  crenellateLine,
  crenellateRing,
  footprintBounds,
  gableShape,
  stairs,
  type MiniatureGenerator,
} from "./generatorTypes";

function snowPine(b: MiniBuilder, x: number, z: number, scale: number, H: number): void {
  b.cyl("wood", scale * 0.09, scale * 0.13, scale * 0.5, 6, x, 0, z);
  for (let tier = 0; tier < 3; tier += 1) {
    const radius = scale * (0.52 - tier * 0.12);
    const y = scale * (0.34 + tier * 0.34);
    const height = scale * (0.56 - tier * 0.08);
    b.cone(tier === 2 ? "pine" : "pine", radius, height, 7, x, y, z);
    b.cone("snow", radius * 0.62, height * 0.42, 7, x, y + height * 0.62, z);
  }
  void H;
}

function northwolfTower(
  b: MiniBuilder,
  x: number,
  z: number,
  radius: number,
  towerH: number,
  U: number,
  H: number,
  W: number,
): void {
  const shaft = towerH * 0.68;
  b.cyl("stoneDark", radius * 1.12, radius * 1.22, H * 0.035, 9, x, 0, z);
  b.cyl("stone", radius * 0.86, radius, shaft, 10, x, 0, z);
  b.torus("roofWood", radius * 0.98, U * 1.1, x, shaft * 0.46, z, { rx: Math.PI / 2 });
  // Timber gallery + snow drift ledge.
  b.cyl("roofWood", radius * 1.16, radius * 0.94, U * 2.4, 10, x, shaft, z);
  b.cyl("snow", radius * 1.14, radius * 1.06, U * 1.3, 10, x, shaft + U * 2.4, z);
  crenellateRing(b, "stone", x, shaft + U * 2.2, z, radius * 0.95, radius * 0.32, U * 2.0, 7);
  // Ice-crowned spire.
  const roofH = towerH * 0.4;
  b.cone("roofWood", radius * 1.08, roofH * 0.58, 9, x, shaft + U * 3.4, z);
  b.cone("ice", radius * 0.62, roofH * 0.5, 8, x, shaft + U * 3.4 + roofH * 0.46, z);
  b.cone("snow", radius * 0.34, roofH * 0.3, 7, x, shaft + U * 3.4 + roofH * 0.78, z);
  b.octa("iceGlow", U * 1.5, x, shaft + U * 3.4 + roofH * 1.06, z, { sy: 1.8 });
  // Tall amber slit windows.
  [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach((angle) => {
    b.box(
      "amberGlow",
      radius * 0.28,
      shaft * 0.16,
      U * 0.6,
      x + Math.sin(angle) * radius * 0.86,
      shaft * 0.58,
      z + Math.cos(angle) * radius * 0.86,
      { ry: angle },
    );
    b.box(
      "stoneDark",
      radius * 0.4,
      shaft * 0.2,
      U * 0.4,
      x + Math.sin(angle) * radius * 0.84,
      shaft * 0.56,
      z + Math.cos(angle) * radius * 0.84,
      { ry: angle },
    );
  });
  // Hanging icicles under the gallery.
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2 + 0.4;
    b.cone("iceGlow", U * 0.8, H * 0.035 * (1 + (index % 2) * 0.5), 5, x + Math.cos(angle) * radius * 0.9, shaft * 0.92, z + Math.sin(angle) * radius * 0.9, { rx: Math.PI });
  }
  void W;
}

function wolfHead(b: MiniBuilder, x: number, y: number, z: number, s: number): void {
  // Carved guardian wolf-head crest: broad stone skull, jutting muzzle, pricked
  // ears with snow caps and glowing frost eyes inside dark sockets.
  b.sphere("stone", s * 0.66, x, y, z, { sx: 1.08, sy: 0.92, sz: 0.8 });
  b.cyl("stoneDark", s * 0.24, s * 0.42, s * 0.34, 7, x, y, z + s * 0.34, { rx: Math.PI / 2 });
  b.box("stone", s * 0.58, s * 0.4, s * 0.66, x, y - s * 0.14, z + s * 0.54);
  b.box("stoneDark", s * 0.44, s * 0.2, s * 0.44, x, y - s * 0.34, z + s * 0.78);
  b.sphere("stoneDark", s * 0.17, x, y - s * 0.4, z + s * 1.02, { sz: 1.1 });
  [-1, 1].forEach((side) => {
    b.cone("stoneDark", s * 0.22, s * 0.68, 4, x + side * s * 0.42, y + s * 0.4, z - s * 0.04, { rz: side * -0.16 });
    b.cone("snow", s * 0.13, s * 0.36, 4, x + side * s * 0.44, y + s * 0.86, z - s * 0.04, { rz: side * -0.16 });
    b.box("stoneDark", s * 0.27, s * 0.15, s * 0.12, x + side * s * 0.28, y + s * 0.1, z + s * 0.52, { rz: side * 0.22 });
    b.octa("iceGlow", s * 0.135, x + side * s * 0.28, y + s * 0.115, z + s * 0.6, { sy: 0.62, sz: 0.5 });
    b.cone("snow", s * 0.085, s * 0.34, 5, x + side * s * 0.24, y - s * 0.48, z + s * 0.78, { rx: Math.PI });
    // Cheek ruff tufts sweeping out from the jaw.
    b.cone("stone", s * 0.22, s * 0.4, 5, x + side * s * 0.6, y - s * 0.12, z - s * 0.08, { rz: side * -1.15 });
    b.cone("snow", s * 0.1, s * 0.24, 5, x + side * s * 0.68, y + s * 0.0, z - s * 0.08, { rz: side * -1.15 });
  });
  b.cone("iceGlow", s * 0.12, s * 0.22, 5, x, y - s * 0.34, z + s * 1.1, { rx: Math.PI });
  // Snow drifted on the crown between the ears.
  b.sphere("snow", s * 0.46, x, y + s * 0.5, z - s * 0.18, { sy: 0.34, sz: 0.82 });
}

export const buildNorthwolf: MiniatureGenerator = (b, dims) => {
  const { W, D, H, U } = footprintBounds(dims);

  /* --------------------------- frozen terrain ---------------------------- */
  b.cyl("stoneDark", W * 0.32, W * 0.4, H * 0.06, 9, 0, 0, -D * 0.04);
  const ridge: Array<[number, number, number, number]> = [
    [-0.4, 0.12, 0.11, 0.6], [-0.34, 0.29, 0.075, 0.46], [-0.17, 0.39, 0.07, 0.38],
    [0.17, 0.39, 0.075, 0.42], [0.35, 0.29, 0.09, 0.5], [0.41, 0.08, 0.105, 0.62],
    [0.35, -0.19, 0.11, 0.72], [-0.38, -0.14, 0.115, 0.68], [-0.2, -0.35, 0.09, 0.82],
    [0.19, -0.36, 0.1, 0.86], [-0.29, 0.02, 0.07, 0.48],
  ];
  ridge.forEach(([nx, nz, size, heightFactor], index) => {
    const yCenter = H * heightFactor * 0.17;
    b.rock(index % 3 === 0 ? "stone" : "stoneDark", W * size, nx * W, yCenter, nz * D, { sy: 0.62, ry: index * 0.9 });
    // Angular snow drift hugging the top of every outcrop.
    b.ico("snow", W * size * 0.66, nx * W, yCenter + W * size * 0.42, nz * D, {
      sx: 1.08,
      sy: 0.28,
      sz: 0.92,
      ry: index * 0.8,
      detail: 0,
    });
  });
  // Frozen tarn in front-left with ice rim and snow banks.
  const tarnX = -W * 0.19;
  const tarnZ = D * 0.25;
  b.cyl("ice", W * 0.1, W * 0.115, U * 0.55, 11, tarnX, U * 0.55, tarnZ, { rx: 0.04 });
  b.cyl("iceGlow", W * 0.04, W * 0.045, U * 0.5, 9, tarnX + W * 0.02, U * 0.56, tarnZ - W * 0.01);
  b.torus("snow", W * 0.1, U * 1.25, tarnX, U * 0.75, tarnZ, { rx: Math.PI / 2 });
  for (let index = 0; index < 5; index += 1) {
    const angle = (index / 5) * Math.PI * 2 + 0.6;
    b.sphere("snow", W * 0.032, tarnX + Math.cos(angle) * W * 0.13, U * 1.1, tarnZ + Math.sin(angle) * W * 0.13, {
      sy: 0.55,
      segments: 6,
    });
  }

  /* ------------------------- glacier & frozen falls ---------------------- */
  const cliffX = -W * 0.28;
  const cliffZ = -D * 0.14;
  const iceH = H * 0.42;
  b.cyl("ice", W * 0.115, W * 0.16, iceH, 7, cliffX, 0, cliffZ, { rz: -0.05 });
  b.cyl("stoneDark", W * 0.1, W * 0.14, iceH * 0.62, 6, cliffX - W * 0.1, 0, cliffZ - D * 0.08, { rz: -0.12 });
  b.cone("ice", W * 0.09, H * 0.14, 6, cliffX + W * 0.01, iceH, cliffZ, { rz: 0.08 });
  b.cone("snow", W * 0.075, H * 0.06, 6, cliffX - W * 0.03, iceH * 0.75, cliffZ + W * 0.07, { rz: -0.1 });
  // Frozen waterfall: falling ribbon of blue ice + glow thread into the tarn.
  for (let step = 0; step < 7; step += 1) {
    const t = step / 6;
    const fx = cliffX + W * 0.065 + Math.sin(t * 4.2) * W * 0.012;
    const fy = iceH * (0.86 - t * 0.8);
    const fz = cliffZ + W * 0.075 + t * D * 0.22;
    b.cyl(step % 2 ? "ice" : "iceGlow", W * 0.026, W * 0.032, U * 3.4, 6, fx, fy, fz, { rx: 0.34 });
  }
  b.sphere("iceGlow", W * 0.035, cliffX + W * 0.07, U * 0.9, tarnZ - W * 0.04, { sy: 0.6, segments: 7 });
  // Jagged ice spires at the cliff foot.
  crystalShard(b, "ice", "iceGlow", cliffX + W * 0.13, 0, cliffZ + D * 0.1, W * 0.022, H * 0.12, 0.08, 0.2, 5);
  crystalShard(b, "ice", "iceGlow", cliffX + W * 0.05, 0, cliffZ + D * 0.2, W * 0.018, H * 0.09, -0.16, 0.08, 5);
  crystalShard(b, "iceGlow", null, -W * 0.4, 0, -D * 0.06, W * 0.018, H * 0.11, 0, 0.2, 5);

  /* ----------------------- longhouse (great hall) ------------------------ */
  const hallW = W * 0.4;
  const hallD = D * 0.3;
  const hallZ = -D * 0.02;
  const hallBase = H * 0.055;
  const hallH = H * 0.19;
  b.box("stoneDark", hallW * 1.06, H * 0.05, hallD * 1.06, 0, 0, hallZ);
  b.box("stone", hallW, hallH, hallD, 0, hallBase, hallZ);
  // Timber frame: corner posts, cross beams and braces.
  [-1, 1].forEach((side) => {
    [-1, 1].forEach((end) => {
      b.box("roofWood", W * 0.026, hallH * 1.06, W * 0.026, side * hallW * 0.47, hallBase, hallZ + end * hallD * 0.47);
    });
    b.box("roofWood", W * 0.024, hallH * 1.04, W * 0.026, side * hallW * 0.47, hallBase, hallZ);
    b.box("roofWood", hallW * 1.02, U * 1.6, U * 1.6, 0, hallBase + hallH * 0.52, hallZ + side * hallD * 0.5);
    b.box("roofWood", W * 0.024, hallH * 0.9, U * 1.2, side * hallW * 0.27, hallBase, hallZ + hallD * 0.51, { rz: side * 0.5 });
    b.box("roofWood", W * 0.024, hallH * 0.9, U * 1.2, side * hallW * 0.27, hallBase, hallZ + hallD * 0.51, { rz: -side * 0.5 });
  });
  // Stone buttresses on the flanks.
  [-0.3, 0.3].forEach((ratio) => {
    b.box("stoneDark", W * 0.05, hallH * 0.8, U * 2.6, ratio * hallW, hallBase, hallZ + hallD * 0.5 + U * 0.6);
  });
  // Steep snow-laden gable roof (ridge runs front-to-back). A thick snow
  // mantle wraps the timber roof, leaving dark eaves and a half-timbered gable.
  const roofBase = hallBase + hallH;
  b.extrude("roofWood", gableShape(hallW * 1.16, H * 0.19), hallD * 1.14, 0, roofBase, hallZ);
  b.extrude("snow", gableShape(hallW * 1.1, H * 0.175), hallD * 1.2, 0, roofBase + H * 0.028, hallZ);
  // Timber ridge beam and rafters breaking through the snow.
  b.box("roofWood", W * 0.03, U * 1.4, hallD * 1.22, 0, roofBase + H * 0.198, hallZ);
  [-1, 1].forEach((side) => {
    b.box("roofWood", W * 0.018, H * 0.14, U * 1.6, 0, roofBase + H * 0.03, hallZ + side * hallD * 0.6);
    [-1, 1].forEach((slope) => {
      b.box(
        "roofWood",
        W * 0.018,
        H * 0.155,
        U * 1.6,
        slope * hallW * 0.26,
        roofBase + H * 0.055,
        hallZ + side * hallD * 0.6,
        { rz: slope * -0.72 },
      );
    });
  });
  // Snow drifting over the front eave.
  b.box("snow", hallW * 1.06, U * 2.4, U * 2.4, 0, roofBase - U * 0.4, hallZ + hallD * 0.59);
  // Carved dragon-head roof finials at both gable peaks.
  [-1, 1].forEach((end) => {
    const finialZ = hallZ + end * hallD * 0.57;
    b.box("roofWood", U * 2.4, H * 0.045, U * 3.2, 0, roofBase + H * 0.17, finialZ, { rx: end * 0.35 });
    b.sphere("wood", U * 2.4, 0, roofBase + H * 0.225, finialZ + end * U * 1.6, { segments: 7 });
  });

  // Front gable window, shields and doors.
  const frontZ = hallZ + hallD * 0.5;
  archedWindow(b, "stoneDark", "amberGlow", W * 0.07, hallH * 0.72, 0, hallBase + hallH * 0.26, frontZ + U * 0.9);
  [-1, 1].forEach((side) => {
    archedWindow(b, "stoneDark", "amberGlow", W * 0.035, hallH * 0.5, side * hallW * 0.3, hallBase + hallH * 0.3, frontZ + U * 0.85);
    // Round shield with snow-white boss.
    b.cyl("roofWood", W * 0.032, W * 0.032, U * 1.2, 10, side * hallW * 0.2, hallBase + hallH * 0.24, frontZ + U * 1.2, { rx: Math.PI / 2 });
    b.sphere("snow", W * 0.013, side * hallW * 0.2, hallBase + hallH * 0.24 + W * 0.032, frontZ + U * 1.5, { segments: 6, sx: 0.6 });
  });
  // Great door with timber frame and wolf-head crest above.
  b.box("roofWood", W * 0.12, H * 0.12, U * 2.2, 0, hallBase, frontZ + U * 1.2);
  b.box("wood", W * 0.09, H * 0.1, U * 1.6, 0, hallBase, frontZ + U * 1.8);
  b.box("iceGlow", U * 1.0, H * 0.05, U * 0.6, 0, hallBase + H * 0.03, frontZ + U * 2.1);
  wolfHead(b, 0, roofBase + H * 0.12, hallZ + hallD * 0.64, W * 0.205);

  // Snow steps and frost causeway.
  stairs(b, "stone", 0, hallBase + U * 0.6, frontZ + U * 3.2, W * 0.2, 4, D * 0.04, U * 0.6);
  const pathColors = ["frost", "snow", "frost", "snow", "frost"];
  pathColors.forEach((key, index) => {
    b.slab(key, W * (0.13 + (index % 2) * 0.025), D * 0.055, U * 0.9, (index % 2 ? 1 : -1) * U * 1.4, U * 0.7, frontZ + D * (0.3 + index * 0.045), {
      ry: (index % 2 ? 1 : -1) * 0.06,
    });
  });

  /* --------------------------- watchtower -------------------------------- */
  northwolfTower(b, W * 0.3, -D * 0.06, W * 0.062, H * 0.66, U, H, W);
  // Connecting snow-topped curtain wall.
  b.box("stone", W * 0.08, H * 0.13, D * 0.05, W * 0.24, 0, hallZ + hallD * 0.18, { ry: 0.25 });
  b.box("snow", W * 0.085, U * 1.6, D * 0.055, W * 0.24, H * 0.13, hallZ + hallD * 0.18, { ry: 0.25 });
  crenellateLine(b, "stoneDark", W * 0.24, H * 0.13 + U * 1.6, hallZ + hallD * 0.18, W * 0.07, W * 0.022, U * 1.7, D * 0.05, 3);

  // Front braziers flanking the stairs with tall amber flames.
  [-1, 1].forEach((side) => {
    const bx = side * W * 0.19;
    const bz = frontZ + U * 3.4;
    b.cyl("stoneDark", U * 2.6, U * 3.4, H * 0.035, 7, bx, 0, bz);
    b.cyl("roofWood", U * 2.9, U * 1.9, H * 0.028, 7, bx, H * 0.035, bz);
    b.cone("amberGlow", U * 2.5, H * 0.075, 7, bx, H * 0.06, bz);
    b.octa("amberGlow", U * 1.15, bx, H * 0.13, bz, { sy: 1.9 });
  });

  /* -------------------- pines, ice shards & sea of snow ------------------ */
  snowPine(b, -W * 0.36, D * 0.28, W * 0.15, H);
  snowPine(b, -W * 0.26, D * 0.38, W * 0.11, H);
  snowPine(b, W * 0.34, D * 0.28, W * 0.13, H);
  snowPine(b, W * 0.14, D * 0.39, W * 0.09, H);
  snowPine(b, 0.39 * W, 0.15 * D, W * 0.1, H);
  for (let index = 0; index < 7; index += 1) {
    const angle = index * 1.9 + 0.4;
    const radius = W * (0.3 + (index % 3) * 0.035);
    const y = H * (0.05 + (index % 3) * 0.022);
    b.octa("snow", U * (2.0 + (index % 2) * 1.1), Math.cos(angle) * radius, y, Math.sin(angle) * radius * D / W, {
      sx: 1.7,
      sy: 0.4,
      sz: 1.3,
    });
  }

  /* ------------------------------- aurora -------------------------------- */
  // Broad luminous ribbons sweeping behind the keep as stylised northern lights.
  const auroraZ = -D * 0.24;
  b.torus("auroraGreen", W * 0.2, U * 2.2, -W * 0.05, H * 0.72, auroraZ, { rx: 0.46, rz: 0.22, arc: Math.PI * 1.02, tubularSegments: 22, radialSegments: 5 });
  b.torus("auroraViolet", W * 0.16, U * 1.8, W * 0.1, H * 0.76, auroraZ - U * 2.2, { rx: 0.5, rz: -0.28, arc: Math.PI * 0.92, tubularSegments: 20, radialSegments: 5 });
  b.torus("auroraGreen", W * 0.12, U * 1.5, W * 0.13, H * 0.68, auroraZ + U * 1.8, { rx: 0.38, rz: -0.52, arc: Math.PI * 0.78, tubularSegments: 18, radialSegments: 5 });
  // Faint vertical aurora curtains dripping from the brightest arc.
  for (let index = 0; index < 5; index += 1) {
    const angle = -0.85 + index * 0.42;
    const x = -W * 0.05 + Math.cos(angle) * W * 0.2;
    b.plane(index % 2 ? "auroraViolet" : "auroraGreen", W * 0.032, H * 0.085, x, H * 0.66, auroraZ + U * 0.4, {
      ry: -angle * 0.6,
      rz: 0.12,
    });
  }

  // Wind-blown ice motes and snow crystals.
  for (let index = 0; index < 14; index += 1) {
    const angle = index * 2.2 + 0.7;
    const radius = W * (0.16 + ((index * 5) % 6) * 0.04);
    const y = H * (0.2 + ((index * 13) % 9) * 0.075);
    b.octa(index % 4 === 0 ? "amberGlow" : index % 3 === 0 ? "iceGlow" : "snow", U * (1.0 + (index % 3) * 0.4), Math.cos(angle) * radius, y, Math.sin(angle) * radius * 0.75 + D * 0.02, { sy: 1.5 });
  }
};
