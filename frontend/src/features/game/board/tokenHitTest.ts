/* Pointer hit resolution for board tokens.
 *
 * Coins on tight cells (inserted home-lane extras, stacked coins or shared
 * safe cells) have enlarged invisible tap targets that overlap neighbouring
 * tokens. DOM paint order cannot tell which coin the player actually tapped,
 * so pointer events are resolved by picking the nearest token anchor in board
 * space. Non-interactive tokens still participate as blockers: tapping a
 * finished/idle coin must not secretly move a movable coin beside it.
 */

export interface TokenHitTarget {
  readonly tokenId: string;
  readonly teamId: string;
  readonly tokenIndex: number;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

/** Generous pointer slop around the nearest token anchor, in board units. */
export const TOKEN_HIT_RADIUS = 18;

/**
 * Return the token anchor nearest to `point`, or null when the pointer is
 * farther than `maxDistance` from every token. Callers decide whether the
 * returned token is currently interactive.
 */
export function resolveTokenAtPoint(
  targets: readonly TokenHitTarget[],
  point: { x: number; y: number },
  maxDistance = TOKEN_HIT_RADIUS,
): TokenHitTarget | null {
  let nearest: TokenHitTarget | null = null;
  let nearestSquared = Number.POSITIVE_INFINITY;
  for (const target of targets) {
    if (!Number.isFinite(target.x) || !Number.isFinite(target.y)) continue;
    const dx = target.x - point.x;
    const dy = target.y - point.y;
    const distanceSquared = dx * dx + dy * dy;
    if (distanceSquared < nearestSquared) {
      nearestSquared = distanceSquared;
      nearest = target;
    }
  }
  if (!nearest) return null;
  if (nearestSquared > maxDistance * maxDistance) return null;
  return nearest;
}
