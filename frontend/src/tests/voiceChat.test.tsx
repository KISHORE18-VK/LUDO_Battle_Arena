/* Online voice chat: microphone permission flow, WebRTC signalling mesh over
 * the match WebSocket, remote audio sinks, mute/leave cleanup and
 * OnlineMatchRoom integration. */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OnlineMatchRoom from "@/features/online/OnlineMatchRoom";
import VoiceChatControl from "@/features/online/VoiceChatControl";
import {
  DEFAULT_ICE_SERVERS,
  useVoiceChat,
  VOICE_AUDIO_CONSTRAINTS,
  VOICE_UNSUPPORTED_MESSAGE,
  type VoiceChatController,
  type UseVoiceChatOptions,
} from "@/features/online/useVoiceChat";
import type {
  MatchView,
  Session,
  VoiceSignalPayload,
  VoiceSignalRequest,
} from "@/types";
import fixture from "./fixtures/backendViews.json";
import {
  FakeWebSocket,
  installFetch,
  installWebSocket,
} from "./testUtils";

class FakeTrack {
  kind = "audio";
  enabled = true;
  stopped = false;
  stop = vi.fn(() => {
    this.stopped = true;
  });
}

class FakeMediaStream {
  tracks: FakeTrack[];
  constructor(tracks: FakeTrack[] = [new FakeTrack()]) {
    this.tracks = tracks;
  }
  getTracks(): FakeTrack[] {
    return this.tracks;
  }
  getAudioTracks(): FakeTrack[] {
    return this.tracks.filter((track) => track.kind === "audio");
  }
}

interface FakeIceOptions {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
  extra?: Record<string, unknown>;
}

class FakeRTCPeerConnection {
  static instances: FakeRTCPeerConnection[] = [];

  static reset(): void {
    FakeRTCPeerConnection.instances = [];
  }

  config: RTCConfiguration;
  connectionState: RTCPeerConnectionState = "new";
  signalingState: RTCSignalingState = "stable";
  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  onicecandidate: ((event: { candidate: unknown }) => void) | null = null;
  ontrack: ((event: { streams: unknown[]; track: unknown }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  addedTracks: Array<{ track: unknown; stream: unknown }> = [];
  candidates: unknown[] = [];
  closed = false;

  constructor(config: RTCConfiguration) {
    this.config = config;
    FakeRTCPeerConnection.instances.push(this);
  }

  addTrack(track: unknown, stream: unknown): void {
    if (this.closed) throw new Error("peer connection already closed");
    this.addedTracks.push({ track, stream });
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    return { type: "offer", sdp: "v=0 fake offer" };
  }

  async createAnswer(): Promise<RTCSessionDescriptionInit> {
    return { type: "answer", sdp: "v=0 fake answer" };
  }

  async setLocalDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.localDescription = description;
    this.signalingState = description.type === "offer" ? "have-local-offer" : "stable";
  }

  async setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.remoteDescription = description;
    this.signalingState = description.type === "offer" ? "have-remote-offer" : "stable";
  }

  async addIceCandidate(candidate: unknown): Promise<void> {
    this.candidates.push(candidate);
  }

  close(): void {
    this.closed = true;
    this.connectionState = "closed";
    this.signalingState = "closed";
  }

  emitIce(options: FakeIceOptions | null): void {
    if (!options || !options.candidate) {
      this.onicecandidate?.({ candidate: null });
      return;
    }
    const json: Record<string, unknown> = {
      candidate: options.candidate,
      sdpMid: options.sdpMid ?? null,
      sdpMLineIndex: options.sdpMLineIndex ?? 0,
      usernameFragment: options.usernameFragment ?? null,
      ...(options.extra ?? {}),
    };
    this.onicecandidate?.({
      candidate: { ...json, toJSON: () => json },
    });
  }

  emitTrack(stream: FakeMediaStream): void {
    this.ontrack?.({
      streams: [stream],
      track: stream.getAudioTracks()[0],
    });
  }

  setConnectionState(state: RTCPeerConnectionState): void {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
}

function makeSignalBus() {
  let handlers: Array<(payload: VoiceSignalPayload) => void> = [];
  let open = true;
  const sent: VoiceSignalRequest[] = [];
  const sendSignal = vi.fn((request: VoiceSignalRequest) => {
    if (!open) return false;
    sent.push(request);
    return true;
  });
  const subscribeSignals = vi.fn((listener: (payload: VoiceSignalPayload) => void) => {
    handlers.push(listener);
    return () => {
      handlers = handlers.filter((handler) => handler !== listener);
    };
  });
  const emitSignal = async (payload: VoiceSignalPayload) => {
    await act(async () => {
      for (const handler of [...handlers]) handler(payload);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };
  return {
    sent,
    sendSignal,
    subscribeSignals,
    emitSignal,
    setOpen(next: boolean) {
      open = next;
    },
  };
}

type SignalBus = ReturnType<typeof makeSignalBus>;

let latest: VoiceChatController | null = null;

interface HarnessProps {
  bus: SignalBus;
  viewer?: string;
  participants?: string[];
  connection?: UseVoiceChatOptions["connection"];
  getUserMedia?: UseVoiceChatOptions["getUserMedia"];
  createPeerConnection?: UseVoiceChatOptions["createPeerConnection"];
  iceServers?: RTCIceServer[];
}

function HookHarness({
  bus,
  viewer = "alice",
  participants = ["alice", "bob"],
  connection = "open",
  getUserMedia,
  createPeerConnection,
  iceServers,
}: HarnessProps) {
  const voice = useVoiceChat({
    matchId: "m1",
    viewerPlayerId: viewer,
    participantIds: participants,
    connection,
    sendSignal: bus.sendSignal,
    subscribeSignals: bus.subscribeSignals,
    getUserMedia,
    createPeerConnection,
    iceServers,
  });
  latest = voice;
  return (
    <VoiceChatControl
      voice={voice}
      participantNames={{ alice: "Alice", bob: "Bob", carol: "Carol" }}
    />
  );
}

function mockMedia() {
  const stream = new FakeMediaStream();
  const getUserMedia = vi.fn(async () => stream as unknown as MediaStream);
  return { stream, getUserMedia };
}

function mockPeerFactory() {
  return vi.fn(
    (config: RTCConfiguration) =>
      new FakeRTCPeerConnection(config) as unknown as RTCPeerConnection,
  );
}

let originalRTCPeerConnection: typeof RTCPeerConnection | undefined;

beforeEach(() => {
  latest = null;
  FakeRTCPeerConnection.reset();
  originalRTCPeerConnection = (globalThis as { RTCPeerConnection?: typeof RTCPeerConnection })
    .RTCPeerConnection;
  (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection =
    FakeRTCPeerConnection as unknown as typeof RTCPeerConnection;
});

afterEach(() => {
  if (originalRTCPeerConnection === undefined) {
    delete (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection;
  } else {
    globalThis.RTCPeerConnection = originalRTCPeerConnection;
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("useVoiceChat microphone lifecycle", () => {
  it("requests the microphone only on explicit join, toggles mute and releases on leave", async () => {
    const bus = makeSignalBus();
    const { stream, getUserMedia } = mockMedia();
    render(<HookHarness bus={bus} getUserMedia={getUserMedia} />);

    expect(getUserMedia).not.toHaveBeenCalled();
    const join = screen.getByTestId("voice-join");
    expect(join).toBeEnabled();
    expect(join).toHaveAccessibleName(/Join voice chat/);

    fireEvent.click(join);
    await waitFor(() => expect(latest?.status).toBe("active"));

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledWith(VOICE_AUDIO_CONSTRAINTS);
    expect(VOICE_AUDIO_CONSTRAINTS).toEqual({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    expect(bus.sent).toEqual([{ signal: "hello" }]);
    expect(screen.queryByTestId("voice-join")).not.toBeInTheDocument();
    expect(screen.getByTestId("voice-status")).toHaveTextContent("Voice on");

    const track = stream.tracks[0];
    fireEvent.click(screen.getByTestId("voice-mute"));
    expect(track.enabled).toBe(false);
    expect(screen.getByTestId("voice-mute")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("voice-mute")).toHaveAccessibleName("Unmute microphone");
    expect(bus.sent.at(-1)).toEqual({ signal: "mute", muted: true });

    fireEvent.click(screen.getByTestId("voice-mute"));
    expect(track.enabled).toBe(true);
    expect(screen.getByTestId("voice-mute")).toHaveAttribute("aria-pressed", "false");
    expect(bus.sent.at(-1)).toEqual({ signal: "mute", muted: false });

    fireEvent.click(screen.getByTestId("voice-leave"));
    await waitFor(() => expect(latest?.status).toBe("idle"));
    expect(track.stopped).toBe(true);
    expect(bus.sent.at(-1)).toEqual({ signal: "bye" });
    expect(screen.getByTestId("voice-join")).toBeInTheDocument();
  });

  it("explains denied microphone permission and recovers on retry", async () => {
    const bus = makeSignalBus();
    const stream = new FakeMediaStream();
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("denied"), { name: "NotAllowedError" }))
      .mockResolvedValueOnce(stream as unknown as MediaStream);
    render(<HookHarness bus={bus} getUserMedia={getUserMedia} />);

    fireEvent.click(screen.getByTestId("voice-join"));
    await waitFor(() =>
      expect(screen.getByTestId("voice-error")).toHaveTextContent(
        /Microphone access was blocked/,
      ),
    );
    expect(latest?.status).toBe("error");
    expect(bus.sent).toHaveLength(0);
    expect(screen.getByTestId("voice-join")).toHaveTextContent(/Retry voice/);

    fireEvent.click(screen.getByTestId("voice-join"));
    await waitFor(() => expect(latest?.status).toBe("active"));
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("voice-error")).not.toBeInTheDocument();
  });

  it("reports an unsupported browser before prompting for the microphone", async () => {
    const original = globalThis.RTCPeerConnection;
    (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection = undefined;
    try {
      const bus = makeSignalBus();
      const { getUserMedia } = mockMedia();
      render(<HookHarness bus={bus} getUserMedia={getUserMedia} />);
      fireEvent.click(screen.getByTestId("voice-join"));
      await waitFor(() =>
        expect(screen.getByTestId("voice-error")).toHaveTextContent(
          VOICE_UNSUPPORTED_MESSAGE,
        ),
      );
      expect(getUserMedia).not.toHaveBeenCalled();
      expect(latest?.status).toBe("error");
      expect(bus.sent).toHaveLength(0);
    } finally {
      if (original === undefined) {
        delete (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection;
      } else {
        globalThis.RTCPeerConnection = original;
      }
    }
  });
});

describe("useVoiceChat WebRTC mesh signalling", () => {
  it("initiator offers on hello, buffers ICE until answer, attaches remote audio and honors mute/bye", async () => {
    const bus = makeSignalBus();
    const { stream, getUserMedia } = mockMedia();
    const createPeerConnection = mockPeerFactory();
    render(
      <HookHarness
        bus={bus}
        viewer="alice"
        participants={["alice", "bob"]}
        getUserMedia={getUserMedia}
        createPeerConnection={createPeerConnection}
      />,
    );

    fireEvent.click(screen.getByTestId("voice-join"));
    await waitFor(() => expect(latest?.status).toBe("active"));
    // No connection is negotiated until another participant announces voice.
    expect(createPeerConnection).not.toHaveBeenCalled();
    expect(bus.sent).toEqual([{ signal: "hello" }]);

    await bus.emitSignal({ signal: "hello", from: "bob", match_id: "m1" });
    await waitFor(() =>
      expect(bus.sent.some((message) => message.signal === "offer")).toBe(true),
    );
    expect(createPeerConnection).toHaveBeenCalledWith({ iceServers: DEFAULT_ICE_SERVERS });
    expect(FakeRTCPeerConnection.instances).toHaveLength(1);
    const pc = FakeRTCPeerConnection.instances[0];
    expect(pc.addedTracks).toHaveLength(1);
    expect(pc.addedTracks[0].track).toBe(stream.tracks[0]);
    expect(bus.sent.find((message) => message.signal === "offer")).toEqual({
      signal: "offer",
      to: "bob",
      sdp: "v=0 fake offer",
    });

    // Local ICE is relayed with only the strict wire subset of fields.
    await act(async () => {
      pc.emitIce({
        candidate: "candidate:local",
        sdpMid: "0",
        sdpMLineIndex: 1,
        usernameFragment: "ufrag",
        extra: { foundation: "abc", address: "10.0.0.1" },
      });
      await Promise.resolve();
    });
    expect(bus.sent.at(-1)).toEqual({
      signal: "ice",
      to: "bob",
      candidate: {
        candidate: "candidate:local",
        sdpMid: "0",
        sdpMLineIndex: 1,
        usernameFragment: "ufrag",
      },
    });

    // Remote ICE arriving before the answer is buffered, never dropped.
    await bus.emitSignal({
      signal: "ice",
      from: "bob",
      to: "alice",
      candidate: { candidate: "candidate:remote", sdpMid: "0", sdpMLineIndex: 0 },
    });
    expect(pc.candidates).toHaveLength(0);

    await bus.emitSignal({
      signal: "answer",
      from: "bob",
      to: "alice",
      sdp: "v=0 remote answer",
    });
    await waitFor(() =>
      expect(pc.remoteDescription).toEqual({ type: "answer", sdp: "v=0 remote answer" }),
    );
    await waitFor(() =>
      expect(pc.candidates).toEqual([
        { candidate: "candidate:remote", sdpMid: "0", sdpMLineIndex: 0 },
      ]),
    );

    const remoteStream = new FakeMediaStream();
    await act(async () => {
      pc.emitTrack(remoteStream);
    });
    await waitFor(() => expect(screen.getByTestId("voice-audio-sinks")).toBeInTheDocument());
    expect(latest?.remoteStreams.bob).toBe(remoteStream);
    expect(
      screen.getByTestId("voice-audio-sinks").querySelector("audio"),
    ).toBeInTheDocument();

    await act(async () => {
      pc.setConnectionState("connected");
    });
    expect(screen.getByTestId("voice-status")).toHaveTextContent("Voice · 1");

    await bus.emitSignal({ signal: "mute", from: "bob", muted: true });
    expect(screen.getByTestId("voice-status")).toHaveAttribute(
      "title",
      expect.stringContaining("Bob (muted)"),
    );
    await bus.emitSignal({ signal: "mute", from: "bob", muted: false });
    expect(screen.getByTestId("voice-status")).toHaveAttribute(
      "title",
      expect.stringContaining("Bob (connected)"),
    );

    await bus.emitSignal({ signal: "bye", from: "bob" });
    await waitFor(() => expect(pc.closed).toBe(true));
    expect(latest?.peers).toEqual([]);
    expect(latest?.remoteStreams).toEqual({});
    expect(screen.queryByTestId("voice-audio-sinks")).not.toBeInTheDocument();
    expect(screen.getByTestId("voice-status")).toHaveTextContent("Voice on");
  });

  it("responder answers offers and prompts a silent initiator once with hello", async () => {
    const bus = makeSignalBus();
    const { getUserMedia } = mockMedia();
    const createPeerConnection = mockPeerFactory();
    render(
      <HookHarness
        bus={bus}
        viewer="bob"
        participants={["alice", "bob"]}
        getUserMedia={getUserMedia}
        createPeerConnection={createPeerConnection}
      />,
    );

    fireEvent.click(screen.getByTestId("voice-join"));
    await waitFor(() => expect(latest?.status).toBe("active"));
    expect(bus.sent).toEqual([{ signal: "hello" }]);

    await bus.emitSignal({ signal: "hello", from: "alice" });
    expect(bus.sent.filter((message) => message.signal === "hello")).toHaveLength(2);
    expect(FakeRTCPeerConnection.instances).toHaveLength(0);

    // Repeated hello does not ping-pong or create a duplicate peer.
    await bus.emitSignal({ signal: "hello", from: "alice" });
    expect(bus.sent.filter((message) => message.signal === "hello")).toHaveLength(2);
    expect(FakeRTCPeerConnection.instances).toHaveLength(0);

    await bus.emitSignal({
      signal: "offer",
      from: "alice",
      to: "bob",
      sdp: "v=0 remote offer",
    });
    await waitFor(() =>
      expect(bus.sent.some((message) => message.signal === "answer")).toBe(true),
    );
    expect(FakeRTCPeerConnection.instances).toHaveLength(1);
    const pc = FakeRTCPeerConnection.instances[0];
    expect(pc.remoteDescription).toEqual({ type: "offer", sdp: "v=0 remote offer" });
    expect(pc.addedTracks).toHaveLength(1);
    expect(bus.sent.find((message) => message.signal === "answer")).toEqual({
      signal: "answer",
      to: "alice",
      sdp: "v=0 fake answer",
    });
    expect(pc.localDescription).toEqual({ type: "answer", sdp: "v=0 fake answer" });

    await bus.emitSignal({
      signal: "ice",
      from: "alice",
      to: "bob",
      candidate: { candidate: "candidate:remote" },
    });
    await waitFor(() =>
      expect(pc.candidates).toEqual([{ candidate: "candidate:remote" }]),
    );
  });

  it("remembers a hello received before joining and offers immediately on start", async () => {
    const bus = makeSignalBus();
    const { getUserMedia } = mockMedia();
    const createPeerConnection = mockPeerFactory();
    render(
      <HookHarness
        bus={bus}
        viewer="alice"
        participants={["alice", "bob"]}
        getUserMedia={getUserMedia}
        createPeerConnection={createPeerConnection}
      />,
    );

    await bus.emitSignal({ signal: "hello", from: "bob" });
    expect(bus.sent).toHaveLength(0);
    expect(FakeRTCPeerConnection.instances).toHaveLength(0);

    fireEvent.click(screen.getByTestId("voice-join"));
    await waitFor(() => expect(latest?.status).toBe("active"));
    await waitFor(() =>
      expect(bus.sent.some((message) => message.signal === "offer")).toBe(true),
    );
    expect(bus.sent[0]).toEqual({ signal: "hello" });
    expect(bus.sent[1]).toEqual({
      signal: "offer",
      to: "bob",
      sdp: "v=0 fake offer",
    });
  });

  it("ignores non-participant and misaddressed signals and cleans up on unmount", async () => {
    const bus = makeSignalBus();
    const { stream, getUserMedia } = mockMedia();
    const createPeerConnection = mockPeerFactory();
    const view = render(
      <HookHarness
        bus={bus}
        viewer="alice"
        participants={["alice", "bob"]}
        getUserMedia={getUserMedia}
        createPeerConnection={createPeerConnection}
      />,
    );

    fireEvent.click(screen.getByTestId("voice-join"));
    await waitFor(() => expect(latest?.status).toBe("active"));

    await bus.emitSignal({ signal: "hello", from: "mallory" });
    await bus.emitSignal({ signal: "offer", from: "mallory", to: "alice", sdp: "v=0" });
    await bus.emitSignal({
      signal: "answer",
      from: "bob",
      to: "carol",
      sdp: "v=0",
    });
    expect(FakeRTCPeerConnection.instances).toHaveLength(0);
    expect(bus.sent.filter((message) => message.signal === "offer")).toHaveLength(0);

    view.unmount();
    expect(stream.tracks[0].stopped).toBe(true);
    expect(bus.sent.at(-1)).toEqual({ signal: "bye" });
  });

  it("drops a failed peer connection and removes its audio", async () => {
    const bus = makeSignalBus();
    const { getUserMedia } = mockMedia();
    const createPeerConnection = mockPeerFactory();
    render(
      <HookHarness
        bus={bus}
        viewer="bob"
        participants={["alice", "bob"]}
        getUserMedia={getUserMedia}
        createPeerConnection={createPeerConnection}
      />,
    );
    fireEvent.click(screen.getByTestId("voice-join"));
    await waitFor(() => expect(latest?.status).toBe("active"));
    await bus.emitSignal({
      signal: "offer",
      from: "alice",
      to: "bob",
      sdp: "v=0 remote offer",
    });
    await waitFor(() =>
      expect(bus.sent.some((message) => message.signal === "answer")).toBe(true),
    );
    const pc = FakeRTCPeerConnection.instances[0];
    const remoteStream = new FakeMediaStream();
    await act(async () => {
      pc.emitTrack(remoteStream);
    });
    await waitFor(() => expect(latest?.remoteStreams.alice).toBe(remoteStream));

    await act(async () => {
      pc.setConnectionState("failed");
    });
    expect(pc.closed).toBe(true);
    expect(latest?.peers).toEqual([]);
    expect(latest?.remoteStreams).toEqual({});
    expect(screen.queryByTestId("voice-audio-sinks")).not.toBeInTheDocument();
  });
});

describe("OnlineMatchRoom voice integration", () => {
  const views = fixture as unknown as { matchId: string; lobby_host: MatchView };
  const SESSION: Session = {
    token: "access-token-1",
    refreshToken: "refresh-token-1",
    playerId: "player-host",
    username: "astra",
    displayName: "Astra",
  };

  let ws: ReturnType<typeof installWebSocket>;
  let originalPeerConnection: typeof RTCPeerConnection | undefined;
  let originalMediaDevices: PropertyDescriptor | undefined;

  beforeEach(() => {
    ws = installWebSocket();
    originalPeerConnection = (globalThis as { RTCPeerConnection?: typeof RTCPeerConnection })
      .RTCPeerConnection;
    (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection =
      FakeRTCPeerConnection as unknown as typeof RTCPeerConnection;
    originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  });

  afterEach(() => {
    ws.restore();
    if (originalPeerConnection === undefined) {
      delete (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection;
    } else {
      globalThis.RTCPeerConnection = originalPeerConnection;
    }
    if (originalMediaDevices) {
      Object.defineProperty(navigator, "mediaDevices", originalMediaDevices);
    } else {
      delete (navigator as { mediaDevices?: unknown }).mediaDevices;
    }
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("joins voice from the lobby, relays signalling over the match socket and isolates voice errors", async () => {
    installFetch(() => undefined);
    FakeRTCPeerConnection.reset();
    const stream = new FakeMediaStream();
    const getUserMedia = vi.fn(async () => stream as unknown as MediaStream);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });

    render(
      <OnlineMatchRoom
        session={SESSION}
        matchId={views.matchId}
        initialMatch={views.lobby_host}
        onLeave={vi.fn()}
        onSessionExpired={vi.fn()}
      />,
    );

    expect(screen.getByTestId("lobby-screen")).toBeInTheDocument();
    const socket = FakeWebSocket.instances[0];
    await act(async () => {
      socket.open();
      await Promise.resolve();
    });

    const join = screen.getByTestId("voice-join");
    expect(join).toBeEnabled();
    expect(join).toHaveAccessibleName(/Join voice chat/);

    fireEvent.click(join);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      const hello = socket
        .messages()
        .find((message) => message.type === "voice_signal");
      expect(hello?.payload).toEqual({ signal: "hello" });
    });

    // Voice signalling errors must not surface as gameplay/lobby errors.
    await act(async () => {
      socket.emit({
        type: "error",
        clientMsgId: "voice-error-1",
        payload: { code: "VOICE_TARGET_OFFLINE", message: "Peer offline", details: {} },
      });
      await Promise.resolve();
    });
    expect(screen.queryByTestId("lobby-error")).not.toBeInTheDocument();

    // Another participant's offer is answered over the same match socket.
    await act(async () => {
      socket.emit({
        type: "voice_signal",
        payload: {
          match_id: views.matchId,
          from: "player-2",
          to: "player-host",
          signal: "offer",
          sdp: "v=0 remote offer",
        },
      });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => {
      const answer = socket
        .messages()
        .find(
          (message) =>
            message.type === "voice_signal" &&
            (message.payload as { signal?: string } | undefined)?.signal === "answer",
        );
      expect(answer?.payload).toEqual({
        signal: "answer",
        to: "player-2",
        sdp: "v=0 fake answer",
      });
    });
    expect(socket.messages().filter((message) => message.type === "action")).toHaveLength(0);

    fireEvent.click(screen.getByTestId("voice-leave"));
    await waitFor(() => {
      const voiceMessages = socket
        .messages()
        .filter((message) => message.type === "voice_signal");
      expect(voiceMessages.at(-1)?.payload).toEqual({ signal: "bye" });
    });
    expect(stream.tracks[0].stopped).toBe(true);
  });
});
