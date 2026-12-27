/* Unit tests for the 3D dice animation module:
 * orientation math (all six outcomes), lifecycle state machine, reduced
 * motion, interruption/cleanup paths and the DOM-contract fallback. */

import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Dice3D from "@/animations/dice/components/Dice3D";
import {
  DICE_OPPOSITE_FACES,
  DICE_PIPS,
  DICE_TIMING,
  type DiceValue,
  getFinalOrientation,
  getOrientationForFace,
  getTopFaceForOrientation,
  isValidDiceValue,
  slerpOrientation,
} from "@/animations";
import { useDiceAnimation } from "@/animations/dice/hooks/useDiceAnimation";
import {
  DICE_FACE_NORMALS,
  DICE_UP_AXIS,
} from "@/animations/dice/utils/diceOrientation";

const FACES: DiceValue[] = [1, 2, 3, 4, 5, 6];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("dice orientation math", () => {
  it("is deterministic and puts each requested face on +Y for all six outcomes", () => {
    for (const face of FACES) {
      const first = getOrientationForFace(face);
      const second = getFinalOrientation(face);
      expect(first.toArray()).toEqual(second.toArray());
      expect(first.length()).toBeCloseTo(1, 6);

      const rotated = DICE_FACE_NORMALS[face].clone().applyQuaternion(first);
      expect(rotated.dot(DICE_UP_AXIS)).toBeCloseTo(1, 6);
      expect(getTopFaceForOrientation(first)).toBe(face);
    }
  });

  it("keeps opposite faces opposite (1-6, 2-5, 3-4) and sums to seven", () => {
    for (const face of FACES) {
      const opposite = DICE_OPPOSITE_FACES[face];
      expect(face + opposite).toBe(7);

      const orientation = getOrientationForFace(face);
      const up = DICE_FACE_NORMALS[face]
        .clone()
        .applyQuaternion(orientation)
        .dot(DICE_UP_AXIS);
      const down = DICE_FACE_NORMALS[opposite]
        .clone()
        .applyQuaternion(orientation)
        .dot(DICE_UP_AXIS);
      expect(up).toBeCloseTo(1, 6);
      expect(down).toBeCloseTo(-1, 6);
      expect(getTopFaceForOrientation(orientation)).not.toBe(opposite);
    }
  });

  it("uses standard pip counts and rejects invalid values", () => {
    for (const face of FACES) {
      expect(DICE_PIPS[face]).toHaveLength(face);
    }
    expect(isValidDiceValue(3)).toBe(true);
    expect(isValidDiceValue(0)).toBe(false);
    expect(isValidDiceValue(7)).toBe(false);
    expect(isValidDiceValue(2.5)).toBe(false);
    expect(isValidDiceValue("4")).toBe(false);
    expect(() => getFinalOrientation(0)).toThrow(RangeError);
    expect(() => getFinalOrientation(7)).toThrow(RangeError);
  });

  it("slerps monotonically between two face orientations and clamps progress", () => {
    const from = getOrientationForFace(1);
    const to = getOrientationForFace(6);
    expect(slerpOrientation(from, to, 0).toArray()).toEqual(from.toArray());
    expect(slerpOrientation(from, to, 1).toArray()).toEqual(to.toArray());
    const middle = slerpOrientation(from, to, 0.5);
    expect(middle.length()).toBeCloseTo(1, 6);
    expect(slerpOrientation(from, to, -2).toArray()).toEqual(from.toArray());
    expect(slerpOrientation(from, to, 5).toArray()).toEqual(to.toArray());
  });

  it("tunes the total animation duration inside the 1.2s-1.8s window", () => {
    expect(DICE_TIMING.totalMs).toBeGreaterThanOrEqual(1200);
    expect(DICE_TIMING.totalMs).toBeLessThanOrEqual(1800);
    expect(DICE_TIMING.rollMs + DICE_TIMING.bounceMs + DICE_TIMING.settleMs).toBe(
      DICE_TIMING.totalMs,
    );
  });
});

describe("useDiceAnimation lifecycle", () => {
  it("starts IDLE and walks ROLLING -> BOUNCING -> SETTLING -> COMPLETED", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const onPhaseChange = vi.fn();
    const { result } = renderHook(() =>
      useDiceAnimation({ animate: true, onComplete, onPhaseChange }),
    );

    expect(result.current.phase).toBe("IDLE");
    expect(result.current.isAnimating).toBe(false);
    expect(result.current.sequence).toBeNull();

    let accepted = false;
    act(() => {
      accepted = result.current.startRoll(4, "roll-1");
    });
    expect(accepted).toBe(true);
    expect(result.current.phase).toBe("ROLLING");
    expect(result.current.isAnimating).toBe(true);
    expect(result.current.displayValue).toBe(4);
    expect(result.current.sequence?.value).toBe(4);

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.rollMs - 1);
    });
    expect(result.current.phase).toBe("ROLLING");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.phase).toBe("BOUNCING");

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.bounceMs);
    });
    expect(result.current.phase).toBe("SETTLING");

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.settleMs - 1);
    });
    expect(result.current.phase).toBe("SETTLING");
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.phase).toBe("COMPLETED");
    expect(result.current.isAnimating).toBe(false);
    expect(result.current.displayValue).toBe(4);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(4);
    expect(onPhaseChange.mock.calls.map(([phase]) => phase)).toEqual([
      "ROLLING",
      "BOUNCING",
      "SETTLING",
      "COMPLETED",
    ]);
  });

  it("ignores duplicate triggers for the active roll and supersedes a newer key", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      useDiceAnimation({ animate: true, onComplete }),
    );

    act(() => {
      expect(result.current.startRoll(3, "roll-1")).toBe(true);
    });
    const firstId = result.current.sequence?.id;
    act(() => {
      expect(result.current.startRoll(3, "roll-1")).toBe(false);
    });
    expect(result.current.sequence?.id).toBe(firstId);
    expect(result.current.phase).toBe("ROLLING");

    act(() => {
      expect(result.current.startRoll(5, "roll-2")).toBe(true);
    });
    expect(result.current.sequence?.id).not.toBe(firstId);
    expect(result.current.displayValue).toBe(5);

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.totalMs);
    });
    expect(result.current.phase).toBe("COMPLETED");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(5);
  });

  it("enters ERROR for invalid backend values without fabricating a face", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      useDiceAnimation({ animate: true, onComplete }),
    );

    act(() => {
      expect(result.current.startRoll(9, "bad")).toBe(false);
    });
    expect(result.current.phase).toBe("ERROR");
    expect(result.current.isAnimating).toBe(false);
    expect(result.current.displayValue).toBeNull();
    expect(result.current.sequence).toBeNull();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("settles immediately with animate=false or prefers-reduced-motion", () => {
    vi.useFakeTimers();
    const firstComplete = vi.fn();
    const { result, unmount } = renderHook(() =>
      useDiceAnimation({ animate: false, onComplete: firstComplete }),
    );
    act(() => {
      expect(result.current.startRoll(2, "instant")).toBe(true);
    });
    expect(result.current.phase).toBe("COMPLETED");
    expect(result.current.isAnimating).toBe(false);
    expect(result.current.displayValue).toBe(2);
    expect(firstComplete).toHaveBeenCalledWith(2);
    unmount();

    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    try {
      const onComplete = vi.fn();
      const reduced = renderHook(() =>
        useDiceAnimation({ animate: true, onComplete }),
      );
      act(() => {
        expect(reduced.result.current.startRoll(6, "reduced")).toBe(true);
      });
      expect(reduced.result.current.phase).toBe("COMPLETED");
      expect(reduced.result.current.displayValue).toBe(6);
      expect(onComplete).toHaveBeenCalledWith(6);
      reduced.unmount();
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: originalMatchMedia,
      });
    }
  });

  it("supports finishNow, cancel, reset and visibility settling without double completion", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      useDiceAnimation({ animate: true, onComplete }),
    );

    act(() => {
      result.current.startRoll(1, "roll-finish");
      vi.advanceTimersByTime(200);
    });
    act(() => {
      result.current.finishNow();
    });
    expect(result.current.phase).toBe("COMPLETED");
    expect(result.current.displayValue).toBe(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.totalMs);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.reset();
    });
    expect(result.current.phase).toBe("IDLE");
    expect(result.current.displayValue).toBeNull();
    expect(result.current.sequence).toBeNull();

    act(() => {
      result.current.startRoll(6, "roll-cancel");
      vi.advanceTimersByTime(100);
    });
    act(() => {
      result.current.cancel();
    });
    expect(result.current.phase).toBe("IDLE");
    expect(result.current.displayValue).toBeNull();
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.totalMs);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);

    // Tab hidden mid-animation settles on the already-known authoritative value.
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    try {
      act(() => {
        result.current.startRoll(5, "roll-hidden");
      });
      expect(result.current.phase).toBe("ROLLING");
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(result.current.phase).toBe("COMPLETED");
      expect(result.current.displayValue).toBe(5);
      expect(onComplete).toHaveBeenLastCalledWith(5);
    } finally {
      Object.defineProperty(document, "hidden", { configurable: true, value: false });
    }
  });

  it("cleans up pending timers on unmount and never calls back afterwards", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const onPhaseChange = vi.fn();
    const { result, unmount } = renderHook(() =>
      useDiceAnimation({ animate: true, onComplete, onPhaseChange }),
    );
    act(() => {
      result.current.startRoll(6, "roll-unmount");
    });
    const callsBeforeUnmount = onPhaseChange.mock.calls.length;
    unmount();
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.totalMs * 2);
    });
    expect(onComplete).not.toHaveBeenCalled();
    expect(onPhaseChange).toHaveBeenCalledTimes(callsBeforeUnmount);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Dice3D DOM contract fallback (no WebGL)", () => {
  it("renders the legacy dice attributes, classes and label without WebGL", () => {
    const { rerender } = render(
      <Dice3D value={null} phase="IDLE" sequence={null} />,
    );
    const waiting = screen.getByTestId("dice");
    expect(waiting).toHaveAttribute("data-value", "");
    expect(waiting).toHaveAttribute("aria-label", "Die not rolled");
    expect(waiting).toHaveClass("dice", "dice--lg");
    expect(waiting).not.toHaveClass("dice--rolling");

    rerender(
      <Dice3D
        value={6}
        phase="ROLLING"
        sequence={null}
        size="md"
        rolling
        label="Bonus die"
      />,
    );
    const rolling = screen.getByTestId("dice");
    expect(rolling).toHaveAttribute("data-value", "6");
    expect(rolling).toHaveAttribute("aria-label", "Bonus die");
    expect(rolling).toHaveClass("dice", "dice--md", "dice--rolling");
  });
});
