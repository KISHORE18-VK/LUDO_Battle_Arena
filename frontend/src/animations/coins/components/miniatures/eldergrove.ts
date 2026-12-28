/* HOUSE 3 — ELDERGROVE: Sylvanheart, the Living Forest Sanctuary.
 * A colossal ancient tree grown into a cathedral: hollow lantern shrine in the
 * trunk, carved balcony and treehouse, great spreading roots, layered canopy
 * towers, hanging lantern pods, a glowing tarn fed by a root waterfall,
 * giant mushrooms and a rune-lit druid stone circle. */

import { MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import {
  archShape,
  crenellateRing,
  diamondMotif,
  footprintBounds,
  gableShape,
  type MiniatureGenerator,
} from "./generatorTypes";

function leafCluster(
  b: MiniBuilder,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  colors: readonly string[],
  seed: number,
  flat = 0.86,
): void {
  const offsets: Array<[number, number, number, number]> = [
    [0, 0, 0, 0.72],
    [0.62, 0.1, 0.18, 0.6],
    [-0.58, -0.04, 0.22, 0.58],
    [0.16, 0.32, -0.36, 0.52],
    [-0.2, -0.24, -0.42, 0.46],
    [0.34, -0.22, 0.5, 0.42],
  ];
  offsets.forEach(([ox, oy, oz, size], index) => {
    const color = colors[(index + seed) % colors.length];
    b.ico(color, radius * size, cx + ox * radius, cy + oy * radius * flat, cz + oz * radius, {
      sx: 1.08 + ((index + seed) % 3) * 0.08,
      sy: flat,
      sz: 0.96,
      ry: index * 1.13 + seed,
      detail: 1,
    });
  });
}

function mushroom(b: MiniBuilder, x: number, z: number, capR: number, stemH: number, capColor: string, U: number): void {
  b.cyl("barkLight", capR * 0.22, capR * 0.34, stemH, 7, x, 0, z, { rz: 0.08 });
  b.sphere(capColor, capR, x, stemH + capR * 0.16, z, { sx: 1.1, sy: 0.52, sz: 1.05, segments: 9 });
  b.cyl("glowCyan", capR * 0.42, capR * 0.42, U * 0.5, 8, x, stemH - U * 0.1, z);
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + 0.4;
    b.octa("glowCyan", capR * 0.14, x + Math.cos(angle) * capR * 0.55, stemH + capR * 0.45, z + Math.sin(angle) * capR * 0.55, { sy: 0.6 });
  }
}

export const buildEldergrove: MiniatureGenerator = (b, dims) => {
  const { W, D, H, U } = footprintBounds(dims);
  const trunkZ = -D * 0.03;

  /* --------------------------- forest floor ------------------------------ */
  const hillocks: Array<[number, number, number]> = [
    [-0.37, 0.18, 0.09], [-0.34, 0.33, 0.07], [-0.16, 0.4, 0.065],
    [0.18, 0.4, 0.065], [0.37, 0.27, 0.085], [0.38, -0.05, 0.08],
    [0.32, -0.24, 0.09], [0.14, -0.38, 0.08], [-0.14, -0.37, 0.08],
    [-0.33, -0.22, 0.085], [-0.4, 0.03, 0.06], [0.06, 0.37, 0.05],
  ];
  hillocks.forEach(([nx, nz, size], index) => {
    b.rock(index % 3 === 0 ? "moss" : index % 3 === 1 ? "moss" : "leafDark", W * size, nx * W, H * 0.016, nz * D, {
      sy: 0.34,
      ry: index * 1.3,
      sz: 1.15,
    });
    if (index % 2 === 0) {
      b.rock("stone", W * size * 0.38, nx * W + W * 0.02, H * 0.015, nz * D + D * 0.02, { sy: 0.5 });
    }
  });

  // Great gnarled roots snaking out from the trunk across the forest floor.
  const rootTargets: Array<[number, number]> = [
    [-0.4, 0.14], [-0.3, 0.33], [-0.06, 0.42], [0.2, 0.36],
    [0.39, 0.14], [0.36, -0.16], [0.14, -0.38], [-0.2, -0.36], [-0.39, -0.12],
  ];
  rootTargets.forEach(([tx, tz], index) => {
    const endX = tx * W;
    const endZ = tz * D;
    const midX = endX * 0.55 + (index % 2 ? 1 : -1) * W * 0.035;
    const midZ = endZ * 0.62 + D * 0.03;
    b.tube(
      index % 2 ? "barkLight" : "bark",
      [
        [Math.sign(endX) * W * 0.06, H * 0.055, trunkZ + Math.sign(endZ) * D * 0.04],
        [midX * 0.55, H * 0.036, midZ * 0.6],
        [midX, H * 0.022, midZ],
        [endX, H * 0.016, endZ],
      ],
      W * (0.022 - (index % 3) * 0.003),
      0,
      0,
      0,
      { segments: 9, radialSegments: 6 },
    );
    if (index % 3 === 0) {
      b.sphere("moss", W * 0.022, endX * 0.82, H * 0.033, endZ * 0.85, { sy: 0.45, segments: 6 });
    }
  });

  /* ------------------------------ tarn & fall ---------------------------- */
  const pondX = W * 0.2;
  const pondZ = D * 0.23;
  b.cyl("water", W * 0.105, W * 0.115, U * 0.6, 12, pondX, U * 0.45, pondZ);
  b.torus("glowCyan", W * 0.104, U * 0.55, pondX, U * 0.9, pondZ, { rx: Math.PI / 2 });
  [0.3, 1.9, 3.7].forEach((angle, index) => {
    b.cyl(index % 2 ? "leafBright" : "leafMid", W * 0.022, W * 0.024, U * 0.5, 7, pondX + Math.cos(angle) * W * 0.055, U * 0.98, pondZ + Math.sin(angle) * W * 0.05);
  });
  // Root waterfall pouring from the upper trunk into the tarn.
  const fallPoints: Array<[number, number, number]> = [
    [W * 0.09, H * 0.3, trunkZ + W * 0.12],
    [W * 0.13, H * 0.24, trunkZ + W * 0.15],
    [W * 0.16, H * 0.16, pondZ - W * 0.09],
    [W * 0.175, H * 0.07, pondZ - W * 0.045],
    [W * 0.19, U * 1.2, pondZ],
  ];
  b.tube("water", fallPoints, U * 1.9, 0, 0, 0, { segments: 12, radialSegments: 6 });
  b.tube("glowCyan", fallPoints.map(([x, y, z]) => [x, y + U * 0.2, z + U * 0.9]), U * 0.75, 0, 0, 0, {
    segments: 12,
    radialSegments: 5,
  });
  for (let index = 0; index < 4; index += 1) {
    const angle = index * 1.6;
    b.octa("glowCyan", U * 1.1, pondX + Math.cos(angle) * W * 0.05, U * 1.5, pondZ + Math.sin(angle) * W * 0.05, { sy: 0.7 });
  }

  /* ------------------------------ giant trunk ---------------------------- */
  const trunkBaseR = W * 0.135;
  b.cyl("bark", trunkBaseR * 0.7, trunkBaseR, H * 0.2, 12, 0, 0, trunkZ);
  b.cyl("barkLight", trunkBaseR * 0.58, trunkBaseR * 0.74, H * 0.22, 11, 0, H * 0.2, trunkZ, { ry: 0.3 });
  b.cyl("bark", trunkBaseR * 0.44, trunkBaseR * 0.6, H * 0.22, 10, W * 0.006, H * 0.42, trunkZ, { ry: 0.1, rz: -0.03 });
  b.cyl("barkLight", trunkBaseR * 0.3, trunkBaseR * 0.46, H * 0.15, 9, W * 0.004, H * 0.64, trunkZ, { ry: 0.2 });
  // Flared buttress roots hugging the trunk base.
  for (let index = 0; index < 7; index += 1) {
    const angle = (index / 7) * Math.PI * 2 + 0.25;
    const length = H * (0.16 + (index % 3) * 0.025);
    b.cone("barkLight", W * 0.042, length, 6, Math.cos(angle) * W * 0.105, 0, trunkZ + Math.sin(angle) * W * 0.105, {
      rx: Math.sin(angle) * 0.22,
      rz: -Math.cos(angle) * 0.22,
    });
  }
  // Spiral vine wrapping the trunk.
  b.tube(
    "moss",
    Array.from({ length: 9 }, (_, index) => {
      const t = index / 8;
      const angle = t * Math.PI * 4.2 + 0.5;
      const radius = trunkBaseR * (0.96 - t * 0.48);
      return [Math.cos(angle) * radius, H * (0.06 + t * 0.56), trunkZ + Math.sin(angle) * radius] as [number, number, number];
    }),
    U * 0.9,
    0,
    0,
    0,
    { segments: 26, radialSegments: 5 },
  );

  // Hollow shrine doorway carved into the trunk front, glowing warm inside.
  const doorZ = trunkZ + trunkBaseR * 0.82;
  b.extrude("wood", archShape(W * 0.105, H * 0.185), U * 2.0, 0, 0, doorZ + U * 1.4, { bevel: U * 0.45 });
  b.extrude("bark", archShape(W * 0.074, H * 0.155), U * 1.2, 0, U * 0.5, doorZ + U * 2.6);
  b.extrude("lantern", archShape(W * 0.045, H * 0.115), U * 0.9, 0, U * 1.4, doorZ + U * 3.1);
  b.octa("lantern", W * 0.017, 0, H * 0.095, doorZ + U * 3.6, { sy: 1.6 });
  // Mossy door steps.
  b.box("stone", W * 0.13, U * 1.1, D * 0.055, 0, 0, doorZ + U * 4.4);
  b.box("moss", W * 0.14, U * 0.8, D * 0.05, 0, 0, doorZ + U * 6.2);
  // Glowing carved runes either side of the doorway.
  [-1, 1].forEach((side) => {
    [0.1, 0.17, 0.235].forEach((heightRatio, index) => {
      diamondMotif(b, "glowCyan", W * (0.018 - index * 0.002), side * W * 0.085, H * heightRatio, doorZ + U * 0.6, Math.PI / 4, 0.5);
    });
  });

  // Wrap-around timber balcony, railing and little treehouse.
  const balconyY = H * 0.33;
  b.torus("wood", trunkBaseR * 1.12, U * 1.7, 0, balconyY, trunkZ, { rx: Math.PI / 2, radialSegments: 6, tubularSegments: 20 });
  crenellateRing(b, "wood", 0, balconyY + U * 1.6, trunkZ, trunkBaseR * 1.1, W * 0.012, H * 0.026, 13);
  b.torus("barkLight", trunkBaseR * 1.1, U * 0.65, 0, balconyY + U * 1.6 + H * 0.026, trunkZ, { rx: Math.PI / 2, radialSegments: 5, tubularSegments: 20 });
  // Support brackets under the deck.
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2 + 0.3;
    b.cone("wood", W * 0.016, H * 0.085, 4, Math.cos(angle) * trunkBaseR * 1.26, balconyY - H * 0.08, trunkZ + Math.sin(angle) * trunkBaseR * 1.26, { rz: Math.cos(angle) * 0.3 });
  }
  // Treehouse hut perched on the right side of the balcony.
  const hutX = W * 0.105;
  const hutZ = trunkZ + W * 0.015;
  b.box("wood", W * 0.1, H * 0.075, W * 0.1, hutX, balconyY + U * 1.4, hutZ);
  b.extrude("leafDark", gableShape(W * 0.135, H * 0.07), W * 0.125, hutX, balconyY + U * 1.4 + H * 0.075, hutZ, { ry: Math.PI / 2, bevel: U * 0.3 });
  b.box("lantern", W * 0.022, H * 0.032, U * 0.8, hutX, balconyY + U * 1.4 + H * 0.026, hutZ + W * 0.052);
  b.torus("bark", W * 0.017, U * 0.55, hutX, balconyY + U * 1.4 + H * 0.042, hutZ + W * 0.056);

  // Round glowing windows set in the trunk.
  [0.11, 0.2, 0.27].forEach((heightRatio, index) => {
    const side = index % 2 === 0 ? 1 : -1;
    const wx = side * W * (0.055 + index * 0.006);
    const wz = trunkZ + Math.sqrt(Math.max(0, 1 - (wx / trunkBaseR) ** 2)) * trunkBaseR * 0.94;
    b.torus("wood", W * 0.019, U * 0.75, wx, H * heightRatio + H * 0.12, wz + U * 0.4);
    b.cyl("lantern", W * 0.015, W * 0.015, U * 0.8, 10, wx, H * heightRatio + H * 0.12 - U * 0.4, wz + U * 0.4, { rx: Math.PI / 2 });
  });

  /* ---------------------------- branches & canopy ------------------------ */
  const branchEnds: Array<[number, number, number]> = [
    [-W * 0.24, H * 0.58, trunkZ + D * 0.04],
    [W * 0.23, H * 0.63, trunkZ - D * 0.01],
    [-W * 0.14, H * 0.73, trunkZ - D * 0.12],
    [W * 0.13, H * 0.77, trunkZ - D * 0.1],
    [-W * 0.3, H * 0.45, trunkZ + D * 0.1],
    [W * 0.29, H * 0.49, trunkZ + D * 0.06],
  ];
  branchEnds.forEach(([ex, ey, ez], index) => {
    const rootY = H * (0.55 + index * 0.028);
    const bendX = ex * 0.5 + (index % 2 ? 1 : -1) * W * 0.035;
    const bendZ = ez * 0.45;
    b.tube(
      "bark",
      [
        [0, rootY, trunkZ],
        [bendX * 0.55, (rootY + ey) * 0.5 + H * 0.025, bendZ],
        [bendX, (rootY + ey) * 0.5, bendZ + D * 0.02],
        [ex * 0.8, ey - H * 0.01, ez],
        [ex, ey, ez],
      ],
      W * (0.034 - index * 0.003),
      0,
      0,
      0,
      { segments: 10, radialSegments: 6 },
    );
  });
  // Layered canopy crowns (asymmetric silhouette: tall centre-left, broad flanks).
  leafCluster(b, 0, H * 0.83, trunkZ, W * 0.115, ["leafGold", "leafBright", "leafMid"], 0);
  leafCluster(b, -W * 0.23, H * 0.63, trunkZ + D * 0.04, W * 0.15, ["leafMid", "leafBright", "leafDark"], 1);
  leafCluster(b, W * 0.23, H * 0.67, trunkZ - D * 0.01, W * 0.14, ["leafDark", "leafMid", "leafBright"], 2);
  leafCluster(b, -W * 0.13, H * 0.77, trunkZ - D * 0.11, W * 0.12, ["leafDark", "leafMid", "leafGold"], 3);
  leafCluster(b, W * 0.12, H * 0.79, trunkZ - D * 0.1, W * 0.115, ["leafMid", "leafGold", "leafDark"], 4);
  leafCluster(b, -W * 0.3, H * 0.48, trunkZ + D * 0.1, W * 0.1, ["leafDark", "leafMid", "moss"], 5, 0.72);
  leafCluster(b, W * 0.29, H * 0.52, trunkZ + D * 0.06, W * 0.095, ["leafMid", "leafBright", "leafDark"], 6, 0.72);
  // Blossom clusters glowing through the leaves.
  leafCluster(b, W * 0.35, H * 0.56, trunkZ + D * 0.09, W * 0.055, ["blossom", "blossom", "leafBright"], 2, 0.8);
  leafCluster(b, -W * 0.33, H * 0.66, trunkZ - D * 0.02, W * 0.05, ["blossom", "leafGold", "blossom"], 5, 0.8);
  // Secondary slender tree on the right-back.
  const subX = W * 0.34;
  const subZ = -D * 0.11;
  b.cyl("bark", W * 0.034, W * 0.052, H * 0.38, 8, subX, 0, subZ, { rz: -0.08 });
  b.tube(
    "bark",
    [
      [subX, H * 0.34, subZ],
      [subX - W * 0.035, H * 0.4, subZ + D * 0.02],
      [subX - W * 0.05, H * 0.46, subZ],
    ],
    W * 0.018,
    0,
    0,
    0,
    { segments: 6, radialSegments: 5 },
  );
  leafCluster(b, subX - W * 0.03, H * 0.47, subZ, W * 0.125, ["leafMid", "leafDark", "leafBright", "leafGold"], 3);

  // Hanging lantern pods on long vines.
  const pods: Array<[number, number, number, number]> = [
    [-0.17, 0.56, 0.11, 0.09], [0.1, 0.6, 0.12, 0.11], [-0.32, 0.45, 0.15, 0.08],
    [0.24, 0.5, 0.13, 0.1], [0.02, 0.66, 0.05, 0.08], [0.3, 0.42, -0.02, 0.07],
  ];
  pods.forEach(([nx, ny, nz, drop], index) => {
    const px = nx * W;
    const pz = nz * D;
    const top = H * ny;
    const length = H * drop;
    b.cyl("barkLight", U * 0.5, U * 0.5, length, 4, px, top, pz);
    b.sphere("lantern", W * 0.022, px, top - W * 0.022, pz, { sy: 1.25, segments: 8 });
    b.cone("leafDark", W * 0.026, H * 0.03, 5, px, top - W * 0.044 - H * 0.03, pz, { rx: Math.PI });
    if (index % 2 === 0) {
      b.octa("glowCyan", W * 0.016, px + W * 0.05, top - H * 0.045, pz + D * 0.02, { sy: 1.5 });
    }
  });

  /* -------------------- druid circle, mushrooms & motes ------------------ */
  const circleX = -W * 0.25;
  const circleZ = D * 0.21;
  const circleR = W * 0.095;
  for (let index = 0; index < 5; index += 1) {
    const angle = (index / 5) * Math.PI * 2 + 0.3;
    const sx = circleX + Math.cos(angle) * circleR;
    const sz = circleZ + Math.sin(angle) * circleR * 0.8;
    const stoneH = H * (0.08 + (index % 3) * 0.018);
    b.cyl("stone", W * 0.019, W * 0.026, stoneH, 5, sx, 0, sz, { ry: angle, rz: (index % 2 ? 1 : -1) * 0.05 });
    b.sphere("moss", W * 0.02, sx, stoneH + W * 0.004, sz, { sy: 0.35, segments: 6 });
    diamondMotif(b, index % 2 === 0 ? "glowCyan" : "lantern", W * 0.014, sx, stoneH * 0.56, sz + W * 0.024, Math.PI / 4, 0.45);
  }
  // Two leaning lintel stones bridging the back of the ring.
  b.box("stone", W * 0.1, H * 0.022, W * 0.026, circleX - W * 0.018, H * 0.135, circleZ - circleR * 0.52, { rz: 0.1, ry: 0.2 });
  // Small offering stone with glowing spore bowl in the centre.
  b.cyl("stone", W * 0.028, W * 0.04, H * 0.03, 6, circleX, 0, circleZ);
  b.sphere("glowCyan", W * 0.02, circleX, H * 0.05, circleZ, { sy: 0.7, segments: 7 });

  mushroom(b, W * 0.12, D * 0.33, W * 0.045, H * 0.065, "blossom", U);
  mushroom(b, W * 0.31, D * 0.27, W * 0.034, H * 0.05, "leafGold", U);
  mushroom(b, -W * 0.37, D * 0.08, W * 0.03, H * 0.05, "blossom", U);
  mushroom(b, W * 0.37, D * 0.07, W * 0.032, H * 0.055, "leafGold", U);
  mushroom(b, -W * 0.08, D * 0.39, W * 0.024, H * 0.04, "leafGold", U);

  // Fallen mossy log and tiny flowers.
  b.cyl("wood", W * 0.024, W * 0.03, W * 0.14, 7, W * 0.06, U * 0.6, D * 0.33, { rz: Math.PI / 2, ry: 0.2 });
  for (let index = 0; index < 9; index += 1) {
    const angle = index * 2.1 + 0.5;
    const radius = W * (0.2 + ((index * 3) % 7) * 0.028);
    b.octa(index % 3 === 0 ? "blossom" : index % 3 === 1 ? "leafBright" : "glowCyan", U * 1.1, Math.cos(angle) * radius, H * (0.02 + (index % 2) * 0.01), Math.sin(angle) * radius * 0.8, { sy: 0.7 });
  }
  // Drifting spores and fireflies.
  for (let index = 0; index < 18; index += 1) {
    const angle = index * 2.399 + 0.4;
    const radius = W * (0.14 + ((index * 5) % 6) * 0.042);
    const y = H * (0.16 + ((index * 11) % 9) * 0.07);
    b.octa(index % 4 === 0 ? "lantern" : index % 3 === 0 ? "leafBright" : "glowCyan", U * (0.85 + (index % 3) * 0.35), Math.cos(angle) * radius, y, Math.sin(angle) * radius * 0.76, { sy: 1.5 });
  }
};
