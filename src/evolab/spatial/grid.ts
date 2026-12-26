/**
 * Uniform spatial grid for neighbour queries.
 *
 * Naively, "who is near me?" means checking every other agent: N² distance
 * tests per tick (40 000 for 200 agents, 1 000 000 for 1000). Instead the world
 * is cut into square cells of size ≈ the largest perception radius. A query
 * for radius r ≤ cellSize only looks at the cells the circle touches (at most
 * 3×3 = 9), so the cost per query depends on local density, not on N.
 *
 * Storage without allocation ("counting sort" into flat arrays), rebuilt every tick:
 *   1. count how many agents fall in each cell,
 *   2. prefix sum → cellStart[c] = where cell c's list begins in `items`,
 *   3. write each agent id into its cell's slot.
 * Agents are inserted in id order, so each cell's list is sorted by id and
 * query results come out in a deterministic order.
 */
export class SpatialGrid {
  readonly cols: number;
  readonly rows: number;
  private readonly cellStart: Int32Array; // length cells + 1
  private readonly cursor: Int32Array; // per-cell counter / write position
  private readonly items: Int32Array; // agent ids grouped by cell
  private posX: ArrayLike<number> = [];
  private posY: ArrayLike<number> = [];

  constructor(width: number, height: number, readonly cellSize: number, capacity: number) {
    this.cols = Math.max(1, Math.ceil(width / cellSize));
    this.rows = Math.max(1, Math.ceil(height / cellSize));
    const cells = this.cols * this.rows;
    this.cellStart = new Int32Array(cells + 1);
    this.cursor = new Int32Array(cells);
    this.items = new Int32Array(capacity);
  }

  private col(x: number): number {
    const c = Math.floor(x / this.cellSize);
    return c < 0 ? 0 : c >= this.cols ? this.cols - 1 : c;
  }

  private row(y: number): number {
    const r = Math.floor(y / this.cellSize);
    return r < 0 ? 0 : r >= this.rows ? this.rows - 1 : r;
  }

  /**
   * Re-bins agents 0..count−1 from their current positions. If `alive` is
   * given, slots where alive[i] is 0 (dead agents) are left out. If `species`
   * and `only` are given, only agents with species[i] === only are kept
   * (one grid per species: a rabbit looking for foxes never scans rabbits).
   */
  rebuild(
    posX: ArrayLike<number>, posY: ArrayLike<number>, count: number,
    alive?: ArrayLike<number>, species?: ArrayLike<number>, only = -1,
  ): void {
    this.posX = posX;
    this.posY = posY;
    const cursor = this.cursor;
    const start = this.cellStart;
    cursor.fill(0);
    for (let i = 0; i < count; i++) {
      if ((alive && !alive[i]) || (species && only >= 0 && species[i] !== only)) continue;
      cursor[this.row(posY[i]) * this.cols + this.col(posX[i])]++;
    }
    start[0] = 0;
    for (let c = 0; c < cursor.length; c++) {
      start[c + 1] = start[c] + cursor[c];
      cursor[c] = start[c];
    }
    for (let i = 0; i < count; i++) {
      if ((alive && !alive[i]) || (species && only >= 0 && species[i] !== only)) continue;
      this.items[cursor[this.row(posY[i]) * this.cols + this.col(posX[i])]++] = i;
    }
  }

  /**
   * Writes into `out` the ids of agents within `radius` of (x, y), exact distance
   * test included. Returns how many were written (at most out.length).
   */
  queryRadius(x: number, y: number, radius: number, out: Int32Array): number {
    const r2 = radius * radius;
    const c0 = this.col(x - radius), c1 = this.col(x + radius);
    const r0 = this.row(y - radius), r1 = this.row(y + radius);
    let n = 0;
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const cell = row * this.cols + col;
        for (let k = this.cellStart[cell]; k < this.cellStart[cell + 1]; k++) {
          const id = this.items[k];
          const dx = this.posX[id] - x;
          const dy = this.posY[id] - y;
          if (dx * dx + dy * dy <= r2) {
            if (n >= out.length) return n;
            out[n++] = id;
          }
        }
      }
    }
    return n;
  }
}
