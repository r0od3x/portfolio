import type { Agents } from '../agents/agent';
import { FOX, RABBIT, SPECIES } from '../agents/species';
import { BRAIN_INPUTS, BRAIN_OUTPUTS } from '../brain/genome';
import type { SpatialGrid } from '../spatial/grid';
import type { World } from '../world/world';
import { isAware } from './detection';
import { castRay } from './raycast';

/**
 * The sensor vector: everything the brain knows, built ONLY from the agent's
 * own perception. Egocentric (angles relative to my heading, as sin/cos so
 * that −179° and +179° are close numbers) and scaled to [−1, 1].
 *
 * "Closeness" = 1 − distance/range, mapped to [−1, 1]: −1 = nothing / far, +1 = touching.
 */
export const SENSOR_NAMES = [
  'aware',          // 0  +1 aware of my target/threat, −1 not
  'tgt close',      // 1  closeness of the tracked agent (believed position)
  'tgt sin',        // 2  its direction: sin (+ = to my left)
  'tgt cos',        // 3  its direction: cos (+ = ahead)
  'tgt closing',    // 4  how fast the distance shrinks (+ = getting closer)
  'tgt faces me',   // 5  cos of the angle between its heading and the direction to me
  'in its FOV',     // 6  estimate: +1 if I'm probably inside its vision cone
  'cover seen',     // 7  +1 if I see tall grass
  'cover close',    // 8
  'cover sin',      // 9
  'cover cos',      // 10
  'energy',         // 11
  'stamina',        // 12
  'speed',          // 13
  'ray −60°',       // 14 obstacle rays (rocks + walls): closeness
  'ray −30°',       // 15
  'ray 0°',         // 16
  'ray +30°',       // 17
  'ray +60°',       // 18
  'mates near',     // 19 same-species neighbours within FLOCK_RADIUS
  'mates dir sin',  // 20 their average heading, relative to mine
  'mates dir cos',  // 21
  'in cover',       // 22 +1 if I stand in tall grass
  'memory 1',       // 23 my own outputs 6 and 7 from the previous tick
  'memory 2',       // 24
] as const;

export const RAY_ANGLES = [-60, -30, 0, 30, 60].map((d) => (d * Math.PI) / 180);
/** Obstacle rays look this far (m): short "whiskers", independent of vision. */
export const RAY_LENGTH = 15;
/** Neighbours of the same species within this distance count for "mates" and flocking. */
export const FLOCK_RADIUS = 10;
/** Cover is searched along this many rays spread over the field of view… */
const COVER_RAYS = 7;
/** …every COVER_INTERVAL ticks per agent (staggered by id); in between the found point is remembered. */
export const COVER_INTERVAL = 3;
/** Closing speed is divided by this (m/s) before clamping to [−1, 1]. */
export const CLOSING_SCALE = 15;
/** "Mates near" saturates at this many neighbours. */
const MATES_FULL = 8;

/** Per-tick by-products of the sensors, reused by the steering blend and the debug view. */
export interface SensorScratch {
  /** Believed position/velocity of the tracked agent (valid if aware). */
  tgtX: number; tgtY: number; tgtVX: number; tgtVY: number;
  coverFound: boolean; coverX: number; coverY: number;
  /** Distance along each obstacle ray (RAY_LENGTH if clear). */
  rayDist: Float64Array;
  mates: number;
  /** Average velocity and centre of the mates, and the separation vector Σ (me − mate)/d². */
  matesVX: number; matesVY: number; matesCX: number; matesCY: number;
  sepX: number; sepY: number;
}

export function createSensorScratch(): SensorScratch {
  return {
    tgtX: 0, tgtY: 0, tgtVX: 0, tgtVY: 0,
    coverFound: false, coverX: 0, coverY: 0,
    rayDist: new Float64Array(RAY_ANGLES.length),
    mates: 0, matesVX: 0, matesVY: 0, matesCX: 0, matesCY: 0, sepX: 0, sepY: 0,
  };
}

const clamp1 = (v: number) => (v < -1 ? -1 : v > 1 ? 1 : v);
/** [0, 1] → [−1, 1] */
const signed = (c: number) => 2 * c - 1;

/** Distance from (x, y) along unit direction (dx, dy) to the world border. */
function rayToWalls(x: number, y: number, dx: number, dy: number, w: number, h: number, maxLen: number): number {
  let t = maxLen;
  if (dx > 1e-9) t = Math.min(t, (w - x) / dx);
  else if (dx < -1e-9) t = Math.min(t, -x / dx);
  if (dy > 1e-9) t = Math.min(t, (h - y) / dy);
  else if (dy < -1e-9) t = Math.min(t, -y / dy);
  return Math.max(0, t);
}

/**
 * Fills the BRAIN_INPUTS sensor values of agent i into a.inputs (and the
 * scratch). `mates` is the grid of the agent's own species; `neighbours` a
 * reusable id buffer. Never reads the true position of an agent it hasn't
 * perceived: the target comes from the awareness memory (trackX/Y/VX/VY).
 */
export function buildSensors(
  i: number, a: Agents, world: World, mates: SpatialGrid, neighbours: Int32Array, s: SensorScratch,
  refreshCover = true,
): void {
  const sp = SPECIES[a.species[i]];
  const otherSp = SPECIES[a.species[i] === FOX ? RABBIT : FOX];
  const x = a.posX[i];
  const y = a.posY[i];
  const h = a.heading[i];
  const hx = Math.cos(h);
  const hy = Math.sin(h);
  const range = a.visionRange[i] * a.sightScale;
  const inp = a.inputs;
  const o = i * BRAIN_INPUTS;

  // ── Tracked target / threat (dead-reckoned believed position) ──
  if (isAware(a, i)) {
    const lost = a.trackLost[i];
    s.tgtX = a.trackX[i] + a.trackVX[i] * lost;
    s.tgtY = a.trackY[i] + a.trackVY[i] * lost;
    s.tgtVX = a.trackVX[i];
    s.tgtVY = a.trackVY[i];
    const dx = s.tgtX - x;
    const dy = s.tgtY - y;
    const d = Math.max(Math.hypot(dx, dy), 1e-6);
    const ux = dx / d;
    const uy = dy / d;
    inp[o] = 1;
    inp[o + 1] = signed(1 - Math.min(1, d / range));
    inp[o + 2] = ux * -hy + uy * hx; // local y (left) component → sin
    inp[o + 3] = ux * hx + uy * hy; // local x (forward) component → cos
    // Closing speed: my velocity towards it minus its velocity towards me.
    inp[o + 4] = clamp1(((a.velX[i] - s.tgtVX) * ux + (a.velY[i] - s.tgtVY) * uy) / CLOSING_SCALE);
    const tv = Math.hypot(s.tgtVX, s.tgtVY);
    if (tv > 0.1) {
      // Its heading (from its perceived velocity) vs the direction from it to me.
      const facing = -(s.tgtVX * ux + s.tgtVY * uy) / tv;
      inp[o + 5] = facing;
      const meanFov = (otherSp.fovRange[0] + otherSp.fovRange[1]) / 2;
      inp[o + 6] = facing >= Math.cos(meanFov / 2) ? 1 : -1;
    } else {
      inp[o + 5] = 0; // standing still: its facing is unknown
      inp[o + 6] = 0;
    }
  } else {
    inp[o] = -1;
    inp[o + 1] = -1;
    inp[o + 2] = 0; inp[o + 3] = 0; inp[o + 4] = 0; inp[o + 5] = 0; inp[o + 6] = 0;
  }

  // ── Nearest visible tall-grass cover: march along rays spread over the field of view ──
  // (expensive, so only every COVER_INTERVAL ticks; in between the agent remembers the point,
  // and it is dropped if that grass has been eaten below the cover threshold)
  const veg = world.vegetation;
  if (refreshCover) {
    const fov = Math.min(a.fov[i], 2 * Math.PI);
    let best = Infinity;
    a.coverFound[i] = 0;
    for (let k = 0; k < COVER_RAYS; k++) {
      const ang = h - fov / 2 + (fov * (k + 0.5)) / COVER_RAYS;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const maxD = Math.min(range, castRay(x, y, dx, dy, range, world.obstacles)); // rocks hide cover too
      for (let t = veg.cellSize; t <= maxD && t < best; t += veg.cellSize) {
        if (veg.isTall(x + dx * t, y + dy * t)) {
          best = t;
          a.coverFound[i] = 1;
          a.coverX[i] = x + dx * t;
          a.coverY[i] = y + dy * t;
          break;
        }
      }
    }
  } else if (a.coverFound[i] && !veg.isTall(a.coverX[i], a.coverY[i])) {
    a.coverFound[i] = 0;
  }
  s.coverFound = a.coverFound[i] === 1;
  s.coverX = a.coverX[i];
  s.coverY = a.coverY[i];
  const coverD = Math.hypot(s.coverX - x, s.coverY - y);
  if (s.coverFound && coverD > 1e-6) {
    const best = coverD;
    const ux = (s.coverX - x) / best;
    const uy = (s.coverY - y) / best;
    inp[o + 7] = 1;
    inp[o + 8] = signed(1 - Math.min(1, best / range));
    inp[o + 9] = ux * -hy + uy * hx;
    inp[o + 10] = ux * hx + uy * hy;
  } else {
    inp[o + 7] = -1; inp[o + 8] = -1; inp[o + 9] = 0; inp[o + 10] = 0;
  }

  // ── Own body ──
  const speed = Math.hypot(a.velX[i], a.velY[i]);
  inp[o + 11] = clamp1(signed(a.energy[i] / sp.maxEnergy));
  inp[o + 12] = signed(a.stamina[i]);
  inp[o + 13] = clamp1(signed(speed / a.maxSpeed[i]));

  // ── Obstacle rays (rocks and walls) ──
  for (let k = 0; k < RAY_ANGLES.length; k++) {
    const ang = h + RAY_ANGLES[k];
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const d = Math.min(
      castRay(x, y, dx, dy, RAY_LENGTH, world.obstacles),
      rayToWalls(x, y, dx, dy, world.width, world.height, RAY_LENGTH),
    );
    s.rayDist[k] = d;
    inp[o + 14 + k] = signed(1 - d / RAY_LENGTH);
  }

  // ── Same-species neighbours (close range: seen or heard) ──
  const n = mates.queryRadius(x, y, FLOCK_RADIUS, neighbours);
  let count = 0;
  let vx = 0, vy = 0, cx = 0, cy = 0, sx = 0, sy = 0;
  for (let k = 0; k < n; k++) {
    const j = neighbours[k];
    if (j === i || !a.alive[j]) continue;
    count++;
    vx += a.velX[j]; vy += a.velY[j];
    cx += a.posX[j]; cy += a.posY[j];
    const ddx = x - a.posX[j];
    const ddy = y - a.posY[j];
    const d2 = Math.max(ddx * ddx + ddy * ddy, 0.01);
    sx += ddx / d2; sy += ddy / d2;
  }
  s.mates = count;
  s.sepX = sx; s.sepY = sy;
  if (count > 0) {
    s.matesVX = vx / count; s.matesVY = vy / count;
    s.matesCX = cx / count; s.matesCY = cy / count;
  } else {
    s.matesVX = 0; s.matesVY = 0; s.matesCX = x; s.matesCY = y;
  }
  inp[o + 19] = signed(Math.min(1, count / MATES_FULL));
  const mv = Math.hypot(s.matesVX, s.matesVY);
  if (mv > 0.1) {
    inp[o + 20] = (s.matesVX * -hy + s.matesVY * hx) / mv;
    inp[o + 21] = (s.matesVX * hx + s.matesVY * hy) / mv;
  } else {
    inp[o + 20] = 0; inp[o + 21] = 0;
  }

  // ── Cover and memory ──
  inp[o + 22] = veg.isTall(x, y) ? 1 : -1;
  inp[o + 23] = a.outputs[i * BRAIN_OUTPUTS + 6];
  inp[o + 24] = a.outputs[i * BRAIN_OUTPUTS + 7];
}

export const SENSOR_COUNT = SENSOR_NAMES.length;
if (SENSOR_COUNT !== BRAIN_INPUTS) throw new Error(`sensor layout (${SENSOR_COUNT}) ≠ BRAIN_INPUTS (${BRAIN_INPUTS})`);
