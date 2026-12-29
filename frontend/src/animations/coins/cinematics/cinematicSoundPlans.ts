/* Pure sound-design plans for capture and victory cinematics.
 *
 * A plan is a timed list of synth events (tone / noise / bell) derived from a
 * house sound profile (tuning scale, timbre, signature stinger) and the role
 * motif. Plans are plain data: no WebAudio here, so the timeline is unit
 * testable and `cinematicSynth.ts` only schedules what the plan describes.
 * Presentation only; nothing here touches game state. */

import type { HouseId } from "@/types";
import type { CharacterRole } from "../characterRegistry";

export type ToneWave = "sine" | "triangle" | "sawtooth" | "square";
export type NoiseFilter = "lowpass" | "bandpass" | "highpass";
export type SignatureStinger =
  | "wings"
  | "thunder"
  | "howl"
  | "pollen"
  | "portal"
  | "anvil";

export interface ToneEvent {
  readonly kind: "tone";
  readonly at: number;
  readonly freq: number;
  readonly slideTo?: number;
  readonly duration: number;
  readonly wave: ToneWave;
  readonly volume: number;
  readonly attack?: number;
  readonly vibratoHz?: number;
  readonly vibratoDepth?: number;
}

export interface NoiseEvent {
  readonly kind: "noise";
  readonly at: number;
  readonly freq: number;
  readonly sweepTo?: number;
  readonly duration: number;
  readonly filter: NoiseFilter;
  readonly q?: number;
  readonly volume: number;
}

/** Inharmonic struck-metal chime: partials are added by the synth layer. */
export interface BellEvent {
  readonly kind: "bell";
  readonly at: number;
  readonly freq: number;
  readonly duration: number;
  readonly volume: number;
}

export type SoundEvent = ToneEvent | NoiseEvent | BellEvent;

export interface HouseSoundProfile {
  readonly root: number;
  /** Frequency ratios of the house tuning, ascending from 1 to the octave. */
  readonly scale: readonly number[];
  readonly lead: ToneWave;
  readonly pad: ToneWave;
  readonly signature: SignatureStinger;
}

export const HOUSE_SOUND_PROFILES: Readonly<Record<HouseId, HouseSoundProfile>> = {
  VALKYRIE: { root: 392, scale: [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2], lead: "triangle", pad: "sine", signature: "wings" },
  DRAKONIS: { root: 220, scale: [1, 9 / 8, 3 / 2, 5 / 3, 2], lead: "sawtooth", pad: "triangle", signature: "thunder" },
  NORTHWOLF: { root: 261.63, scale: [1, 6 / 5, 4 / 3, 3 / 2, 9 / 5, 2], lead: "sine", pad: "triangle", signature: "howl" },
  ELDERGROVE: { root: 329.63, scale: [1, 1.122, 1.335, 1.5, 1.682, 2], lead: "triangle", pad: "sine", signature: "pollen" },
  ARCANUM: { root: 440, scale: [1, 9 / 8, 1.414, 3 / 2, 15 / 8, 2], lead: "sine", pad: "triangle", signature: "portal" },
  IRONCLAD: { root: 174.61, scale: [1, 9 / 8, 5 / 4, 3 / 2, 15 / 8, 2], lead: "sawtooth", pad: "triangle", signature: "anvil" },
};

/** Role motif as scale-degree indices (octave wraps automatically). */
const ROLE_MOTIFS: Readonly<Record<CharacterRole, readonly number[]>> = {
  fighter: [0, 2, 4],
  wise: [0, 2, 3, 5],
  ruler: [0, 2, 4, 5],
  healer: [0, 1, 3, 4],
};

export function profileFor(houseId: HouseId): HouseSoundProfile {
  return HOUSE_SOUND_PROFILES[houseId] ?? HOUSE_SOUND_PROFILES.VALKYRIE;
}

/** Frequency of scale degree `index` in a house tuning (wraps into octaves). */
export function degreeFreq(profile: HouseSoundProfile, index: number): number {
  const size = profile.scale.length;
  const octave = Math.floor(index / size);
  const step = ((index % size) + size) % size;
  return profile.root * (profile.scale[step] ?? 1) * 2 ** octave;
}

export function soundPlanEnd(events: readonly SoundEvent[]): number {
  return events.reduce((end, event) => Math.max(end, event.at + event.duration), 0);
}

/* ------------------------------ event helpers ----------------------------- */

const tone = (
  at: number,
  freq: number,
  duration: number,
  wave: ToneWave,
  volume: number,
  extra: Partial<ToneEvent> = {},
): ToneEvent => ({ kind: "tone", at, freq, duration, wave, volume, ...extra });

const noise = (
  at: number,
  freq: number,
  duration: number,
  filter: NoiseFilter,
  volume: number,
  extra: Partial<NoiseEvent> = {},
): NoiseEvent => ({ kind: "noise", at, freq, duration, filter, volume, ...extra });

const bell = (at: number, freq: number, duration: number, volume: number): BellEvent => ({
  kind: "bell",
  at,
  freq,
  duration,
  volume,
});

/* ------------------------------ capture plan ------------------------------ */

export interface CaptureSoundInput {
  readonly houseId: HouseId;
  readonly victimHouseId: HouseId;
  readonly role: CharacterRole;
  readonly friendly: boolean;
}

/** Wind-up, role motif, role impact, house stinger and jail clamp (~1.4s). */
export function captureSoundPlan(input: CaptureSoundInput): SoundEvent[] {
  const profile = profileFor(input.houseId);
  if (input.friendly) return friendlyPlan(profile);
  const victim = profileFor(input.victimHouseId);
  const events: SoundEvent[] = [
    // House-coloured whoosh rising into the strike.
    noise(0, 400, 0.32, "bandpass", 0.05, { sweepTo: 2400, q: 1.2 }),
  ];
  ROLE_MOTIFS[input.role].forEach((index, step) => {
    events.push(
      tone(0.06 + step * 0.05, degreeFreq(profile, index), 0.14, profile.lead, 0.04),
    );
  });
  events.push(...roleImpact(input.role, profile));
  events.push(...signatureStinger(profile.signature, profile));
  // Chains tighten on the victim's house tuning.
  events.push(
    noise(0.62, 4500, 0.05, "bandpass", 0.05),
    noise(0.72, 4500, 0.05, "bandpass", 0.05),
    bell(0.64, victim.root * 4, 0.35, 0.025),
  );
  return events;
}

function friendlyPlan(profile: HouseSoundProfile): SoundEvent[] {
  // Low, reproachful two-note rebuke: no bells, no triumphant strike.
  return [
    noise(0.04, 500, 0.2, "lowpass", 0.04),
    tone(0, profile.root * 0.75, 0.22, "triangle", 0.05, { slideTo: profile.root * 0.6 }),
    tone(0.16, profile.root * 0.56, 0.28, "triangle", 0.04),
  ];
}

function roleImpact(role: CharacterRole, profile: HouseSoundProfile): SoundEvent[] {
  switch (role) {
    case "fighter":
      return [
        tone(0.34, 120, 0.22, "sine", 0.16, { slideTo: 40, attack: 0.003 }),
        noise(0.34, 1800, 0.08, "highpass", 0.07),
      ];
    case "wise":
      return [
        noise(0.34, 2600, 0.25, "bandpass", 0.04, { sweepTo: 900, q: 2 }),
        bell(0.36, profile.root * 2, 0.9, 0.05),
      ];
    case "ruler":
      return [
        tone(0.34, 90, 0.4, "sine", 0.1, { slideTo: 45, attack: 0.004 }),
        bell(0.36, profile.root * 1.5, 1.2, 0.05),
        bell(0.4, profile.root * 2, 1.0, 0.035),
      ];
    case "healer":
      return [
        tone(0.34, profile.root, 0.3, "triangle", 0.04, { slideTo: profile.root * 2 }),
        bell(0.36, profile.root * 3, 0.8, 0.03),
      ];
  }
}

function signatureStinger(signature: SignatureStinger, profile: HouseSoundProfile): SoundEvent[] {
  const root = profile.root;
  switch (signature) {
    case "wings":
      return [
        bell(0.42, root * 2, 1.0, 0.05),
        noise(0.4, 5000, 0.5, "highpass", 0.03, { sweepTo: 9000 }),
      ];
    case "thunder":
      return [
        noise(0.34, 3000, 0.22, "highpass", 0.1, { q: 0.7 }),
        tone(0.36, root * 0.5, 0.6, "sawtooth", 0.06, { slideTo: root * 0.35 }),
      ];
    case "howl":
      return [
        tone(0.42, root * 2, 0.7, "sine", 0.06, { slideTo: root * 3, vibratoHz: 6, vibratoDepth: 10 }),
      ];
    case "pollen":
      return [2, 2.5, 3, 4].map((ratio, step) =>
        tone(0.42 + step * 0.07, root * ratio, 0.22, "triangle", 0.04),
      );
    case "portal":
      return [
        noise(0.36, 3200, 0.55, "bandpass", 0.05, { sweepTo: 500, q: 4 }),
        bell(0.6, root * 2, 0.8, 0.04),
      ];
    case "anvil":
      return [
        bell(0.35, root * 2.76, 1.1, 0.05),
        noise(0.34, 320, 0.45, "lowpass", 0.12),
      ];
  }
}

/* ------------------------------ victory plan ------------------------------ */

const FANFARE_DEGREES = [0, 2, 4, 5, 4, 5, 7] as const;

export function victorySoundPlan(houseId: HouseId, tier: "champion" | "podium"): SoundEvent[] {
  const profile = profileFor(houseId);
  const root = profile.root;
  const drum = Array.from({ length: tier === "champion" ? 8 : 4 }, (_, step) =>
    noise(step * 0.06, 1100, 0.05, "bandpass", 0.02 + step * 0.004),
  );
  if (tier === "podium") {
    return [
      ...drum,
      tone(0.35, degreeFreq(profile, 2), 0.45, profile.lead, 0.045),
      tone(0.5, degreeFreq(profile, 4), 0.7, profile.lead, 0.05),
      bell(0.6, root * 2, 1.2, 0.03),
    ];
  }
  const events: SoundEvent[] = [...drum];
  FANFARE_DEGREES.forEach((degree, step) => {
    const last = step === FANFARE_DEGREES.length - 1;
    events.push(
      tone(0.5 + step * 0.13, degreeFreq(profile, degree), last ? 0.9 : 0.22, profile.lead, 0.045),
    );
  });
  // Brass-style stacked chord under the fanfare.
  for (const at of [0.5, 1.4]) {
    for (const ratio of [1, 1.25, 1.5]) {
      events.push(tone(at, root * ratio, 0.7, profile.pad, 0.03));
    }
  }
  events.push(...victoryStinger(profile.signature, profile));
  // Final shimmer resolves inside the 4.6s victory window.
  events.push(
    bell(2.6, root * 4, 1.6, 0.045),
    bell(2.6, root * 2, 1.9, 0.04),
    tone(2.6, root, 1.9, profile.pad, 0.03),
  );
  return events;
}

function victoryStinger(signature: SignatureStinger, profile: HouseSoundProfile): SoundEvent[] {
  const root = profile.root;
  switch (signature) {
    case "wings":
      return [0, 1, 2, 3, 4].map((step) =>
        bell(1.2 + step * 0.12, root * (2 + (step % 3) * 0.5), 0.8, 0.035),
      );
    case "thunder":
      return [
        tone(0.5, 90, 0.8, "sine", 0.14, { slideTo: 35, attack: 0.004 }),
        noise(0.5, 400, 1.6, "lowpass", 0.1),
      ];
    case "howl":
      return [
        tone(1.0, root * 2, 1.1, "sine", 0.06, { slideTo: root * 3.2, vibratoHz: 5, vibratoDepth: 12 }),
      ];
    case "pollen":
      return Array.from({ length: 8 }, (_, step) =>
        tone(1.2 + step * 0.06, degreeFreq(profile, step), 0.45, "triangle", 0.035),
      );
    case "portal":
      return [
        noise(0.6, 400, 1.0, "bandpass", 0.05, { sweepTo: 3500, q: 3 }),
        ...[0, 1, 2].map((step) => bell(1.4 + step * 0.15, root * 3, 0.9, 0.035)),
      ];
    case "anvil":
      return [
        ...[0.5, 1.0, 1.5].flatMap((at) => [
          tone(at, 110, 0.5, "sine", 0.12, { slideTo: 40, attack: 0.004 }),
          noise(at, 280, 0.4, "lowpass", 0.07),
        ]),
        bell(1.6, root * 2.76, 1.4, 0.04),
      ];
  }
}
