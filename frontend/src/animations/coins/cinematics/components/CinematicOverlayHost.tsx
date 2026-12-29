/* Mount point rendered inside `.board-surface` by GameScreen.
 *
 * Owns the camera-shake handshake with the board layers, optional synthesized
 * audio cues, Escape-to-skip and the screen-reader live announcement. The
 * overlay is absolutely positioned and click-through except for its controls,
 * so it never shifts layout or blocks gameplay. */

import { useEffect, useMemo, useRef } from "react";
import { prefersReducedMotion } from "../../../shared/animationUtils";
import type { CinematicDescriptor } from "../cinematicTypes";
import { cinematicDurationMs } from "../cinematicTypes";
import { playCaptureCue, playVictoryCue, stopCinematicAudio } from "../cinematicAudio";
import CaptureCinematicOverlay from "./CaptureCinematicOverlay";
import VictoryCinematicOverlay from "./VictoryCinematicOverlay";
import "../styles/cinematics.css";

export interface CinematicOverlayHostProps {
  readonly current: CinematicDescriptor | null;
  readonly reducedMotion?: boolean;
  readonly muted: boolean;
  readonly onToggleMuted: () => void;
  readonly onSkip: () => void;
  /** Viewer-anchored board rotation for board-space staging anchors. */
  readonly rotationDegrees?: number;
}

function liveAnnouncement(descriptor: CinematicDescriptor | null): string {
  if (!descriptor) return "";
  if (descriptor.kind === "capture") {
    const prefix = descriptor.friendly
      ? "Friendly fire!"
      : "Capture!";
    return `${prefix} ${descriptor.line.speaker.displayName}, ${descriptor.line.speaker.houseName} ${descriptor.line.speaker.roleLabel}: ${descriptor.line.text}`;
  }
  const place = descriptor.place === 1 ? "First place" : `${descriptor.place} place`;
  const roles = descriptor.roles
    .map((entry) => `${entry.character.displayName}: ${entry.line.text}`)
    .join(" ");
  return `${place} victory for ${descriptor.house.name}. ${descriptor.declaration.text}${roles ? ` ${roles}` : ""}`;
}

export default function CinematicOverlayHost({
  current,
  reducedMotion: reducedMotionOverride,
  muted,
  onToggleMuted,
  onSkip,
  rotationDegrees = 0,
}: CinematicOverlayHostProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const currentRef = useRef<CinematicDescriptor | null>(current);
  const mutedRef = useRef(muted);
  currentRef.current = current;
  mutedRef.current = muted;

  const systemReduced = useMemo(
    () => (reducedMotionOverride === undefined ? prefersReducedMotion() : false),
    [reducedMotionOverride],
  );
  const reducedMotion = reducedMotionOverride ?? systemReduced;
  const currentKey = current?.key ?? null;

  // Audio cue once per descriptor key. Toggling mute never restarts the cue.
  useEffect(() => {
    if (!currentKey) return undefined;
    const descriptor = currentRef.current;
    if (!descriptor || mutedRef.current) return undefined;
    if (descriptor.kind === "capture") {
      playCaptureCue(descriptor.house.houseId, descriptor.capturer.role, {
        friendly: descriptor.friendly,
        muted: mutedRef.current,
        victimHouseId: descriptor.victimHouse.houseId,
      });
    } else {
      playVictoryCue(descriptor.house.houseId, mutedRef.current, descriptor.tier);
    }
    return () => {
      stopCinematicAudio();
    };
  }, [currentKey]);

  // Camera shake on the board layers (not on the overlay controls).
  useEffect(() => {
    const host = hostRef.current;
    const surface = host?.closest(".board-surface") as HTMLElement | null;
    const descriptor = currentRef.current;
    if (!surface) return undefined;
    delete surface.dataset.cinematicKind;
    delete surface.dataset.cinematicShake;
    surface.style.removeProperty("--cine-hit-delay");
    if (!descriptor) return undefined;

    surface.dataset.cinematicKind = descriptor.kind;
    if (!reducedMotion) {
      const duration = cinematicDurationMs(descriptor, reducedMotion);
      const hitFraction = descriptor.kind === "capture" ? 0.38 : 0.08;
      surface.style.setProperty(
        "--cine-hit-delay",
        `${Math.round(duration * hitFraction)}ms`,
      );
      // Force a reflow so consecutive cinematics restart the shake keyframes.
      void surface.offsetWidth;
      surface.dataset.cinematicShake =
        descriptor.kind === "capture" ? "capture" : "victory";
    }
    return () => {
      delete surface.dataset.cinematicKind;
      delete surface.dataset.cinematicShake;
      surface.style.removeProperty("--cine-hit-delay");
    };
  }, [currentKey, reducedMotion]);

  // Escape dismisses the current beat (and advances the queue) without
  // interfering with dialogs unless they already handled the key.
  useEffect(() => {
    if (!currentKey) return undefined;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        onSkip();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [currentKey, onSkip]);

  // Unmount cleanup: stop any ringing cue.
  useEffect(() => () => stopCinematicAudio(), []);

  const liveText = useMemo(() => liveAnnouncement(current), [current]);

  return (
    <div
      className="cinematic-host"
      ref={hostRef}
      data-testid="cinematic-host"
      data-rotation-degrees={String(rotationDegrees)}
    >
      <div
        className="cinematic-sr"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="cinematic-live"
      >
        {liveText}
      </div>
      {current ? (
        current.kind === "capture" ? (
          <CaptureCinematicOverlay
            key={current.key}
            descriptor={current}
            reducedMotion={reducedMotion}
            muted={muted}
            onToggleMuted={onToggleMuted}
            onSkip={onSkip}
            rotationDegrees={rotationDegrees}
          />
        ) : (
          <VictoryCinematicOverlay
            key={current.key}
            descriptor={current}
            reducedMotion={reducedMotion}
            muted={muted}
            onToggleMuted={onToggleMuted}
            onSkip={onSkip}
          />
        )
      ) : null}
    </div>
  );
}
