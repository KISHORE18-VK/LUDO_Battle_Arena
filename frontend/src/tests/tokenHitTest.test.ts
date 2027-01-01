import { describe, expect, it } from "vitest";
import {
  TOKEN_HIT_RADIUS,
  resolveTokenAtPoint,
  type TokenHitTarget,
} from "@/features/game/board/tokenHitTest";

const target = (patch: Partial<TokenHitTarget> & Pick<TokenHitTarget, "tokenId" | "x" | "y">): TokenHitTarget => ({
  teamId: "team_1",
  tokenIndex: 0,
  scale: 1,
  ...patch,
});

describe("resolveTokenAtPoint", () => {
  it("picks the nearest anchor when enlarged tap targets overlap on extra lane cells", () => {
    // The two inserted home-lane extra anchors are 17.4 board units apart,
    // closer than the enlarged tap radius, so both tap circles overlap.
    const first = target({ tokenId: "team_1:token:0", tokenIndex: 0, x: 67.49, y: 300, scale: 0.58 });
    const second = target({ tokenId: "team_1:token:1", tokenIndex: 1, x: 50.09, y: 300, scale: 0.58 });
    expect(resolveTokenAtPoint([first, second], { x: 66.5, y: 301 })).toBe(first);
    expect(resolveTokenAtPoint([first, second], { x: 51, y: 299 })).toBe(second);
  });

  it("returns the nearest coin regardless of DOM order and rejects far pointers", () => {
    const earlier = target({ tokenId: "team_1:token:0", x: 100, y: 100 });
    const later = target({ tokenId: "team_1:token:1", x: 110, y: 100 });
    expect(resolveTokenAtPoint([earlier, later], { x: 108, y: 101 })).toBe(later);
    expect(resolveTokenAtPoint([earlier, later], { x: 100, y: 100 + TOKEN_HIT_RADIUS + 5 })).toBeNull();
    expect(resolveTokenAtPoint([], { x: 100, y: 100 })).toBeNull();
  });

  it("ignores anchors with non-finite coordinates", () => {
    const broken = target({ tokenId: "team_1:token:0", x: Number.NaN, y: 100 });
    const valid = target({ tokenId: "team_1:token:1", x: 200, y: 200 });
    expect(resolveTokenAtPoint([broken, valid], { x: 200, y: 200 })).toBe(valid);
  });
});
