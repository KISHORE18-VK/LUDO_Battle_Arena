/* WebAudio scheduler for cinematic sound plans (zero audio assets).
 *
 * Every plan runs through one shared master bus: dry signal plus a generated
 * room reverb, then a gentle compressor so stacked stingers never clip. All
 * sources are tracked so skip, mute and unmount can silence them at once.
 * Fire-and-forget: any failure is swallowed, audio must never block the game. */

import type { NoiseEvent, SoundEvent, ToneEvent } from "./cinematicSoundPlans";

interface Master {
  readonly input: GainNode;
  readonly noise: AudioBuffer;
}

const masters = new WeakMap<AudioContext, Master>();
const live = new Set<AudioScheduledSourceNode>();

/** Decaying stereo noise: a cheap, convincing hall reverb impulse. */
function reverbImpulse(context: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index += 1) {
      const decay = (1 - index / length) ** 3;
      data[index] = (Math.random() * 2 - 1) * decay;
    }
  }
  return buffer;
}

function whiteNoise(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) {
    data[index] = Math.random() * 2 - 1;
  }
  return buffer;
}

function masterFor(context: AudioContext): Master {
  const cached = masters.get(context);
  if (cached) return cached;

  const input = context.createGain();
  input.gain.value = 0.9;

  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.25;
  compressor.connect(context.destination);

  const dry = context.createGain();
  dry.gain.value = 1;
  input.connect(dry).connect(compressor);

  const convolver = context.createConvolver();
  convolver.buffer = reverbImpulse(context, 2.4);
  const wet = context.createGain();
  wet.gain.value = 0.24;
  input.connect(convolver).connect(wet).connect(compressor);

  const master: Master = { input, noise: whiteNoise(context) };
  masters.set(context, master);
  return master;
}

function track(node: AudioScheduledSourceNode): void {
  live.add(node);
  node.onended = () => {
    live.delete(node);
  };
}

/** Attack/decay envelope shared by tones and noise. */
function envelope(
  context: AudioContext,
  start: number,
  duration: number,
  volume: number,
  attack: number,
): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  return gain;
}

function scheduleTone(context: AudioContext, output: AudioNode, event: ToneEvent): void {
  const start = context.currentTime + event.at;
  const oscillator = context.createOscillator();
  oscillator.type = event.wave;
  oscillator.frequency.setValueAtTime(event.freq, start);
  if (event.slideTo) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, event.slideTo), start + event.duration);
  }
  if (event.vibratoHz && event.vibratoDepth) {
    const lfo = context.createOscillator();
    const depth = context.createGain();
    lfo.frequency.value = event.vibratoHz;
    depth.gain.value = event.vibratoDepth;
    lfo.connect(depth).connect(oscillator.frequency);
    lfo.start(start);
    lfo.stop(start + event.duration + 0.05);
    track(lfo);
  }
  const gain = envelope(context, start, event.duration, event.volume, event.attack ?? 0.015);
  oscillator.connect(gain).connect(output);
  oscillator.start(start);
  oscillator.stop(start + event.duration + 0.03);
  track(oscillator);
}

function scheduleNoise(context: AudioContext, output: AudioNode, master: Master, event: NoiseEvent): void {
  const start = context.currentTime + event.at;
  const source = context.createBufferSource();
  source.buffer = master.noise;
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = event.filter;
  filter.Q.value = event.q ?? 1;
  filter.frequency.setValueAtTime(event.freq, start);
  if (event.sweepTo) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, event.sweepTo), start + event.duration);
  }
  const gain = envelope(context, start, event.duration, event.volume, 0.01);
  source.connect(filter).connect(gain).connect(output);
  source.start(start);
  source.stop(start + event.duration + 0.03);
  track(source);
}

/** Inharmonic struck-metal chime: three partials with decaying tails. */
function scheduleBell(context: AudioContext, output: AudioNode, at: number, freq: number, duration: number, volume: number): void {
  const partials: readonly (readonly [number, number, number])[] = [
    [1, 1, 1],
    [2.76, 0.3, 0.5],
    [5.4, 0.12, 0.25],
  ];
  for (const [ratio, weight, life] of partials) {
    scheduleTone(context, output, {
      kind: "tone",
      at,
      freq: freq * ratio,
      duration: duration * life,
      wave: "sine",
      volume: volume * weight,
      attack: 0.004,
    });
  }
}

/** Schedule a whole plan on the shared bus. Returns false when WebAudio is absent. */
export function schedulePlan(context: AudioContext, events: readonly SoundEvent[]): void {
  try {
    const master = masterFor(context);
    for (const event of events) {
      if (event.kind === "tone") {
        scheduleTone(context, master.input, event);
      } else if (event.kind === "noise") {
        scheduleNoise(context, master.input, master, event);
      } else {
        scheduleBell(context, master.input, event.at, event.freq, event.duration, event.volume);
      }
    }
  } catch {
    // Audio is strictly optional.
  }
}

/** Silence and forget every scheduled source (skip, unmount, mute). */
export function stopAllSources(): void {
  for (const node of Array.from(live)) {
    try {
      node.stop(0);
    } catch {
      // already stopped
    }
    live.delete(node);
  }
}
