import type { TokenState } from "@/types";
import type { TokenPositionKind } from "@/features/game/board/tokenPosition";

/**
 * One rendered board token handed to the 3D coin overlay. `x`/`y` are the
 * exact board-SVG anchors used by the token's `<g>` (including stack offsets),
 * so 3D miniatures stand on the same cells as the SVG interaction hooks.
 */
export interface CharacterCoinActor {
  readonly tokenId: string;
  readonly teamId: string;
  readonly houseIndex: number;
  readonly houseName: string;
  readonly colourHex: string;
  readonly tokenIndex: number;
  readonly tokenState: TokenState;
  readonly kind: TokenPositionKind;
  readonly x: number;
  readonly y: number;
  /** Dynamic display scale returned by the token layout calculator (1.0 = full size). */
  readonly scale: number;
  readonly movable: boolean;
  readonly selected: boolean;
  readonly moved: boolean;
  readonly captured: boolean;
  readonly finished: boolean;
}
