/* Authoritative MatchSocket client: lifecycle, frames, resume sequence,
 * heartbeat and reconnect/terminal-close behavior. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MatchSocket,
  type ConnectionStatus,
  type MatchSocketOptions,
  type WebSocketLike,
} from "@/services/realtime";

class FakeSocket implements WebSocketLike {
  static instances: FakeSocket[] = [];
  readyState = 0;
  url: string;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code?: number; reason?: string; wasClean?: boolean }) => void) | null =
    null;
  onerror: ((event: unknown) => void) | null = null;
  sent: string[] = [];
  closeCalls: Array<{ code?: number; reason?: string }> = [];
  throwOnSend = false;

  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }

  send(data: string): void {
    if (this.throwOnSend) throw new Error("send failed");
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3;
    this.closeCalls.push({ code, reason });
  }

  // --- test controls ---
  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }

  serverClose(code = 1006, reason = ""): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  emit(message: unknown): void {
    const data = typeof message === "string" ? message : JSON.stringify(message);
    this.onmessage?.({ data });
  }

  messages(): Array<Record<string, unknown>> {
    return this.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);
  }
}

function makeSocket(overrides: Partial<MatchSocketOptions> = {}) {
  const statuses: Array<{ status: ConnectionStatus; attempt: number; code?: number }> = [];
  const socket = new MatchSocket({
    urlFor: (sinceSeq) => `ws://arena.test/ws/matches/m1?since_seq=${sinceSeq}`,
    webSocketFactory: (url) => new FakeSocket(url),
    pingIntervalMs: 20_000,
    heartbeatTimeoutMs: 50_000,
    ...overrides,
    onStatus: (status, detail) => {
      statuses.push({ status, ...detail });
      overrides.onStatus?.(status, detail);
    },
  });
  return { socket, statuses };
}

beforeEach(() => {
  FakeSocket.instances = [];
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-25T12:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("MatchSocket connection lifecycle", () => {
  it("connects using the resume sequence and transitions idle -> connecting -> open", () => {
    const { socket, statuses } = makeSocket({ initialSinceSeq: 7 });
    expect(socket.getStatus()).toBe("idle");
    expect(socket.getLastSeq()).toBe(7);

    socket.connect();
    expect(FakeSocket.instances).toHaveLength(1);
    expect(FakeSocket.instances[0].url).toBe("ws://arena.test/ws/matches/m1?since_seq=7");
    expect(socket.getStatus()).toBe("connecting");

    FakeSocket.instances[0].open();
    expect(socket.getStatus()).toBe("open");
    expect(statuses.map((entry) => entry.status)).toEqual(["connecting", "open"]);

    // Connecting again while open is a no-op.
    socket.connect();
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("disconnect closes permanently with a clean code and ignores further reconnects", () => {
    const { socket, statuses } = makeSocket();
    socket.connect();
    const first = FakeSocket.instances[0];
    first.open();
    socket.disconnect();
    expect(first.closeCalls).toEqual([{ code: 1000, reason: "client closed" }]);
    expect(socket.getStatus()).toBe("closed");
    expect(statuses.at(-1)?.status).toBe("closed");
    expect(first.onclose).toBeNull();
    vi.advanceTimersByTime(30_000);
    expect(FakeSocket.instances).toHaveLength(1);

    // A fresh connect after an explicit disconnect is allowed.
    socket.connect();
    expect(FakeSocket.instances).toHaveLength(2);
  });

  it("reports closed when the socket factory throws while autoReconnect is disabled", () => {
    const { socket, statuses } = makeSocket({
      autoReconnect: false,
      webSocketFactory: () => {
        throw new Error("no websocket");
      },
    });
    socket.connect();
    expect(socket.getStatus()).toBe("closed");
    expect(statuses.map((entry) => entry.status)).toEqual(["connecting", "closed"]);
  });

  it("falls back to the global WebSocket when no factory is provided", () => {
    const original = (globalThis as { WebSocket?: unknown }).WebSocket;
    const created: string[] = [];
    class GlobalFake extends FakeSocket {
      constructor(url: string) {
        super(url);
        created.push(url);
      }
    }
    (globalThis as { WebSocket?: unknown }).WebSocket = GlobalFake;
    try {
      const socket = new MatchSocket({ urlFor: (seq) => `ws://global/${seq}` });
      socket.connect();
      expect(created).toEqual(["ws://global/0"]);
      socket.disconnect();
    } finally {
      (globalThis as { WebSocket?: unknown }).WebSocket = original;
    }
  });
});

describe("MatchSocket actions and server frames", () => {
  it("returns null from sendAction when the socket is not open", () => {
    const { socket } = makeSocket();
    expect(socket.sendAction("roll", { expected_version: 1 })).toBeNull();
    socket.connect();
    expect(socket.sendAction("roll", { expected_version: 1 })).toBeNull();
    FakeSocket.instances[0].open();
    const sent = socket.sendAction("roll", { expected_version: 1 });
    expect(sent?.clientMsgId).toMatch(/^c-/);
    expect(FakeSocket.instances[0].messages()).toEqual([
      {
        type: "action",
        clientMsgId: sent?.clientMsgId,
        payload: { action: "roll", expected_version: 1 },
      },
    ]);
    socket.disconnect();
    expect(socket.sendAction("roll", { expected_version: 1 })).toBeNull();
  });

  it("sends only the defined action payload fields with a clientMsgId", () => {
    let n = 0;
    const { socket } = makeSocket({ idFactory: () => `msg-${++n}` });
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();

    expect(socket.sendAction("roll", { expected_version: 4 })).toEqual({ clientMsgId: "msg-1" });
    expect(
      socket.sendAction("move", {
        expected_version: 5,
        token_index: 2,
        route: "ENTER_LANE",
      }),
    ).toEqual({ clientMsgId: "msg-2" });
    expect(socket.sendAction("skip", { expected_version: 6 })).toEqual({ clientMsgId: "msg-3" });
    expect(socket.sendAction("abandon", { team_id: "team_1" })).toEqual({ clientMsgId: "msg-4" });
    expect(socket.sendAction("terminate", { reason: "ADMIN" })).toEqual({ clientMsgId: "msg-5" });

    expect(fake.messages()).toEqual([
      { type: "action", clientMsgId: "msg-1", payload: { action: "roll", expected_version: 4 } },
      {
        type: "action",
        clientMsgId: "msg-2",
        payload: { action: "move", expected_version: 5, token_index: 2, route: "ENTER_LANE" },
      },
      { type: "action", clientMsgId: "msg-3", payload: { action: "skip", expected_version: 6 } },
      { type: "action", clientMsgId: "msg-4", payload: { action: "abandon", team_id: "team_1" } },
      {
        type: "action",
        clientMsgId: "msg-5",
        payload: { action: "terminate", reason: "ADMIN" },
      },
    ]);
  });

  it("returns null when the underlying send throws and keeps the channel usable", () => {
    const { socket } = makeSocket();
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();
    fake.throwOnSend = true;
    expect(socket.sendAction("roll", { expected_version: 1 })).toBeNull();
    fake.throwOnSend = false;
    expect(socket.sendAction("roll", { expected_version: 2 })).not.toBeNull();
  });

  it("dispatches ack, error, presence and pong frames with their clientMsgId", () => {
    const onAck = vi.fn();
    const onError = vi.fn();
    const onPresence = vi.fn();
    const onPong = vi.fn();
    const { socket } = makeSocket({ onAck, onError, onPresence, onPong });
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();

    fake.emit({
      type: "ack",
      clientMsgId: "msg-7",
      payload: { match_id: "m1", replayed: false, state: { version: 3 } },
    });
    expect(onAck).toHaveBeenCalledWith(
      { match_id: "m1", replayed: false, state: { version: 3 } },
      "msg-7",
    );

    fake.emit({
      type: "error",
      clientMsgId: "msg-8",
      payload: { code: "STALE_STATE", message: "stale" },
    });
    expect(onError).toHaveBeenCalledWith({ code: "STALE_STATE", message: "stale" }, "msg-8");

    fake.emit({
      type: "presence",
      payload: { player_id: "p1", online: false, reconnect_deadline: "2026-12-25T12:01:00Z" },
    });
    expect(onPresence).toHaveBeenCalledWith({
      player_id: "p1",
      online: false,
      reconnect_deadline: "2026-12-25T12:01:00Z",
    });

    fake.emit({ type: "pong", payload: { server_time: "2026-12-25T12:00:01Z" } });
    expect(onPong).toHaveBeenCalledWith("2026-12-25T12:00:01Z");
    fake.emit({ type: "pong", payload: null });
    expect(onPong).toHaveBeenLastCalledWith(null);

    // Frames without clientMsgId arrive as null and unknown/malformed frames are ignored.
    fake.emit({ type: "error", payload: { code: "INTERNAL" } });
    expect(onError).toHaveBeenLastCalledWith({ code: "INTERNAL" }, null);
    fake.emit("not json");
    fake.emit({ kind: "mystery" });
    expect(onAck).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it("dispatches arena_cancelled notifications, advances the cursor and tolerates duplicates", () => {
    const onArenaCancelled = vi.fn();
    const { socket } = makeSocket({ onArenaCancelled });
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();
    const payload = {
      match_id: "m1",
      cancelled_by: "p1",
      cancelled_at: "2026-12-25T12:05:00.000Z",
      reason: "Not enough players",
      cancellation_reason: "Not enough players",
      state_version: 1,
      last_event_seq: 5,
    };
    fake.emit({ type: "arena_cancelled", payload });
    expect(onArenaCancelled).toHaveBeenCalledWith(payload);
    expect(socket.getLastSeq()).toBe(5);
    expect(fake.messages().filter((message) => message.type === "resync")).toHaveLength(0);

    // Replayed/duplicate events are safe and never trigger a resync storm.
    fake.emit({ type: "arena_cancelled", payload: { ...payload, last_event_seq: 3 } });
    expect(onArenaCancelled).toHaveBeenCalledTimes(2);
    expect(onArenaCancelled).toHaveBeenLastCalledWith({ ...payload, last_event_seq: 3 });
    expect(socket.getLastSeq()).toBe(5);
    expect(fake.messages().filter((message) => message.type === "resync")).toHaveLength(0);
  });

  it("advances the resume cursor from an ack's authoritative events", () => {
    const onAck = vi.fn();
    const { socket } = makeSocket({ onAck });
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();
    fake.emit({
      type: "ack",
      clientMsgId: "msg-9",
      payload: {
        events: [
          { seq: 4, type: "DiceRolled" },
          { seq: 5, type: "PhaseChanged" },
        ],
        match: { last_event_seq: 5 },
      },
    });
    expect(onAck).toHaveBeenCalledTimes(1);
    expect(socket.getLastSeq()).toBe(5);

    // The broadcast that follows the ack starts at seq 6: contiguous, no resync.
    fake.emit({
      type: "state_sync",
      payload: { events: [{ seq: 6, type: "BonusGranted" }], last_event_seq: 6 },
    });
    expect(fake.messages().filter((message) => message.type === "resync")).toHaveLength(0);
    expect(socket.getLastSeq()).toBe(6);
  });

  it("ignores frames from a socket that is no longer current", () => {
    const onAck = vi.fn();
    const { socket } = makeSocket({ onAck });
    socket.connect();
    const stale = FakeSocket.instances[0];
    socket.disconnect();
    socket.connect();
    stale.emit({ type: "ack", clientMsgId: "x", payload: {} });
    expect(onAck).not.toHaveBeenCalled();
  });

  it("sends voice signals and dispatches voice_signal frames without touching game state", () => {
    const onVoiceSignal = vi.fn();
    let n = 0;
    const { socket } = makeSocket({
      onVoiceSignal,
      idFactory: () => `voice-${++n}`,
    });
    expect(socket.sendVoiceSignal({ signal: "hello" })).toBe(false);
    socket.connect();
    expect(socket.sendVoiceSignal({ signal: "hello" })).toBe(false);
    const fake = FakeSocket.instances[0];
    fake.open();

    expect(socket.sendVoiceSignal({ signal: "hello" })).toBe(true);
    expect(
      socket.sendVoiceSignal({
        signal: "offer",
        to: "bob",
        sdp: "v=0 offer",
      }),
    ).toBe(true);
    expect(
      socket.sendVoiceSignal({
        signal: "ice",
        to: "bob",
        candidate: { candidate: "candidate:1", sdpMid: "0", sdpMLineIndex: 0 },
      }),
    ).toBe(true);
    expect(socket.sendVoiceSignal({ signal: "mute", muted: true })).toBe(true);
    expect(fake.messages()).toEqual([
      { type: "voice_signal", clientMsgId: "voice-1", payload: { signal: "hello" } },
      {
        type: "voice_signal",
        clientMsgId: "voice-2",
        payload: { signal: "offer", to: "bob", sdp: "v=0 offer" },
      },
      {
        type: "voice_signal",
        clientMsgId: "voice-3",
        payload: {
          signal: "ice",
          to: "bob",
          candidate: { candidate: "candidate:1", sdpMid: "0", sdpMLineIndex: 0 },
        },
      },
      { type: "voice_signal", clientMsgId: "voice-4", payload: { signal: "mute", muted: true } },
    ]);

    const incoming = {
      match_id: "m1",
      from: "bob",
      signal: "offer",
      to: "alice",
      sdp: "v=0 remote",
    };
    fake.emit({ type: "voice_signal", payload: incoming });
    expect(onVoiceSignal).toHaveBeenCalledWith(incoming);
    // Malformed voice frames are ignored safely.
    fake.emit({ type: "voice_signal", payload: null });
    fake.emit({ type: "voice_signal", payload: { signal: 123 } });
    expect(onVoiceSignal).toHaveBeenCalledTimes(1);
    // Voice frames never move the gameplay resume cursor.
    expect(socket.getLastSeq()).toBe(0);
  });
});

describe("MatchSocket sync, gap detection and resync", () => {
  it("applies sync snapshots and advances the resume sequence monotonically", () => {
    const onSync = vi.fn();
    const { socket } = makeSocket({ onSync });
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();
    fake.emit({
      type: "sync",
      clientMsgId: "s1",
      payload: { match: { id: "m1" }, events: [], last_event_seq: 12, state_version: 4 },
    });
    expect(onSync).toHaveBeenCalledWith({
      match: { id: "m1" },
      events: [],
      last_event_seq: 12,
      state_version: 4,
    });
    expect(socket.getLastSeq()).toBe(12);

    // Lower sequences never move the cursor back.
    fake.emit({ type: "sync", payload: { events: [], last_event_seq: 4 } });
    expect(socket.getLastSeq()).toBe(12);
    socket.setLastSeq(20);
    socket.setLastSeq(3);
    socket.setLastSeq(Number.NaN);
    expect(socket.getLastSeq()).toBe(20);
  });

  it("applies contiguous state_sync frames without asking for a resync", () => {
    const onStateSync = vi.fn();
    const { socket } = makeSocket({ onStateSync, initialSinceSeq: 3 });
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();

    fake.emit({
      type: "state_sync",
      payload: { match: { id: "m1" }, events: [{ seq: 4, type: "DiceRolled" }], last_event_seq: 4 },
    });
    expect(onStateSync).toHaveBeenCalledTimes(1);
    expect(socket.getLastSeq()).toBe(4);

    // Duplicate/replayed sequences are still applied (the app deduplicates) with no resync.
    fake.emit({
      type: "state_sync",
      payload: { events: [{ seq: 4, type: "DiceRolled" }, { seq: 5, type: "TokenMoved" }], last_event_seq: 5 },
    });
    expect(socket.getLastSeq()).toBe(5);
    expect(fake.messages()).toHaveLength(0);
  });

  it("requests a resync from the last seen sequence when a state_sync frame reveals a gap", () => {
    let counter = 0;
    const onStateSync = vi.fn();
    const { socket } = makeSocket({
      onStateSync,
      initialSinceSeq: 5,
      idFactory: () => `gap-${++counter}`,
    });
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();

    fake.emit({
      type: "state_sync",
      payload: {
        events: [
          { seq: 9, type: "DiceRolled" },
          { seq: 10, type: "TokenMoved" },
        ],
        last_event_seq: 10,
      },
    });
    expect(fake.messages()).toEqual([
      { type: "resync", clientMsgId: "gap-1", payload: { since_seq: 5 } },
    ]);
    // The frame is still delivered and the cursor advances to the frame's tail.
    expect(onStateSync).toHaveBeenCalledTimes(1);
    expect(socket.getLastSeq()).toBe(10);

    // Empty event batches never look like a gap.
    fake.emit({ type: "state_sync", payload: { events: [], last_event_seq: 11 } });
    expect(fake.messages()).toHaveLength(1);
    expect(socket.getLastSeq()).toBe(11);
  });

  it("sends a manual resync for the current cursor or an explicit sequence", () => {
    const { socket } = makeSocket();
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();
    socket.setLastSeq(14);
    expect(socket.requestResync()).toBeTruthy();
    expect(socket.requestResync(2)).toBeTruthy();
    expect(fake.messages()).toEqual([
      { type: "resync", clientMsgId: expect.any(String), payload: { since_seq: 14 } },
      { type: "resync", clientMsgId: expect.any(String), payload: { since_seq: 2 } },
    ]);
    socket.disconnect();
    expect(socket.requestResync()).toBeNull();
  });
});

describe("MatchSocket reconnection, terminal closes and heartbeat", () => {
  it("reconnects with capped exponential backoff and resumes from the last sequence", () => {
    const onSync = vi.fn();
    const { socket, statuses } = makeSocket({
      onSync,
      reconnectDelaysMs: [500, 1000, 2000],
    });
    socket.connect();
    const first = FakeSocket.instances[0];
    first.open();
    first.emit({ type: "sync", payload: { events: [], last_event_seq: 10 } });
    first.serverClose(1006);
    expect(socket.getStatus()).toBe("reconnecting");
    expect(statuses.at(-1)).toMatchObject({ status: "reconnecting", attempt: 1 });

    // No reconnect before the first delay elapses.
    vi.advanceTimersByTime(499);
    expect(FakeSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(2);
    expect(FakeSocket.instances[1].url).toContain("since_seq=10");
    expect(socket.getStatus()).toBe("reconnecting");

    // Second failure waits 1000ms, third waits 2000ms, then stays capped at 2000ms.
    FakeSocket.instances[1].serverClose(1006);
    vi.advanceTimersByTime(999);
    expect(FakeSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(3);
    FakeSocket.instances[2].serverClose(1006);
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.instances).toHaveLength(4);
    FakeSocket.instances[3].serverClose(1006);
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.instances).toHaveLength(5);

    // A successful reopen resets the backoff and reports open.
    FakeSocket.instances[4].open();
    expect(socket.getStatus()).toBe("open");
    FakeSocket.instances[4].serverClose(1006);
    vi.advanceTimersByTime(500);
    expect(FakeSocket.instances).toHaveLength(6);
    expect(FakeSocket.instances[5].url).toContain("since_seq=10");
    expect(onSync).toHaveBeenCalledTimes(1);
  });

  it("closes without reconnecting when autoReconnect is disabled", () => {
    const { socket } = makeSocket({ autoReconnect: false });
    socket.connect();
    FakeSocket.instances[0].open();
    FakeSocket.instances[0].serverClose(1006);
    expect(socket.getStatus()).toBe("closed");
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it.each([
    [4401, "SESSION_EXPIRED"],
    [4403, "FORBIDDEN"],
    [4404, "MATCH_NOT_FOUND"],
  ] as const)("treats close code %i as terminal (%s) and never reconnects", (code, errorCode) => {
    const onError = vi.fn();
    const { socket } = makeSocket({ onError });
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();
    fake.serverClose(code);
    expect(socket.getStatus()).toBe("closed");
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: errorCode, details: { close_code: code } }),
      null,
    );
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.instances).toHaveLength(1);
    expect(socket.getStatus()).toBe("closed");
  });

  it("sends periodic pings while open and stops after disconnect", () => {
    const { socket } = makeSocket({ pingIntervalMs: 20_000, heartbeatTimeoutMs: 50_000 });
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();
    vi.advanceTimersByTime(20_000);
    expect(fake.messages()).toEqual([{ type: "ping", clientMsgId: "ping-1" }]);
    // Simulate a pong keeping the socket alive.
    fake.emit({ type: "pong", payload: { server_time: "2026-12-25T12:00:20Z" } });
    vi.advanceTimersByTime(20_000);
    expect(fake.messages().map((m) => m.type)).toEqual(["ping", "ping"]);
    socket.disconnect();
    vi.advanceTimersByTime(80_000);
    expect(fake.messages().filter((m) => m.type === "ping")).toHaveLength(2);
  });

  it("forces a close when the heartbeat times out without activity, triggering reconnect", () => {
    const { socket } = makeSocket({ pingIntervalMs: 10_000, heartbeatTimeoutMs: 25_000 });
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();
    // No server frames arrive; after 30s (3 intervals) the stale connection is closed.
    vi.advanceTimersByTime(30_000);
    expect(fake.closeCalls).toContainEqual({ code: 4000, reason: "heartbeat timeout" });
    // The fake close() does not fire onclose by itself in browsers; simulate the browser event.
    fake.serverClose(1006);
    expect(socket.getStatus()).toBe("reconnecting");
    vi.advanceTimersByTime(500);
    expect(FakeSocket.instances).toHaveLength(2);
  });

  it("sendPing only sends while open", () => {
    const { socket } = makeSocket();
    expect(socket.sendPing()).toBe(false);
    socket.connect();
    const fake = FakeSocket.instances[0];
    fake.open();
    expect(socket.sendPing()).toBe(true);
    expect(fake.messages()).toEqual([{ type: "ping", clientMsgId: expect.any(String) }]);
  });
});
