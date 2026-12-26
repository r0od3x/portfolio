import type { Obstacle } from '../world/obstacles';

/**
 * Rays and segments against round rocks.
 *
 * A point on the ray is p(t) = o + t·d (d a unit vector, t ≥ 0 the distance).
 * It is on the circle (centre c, radius r) when |p(t) − c|² = r². With m = o − c:
 *
 *   t² + 2(m·d)t + (|m|² − r²) = 0   →   t = −(m·d) ± √((m·d)² − (|m|² − r²))
 *
 * No real root (negative discriminant) = the ray misses. The smaller root is
 * where the ray enters the circle.
 */

/** Index of the obstacle hit by the last castRay call (−1 if none). */
export let lastRayHit = -1;

/**
 * Distance along the ray (unit direction dx, dy) to the first rock, or maxLen
 * if nothing is hit. `inflate` grows every rock by that many metres (pass a
 * body radius to ask "how far can this body move straight ahead?").
 * The index of the rock hit is left in lastRayHit.
 */
export function castRay(
  ox: number, oy: number, dx: number, dy: number, maxLen: number, obstacles: readonly Obstacle[], inflate = 0,
): number {
  let best = maxLen;
  lastRayHit = -1;
  for (let k = 0; k < obstacles.length; k++) {
    const o = obstacles[k];
    const r = o.r + inflate;
    const mx = ox - o.x;
    const my = oy - o.y;
    const b = mx * dx + my * dy;
    const c = mx * mx + my * my - r * r;
    if (c <= 0) { lastRayHit = k; return 0; } // starting inside a rock
    if (b > 0) continue; // the rock is behind the ray's origin
    const disc = b * b - c;
    if (disc < 0) continue; // the ray misses
    const t = -b - Math.sqrt(disc);
    if (t < best) { best = t; lastRayHit = k; }
  }
  return best;
}

/**
 * Line of sight: is the straight segment from (x0, y0) to (x1, y1) blocked by
 * a rock? Equivalent to: the closest point of the segment to the rock's centre
 * is inside the rock. That closest point is the projection of the centre
 * onto the segment, clamped to the segment's ends (t ∈ [0, 1]).
 */
export function segmentBlocked(x0: number, y0: number, x1: number, y1: number, obstacles: readonly Obstacle[]): boolean {
  const sx = x1 - x0;
  const sy = y1 - y0;
  const len2 = sx * sx + sy * sy;
  for (let k = 0; k < obstacles.length; k++) {
    const o = obstacles[k];
    let t = len2 > 0 ? ((o.x - x0) * sx + (o.y - y0) * sy) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = x0 + sx * t - o.x;
    const py = y0 + sy * t - o.y;
    if (px * px + py * py < o.r * o.r) return true;
  }
  return false;
}
