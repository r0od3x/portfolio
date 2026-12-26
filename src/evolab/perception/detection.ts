import type { Rng } from '../core/rng';
import type { Agents } from '../agents/agent';
import { SPECIES } from '../agents/species';
import type { SpatialGrid } from '../spatial/grid';
import type { World } from '../world/world';
import { inFov } from './fov';
import { segmentBlocked } from './raycast';

/** Detection penalty for a target hiding in tall grass. */
export const COVER_FACTOR = 0.3;

/**
 * Probability rate (per second) that an observer notices a target this tick.
 * The formula from the design brief — it is what makes stealth pay off:
 *
 *   rate = baseRate
 *        × (inFov ? 1 : rearSensitivity)        seen vs only heard from behind
 *        × (1 − dist / visionRange)             far away = hard to notice
 *        × (0.2 + 0.8 · min(1, speed/maxSpeed)) moving fast = easy to notice
 *        × (inCover ? 0.3 : 1)                  hiding in tall grass helps
 *
 * Each tick the observer notices if rng() < rate · dt (a Poisson process: on
 * average it takes 1/rate seconds to notice).
 */
export function detectionRate(
  baseRate: number, inView: boolean, rearSensitivity: number, dist: number, visionRange: number,
  targetSpeed: number, targetMaxSpeed: number, targetInCover: boolean,
): number {
  if (dist >= visionRange) return 0;
  return baseRate
    * (inView ? 1 : rearSensitivity)
    * (1 - dist / visionRange)
    * (0.2 + 0.8 * Math.min(1, targetSpeed / targetMaxSpeed))
    * (targetInCover ? COVER_FACTOR : 1);
}

/**
 * Can agent i see agent j right now? Within vision range, inside the FOV cone,
 * and no rock on the line between them. (Tall grass doesn't block sight.)
 */
export function canSee(a: Agents, i: number, j: number, world: World): boolean {
  const dx = a.posX[j] - a.posX[i];
  const dy = a.posY[j] - a.posY[i];
  const range = a.visionRange[i] * a.sightScale;
  if (dx * dx + dy * dy > range * range) return false;
  if (!inFov(Math.cos(a.heading[i]), Math.sin(a.heading[i]), dx, dy, a.cosHalfFov[i])) return false;
  return !segmentBlocked(a.posX[i], a.posY[i], a.posX[j], a.posY[j], world.obstacles);
}

/** Is agent i aware of what it tracks (noticed, and its reaction delay has passed)? */
export function isAware(a: Agents, i: number): boolean {
  return a.trackId[i] >= 0 && a.trackTime[i] >= a.reaction[i];
}

/** Forgets the tracked agent. */
export function clearTrack(a: Agents, i: number): void {
  a.trackId[i] = -1;
  a.trackUid[i] = 0;
}

function remember(a: Agents, i: number, j: number): void {
  a.trackX[i] = a.posX[j];
  a.trackY[i] = a.posY[j];
  a.trackVX[i] = a.velX[j];
  a.trackVY[i] = a.velY[j];
  a.trackLost[i] = 0;
}

/**
 * One tick of perception for agent i. `others` is the spatial grid of the
 * species it cares about (foxes for a rabbit, rabbits for a fox).
 *
 * 1. Keep tracking: if the tracked agent died, forget it. If it can be seen,
 *    refresh its last known position. Otherwise count the time since it was
 *    lost and forget it after `memory` seconds.
 * 2. Notice: every candidate within vision range with a clear line of sight
 *    (in the cone, or behind with rearSensitivity) gets a random detection roll.
 *    A noticed agent replaces the tracked one only if it is closer.
 *    Becoming aware takes the reaction delay; an agent that was already aware
 *    stays alert when it switches to a closer one.
 *
 * The agent never reads positions it hasn't perceived: everything the brain
 * uses comes from trackX/Y/VX/VY.
 */
export function updateAwareness(
  i: number, a: Agents, others: SpatialGrid, world: World, rng: Rng, dt: number, scratch: Int32Array,
): void {
  const sp = SPECIES[a.species[i]];
  const xi = a.posX[i];
  const yi = a.posY[i];
  const range = a.visionRange[i] * a.sightScale;

  // 1. Keep tracking.
  let t = a.trackId[i];
  if (t >= 0 && (!a.alive[t] || a.uid[t] !== a.trackUid[i])) {
    clearTrack(a, i);
    t = -1;
  }
  if (t >= 0) {
    a.trackTime[i] += dt;
    if (canSee(a, i, t, world)) remember(a, i, t);
    else if ((a.trackLost[i] += dt) > sp.memory) { clearTrack(a, i); t = -1; }
  }

  // 2. Notice new ones.
  const hx = Math.cos(a.heading[i]);
  const hy = Math.sin(a.heading[i]);
  const veg = world.vegetation;
  const trackedD2 = t >= 0 ? (a.trackX[i] - xi) ** 2 + (a.trackY[i] - yi) ** 2 : Infinity;
  let bestD2 = trackedD2;
  let best = -1;
  const n = others.queryRadius(xi, yi, range, scratch);
  for (let k = 0; k < n; k++) {
    const j = scratch[k];
    if (j === t || !a.alive[j]) continue;
    const dx = a.posX[j] - xi;
    const dy = a.posY[j] - yi;
    const d = Math.hypot(dx, dy);
    const view = inFov(hx, hy, dx, dy, a.cosHalfFov[i]);
    if (!view && sp.rearSensitivity <= 0) continue;
    if (segmentBlocked(xi, yi, a.posX[j], a.posY[j], world.obstacles)) continue;
    const rate = detectionRate(
      sp.detectionRate, view, sp.rearSensitivity, d, range,
      Math.hypot(a.velX[j], a.velY[j]), a.maxSpeed[j], veg.isTall(a.posX[j], a.posY[j]),
    );
    if (rng.next() < rate * dt && d * d < bestD2) {
      bestD2 = d * d;
      best = j;
    }
  }

  if (best >= 0) {
    const wasAware = isAware(a, i);
    a.trackId[i] = best;
    a.trackUid[i] = a.uid[best];
    a.trackTime[i] = wasAware ? a.reaction[i] : 0;
    remember(a, i, best);
  }
}
