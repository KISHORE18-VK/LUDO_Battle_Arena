/* WebAudio engine tests with a minimal fake AudioContext.
 *
 * Verifies channel isolation (dice vs coin), supersede/stop behaviour, exact
 * scheduled source counts/timing, autoplay unlock and persisted mute without
 * requiring a real speaker or audio device. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeParam {
  value = 0;
  setValueAtTime(value: number, _time: number) {
    this.value = value;
    return this;
  }
  exponentialRampToValueAtTime(value: number, _time: number) {
    this.value = value;
    return this;
  }
}

class FakeNode {
  connections: FakeNode[] = [];
  connect<T extends FakeNode>(destination: T): T {
    this.connections.push(destination);
    return destination;
  }
  disconnect(): void {
    this.connections = [];
  }
}

class FakeScheduledSource extends FakeNode {
  started: number[] = [];
  stopCalls: number[] = [];
  onended: (() => void) | null = null;
  start(time = 0): void {
    this.started.push(time);
  }
  stop(time = 0): void {
    this.stopCalls.push(time);
  }
  wasCut(): boolean {
    return this.stopCalls.includes(0);
  }
}

class FakeOscillator extends FakeScheduledSource {
  type = "sine";
  frequency = new FakeParam();
}

class FakeBufferSource extends FakeScheduledSource {
  buffer: FakeBuffer | null = null;
  loop = false;
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeFilter extends FakeNode {
  type = "lowpass";
  Q = new FakeParam();
  frequency = new FakeParam();
}

class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}

class FakeBuffer {
  constructor(
    public channels: number,
    public length: number,
    public sampleRate: number,
  ) {}
  getChannelData(_channel: number): Float32Array {
    return new Float32Array(this.length);
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state: AudioContextState = "suspended";
  currentTime = 1.5;
  sampleRate = 8000;
  destination = new FakeNode();
  oscillators: FakeOscillator[] = [];
  noiseSources: FakeBufferSource[] = [];
  resumeCalls = 0;

  constructor() {
    FakeAudioContext.instances.push(this);
  }
  createGain(): FakeGain {
    return new FakeGain();
  }
  createOscillator(): FakeOscillator {
    const oscillator = new FakeOscillator();
    this.oscillators.push(oscillator);
    return oscillator;
  }
  createBufferSource(): FakeBufferSource {
    const source = new FakeBufferSource();
    this.noiseSources.push(source);
    return source;
  }
  createBiquadFilter(): FakeFilter {
    return new FakeFilter();
  }
  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor();
  }
  createBuffer(channels: number, length: number, sampleRate: number): FakeBuffer {
    return new FakeBuffer(channels, length, sampleRate);
  }
  resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = "running";
    return Promise.resolve();
  }
}

const originalAudioContext = Object.getOwnPropertyDescriptor(window, "AudioContext");

function installFakeAudioContext(): void {
  Object.defineProperty(window, "AudioContext", {
    value: FakeAudioContext,
    configurable: true,
    writable: true,
  });
}

function removeAudioContext(): void {
  Object.defineProperty(window, "AudioContext", {
    value: undefined,
    configurable: true,
    writable: true,
  });
}

async function loadAudioModule() {
  vi.resetModules();
  return import("@/animations/gameAudio/gameAudio");
}

beforeEach(() => {
  localStorage.clear();
  FakeAudioContext.instances = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalAudioContext) {
    Object.defineProperty(window, "AudioContext", originalAudioContext);
  } else {
    Reflect.deleteProperty(window, "AudioContext");
  }
});

describe("game audio engine", () => {
  it("no-ops safely when WebAudio is unavailable", async () => {
    removeAudioContext();
    const audio = await loadAudioModule();
    expect(audio.isGameAudioSupported()).toBe(false);
    expect(audio.playDiceRoll(6)).toBe(false);
    expect(audio.playDiceSettle(2)).toBe(false);
    expect(audio.playCoinSteps({ houseId: "VALKYRIE", tokenIndex: 0, stepCount: 4 })).toBe(false);
    expect(() => audio.unlockGameAudio()).not.toThrow();
    expect(() => audio.stopGameSfx()).not.toThrow();
  });

  it("schedules the dice tumble and one coin tap per step on exact offsets", async () => {
    installFakeAudioContext();
    const audio = await loadAudioModule();

    expect(audio.playDiceRoll(6)).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(1);
    const context = FakeAudioContext.instances[0];
    expect(context.state).toBe("running");
    // 12 tone clacks + 1 whoosh noise + 12 click noises.
    expect(context.oscillators).toHaveLength(12);
    expect(context.noiseSources).toHaveLength(13);
    expect(context.oscillators[0].started[0]).toBeCloseTo(1.5 + 0.1, 6);
    expect(context.oscillators.at(-1)!.started[0]).toBeCloseTo(1.5 + 1.29, 6);
    // The final settled clack ends before the result phase begins (1450 ms).
    expect(context.oscillators.at(-1)!.stopCalls.at(-1)!).toBeLessThanOrEqual(1.5 + 1.45);

    const before = context.oscillators.length;
    expect(
      audio.playCoinSteps({ houseId: "DRAKONIS", tokenIndex: 2, stepCount: 4 }),
    ).toBe(true);
    const coinOscillators = context.oscillators.slice(before);
    expect(coinOscillators).toHaveLength(4);
    expect(coinOscillators.map((oscillator) => oscillator.started[0])).toEqual([
      1.5 + 0.18,
      1.5 + 0.36,
      1.5 + 0.54,
      1.5 + 0.72,
    ]);
  });

  it("supersedes and stops each channel independently", async () => {
    installFakeAudioContext();
    const audio = await loadAudioModule();
    audio.playDiceRoll(3);
    audio.playCoinSteps({ houseId: "NORTHWOLF", tokenIndex: 0, stepCount: 3 });
    const context = FakeAudioContext.instances[0];
    const firstDice = [...context.oscillators.slice(0, 12)];
    const coin = context.oscillators.slice(12);
    expect(firstDice.some((source) => source.wasCut())).toBe(false);
    expect(coin.some((source) => source.wasCut())).toBe(false);

    // A new roll cuts only the previous dice sounds.
    audio.playDiceSettle(5);
    expect(firstDice.every((source) => source.wasCut())).toBe(true);
    expect(coin.some((source) => source.wasCut())).toBe(false);

    // Stopping the coin channel leaves the current dice settle untouched.
    const settle = context.oscillators.at(-1)!;
    audio.stopGameSfx("coin");
    expect(coin.every((source) => source.wasCut())).toBe(true);
    expect(settle.wasCut()).toBe(false);

    // Global stop cuts whatever remains.
    audio.stopGameSfx();
    expect(settle.wasCut()).toBe(true);
  });

  it("persists mute, blocks scheduling while muted and unlocks only when unmuted", async () => {
    installFakeAudioContext();
    const audio = await loadAudioModule();
    expect(audio.readGameSfxMuted()).toBe(false);
    audio.writeGameSfxMuted(true);
    expect(localStorage.getItem(audio.GAME_SFX_MUTE_STORAGE_KEY)).toBe("true");
    expect(audio.readGameSfxMuted()).toBe(true);

    audio.unlockGameAudio();
    expect(FakeAudioContext.instances).toHaveLength(0);
    expect(audio.playDiceRoll(4)).toBe(false);
    expect(audio.playCoinSteps({ houseId: "ARCANUM", stepCount: 2 })).toBe(false);
    expect(FakeAudioContext.instances).toHaveLength(0);

    audio.writeGameSfxMuted(false);
    expect(audio.readGameSfxMuted()).toBe(false);
    audio.unlockGameAudio();
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0].resumeCalls).toBe(1);
    expect(audio.playDiceSettle(4)).toBe(true);
  });

  it("stays safe when AudioContext construction or resume throws", async () => {
    class ThrowingAudioContext {
      constructor() {
        throw new Error("autoplay blocked");
      }
    }
    Object.defineProperty(window, "AudioContext", {
      value: ThrowingAudioContext,
      configurable: true,
      writable: true,
    });
    const audio = await loadAudioModule();
    expect(() => audio.unlockGameAudio()).not.toThrow();
    expect(audio.playDiceRoll(1)).toBe(false);
    expect(audio.playCoinSteps({ houseId: "VALKYRIE", stepCount: 1 })).toBe(false);
  });
});
