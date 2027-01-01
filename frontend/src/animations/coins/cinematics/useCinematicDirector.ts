/* Cinematic trigger + queue director.
 *
 * Mirrors the authoritative movement controller's resync discipline:
 *  - first mount / match switch / reconnect baseline silently (history never
 *    replays);
 *  - only new authoritative event sequences are queued, once per event key;
 *  - a version jump or resync finishes any active beat immediately and
 *    re-baselines;
 *  - multiple captures in one action and a capture+match-completion snapshot
 *    are queued deterministically (captures before victory, one podium salute
 *    at most per batch).
 *
 * Rendering is presentation-only; gameplay state/events are never mutated. */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ConnectionStatus } from "@/services/realtime";
import type { EventView, PublicState } from "@/types";
import { prefersReducedMotion } from "../../shared/animationUtils";
import {
  latestEventSeq,
  resolveCinematics,
} from "./cinematicTriggers";
import {
  cinematicDurationMs,
  CINEMATIC_TIMING,
  type CinematicDescriptor,
} from "./cinematicTypes";
import {
  readCinematicMuted,
  stopCinematicAudio,
  writeCinematicMuted,
} from "./cinematicAudio";

export interface UseCinematicDirectorOptions {
  state: PublicState | null;
  events: EventView[];
  matchId: string | null;
  completed: boolean;
  connection?: ConnectionStatus;
  /** Test / preview override for the reduced-motion variant. */
  reducedMotion?: boolean;
  enabled?: boolean;
  /**
   * When true, newly queued cinematics wait in the queue instead of starting
   * immediately. Used to let a new 3D token capture/homecoming presentation
   * finish before the full-screen cinematic covers the board. An already
   * visible cinematic is never interrupted.
   */
  hold?: boolean;
}

export interface CinematicDirectorController {
  readonly current: CinematicDescriptor | null;
  readonly queueLength: number;
  readonly isActive: boolean;
  readonly reducedMotion: boolean;
  readonly muted: boolean;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  /** Dismiss the current cinematic and advance to the queued next one. */
  skip: () => void;
  /** Dismiss everything immediately (resync / cancel). */
  finishNow: () => void;
  /** Enqueue a preview or externally constructed descriptor once. */
  enqueue: (descriptor: CinematicDescriptor) => void;
}

interface DirectorTracker {
  initialized: boolean;
  matchId: string | null;
  version: number;
  lastEventSeq: number;
  awaitingResync: boolean;
  offlineStateRef: PublicState | null;
  seenKeys: Set<string>;
}

function sortBatch(batch: CinematicDescriptor[]): CinematicDescriptor[] {
  const priority = (descriptor: CinematicDescriptor): number =>
    descriptor.kind === "capture"
      ? 0
      : descriptor.tier === "champion"
        ? 1
        : 2;
  return [...batch].sort(
    (a, b) => priority(a) - priority(b) || a.eventSeq - b.eventSeq,
  );
}

function filterBatch(descriptors: CinematicDescriptor[]): CinematicDescriptor[] {
  const sorted = sortBatch(descriptors);
  const hasChampion = sorted.some(
    (descriptor) =>
      descriptor.kind === "victory" && descriptor.tier === "champion",
  );
  const result: CinematicDescriptor[] = [];
  let podiumAdded = false;
  for (const descriptor of sorted) {
    if (descriptor.kind !== "victory") {
      result.push(descriptor);
      continue;
    }
    if (descriptor.tier === "champion") {
      result.push(descriptor);
      continue;
    }
    // Keep first-place impact clean: podium salutes are skipped when the same
    // batch crowns a champion, and at most one compact salute plays per batch.
    if (hasChampion || podiumAdded) continue;
    podiumAdded = true;
    result.push(descriptor);
  }
  return result;
}

export function useCinematicDirector({
  state,
  events,
  matchId,
  connection,
  reducedMotion: reducedMotionOverride,
  enabled = true,
  hold = false,
}: UseCinematicDirectorOptions): CinematicDirectorController {
  const [queue, setQueue] = useState<CinematicDescriptor[]>([]);
  const [visibleKey, setVisibleKey] = useState<string | null>(null);
  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(() =>
    prefersReducedMotion(),
  );
  const [muted, setMutedState] = useState<boolean>(() => readCinematicMuted());

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    let media: MediaQueryList | null = null;
    try {
      media = window.matchMedia("(prefers-reduced-motion: reduce)");
    } catch {
      media = null;
    }
    if (!media) return undefined;
    const handleChange = () => setSystemReducedMotion(Boolean(media?.matches));
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", handleChange);
      return () => media.removeEventListener("change", handleChange);
    }
    // Older Safari fallback.
    const legacy = media as MediaQueryList & {
      addListener?: (listener: () => void) => void;
      removeListener?: (listener: () => void) => void;
    };
    legacy.addListener?.(handleChange);
    return () => legacy.removeListener?.(handleChange);
  }, []);

  const reducedMotion =
    reducedMotionOverride !== undefined
      ? reducedMotionOverride
      : systemReducedMotion;

  const connectionReady = !connection || connection === "open";
  const latestSeq = useMemo(() => latestEventSeq(events), [events]);

  const trackerRef = useRef<DirectorTracker>({
    initialized: false,
    matchId: null,
    version: 0,
    lastEventSeq: -1,
    awaitingResync: false,
    offlineStateRef: null,
    seenKeys: new Set<string>(),
  });

  const clearQueue = useCallback(() => {
    setQueue((previous) => (previous.length === 0 ? previous : []));
    stopCinematicAudio();
  }, []);

  const enqueue = useCallback((descriptor: CinematicDescriptor) => {
    setQueue((previous) => {
      if (previous.some((entry) => entry.key === descriptor.key)) return previous;
      return [...previous, descriptor];
    });
  }, []);

  useLayoutEffect(() => {
    const tracker = trackerRef.current;
    if (!enabled) return;
    const currentState = state;
    const version = currentState?.version ?? 0;
    const stateLastEventSeq = currentState?.last_event_seq ?? -1;

    // First mount / match switch: establish a silent baseline.
    if (!tracker.initialized || tracker.matchId !== matchId) {
      tracker.matchId = matchId;
      tracker.version = version;
      tracker.lastEventSeq = Math.max(latestSeq, stateLastEventSeq);
      tracker.awaitingResync = !connectionReady;
      tracker.offlineStateRef = !connectionReady ? currentState : null;
      tracker.seenKeys = new Set<string>();
      clearQueue();
      if (currentState) tracker.initialized = true;
      return;
    }

    const previousVersion = tracker.version;
    tracker.version = version;

    if (!connectionReady) {
      tracker.awaitingResync = true;
      tracker.offlineStateRef = currentState;
      clearQueue();
      return;
    }

    if (tracker.awaitingResync) {
      if (currentState === null || currentState === tracker.offlineStateRef) {
        clearQueue();
        return;
      }
      tracker.awaitingResync = false;
      tracker.offlineStateRef = null;
      tracker.lastEventSeq = Math.max(
        tracker.lastEventSeq,
        latestSeq,
        stateLastEventSeq,
      );
      clearQueue();
      return;
    }

    if (!currentState) {
      tracker.initialized = false;
      clearQueue();
      return;
    }

    const versionJump =
      previousVersion > 0 &&
      version !== previousVersion &&
      version !== previousVersion + 1;

    if (versionJump) {
      tracker.lastEventSeq = Math.max(
        tracker.lastEventSeq,
        latestSeq,
        stateLastEventSeq,
      );
      clearQueue();
      return;
    }

    if (latestSeq <= tracker.lastEventSeq) {
      // No new event sequence (state-only refresh / resync duplicate).
      return;
    }

    const resolved = resolveCinematics({
      events,
      teams: currentState.teams,
      matchId,
    });
    const fresh = resolved.filter(
      (descriptor) =>
        descriptor.eventSeq > tracker.lastEventSeq &&
        !tracker.seenKeys.has(descriptor.key),
    );
    tracker.lastEventSeq = Math.max(tracker.lastEventSeq, latestSeq);

    if (fresh.length === 0) return;

    // Mark every resolved fresh descriptor as seen (even podium salutes that
    // are intentionally collapsed) so a later snapshot cannot replay them.
    for (const descriptor of fresh) tracker.seenKeys.add(descriptor.key);

    const batch = filterBatch(fresh);
    if (batch.length === 0) return;

    setQueue((previous) => {
      const keys = new Set(previous.map((entry) => entry.key));
      const additions = batch.filter((descriptor) => !keys.has(descriptor.key));
      return additions.length === 0 ? previous : [...previous, ...additions];
    });
  }, [clearQueue, connectionReady, enabled, events, latestSeq, matchId, state]);

  const head = queue[0] ?? null;
  const headKey = head?.key ?? null;

  // Reveal the queue head only once the caller's hold (3D capture/homecoming
  // presentation) releases. Tracking the visible key separately means a hold
  // that turns true while a beat is already playing never hides/restarts it;
  // newer descriptors simply wait behind the active one.
  useLayoutEffect(() => {
    if (headKey === null) {
      if (visibleKey !== null) setVisibleKey(null);
      return;
    }
    if (visibleKey === headKey) return;
    if (hold) return;
    setVisibleKey(headKey);
  }, [headKey, hold, visibleKey]);

  const current = headKey !== null && visibleKey === headKey ? head : null;

  // Auto-advance after the descriptor's duration. Keyed on the descriptor key
  // so queue additions never restart an in-flight beat.
  const currentKey = current?.key ?? null;
  const currentDuration = current
    ? cinematicDurationMs(current, reducedMotion)
    : 0;
  useEffect(() => {
    if (!currentKey) return undefined;
    const timer = setTimeout(() => {
      setQueue((previous) =>
        previous[0]?.key === currentKey ? previous.slice(1) : previous,
      );
    }, currentDuration + CINEMATIC_TIMING.transitionGapMs);
    return () => clearTimeout(timer);
  }, [currentDuration, currentKey]);

  // Tab hidden / page hide: settle immediately so throttled timers never linger.
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return undefined;
    }
    const handleVisibility = () => {
      if (document.hidden) clearQueue();
    };
    const handlePageHide = () => clearQueue();
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [clearQueue]);

  // Unmount cleanup.
  useEffect(
    () => () => {
      stopCinematicAudio();
    },
    [],
  );

  const skip = useCallback(() => {
    stopCinematicAudio();
    setQueue((previous) => previous.slice(1));
  }, []);

  const finishNow = useCallback(() => {
    clearQueue();
  }, [clearQueue]);

  const setMuted = useCallback((next: boolean) => {
    setMutedState(next);
    writeCinematicMuted(next);
    if (next) stopCinematicAudio();
  }, []);

  const toggleMuted = useCallback(() => {
    setMutedState((previous) => {
      const next = !previous;
      writeCinematicMuted(next);
      if (next) stopCinematicAudio();
      return next;
    });
  }, []);

  return useMemo<CinematicDirectorController>(
    () => ({
      current,
      queueLength: queue.length,
      isActive: current !== null,
      reducedMotion,
      muted,
      setMuted,
      toggleMuted,
      skip,
      finishNow,
      enqueue,
    }),
    [
      current,
      enqueue,
      finishNow,
      muted,
      queue.length,
      reducedMotion,
      setMuted,
      skip,
      toggleMuted,
    ],
  );
}

export default useCinematicDirector;
