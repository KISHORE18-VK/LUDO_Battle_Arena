/* Board overlay that renders the real 3D GLB miniatures for every placed token.
 *
 * Mounted by Board as a sibling of the board SVG inside `.board-surface`, so
 * the canvas shares the board's exact square coordinate space and sits above
 * the SVG interaction hooks but below `.board-dice-layer` (z-index 3).
 *
 * Without WebGL (jsdom, very old browsers, context creation failure) this
 * renders nothing: the SVG token wrappers, halos and badges keep every
 * interaction and contract working and no placeholder art is substituted.
 * Unmounting disposes all cached GLB geometries/materials/textures. */

import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getAdaptiveDpr, isWebGLAvailable } from "../../shared/animationUtils";
import type { CoinMovementPhase, CoinMovementSequence } from "../hooks/useCoinMovement";
import { useCoinQuality } from "../hooks/useCoinQuality";
import { capDprForQuality } from "../quality/coinQuality";
import { disposeCharacterModelCache } from "../utils/characterAssetCache";
import type { CharacterCoinActor } from "./coinActor";
import CharacterCoinCanvas from "./CharacterCoinCanvas";
import "../styles/coinAnimations.css";
import type { HouseFlashEvent } from "../environment/houseActivity";
import type { HouseId } from "@/types";

export interface CharacterCoinLayerProps {
  actors: readonly CharacterCoinActor[];
  sequence?: CoinMovementSequence | null;
  phase?: CoinMovementPhase;
  /** Viewer-anchored board rotation applied consistently to actors and houses. */
  rotationDegrees?: number;
  /** The house whose turn it currently is, if any. */
  activeHouseId?: HouseId | null;
  /** Most recent capture/finish flashes, keyed by the house they target. */
  houseFlashes?: Readonly<Partial<Record<HouseId, HouseFlashEvent>>>;
}

interface CoinRenderBoundaryProps {
  onError: () => void;
  children: ReactNode;
}

interface CoinRenderBoundaryState {
  failed: boolean;
}

/** Catches unexpected renderer errors and unmounts the WebGL scene safely. */
class CoinRenderBoundary extends Component<CoinRenderBoundaryProps, CoinRenderBoundaryState> {
  state: CoinRenderBoundaryState = { failed: false };

  static getDerivedStateFromError(): CoinRenderBoundaryState {
    return { failed: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

export default function CharacterCoinLayer({
  actors,
  sequence = null,
  phase = "IDLE",
  rotationDegrees = 0,
  activeHouseId = null,
  houseFlashes,
}: CharacterCoinLayerProps) {
  const quality = useCoinQuality();
  const webglAvailable = useMemo(() => isWebGLAvailable(), []);
  const maxDpr = useMemo(
    () => capDprForQuality(getAdaptiveDpr(), quality.tier),
    [quality.tier],
  );
  const [rendererFailed, setRendererFailed] = useState(false);

  // Free every parsed GLB once the overlay leaves the board.
  useEffect(
    () => () => {
      disposeCharacterModelCache();
    },
    [],
  );

  const handleRendererFailure = useCallback(() => {
    setRendererFailed(true);
    disposeCharacterModelCache();
  }, []);

  // The 3D house environments render even when no token actor is on the board.
  const active = webglAvailable && !rendererFailed;
  if (!active) return null;

  const animating =
    phase === "MOVING" && sequence !== null && sequence.animate;
  const activeSequence = animating ? sequence : null;

  return (
    <div
      className="board-coin-layer"
      data-testid="character-coin-layer"
      data-phase={phase}
      data-animating={animating ? "true" : "false"}
      data-animated-token-id={animating ? sequence.tokenId : undefined}
      data-animated-steps={animating ? String(sequence.steps.length) : undefined}
      data-rotation-degrees={String(rotationDegrees)}
      data-quality={quality.tier}
      data-reduced-motion={quality.reducedMotion ? "true" : "false"}
      aria-hidden="true"
    >
      <CoinRenderBoundary onError={handleRendererFailure}>
        <CharacterCoinCanvas
          actors={actors}
          sequence={activeSequence}
          phase={phase}
          maxDpr={maxDpr}
          rotationDegrees={rotationDegrees}
          activeHouseId={activeHouseId}
          houseFlashes={houseFlashes}
          quality={quality}
          onContextLost={handleRendererFailure}
        />
      </CoinRenderBoundary>
    </div>
  );
}
