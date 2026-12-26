import type { Vec2 } from '../core/vec2';

/**
 * A 2D vector stored in slot `i` of two shared arrays (x in `xs`, y in
 * `ys`): reading or writing `.x` / `.y` reads or writes the arrays directly.
 *
 * The simulation keeps its animals in "structure of arrays" form (posX[],
 * posY[], velX[]…), which keeps perception, the spatial grid and the
 * snapshots fast. A Rabbit or a Fox is a Vehicle whose `pos` and `vel` are
 * SlotVec2s on its own slot: one single copy of the data, seen as a vector by
 * the Vehicle and as arrays by the rest of the simulation. Nothing is copied
 * back and forth, so the two views can never disagree.
 */
export class SlotVec2 implements Vec2 {
  constructor(private readonly xs: Float64Array, private readonly ys: Float64Array, private readonly i: number) {}

  get x(): number { return this.xs[this.i]; }
  set x(v: number) { this.xs[this.i] = v; }
  get y(): number { return this.ys[this.i]; }
  set y(v: number) { this.ys[this.i] = v; }
}
