/* Ludo Battle Arena — cinematic deep-space starfield.

Layering, back to front (every layer is pointer-events: none):
  0  deep-space base      (gradient on this component's root)
  1  perspective canvas   (stars, redrawn each animation frame)
  2  subtle violet nebula (gradient wash over the stars)
  3  application UI       (rendered by App above this component)

Each star lives in normalised world space (x, y, z). Every frame z shrinks,
so the star projects outward from the centre and grows and brightens as it
approaches the camera. Stars that pass the camera or leave the viewport are
respawned near the centre on the far plane, so the motion never visibly resets.

Only the canvas is drawn per frame: no React state, no DOM churn, and no
allocations inside the loop (sprites are pre-rendered once). */

import * as React from "react";
import { useEffect, useRef } from "react";

const STAR_COUNT = 320;
const NEAR_Z = 0.04; // a star has reached the camera and is recycled
const SPAWN_SPREAD = 0.28; // half-width of the distant central origin region
const FOCAL_FACTOR = 0.55; // projection scale relative to the larger viewport side
const MAX_DPR = 2; // cap device pixel ratio to keep fill-rate predictable
const MAX_FRAME_SECONDS = 0.05; // clamp dt after tab switches or stalls
const EDGE_MARGIN = 16; // px beyond the viewport before a star is recycled
const CORE_SPRITE_PX = 32;
const GLOW_SPRITE_PX = 96;
const SEED = 20261229;

const REDUCED_MOTION_SPEED = 0.25;
const REDUCED_MOTION_TWINKLE = 0.5;

const BASE_GRADIENT =
  "radial-gradient(120% 80% at 50% 0%, #080817 0%, #03030a 62%)";
/* Default nebula tint (brief: subtle violet #17102A). Gradients live in
 * styles/houses.css so the tint can be animated as a registered custom property. */
const DEFAULT_NEBULA_TINT = "#17102a";

/* Star colour indices into PALETTE / the pre-rendered sprite arrays. */
const COLOR_WHITE = 0;
const COLOR_BLUE_WHITE = 1;
const COLOR_VIOLET = 2;
const PALETTE: readonly (readonly [number, number, number])[] = [
  [244, 247, 255],
  [200, 220, 255],
  [217, 200, 255],
];

interface Star {
  x: number;
  y: number;
  z: number;
  speed: number; // depth units per second
  size: number;
  bright: number;
  phase: number;
  freq: number;
  depth: number; // twinkle amplitude 0..1
  color: number;
  glow: boolean;
  px: number; // previous projected position, NaN after a respawn
  py: number;
}

/* ----------------------------- Pure helpers ------------------------------ */

/* Seeded PRNG (mulberry32): deterministic starfield layout across reloads. */
function createRng(seed: number): () => number {
  /* eslint-disable no-bitwise */
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    /* eslint-enable no-bitwise */
  };
}

function respawn(star: Star, rng: () => number): void {
  star.x = (rng() * 2 - 1) * SPAWN_SPREAD;
  star.y = (rng() * 2 - 1) * SPAWN_SPREAD;
  star.z = 1;
  star.px = Number.NaN;
  star.py = Number.NaN;
}

function createStar(rng: () => number): Star {
  const roll = rng();
  const star: Star = {
    x: 0,
    y: 0,
    z: 1,
    speed: 0.07 + rng() * 0.1,
    size: 0.6 + rng() * 0.9,
    bright: 0.55 + rng() * 0.45,
    phase: rng() * Math.PI * 2,
    freq: 0.6 + rng() * 2.4,
    depth: 0.25 + rng() * 0.45,
    color: roll < 0.7 ? COLOR_WHITE : roll < 0.92 ? COLOR_BLUE_WHITE : COLOR_VIOLET,
    glow: rng() < 0.12,
    px: Number.NaN,
    py: Number.NaN,
  };
  // A small share of stars are noticeably brighter and twinkle more strongly.
  if (rng() < 0.07) {
    star.bright = 1;
    star.depth = 0.7 + rng() * 0.25;
    star.size *= 1.4;
  }
  respawn(star, rng);
  // Spread the initial field across depth so the first frame is already full.
  star.z = 0.05 + rng() * 0.95;
  return star;
}

/* Irregular twinkle from two incommensurate sines, so stars never blink in sync. */
function twinkleOf(star: Star, time: number, amplitudeScale: number): number {
  const wave = 0.65 * Math.sin(time * star.freq + star.phase)
    + 0.35 * Math.sin(time * star.freq * 0.37 + star.phase * 1.7);
  return 1 - star.depth * amplitudeScale * (0.5 - 0.5 * wave);
}

function createSprite(
  rgb: readonly [number, number, number],
  pixels: number,
  solidStop: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = pixels;
  canvas.height = pixels;
  const g = canvas.getContext("2d");
  if (!g) return canvas;
  const [r, gr, b] = rgb;
  const mid = pixels / 2;
  const gradient = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
  gradient.addColorStop(0, `rgba(${r}, ${gr}, ${b}, 1)`);
  gradient.addColorStop(solidStop, `rgba(${r}, ${gr}, ${b}, 0.35)`);
  gradient.addColorStop(1, `rgba(${r}, ${gr}, ${b}, 0)`);
  g.fillStyle = gradient;
  g.fillRect(0, 0, pixels, pixels);
  return canvas;
}

/* ------------------------------- Component ------------------------------- */

const ROOT_STYLE: React.CSSProperties = {
  position: "fixed",
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  zIndex: -1,
  pointerEvents: "none",
  overflow: "hidden",
  background: BASE_GRADIENT,
};

const LAYER_STYLE: React.CSSProperties = {
  position: "absolute",
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  width: "100%",
  height: "100%",
  display: "block",
};

export interface StarfieldProps {
  /** CSS colour that tints the nebula wash, e.g. a focused house's primary. */
  readonly tint?: string;
}

export default function Starfield({ tint = DEFAULT_NEBULA_TINT }: StarfieldProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rng = createRng(SEED);
    const stars: Star[] = [];
    for (let i = 0; i < STAR_COUNT; i++) stars.push(createStar(rng));

    const cores = PALETTE.map((rgb) => createSprite(rgb, CORE_SPRITE_PX, 0.2));
    const glows = PALETTE.map((rgb) => createSprite(rgb, GLOW_SPRITE_PX, 0.25));

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const speedScale = calm ? REDUCED_MOTION_SPEED : 1;
    const twinkleScale = calm ? REDUCED_MOTION_TWINKLE : 1;

    const view = { width: 0, height: 0, focal: 0 };

    const resize = () => {
      const rect = root.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      view.width = rect.width || window.innerWidth;
      view.height = rect.height || window.innerHeight;
      view.focal = Math.max(view.width, view.height) * FOCAL_FACTOR;
      canvas.width = Math.round(view.width * dpr);
      canvas.height = Math.round(view.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    let time = 0;
    let last = 0;
    let rafId = 0;

    const drawStar = (star: Star, sx: number, sy: number) => {
      const k = 1 - star.z; // 0 at the far plane, approaching 1 at the camera
      const alpha = Math.min(1, star.bright * (0.18 + 0.82 * k) * twinkleOf(star, time, twinkleScale));
      const r = star.size * (0.45 + 2.0 * k);

      // Faint motion streak for foreground stars: reads as travel, not jitter.
      if (k > 0.35 && !Number.isNaN(star.px)) {
        ctx.globalAlpha = alpha * 0.28 * k;
        ctx.strokeStyle = "rgb(210, 222, 255)";
        ctx.lineWidth = Math.max(0.5, r * 0.6);
        ctx.beginPath();
        ctx.moveTo(star.px, star.py);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      }

      ctx.globalAlpha = alpha;
      ctx.drawImage(cores[star.color], sx - r * 2, sy - r * 2, r * 4, r * 4);

      if (star.glow && k > 0.5) {
        ctx.globalAlpha = alpha * 0.5;
        ctx.drawImage(glows[star.color], sx - r * 5, sy - r * 5, r * 10, r * 10);
      }
    };

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min(Math.max((now - last) / 1000, 0), MAX_FRAME_SECONDS);
      last = now;
      time += dt;

      const { width, height, focal } = view;
      const cx = width / 2;
      const cy = height / 2;
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      for (const star of stars) {
        star.z -= star.speed * speedScale * dt;
        let sx = cx + (star.x / star.z) * focal;
        let sy = cy + (star.y / star.z) * focal;
        const offscreen =
          sx < -EDGE_MARGIN || sx > width + EDGE_MARGIN ||
          sy < -EDGE_MARGIN || sy > height + EDGE_MARGIN;
        if (star.z < NEAR_Z || offscreen) {
          respawn(star, rng);
          sx = cx + (star.x / star.z) * focal;
          sy = cy + (star.y / star.z) * focal;
        }
        drawStar(star, sx, sy);
        star.px = sx;
        star.py = sy;
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    };

    const start = () => {
      if (rafId !== 0 || document.visibilityState === "hidden") return;
      last = performance.now();
      rafId = requestAnimationFrame(frame);
    };
    const stop = () => {
      if (rafId !== 0) cancelAnimationFrame(rafId);
      rafId = 0;
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") stop();
      else start();
    };

    resize();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(root);
    document.addEventListener("visibilitychange", onVisibilityChange);
    start();

    return () => {
      stop();
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      style={ROOT_STYLE}
      aria-hidden="true"
      data-testid="starfield"
    >
      <canvas ref={canvasRef} style={LAYER_STYLE} data-testid="starfield-canvas" />
      <div
        className="starfield-nebula"
        style={{ ...LAYER_STYLE, ["--nebula-tint" as string]: tint }}
        data-testid="starfield-nebula"
      />
    </div>
  );
}
