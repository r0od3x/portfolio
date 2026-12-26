import { BRAIN_INPUTS, BRAIN_OUTPUTS, GENOME_LENGTH } from '../brain/genome';

/**
 * All agents, stored as a "structure of arrays": one typed array per field,
 * indexed by slot. No object per agent, so nothing is allocated in the tick
 * loop, loops are cache-friendly, and snapshots are straight copies.
 *
 * Births and deaths: a dead agent's slot goes on a free stack and the next
 * birth reuses it, so memory never grows. `count` is the number of slots ever
 * used (loops go over 0..count−1 and skip dead ones). `uid` is a unique,
 * never-reused id, used for lineage (parentUid).
 */
export class Agents {
  /** Slots 0..count−1 have been used at least once (some may be dead). */
  count = 0;
  /** Alive agents per species. */
  readonly speciesCount = new Int32Array(2);

  readonly alive: Uint8Array;
  readonly species: Uint8Array;
  readonly uid: Uint32Array;
  readonly parentUid: Uint32Array;
  readonly generation: Uint32Array;

  readonly posX: Float64Array;
  readonly posY: Float64Array;
  readonly velX: Float64Array;
  readonly velY: Float64Array;
  /** Facing direction (radians); follows the velocity while the agent moves. */
  readonly heading: Float64Array;
  /** Angle of the wander target on the wander circle, relative to the heading. */
  readonly wanderAngle: Float64Array;
  /** Body traits decoded from the genome at birth. */
  readonly maxSpeed: Float64Array;
  readonly visionRange: Float64Array;
  /**
   * How far everyone sees right now, as a fraction of their vision range
   * (game mode: night and fog; 1 elsewhere). Perception uses
   * visionRange × sightScale; the energy cost uses the gene's visionRange.
   */
  sightScale = 1;
  /** Full field-of-view angle (radians) and the cosine of its half, used by the FOV test. */
  readonly fov: Float64Array;
  readonly cosHalfFov: Float64Array;
  /** Reaction delay (s), random per individual (not inherited). */
  readonly reaction: Float64Array;
  /** 0 = exhausted, 1 = fresh. */
  readonly stamina: Float64Array;

  // ── Awareness: the one thing this agent has noticed (a threat for rabbits, prey for foxes) ──
  /** Slot of the tracked agent, or −1. */
  readonly trackId: Int32Array;
  /** uid of the tracked agent (detects that the slot was reused after its death). */
  readonly trackUid: Uint32Array;
  /** Seconds since it was noticed (aware once ≥ reaction). */
  readonly trackTime: Float64Array;
  /** Seconds since it was last seen (forgotten after the species' memory). */
  readonly trackLost: Float64Array;
  /** Last seen position and velocity. */
  readonly trackX: Float64Array;
  readonly trackY: Float64Array;
  readonly trackVX: Float64Array;
  readonly trackVY: Float64Array;
  /** Last cover (tall grass) point found by the sensors, refreshed every few ticks. */
  readonly coverFound: Uint8Array;
  readonly coverX: Float64Array;
  readonly coverY: Float64Array;

  readonly energy: Float64Array;
  /** Seconds. */
  readonly age: Float64Array;
  /** Seconds until the agent may reproduce again. */
  readonly cooldown: Float64Array;
  /** Lifetime counters used for its fitness score (Hall of Fame, training). */
  readonly children: Uint16Array;
  readonly catches: Uint16Array;
  /** Energy gained from food (grass for rabbits, prey for foxes). */
  readonly energyGained: Float64Array;
  /** Energy spent on movement (the k·speed² part of the cost). */
  readonly runEnergy: Float64Array;
  /** Grass height eaten (rabbits). */
  readonly grassEaten: Float64Array;
  /** Rabbits: chases survived (see Simulation.updateChases). */
  readonly escapes: Uint16Array;
  /**
   * Training arenas with prey respawn: age when first caught (−1 = never). A
   * caught rabbit is put back as prey, but its own score stops there.
   */
  readonly caughtAt: Float64Array;
  /** Rabbits: currently being chased, and seconds since the last chaser left. */
  readonly inChase: Uint8Array;
  readonly calmTime: Float64Array;
  /** 1 = driven by the hand-written rules instead of its brain (training opponents, benchmarks). */
  readonly scripted: Uint8Array;

  /** Flat genome storage, GENOME_LENGTH genes per slot. */
  readonly genes: Float32Array;
  /** Last sensor vector (BRAIN_INPUTS per slot) and brain outputs (BRAIN_OUTPUTS per slot). The outputs also hold the 2 memory values fed back next tick. */
  readonly inputs: Float32Array;
  readonly outputs: Float32Array;

  private readonly free: Int32Array;
  private freeTop = 0;
  private nextUid = 1;

  constructor(readonly capacity: number) {
    this.alive = new Uint8Array(capacity);
    this.species = new Uint8Array(capacity);
    this.uid = new Uint32Array(capacity);
    this.parentUid = new Uint32Array(capacity);
    this.generation = new Uint32Array(capacity);
    this.posX = new Float64Array(capacity);
    this.posY = new Float64Array(capacity);
    this.velX = new Float64Array(capacity);
    this.velY = new Float64Array(capacity);
    this.heading = new Float64Array(capacity);
    this.wanderAngle = new Float64Array(capacity);
    this.maxSpeed = new Float64Array(capacity);
    this.visionRange = new Float64Array(capacity);
    this.fov = new Float64Array(capacity);
    this.cosHalfFov = new Float64Array(capacity);
    this.reaction = new Float64Array(capacity);
    this.stamina = new Float64Array(capacity);
    this.trackId = new Int32Array(capacity);
    this.trackUid = new Uint32Array(capacity);
    this.trackTime = new Float64Array(capacity);
    this.trackLost = new Float64Array(capacity);
    this.trackX = new Float64Array(capacity);
    this.trackY = new Float64Array(capacity);
    this.trackVX = new Float64Array(capacity);
    this.trackVY = new Float64Array(capacity);
    this.coverFound = new Uint8Array(capacity);
    this.coverX = new Float64Array(capacity);
    this.coverY = new Float64Array(capacity);
    this.energy = new Float64Array(capacity);
    this.age = new Float64Array(capacity);
    this.cooldown = new Float64Array(capacity);
    this.children = new Uint16Array(capacity);
    this.catches = new Uint16Array(capacity);
    this.energyGained = new Float64Array(capacity);
    this.runEnergy = new Float64Array(capacity);
    this.grassEaten = new Float64Array(capacity);
    this.escapes = new Uint16Array(capacity);
    this.caughtAt = new Float64Array(capacity);
    this.inChase = new Uint8Array(capacity);
    this.calmTime = new Float64Array(capacity);
    this.scripted = new Uint8Array(capacity);
    this.genes = new Float32Array(capacity * GENOME_LENGTH);
    this.inputs = new Float32Array(capacity * BRAIN_INPUTS);
    this.outputs = new Float32Array(capacity * BRAIN_OUTPUTS);
    this.free = new Int32Array(capacity);
  }

  get aliveCount(): number {
    return this.speciesCount[0] + this.speciesCount[1];
  }

  /**
   * Takes a slot (most recently freed first, else a new one) and resets it.
   * The caller fills genes, decoded traits, energy… Returns −1 if full.
   */
  add(species: number, x: number, y: number, heading: number, parentUid = 0, generation = 0): number {
    let id: number;
    if (this.freeTop > 0) id = this.free[--this.freeTop];
    else if (this.count < this.capacity) id = this.count++;
    else return -1;
    this.alive[id] = 1;
    this.species[id] = species;
    this.uid[id] = this.nextUid++;
    this.parentUid[id] = parentUid;
    this.generation[id] = generation;
    this.posX[id] = x;
    this.posY[id] = y;
    this.velX[id] = 0;
    this.velY[id] = 0;
    this.heading[id] = heading;
    this.wanderAngle[id] = 0;
    this.energy[id] = 0;
    this.age[id] = 0;
    this.cooldown[id] = 0;
    this.children[id] = 0;
    this.catches[id] = 0;
    this.energyGained[id] = 0;
    this.runEnergy[id] = 0;
    this.grassEaten[id] = 0;
    this.escapes[id] = 0;
    this.caughtAt[id] = -1;
    this.inChase[id] = 0;
    this.calmTime[id] = 0;
    this.scripted[id] = 0;
    this.stamina[id] = 1;
    this.trackId[id] = -1;
    this.trackUid[id] = 0;
    this.coverFound[id] = 0;
    this.inputs.fill(0, id * BRAIN_INPUTS, (id + 1) * BRAIN_INPUTS);
    this.outputs.fill(0, id * BRAIN_OUTPUTS, (id + 1) * BRAIN_OUTPUTS);
    this.speciesCount[species]++;
    return id;
  }

  /** Gives agent id a new uid: whoever tracked it loses it (it "is" another animal now). */
  renew(id: number): void {
    this.uid[id] = this.nextUid++;
  }

  kill(id: number): void {
    if (!this.alive[id]) return;
    this.alive[id] = 0;
    this.speciesCount[this.species[id]]--;
    this.free[this.freeTop++] = id;
  }
}
