import { limit, type Vec2 } from '../core/vec2';

/**
 * One physics step for one body (semi-implicit Euler):
 *
 *   F   = truncate(force, maxForce)      the muscles have a limit
 *   a   = F / mass                       Newton: heavier bodies react slower
 *   v  += a · dt, then |v| ≤ maxSpeed    top speed
 *   p  += v · dt                         move with the NEW velocity
 *
 * Using the new velocity to move (instead of the old one, "explicit Euler")
 * is just as cheap but more stable. `force` is not modified.
 */
export function integrate(
  pos: Vec2,
  vel: Vec2,
  force: Vec2,
  mass: number,
  maxForce: number,
  maxSpeed: number,
  dt: number,
): void {
  const f = Math.hypot(force.x, force.y);
  const s = f > maxForce ? maxForce / f : 1;
  vel.x += ((force.x * s) / mass) * dt;
  vel.y += ((force.y * s) / mass) * dt;
  limit(vel, vel, maxSpeed);
  pos.x += vel.x * dt;
  pos.y += vel.y * dt;
}

/** Below this speed the heading is kept as is (the direction of a near-zero vector is noise). */
export const MIN_HEADING_SPEED = 0.05;

/** Heading = direction of the velocity while moving; unchanged when (almost) stopped. */
export function headingFromVelocity(vel: Vec2, current: number): number {
  return vel.x * vel.x + vel.y * vel.y > MIN_HEADING_SPEED * MIN_HEADING_SPEED ? Math.atan2(vel.y, vel.x) : current;
}

/**
 * Stamina change per second (stamina is in [0, 1]).
 *
 * Below the sustainable speed (a fraction of top speed) the animal recovers
 * at 1 / recoveryTime per second. Above it, stamina drains in proportion to
 * how far into the "sprint zone" it runs:
 *
 *   effort = (speed/maxSpeed − sustainable) / (1 − sustainable)   ∈ (0, 1]
 *   drain  = effort / sprintDuration
 *
 * so running flat out empties a full bar in exactly sprintDuration seconds.
 */
export function staminaRate(
  sustainableFraction: number, sprintDuration: number, recoveryTime: number, speed: number, maxSpeed: number,
): number {
  const f = speed / maxSpeed;
  if (f <= sustainableFraction) return 1 / recoveryTime;
  const effort = Math.min(1, (f - sustainableFraction) / (1 - sustainableFraction));
  return -effort / sprintDuration;
}

/** Below this stamina, top speed starts dropping. */
export const TIRED_STAMINA = 0.25;

/**
 * Effective top speed: full while stamina ≥ TIRED_STAMINA, then falling
 * linearly to tiredFraction × maxSpeed when stamina reaches 0. An exhausted
 * fox can't sprint any more, which makes long chases a bad idea for it.
 */
export function effectiveMaxSpeed(maxSpeed: number, stamina: number, tiredFraction: number): number {
  if (stamina >= TIRED_STAMINA) return maxSpeed;
  const t = Math.max(0, stamina) / TIRED_STAMINA;
  return maxSpeed * (tiredFraction + (1 - tiredFraction) * t);
}
