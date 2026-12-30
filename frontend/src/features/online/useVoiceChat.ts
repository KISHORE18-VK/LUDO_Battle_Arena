/* Live voice chat over WebRTC for online match participants.
 *
 * Audio is peer-to-peer (mesh for 2-12 participants); the existing match
 * WebSocket only relays small WebRTC signalling payloads (`voice_signal`)
 * scoped by the backend to participants of the same match. Microphone access
 * is requested only when the player explicitly joins voice, and is released
 * the moment they leave, switch matches or unmount.
 *
 * Negotiation is deterministic: the participant with the lexicographically
 * smaller player id offers, the other answers. Peers announce availability
 * with `hello`, exchange offer/answer/ICE, report mute state with `mute`, and
 * tear down with `bye`. No gameplay state is read or written here.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  VoiceIceCandidate,
  VoiceSignalPayload,
  VoiceSignalRequest,
} from "@/types";
import type { ConnectionStatus } from "@/services/realtime";

export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export const VOICE_AUDIO_CONSTRAINTS: MediaStreamConstraints = {
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  },
  video: false,
};

export const VOICE_UNSUPPORTED_MESSAGE =
  "Voice chat needs a secure connection (HTTPS or localhost) and a browser with microphone and WebRTC support.";

export type VoiceStatus = "idle" | "requesting" | "active" | "error";

export interface VoicePeer {
  playerId: string;
  state: string;
  muted: boolean;
}

export interface VoiceChatController {
  status: VoiceStatus;
  active: boolean;
  requesting: boolean;
  muted: boolean;
  error: string | null;
  peers: VoicePeer[];
  remoteStreams: Record<string, MediaStream>;
  connectedPeerCount: number;
  start: () => Promise<void>;
  stop: () => void;
  toggleMute: () => void;
  dismissError: () => void;
}

export interface UseVoiceChatOptions {
  matchId: string | null;
  viewerPlayerId: string;
  /** All current match participants (used to ignore stale signals). */
  participantIds: string[];
  connection?: ConnectionStatus;
  sendSignal: (request: VoiceSignalRequest) => boolean;
  subscribeSignals: (listener: (payload: VoiceSignalPayload) => void) => () => void;
  iceServers?: RTCIceServer[];
  /** Test seams; production uses browser `navigator.mediaDevices` / WebRTC. */
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  createPeerConnection?: (config: RTCConfiguration) => RTCPeerConnection;
}

interface PeerRecord {
  playerId: string;
  pc: RTCPeerConnection;
  state: string;
  muted: boolean;
  makingOffer: boolean;
  remoteDescriptionSet: boolean;
}

function configuredIceServers(override?: RTCIceServer[]): RTCIceServer[] {
  if (override && override.length > 0) return override;
  const raw = import.meta.env.VITE_VOICE_ICE_SERVERS;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as RTCIceServer[];
      }
    } catch {
      // Ignore malformed optional env config and fall back to public STUN.
    }
  }
  return DEFAULT_ICE_SERVERS;
}

function candidateToWire(
  candidate: RTCIceCandidate | null | undefined,
): VoiceIceCandidate | null {
  if (!candidate) return null;
  const source =
    typeof candidate.toJSON === "function"
      ? (candidate.toJSON() as Record<string, unknown>)
      : (candidate as unknown as Record<string, unknown>);
  const value = typeof source.candidate === "string" ? source.candidate : "";
  if (!value) return null;
  const wire: VoiceIceCandidate = { candidate: value };
  if (source.sdpMid !== undefined && source.sdpMid !== null) {
    wire.sdpMid = String(source.sdpMid);
  }
  if (typeof source.sdpMLineIndex === "number") {
    wire.sdpMLineIndex = source.sdpMLineIndex;
  }
  if (source.usernameFragment !== undefined && source.usernameFragment !== null) {
    wire.usernameFragment = String(source.usernameFragment);
  }
  return wire;
}

function stopTracks(stream: MediaStream | null): void {
  if (!stream) return;
  try {
    const tracks = typeof stream.getTracks === "function" ? stream.getTracks() : [];
    for (const track of tracks) {
      try {
        if (typeof track.stop === "function") track.stop();
      } catch {
        // Ignore already-stopped tracks.
      }
    }
  } catch {
    // Ignore non-standard streams.
  }
}

async function defaultGetUserMedia(
  constraints: MediaStreamConstraints,
): Promise<MediaStream> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function"
  ) {
    throw Object.assign(new Error("Microphone API unavailable"), {
      name: "NotSupportedError",
    });
  }
  return navigator.mediaDevices.getUserMedia(constraints);
}

function defaultCreatePeerConnection(config: RTCConfiguration): RTCPeerConnection {
  const Ctor = (globalThis as { RTCPeerConnection?: typeof RTCPeerConnection })
    .RTCPeerConnection;
  if (typeof Ctor !== "function") {
    throw Object.assign(new Error("WebRTC unavailable"), {
      name: "NotSupportedError",
    });
  }
  return new Ctor(config);
}

function describeMicrophoneError(cause: unknown): string {
  const name =
    cause && typeof cause === "object" && "name" in cause
      ? String((cause as { name?: unknown }).name ?? "")
      : "";
  switch (name) {
    case "NotSupportedError":
      return VOICE_UNSUPPORTED_MESSAGE;
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "Microphone access was blocked. Allow microphone permission for this site in your browser settings, then try again.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No microphone was found. Connect a microphone and try again.";
    case "NotReadableError":
    case "TrackStartError":
      return "Your microphone is busy or unavailable. Close other apps using it and try again.";
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return "No microphone matches the requested audio settings. Try another input device.";
    default:
      return "Could not start the microphone. Check browser permissions and try again.";
  }
}

export function useVoiceChat(options: UseVoiceChatOptions): VoiceChatController {
  const {
    matchId,
    viewerPlayerId,
    participantIds,
    connection,
    sendSignal,
    subscribeSignals,
    iceServers,
    getUserMedia,
    createPeerConnection,
  } = options;

  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [peers, setPeers] = useState<VoicePeer[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  const viewerIdRef = useRef(viewerPlayerId);
  viewerIdRef.current = viewerPlayerId;
  const participantIdsRef = useRef<Set<string>>(new Set(participantIds));
  participantIdsRef.current = new Set(participantIds);
  const sendSignalRef = useRef(sendSignal);
  sendSignalRef.current = sendSignal;
  const subscribeSignalsRef = useRef(subscribeSignals);
  subscribeSignalsRef.current = subscribeSignals;
  const iceServersRef = useRef<RTCIceServer[]>(configuredIceServers(iceServers));
  iceServersRef.current = configuredIceServers(iceServers);
  const getMediaRef = useRef(getUserMedia);
  getMediaRef.current = getUserMedia;
  const createPcRef = useRef(createPeerConnection);
  createPcRef.current = createPeerConnection;

  const activeRef = useRef(false);
  const mutedRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, PeerRecord>>(new Map());
  const activePeersRef = useRef<Set<string>>(new Set());
  const peerMutedRef = useRef<Map<string, boolean>>(new Map());
  const pendingCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const helloRepliedRef = useRef<Set<string>>(new Set());
  const generationRef = useRef(0);
  const startInFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const previousMatchIdRef = useRef(matchId);

  const publishPeers = useCallback(() => {
    const ids = new Set<string>([
      ...activePeersRef.current,
      ...peersRef.current.keys(),
    ]);
    const list: VoicePeer[] = [...ids]
      .map((playerId) => {
        const record = peersRef.current.get(playerId);
        return {
          playerId,
          state: record ? record.state : "connecting",
          muted:
            peerMutedRef.current.get(playerId) ?? record?.muted ?? false,
        };
      })
      .sort((a, b) => a.playerId.localeCompare(b.playerId));
    setPeers(list);
  }, []);

  const setPeerStream = useCallback((playerId: string, stream: MediaStream) => {
    setRemoteStreams((previous) => ({ ...previous, [playerId]: stream }));
  }, []);

  const clearPeerStream = useCallback((playerId: string) => {
    setRemoteStreams((previous) => {
      if (!(playerId in previous)) return previous;
      const next = { ...previous };
      delete next[playerId];
      return next;
    });
  }, []);

  const destroyPeer = useCallback((playerId: string): boolean => {
    const record = peersRef.current.get(playerId);
    if (!record) return false;
    peersRef.current.delete(playerId);
    record.pc.onicecandidate = null;
    record.pc.ontrack = null;
    record.pc.onconnectionstatechange = null;
    try {
      record.pc.close();
    } catch {
      // Ignore already-closed peer connections.
    }
    return true;
  }, []);

  const closePeer = useCallback(
    (playerId: string): boolean => {
      const destroyed = destroyPeer(playerId);
      clearPeerStream(playerId);
      if (destroyed) publishPeers();
      return destroyed;
    },
    [clearPeerStream, destroyPeer, publishPeers],
  );

  const flushPendingCandidates = useCallback(async (playerId: string) => {
    const record = peersRef.current.get(playerId);
    const pending = pendingCandidatesRef.current.get(playerId);
    if (!record || !pending || pending.length === 0) return;
    pendingCandidatesRef.current.delete(playerId);
    for (const candidate of pending) {
      if (peersRef.current.get(playerId) !== record) return;
      try {
        await record.pc.addIceCandidate(candidate);
      } catch {
        // Ignore candidates that no longer apply after renegotiation.
      }
    }
  }, []);

  const ensurePeer = useCallback(
    (playerId: string): PeerRecord => {
      const existing = peersRef.current.get(playerId);
      if (existing) return existing;
      const factory = createPcRef.current ?? defaultCreatePeerConnection;
      const pc = factory({ iceServers: iceServersRef.current });
      const record: PeerRecord = {
        playerId,
        pc,
        state: pc.connectionState ?? "new",
        muted: peerMutedRef.current.get(playerId) ?? false,
        makingOffer: false,
        remoteDescriptionSet: false,
      };
      peersRef.current.set(playerId, record);

      pc.onicecandidate = (event) => {
        if (!activeRef.current || peersRef.current.get(playerId) !== record) return;
        const candidate = candidateToWire(event.candidate);
        if (candidate) {
          sendSignalRef.current({ signal: "ice", to: playerId, candidate });
        }
      };
      pc.ontrack = (event) => {
        const stream =
          event.streams?.[0] ??
          (event.track && typeof MediaStream !== "undefined"
            ? new MediaStream([event.track])
            : null);
        if (stream) setPeerStream(playerId, stream);
      };
      pc.onconnectionstatechange = () => {
        if (peersRef.current.get(playerId) !== record) return;
        record.state = pc.connectionState ?? "new";
        publishPeers();
        if (record.state === "failed" || record.state === "closed") {
          activePeersRef.current.delete(playerId);
          helloRepliedRef.current.delete(playerId);
          closePeer(playerId);
        }
      };

      const localStream = localStreamRef.current;
      if (localStream) {
        try {
          const tracks =
            typeof localStream.getTracks === "function" ? localStream.getTracks() : [];
          for (const track of tracks) {
            try {
              pc.addTrack(track, localStream);
            } catch {
              // Some mocks/browsers may reject adding a stopped track.
            }
          }
        } catch {
          // No local tracks to add.
        }
      }
      publishPeers();
      return record;
    },
    [closePeer, publishPeers, setPeerStream],
  );

  const makeOffer = useCallback(
    async (playerId: string) => {
      if (!activeRef.current) return;
      const record = ensurePeer(playerId);
      if (record.makingOffer) return;
      const signalingState = (record.pc as { signalingState?: string }).signalingState;
      if (signalingState && signalingState !== "stable") return;
      record.makingOffer = true;
      try {
        const offer = await record.pc.createOffer();
        if (!activeRef.current || peersRef.current.get(playerId) !== record) return;
        const sdp = offer?.sdp ?? "";
        if (!sdp) throw new Error("Empty SDP offer");
        await record.pc.setLocalDescription(offer);
        if (!activeRef.current || peersRef.current.get(playerId) !== record) return;
        sendSignalRef.current({ signal: "offer", to: playerId, sdp });
      } catch {
        if (peersRef.current.get(playerId) === record) {
          activePeersRef.current.delete(playerId);
          closePeer(playerId);
        }
      } finally {
        record.makingOffer = false;
      }
    },
    [closePeer, ensurePeer],
  );

  const handleOffer = useCallback(
    async (from: string, sdp: string) => {
      if (!activeRef.current) return;
      if (peersRef.current.has(from)) closePeer(from);
      const record = ensurePeer(from);
      try {
        await record.pc.setRemoteDescription({ type: "offer", sdp });
        if (!activeRef.current || peersRef.current.get(from) !== record) return;
        record.remoteDescriptionSet = true;
        await flushPendingCandidates(from);
        const answer = await record.pc.createAnswer();
        if (!activeRef.current || peersRef.current.get(from) !== record) return;
        const answerSdp = answer?.sdp ?? "";
        if (!answerSdp) throw new Error("Empty SDP answer");
        await record.pc.setLocalDescription(answer);
        if (!activeRef.current || peersRef.current.get(from) !== record) return;
        sendSignalRef.current({ signal: "answer", to: from, sdp: answerSdp });
      } catch {
        if (peersRef.current.get(from) === record) closePeer(from);
      }
    },
    [closePeer, ensurePeer, flushPendingCandidates],
  );

  const handleAnswer = useCallback(
    async (from: string, sdp: string) => {
      if (!activeRef.current) return;
      const record = peersRef.current.get(from);
      if (!record) return;
      const signalingState = (record.pc as { signalingState?: string }).signalingState;
      if (signalingState && signalingState !== "have-local-offer") return;
      try {
        await record.pc.setRemoteDescription({ type: "answer", sdp });
        if (!activeRef.current || peersRef.current.get(from) !== record) return;
        record.remoteDescriptionSet = true;
        await flushPendingCandidates(from);
      } catch {
        if (peersRef.current.get(from) === record) closePeer(from);
      }
    },
    [closePeer, flushPendingCandidates],
  );

  const handleIce = useCallback(
    async (from: string, candidate: RTCIceCandidateInit) => {
      if (!activeRef.current) return;
      const record = peersRef.current.get(from);
      if (!record || !record.remoteDescriptionSet) {
        const pending = pendingCandidatesRef.current.get(from) ?? [];
        pending.push(candidate);
        pendingCandidatesRef.current.set(from, pending);
        return;
      }
      try {
        await record.pc.addIceCandidate(candidate);
      } catch {
        // Stale or duplicate ICE candidates are harmless.
      }
    },
    [],
  );

  const handleHello = useCallback(
    (from: string) => {
      if (!participantIdsRef.current.has(from)) return;
      activePeersRef.current.add(from);
      publishPeers();
      if (!activeRef.current) return;
      if (peersRef.current.has(from)) return;
      if (viewerIdRef.current.localeCompare(from) < 0) {
        void makeOffer(from);
      } else if (!helloRepliedRef.current.has(from)) {
        // Prompt a silent initiator whose earlier hello might have been missed.
        helloRepliedRef.current.add(from);
        sendSignalRef.current({ signal: "hello" });
      }
    },
    [makeOffer, publishPeers],
  );

  const handleMute = useCallback(
    (from: string, isMuted: boolean) => {
      peerMutedRef.current.set(from, isMuted);
      const record = peersRef.current.get(from);
      if (record) record.muted = isMuted;
      publishPeers();
    },
    [publishPeers],
  );

  const handleRemoteBye = useCallback(
    (from: string) => {
      activePeersRef.current.delete(from);
      peerMutedRef.current.delete(from);
      helloRepliedRef.current.delete(from);
      pendingCandidatesRef.current.delete(from);
      const destroyed = closePeer(from);
      if (!destroyed) publishPeers();
    },
    [closePeer, publishPeers],
  );

  const handleSignal = useCallback(
    (payload: VoiceSignalPayload) => {
      if (!payload || typeof payload !== "object") return;
      const from = typeof payload.from === "string" ? payload.from : "";
      if (!from || from === viewerIdRef.current) return;
      if (payload.to && payload.to !== viewerIdRef.current) return;
      const inMatch = participantIdsRef.current.has(from);
      switch (payload.signal) {
        case "hello":
          if (inMatch) handleHello(from);
          break;
        case "offer":
          if (inMatch && typeof payload.sdp === "string" && payload.sdp) {
            activePeersRef.current.add(from);
            publishPeers();
            void handleOffer(from, payload.sdp);
          }
          break;
        case "answer":
          if (inMatch && typeof payload.sdp === "string" && payload.sdp) {
            void handleAnswer(from, payload.sdp);
          }
          break;
        case "ice":
          if (inMatch && payload.candidate && typeof payload.candidate.candidate === "string") {
            void handleIce(from, payload.candidate);
          }
          break;
        case "mute":
          if (inMatch && typeof payload.muted === "boolean") {
            handleMute(from, payload.muted);
          }
          break;
        case "bye":
          handleRemoteBye(from);
          break;
        default:
          break;
      }
    },
    [
      handleAnswer,
      handleHello,
      handleIce,
      handleMute,
      handleOffer,
      handleRemoteBye,
      publishPeers,
    ],
  );
  const handleSignalRef = useRef(handleSignal);
  handleSignalRef.current = handleSignal;

  const teardown = useCallback(
    (announce: boolean) => {
      const wasActive = activeRef.current;
      activeRef.current = false;
      const stream = localStreamRef.current;
      localStreamRef.current = null;
      mutedRef.current = false;
      if (announce && wasActive) {
        sendSignalRef.current({ signal: "bye" });
      }
      for (const playerId of [...peersRef.current.keys()]) {
        destroyPeer(playerId);
      }
      peersRef.current.clear();
      activePeersRef.current.clear();
      peerMutedRef.current.clear();
      pendingCandidatesRef.current.clear();
      helloRepliedRef.current.clear();
      stopTracks(stream);
    },
    [destroyPeer],
  );

  const start = useCallback(async () => {
    if (activeRef.current || startInFlightRef.current) return;
    startInFlightRef.current = true;
    const generation = ++generationRef.current;
    setError(null);
    setStatus("requesting");

    const supportsMedia =
      Boolean(getMediaRef.current) ||
      (typeof navigator !== "undefined" &&
        Boolean(navigator.mediaDevices?.getUserMedia));
    const supportsPeer =
      Boolean(createPcRef.current) ||
      (typeof globalThis !== "undefined" &&
        typeof (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection ===
          "function");
    if (!supportsMedia || !supportsPeer) {
      startInFlightRef.current = false;
      if (generation !== generationRef.current || !mountedRef.current) return;
      setStatus("error");
      setError(VOICE_UNSUPPORTED_MESSAGE);
      return;
    }

    let stream: MediaStream;
    try {
      const request = getMediaRef.current ?? defaultGetUserMedia;
      stream = await request(VOICE_AUDIO_CONSTRAINTS);
    } catch (cause) {
      startInFlightRef.current = false;
      if (generation !== generationRef.current || !mountedRef.current) return;
      setStatus("error");
      setError(describeMicrophoneError(cause));
      return;
    }

    if (generation !== generationRef.current || !mountedRef.current) {
      stopTracks(stream);
      startInFlightRef.current = false;
      return;
    }

    const audioTracks =
      stream && typeof stream.getAudioTracks === "function"
        ? stream.getAudioTracks()
        : [];
    if (!stream || audioTracks.length === 0) {
      stopTracks(stream);
      startInFlightRef.current = false;
      setStatus("error");
      setError("No microphone audio track was found. Check your microphone and try again.");
      return;
    }

    localStreamRef.current = stream;
    activeRef.current = true;
    mutedRef.current = false;
    helloRepliedRef.current.clear();
    setMuted(false);
    setStatus("active");
    startInFlightRef.current = false;

    sendSignalRef.current({ signal: "hello" });

    // Peers that announced themselves before we joined voice are already in
    // activePeersRef; initiators offer immediately instead of waiting.
    const viewer = viewerIdRef.current;
    for (const peerId of [...activePeersRef.current]) {
      if (!participantIdsRef.current.has(peerId)) continue;
      if (viewer.localeCompare(peerId) < 0) void makeOffer(peerId);
    }
    publishPeers();
  }, [makeOffer, publishPeers]);

  const stop = useCallback(() => {
    generationRef.current += 1;
    startInFlightRef.current = false;
    teardown(true);
    if (!mountedRef.current) return;
    setStatus("idle");
    setMuted(false);
    setError(null);
    setPeers([]);
    setRemoteStreams({});
  }, [teardown]);

  const toggleMute = useCallback(() => {
    if (!activeRef.current) return;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    const stream = localStreamRef.current;
    if (stream && typeof stream.getAudioTracks === "function") {
      for (const track of stream.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }
    sendSignalRef.current({ signal: "mute", muted: nextMuted });
  }, []);

  const dismissError = useCallback(() => {
    setError(null);
    setStatus((previous) => (previous === "error" ? "idle" : previous));
  }, []);

  // Subscribe once; latest handler is read through a ref.
  useEffect(() => {
    return subscribeSignalsRef.current((payload) => {
      handleSignalRef.current(payload);
    });
  }, []);

  // If the signalling socket reconnects while voice is active, re-announce
  // availability and muted state so peers can (re)establish P2P audio.
  const wasConnectionOpenRef = useRef(connection === "open");
  useEffect(() => {
    const wasOpen = wasConnectionOpenRef.current;
    wasConnectionOpenRef.current = connection === "open";
    if (wasOpen || connection !== "open" || !activeRef.current) return;
    sendSignalRef.current({ signal: "hello" });
    if (mutedRef.current) sendSignalRef.current({ signal: "mute", muted: true });
    const viewer = viewerIdRef.current;
    for (const peerId of [...activePeersRef.current]) {
      if (!participantIdsRef.current.has(peerId)) continue;
      if (viewer.localeCompare(peerId) < 0 && !peersRef.current.has(peerId)) {
        void makeOffer(peerId);
      }
    }
  }, [connection, makeOffer]);

  // Release microphone and close all peer connections on unmount.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      startInFlightRef.current = false;
      teardown(true);
    };
  }, [teardown]);

  // Match switches are handled defensively (OnlineMatchRoom is keyed too).
  useEffect(() => {
    if (previousMatchIdRef.current === matchId) return;
    previousMatchIdRef.current = matchId;
    generationRef.current += 1;
    startInFlightRef.current = false;
    teardown(true);
    setStatus("idle");
    setMuted(false);
    setError(null);
    setPeers([]);
    setRemoteStreams({});
  }, [matchId, teardown]);

  const connectedPeerCount = peers.filter((peer) => peer.state === "connected").length;

  return {
    status,
    active: status === "active",
    requesting: status === "requesting",
    muted,
    error,
    peers,
    remoteStreams,
    connectedPeerCount,
    start,
    stop,
    toggleMute,
    dismissError,
  };
}
