/* HOUSE 0 — VALKYRIE: Aetherhold, the Celestial Kingdom.
 * An ivory-and-gold winged cathedral citadel floating above a sea of clouds:
 * colonnaded high hall, twin bell towers, a solar-haloed central spire with
 * silver wings, a Bifrost bridge and floating shrine islets. */

import { MiniBuilder, crystalShard } from "@/animations/coins/environment/miniatureBuilder";
import {
  archedWindow,
  archShape,
  bannerShape,
  crenellateRing,
  footprintBounds,
  mirroredWingShape,
  stairs,
  wingShape,
  type MiniatureGenerator,
} from "./generatorTypes";

function cloudBank(b: MiniBuilder, x: number, y: number, z: number, radius: number, count: number): void {
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2 + x * 0.7;
    const scale = 0.65 + ((index * 17) % 5) * 0.09;
    b.sphere(
      index % 3 === 0 ? "cloudShade" : "cloud",
      radius * scale,
      x + Math.cos(angle) * radius * 0.75,
      y + ((index % 2) - 0.5) * radius * 0.16,
      z + Math.sin(angle) * radius * 0.6,
      { sx: 1.25, sy: 0.6, sz: 1.0, segments: 7 },
    );
  }
}

function valkyrieTower(
  b: MiniBuilder,
  x: number,
  z: number,
  radius: number,
  towerH: number,
  baseY: number,
  W: number,
  U: number,
  H: number,
): void {
  const shaft = towerH * 0.66;
  b.cyl("marbleShade", radius * 1.06, radius * 1.12, U * 2.2, 10, x, baseY, z);
  b.cyl("marble", radius * 0.82, radius, shaft, 10, x, baseY, z);
  // Vertical pilasters + gold collar bands.
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2 + 0.2;
    b.cyl("marbleShade", radius * 0.12, radius * 0.16, shaft * 0.9, 5, x + Math.cos(angle) * radius * 0.94, baseY, z + Math.sin(angle) * radius * 0.94);
  }
  b.torus("gold", radius * 0.95, U * 0.9, x, baseY + shaft * 0.42, z, { rx: Math.PI / 2 });
  b.torus("gold", radius * 0.98, U * 1.0, x, baseY + shaft, z, { rx: Math.PI / 2 });
  b.cyl("marble", radius * 1.16, radius * 0.92, U * 2.4, 10, x, baseY + shaft, z);
  // Open belfry lantern room glowing sky-blue.
  b.cyl("skyGlow", radius * 0.62, radius * 0.62, U * 3.4, 10, x, baseY + shaft + U * 2.4, z);
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    b.cyl(
      "marble",
      radius * 0.14,
      radius * 0.14,
      U * 4.2,
      5,
      x + Math.cos(angle) * radius * 0.62,
      baseY + shaft + U * 2,
      z + Math.sin(angle) * radius * 0.62,
    );
  }
  const belfryY = baseY + shaft + U * 5.8;
  b.cyl("gold", radius * 1.14, radius * 1.02, U * 1.3, 10, x, belfryY - U * 0.4, z);
  const roofH = towerH * 0.34;
  b.cone("roofBlue", radius * 1.2, roofH, 10, x, belfryY + U * 0.9, z);
  b.cone("gold", radius * 0.42, roofH * 0.36, 8, x, belfryY + U * 0.9 + roofH * 0.76, z);
  b.sphere("goldGlow", Math.max(U * 1.2, radius * 0.12), x, belfryY + U * 1.0 + roofH * 1.16, z, { segments: 8 });
  // Lancet windows on the shaft.
  [-1, 1].forEach((side) => {
    archedWindow(b, "marbleShade", "windowGlow", radius * 0.55, shaft * 0.34, x + side * radius * 0.62, baseY + shaft * 0.3, z + radius * 0.72, "#d9c9ae");
  });
  archedWindow(b, "marbleShade", "windowGlow", radius * 0.6, shaft * 0.36, x, baseY + shaft * 0.28, z + radius * 0.94, "#d9c9ae");
  // Hanging pennant.
  b.extrude("bridgePink", bannerShape(W * 0.032, H * 0.1), U * 0.6, x - radius * 1.1, baseY + shaft * 0.66, z + radius * 0.5, { ry: 0.15 });
}

export const buildValkyrie: MiniatureGenerator = (b, dims) => {
  const { W, D, H, U } = footprintBounds(dims);
  const baseY = H * 0.11;

  /* --------------------------- cloud sea & isle -------------------------- */
  // Marble floating island core.
  b.cyl("marbleShade", W * 0.26, W * 0.34, H * 0.1, 9, 0, H * 0.01, -D * 0.02);
  b.cyl("marble", W * 0.3, W * 0.24, H * 0.035, 9, 0, H * 0.095, -D * 0.02);
  // Billowing clouds around the base, never a flat platform.
  cloudBank(b, -W * 0.3, H * 0.055, D * 0.12, W * 0.075, 5);
  cloudBank(b, W * 0.28, H * 0.05, D * 0.16, W * 0.07, 6);
  cloudBank(b, -W * 0.2, H * 0.035, D * 0.33, W * 0.06, 5);
  cloudBank(b, W * 0.16, H * 0.032, D * 0.36, W * 0.055, 4);
  cloudBank(b, -W * 0.38, H * 0.06, -D * 0.1, W * 0.06, 5);
  cloudBank(b, W * 0.36, H * 0.07, -D * 0.14, W * 0.065, 5);
  cloudBank(b, -W * 0.12, H * 0.09, -D * 0.32, W * 0.07, 5);
  cloudBank(b, W * 0.16, H * 0.085, -D * 0.3, W * 0.06, 4);

  /* ------------------------------ high hall ------------------------------ */
  const hallW = W * 0.37;
  const hallD = D * 0.28;
  const hallH = H * 0.27;
  const hallZ = -D * 0.03;
  b.box("marbleShade", hallW * 1.08, U * 2.4, hallD * 1.1, 0, baseY, hallZ);
  b.box("marble", hallW, hallH, hallD, 0, baseY, hallZ);
  // Pilasters along the front.
  [-0.42, -0.28, 0.28, 0.42].forEach((ratio) => {
    b.box("marbleShade", W * 0.022, hallH * 0.96, U * 2.2, ratio * hallW, baseY, hallZ + hallD * 0.5 + U * 0.7);
    b.box("gold", W * 0.03, U * 1.2, U * 2.8, ratio * hallW, baseY + hallH * 0.94, hallZ + hallD * 0.5 + U * 0.7);
  });
  b.box("gold", hallW * 1.04, U * 1.4, U * 1.4, 0, baseY + hallH, hallZ + hallD * 0.5 + U * 0.6);
  // Pitched blue roof with a gold ridge.
  b.extrude("roofBlue", archShape(hallW * 0.94, H * 0.085), hallD * 0.94, 0, baseY + hallH + U * 1.4, hallZ);
  // Front pediment with rose window.
  b.extrude("marble", archShape(hallW * 0.56, H * 0.15), U * 2.2, 0, baseY + hallH + U * 2.2, hallZ + hallD * 0.42, { bevel: U * 0.3 });
  const roseY = baseY + hallH + H * 0.062;
  const roseZ = hallZ + hallD * 0.5 + U * 1.65;
  b.torus("gold", W * 0.062, U * 1.15, 0, roseY, roseZ);
  b.cyl("roseGlow", W * 0.052, W * 0.052, U * 0.7, 14, 0, roseY - U * 0.35, roseZ + U * 0.2, { rx: Math.PI / 2 });
  for (let spoke = 0; spoke < 8; spoke += 1) {
    const angle = (spoke / 8) * Math.PI * 2;
    b.box("gold", W * 0.009, W * 0.052, U * 0.5, 0, roseY, roseZ + U * 0.72, { rz: angle });
  }
  b.octa("goldGlow", W * 0.02, 0, roseY, roseZ + U * 0.85);

  // Tall arched windows and gateway.
  [-0.26, 0, 0.26].forEach((ratio, index) => {
    if (index === 1) return;
    archedWindow(b, "marbleShade", "windowGlow", W * 0.05, hallH * 0.56, ratio * hallW, baseY + hallH * 0.2, hallZ + hallD * 0.5 + U * 1.5, "#e2d3bb");
  });
  const gateShape = archShape(W * 0.085, hallH * 0.62);
  b.extrude("gold", gateShape, U * 1.8, 0, baseY, hallZ + hallD * 0.5 + U * 1.6, { bevel: U * 0.25 });
  const gateGlow = archShape(W * 0.062, hallH * 0.54);
  b.extrude("windowGlow", gateGlow, U * 1.2, 0, baseY + U * 0.6, hallZ + hallD * 0.5 + U * 2.2);
  stairs(b, "marble", 0, baseY + U * 1.2, hallZ + hallD * 0.5 + U * 3.6, W * 0.13, 4, D * 0.03, U * 0.55);
  // Porch colonnade.
  [-0.12, 0.12].forEach((ratio) => {
    [0, 1].forEach((depthIndex) => {
      b.cyl("marble", U * 1.25, U * 1.5, hallH * 0.78, 8, ratio * W, baseY + U * 1.2, hallZ + hallD * 0.5 + U * (4.2 + depthIndex * 2.4));
      b.box("gold", U * 3.6, U * 1.2, U * 3.6, ratio * W, baseY + U * 1.2 + hallH * 0.78, hallZ + hallD * 0.5 + U * (4.2 + depthIndex * 2.4));
    });
  });
  b.box("marble", W * 0.27, U * 1.4, D * 0.11, 0, baseY + U * 1.2 + hallH * 0.78 + U * 1.2, hallZ + hallD * 0.5 + U * 3.3);
  b.box("gold", W * 0.29, U * 1.0, D * 0.12, 0, baseY + U * 1.2 + hallH * 0.78 + U * 2.6, hallZ + hallD * 0.5 + U * 3.3);

  /* -------------------------- twin bell towers --------------------------- */
  valkyrieTower(b, -W * 0.3, -D * 0.02, W * 0.064, H * 0.58, baseY, W, U, H);
  valkyrieTower(b, W * 0.29, -D * 0.03, W * 0.06, H * 0.54, baseY, W, U, H);

  /* ------------------------- central winged spire ------------------------ */
  const spireZ = -D * 0.07;
  const spireBaseY = baseY + hallH + U * 1.2;
  const spireShaftH = H * 0.28;
  b.cyl("marble", W * 0.062, W * 0.088, spireShaftH, 12, 0, spireBaseY, spireZ);
  b.torus("gold", W * 0.078, U * 1.0, 0, spireBaseY + spireShaftH * 0.32, spireZ, { rx: Math.PI / 2 });
  b.torus("gold", W * 0.07, U * 1.0, 0, spireBaseY + spireShaftH * 0.78, spireZ, { rx: Math.PI / 2 });
  crenellateRing(b, "marbleShade", 0, spireBaseY + spireShaftH - U * 0.6, spireZ, W * 0.064, W * 0.022, U * 2.0, 8);
  const spireTopY = spireBaseY + spireShaftH;
  b.cone("roofBlue", W * 0.092, H * 0.21, 12, 0, spireTopY, spireZ);
  b.cyl("gold", W * 0.02, W * 0.024, H * 0.07, 8, 0, spireTopY + H * 0.19, spireZ);
  b.cone("gold", W * 0.03, H * 0.06, 8, 0, spireTopY + H * 0.25, spireZ);
  // Spire lancets.
  [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach((angle) => {
    b.box(
      "skyGlow",
      W * 0.026,
      spireShaftH * 0.3,
      U * 1.2,
      Math.sin(angle) * W * 0.074,
      spireBaseY + spireShaftH * 0.46,
      spireZ + Math.cos(angle) * W * 0.074,
      { ry: angle },
    );
  });

  // Spread silver wings with gold inner feathers.
  const wingRootY = spireBaseY + spireShaftH * 0.42;
  b.extrude("silver", wingShape(W * 0.27, H * 0.19, 4), U * 1.2, W * 0.05, wingRootY, spireZ - U * 2.4, {
    rz: 0.3,
    ry: -0.22,
    bevel: U * 0.25,
  });
  b.extrude("silver", mirroredWingShape(W * 0.27, H * 0.19, 4), U * 1.2, -W * 0.05, wingRootY, spireZ - U * 2.4, {
    rz: -0.3,
    ry: 0.22,
    bevel: U * 0.25,
  });
  b.extrude("goldGlow", wingShape(W * 0.15, H * 0.1, 3), U * 0.9, W * 0.045, wingRootY + H * 0.012, spireZ - U * 1.4, {
    rz: 0.26,
    ry: -0.22,
  });
  b.extrude("goldGlow", mirroredWingShape(W * 0.15, H * 0.1, 3), U * 0.9, -W * 0.045, wingRootY + H * 0.012, spireZ - U * 1.4, {
    rz: -0.26,
    ry: 0.22,
  });

  // Radiant solar halo: gold rings + rays + glowing heart behind the spire.
  const haloY = spireBaseY + spireShaftH * 0.86;
  const haloZ = spireZ - U * 4.2;
  b.torus("goldGlow", W * 0.172, U * 1.35, 0, haloY, haloZ, { rx: -0.16 });
  b.torus("gold", W * 0.196, U * 0.65, 0, haloY, haloZ - U * 0.4, { rx: -0.16 });
  b.torus("windowGlow", W * 0.142, U * 0.5, 0, haloY, haloZ - U * 0.2, { rx: -0.16 });
  for (let ray = 0; ray < 14; ray += 1) {
    const angle = (ray / 14) * Math.PI * 2;
    const rayLength = W * (ray % 2 === 0 ? 0.105 : 0.075);
    b.box(
      "goldGlow",
      U * 1.3,
      rayLength,
      U * 0.8,
      Math.sin(angle) * (W * 0.2 + rayLength * 0.35),
      haloY + Math.cos(angle) * (W * 0.2 + rayLength * 0.35),
      haloZ - U * 0.3,
      { rz: -angle },
    );
  }
  b.octa("skyGlow", W * 0.045, 0, haloY, haloZ + U * 0.8, { sy: 1.5 });

  /* ----------------------------- Bifrost bridge -------------------------- */
  const bridgeStartZ = hallZ + hallD * 0.5 + U * 6.4;
  const bridgeColors = ["bridgePink", "goldGlow", "skyGlow", "roseGlow", "goldGlow", "bridgePink"];
  bridgeColors.forEach((colorKey, index) => {
    const x = (index - (bridgeColors.length - 1) / 2) * W * 0.028;
    const segments = 5;
    for (let seg = 0; seg < segments; seg += 1) {
      const progress = seg / (segments - 1);
      b.slab(
        colorKey,
        W * 0.026,
        D * 0.068,
        U * 0.9,
        x,
        baseY + U * 1.0 + progress * H * 0.06 + Math.cos(progress * Math.PI) * U * 0.8,
        bridgeStartZ + D * 0.068 * seg,
        { ry: 0 },
      );
    }
  });
  [-1, 1].forEach((side) => {
    for (let post = 0; post < 4; post += 1) {
      const progress = post / 3;
      const px = side * W * 0.092;
      const pz = bridgeStartZ + D * 0.068 * (progress * 4 - 0.1);
      b.cyl("gold", U * 0.85, U * 1.05, H * 0.07, 6, px, baseY + U * 2 + progress * H * 0.06, pz);
      b.sphere("goldGlow", U * 1.55, px, baseY + U * 2 + H * 0.07 + progress * H * 0.06, pz, { segments: 8 });
    }
  });

  /* --------------------- floating shrine islets & motes ------------------ */
  const islets: Array<[number, number, number, number]> = [
    [-W * 0.36, H * 0.2, D * 0.2, 0.055],
    [W * 0.38, H * 0.17, D * 0.14, 0.05],
    [W * 0.33, H * 0.26, -D * 0.17, 0.042],
  ];
  islets.forEach(([x, y, z, unitSize], index) => {
    const size = unitSize * W;
    b.rock("marbleShade", size * 1.7, x, y - size * 0.4, z, { sy: 0.7, ry: index * 0.9 });
    b.cyl("marble", size, size * 1.15, U * 1.8, 7, x, y + size * 0.15, z);
    b.cyl("marble", size * 0.34, size * 0.42, size * 1.5, 6, x, y + size * 0.5, z);
    b.sphere("skyGlow", size * 0.32, x, y + size * 2.2, z, { segments: 7 });
    b.sphere("cloud", size * 0.75, x + size * 0.8, y - size * 0.4, z + size * 0.4, { sy: 0.5, segments: 6 });
    b.sphere("cloudShade", size * 0.6, x - size * 0.8, y - size * 0.5, z - size * 0.2, { sy: 0.5, segments: 6 });
  });
  // Floating crystal light-shafts / prayer spires.
  crystalShard(b, "skyGlow", null, -W * 0.38, H * 0.24, D * 0.16, U * 1.5, H * 0.1, 0.1, -0.12, 5);
  crystalShard(b, "skyGlow", null, W * 0.39, H * 0.21, D * 0.1, U * 1.3, H * 0.085, -0.1, 0.1, 5);
  for (let index = 0; index < 16; index += 1) {
    const angle = index * 2.399 * 1.3;
    const radius = W * (0.16 + ((index * 7) % 5) * 0.045);
    const y = H * (0.24 + ((index * 11) % 9) * 0.07);
    b.octa(index % 3 === 0 ? "roseGlow" : index % 2 === 0 ? "goldGlow" : "skyGlow", U * (0.9 + (index % 3) * 0.35), Math.cos(angle) * radius, y, Math.sin(angle) * radius * 0.72 + D * 0.02, { sy: 1.7, sz: 0.7 });
  }
};
