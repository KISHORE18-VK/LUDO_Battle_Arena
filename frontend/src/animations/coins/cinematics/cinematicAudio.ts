/* Optional synthesized cinematic sound (WebAudio only, zero assets).
 *
 * Never blocks the game: all calls are fire-and-forget and silently no-op in
 * environments without WebAudio (SSR, jsdom, blocked autoplay). Mute preference
 * is persisted locally; the overlay also exposes a mute toggle. */

import type { HouseId } from "@/types";
import type { CharacterRole } from "../characterRegistry";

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

interface ActiveVoice {
  readonly oscillator: OscillatorNode;
  readonly gain: GainNode;
}

const activeVoices = new Set<ActiveVoice>();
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

/** House root note (Hz) + character interval offsets, all original motifs. */
const HOUSE_ROOT: Record<HouseId, number> = {
  VALKYRIE: 392.0,
  DRAKONIS: 220.0,
  NORTHWOLF: 261.63,
  ELDERGROVE: 329.63,
  ARCANUM: 440.0,
  IRONCLAD: 174.61,
};

const ROLE_NOTES: Record<CharacterRole, readonly number[]> = {
  fighter: [1, 1.5, 1.335],
  wise: [1, 1.189, 1.498, 1.782],
  ruler: [1, 1.25, 1.5, 2],
  healer: [1, 1.122, 1.335, 1.682],
};

interface Tone {
  readonly freq: number;
  readonly at: number;
  readonly duration: number;
  readonly type: OscillatorType;
  readonly volume: number;
  readonly slideTo?: number;
}

function scheduleTone(context: AudioContext, tone: Tone): void {
  try {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = tone.type;
    const start = context.currentTime + tone.at;
    oscillator.frequency.setValueAtTime(tone.freq, start);
    if (tone.slideTo) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(20, tone.slideTo),
        start + tone.duration,
      );
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(tone.volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);
    oscillator.connect(gain).connect(context.destination);
    const voice: ActiveVoice = { oscillator, gain };
    activeVoices.add(voice);
    oscillator.onended = () => {
      activeVoices.delete(voice);
      try {
        oscillator.disconnect();
        gain.disconnect();
      } catch {
        // already disconnected
      }
    };
    oscillator.start(start);
    oscillator.stop(start + tone.duration + 0.02);
  } catch {
    // Audio is strictly optional.
  }
}

/** Stop every scheduled voice immediately (skip / unmount / mute). */
export function stopCinematicAudio(): void {
  for (const voice of Array.from(activeVoices)) {
    try {
      voice.gain.gain.cancelScheduledValues(0);
      voice.gain.gain.setValueAtTime(0.0001, sharedContext?.currentTime ?? 0);
      voice.oscillator.stop();
    } catch {
      // already stopped
    }
    activeVoices.delete(voice);
  }
}

export function playCaptureCue(
  houseId: HouseId,
  role: CharacterRole,
  options: { friendly?: boolean; muted?: boolean } = {},
): void {
  if (options.muted || readCinematicMuted()) return;
  const context = getContext();
  if (!context) return;
  const root = HOUSE_ROOT[houseId] ?? HOUSE_ROOT.VALKYRIE;
  const intervals = ROLE_NOTES[role] ?? ROLE_NOTES.fighter;
  if (options.friendly) {
    // Low, reproachful two-note rebuke rather than a triumphant hit.
    scheduleTone(context, {
      freq: root * 0.75,
      at: 0,
      duration: 0.22,
      type: "triangle",
      volume: 0.05,
      slideTo: root * 0.6,
    });
    scheduleTone(context, {
      freq: root * 0.56,
      at: 0.16,
      duration: 0.28,
      type: "triangle",
      volume: 0.04,
    });
    return;
  }
  intervals.forEach((ratio, index) => {
    scheduleTone(context, {
      freq: root * ratio,
      at: index * 0.055,
      duration: index === intervals.length - 1 ? 0.32 : 0.14,
      type: role === "fighter" || role === "ruler" ? "sawtooth" : "triangle",
      volume: 0.045,
      ...(index === intervals.length - 1
        ? { slideTo: root * ratio * 0.84 }
        : {}),
    });
  });
  // Soft impact thump timed to the finisher.
  scheduleTone(context, {
    freq: 96,
    at: 0.28,
    duration: 0.18,
    type: "sine",
    volume: 0.06,
    slideTo: 46,
  });
}

export function playVictoryCue(houseId: HouseId, muted = false): void {
  if (muted || readCinematicMuted()) return;
  const context = getContext();
  if (!context) return;
  const root = HOUSE_ROOT[houseId] ?? HOUSE_ROOT.VALKYRIE;
  // House-flavoured fanfare built from four-note role stack.
  const pattern = [1, 1.25, 1.5, 2, 1.5, 2.5];
  pattern.forEach((ratio, index) => {
    scheduleTone(context, {
      freq: root * ratio,
      at: index * 0.13,
      duration: index === pattern.length - 1 ? 0.6 : 0.22,
      type: houseId === "IRONCLAD" || houseId === "DRAKONIS" ? "sawtooth" : "triangle",
      volume: 0.04,
    });
  });
  scheduleTone(context, {
    freq: root * 0.5,
    at: 0.52,
    duration: 0.55,
    type: "sine",
    volume: 0.055,
  });
}
