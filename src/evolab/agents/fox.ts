import { vec2, type Vec2 } from '../core/vec2';
import { isAware } from '../perception/detection';
import { avoidTallGrass } from '../steering/behaviours';
import type { Vegetation } from '../world/vegetation';
import type { Agents } from './agent';
import { Animal, MAX_PREDICTION } from './animal';
import { FOX } from './species';

/**
 * A fox: a Vehicle (through Animal) living in its slot of the simulation. It
 * has one behaviour more than a rabbit: tall grass is solid for a fox, so it
 * steers around it with three whiskers (like the obstacle feelers).
 */
export class Fox extends Animal {
  private readonly preyPos = vec2();
  private readonly preyVel = vec2();

  constructor(agents: Agents, id: number, env: { speed: number }) {
    super(agents, id, FOX, env);
  }

  /** avoidTallGrass: whiskers ahead and ±35°; turn away from the closer hit, brake if the middle one hits. */
  avoidTallGrass(veg: Vegetation, lookAhead: number, speed = this.maxSpeed, out = this.steer): Vec2 {
    return avoidTallGrass(out, this.pos, this.vel, veg, lookAhead, speed);
  }

  /**
   * Scripted fox (comparison mode): when hungry (or always, in tests) and
   * aware of a rabbit, pursue where it believes the rabbit is going; otherwise
   * wander at a stroll. `maxSpeed` = its top speed now.
   */
  scripted(alwaysHunt: boolean, maxSpeed: number, out: Vec2): Vec2 {
    const a = this.agents;
    const hungry = alwaysHunt || a.energy[this.id] < this.sp.huntBelowEnergy * this.sp.maxEnergy;
    if (hungry && isAware(a, this.id)) {
      this.believedTarget(this.preyPos, this.preyVel);
      return this.pursue(this.preyPos, this.preyVel, maxSpeed, MAX_PREDICTION, out);
    }
    return this.wander(this.topSpeed * this.sp.cruiseFraction, out);
  }
}
