/* Ludo Battle Arena — animated deep-space starfield.

Three independently drifting star layers with individual twinkling.
Foundation: pure #050512 deep space black. No colored glows.
Movement: continuous diagonal drift via duplicated tracks.
Twinkling: per-star opacity and color via inline styles.

Never touches React gameplay state — zero re-renders per frame.
Pauses when tab hidden. Respects prefers-reduced-motion.
Pointer-events: none, z-index: 0 — sits behind all UI.
Uses inline styles only (no CSS custom properties). */

import * as React from "react";
import { useEffect, useRef } from "react";

function createRNG(seed: number) {
  return () => {
    /* eslint-disable no-bitwise */
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    /* eslint-enable no-bitwise */
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

interface StarLayerDef {
  count: number;
  seed: number;
  minSize: number;
  maxSize: number;
  opacity: number;
  color: "white" | "violet" | "blue-white";
}

const LAYERS: readonly StarLayerDef[] = [
  { count: 100, seed: 4101, minSize: 3, maxSize: 6, opacity: 0.6, color: "white" },
  { count: 60, seed: 5202, minSize: 4, maxSize: 8, opacity: 0.7, color: "violet" },
  { count: 20, seed: 6303, minSize: 6, maxSize: 12, opacity: 0.8, color: "blue-white" },
];

/* ---------------------------------- Component -------------------------------- */

export default function Starfield(): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);

  // Pause when tab is hidden — imperative, zero re-renders per frame
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onChange = () => {
      el.classList.toggle("starfield--paused", document.visibilityState === "hidden");
    };
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  // Generate stars for a layer using the seeded RNG
  const generateLayerStars = (def: StarLayerDef) => {
    const rng = createRNG(def.seed);
    const stars: { size: number; x: number; y: number }[] = [];
    for (let i = 0; i < def.count; i++) {
      const size = randRange(rng, def.minSize, def.maxSize);
      const x = randRange(rng, 0, 100);
      const y = randRange(rng, 0, 100);
      stars.push({ size, x, y });
    }
    return stars;
  };

  const LAYER_STARS = LAYERS.map(generateLayerStars);

  const DRIFT_DURATIONS: readonly string[] = ["180s", "90s", "45s"];

  return (
    <div
      ref={containerRef}
      className="starfield"
      aria-hidden="true"
      data-testid="starfield"
    >
      <div className="starfield__base" />
      {LAYER_STARS.map((stars, layerIndex) => (
        <div className="starfield__layer">
          <div
            className="starfield__track"
            style={{ animationDuration: DRIFT_DURATIONS[layerIndex] }}
          >
            {stars.map((star, starIndex) => (
              <React.Fragment key={`s-${layerIndex}-${starIndex}`}>
                <div
                  className="starfield__star"
                  style={{
                    width: `${star.size}px`,
                    height: `${star.size}px`,
                    left: `${star.x}%`,
                    top: `${star.y}%`,
                    opacity: LAYERS[layerIndex].opacity,
                    backgroundColor: LAYERS[layerIndex].color,
                  }}
                />
              </React.Fragment>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}