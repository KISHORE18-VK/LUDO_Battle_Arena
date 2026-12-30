/* Zero-asset WebAudio engine for dice and coin sound effects.
 *
 * Each logical channel (`dice`, `coin`) owns its own scheduled sources so a
 * superseding roll/move, a resync, a mute toggle or unmount can silence only
 * that channel without cutting off cinematics. Calls are fire-and-forget: any
 * missing WebAudio API, autoplay block or scheduling failure is swallowed and
 * audio never blocks the game. The mute preference is persisted locally. */

import type { DiceValue } from "../dice/constants/diceConfig";
import {
  coinStepSoundPlan,
  diceRollSoundPlan,
  diceSettleSoundPlan,
  type CoinStepSoundInput,
  type GameSoundEvent,
} from "./gameSoundPlans";

export type GameSfxChannel = "dice" | "coin";

export const GAME_SFX_MUTE_STORAGE_KEY = "ludo-battle-arena.game-sfx.muted.v1";

export function readGameSfxMuted(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    return localStorage.getItem(GAME_SFX_MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function writeGameSfxMuted(muted: boolean): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(GAME_SFX_MUTE_STORAGE_KEY, muted ? "true" : "false");
  } catch {
    // Storage can be unavailable in private mode; preference is best-effort.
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
const masters = new WeakMap<AudioContext, GainNode>();
const noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();
const channelSources = new Map<GameSfxChannel, Set<AudioScheduledSourceNode>>();

function getContext(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    if (!sharedContext || sharedContext.state === "closed") {
      sharedContext = new Ctor();
      channelSources.clear();
    }
    if (sharedContext.state === "suspended") {
      try {
        const resumed = sharedContext.resume();
        if (resumed && typeof resumed.catch === "function") {
          resumed.catch(() => undefined);
        }
      } catch {
        // A blocked resume leaves the context suspended; later gestures retry.
      }
    }
    return sharedContext;
  } catch {
    return null;
  }
}

/**
 * Create/resume the shared context from a real user gesture (pointer/key) so
 * later asynchronous authoritative rolls and moves are allowed to make sound.
 */
export function unlockGameAudio(): void {
  if (readGameSfxMuted()) return;
  getContext();
}

/** True when the runtime exposes any WebAudio constructor. */
export function isGameAudioSupported(): boolean {
  return getAudioContextCtor() !== null;
}

function noiseBufferFor(context: AudioContext): AudioBuffer {
  const cached = noiseBuffers.get(context);
  if (cached) return cached;
  const length = Math.max(1, Math.floor(context.sampleRate));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    data[index] = Math.random() * 2 - 1;
  }
  noiseBuffers.set(context, buffer);
  return buffer;
}

function masterFor(context: AudioContext): GainNode {
  const cached = masters.get(context);
  if (cached) return cached;
  const input = context.createGain();
  input.gain.value = 0.85;
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.2;
  input.connect(compressor).connect(context.destination);
  masters.set(context, input);
  return input;
}

function track(channel: GameSfxChannel, node: AudioScheduledSourceNode): void {
  let set = channelSources.get(channel);
  if (!set) {
    set = new Set<AudioScheduledSourceNode>();
    channelSources.set(channel, set);
  }
  const trackedSet = set;
  trackedSet.add(node);
  node.onended = () => {
    trackedSet.delete(node);
  };
}

function stopChannel(channel: GameSfxChannel): void {
  const set = channelSources.get(channel);
  if (!set) return;
  for (const node of Array.from(set)) {
    try {
      node.stop(0);
    } catch {
      // Already stopped or never started.
    }
    set.delete(node);
  }
}

function envelope(
  context: AudioContext,
  start: number,
  duration: number,
  volume: number,
  attack: number,
): GainNode {
  const gain = context.createGain();
  const safeAttack = Math.max(0.001, Math.min(attack, duration * 0.5));
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + safeAttack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  return gain;
}

function scheduleTone(
  context: AudioContext,
  output: AudioNode,
  channel: GameSfxChannel,
  event: Extract<GameSoundEvent, { kind: "tone" }>,
): void {
  const start = context.currentTime + Math.max(0, event.at);
  const oscillator = context.createOscillator();
  oscillator.type = event.wave;
  oscillator.frequency.setValueAtTime(event.freq, start);
  if (event.slideTo) {
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(20, event.slideTo),
      start + event.duration,
    );
  }
  const gain = envelope(
    context,
    start,
    event.duration,
    event.volume,
    event.attack ?? 0.004,
  );
  oscillator.connect(gain).connect(output);
  oscillator.start(start);
  oscillator.stop(start + event.duration + 0.03);
  track(channel, oscillator);
}

function scheduleNoise(
  context: AudioContext,
  output: AudioNode,
  channel: GameSfxChannel,
  event: Extract<GameSoundEvent, { kind: "noise" }>,
): void {
  const start = context.currentTime + Math.max(0, event.at);
  const source = context.createBufferSource();
  source.buffer = noiseBufferFor(context);
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = event.filter;
  filter.Q.value = event.q ?? 1;
  filter.frequency.setValueAtTime(event.freq, start);
  if (event.sweepTo) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(20, event.sweepTo),
      start + event.duration,
    );
  }
  // Wooden knocks need a fast, percussive attack (shorter than long sweeps).
  const attack = Math.min(0.005, Math.max(0.0012, event.duration * 0.08));
  const gain = envelope(context, start, event.duration, event.volume, attack);
  source.connect(filter).connect(gain).connect(output);
  source.start(start);
  source.stop(start + event.duration + 0.03);
  track(channel, source);
}

function playPlan(channel: GameSfxChannel, events: readonly GameSoundEvent[]): boolean {
  stopChannel(channel);
  if (readGameSfxMuted()) return false;
  const context = getContext();
  if (!context) return false;
  try {
    const output = masterFor(context);
    for (const event of events) {
      if (event.kind === "tone") {
        scheduleTone(context, output, channel, event);
      } else {
        scheduleNoise(context, output, channel, event);
      }
    }
    return true;
  } catch {
    stopChannel(channel);
    return false;
  }
}

/** Play the full tumble for one authoritative roll (stops any previous roll). */
export function playDiceRoll(value: DiceValue | null = null): boolean {
  return playPlan("dice", diceRollSoundPlan(value));
}

/** Play a single short settle clack (reduced-motion or instant rolls). */
export function playDiceSettle(value: DiceValue | null = null): boolean {
  return playPlan("dice", diceSettleSoundPlan(value));
}

/** Play one tap per landing step for one authoritative coin move. */
export function playCoinSteps(input: CoinStepSoundInput): boolean {
  return playPlan("coin", coinStepSoundPlan(input));
}

/** Silence scheduled game sound on one channel, or all channels when omitted. */
export function stopGameSfx(channel?: GameSfxChannel): void {
  if (channel) {
    stopChannel(channel);
    return;
  }
  for (const key of Array.from(channelSources.keys())) {
    stopChannel(key);
  }
}
