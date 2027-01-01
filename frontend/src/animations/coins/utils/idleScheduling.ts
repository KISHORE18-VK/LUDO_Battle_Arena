/* Small scheduling helpers used to keep heavy, purely presentational setup
 * (procedural houses, PMREM environment, GLB parsing) off the first paint and
 * out of the way of the board's interaction frame. */

/**
 * Run `task` when the browser is idle (with a hard timeout so it still runs on
 * busy pages), or on the next macrotask where requestIdleCallback is missing.
 * Returns a cancel function; cancelling prevents a not-yet-started task.
 */
export function scheduleIdleTask(task: () => void, timeout = 250): () => void {
  if (typeof window === "undefined") {
    task();
    return () => {};
  }
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(() => task(), { timeout });
    return () => {
      if (typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(handle);
      }
    };
  }
  const handle = window.setTimeout(task, 0);
  return () => window.clearTimeout(handle);
}
