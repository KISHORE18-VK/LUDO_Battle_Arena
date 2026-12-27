/* Unit tests for the 3D dice animation module:
 * orientation math (all six outcomes), lifecycle state machine, reduced
 * motion, interruption/cleanup paths and the DOM-contract fallback. */

import { act, render, renderHook, screen } from "@testing-library/react";
import { Quaternion, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import Dice3D from "@/animations/dice/components/Dice3D";
import {
  DICE_BOARD,
  DICE_CAMERA,
  DICE_GEOMETRY,
  DICE_MAX_LIFT,
  DICE_OPPOSITE_FACES,
  DICE_PIPS,
  DICE_TIMING,
  type DiceRollSequence,
  type DiceValue,
  computeTumbleQuaternion,
  createBoardProjection,
  createRollPlan,
  createTumbleScratch,
  distanceInsideBoardHex,
  evaluateRollPose,
  getCubeSupportHeight,
  getFinalOrientation,
  getOrientationForFace,
  getRestingOrientation,
  getTopFaceForOrientation,
  isInsideSafeHex,
  isValidDiceValue,
  projectPointToBoard,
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
    // The settled face is held briefly, then fades out before removal.
    expect(DICE_TIMING.resultHoldMs).toBeGreaterThanOrEqual(400);
    expect(DICE_TIMING.resultHoldMs).toBeLessThanOrEqual(500);
    expect(DICE_TIMING.fadeOutMs).toBeGreaterThan(0);
    expect(DICE_TIMING.fadeOutMs).toBeLessThanOrEqual(500);
  });
});

describe("board-space roll plan and 3D pose", () => {
  function sequenceFor(id: number, value: DiceValue): DiceRollSequence {
    return { id, value, rollKey: `roll-${id}`, startedAt: 0, animate: true };
  }

  it("keeps the authored face on top when the die rests at a seeded yaw", () => {
    for (const face of FACES) {
      for (const yaw of [-0.45, -0.2, 0, 0.22, 0.44]) {
        const orientation = getRestingOrientation(face, yaw);
        expect(orientation.length()).toBeCloseTo(1, 6);
        expect(getTopFaceForOrientation(orientation)).toBe(face);
        const rotated = DICE_FACE_NORMALS[face].clone().applyQuaternion(orientation);
        expect(rotated.dot(DICE_UP_AXIS)).toBeCloseTo(1, 6);
      }
      const yawed = getRestingOrientation(face, 0.35);
      expect(yawed.equals(getOrientationForFace(face))).toBe(false);
    }
  });

  it("produces deterministic but varied roll plans per sequence id", () => {
    const starts = new Set<string>();
    const rests = new Set<string>();
    const directions = new Set<string>();
    const bounceCounts = new Set<number>();
    const yaws = new Set<number>();

    for (let id = 1; id <= 30; id += 1) {
      const value = ((id - 1) % 6 + 1) as DiceValue;
      const sequence = sequenceFor(id, value);
      const first = createRollPlan(sequence);
      const second = createRollPlan(sequence);
      expect(first).toEqual(second);
      expect(first.totalMs).toBe(DICE_TIMING.totalMs);
      expect(first.bounces.length).toBeGreaterThanOrEqual(2);
      expect(first.bounces.length).toBeLessThanOrEqual(4);
      expect(first.distance).toBeGreaterThanOrEqual(40);
      expect(isInsideSafeHex(first.start.x, first.start.y)).toBe(true);
      expect(isInsideSafeHex(first.rest.x, first.rest.y)).toBe(true);
      expect(first.yaw).toBeGreaterThanOrEqual(-DICE_BOARD.restingYawMax - 1e-9);
      expect(first.yaw).toBeLessThanOrEqual(DICE_BOARD.restingYawMax + 1e-9);

      starts.add(`${first.start.x.toFixed(2)}:${first.start.y.toFixed(2)}`);
      rests.add(`${first.rest.x.toFixed(2)}:${first.rest.y.toFixed(2)}`);
      directions.add(`${first.direction.x.toFixed(3)}:${first.direction.y.toFixed(3)}`);
      bounceCounts.add(first.bounces.length);
      yaws.add(Number(first.yaw.toFixed(4)));

      // Bounce apexes decay and the final settle matches the rest point.
      for (let i = 1; i < first.bounces.length; i += 1) {
        expect(first.bounces[i].apexLift).toBeLessThanOrEqual(
          first.bounces[i - 1].apexLift,
        );
      }
      const end = evaluateRollPose(first, first.totalMs);
      expect(end.x).toBeCloseTo(first.rest.x, 4);
      expect(end.y).toBeCloseTo(first.rest.y, 4);
      expect(end.lift).toBe(0);
    }

    expect(starts.size).toBeGreaterThan(20);
    expect(rests.size).toBeGreaterThan(20);
    expect(directions.size).toBeGreaterThan(20);
    expect(bounceCounts.size).toBeGreaterThan(1);
    expect(yaws.size).toBeGreaterThan(20);
  });

  it("keeps every sampled trajectory point and lifted pose inside the safe board hexagon", () => {
    // Approximate a full multi-roll session: each roll starts from the previous
    // roll's settled orientation.
    const from = new Quaternion();
    const out = new Quaternion();
    const target = new Quaternion();
    const scratch = createTumbleScratch();
    const projection = createBoardProjection();
    const half = DICE_GEOMETRY.size / 2;
    const fractions = [0, 0.08, 0.16, 0.25, 0.34, 0.45, 0.56, 0.68, 0.8, 0.9, 1];

    for (let id = 1; id <= 24; id += 1) {
      const value = ((id * 5 - 1) % 6 + 1) as DiceValue;
      const sequence = sequenceFor(id, value);
      const plan = createRollPlan(sequence);
      target.copy(getRestingOrientation(value, plan.yaw));

      for (const fraction of fractions) {
        const elapsed = plan.totalMs * fraction;
        const pose = evaluateRollPose(plan, elapsed);
        expect(isInsideSafeHex(pose.x, pose.y)).toBe(true);
        expect(pose.lift).toBeGreaterThanOrEqual(0);
        expect(pose.lift).toBeLessThanOrEqual(DICE_MAX_LIFT + 1e-9);

        computeTumbleQuaternion(
          elapsed,
          from,
          sequence,
          target,
          out,
          scratch,
        );
        const support = getCubeSupportHeight(out, DICE_GEOMETRY.size);
        const ground = projection.boardToGround(
          DICE_BOARD.centerX + pose.x,
          DICE_BOARD.centerY + pose.y,
        );
        const center = new Vector3(ground.x, pose.lift + support, ground.z);

        for (const dx of [-half, half]) {
          for (const dy of [-half, half]) {
            for (const dz of [-half, half]) {
              const corner = new Vector3(dx, dy, dz)
                .applyQuaternion(out)
                .add(center);
              const projected = projectPointToBoard(corner, projection.camera);
              expect(distanceInsideBoardHex(projected.x, projected.y)).toBeGreaterThanOrEqual(0);
            }
          }
        }
      }
      from.copy(target);
    }
  });

  it("maps board pixels to ground through the calibrated perspective camera", () => {
    const projection = createBoardProjection();
    expect(projection.camera.fov).toBe(DICE_CAMERA.fov);
    for (const [bx, by] of [
      [300, 300],
      [150, 200],
      [450, 450],
      [300, 120],
      [210, 380],
    ]) {
      const ground = projection.boardToGround(bx, by);
      const back = projectPointToBoard(
        new Vector3(ground.x, 0, ground.z),
        projection.camera,
      );
      expect(back.x).toBeCloseTo(bx, 3);
      expect(back.y).toBeCloseTo(by, 3);
    }
    expect(distanceInsideBoardHex(300, 300)).toBeCloseTo(DICE_BOARD.hexApothem, 2);
    expect(distanceInsideBoardHex(300, 30)).toBeLessThan(0);
    expect(distanceInsideBoardHex(0, 300)).toBeLessThan(0);
  });

  it("lifts tumbling corners so the die never clips through the board", () => {
    const flat = getOrientationForFace(3);
    expect(getCubeSupportHeight(flat, DICE_GEOMETRY.size)).toBeCloseTo(
      DICE_GEOMETRY.size / 2,
      6,
    );
    const tilted = new Quaternion().setFromAxisAngle(
      new Vector3(1, 0, 1).normalize(),
      Math.PI / 4,
    );
    const support = getCubeSupportHeight(tilted, DICE_GEOMETRY.size);
    expect(support).toBeGreaterThan(DICE_GEOMETRY.size / 2);
    expect(support).toBeLessThanOrEqual(
      (DICE_GEOMETRY.size * Math.sqrt(3)) / 2 + 1e-6,
    );
  });
});

describe("useDiceAnimation lifecycle", () => {
  it("walks IDLE -> ROLLING -> BOUNCING -> SETTLING -> RESULT_DISPLAYED -> FADING_OUT -> HIDDEN", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const onPhaseChange = vi.fn();
    const { result } = renderHook(() =>
      useDiceAnimation({ animate: true, onComplete, onPhaseChange }),
    );

    expect(result.current.phase).toBe("IDLE");
    expect(result.current.isAnimating).toBe(false);
    expect(result.current.isVisible).toBe(false);
    expect(result.current.sequence).toBeNull();

    let accepted = false;
    act(() => {
      accepted = result.current.startRoll(4, "roll-1");
    });
    expect(accepted).toBe(true);
    expect(result.current.phase).toBe("ROLLING");
    expect(result.current.isAnimating).toBe(true);
    expect(result.current.isVisible).toBe(true);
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

    // Settled: result is held visibly, gameplay is unlocked (isAnimating
    // false) while the sequence is still available to show the correct face.
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.phase).toBe("RESULT_DISPLAYED");
    expect(result.current.isAnimating).toBe(false);
    expect(result.current.isVisible).toBe(true);
    expect(result.current.displayValue).toBe(4);
    expect(result.current.sequence?.value).toBe(4);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(4);

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.resultHoldMs - 1);
    });
    expect(result.current.phase).toBe("RESULT_DISPLAYED");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.phase).toBe("FADING_OUT");
    expect(result.current.isVisible).toBe(true);
    expect(result.current.isAnimating).toBe(false);
    expect(result.current.displayValue).toBe(4);

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.fadeOutMs - 1);
    });
    expect(result.current.phase).toBe("FADING_OUT");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.phase).toBe("HIDDEN");
    expect(result.current.isVisible).toBe(false);
    expect(result.current.isAnimating).toBe(false);
    expect(result.current.displayValue).toBeNull();
    expect(result.current.sequence).toBeNull();
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onPhaseChange.mock.calls.map(([phase]) => phase)).toEqual([
      "ROLLING",
      "BOUNCING",
      "SETTLING",
      "RESULT_DISPLAYED",
      "FADING_OUT",
      "HIDDEN",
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
    expect(result.current.phase).toBe("RESULT_DISPLAYED");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(5);
  });

  it("rejects duplicate roll keys through result/fade and starts a clean next roll after HIDDEN", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      useDiceAnimation({ animate: true, onComplete }),
    );

    act(() => {
      expect(result.current.startRoll(3, "roll-1")).toBe(true);
      vi.advanceTimersByTime(DICE_TIMING.totalMs);
    });
    expect(result.current.phase).toBe("RESULT_DISPLAYED");
    act(() => {
      expect(result.current.startRoll(3, "roll-1")).toBe(false);
    });
    expect(result.current.phase).toBe("RESULT_DISPLAYED");
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.resultHoldMs);
    });
    expect(result.current.phase).toBe("FADING_OUT");
    act(() => {
      expect(result.current.startRoll(3, "roll-1")).toBe(false);
    });
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.fadeOutMs);
    });
    expect(result.current.phase).toBe("HIDDEN");
    expect(result.current.sequence).toBeNull();
    act(() => {
      expect(result.current.startRoll(3, "roll-1")).toBe(false);
    });

    act(() => {
      expect(result.current.startRoll(5, "roll-2")).toBe(true);
    });
    expect(result.current.phase).toBe("ROLLING");
    expect(result.current.displayValue).toBe(5);
    expect(result.current.sequence?.id).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.totalMs);
    });
    expect(result.current.phase).toBe("RESULT_DISPLAYED");
    expect(onComplete.mock.calls.map(([value]) => value)).toEqual([3, 5]);
  });

  it("cancels a pending fade/hide callback when a newer roll supersedes it", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      useDiceAnimation({ animate: true, onComplete }),
    );

    act(() => {
      expect(result.current.startRoll(4, "roll-a")).toBe(true);
      vi.advanceTimersByTime(
        DICE_TIMING.totalMs + DICE_TIMING.resultHoldMs + 100,
      );
    });
    expect(result.current.phase).toBe("FADING_OUT");
    expect(result.current.displayValue).toBe(4);

    act(() => {
      expect(result.current.startRoll(6, "roll-b")).toBe(true);
    });
    expect(result.current.phase).toBe("ROLLING");
    expect(result.current.displayValue).toBe(6);
    const newId = result.current.sequence?.id;

    // The old fade-out hide timer would have fired within 180 ms; it must not
    // hide or overwrite the new roll.
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.phase).toBe("ROLLING");
    expect(result.current.sequence?.id).toBe(newId);
    expect(result.current.displayValue).toBe(6);
    expect(onComplete.mock.calls.map(([value]) => value)).toEqual([4]);

    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.totalMs - 500);
    });
    expect(result.current.phase).toBe("RESULT_DISPLAYED");
    expect(result.current.displayValue).toBe(6);
    expect(onComplete.mock.calls.map(([value]) => value)).toEqual([4, 6]);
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
    expect(result.current.isVisible).toBe(false);
    expect(result.current.displayValue).toBeNull();
    expect(result.current.sequence).toBeNull();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("skips tumbling with animate=false or prefers-reduced-motion but still fades out and hides", () => {
    vi.useFakeTimers();
    const firstComplete = vi.fn();
    const { result, unmount } = renderHook(() =>
      useDiceAnimation({ animate: false, onComplete: firstComplete }),
    );
    act(() => {
      expect(result.current.startRoll(2, "instant")).toBe(true);
    });
    expect(result.current.phase).toBe("RESULT_DISPLAYED");
    expect(result.current.isAnimating).toBe(false);
    expect(result.current.isVisible).toBe(true);
    expect(result.current.displayValue).toBe(2);
    expect(firstComplete).toHaveBeenCalledWith(2);
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.resultHoldMs + DICE_TIMING.fadeOutMs);
    });
    expect(result.current.phase).toBe("HIDDEN");
    expect(result.current.sequence).toBeNull();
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
      expect(reduced.result.current.phase).toBe("RESULT_DISPLAYED");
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
    expect(result.current.phase).toBe("RESULT_DISPLAYED");
    expect(result.current.isAnimating).toBe(false);
    expect(result.current.displayValue).toBe(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(DICE_TIMING.totalMs);
    });
    expect(result.current.phase).toBe("HIDDEN");
    expect(result.current.sequence).toBeNull();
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
      vi.advanceTimersByTime(DICE_TIMING.totalMs + DICE_TIMING.resultHoldMs + DICE_TIMING.fadeOutMs);
    });
    expect(result.current.phase).toBe("IDLE");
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
      expect(result.current.phase).toBe("RESULT_DISPLAYED");
      expect(result.current.displayValue).toBe(5);
      expect(onComplete).toHaveBeenLastCalledWith(5);
      act(() => {
        vi.advanceTimersByTime(DICE_TIMING.resultHoldMs);
      });
      expect(result.current.phase).toBe("FADING_OUT");
      act(() => {
        vi.advanceTimersByTime(DICE_TIMING.fadeOutMs);
      });
      expect(result.current.phase).toBe("HIDDEN");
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
