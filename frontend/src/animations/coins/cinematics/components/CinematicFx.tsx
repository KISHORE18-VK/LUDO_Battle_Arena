/* Extra visual beats for the cinematics: a capture impact burst (shockwave
 * rings, white flash, shattering victim coin) and a victory accent (rotating
 * rune ring, light bloom, sheen across the house name).
 *
 * Pure CSS motion driven by the existing `--cine-duration` timing, so the
 * beats stay in sync with the choreography. Hidden in reduced-motion layers
 * via the `.cinematic-layer--reduced` class. Presentation only. */

import type { CSSProperties } from "react";
import { seededFraction } from "../../../shared/animationUtils";
import type { HouseCinematicIdentity } from "../houseCinematicIdentity";
import "../styles/cinematicsFx.css";

const SHARD_COUNT = 10;
const SHARD_SHAPES = ["a", "b", "c", "d"] as const;
/* Star glyphs render in every system font; runic glyphs are often blank. */
const RUNES = ["✦", "✧", "✶", "✧", "✦", "✧", "✶", "✧", "✦", "✧", "✶", "✧"] as const;

export interface CaptureImpactFxProps {
  readonly eventSeq: number;
  readonly victimHouse: HouseCinematicIdentity;
  readonly friendly: boolean;
}

/** Impact burst centred on the victim coin, timed to the strike. */
export function CaptureImpactFx({ eventSeq, friendly }: CaptureImpactFxProps) {
  const shards = Array.from({ length: SHARD_COUNT }, (_, index) => {
    const salt = Math.imul(eventSeq | 0, 131) + index * 977;
    const angle = (index / SHARD_COUNT) * Math.PI * 2 + (seededFraction(salt, 3) - 0.5) * 0.6;
    const reach = friendly ? 9 : 14 + seededFraction(salt, 7) * 12;
    const dx = Math.cos(angle) * reach;
    const dy = Math.sin(angle) * reach + 4;
    return {
      key: index,
      shape: SHARD_SHAPES[index % SHARD_SHAPES.length],
      style: {
        "--shard-dx": `${dx.toFixed(2)}cqi`,
        "--shard-dy": `${dy.toFixed(2)}cqi`,
        "--shard-rot": `${Math.round((seededFraction(salt, 13) - 0.5) * 560)}deg`,
        "--shard-size": `${(6 + seededFraction(salt, 17) * 7).toFixed(1)}px`,
      } as CSSProperties,
    };
  });

  return (
    <div className="cine-impact-fx" data-testid="cinematic-impact-fx" aria-hidden="true">
      <span className="cine-impact-fx__flash" />
      <span className="cine-impact-fx__ring" />
      <span className="cine-impact-fx__ring cine-impact-fx__ring--late" />
      {shards.map((shard) => (
        <i
          key={shard.key}
          className={`cine-shard cine-shard--${shard.shape}`}
          style={shard.style}
        />
      ))}
    </div>
  );
}

export interface VictoryAccentFxProps {
  readonly house: HouseCinematicIdentity;
  readonly eventSeq: number;
}

/** Light bloom, rotating rune ring and a sheen across the house name. */
export function VictoryAccentFx({ house }: VictoryAccentFxProps) {
  return (
    <div className="cine-victory-accent" data-testid="cinematic-victory-accent" aria-hidden="true">
      <span className="cine-victory-bloom" />
      <div className="cine-rune-ring" data-house={house.houseId}>
        {RUNES.map((glyph, index) => (
          <span
            key={index}
            className="cine-rune"
            style={{ "--rune-angle": `${index * 30}deg` } as CSSProperties}
          >
            {glyph}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Sheen overlay placed inside the house-name heading. */
export function HeadingSheen() {
  return <span className="cine-heading-sheen" aria-hidden="true" />;
}
