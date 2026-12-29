/* Cinematic sound: house-tuned synthesis for captures and victories.
 *
 * Plans are built as pure data in `cinematicSoundPlans.ts` and scheduled by
 * `cinematicSynth.ts` (WebAudio, zero assets). Never blocks the game: every
 * call is fire-and-forget and silently no-ops without WebAudio (SSR, jsdom,
 * blocked autoplay). The mute preference is persisted locally. */

import type { HouseId } from "@/types";
import type { CharacterRole } from "../characterRegistry";
import {
  captureSoundPlan,
  victorySoundPlan,
} from "./cinematicSoundPlans";
import { schedulePlan, stopAllSources } from "./cinematicSynth";

export const CINEMATIC_MUTE_STORAGE_KEY = "ludo-battle-arena.cinematics.muted.v1";

export function readCinematicMuted(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    return localStorage.getItem(CINEMATIC_MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function writeCinematicMuted(muted: boolean): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(CINEMATIC_MUTE_STORAGE_KEY, muted ? "true" : "false");
  } catch {
    // Storage can be unavailable in private mode; sound preference is best-effort.
  }
}

type AudioContextCtor = new () => AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const candidate =
    (window as typeof window & { AudioContext?: AudioContextCtor }).AudioContext ??
    (window as typeof window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  return typeof candidate === "function" ? candidate : null;
}

let sharedContext: AudioContext | null = null;

function getContext(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    if (!sharedContext || sharedContext.state === "closed") {
      sharedContext = new Ctor();
    }
    if (sharedContext.state === "suspended") {
      void sharedContext.resume().catch(() => undefined);
    }
    return sharedContext;
  } catch {
    return null;
  }
}

/** Stop every scheduled voice immediately (skip / unmount / mute). */
export function stopCinematicAudio(): void {
  stopAllSources();
}

export interface CaptureCueOptions {
  readonly friendly?: boolean;
  readonly muted?: boolean;
  /** Victim house tunes the jail clamp; defaults to the attacker's house. */
  readonly victimHouseId?: HouseId;
}

export function playCaptureCue(
  houseId: HouseId,
  role: CharacterRole,
  options: CaptureCueOptions = {},
): void {
  if (options.muted || readCinematicMuted()) return;
  const context = getContext();
  if (!context) return;
  schedulePlan(
    context,
    captureSoundPlan({
      houseId,
      victimHouseId: options.victimHouseId ?? houseId,
      role,
      friendly: options.friendly === true,
    }),
  );
}

export function playVictoryCue(
  houseId: HouseId,
  muted = false,
  tier: "champion" | "podium" = "champion",
): void {
  if (muted || readCinematicMuted()) return;
  const context = getContext();
  if (!context) return;
  schedulePlan(context, victorySoundPlan(houseId, tier));
}
