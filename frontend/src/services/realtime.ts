/* Realtime WebSocket client for the authoritative match channel.

The client never computes gameplay outcomes: it forwards typed actions with
idempotency keys (``clientMsgId``), applies server snapshots, and reconnects
with exponential backoff while resuming from the last seen event sequence so
missed events are replayed by the server on reconnect.
*/

import type {
  ActionResponse,
  ArenaCancelledPayload,
  ClientActionPayload,
  ErrorPayload,
  EventView,
  PresencePayload,
  ServerEnvelope,
  SyncPayload,
  VoiceSignalPayload,
  VoiceSignalRequest,
} from "@/types";

export type ConnectionStatus =
  | "idle"
  | "connecting"
  | "open"
  | "reconnecting"
  | "closed";

export interface WebSocketLike {
  readonly readyState: number;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code?: number; reason?: string; wasClean?: boolean }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface MatchSocketHandlers {
  onSync?: (payload: SyncPayload) => void;
  onStateSync?: (payload: SyncPayload) => void;
  onArenaCancelled?: (payload: ArenaCancelledPayload) => void;
  onAck?: (payload: ActionResponse, clientMsgId: string | null) => void;
  onError?: (payload: ErrorPayload, clientMsgId: string | null) => void;
  onPresence?: (payload: PresencePayload) => void;
  onVoiceSignal?: (payload: VoiceSignalPayload) => void;
  onStatus?: (status: ConnectionStatus, detail: { attempt: number; code?: number }) => void;
  onPong?: (serverTime: string | null) => void;
}

export interface MatchSocketOptions extends MatchSocketHandlers {
  /** Build the connection URL for a given resume sequence number. */
  urlFor: (sinceSeq: number) => string;
  initialSinceSeq?: number;
  /** Injectable WebSocket constructor / factory (tests use a fake). */
  webSocketFactory?: WebSocketFactory;
  /** Automatic reconnect with backoff. Disabled only for deterministic tests. */
  autoReconnect?: boolean;
  reconnectDelaysMs?: number[];
  /** Injectable id generator for clientMsgId. */
  idFactory?: () => string;
  pingIntervalMs?: number;
  heartbeatTimeoutMs?: number;
  WebSocketCtor?: typeof WebSocket;
}

const TERMINAL_CLOSE_CODES = new Set([4401, 4403, 4404]);
const WS_OPEN = 1;

function defaultSocketFactory(url: string): WebSocketLike {
  const Ctor = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (!Ctor) {
    throw new Error("WebSocket is not available in this environment");
  }
  return new Ctor(url) as unknown as WebSocketLike;
}

export class MatchSocket {
  private readonly options: MatchSocketOptions;
  private readonly handlers: MatchSocketHandlers;
  private readonly factory: WebSocketFactory;
  private socket: WebSocketLike | null = null;
  private status: ConnectionStatus = "idle";
  private manuallyClosed = false;
  private attempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastActivityAt = 0;
  private lastSeq: number;
  private counter = 0;

  constructor(options: MatchSocketOptions) {
    this.options = options;
    this.handlers = {
      onSync: options.onSync,
      onStateSync: options.onStateSync,
      onArenaCancelled: options.onArenaCancelled,
      onAck: options.onAck,
      onError: options.onError,
      onPresence: options.onPresence,
      onVoiceSignal: options.onVoiceSignal,
      onStatus: options.onStatus,
      onPong: options.onPong,
    };
    this.factory =
      options.webSocketFactory ??
      (options.WebSocketCtor
        ? (url) => new options.WebSocketCtor!(url) as unknown as WebSocketLike
        : defaultSocketFactory);
    this.lastSeq = Math.max(0, options.initialSinceSeq ?? 0);
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  getLastSeq(): number {
    return this.lastSeq;
  }

  setLastSeq(seq: number): void {
    if (Number.isFinite(seq)) this.lastSeq = Math.max(this.lastSeq, Math.floor(seq));
  }

  connect(): void {
    if (this.status === "open" || this.status === "connecting") return;
    this.manuallyClosed = false;
    this.openSocket();
  }

  /** Permanently close the channel (no automatic reconnect). */
  disconnect(): void {
    this.manuallyClosed = true;
    this.clearTimers();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.onerror = null;
      try {
        socket.close(1000, "client closed");
      } catch {
        // ignore close errors
      }
    }
    this.setStatus("closed");
  }

  private setStatus(status: ConnectionStatus, code?: number): void {
    if (this.status === status && status !== "reconnecting") return;
    this.status = status;
    this.handlers.onStatus?.(status, { attempt: this.attempts, ...(code !== undefined ? { code } : {}) });
  }

  private openSocket(): void {
    this.setStatus(this.attempts > 0 ? "reconnecting" : "connecting");
    let socket: WebSocketLike;
    try {
      socket = this.factory(this.options.urlFor(this.lastSeq));
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;

    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.attempts = 0;
      this.lastActivityAt = Date.now();
      this.setStatus("open");
      this.startHeartbeat();
    };

    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      this.lastActivityAt = Date.now();
      this.handleRawMessage(event.data);
    };

    socket.onerror = () => {
      // The close handler drives reconnection; errors alone are not terminal.
    };

    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.stopHeartbeat();
      const code = event?.code;
      if (this.manuallyClosed || (code !== undefined && TERMINAL_CLOSE_CODES.has(code))) {
        this.manuallyClosed = true;
        this.attempts = 0;
        this.setStatus("closed", code);
        this.handlers.onError?.(
          {
            code:
              code === 4401
                ? "SESSION_EXPIRED"
                : code === 4403
                  ? "FORBIDDEN"
                  : code === 4404
                    ? "MATCH_NOT_FOUND"
                    : "CONNECTION_CLOSED",
            message:
              code === 4401
                ? "Your session expired. Sign in again to reconnect."
                : code === 4403
                  ? "You are not a participant in this match."
                  : code === 4404
                    ? "This match is no longer available."
                    : "The realtime channel was closed.",
            details: code !== undefined ? { close_code: code } : {},
          },
          null,
        );
        return;
      }
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.manuallyClosed) return;
    if (this.options.autoReconnect === false) {
      this.setStatus("closed");
      return;
    }
    const delays = this.options.reconnectDelaysMs ?? [500, 1000, 2000, 4000, 8000];
    const delay = delays[Math.min(this.attempts, delays.length - 1)];
    this.attempts += 1;
    this.setStatus("reconnecting");
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.manuallyClosed) return;
      this.openSocket();
    }, delay);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    const interval = this.options.pingIntervalMs ?? 20_000;
    const timeout = this.options.heartbeatTimeoutMs ?? 50_000;
    this.pingTimer = setInterval(() => {
      if (this.status !== "open") return;
      if (Date.now() - this.lastActivityAt > timeout) {
        // Dead connection: force a close so the reconnect flow runs.
        try {
          this.socket?.close(4000, "heartbeat timeout");
        } catch {
          // ignore
        }
        return;
      }
      this.sendRaw({
        type: "ping",
        clientMsgId: `ping-${++this.counter}`,
      });
    }, interval);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearTimers(): void {
    this.stopHeartbeat();
  }

  private sendRaw(message: Record<string, unknown>): boolean {
    const socket = this.socket;
    if (!socket || this.status !== "open" || socket.readyState !== WS_OPEN) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  private nextClientMessageId(): string {
    if (this.options.idFactory) return this.options.idFactory();
    this.counter += 1;
    const random =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    return `c-${Date.now().toString(36)}-${this.counter}-${random}`;
  }

  /**
   * Send an idempotent action. Returns ``null`` when the socket is not open so
   * the caller can fall back to REST (or ask the player to retry).
   */
  sendAction(
    action: ClientActionPayload["action"],
    options: Omit<ClientActionPayload, "action"> = {},
  ): { clientMsgId: string } | null {
    if (this.status !== "open") return null;
    const clientMsgId = this.nextClientMessageId();
    const payload: ClientActionPayload = { action };
    if (options.expected_version !== undefined) payload.expected_version = options.expected_version;
    if (options.token_index !== undefined) payload.token_index = options.token_index;
    if (options.route !== undefined) payload.route = options.route;
    if (options.team_id !== undefined) payload.team_id = options.team_id;
    if (options.reason !== undefined) payload.reason = options.reason;
    const sent = this.sendRaw({ type: "action", clientMsgId, payload });
    return sent ? { clientMsgId } : null;
  }

  requestResync(sinceSeq?: number): string | null {
    const clientMsgId = this.nextClientMessageId();
    const sent = this.sendRaw({
      type: "resync",
      clientMsgId,
      payload: { since_seq: sinceSeq ?? this.lastSeq },
    });
    return sent ? clientMsgId : null;
  }

  /**
   * Send a WebRTC voice signalling payload. Returns ``false`` when the socket
   * is not open so the voice hook can wait for the next reconnect. Signalling
   * is separate from gameplay actions and never uses the action idempotency
   * fallback path.
   */
  sendVoiceSignal(payload: VoiceSignalRequest): boolean {
    if (this.status !== "open") return false;
    const clientMsgId = this.nextClientMessageId();
    const body: Record<string, unknown> = { signal: payload.signal };
    if (payload.to !== undefined) body.to = payload.to;
    if (payload.sdp !== undefined) body.sdp = payload.sdp;
    if (payload.candidate !== undefined) body.candidate = payload.candidate;
    if (payload.muted !== undefined) body.muted = payload.muted;
    return this.sendRaw({ type: "voice_signal", clientMsgId, payload: body });
  }

  sendPing(): boolean {
    return this.sendRaw({ type: "ping", clientMsgId: `ping-${++this.counter}` });
  }

  private handleRawMessage(data: unknown): void {
    let message: ServerEnvelope;
    try {
      const text = typeof data === "string" ? data : String(data);
      message = JSON.parse(text) as ServerEnvelope;
    } catch {
      return;
    }
    if (!message || typeof message !== "object" || typeof message.type !== "string") return;
    const clientMsgId = typeof message.clientMsgId === "string" ? message.clientMsgId : null;

    switch (message.type) {
      case "sync": {
        const payload = message.payload as SyncPayload;
        this.lastSeq = Math.max(this.lastSeq, Number(payload?.last_event_seq ?? 0));
        this.handlers.onSync?.(payload);
        break;
      }
      case "state_sync": {
        const payload = message.payload as SyncPayload;
        const events: EventView[] = Array.isArray(payload?.events) ? payload.events : [];
        const firstSeq = events.length > 0 ? Number(events[0]?.seq ?? 0) : null;
        if (firstSeq !== null && firstSeq > this.lastSeq + 1) {
          // A gap was detected (e.g. after a half-open reconnect); ask for the
          // missing events instead of applying an incomplete history.
          this.requestResync(this.lastSeq);
        }
        this.lastSeq = Math.max(this.lastSeq, Number(payload?.last_event_seq ?? 0));
        this.handlers.onStateSync?.(payload);
        break;
      }
      case "arena_cancelled": {
        const payload = message.payload as ArenaCancelledPayload;
        if (payload && typeof payload === "object") {
          const seq = Number(payload.last_event_seq);
          if (Number.isFinite(seq)) this.lastSeq = Math.max(this.lastSeq, seq);
        }
        this.handlers.onArenaCancelled?.(payload);
        break;
      }
      case "ack": {
        const payload = message.payload as ActionResponse;
        if (payload && typeof payload === "object") {
          // An ack carries the authoritative events and view produced by the
          // action; advance the resume cursor so the matching broadcast frame
          // that follows is not mistaken for a gap.
          const events: EventView[] = Array.isArray(payload.events) ? payload.events : [];
          for (const event of events) {
            const seq = Number(event?.seq);
            if (Number.isFinite(seq)) this.lastSeq = Math.max(this.lastSeq, seq);
          }
          const matchSeq = Number(payload.match?.last_event_seq);
          if (Number.isFinite(matchSeq)) this.lastSeq = Math.max(this.lastSeq, matchSeq);
        }
        this.handlers.onAck?.(payload, clientMsgId);
        break;
      }
      case "error": {
        this.handlers.onError?.(message.payload as ErrorPayload, clientMsgId);
        break;
      }
      case "presence": {
        this.handlers.onPresence?.(message.payload as PresencePayload);
        break;
      }
      case "voice_signal": {
        const payload = message.payload as VoiceSignalPayload | null;
        if (payload && typeof payload === "object" && typeof payload.signal === "string") {
          this.handlers.onVoiceSignal?.(payload);
        }
        break;
      }
      case "pong": {
        const pong = message.payload as { server_time?: string } | null;
        this.handlers.onPong?.(pong?.server_time ?? null);
        break;
      }
      default:
        break;
    }
  }
}
