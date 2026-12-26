import type { Rng } from '../core/rng';
import type { Vec2 } from '../core/vec2';
import type { Obstacle } from './obstacles';

/** Side of a grass cell in metres. */
export const GRASS_CELL_SIZE = 2;
/** Grass at least this tall is cover: rabbits can hide in it, foxes can't enter it. */
export const COVER_THRESHOLD = 0.6;

/** Max height of ordinary meadow: below the cover threshold, so meadows are never cover. */
const MEADOW_FERTILITY = 0.45;
const MIN_FERTILITY = 0.05;
const PATCH_RADIUS: readonly [number, number] = [6, 14];
/** Width (m) of the soft edge of a fertile patch. */
const PATCH_EDGE = 3;
/** Logistic growth rate, per second. */
const GROWTH_RATE = 0.03;
/** Lets a bare cell restart on its own (wind-blown seeds). */
const SEED_RATE = 0.01;
/** How much lush neighbours speed up regrowth (grass spreads). */
const SPREAD = 0.3;

/**
 * Grass on a grid of square cells. Each cell has:
 *  - grass: current height in [0, 1] (food, and cover when ≥ COVER_THRESHOLD),
 *  - fertility: the maximum height it can reach there.
 *
 * Fertility is what keeps tall grass in PATCHES: ordinary meadow has fertility
 * 0.45 (always below the cover threshold), and only a few random round patches
 * have fertility up to 1. Under rocks nothing grows.
 */
export class Vegetation {
  readonly cols: number;
  readonly rows: number;
  /** Current grass heights, row-major (row = y). Swapped with a buffer each update. */
  grass: Float32Array;
  readonly fertility: Float32Array;
  /**
   * Game mode ("Save the rabbits!"): 1 where the player planted a bush. A bush
   * cell is always tall (cover, solid for foxes) and can't be eaten. Always 0
   * in the ecosystem, training and tests, so they are unchanged.
   */
  readonly bush: Uint8Array;
  private next: Float32Array;

  constructor(width: number, height: number, readonly cellSize = GRASS_CELL_SIZE) {
    this.cols = Math.ceil(width / cellSize);
    this.rows = Math.ceil(height / cellSize);
    const n = this.cols * this.rows;
    this.grass = new Float32Array(n);
    this.fertility = new Float32Array(n);
    this.bush = new Uint8Array(n);
    this.next = new Float32Array(n);
  }

  /** Builds the fertility map (meadow + random tall patches, nothing under rocks) and initial grass. */
  static create(width: number, height: number, rng: Rng, patchCount: number, obstacles: readonly Obstacle[]): Vegetation {
    const v = new Vegetation(width, height);
    v.fertility.fill(MEADOW_FERTILITY);

    for (let p = 0; p < patchCount; p++) {
      const cx = rng.range(0, width);
      const cy = rng.range(0, height);
      const r = rng.range(PATCH_RADIUS[0], PATCH_RADIUS[1]);
      v.forEachCellNear(cx, cy, r + PATCH_EDGE, (i, x, y) => {
        // 1 inside the radius, fading linearly to meadow across the edge band.
        const d = Math.hypot(x - cx, y - cy);
        const t = Math.min(1, Math.max(0, (r + PATCH_EDGE - d) / PATCH_EDGE));
        v.fertility[i] = Math.max(v.fertility[i], MEADOW_FERTILITY + (1 - MEADOW_FERTILITY) * t);
      });
    }
    for (const o of obstacles) {
      v.forEachCellNear(o.x, o.y, o.r, (i, x, y) => {
        if (Math.hypot(x - o.x, y - o.y) <= o.r) v.fertility[i] = MIN_FERTILITY;
      });
    }
    for (let i = 0; i < v.grass.length; i++) v.grass[i] = v.fertility[i] * rng.range(0.7, 1);
    return v;
  }

  /** Calls fn(cellIndex, cellCentreX, cellCentreY) for every cell whose centre is within r of (x, y). Setup only. */
  private forEachCellNear(x: number, y: number, r: number, fn: (i: number, cx: number, cy: number) => void): void {
    const cs = this.cellSize;
    const c0 = Math.max(0, Math.floor((x - r) / cs)), c1 = Math.min(this.cols - 1, Math.floor((x + r) / cs));
    const r0 = Math.max(0, Math.floor((y - r) / cs)), r1 = Math.min(this.rows - 1, Math.floor((y + r) / cs));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const cx = (col + 0.5) * cs;
        const cy = (row + 0.5) * cs;
        if (Math.hypot(cx - x, cy - y) <= r) fn(row * this.cols + col, cx, cy);
      }
    }
  }

  /** Index of the cell containing (x, y), clamped to the grid. */
  cellOf(x: number, y: number): number {
    let c = Math.floor(x / this.cellSize);
    let r = Math.floor(y / this.cellSize);
    c = c < 0 ? 0 : c >= this.cols ? this.cols - 1 : c;
    r = r < 0 ? 0 : r >= this.rows ? this.rows - 1 : r;
    return r * this.cols + c;
  }

  heightAt(x: number, y: number): number {
    return this.grass[this.cellOf(x, y)];
  }

  /** In tall grass = in cover (used by rabbits to hide, and to block foxes). */
  isTall(x: number, y: number): boolean {
    return this.grass[this.cellOf(x, y)] >= COVER_THRESHOLD;
  }

  /** Removes up to `amount` of grass height at (x, y); returns how much was actually eaten. */
  eat(x: number, y: number, amount: number): number {
    const i = this.cellOf(x, y);
    if (this.bush[i]) return 0; // a planted bush is shelter, not food
    const eaten = Math.min(this.grass[i], amount);
    this.grass[i] -= eaten;
    return eaten;
  }

  /**
   * Regrowth over dt seconds, for every cell:
   *
   *   dh/dt = GROWTH · (h + SEED + SPREAD · avgNeighbours) · (1 − h / fertility)
   *
   * - (1 − h/fertility): logistic brake, growth stops at the cell's fertility.
   * - (h + …): grass grows from existing grass, so a bare cell restarts slowly
   *   unless its 4 neighbours are lush (spreading).
   * Computed into a second buffer, then swapped, so every cell reads the
   * OLD neighbour values (the scan order doesn't matter).
   */
  update(dt: number): void {
    const { cols, rows, grass, fertility, next } = this;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        let sum = 0;
        let n = 0;
        if (col > 0) { sum += grass[i - 1]; n++; }
        if (col < cols - 1) { sum += grass[i + 1]; n++; }
        if (row > 0) { sum += grass[i - cols]; n++; }
        if (row < rows - 1) { sum += grass[i + cols]; n++; }
        const h = grass[i];
        const growth = GROWTH_RATE * (h + SEED_RATE + (SPREAD * sum) / n) * (1 - h / fertility[i]);
        const v = h + growth * dt;
        next[i] = v < 0 ? 0 : v > 1 ? 1 : v;
      }
    }
    this.next = grass;
    this.grass = next;
  }

  /**
   * Hard block for animals that can't enter tall grass (foxes). If the move
   * from (oldX, oldY) to pos enters a DIFFERENT cell that is tall, try keeping
   * only the x part of the move, then only the y part (so the fox slides along
   * the edge of the patch), else cancel the move. A fox standing in a cell
   * where grass grew tall under it can still walk out.
   */
  blockTall(oldX: number, oldY: number, pos: Vec2, vel: Vec2): void {
    const from = this.cellOf(oldX, oldY);
    if (!this.blockedFrom(from, pos.x, pos.y)) return;
    if (!this.blockedFrom(from, pos.x, oldY)) { pos.y = oldY; vel.y = 0; return; }
    if (!this.blockedFrom(from, oldX, pos.y)) { pos.x = oldX; vel.x = 0; return; }
    pos.x = oldX; pos.y = oldY;
    vel.x = 0; vel.y = 0;
  }

  private blockedFrom(fromCell: number, x: number, y: number): boolean {
    const c = this.cellOf(x, y);
    return c !== fromCell && this.grass[c] >= COVER_THRESHOLD;
  }

  /** True if moving from (oldX, oldY) to (x, y) enters a different, tall cell. */
  entersTall(oldX: number, oldY: number, x: number, y: number): boolean {
    return this.blockedFrom(this.cellOf(oldX, oldY), x, y);
  }

  /**
   * An animal that can't enter tall grass flattens the cell it stands on, so
   * grass can't grow tall around it and trap it. Without this, a fox standing
   * at the edge of a patch while the patch regrows ends up locked inside.
   */
  trample(x: number, y: number): void {
    const i = this.cellOf(x, y);
    if (this.grass[i] >= COVER_THRESHOLD) this.grass[i] = COVER_THRESHOLD - 0.01;
  }

  /**
   * Game mode: plants a bush of radius r at (x, y): every cell whose centre is
   * within r (and not inside a rock) becomes permanently tall (fertility 1,
   * height 1) and inedible. Returns the number of cells planted.
   */
  plantBush(x: number, y: number, r: number, obstacles: readonly Obstacle[]): number {
    let planted = 0;
    this.forEachCellNear(x, y, r, (i, cx, cy) => {
      for (const o of obstacles) if (Math.hypot(cx - o.x, cy - o.y) <= o.r) return;
      this.bush[i] = 1;
      this.fertility[i] = 1;
      this.grass[i] = 1;
      planted++;
    });
    return planted;
  }

  totalGrass(): number {
    let s = 0;
    for (let i = 0; i < this.grass.length; i++) s += this.grass[i];
    return s;
  }
}
