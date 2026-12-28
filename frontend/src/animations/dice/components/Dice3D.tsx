/* Public 3D dice component.
 *
 * Keeps the DOM contract used by the rest of the app and existing tests
 * (`data-testid="dice"`, `data-value`, `aria-label`, `dice dice--lg
 * dice--rolling`) while rendering a WebGL die when available. Environments
 * without WebGL (jsdom, very old browsers, failed context creation) fall back
 * to the original 2D SVG die with identical attributes and classes.
 *
 * The die is a temporary on-board effect: its WebGL canvas is only mounted
 * during the visible lifecycle phases (ROLLING .. FADING_OUT). Once the fade
 * finishes (HIDDEN) the Three.js scene is unmounted and the wrapper stays in
 * the DOM with `data-testid="dice"` for the existing contract. */

import {
  Component,
  useCallback,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Dice from "@/components/Dice";
import {
  ACTIVE_ANIMATION_PHASES,
  VISIBLE_ANIMATION_PHASES,
  type AnimationPhase,
} from "../../shared/animationConstants";
import { getAdaptiveDpr, isWebGLAvailable } from "../../shared/animationUtils";
import {
  DICE_TIMING,
  type DiceRollSequence,
} from "../constants/diceConfig";
import { isValidDiceValue } from "../utils/diceOrientation";
import { normalizeDegrees } from "@/features/game/board/boardOrientation";
import DiceCanvas from "./DiceCanvas";
import "../styles/dice.css";

export interface Dice3DProps {
  /** Authoritative face value (or null before any roll). */
  value: number | null;
  phase: AnimationPhase;
  sequence: DiceRollSequence | null;
  size?: "md" | "lg";
  /** True while the dice should advertise the existing rolling state. */
  rolling?: boolean;
  label?: string;
  /** Viewer-anchored rotation around the board centre (clockwise degrees). */
  rotationDegrees?: number;
  /** Called when the WebGL context is lost or the scene fails to render. */
  onContextLost?: () => void;
}

interface DiceRenderBoundaryProps {
  fallback: ReactNode;
  onError: () => void;
  children: ReactNode;
}

interface DiceRenderBoundaryState {
  failed: boolean;
}

/** Catches unexpected renderer errors and swaps to a safe placeholder. */
class DiceRenderBoundary extends Component<
  DiceRenderBoundaryProps,
  DiceRenderBoundaryState
> {
  state: DiceRenderBoundaryState = { failed: false };

  static getDerivedStateFromError(): DiceRenderBoundaryState {
    return { failed: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export default function Dice3D({
  value,
  phase,
  sequence,
  size = "lg",
  rolling = false,
  label,
  rotationDegrees = 0,
  onContextLost,
}: Dice3DProps) {
  const rotation = normalizeDegrees(rotationDegrees);
  const webglAvailable = useMemo(() => isWebGLAvailable(), []);
  const maxDpr = useMemo(() => getAdaptiveDpr(), []);
  const [rendererFailed, setRendererFailed] = useState(false);

  const active = ACTIVE_ANIMATION_PHASES.includes(phase);
  const visible = VISIBLE_ANIMATION_PHASES.includes(phase);
  const visibleFace =
    value ?? (visible && sequence ? sequence.value : null);
  const ariaLabel =
    label ?? (visibleFace ? `Die showing ${visibleFace}` : "Die not rolled");
  const fallback = !webglAvailable || rendererFailed;
  const fadeStyle =
    phase === "FADING_OUT"
      ? ({ "--dice-fade-ms": `${DICE_TIMING.fadeOutMs}ms` } as CSSProperties)
      : undefined;

  const handleRendererFailure = useCallback(() => {
    setRendererFailed(true);
    onContextLost?.();
  }, [onContextLost]);

  if (fallback) {
    return (
      <div
        className="dice-fallback-layer"
        data-phase={phase}
        data-renderer={rendererFailed ? "fallback-error" : "fallback"}
        data-rotation-degrees={String(rotation)}
        style={fadeStyle}
      >
        <Dice
          value={visibleFace}
          rolling={rolling || active}
          size={size}
          label={ariaLabel}
        />
      </div>
    );
  }

  const classes = [
    "dice",
    `dice--${size}`,
    "dice--3d",
    rolling || active ? "dice--rolling" : "",
    phase === "FADING_OUT" ? "dice--fading-out" : "",
    !visible ? "dice--hidden" : "",
    phase === "ERROR" ? "dice--error" : "",
  ]
    .filter(Boolean)
    .join(" ");

  // Unmount the WebGL scene completely while hidden/idle/error. This stops
  // all GPU work and disposes Three.js resources; the next roll mounts a
  // fresh scene and reuses the same deterministic trajectory pipeline.
  const renderCanvas =
    visible && sequence !== null && isValidDiceValue(sequence.value);

  return (
    <div
      className={classes}
      data-testid="dice"
      data-value={value ?? ""}
      data-phase={phase}
      data-renderer="webgl"
      data-rotation-degrees={String(rotation)}
      aria-label={ariaLabel}
      role="img"
      style={fadeStyle}
    >
      {renderCanvas && (
        <DiceRenderBoundary
          fallback={<span className="dice__fallback" aria-hidden="true">?</span>}
          onError={handleRendererFailure}
        >
          <DiceCanvas
            phase={phase}
            sequence={sequence}
            value={isValidDiceValue(visibleFace) ? visibleFace : null}
            maxDpr={maxDpr}
            rotationDegrees={rotation}
            onContextLost={handleRendererFailure}
          />
        </DiceRenderBoundary>
      )}
      {phase === "ERROR" && (
        <span className="dice__error-badge" aria-hidden="true">
          !
        </span>
      )}
    </div>
  );
}
