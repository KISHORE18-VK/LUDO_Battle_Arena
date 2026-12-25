/* Event-stream helpers shared by local and online battle screens. */

import type { EventView } from "@/types";

/** Merge two event batches, keeping the lowest sequence number once per seq. */
export function mergeEvents(
  existing: EventView[],
  incoming: EventView[],
  limit = 600,
): EventView[] {
  if (incoming.length === 0) return existing;
  const bySeq = new Map<number, EventView>();
  for (const event of existing) {
    if (typeof event.seq === "number") bySeq.set(event.seq, event);
  }
  for (const event of incoming) {
    if (typeof event.seq !== "number" || !Number.isFinite(event.seq)) continue;
    // Prefer the richer copy (e.g. an event with created_at) but never replace
    // with a lower-sequence overlap.
    if (!bySeq.has(event.seq)) bySeq.set(event.seq, event);
  }
  const merged = Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
  return merged.length > limit ? merged.slice(merged.length - limit) : merged;
}
