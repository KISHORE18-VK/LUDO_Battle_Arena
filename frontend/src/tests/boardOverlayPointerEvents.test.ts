/* Regression guard: the WebGL overlay canvases cover the whole board, so
 * their React Three Fiber wrapper divs must stay click-through or they swallow
 * pointer clicks aimed at the SVG coins and on-board controls. */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readSource = (path: string) =>
  readFileSync(resolve(process.cwd(), path), "utf8").replace(/\s+/g, " ");

describe("board 3D overlay pointer-through CSS", () => {
  it("forces the coin canvas wrapper descendants to ignore pointer events", () => {
    const css = readSource("src/animations/coins/styles/coinAnimations.css");
    expect(css).toMatch(/\.board-coin-layer \* \{[^}]*pointer-events: none !important;/);
  });

  it("forces the dice canvas wrapper descendants to ignore pointer events", () => {
    const css = readSource("src/animations/dice/styles/dice.css");
    expect(css).toMatch(/\.board-dice-layer \* \{[^}]*pointer-events: none !important;/);
  });
});
