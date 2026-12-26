import { vec2, type Vec2 } from '../core/vec2';
import { isAware } from '../perception/detection';
import type { World } from '../world/world';
import type { Agents } from './agent';
import { Animal, MAX_PREDICTION } from './animal';
import { RABBIT } from './species';

/** The scripted rabbit grazes on cells at least this tall. */
export const GRAZE_MIN_GRASS = 0.1;

/**
 * A rabbit: a Vehicle (through Animal) living in its slot of the simulation.
 * Its brain chooses among the Vehicle's behaviours (see Simulation.brainSteer);
 * `scripted` is the hand-written placeholder used for comparisons and tests.
 */
export class Rabbit extends Animal {
  private readonly threatPos = vec2();
  private readonly threatVel = vec2();

  constructor(agents: Agents, id: number, env: { speed: number }) {
    super(agents, id, RABBIT, env);
  }

  /**
   * Scripted rabbit (comparison mode): evade the fox it is aware of; else,
   * hungry on grass, graze (wander slowly); else wander at a stroll.
   * `maxSpeed` = its top speed now (passed in: computed once per step).
   */
  scripted(world: World, maxSpeed: number, out: Vec2): Vec2 {
    const a = this.agents;
    if (isAware(a, this.id)) {
      this.believedTarget(this.threatPos, this.threatVel);
      return this.evade(this.threatPos, this.threatVel, maxSpeed, MAX_PREDICTION, out);
    }
    const hungry = a.energy[this.id] < 0.9 * this.sp.maxEnergy;
    if (hungry && world.vegetation.heightAt(this.pos.x, this.pos.y) >= GRAZE_MIN_GRASS) {
      return this.wander(this.topSpeed * this.sp.grazeFraction, out);
    }
    return this.wander(this.topSpeed * this.sp.cruiseFraction, out);
  }
}
