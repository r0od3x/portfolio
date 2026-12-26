import type { Vec2 } from '../core/vec2';

/**
 * Prioritised force accumulation (Reynolds' "truncated running sum").
 *
 * The total steering force can't exceed maxForce. Behaviours are added in
 * priority order (reflexes first: obstacle avoidance, then walls; then
 * whatever the brain wants). Each one gets only the force budget that is
 * left: if avoidance already uses all of it, the brain's wish is ignored
 * this tick, so an agent can't be "convinced" to run into a rock.
 *
 * Returns false when the budget is used up (later behaviours can be skipped).
 */
export function accumulateForce(total: Vec2, force: Vec2, maxForce: number): boolean {
  const used = Math.hypot(total.x, total.y);
  const remaining = maxForce - used;
  if (remaining <= 1e-9) return false;
  const f = Math.hypot(force.x, force.y);
  if (f <= remaining) {
    total.x += force.x;
    total.y += force.y;
  } else {
    const s = remaining / f;
    total.x += force.x * s;
    total.y += force.y * s;
  }
  return true;
}

/**
 * Brain outputs (tanh, each in (−1, 1)) and what they control.
 * Weights and speed are mapped to [0, 1] with (o + 1) / 2.
 */
export const OUT_SEEK = 0; // weight: go for my target (fox: tracked rabbit, rabbit: nearest visible cover)
export const OUT_EVADE = 1; // weight: get away from what I track
export const OUT_WANDER = 2; // weight: explore
export const OUT_FLOCK = 3; // weight: move with my mates
export const OUT_SPEED = 4; // desired speed as a fraction of my current top speed
export const OUT_LATERAL = 5; // sideways shift of the seek point (−1 = right … +1 = left)
export const OUT_MEMORY_1 = 6; // fed back as an input next tick
export const OUT_MEMORY_2 = 7;

export const OUTPUT_NAMES = ['seek', 'evade', 'wander', 'flock', 'speed', 'lateral', 'memory 1', 'memory 2'] as const;

/** (−1, 1) → (0, 1) */
export function toUnit(o: number): number {
  return (o + 1) / 2;
}

/**
 * How decisively the brain's behaviour weights are mixed. Each weight w in
 * [0, 1] is raised to `power` before the weighted average: with power 1 a
 * strong wish (0.9) against three lukewarm ones (0.5) gets only 0.9 / 2.4 of
 * the steering; with power 3 it gets 0.73 / 1.1. Blending stays possible, but
 * a clear decision (flee! chase!) is no longer watered down by the others.
 * An actuator property (how the body turns wishes into motion), not a strategy.
 *
 * Mutable only for experiments (the training CLI sets it once at start-up);
 * the browser always uses the value below. Trained genomes should be used with
 * the power they were trained with.
 */
export const BLEND = { power: 3 }; // 3 beat 1 on both seeds of the 2026-10-08 experiment (NOTES.md)

/** A behaviour weight from a brain output: (o + 1) / 2, sharpened by BLEND.power. */
export function behaviourWeight(o: number): number {
  return toUnit(o) ** BLEND.power;
}

/**
 * Lateral offset (m) applied to the seek point: output × distance, capped at
 * LATERAL_MAX. It shrinks as the target gets close, so an agent can approach
 * from the side and still converge on it. It does NOT say "flank": it only makes
 * side approaches possible; evolution decides whether to use it.
 */
export const LATERAL_MAX = 15;
export function lateralOffset(output: number, distance: number): number {
  return output * Math.min(distance, LATERAL_MAX);
}
