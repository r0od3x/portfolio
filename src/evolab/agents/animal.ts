import type { Vec2 } from '../core/vec2';
import type { Agents } from './agent';
import { effectiveMaxSpeed } from './physics';
import { SPECIES, type SpeciesConfig } from './species';
import { SlotVec2 } from './slotVec2';
import { Vehicle } from './vehicle';

/** Pursue / evade look at most this far ahead (s). */
export const MAX_PREDICTION = 1.5;

/**
 * An animal of the simulation: a Vehicle whose state lives in its slot of
 * the simulation's arrays (Agents). Position and velocity are SlotVec2s;
 * heading, wander angle and top speed are read from and written to the same
 * arrays, so the Vehicle and the rest of the simulation (perception, grid,
 * analytics, snapshots) always see the same animal.
 *
 * Its top speed is the one its body allows right now: the gene-decoded top
 * speed, lowered when its stamina is exhausted, times the environment's
 * speed factor (snow, game mode only). Its mass, largest force, radius and
 * wander settings come from its species.
 */
export class Animal extends Vehicle {
  readonly sp: SpeciesConfig;

  constructor(
    readonly agents: Agents,
    /** The animal's slot in the arrays. */
    readonly id: number,
    readonly species: number,
    /** The simulation's environment (game mode: snow slows everyone; 1 elsewhere). */
    private readonly env: { speed: number },
  ) {
    super(new SlotVec2(agents.posX, agents.posY, id), new SlotVec2(agents.velX, agents.velY, id));
    const sp = SPECIES[species];
    this.sp = sp;
    this.mass = sp.mass;
    this.maxForce = sp.maxForce;
    this.r = sp.radius;
    this.wanderDistance = sp.wanderDistance;
    this.wanderRadius = sp.wanderRadius;
    this.wanderJitter = sp.wanderJitter;
  }

  /** What the body allows now: gene top speed × stamina factor × environment. */
  override get maxSpeed(): number {
    const a = this.agents;
    return effectiveMaxSpeed(a.maxSpeed[this.id], a.stamina[this.id], this.sp.tiredSpeedFraction) * this.env.speed;
  }
  /** Setting the top speed sets the gene-decoded one (the body's limit before tiredness). */
  override set maxSpeed(v: number) { this.agents.maxSpeed[this.id] = v; }

  /** The gene-decoded top speed (before tiredness and weather): scripted strolls are a fraction of it. */
  get topSpeed(): number { return this.agents.maxSpeed[this.id]; }

  /**
   * What this animal believes about the target it tracks (its perception, not
   * the truth): the last position it saw, moved on by the last velocity it
   * saw for the time since it lost sight (dead reckoning). Written into pos / vel.
   */
  believedTarget(pos: Vec2, vel: Vec2): void {
    const a = this.agents;
    const i = this.id;
    const lost = a.trackLost[i];
    pos.x = a.trackX[i] + a.trackVX[i] * lost;
    pos.y = a.trackY[i] + a.trackVY[i] * lost;
    vel.x = a.trackVX[i];
    vel.y = a.trackVY[i];
  }

  override get heading(): number { return this.agents.heading[this.id]; }
  override set heading(v: number) { this.agents.heading[this.id] = v; }

  override get wanderTheta(): number { return this.agents.wanderAngle[this.id]; }
  override set wanderTheta(v: number) { this.agents.wanderAngle[this.id] = v; }
}
