import type { Vec2 } from '../core/vec2';
import type { Obstacle } from '../world/obstacles';
import type { Vegetation } from '../world/vegetation';
import { castRay, lastRayHit } from '../perception/raycast';

/**
 * Reynolds steering behaviours.
 *
 * Every behaviour follows the same recipe:
 *   1. decide a DESIRED velocity (where I would like to go, how fast),
 *   2. steering = desired − current velocity.
 * The steering vector is then used as a force (capped by maxForce in physics).
 * So the agent never teleports its velocity: it bends it towards the desired one,
 * as fast as its mass and muscles allow.
 *
 * All functions write into `out` and allocate nothing. `speed` is the desired
 * speed (often maxSpeed, or less to stroll).
 */

// Module-level scratch vector (allocated once) for behaviours built on top of seek/flee.
const tmp: Vec2 = { x: 0, y: 0 };

/** Seek: desired velocity points straight at the target, at full `speed`. */
export function seek(out: Vec2, pos: Vec2, vel: Vec2, target: Vec2, speed: number): Vec2 {
  const dx = target.x - pos.x;
  const dy = target.y - pos.y;
  const d = Math.hypot(dx, dy);
  const k = d > 1e-9 ? speed / d : 0;
  out.x = dx * k - vel.x;
  out.y = dy * k - vel.y;
  return out;
}

/** Flee: the opposite of seek; desired velocity points straight away from the threat. */
export function flee(out: Vec2, pos: Vec2, vel: Vec2, threat: Vec2, speed: number): Vec2 {
  const dx = pos.x - threat.x;
  const dy = pos.y - threat.y;
  const d = Math.hypot(dx, dy);
  const k = d > 1e-9 ? speed / d : 0;
  out.x = dx * k - vel.x;
  out.y = dy * k - vel.y;
  return out;
}

/**
 * Arrive: like seek, but inside `slowRadius` the desired speed shrinks linearly
 * with distance (speed · d / slowRadius), so the agent brakes and stops on the target
 * instead of overshooting and orbiting it.
 */
export function arrive(out: Vec2, pos: Vec2, vel: Vec2, target: Vec2, speed: number, slowRadius: number): Vec2 {
  const dx = target.x - pos.x;
  const dy = target.y - pos.y;
  const d = Math.hypot(dx, dy);
  const desiredSpeed = d < slowRadius ? (speed * d) / slowRadius : speed;
  const k = d > 1e-9 ? desiredSpeed / d : 0;
  out.x = dx * k - vel.x;
  out.y = dy * k - vel.y;
  return out;
}

/**
 * Pursue: seek where the target WILL be. Prediction time T = distance / my speed
 * (roughly how long I need to get there), capped at maxPrediction.
 * Future position = target position + target velocity × T.
 */
export function pursue(
  out: Vec2, pos: Vec2, vel: Vec2, targetPos: Vec2, targetVel: Vec2, speed: number, maxPrediction: number,
): Vec2 {
  const d = Math.hypot(targetPos.x - pos.x, targetPos.y - pos.y);
  const t = Math.min(d / Math.max(speed, 1e-6), maxPrediction);
  tmp.x = targetPos.x + targetVel.x * t;
  tmp.y = targetPos.y + targetVel.y * t;
  return seek(out, pos, vel, tmp, speed);
}

/** Evade: flee from where the threat WILL be (same prediction as pursue). */
export function evade(
  out: Vec2, pos: Vec2, vel: Vec2, threatPos: Vec2, threatVel: Vec2, speed: number, maxPrediction: number,
): Vec2 {
  const d = Math.hypot(threatPos.x - pos.x, threatPos.y - pos.y);
  const t = Math.min(d / Math.max(speed, 1e-6), maxPrediction);
  tmp.x = threatPos.x + threatVel.x * t;
  tmp.y = threatPos.y + threatVel.y * t;
  return flee(out, pos, vel, tmp, speed);
}

/**
 * Wander (Reynolds): imagine a circle of `radius` placed `distance` ahead of
 * the agent. The target is a point on that circle at angle `wanderAngle`
 * (relative to the heading), and the caller nudges that angle randomly each tick.
 * Because the point only drifts along the circle, the path is smooth and
 * natural instead of jittery.
 */
export function wander(
  out: Vec2, pos: Vec2, vel: Vec2, heading: number, wanderAngle: number,
  distance: number, radius: number, speed: number,
): Vec2 {
  tmp.x = pos.x + Math.cos(heading) * distance + Math.cos(heading + wanderAngle) * radius;
  tmp.y = pos.y + Math.sin(heading) * distance + Math.sin(heading + wanderAngle) * radius;
  return seek(out, pos, vel, tmp, speed);
}

/**
 * Wall confinement (Reynolds "containment"). Inside a `margin` band along a wall,
 * the desired velocity component pointing back into the world grows from 0 (at the
 * band's inner edge) to `speed` (at the wall). We only push, never pull: if the
 * agent is already moving inwards fast enough, that axis gets no force.
 */
export function containWalls(
  out: Vec2, pos: Vec2, vel: Vec2, width: number, height: number, margin: number, speed: number,
): Vec2 {
  out.x = 0;
  out.y = 0;
  if (pos.x < margin) out.x = Math.max(0, speed * (1 - pos.x / margin) - vel.x);
  else if (pos.x > width - margin) out.x = Math.min(0, -speed * (1 - (width - pos.x) / margin) - vel.x);
  if (pos.y < margin) out.y = Math.max(0, speed * (1 - pos.y / margin) - vel.y);
  else if (pos.y > height - margin) out.y = Math.min(0, -speed * (1 - (height - pos.y) / margin) - vel.y);
  return out;
}

/** Angle of the two side feelers for rocks and walls (≈ 32°). */
const FEELER_SIDE = 0.55;
/** Side feelers are shorter than the centre one. */
const FEELER_SIDE_LENGTH = 0.7;

/**
 * Obstacle avoidance with FEELERS (Reynolds' wall avoidance). Three rays are
 * cast from the agent: one straight ahead (length lookAhead) and one ±32° to
 * each side (70% as long). Every rock is "inflated" by the agent's radius, so
 * a ray measures how far the BODY could go in that direction.
 *
 *   urgency of a feeler = 1 − (free distance / feeler length)   (0 = clear, 1 = touching)
 *
 * The agent turns towards the side whose feeler is more free (the open side of
 * a wall), pushes harder the more urgent the closest hit is, and brakes if the
 * centre feeler hits. When both sides are equally free (a single rock straight
 * ahead), it turns away from the side of the rock's centre.
 *
 * Why feelers instead of "the closest rock in my corridor": a wall is a row of
 * many stones, and choosing a side stone by stone makes the agent hesitate
 * left/right in front of it. Feelers see the wall as a whole.
 */
export function avoidObstacles(
  out: Vec2, pos: Vec2, vel: Vec2, radius: number, obstacles: readonly Obstacle[], lookAhead: number, speed: number,
): Vec2 {
  out.x = 0;
  out.y = 0;
  const v = Math.hypot(vel.x, vel.y);
  if (v < 1e-6) return out;
  const fx = vel.x / v;
  const fy = vel.y / v;
  // side = forward rotated +90° (to the left)
  const sx = -fy;
  const sy = fx;
  const h = Math.atan2(fy, fx);
  const sideLen = lookAhead * FEELER_SIDE_LENGTH;

  const dC = castRay(pos.x, pos.y, fx, fy, lookAhead, obstacles, radius);
  const hitC = lastRayHit;
  const dL = castRay(pos.x, pos.y, Math.cos(h + FEELER_SIDE), Math.sin(h + FEELER_SIDE), sideLen, obstacles, radius);
  const dR = castRay(pos.x, pos.y, Math.cos(h - FEELER_SIDE), Math.sin(h - FEELER_SIDE), sideLen, obstacles, radius);
  const uC = 1 - dC / lookAhead;
  const uL = 1 - dL / sideLen;
  const uR = 1 - dR / sideLen;
  if (uC <= 0 && uL <= 0 && uR <= 0) return out;

  // +1 = turn left, −1 = turn right, 0 = no turn (e.g. squeezing through a gap).
  let dir = 0;
  if (Math.abs(uL - uR) > 0.05) dir = uL > uR ? -1 : 1;
  else if (hitC >= 0) {
    const o = obstacles[hitC];
    const lateral = (o.x - pos.x) * sx + (o.y - pos.y) * sy;
    dir = lateral >= 0 ? -1 : 1; // rock on my left → go right
  }
  const urgency = Math.max(uC, uL, uR);
  const push = speed * urgency * dir;
  const brake = 0.5 * v * Math.max(0, uC);
  out.x = sx * push - fx * brake;
  out.y = sy * push - fy * brake;
  return out;
}

/** Angle between the centre whisker and each side whisker (≈ 35°). */
const WHISKER_ANGLE = 0.6;

/**
 * Distance-based urgency of the first tall-grass cell along a whisker from pos
 * at `angle`, of length `len`: 1 if the very first sample is tall, falling
 * towards 0 for hits near the tip, 0 if the whisker is clear. Samples every
 * half cell so a thin strip of tall grass can't be skipped.
 */
function whisker(pos: Vec2, angle: number, len: number, veg: Vegetation): number {
  const n = Math.max(1, Math.ceil(len / (veg.cellSize * 0.5)));
  const cx = Math.cos(angle) * len;
  const cy = Math.sin(angle) * len;
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    if (veg.isTall(pos.x + cx * t, pos.y + cy * t)) return 1 - (k - 1) / n;
  }
  return 0;
}

/**
 * Tall-grass avoidance for animals that can't enter it (foxes), using three
 * "whiskers" (feelers): one straight ahead and one ±35° to each side. Grass
 * isn't a circle like a rock, so instead of a corridor test we probe the
 * grid. Turn away from the side whose whisker hits closer (a tie turns
 * right), push harder the closer the hit, and brake if the centre whisker hits.
 */
export function avoidTallGrass(out: Vec2, pos: Vec2, vel: Vec2, veg: Vegetation, lookAhead: number, speed: number): Vec2 {
  out.x = 0;
  out.y = 0;
  const v = Math.hypot(vel.x, vel.y);
  if (v < 1e-6) return out;
  const h = Math.atan2(vel.y, vel.x);
  const uc = whisker(pos, h, lookAhead, veg);
  const ul = whisker(pos, h + WHISKER_ANGLE, lookAhead * 0.8, veg);
  const ur = whisker(pos, h - WHISKER_ANGLE, lookAhead * 0.8, veg);
  if (uc === 0 && ul === 0 && ur === 0) return out;

  const fx = vel.x / v;
  const fy = vel.y / v;
  const dir = ul > ur ? -1 : ul < ur ? 1 : -1; // −1 = turn right, +1 = turn left
  const urgency = Math.max(uc, ul, ur);
  const push = speed * urgency;
  const brake = 0.5 * v * uc;
  out.x = -fy * dir * push - fx * brake;
  out.y = fx * dir * push - fy * brake;
  return out;
}

/**
 * Flocking (Reynolds' boids) from neighbour summaries:
 *  - separation: away from mates that are too close (Σ (me − mate) / d², so the closest count most),
 *  - alignment: same direction as the mates' average velocity,
 *  - cohesion: towards the mates' centre.
 * The three unit directions are summed (separation weighted ×1.5), normalised,
 * and the desired velocity is that direction at `speed`. No mates → no force.
 */
export function flock(
  out: Vec2, pos: Vec2, vel: Vec2, count: number,
  centreX: number, centreY: number, avgVX: number, avgVY: number, sepX: number, sepY: number, speed: number,
): Vec2 {
  out.x = 0;
  out.y = 0;
  if (count === 0) return out;
  let dx = 0;
  let dy = 0;
  const sl = Math.hypot(sepX, sepY);
  if (sl > 1e-9) { dx += (1.5 * sepX) / sl; dy += (1.5 * sepY) / sl; }
  const al = Math.hypot(avgVX, avgVY);
  if (al > 1e-9) { dx += avgVX / al; dy += avgVY / al; }
  const cx = centreX - pos.x;
  const cy = centreY - pos.y;
  const cl = Math.hypot(cx, cy);
  if (cl > 1e-9) { dx += cx / cl; dy += cy / cl; }
  const l = Math.hypot(dx, dy);
  if (l < 1e-9) return out;
  out.x = (dx / l) * speed - vel.x;
  out.y = (dy / l) * speed - vel.y;
  return out;
}
