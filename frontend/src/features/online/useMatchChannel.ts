/* Authoritative realtime match channel hook.
 *
 * Wraps :class:`MatchSocket` with snapshot application, event deduplication,
 * idempotent action submission (WebSocket first, REST fallback with the same
 * clientMsgId), a timeout-based REST rescue if an ack is lost, presence
 * patches and automatic state refresh on conflicts. No gameplay is computed
 * here: every snapshot comes from the backend.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ActionResponse,
  ArenaCancelledPayload,
  ErrorPayload,
  EventView,
  MatchView,
  PresencePayload,
  SyncPayload,
  VoiceSignalPayload,
  VoiceSignalRequest,
} from "@/types";
import {
  ApiError,
  matchApi,
  websocketUrl,
  type ActionName,
  type ActionRequestFields,
} from "@/services/api";
import { MatchSocket, type ConnectionStatus } from "@/services/realtime";
import { mergeEvents } from "@/game/events";
import {
  canRefreshSession,
  loadSession,
  refreshSessionAccessToken,
} from "@/features/online/session";

export interface UseMatchChannelOptions {
  matchId: string;
  token: string;
  initialMatch?: MatchView | null;
  onSessionExpired?: () => void;
}

export interface MatchChannel {
  match: MatchView | null;
  events: EventView[];
  connection: ConnectionStatus;
  loading: boolean;
  submitting: boolean;
  error: string | null;
  notice: string | null;
  dismissError: () => void;
  sendAction: (action: ActionName, fields?: ActionRequestFields) => Promise<boolean>;
  startMatch: () => Promise<boolean>;
  addBot: (options?: { teamId?: string; seat?: number; displayName?: string }) => Promise<boolean>;
  cancelMatch: (reason?: string) => Promise<boolean>;
  resync: () => void;
  refresh: () => Promise<void>;
  sendVoiceSignal: (payload: VoiceSignalRequest) => boolean;
  subscribeVoiceSignals: (listener: (payload: VoiceSignalPayload) => void) => () => void;
}

const AUTH_EXPIRED_CODES = new Set(["SESSION_EXPIRED", "AUTH_EXPIRED"]);
const TERMINAL_CONNECTION_CODES = new Set([
  "SESSION_EXPIRED",
  "AUTH_EXPIRED",
  "FORBIDDEN",
  "MATCH_NOT_FOUND",
  "CONNECTION_CLOSED",
]);

/** Voice signalling errors must never surface as gameplay errors or clear actions. */
const VOICE_ERROR_CODES = new Set(["INVALID_VOICE_PAYLOAD", "VOICE_TARGET_OFFLINE"]);

const CONFLICT_CODES = new Set([
  "STALE_STATE",
  "CONCURRENT_UPDATE",
  "NOT_YOUR_TURN",
  "NOT_AWAITING_ROLL",
  "NOT_AWAITING_MOVE",
  "NO_PENDING_ROLL",
  "MATCH_COMPLETE",
  "INVALID_ACTION",
  "INVALID_ROUTE",
  "DECISION_EXPIRED",
]);

const RESCUE_TIMEOUT_MS = 6000;

let messageCounter = 0;

function nextClientMessageId(): string {
  messageCounter += 1;
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `c-${Date.now().toString(36)}-${messageCounter}-${random}`;
}

interface PendingAction {
  clientMsgId: string;
  action: ActionName;
  fields: ActionRequestFields;
  timer: ReturnType<typeof setTimeout> | null;
  rescuing: boolean;
}

export function useMatchChannel({
  matchId,
  token,
  initialMatch = null,
  onSessionExpired,
}: UseMatchChannelOptions): MatchChannel {
  const [match, setMatch] = useState<MatchView | null>(initialMatch);
  const matchRef = useRef<MatchView | null>(initialMatch);
  const [events, setEvents] = useState<EventView[]>([]);
  const [connection, setConnection] = useState<ConnectionStatus>("idle");
  const [loading, setLoading] = useState<boolean>(!initialMatch);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The active access token can be replaced by a silent refresh; changing it
  // reconnects the WebSocket and re-runs REST calls with the rotated token.
  const [activeToken, setActiveToken] = useState(token);
  useEffect(() => {
    setActiveToken(token);
  }, [token]);

  const socketRef = useRef<MatchSocket | null>(null);
  const voiceListenersRef = useRef<Set<(payload: VoiceSignalPayload) => void>>(new Set());
  const pendingRef = useRef<PendingAction | null>(null);
  const cancellingRef = useRef(false);
  const hadOpenRef = useRef(false);
  const hadDisconnectRef = useRef(false);
  const expiryNotifiedRef = useRef(false);
  const refreshInFlightRef = useRef(false);
  const optionsRef = useRef({ matchId, token: activeToken, onSessionExpired });
  optionsRef.current = { matchId, token: activeToken, onSessionExpired };

  const expireSession = useCallback(() => {
    if (expiryNotifiedRef.current) return;
    expiryNotifiedRef.current = true;
    optionsRef.current.onSessionExpired?.();
  }, []);

  /**
   * A 401 / WS 4401 / SESSION_EXPIRED may be recoverable through the stored
   * refresh token. Try a single-flight refresh first; only end the local
   * session when no refresh is possible or it is rejected.
   */
  const recoverAuth = useCallback(
    (failedToken: string) => {
      const stored = loadSession();
      if (stored && stored.token && stored.token !== failedToken) {
        expiryNotifiedRef.current = false;
        setActiveToken(stored.token);
        return;
      }
      if (!canRefreshSession()) {
        expireSession();
        return;
      }
      if (refreshInFlightRef.current) return;
      refreshInFlightRef.current = true;
      void refreshSessionAccessToken()
        .then((fresh) => {
          refreshInFlightRef.current = false;
          if (!fresh) {
            expireSession();
            return;
          }
          expiryNotifiedRef.current = false;
          if (fresh !== optionsRef.current.token) setActiveToken(fresh);
        })
        .catch(() => {
          refreshInFlightRef.current = false;
          expireSession();
        });
    },
    [expireSession],
  );

  useEffect(() => {
    expiryNotifiedRef.current = false;
  }, [activeToken]);

  const applyMatch = useCallback((next: MatchView) => {
    const current = matchRef.current;
    if (current?.status === "CANCELLED" && next.status !== "CANCELLED") {
      return;
    }
    if (
      current &&
      (next.state_version < current.state_version ||
        (next.state_version === current.state_version && next.last_event_seq < current.last_event_seq))
    ) {
      return;
    }
    matchRef.current = next;
    setMatch(next);
  }, []);

  const applyEvents = useCallback((incoming: EventView[] | undefined) => {
    if (!incoming || incoming.length === 0) return;
    setEvents((previous) => mergeEvents(previous, incoming));
  }, []);

  const clearPending = useCallback(() => {
    const pending = pendingRef.current;
    if (pending?.timer) clearTimeout(pending.timer);
    pendingRef.current = null;
    setSubmitting(false);
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    const { matchId: id, token: authToken } = optionsRef.current;
    try {
      const fresh = await matchApi.get(id, authToken);
      applyMatch(fresh);
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.status === 401) {
          recoverAuth(authToken);
          return;
        }
        setError(cause.message);
      } else {
        setError("Unable to refresh the battle state.");
      }
    }
  }, [applyMatch, recoverAuth]);

  /** Rescue an unanswered WebSocket action through REST using the same idempotency key. */
  const rescuePendingViaRest = useCallback(
    async (pending: PendingAction, silentIfMissing = false): Promise<void> => {
      if (pending.rescuing) return;
      pending.rescuing = true;
      const { matchId: id, token: authToken } = optionsRef.current;
      try {
        const response = await matchApi.act(id, pending.action, pending.clientMsgId, pending.fields, authToken);
        applyMatch(response.match);
        applyEvents(response.events);
        if (pendingRef.current === pending) clearPending();
      } catch (cause) {
        if (pendingRef.current === pending) clearPending();
        if (cause instanceof ApiError) {
          if (cause.status === 401) {
            recoverAuth(authToken);
            return;
          }
          if (!silentIfMissing || cause.code !== "ACTION_IN_FLIGHT") {
            setError(cause.message);
          }
          if (CONFLICT_CODES.has(cause.code)) void refresh();
        } else if (!silentIfMissing) {
          setError("Unable to reach the arena server.");
        }
      }
    },
    [applyEvents, applyMatch, clearPending, refresh, recoverAuth],
  );

  // Main channel lifecycle: initial REST load (when needed) + WebSocket.
  useEffect(() => {
    let cancelled = false;
    if (initialMatch) {
      setMatch(initialMatch);
      matchRef.current = initialMatch;
      setLoading(false);
    } else {
      setLoading(true);
      matchApi
        .get(matchId, activeToken)
        .then((fresh) => {
          if (cancelled) return;
          applyMatch(fresh);
        })
        .catch((cause: unknown) => {
          if (cancelled) return;
          if (cause instanceof ApiError) {
            if (cause.status === 401) {
              recoverAuth(activeToken);
              return;
            }
            setError(cause.message);
          } else {
            setError("Unable to load this battle.");
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    const handleServerError = (payload: ErrorPayload) => {
      if (TERMINAL_CONNECTION_CODES.has(payload.code)) {
        if (AUTH_EXPIRED_CODES.has(payload.code)) {
          recoverAuth(optionsRef.current.token);
          return;
        }
        setError(payload.message || payload.code);
        return;
      }
      // Errors matching the in-flight action (or unsolicited) are surfaced.
      setError(payload.message || payload.code);
      if (CONFLICT_CODES.has(payload.code)) {
        void refresh();
      }
    };

    const socket = new MatchSocket({
      urlFor: (sinceSeq) => websocketUrl(matchId, activeToken, sinceSeq),
      initialSinceSeq: 0,
      onStatus: (status: ConnectionStatus) => {
        if (cancelled) return;
        setConnection(status);
        if (status === "open") {
          if (hadDisconnectRef.current) {
            setNotice("Connection restored — battle state synced.");
          }
          hadOpenRef.current = true;
          hadDisconnectRef.current = false;
        } else if (status === "reconnecting" || status === "closed") {
          if (hadOpenRef.current) hadDisconnectRef.current = true;
          // If an action was sent over a socket that just dropped, rescue it via
          // REST with the same clientMsgId (idempotent on the server).
          const pending = pendingRef.current;
          if (pending && !pending.rescuing && status === "reconnecting") {
            void rescuePendingViaRest(pending);
          }
        }
      },
      onSync: (payload: SyncPayload) => {
        if (cancelled) return;
        if (payload.match) applyMatch(payload.match);
        applyEvents(payload.events);
        clearPending();
        if (payload.reason === "resync" || payload.reason === "connected") {
          if (hadDisconnectRef.current || payload.reason === "resync") {
            setNotice("Battle state synchronized.");
          }
        }
        setConnection("open");
      },
      onStateSync: (payload: SyncPayload) => {
        if (cancelled) return;
        if (payload.match) applyMatch(payload.match);
        applyEvents(payload.events);
        if (payload.match?.status === "CANCELLED") clearPending();
      },
      onArenaCancelled: (payload: ArenaCancelledPayload) => {
        if (cancelled) return;
        if (payload?.match) {
          applyMatch(payload.match);
        } else if (matchRef.current && payload?.match_id === matchRef.current.match_id) {
          // Older payload without an embedded view: confirm with REST.
          void refresh();
        }
        clearPending();
      },
      onAck: (payload: ActionResponse, clientMsgId: string | null) => {
        if (cancelled) return;
        if (clientMsgId && pendingRef.current && pendingRef.current.clientMsgId !== clientMsgId) {
          // Ack for an older timed-out action: still apply the authoritative view.
          if (payload?.match) applyMatch(payload.match);
          applyEvents(payload?.events);
          return;
        }
        if (payload?.match) applyMatch(payload.match);
        applyEvents(payload?.events);
        clearPending();
      },
      onError: (payload: ErrorPayload, clientMsgId: string | null) => {
        if (cancelled) return;
        // Voice signalling failures (offline target, malformed handshake) are
        // isolated from the game channel: never clear an action or show a
        // gameplay error banner for them.
        if (VOICE_ERROR_CODES.has(payload.code)) return;
        if (!clientMsgId || !pendingRef.current || pendingRef.current.clientMsgId === clientMsgId) {
          clearPending();
        }
        handleServerError(payload);
      },
      onVoiceSignal: (payload: VoiceSignalPayload) => {
        if (cancelled) return;
        for (const listener of [...voiceListenersRef.current]) {
          try {
            listener(payload);
          } catch {
            // A voice listener must never break match state handling.
          }
        }
      },
      onPresence: (payload: PresencePayload) => {
        if (cancelled) return;
        const current = matchRef.current;
        if (!current) return;
        const next: MatchView = {
          ...current,
          presence: {
            ...current.presence,
            [payload.player_id]: {
              online: payload.online,
              offline_since: payload.offline_since,
              reconnect_deadline: payload.reconnect_deadline,
            },
          },
        };
        applyMatch(next);
      },
    });
    socketRef.current = socket;
    socket.connect();

    return () => {
      cancelled = true;
      const pending = pendingRef.current;
      if (pending?.timer) clearTimeout(pending.timer);
      pendingRef.current = null;
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, activeToken]);

  const sendAction = useCallback(
    async (action: ActionName, fields: ActionRequestFields = {}): Promise<boolean> => {
      if (pendingRef.current) return false;
      const { matchId: id, token: authToken } = optionsRef.current;
      const clientMsgId = nextClientMessageId();
      const socket = socketRef.current;
      setError(null);
      setNotice(null);

      const pending: PendingAction = { clientMsgId, action, fields, timer: null, rescuing: false };
      setSubmitting(true);

      const sentOverSocket = socket?.sendAction(action, fields) ?? null;
      if (sentOverSocket) {
        pending.clientMsgId = sentOverSocket.clientMsgId;
        pendingRef.current = pending;
        pending.timer = setTimeout(() => {
          if (pendingRef.current === pending) {
            void rescuePendingViaRest(pending);
          }
        }, RESCUE_TIMEOUT_MS);
        return true;
      }

      // Socket not open: REST fallback with the same idempotency key.
      try {
        const response = await matchApi.act(id, action, clientMsgId, fields, authToken);
        applyMatch(response.match);
        applyEvents(response.events);
        if (response.replayed) setNotice("Action confirmed (replayed from history).");
        return true;
      } catch (cause) {
        if (cause instanceof ApiError) {
          if (cause.status === 401) {
            recoverAuth(authToken);
            return false;
          }
          setError(cause.message);
          if (CONFLICT_CODES.has(cause.code)) void refresh();
        } else {
          setError("Unable to reach the arena server.");
        }
        return false;
      } finally {
        if (pendingRef.current === pending) {
          pendingRef.current = null;
        }
        setSubmitting(false);
      }
    },
    [applyEvents, applyMatch, recoverAuth, refresh, rescuePendingViaRest],
  );

  const startMatch = useCallback(async (): Promise<boolean> => {
    const { matchId: id, token: authToken } = optionsRef.current;
    setSubmitting(true);
    setError(null);
    try {
      const started = await matchApi.start(id, authToken);
      applyMatch(started);
      // Pull the freshly emitted events over the socket when it is connected.
      const socket = socketRef.current;
      if (socket && socket.getStatus() === "open") socket.requestResync();
      else void refresh();
      return true;
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.status === 401) {
          recoverAuth(authToken);
          return false;
        }
        setError(cause.message);
        if (CONFLICT_CODES.has(cause.code)) void refresh();
      } else {
        setError("Unable to start the battle.");
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  }, [applyMatch, recoverAuth, refresh]);

  const addBot = useCallback(
    async (options: { teamId?: string; seat?: number; displayName?: string } = {}): Promise<boolean> => {
      const { matchId: id, token: authToken } = optionsRef.current;
      if (pendingRef.current || cancellingRef.current) return false;
      cancellingRef.current = true;
      setSubmitting(true);
      setError(null);
      setNotice(null);
      try {
        const updated = await matchApi.addBot(id, authToken, options);
        applyMatch(updated);
        return true;
      } catch (cause) {
        if (cause instanceof ApiError) {
          if (cause.status === 401) {
            recoverAuth(authToken);
            return false;
          }
          setError(cause.message);
          if (cause.status === 409) void refresh();
        } else {
          setError("Unable to add an AI player.");
        }
        return false;
      } finally {
        cancellingRef.current = false;
        setSubmitting(false);
      }
    },
    [applyMatch, recoverAuth, refresh],
  );

  const cancelMatch = useCallback(async (reason?: string): Promise<boolean> => {
    const { matchId: id, token: authToken } = optionsRef.current;
    if (pendingRef.current || cancellingRef.current) return false;
    cancellingRef.current = true;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const cancelled = await matchApi.cancel(id, authToken, reason);
      applyMatch(cancelled);
      clearPending();
      return cancelled.status === "CANCELLED";
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.status === 401) {
          recoverAuth(authToken);
          return false;
        }
        setError(cause.message);
        if (cause.status === 409) void refresh();
      } else {
        setError("Unable to cancel the arena.");
      }
      return false;
    } finally {
      cancellingRef.current = false;
      setSubmitting(false);
    }
  }, [applyMatch, clearPending, recoverAuth, refresh]);

  const resync = useCallback(() => {
    const socket = socketRef.current;
    if (socket && socket.getStatus() === "open") {
      socket.requestResync();
    } else {
      void refresh();
    }
  }, [refresh]);

  const dismissError = useCallback(() => setError(null), []);

  const sendVoiceSignal = useCallback((payload: VoiceSignalRequest): boolean => {
    const socket = socketRef.current;
    if (!socket || socket.getStatus() !== "open") return false;
    return socket.sendVoiceSignal(payload);
  }, []);

  const subscribeVoiceSignals = useCallback(
    (listener: (payload: VoiceSignalPayload) => void) => {
      const listeners = voiceListenersRef.current;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    [],
  );

  return {
    match,
    events,
    connection,
    loading,
    submitting,
    error,
    notice,
    dismissError,
    sendAction,
    startMatch,
    addBot,
    cancelMatch,
    resync,
    refresh,
    sendVoiceSignal,
    subscribeVoiceSignals,
  };
}
