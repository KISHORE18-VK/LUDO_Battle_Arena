/* Public 3D dice component.
 *
 * Keeps the DOM contract used by the rest of the app and existing tests
 * (`data-testid="dice"`, `data-value`, `aria-label`, `dice dice--lg
 * dice--rolling`) while rendering a WebGL die when available. Environments
 * without WebGL (jsdom, very old browsers, failed context creation) fall back
 * to the original 2D SVG die with identical attributes and classes. */

import {
  Component,
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import Dice from "@/components/Dice";
import {
  ACTIVE_ANIMATION_PHASES,
  type AnimationPhase,
} from "../../shared/animationConstants";
import { getAdaptiveDpr, isWebGLAvailable } from "../../shared/animationUtils";
import type { DiceRollSequence } from "../constants/diceConfig";
import { isValidDiceValue } from "../utils/diceOrientation";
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
  onContextLost,
}: Dice3DProps) {
  const webglAvailable = useMemo(() => isWebGLAvailable(), []);
  const maxDpr = useMemo(() => getAdaptiveDpr(), []);
  const [rendererFailed, setRendererFailed] = useState(false);

  const active = ACTIVE_ANIMATION_PHASES.includes(phase);
  const ariaLabel = label ?? (value ? `Die showing ${value}` : "Die not rolled");
  const fallback = !webglAvailable || rendererFailed;

  const handleRendererFailure = useCallback(() => {
    setRendererFailed(true);
    onContextLost?.();
  }, [onContextLost]);

  if (fallback) {
    return (
      <Dice
        value={value}
        rolling={rolling || active}
        size={size}
        label={ariaLabel}
      />
    );
  }

  const classes = [
    "dice",
    `dice--${size}`,
    "dice--3d",
    rolling || active ? "dice--rolling" : "",
    phase === "ERROR" ? "dice--error" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={classes}
      data-testid="dice"
      data-value={value ?? ""}
      data-phase={phase}
      data-renderer="webgl"
      aria-label={ariaLabel}
      role="img"
    >
      <DiceRenderBoundary
        fallback={<span className="dice__fallback" aria-hidden="true">?</span>}
        onError={handleRendererFailure}
      >
        <DiceCanvas
          phase={phase}
          sequence={sequence}
          value={isValidDiceValue(value) ? value : null}
          maxDpr={maxDpr}
          onContextLost={handleRendererFailure}
        />
      </DiceRenderBoundary>
      {phase === "ERROR" && (
        <span className="dice__error-badge" aria-hidden="true">
          !
        </span>
      )}
    </div>
  );
}
