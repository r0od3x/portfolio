import { vec2, type Vec2 } from '../core/vec2';
import type { Rng } from '../core/rng';
import type { Obstacle } from '../world/obstacles';
import * as behaviours from '../steering/behaviours';
import { accumulateForce } from '../steering/blend';
import { headingFromVelocity, integrate } from './physics';

/** avoidAhead's probes along the velocity: the head, half way, the far end. */
const PROBES = [0, 0.5, 1];

/** A path to follow: points, a radius (its half width), and whether it loops. */
export interface Path {
  points: readonly Vec2[];
  radius: number;
  closed?: boolean;
}

/** Anything with a position (and a velocity), as `separate` and `pursuePerfect` need. */
export interface Body {
  pos: Vec2;
  vel: Vec2;
}

/**
 * Vehicle — Craig Reynolds' model ("Steering Behaviors for Autonomous
 * Characters", GDC 1999), ported from the course's `vehicle.js`
 * (SteeringBehavioursM2IA2, 2026–2027) to TypeScript for EvoLab. EVERYTHING
 * that moves in EvoLab is a Vehicle: rabbits, foxes, the park ranger, the
 * sheepdog and the thrown stones (subclasses, one file per entity).
 *
 * The three layers of Reynolds' model, as in the course:
 *  1. action selection — what to do (the caller: a brain, a script, the player);
 *  2. steering — a behaviour turns that into a force:
 *       desired velocity (a direction at a speed)  −  current velocity;
 *  3. locomotion — `applyForce` adds forces, `update` moves the body.
 *
 * What changed from the course's p5.js version, and why:
 *  - Units: metres, seconds, kilograms. `update(dt)` uses a = F / mass and
 *    the time step (the course's per-frame `vel += acc` is the case mass = 1,
 *    dt = 1 frame). The force is capped at maxForce once, on the SUM
 *    (Reynolds' truncated sum), instead of in every behaviour.
 *  - No allocation: a behaviour writes its force into `out` (default: the
 *    vehicle's own scratch vector) and returns it, instead of a new
 *    p5.Vector; the simulation runs thousands of steps per second.
 *  - No drawing: `show()` does not exist here. The simulation runs in a Web
 *    Worker without any rendering library; the renderer (render/) draws every
 *    vehicle from the simulation's snapshots.
 *  - EvoLab's tuned versions of seek, flee, arrive, pursue, evade, wander and
 *    obstacle avoidance (steering/behaviours.ts, unit-tested) are the
 *    implementations, so trajectories are bit-identical to before this class
 *    existed (tests/vehicle-golden.test.ts). The course's own algorithms that
 *    EvoLab did not have are ported as they are: follow, separate,
 *    pursuePerfect, boundaries, edges, the three-point avoid (avoidAhead) and
 *    weightedSteering.
 */
export class Vehicle {
  /** Position (m) and velocity (m/s). A subclass may back them by shared arrays (see Animal). */
  readonly pos: Vec2;
  readonly vel: Vec2;
  /** Sum of the forces applied since the last update (N). */
  readonly force = vec2();
  /** Acceleration of the last update (m/s²): the capped force divided by the mass. */
  readonly acc = vec2();
  /** Mass (kg), largest steering force (N), radius of the body (m). */
  mass = 1;
  maxForce = 10;
  r = 0.5;

  /** Wander (course: wanderDistance, wanderRadius, wanderJitter): a circle this far ahead, of this radius. */
  wanderDistance = 4;
  wanderRadius = 2;
  /** How much the wander angle drifts: std-dev per √second (a random walk, independent of the step). */
  wanderJitter = 0.3;
  /** follow: predict this far ahead (m), aim this far along the path (m). */
  followPrediction = 2.5;
  followLookAhead = 2.5;
  /** separate: neighbours closer than this push away (m). */
  separationRadius = 5;
  /** avoidAhead (the course's avoid): three probes up to this far ahead (m), plus a margin (m). */
  avoidLookAhead = 9;
  avoidMargin = 0.8;
  /** weightedSteering: weight of each behaviour in the weighted sum (as in the course). */
  weights = { follow: 1, separate: 1.5, wander: 0.5, avoid: 3 };

  /** Scratch vectors (allocated once per vehicle). */
  protected readonly steer = vec2();
  private readonly tmp = vec2();
  private readonly tmp2 = vec2();

  // Overridable state (accessors, so a subclass can keep it elsewhere, e.g. in the simulation's arrays).
  private ownMaxSpeed = 10;
  private ownHeading = 0;
  private ownWanderTheta = 0;
  /** Top speed (m/s). */
  get maxSpeed(): number { return this.ownMaxSpeed; }
  set maxSpeed(v: number) { this.ownMaxSpeed = v; }
  /** Facing direction (rad): the velocity's direction while moving. */
  get heading(): number { return this.ownHeading; }
  set heading(v: number) { this.ownHeading = v; }
  /** Angle of the wander target on the wander circle, relative to the heading (course: wanderTheta). */
  get wanderTheta(): number { return this.ownWanderTheta; }
  set wanderTheta(v: number) { this.ownWanderTheta = v; }

  constructor(pos: Vec2 = vec2(), vel: Vec2 = vec2()) {
    this.pos = pos;
    this.vel = vel;
  }

  // ── Steering behaviours: each returns a force (desired velocity − velocity) in `out` ──

  /** seek: desired velocity straight at the target, at `speed`. */
  seek(target: Vec2, speed = this.maxSpeed, out = this.steer): Vec2 {
    return behaviours.seek(out, this.pos, this.vel, target, speed);
  }

  /** flee: the opposite of seek, straight away from the threat. */
  flee(threat: Vec2, speed = this.maxSpeed, out = this.steer): Vec2 {
    return behaviours.flee(out, this.pos, this.vel, threat, speed);
  }

  /** arrive: seek, but braking inside `slowRadius` (desired speed ∝ distance), to stop on the target. */
  arrive(target: Vec2, speed = this.maxSpeed, slowRadius = 3, out = this.steer): Vec2 {
    return behaviours.arrive(out, this.pos, this.vel, target, speed, slowRadius);
  }

  /** pursue: seek where the target will be (prediction time = distance / speed, at most maxPrediction s). */
  pursue(targetPos: Vec2, targetVel: Vec2, speed = this.maxSpeed, maxPrediction = 1.5, out = this.steer): Vec2 {
    return behaviours.pursue(out, this.pos, this.vel, targetPos, targetVel, speed, maxPrediction);
  }

  /** evade: flee from where the threat will be. */
  evade(threatPos: Vec2, threatVel: Vec2, speed = this.maxSpeed, maxPrediction = 1.5, out = this.steer): Vec2 {
    return behaviours.evade(out, this.pos, this.vel, threatPos, threatVel, speed, maxPrediction);
  }

  /**
   * pursuePerfect (course): the exact interception point by the law of sines
   * (the pursuer at full speed and the target at constant velocity meet
   * there); falls back to pursue when no interception is possible.
   */
  pursuePerfect(target: Body, out = this.steer): Vec2 {
    const tv = Math.hypot(target.vel.x, target.vel.y);
    const dx = this.pos.x - target.pos.x;
    const dy = this.pos.y - target.pos.y;
    const dist = Math.hypot(dx, dy);
    if (tv < 1e-9 || dist < 1e-9) return this.seek(target.pos, this.maxSpeed, out);
    // Angle at the target between its velocity and the line to the pursuer.
    const targetAngle = Math.acos(Math.max(-1, Math.min(1, (target.vel.x * dx + target.vel.y * dy) / (tv * dist))));
    const sinMine = (Math.sin(targetAngle) * tv) / this.maxSpeed;
    if (Math.abs(sinMine) > 1) return this.pursue(target.pos, target.vel, this.maxSpeed, 1.5, out);
    const myAngle = Math.asin(sinMine);
    const prediction = (dist * Math.sin(myAngle)) / Math.sin(Math.PI - myAngle - targetAngle);
    this.tmp.x = target.pos.x + (target.vel.x / tv) * prediction;
    this.tmp.y = target.pos.y + (target.vel.y / tv) * prediction;
    return this.seek(this.tmp, this.maxSpeed, out);
  }

  /** The wander angle drifts randomly (a random walk ∝ √dt, so it doesn't depend on the step size). `sqrtDt` = √dt. */
  jitterWander(rng: Rng, sqrtDt: number): void {
    this.wanderTheta += rng.gaussian(0, this.wanderJitter * sqrtDt);
  }

  /** wander: seek a point on a circle ahead of the vehicle, at angle wanderTheta: random but smooth. */
  wander(speed = this.maxSpeed, out = this.steer): Vec2 {
    return behaviours.wander(out, this.pos, this.vel, this.heading, this.wanderTheta, this.wanderDistance, this.wanderRadius, speed);
  }

  /**
   * follow (course): path following. Predict where I'll be, find the closest
   * point of the path to that prediction (the normal point), aim a little
   * further along the path; seek it only if the prediction is off the path.
   */
  follow(path: Path, out = this.steer): Vec2 {
    out.x = 0;
    out.y = 0;
    const pts = path.points;
    const n = pts.length;
    if (n < 2) return out;
    const speed = Math.hypot(this.vel.x, this.vel.y);
    const px = speed > 0 ? this.pos.x + (this.vel.x / speed) * this.followPrediction : this.pos.x;
    const py = speed > 0 ? this.pos.y + (this.vel.y / speed) * this.followPrediction : this.pos.y;
    let bestD = Infinity;
    let nx = 0;
    let ny = 0;
    let dirX = 0;
    let dirY = 0;
    const segments = path.closed ? n : n - 1;
    for (let k = 0; k < segments; k++) {
      const a = pts[k];
      const b = pts[(k + 1) % n];
      const sx = b.x - a.x;
      const sy = b.y - a.y;
      const len = Math.hypot(sx, sy);
      if (len === 0) continue;
      const t = Math.max(0, Math.min(1, ((px - a.x) * sx + (py - a.y) * sy) / (len * len)));
      const qx = a.x + sx * t;
      const qy = a.y + sy * t;
      const d = Math.hypot(px - qx, py - qy);
      if (d < bestD) { bestD = d; nx = qx; ny = qy; dirX = sx / len; dirY = sy / len; }
    }
    if (bestD === Infinity || bestD <= path.radius) return out;
    this.tmp.x = nx + dirX * this.followLookAhead;
    this.tmp.y = ny + dirY * this.followLookAhead;
    return this.seek(this.tmp, this.maxSpeed, out);
  }

  /** separate (course): neighbours closer than `radius` push me away, the closer the harder (1 / d). */
  separate(others: readonly Body[], radius = this.separationRadius, out = this.steer): Vec2 {
    let sx = 0;
    let sy = 0;
    let count = 0;
    for (const o of others) {
      if (o === (this as unknown as Body)) continue;
      const dx = this.pos.x - o.pos.x;
      const dy = this.pos.y - o.pos.y;
      const d = Math.hypot(dx, dy);
      if (d === 0 || d >= radius) continue;
      sx += dx / d / d;
      sy += dy / d / d;
      count++;
    }
    if (count === 0) { out.x = 0; out.y = 0; return out; }
    const l = Math.hypot(sx, sy);
    out.x = (sx / l) * this.maxSpeed - this.vel.x;
    out.y = (sy / l) * this.maxSpeed - this.vel.y;
    return out;
  }

  /** Flocking (boids) from neighbour summaries: separation, alignment, cohesion (EvoLab's sensors give the summaries). */
  flock(count: number, centreX: number, centreY: number, avgVX: number, avgVY: number, sepX: number, sepY: number,
    speed = this.maxSpeed, out = this.steer): Vec2 {
    return behaviours.flock(out, this.pos, this.vel, count, centreX, centreY, avgVX, avgVY, sepX, sepY, speed);
  }

  /**
   * avoid: obstacle avoidance with three feelers (rays ahead and ±32°), every
   * obstacle inflated by my radius; turn towards the freer side, brake if the
   * middle feeler hits. Sees a wall of stones as a whole (EvoLab's version).
   */
  avoid(obstacles: readonly Obstacle[], lookAhead: number, speed = this.maxSpeed, out = this.steer): Vec2 {
    return behaviours.avoidObstacles(out, this.pos, this.vel, this.r, obstacles, lookAhead, speed);
  }

  /**
   * avoidAhead (the course's avoid): three probes on the velocity line (the
   * head, half way and avoidLookAhead ahead); an obstacle threatens if a probe
   * is within its radius + mine + avoidMargin; the closest threat wins; desired
   * velocity = from its centre towards that probe (step aside), at maxSpeed.
   */
  avoidAhead(obstacles: readonly Obstacle[], out = this.steer): Vec2 {
    out.x = 0;
    out.y = 0;
    const speed = Math.hypot(this.vel.x, this.vel.y);
    const ux = speed > 0 ? this.vel.x / speed : 1;
    const uy = speed > 0 ? this.vel.y / speed : 0;
    let bestUrgency = Infinity;
    let px = 0;
    let py = 0;
    let ox = 0;
    let oy = 0;
    for (const o of obstacles) {
      let closest = Infinity;
      let cx = 0;
      let cy = 0;
      for (const k of PROBES) {
        const qx = this.pos.x + ux * this.avoidLookAhead * k;
        const qy = this.pos.y + uy * this.avoidLookAhead * k;
        const d = Math.hypot(qx - o.x, qy - o.y);
        if (d < closest) { closest = d; cx = qx; cy = qy; }
      }
      if (closest >= o.r + this.r + this.avoidMargin) continue;
      const urgency = Math.hypot(o.x - this.pos.x, o.y - this.pos.y) - o.r;
      if (urgency < bestUrgency) { bestUrgency = urgency; px = cx; py = cy; ox = o.x; oy = o.y; }
    }
    if (bestUrgency === Infinity) return out;
    let x = px - ox;
    let y = py - oy;
    if (x === 0 && y === 0) { x = -uy; y = ux; } // probe on the centre: step aside, perpendicular to the velocity
    const l = Math.hypot(x, y);
    out.x = (x / l) * this.maxSpeed - this.vel.x;
    out.y = (y / l) * this.maxSpeed - this.vel.y;
    return out;
  }

  /**
   * contain: stay inside the world [0, width] × [0, height]. Inside a band of
   * `margin` along a wall, the desired speed back inwards grows from 0 to
   * `speed` at the wall (only pushes, never pulls). EvoLab's walls.
   */
  contain(width: number, height: number, margin: number, speed = this.maxSpeed, out = this.steer): Vec2 {
    return behaviours.containWalls(out, this.pos, this.vel, width, height, margin, speed);
  }

  /**
   * boundaries (course): within `d` of an edge of the rectangle (bx, by, bw,
   * bh), the desired velocity is the velocity "reflected" off that edge (like
   * a billiard ball), at maxSpeed. (The course version returned the desired
   * velocity; this returns the steering force, desired − velocity.)
   */
  boundaries(bx: number, by: number, bw: number, bh: number, d: number, out = this.steer): Vec2 {
    let dx = 0;
    let dy = 0;
    let hit = false;
    if (this.pos.x < bx + d) { dx = this.maxSpeed; dy = this.vel.y; hit = true; }
    else if (this.pos.x > bx + bw - d) { dx = -this.maxSpeed; dy = this.vel.y; hit = true; }
    if (this.pos.y < by + d) { dx = this.vel.x; dy = this.maxSpeed; hit = true; }
    else if (this.pos.y > by + bh - d) { dx = this.vel.x; dy = -this.maxSpeed; hit = true; }
    if (!hit) { out.x = 0; out.y = 0; return out; }
    const l = Math.hypot(dx, dy) || 1;
    out.x = (dx / l) * this.maxSpeed - this.vel.x;
    out.y = (dy / l) * this.maxSpeed - this.vel.y;
    return out;
  }

  /**
   * weightedSteering (course): the weighted sum of follow, separate, wander
   * and avoidAhead (weights in `weights`); world parts are optional. Returns
   * the sum (apply it with applyForce).
   */
  weightedSteering(world: { path?: Path; others?: readonly Body[]; obstacles?: readonly Obstacle[] } = {}, out = this.steer): Vec2 {
    let x = 0;
    let y = 0;
    const t = this.tmp2;
    if (world.path) { this.follow(world.path, t); x += t.x * this.weights.follow; y += t.y * this.weights.follow; }
    if (world.others) { this.separate(world.others, this.separationRadius, t); x += t.x * this.weights.separate; y += t.y * this.weights.separate; }
    this.wander(this.maxSpeed, t); x += t.x * this.weights.wander; y += t.y * this.weights.wander;
    if (world.obstacles) { this.avoidAhead(world.obstacles, t); x += t.x * this.weights.avoid; y += t.y * this.weights.avoid; }
    out.x = x;
    out.y = y;
    return out;
  }

  // ── Locomotion ──

  /** applyForce: adds a force to the sum applied at the next update. */
  applyForce(f: Vec2): void {
    this.force.x += f.x;
    this.force.y += f.y;
  }

  /**
   * applyForcePriority: Reynolds' prioritized ("truncated running sum")
   * combination: a force only gets the part of the maxForce budget that the
   * forces applied before it left. Apply in priority order (reflexes first):
   * nothing can talk a vehicle into a rock. Returns false once the budget is spent.
   */
  applyForcePriority(f: Vec2): boolean {
    return accumulateForce(this.force, f, this.maxForce);
  }

  /** The vehicle's only force this step (replaces the sum). */
  setForce(x: number, y: number): void {
    this.force.x = x;
    this.force.y = y;
  }

  resetForce(): void {
    this.force.x = 0;
    this.force.y = 0;
  }

  /**
   * update: one step of locomotion (semi-implicit Euler, Newton):
   *   F = force capped at maxForce,  acc = F / mass,
   *   vel += acc · dt (then |vel| ≤ maxSpeed),  pos += vel · dt;
   * then the force sum is cleared for the next step (the course's acc.set(0, 0)).
   */
  update(dt: number): void {
    const f = Math.hypot(this.force.x, this.force.y);
    const s = f > this.maxForce ? this.maxForce / f : 1;
    this.acc.x = (this.force.x * s) / this.mass;
    this.acc.y = (this.force.y * s) / this.mass;
    integrate(this.pos, this.vel, this.force, this.mass, this.maxForce, this.maxSpeed, dt);
    this.force.x = 0;
    this.force.y = 0;
  }

  /** The heading follows the velocity while moving (kept when nearly stopped). */
  faceVelocity(): void {
    this.heading = headingFromVelocity(this.vel, this.heading);
  }

  /** edges (course): wrap around a width × height world (leaving one side, entering the other). */
  edges(width: number, height: number): void {
    if (this.pos.x > width + this.r) this.pos.x = -this.r;
    else if (this.pos.x < -this.r) this.pos.x = width + this.r;
    if (this.pos.y > height + this.r) this.pos.y = -this.r;
    else if (this.pos.y < -this.r) this.pos.y = height + this.r;
  }
}
