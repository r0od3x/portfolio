import type { Rng } from '../core/rng';
import type { Vec2 } from '../core/vec2';

/** Kinds of obstacle (only the look differs: physically every obstacle is a circle). */
export const BOULDER = 0;
export const WALL_STONE = 1;
/** Game-mode scenery (never in the ecosystem or training worlds): a tree trunk, a fallen log (a row of circles), a stump. */
export const TREE = 2;
export const LOG = 3;
export const STUMP = 4;
/** Game mode, built by the player between waves: a fence post (a fence is a row of overlapping posts with a rabbit gap). */
export const FENCE = 5;

/**
 * An obstacle is a circle that blocks movement AND line of sight.
 * Bigger shapes are built out of circles: a dry-stone wall is a row of
 * overlapping stones, a rock pile is a cluster of boulders. All the physics,
 * line-of-sight and sensor code only ever deals with circles.
 */
export interface Obstacle {
  x: number;
  y: number;
  r: number;
  /** BOULDER (default), WALL_STONE, TREE, LOG, STUMP or FENCE: used for rendering only. */
  kind?: number;
}

export interface TerrainOptions {
  /** Dry-stone walls (bent rows of stones with rabbit-sized gaps). */
  walls: number;
  /** Rock piles (clusters of boulders). */
  rockClusters: number;
  /** Big single boulders. */
  boulders: number;
  /** Groves of 1–4 trees (with the odd stump). Game mode only; default 0. */
  trees?: number;
  /** Fallen logs. Game mode only; default 0. */
  logs?: number;
}

/** Trees in a grove keep this much free space between trunks (wider than a fox, 1.6 m). */
const TREE_PASSAGE = 2.2;

/** Physical radius of a wall stone (fixed, so gaps have an exact width). */
export const WALL_STONE_RADIUS = 0.85;
/** Distance between neighbouring stone centres: less than 2r, so stones overlap and nothing slips between them. */
export const WALL_STONE_SPACING = 1.5;
/**
 * Leaving one stone out makes a gap whose free width (surface to surface) is
 * 2 × spacing − 2r = 1.3 m: wider than a rabbit (1.0 m), narrower than a fox (1.6 m).
 * Rabbits can slip through, foxes must go around — a pure consequence of body size.
 */
export const RABBIT_GAP = 2 * WALL_STONE_SPACING - 2 * WALL_STONE_RADIUS;
/** Free space kept between different features, so every animal can pass between them. */
const FEATURE_GAP = 3.5;
/** Features stay this far from the world border. */
const BORDER_MARGIN = 8;

/** True if `candidate` circles keep at least FEATURE_GAP from every circle already placed. */
function clearOf(candidate: Obstacle[], placed: readonly Obstacle[]): boolean {
  for (const c of candidate) {
    for (const o of placed) {
      if (Math.hypot(c.x - o.x, c.y - o.y) < c.r + o.r + FEATURE_GAP) return false;
    }
  }
  return true;
}

function inside(c: Obstacle[], width: number, height: number): boolean {
  return c.every((o) => o.x - o.r >= BORDER_MARGIN && o.x + o.r <= width - BORDER_MARGIN
    && o.y - o.r >= BORDER_MARGIN && o.y + o.r <= height - BORDER_MARGIN);
}

/**
 * A dry-stone wall: a polyline of 2 segments (with a bend of 30–80°), 10–18 m
 * each, filled with stones every WALL_STONE_SPACING metres. 1–2 stones (not at
 * the ends) are left out to make rabbit-sized gaps.
 */
function makeWall(rng: Rng, width: number, height: number): Obstacle[] {
  const x0 = rng.range(0, width);
  const y0 = rng.range(0, height);
  let angle = rng.range(-Math.PI, Math.PI);
  const points: [number, number][] = [[x0, y0]];
  for (let s = 0; s < 2; s++) {
    if (s > 0) angle += (rng.next() < 0.5 ? -1 : 1) * rng.range(0.5, 1.4);
    const len = rng.range(10, 18);
    const [px, py] = points[points.length - 1];
    points.push([px + Math.cos(angle) * len, py + Math.sin(angle) * len]);
  }
  // Stones every WALL_STONE_SPACING metres measured ALONG the polyline (exact spacing,
  // so a removed stone always leaves a gap of exactly RABBIT_GAP on a straight part).
  const stones: Obstacle[] = [];
  let seg = 0;
  let segStart = 0; // distance along the wall where segment `seg` starts
  const segLen = (s: number) => Math.hypot(points[s + 1][0] - points[s][0], points[s + 1][1] - points[s][1]);
  const total = segLen(0) + segLen(1);
  for (let d = 0; d <= total; d += WALL_STONE_SPACING) {
    while (seg < points.length - 2 && d > segStart + segLen(seg)) { segStart += segLen(seg); seg++; }
    const t = (d - segStart) / segLen(seg);
    const [ax, ay] = points[seg];
    const [bx, by] = points[seg + 1];
    stones.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, r: WALL_STONE_RADIUS, kind: WALL_STONE });
  }
  // Rabbit gaps: remove 1–2 stones away from the ends and from each other.
  const gaps = 1 + rng.int(2);
  for (let g = 0; g < gaps && stones.length > 8; g++) {
    const k = 3 + rng.int(stones.length - 6);
    stones.splice(k, 1);
  }
  return stones;
}

/** A rock pile: 4–7 boulders (radius 1.2–2.4 m) scattered around a centre (they may overlap). */
function makeCluster(rng: Rng, width: number, height: number): Obstacle[] {
  const cx = rng.range(0, width);
  const cy = rng.range(0, height);
  const n = 4 + rng.int(4);
  const rocks: Obstacle[] = [];
  for (let k = 0; k < n; k++) {
    rocks.push({ x: cx + rng.gaussian(0, 2.2), y: cy + rng.gaussian(0, 2.2), r: rng.range(1.2, 2.4), kind: BOULDER });
  }
  return rocks;
}

/**
 * A grove: 1–4 trunks (radius 0.45–0.7 m) around a centre, each kept
 * TREE_PASSAGE apart so every animal can walk between them; about one in five
 * is a stump (smaller, kind STUMP). The canopy is drawn only: physically a tree
 * is its trunk, which blocks movement and line of sight like a rock.
 */
function makeGrove(rng: Rng, width: number, height: number): Obstacle[] {
  const cx = rng.range(0, width);
  const cy = rng.range(0, height);
  const n = 1 + rng.int(4);
  const trees: Obstacle[] = [];
  for (let k = 0; k < n; k++) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const stump = rng.next() < 0.2;
      const t: Obstacle = {
        x: cx + rng.gaussian(0, 3.5), y: cy + rng.gaussian(0, 3.5),
        r: stump ? rng.range(0.4, 0.5) : rng.range(0.45, 0.7), kind: stump ? STUMP : TREE,
      };
      if (trees.every((o) => Math.hypot(t.x - o.x, t.y - o.y) >= t.r + o.r + TREE_PASSAGE)) { trees.push(t); break; }
    }
  }
  return trees;
}

/**
 * A fallen log: 3.5–6 m long, circles of radius 0.4–0.5 m every 0.6 m along a
 * straight line (they overlap, so nothing slips through). Stored consecutively,
 * so the renderer can draw one trunk from the first circle to the last.
 */
function makeLog(rng: Rng, width: number, height: number): Obstacle[] {
  const x0 = rng.range(0, width);
  const y0 = rng.range(0, height);
  const a = rng.range(-Math.PI, Math.PI);
  const len = rng.range(3.5, 6);
  const r = rng.range(0.4, 0.5);
  const log: Obstacle[] = [];
  for (let d = 0; d <= len; d += 0.6) log.push({ x: x0 + Math.cos(a) * d, y: y0 + Math.sin(a) * d, r, kind: LOG });
  return log;
}

/**
 * Builds the terrain: walls first (they need the most room), then rock piles,
 * then single boulders. Each feature is placed by rejection sampling: try a
 * random placement and keep it only if it is inside the world (with a margin)
 * and FEATURE_GAP away from everything placed before (50 tries per feature).
 */
export function generateTerrain(rng: Rng, width: number, height: number, opts: TerrainOptions): Obstacle[] {
  const placed: Obstacle[] = [];
  const add = (make: () => Obstacle[]) => {
    for (let attempt = 0; attempt < 50; attempt++) {
      const f = make();
      if (inside(f, width, height) && clearOf(f, placed)) {
        placed.push(...f);
        return;
      }
    }
  };
  for (let k = 0; k < opts.walls; k++) add(() => makeWall(rng, width, height));
  for (let k = 0; k < opts.rockClusters; k++) add(() => makeCluster(rng, width, height));
  for (let k = 0; k < opts.boulders; k++) {
    add(() => [{ x: rng.range(0, width), y: rng.range(0, height), r: rng.range(2.2, 3.6), kind: BOULDER }]);
  }
  // Game scenery last: with 0 trees and logs (every non-game world) the random stream above is unchanged.
  for (let k = 0; k < (opts.trees ?? 0); k++) add(() => makeGrove(rng, width, height));
  for (let k = 0; k < (opts.logs ?? 0); k++) add(() => makeLog(rng, width, height));
  return placed;
}

/** True if a circle of `radius` at (x, y) overlaps an obstacle. */
export function overlapsObstacle(x: number, y: number, radius: number, obstacles: readonly Obstacle[]): boolean {
  for (const o of obstacles) {
    const R = o.r + radius;
    if ((x - o.x) ** 2 + (y - o.y) ** 2 < R * R) return true;
  }
  return false;
}

/**
 * Hard collision, the safety net behind avoidance steering. If the body
 * overlaps an obstacle: push it back onto the surface along the normal
 * n = (pos − centre) / |pos − centre|, and cancel the part of the velocity
 * that goes into the obstacle (v −= n·(v·n) when v·n < 0). The tangential part
 * stays, so the agent slides along the rock.
 *
 * Stones of a wall touch each other, so getting out of one stone can push a
 * body into its neighbour: the pass is repeated (COLLISION_PASSES times). In a
 * gap too narrow for the body, the pushes of the two stones point back out of
 * the gap, so a fox can't squeeze through a rabbit gap.
 */
const COLLISION_PASSES = 8;
export function resolveObstacleCollisions(pos: Vec2, vel: Vec2, radius: number, obstacles: readonly Obstacle[]): void {
  for (let pass = 0; pass < COLLISION_PASSES; pass++) {
    let moved = false;
    for (let k = 0; k < obstacles.length; k++) {
      const o = obstacles[k];
      const R = o.r + radius;
      let dx = pos.x - o.x;
      let dy = pos.y - o.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= R * R) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-9) { dx = 1; dy = 0; d = 1; } // exactly at the centre: pick a direction
      const nx = dx / d;
      const ny = dy / d;
      pos.x = o.x + nx * R;
      pos.y = o.y + ny * R;
      const vn = vel.x * nx + vel.y * ny;
      if (vn < 0) {
        vel.x -= nx * vn;
        vel.y -= ny * vn;
      }
      moved = true;
    }
    if (!moved) return;
  }
}
