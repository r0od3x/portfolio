import { DT, type DemoMode, type SimConfig } from '../core/config';
import { Rng } from '../core/rng';
import { vec2, type Vec2 } from '../core/vec2';
import { Agents } from '../agents/agent';
import { canReproduce, CATCH_MARGIN, energyCostPerSecond, grazeAmount, preyEnergyGain } from '../agents/ecology';
import { staminaRate } from '../agents/physics';
import type { Animal } from '../agents/animal';
import { MAX_PREDICTION } from '../agents/animal';
import { Rabbit } from '../agents/rabbit';
import { Fox } from '../agents/fox';
import { FOX, MAX_VISION_RANGE, RABBIT, SPECIES } from '../agents/species';
import {
  BODY_GENES, BRAIN_HIDDEN, BRAIN_INPUTS, BRAIN_OFFSET, BRAIN_OUTPUTS,
  copyGenome, GENE_FOV, GENE_MAX_SPEED, GENE_SIGMA, GENE_VISION_RANGE, GENOME_LENGTH, geneToRange, randomizeGenome,
} from '../brain/genome';
import { mutate, tournament, uniformCrossover } from '../evolution/ga';
import { ecosystemScore, HallOfFame } from '../evolution/hallOfFame';
import { MLP } from '../brain/mlp';
import { buildSensors, COVER_INTERVAL, createSensorScratch, FLOCK_RADIUS, RAY_ANGLES } from '../perception/sensors';
import { inFov, cosHalf } from '../perception/fov';
import { segmentBlocked } from '../perception/raycast';
import { canSee, clearTrack, isAware, updateAwareness } from '../perception/detection';
import { SpatialGrid } from '../spatial/grid';
import {
  behaviourWeight, lateralOffset, OUT_EVADE, OUT_FLOCK, OUT_LATERAL, OUT_SEEK, OUT_SPEED, OUT_WANDER, toUnit,
} from '../steering/blend';
import { overlapsObstacle, resolveObstacleCollisions, type Obstacle } from '../world/obstacles';
import { World } from '../world/world';
import { H_DURATION, H_END_TIME, HuntTracker, RECORD_SIZE } from '../analytics/hunts';
import { Recorder, RECORD_EVERY, RECORD_FRAMES } from '../analytics/recorder';
import { escapeScore, HighlightReel, huntScore, LEAD_IN, type Clip, type ClipKind } from '../analytics/highlights';
import {
  E_COVER_TIME, E_DURATION, E_END_TIME, E_FOX_GEN, E_FOX_UID, E_MAX_SPEED, E_MIN_DIST, E_RABBIT_GEN, E_RABBIT_UID,
  E_SIGHT_BROKEN, E_START_TIME, ESCAPE_SIZE, ESCAPE_STYLES, labelEscape,
} from '../analytics/escapes';

/** Floats per agent in a snapshot: x, y, heading, species, visionRange, fov, awareness, uid, speed fraction. */
export const SNAPSHOT_STRIDE = 9;
/** Index of the speed (fraction of the animal's own top speed, 0–1) in a snapshot entry: drives the walk/run animation. */
export const SNAP_SPEED = 8;
/** Awareness value in snapshots: nothing tracked / noticed but still reacting / aware. */
export const AWARE_NONE = 0;
export const AWARE_REACTING = 1;
export const AWARE_YES = 2;
/** Game mode: a fox running from the park ranger (shown with its own marker). */
export const AWARE_SCARED = 3;
/** Game mode marker (Simulation.mark): a starving fox that no longer fears the ranger. */
export const MARK_RECKLESS = 4;
/** Game mode steering overrides (Simulation.overrideMode): arrive at a point, flee from a point. */
export const OVERRIDE_ARRIVE = 1;
export const OVERRIDE_FLEE = 2;

import { SCARE_HEAR, SCARE_MEMORY, SCARE_RANGE } from '../game/config';
export { SCARE_HEAR, SCARE_MEMORY, SCARE_RANGE };

const WALL_MARGIN = 10;
/** Look-ahead = base + speed × seconds (look further when running). */
const LOOK_AHEAD_BASE = 2;
const LOOK_AHEAD_TIME = 1;
const ARRIVE_SLOW_RADIUS = 15;
/** Grass is regrown every N ticks (with dt = N·DT): cheaper, and grass is slow anyway. */
export const VEGETATION_INTERVAL = 10;
/** Newborns appear within this distance of the parent (std-dev, metres). */
const BIRTH_SPREAD = 1;
/** Clicking selects the nearest animal within this distance. */
const SELECT_RADIUS = 6;
/** A parent looks for a mate (same species, mature) within this distance. */
const MATE_RADIUS = 15;
/** Mate choice: best (most energy) of up to this many random nearby candidates. */
const MATE_TOURNAMENT = 3;
/** Genomes kept per species in the Hall of Fame. */
const HALL_SIZE = 20;
/** A rabbit counts as chased while a fox aware of it is within this distance… */
export const CHASE_RADIUS = 20;
/** …and has escaped once no fox has chased it for this many seconds (and it is alive). */
export const ESCAPE_CALM = 3;

/** How many ancestors the inspector shows. */
const ANCESTRY_DEPTH = 6;

/** Switches for the headless training arenas (everything on in the ecosystem). */
export interface SimOptions {
  /** Births (and therefore crossover/mutation inside the world). */
  reproduction: boolean;
  /** Refill a species that falls below its minimum. */
  populationFloor: boolean;
  /** Offer every dead animal to the Hall of Fame. */
  hallOfFame: boolean;
  /**
   * Scripted foxes hunt whatever their energy. Normally they only hunt when
   * hungry (below huntBelowEnergy), which makes them pause after each catch: a
   * handicap for a benchmark opponent, so the tests switch it on.
   */
  alwaysHunt: boolean;
  /**
   * Training arenas: a caught rabbit is put back at a random spot away from the
   * foxes instead of dying, so prey density stays constant: a fox's chances
   * don't depend on what the other foxes already ate. The rabbit's own score
   * stops at its first capture (caughtAt).
   */
  respawnPrey: boolean;
  /**
   * Flight recorder + highlight reel (the watched ecosystem only: ~2–3 MB and
   * a little time per tick, useless in headless arenas). Read-only: the run is
   * the same with or without it.
   */
  record: boolean;
  /**
   * Measure chases (closest call, cover, line of sight, top speed) to label
   * every escape (counted in escapeStyles). On whenever `record` is; the
   * comparison arenas switch it on alone. Read-only, like the recorder.
   */
  measureChases: boolean;
}
const DEFAULT_OPTIONS: SimOptions = {
  reproduction: true, populationFloor: true, hallOfFame: true, alwaysHunt: false, respawnPrey: false, record: false, measureChases: false,
};
/** A respawned rabbit appears at least this far from every fox (if such a spot is found). */
const RESPAWN_CLEARANCE = 20;

/** Per-species averages, for the HUD and (Phase 8) charts. */
export interface SpeciesStats {
  count: number;
  genMax: number;
  genAvg: number;
  maxSpeed: number;
  visionRange: number;
  /** degrees */
  fov: number;
  sigma: number;
  hallBest: number;
}

export interface SimStats {
  rabbits: number;
  foxes: number;
  births: number;
  starved: number;
  caught: number;
  oldAge: number;
  respawns: number;
  /** Births with two parents (crossover) vs one (no mate nearby). */
  matings: number;
  /** Chases survived by rabbits. */
  escapes: number;
  species: SpeciesStats[];
}

/** Play mode: what the person's animal knows (see Simulation.playerStatus). */
export interface PlayerStatus {
  uid: number;
  alive: boolean;
  species: number;
  x: number;
  y: number;
  heading: number;
  visionRange: number;
  fov: number;
  /** Fractions 0–1. */
  energy: number;
  stamina: number;
  speed: number;
  catches: number;
  /** Seconds survived when caught (−1 = still free). */
  caughtAt: number;
  /** Aware of a target/threat, where it believes it is, and whether it sees it now. */
  aware: boolean;
  trackX: number;
  trackY: number;
  trackSeen: boolean;
  time: number;
}

/** Everything the debug view shows about one selected animal. */
export interface Inspection {
  uid: number;
  species: number;
  generation: number;
  parentUid: number;
  age: number;
  energy: number;
  maxEnergy: number;
  stamina: number;
  speed: number;
  maxSpeed: number;
  effMaxSpeed: number;
  visionRange: number;
  fov: number;
  reaction: number;
  x: number;
  y: number;
  heading: number;
  /** What it tracks: last known (or extrapolated) position, aware or still reacting, seconds since last seen. */
  track: { x: number; y: number; aware: boolean; lost: number } | null;
  children: number;
  catches: number;
  /** Its own mutation step size σ. */
  sigma: number;
  /** Parent, grandparent, … (up to ANCESTRY_DEPTH), with their generation. */
  ancestry: { uid: number; generation: number }[];
  inCover: boolean;
  /** False if it follows the hand-written rules (scripted / demo modes): then its brain outputs mean nothing. */
  brainDriven: boolean;
  /** Lines of sight to every animal of the other species within vision range: [x, y, kind] with kind 0 = in view, 1 = behind (heard only), 2 = blocked by a rock. */
  rays: number[];
  /** Brain: the sensor vector and the outputs of the last tick. */
  inputs: number[];
  outputs: number[];
  /** End points [x, y] of the 5 obstacle rays, and the cover point the agent sees (or null). */
  sensorRays: number[];
  cover: { x: number; y: number } | null;
}

/**
 * The simulation state and its tick. Never imports Babylon.js.
 *
 * One tick:
 *   1. rebuild the grids (one per species); every agent PERCEIVES (field of
 *      view, line of sight, probabilistic detection, memory)
 *   2. every agent builds its sensor vector, runs its brain, and turns the
 *      outputs into a steering force (reflexes keep priority)
 *   3. every agent moves (physics with stamina, collisions)
 *   4. rebuild the grids; ecology: energy, eating, catching, deaths, then births
 *   5. every VEGETATION_INTERVAL ticks: grass regrows
 *   6. population floor
 */
export class Simulation {
  readonly rng: Rng;
  readonly world: World;
  readonly agents: Agents;
  /** grids[species] contains only the alive agents of that species (cell = max vision range). */
  readonly grids: SpatialGrid[];
  /** Same, with small cells (= FLOCK_RADIUS) for the short-range "mates" sensor. */
  readonly mateGrids: SpatialGrid[];
  tick = 0;
  /** Increases every time the grass changes. */
  vegetationVersion = 0;

  /** What drives the agents (set from the UI): the brains by default. */
  demo: DemoMode = 'brain';
  /**
   * Play mode: the slot a person drives with the mouse (−1 = none), the ground
   * point they aim at, whether they sprint or stop. It follows live input, so a
   * played run is not reproducible: play mode is a demo, never an experiment.
   */
  player = -1;
  readonly playerTarget = vec2();
  playerSprint = false;
  playerStop = true;
  readonly target: Vec2;

  // Cumulative counters.
  births = 0;
  starved = 0;
  caught = 0;
  oldAge = 0;
  respawns = 0;
  matings = 0;
  escapes = 0;
  readonly options: SimOptions;

  /** Best genomes ever, per species: refills the population floor. */
  readonly hall = new HallOfFame(HALL_SIZE, SPECIES.length);
  /** Every hunt (fox aware of a rabbit → caught or lost), measured for the analytics. */
  readonly hunts: HuntTracker;
  /** Flight recorder and best catches / escapes (null unless options.record). */
  readonly recorder: Recorder | null;
  readonly reel: HighlightReel | null;
  // Chase measurements per rabbit (only kept when recording), for escape records.
  private readonly chaseStart: Float64Array;
  private readonly chaseMinDist: Float64Array;
  private readonly chaserSlot: Int32Array;
  private readonly chaserUid: Uint32Array;
  private readonly chaseCover: Float64Array;
  private readonly chaseSight: Uint8Array;
  private readonly chaseMaxSpeed: Float64Array;
  private readonly escapeRecord = new Float64Array(ESCAPE_SIZE);
  /** Escapes per style (ESCAPE_STYLES order), when chases are measured. */
  readonly escapeStyles = new Int32Array(ESCAPE_STYLES.length);
  /** Sum of the closest chaser distance over all measured escapes (mean = this / escapes counted). */
  escapeMinDistSum = 0;
  /** Is agent i's tracked animal in sight right now? (for the recorder; allocated once) */
  private readonly trackSeen = (i: number): boolean => {
    const a = this.agents;
    const t = a.trackId[i];
    return t >= 0 && a.alive[t] === 1 && a.uid[t] === a.trackUid[i] && canSee(a, i, t, this.world);
  };
  /**
   * Lineage by uid (uids are never reused): parent uid and generation of every
   * animal ever born, for the inspector's ancestry. Grows by doubling (rare).
   */
  private parentOf = new Uint32Array(1024);
  private generationOf = new Uint32Array(1024);

  private readonly forceX: Float64Array;
  private readonly forceY: Float64Array;
  private readonly neighbours: Int32Array;
  private readonly pendingParents: Int32Array;
  private readonly pendingMates: Int32Array;
  private readonly pendingMateUids: Uint32Array;
  private readonly mateCandidates: Int32Array;
  /** Per tick: 1 if some fox is chasing this rabbit. */
  private readonly chased: Uint8Array;
  /**
   * Game mode ("Save the rabbits!"): a scare source, the park ranger. Off in
   * every other world, so experiments are unchanged. When on, foxes that
   * PERCEIVE it (see scareReflex) run from it.
   */
  readonly scare = { active: false, x: 0, y: 0, recklessBelow: 0 };
  /**
   * GAME MODE ONLY — the environment (day/night, weather): `vision` scales how
   * far every animal sees (Agents.sightScale), `speed` scales every top speed.
   * Both 1 elsewhere (x × 1 = x exactly: experiments are unchanged).
   */
  readonly env = { vision: 1, speed: 1 };
  /** Per fox: seconds left of fear, where it last perceived the ranger, and whether it flees this tick. */
  private readonly fearTime: Float64Array;
  private readonly fearX: Float64Array;
  private readonly fearY: Float64Array;
  readonly fleeing: Uint8Array;
  /**
   * Game mode: per-animal steering override (herd commands),
   * replacing the brain (the reflexes still come first): mode 0 none,
   * OVERRIDE_ARRIVE at (x, y), OVERRIDE_FLEE from (x, y); at `speed` × top
   * speed, for `time` seconds (Infinity = until cleared). All 0 elsewhere.
   */
  readonly overrideMode: Uint8Array;
  readonly overrideX: Float64Array;
  readonly overrideY: Float64Array;
  readonly overrideTime: Float64Array;
  readonly overrideSpeed: Float64Array;
  /** Game mode: a marker shown in the snapshot instead of the awareness (MARK_RECKLESS; 0 = none). */
  readonly mark: Uint8Array;
  /** Game mode: circles (x, y, r triples) where a rabbit can't be caught (burrows). Empty elsewhere. */
  readonly safeZones: number[] = [];
  /** Increases whenever obstacles are added at run time (game mode fences), so the page can redraw them. */
  obstaclesVersion = 0;
  /** One network object runs every agent's brain (weights come from each genome). */
  private readonly mlp = new MLP(BRAIN_INPUTS, BRAIN_HIDDEN, BRAIN_OUTPUTS);
  private readonly sensors = createSensorScratch();
  private readonly wanderStep = Math.sqrt(DT);

  /**
   * Every animal is a Reynolds Vehicle (agents/vehicle.ts): slot i holds a
   * Rabbit or a Fox, whose position and velocity ARE that slot of the arrays
   * (SlotVec2). Both are built once per slot, so births and deaths never
   * allocate; vehicle(i) picks the one matching the slot's species.
   */
  private readonly rabbitBodies: Rabbit[];
  private readonly foxBodies: Fox[];

  // Scratch vectors, reused every tick (no allocation in the loop).
  private readonly otherPos = vec2();
  private readonly otherVel = vec2();
  private readonly f = vec2();

  constructor(readonly config: SimConfig, options: Partial<SimOptions> = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.rng = new Rng(config.seed);
    this.world = World.create(config, this.rng);
    const capacity = config.maxRabbits + config.maxFoxes;
    this.agents = new Agents(capacity);
    this.rabbitBodies = Array.from({ length: capacity }, (_, i) => new Rabbit(this.agents, i, this.env));
    this.foxBodies = Array.from({ length: capacity }, (_, i) => new Fox(this.agents, i, this.env));
    this.forceX = new Float64Array(capacity);
    this.forceY = new Float64Array(capacity);
    this.neighbours = new Int32Array(capacity);
    this.pendingParents = new Int32Array(capacity);
    this.pendingMates = new Int32Array(capacity);
    this.pendingMateUids = new Uint32Array(capacity);
    this.mateCandidates = new Int32Array(capacity);
    this.chased = new Uint8Array(capacity);
    this.fearTime = new Float64Array(capacity);
    this.fearX = new Float64Array(capacity);
    this.fearY = new Float64Array(capacity);
    this.fleeing = new Uint8Array(capacity);
    this.overrideMode = new Uint8Array(capacity);
    this.overrideX = new Float64Array(capacity);
    this.overrideY = new Float64Array(capacity);
    this.overrideTime = new Float64Array(capacity);
    this.overrideSpeed = new Float64Array(capacity);
    this.mark = new Uint8Array(capacity);
    this.hunts = new HuntTracker(capacity);
    this.recorder = this.options.record ? new Recorder(capacity) : null;
    this.reel = this.options.record ? new HighlightReel(this.world.vegetation.grass.length) : null;
    this.chaseStart = new Float64Array(capacity);
    this.chaseMinDist = new Float64Array(capacity);
    this.chaserSlot = new Int32Array(capacity);
    this.chaserUid = new Uint32Array(capacity);
    this.chaseCover = new Float64Array(capacity);
    this.chaseSight = new Uint8Array(capacity);
    this.chaseMaxSpeed = new Float64Array(capacity);
    this.grids = SPECIES.map(() => new SpatialGrid(config.worldWidth, config.worldHeight, MAX_VISION_RANGE, capacity));
    this.mateGrids = SPECIES.map(() => new SpatialGrid(config.worldWidth, config.worldHeight, FLOCK_RADIUS, capacity));
    this.target = vec2(config.worldWidth / 2, config.worldHeight / 2);

    for (let i = 0; i < config.rabbitCount; i++) this.spawnRandom(RABBIT);
    for (let i = 0; i < config.foxCount; i++) this.spawnRandom(FOX);
    if (config.seedGenomes) this.seedFromChampions(config.seedGenomes, config.seedGeneration ?? 0);
  }

  /**
   * Replaces the starting animals' random genomes by mutated copies of trained
   * champions (round-robin over the k champions of each species), so the
   * ecosystem starts from what training learned, with some diversity.
   */
  private seedFromChampions(seed: (Float32Array | null)[], generation: number): void {
    const a = this.agents;
    const used = [0, 0];
    for (let i = 0; i < a.count; i++) {
      const s = a.species[i];
      const pool = seed[s];
      if (!a.alive[i] || !pool || pool.length < GENOME_LENGTH) continue;
      const k = pool.length / GENOME_LENGTH;
      const c = used[s]++ % k;
      a.genes.set(pool.subarray(c * GENOME_LENGTH, (c + 1) * GENOME_LENGTH), i * GENOME_LENGTH);
      mutate(a.genes, i, this.rng);
      a.generation[i] = generation;
      this.decodeTraits(i);
    }
  }

  /** Puts a given genome (GENOME_LENGTH numbers) into agent id and decodes its body. Used by the arenas. */
  setGenome(id: number, genome: Float32Array): void {
    this.agents.genes.set(genome.subarray(0, GENOME_LENGTH), id * GENOME_LENGTH);
    this.decodeTraits(id);
  }

  /**
   * Makes agent id a "scripted" opponent: driven by the hand-written rules, with
   * average body genes (0.5 = middle of each species range), so benchmarks
   * always face the same kind of opponent.
   */
  makeScripted(id: number): void {
    const a = this.agents;
    a.scripted[id] = 1;
    for (let k = 0; k < BODY_GENES; k++) a.genes[id * GENOME_LENGTH + k] = 0.5;
    this.decodeTraits(id);
  }

  private maxOf(species: number): number {
    return species === RABBIT ? this.config.maxRabbits : this.config.maxFoxes;
  }

  /** Can an animal of this species stand at (x, y)? Not in a rock; foxes not in tall grass. */
  private isFreeSpot(species: number, x: number, y: number): boolean {
    if (overlapsObstacle(x, y, SPECIES[species].radius, this.world.obstacles)) return false;
    return species !== FOX || !this.world.vegetation.isTall(x, y);
  }

  /** Remembers who the parent of agent `id` is (by uid), for the ancestry. */
  private recordLineage(id: number): void {
    const a = this.agents;
    const uid = a.uid[id];
    if (uid >= this.parentOf.length) {
      let n = this.parentOf.length;
      while (n <= uid) n *= 2;
      const p = new Uint32Array(n); p.set(this.parentOf); this.parentOf = p;
      const g = new Uint32Array(n); g.set(this.generationOf); this.generationOf = g;
    }
    this.parentOf[uid] = a.parentUid[id];
    this.generationOf[uid] = a.generation[id];
  }

  /** Turns the genes of slot id into body traits; draws its (non-inherited) reaction delay. */
  private decodeTraits(id: number): void {
    const a = this.agents;
    this.recordLineage(id);
    const sp = SPECIES[a.species[id]];
    const g = id * GENOME_LENGTH;
    a.maxSpeed[id] = geneToRange(a.genes[g + GENE_MAX_SPEED], sp.maxSpeedRange);
    a.visionRange[id] = geneToRange(a.genes[g + GENE_VISION_RANGE], sp.visionRange);
    a.fov[id] = geneToRange(a.genes[g + GENE_FOV], sp.fovRange);
    a.cosHalfFov[id] = cosHalf(a.fov[id]);
    a.reaction[id] = this.rng.range(sp.reactionRange[0], sp.reactionRange[1]);
  }

  /** Generation-0 animal with a random genome at a random free spot. Used at start and by the population floor. */
  private spawnRandom(species: number): number {
    const sp = SPECIES[species];
    const { width, height } = this.world;
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 100; attempt++) {
      x = this.rng.range(sp.radius, width - sp.radius);
      y = this.rng.range(sp.radius, height - sp.radius);
      if (this.isFreeSpot(species, x, y)) break;
    }
    const a = this.agents;
    const id = a.add(species, x, y, this.rng.range(-Math.PI, Math.PI));
    if (id < 0) return id;
    randomizeGenome(a.genes, id, this.rng);
    this.decodeTraits(id);
    a.energy[id] = sp.startEnergy;
    // Spread ages so the first animals don't all mature and die at the same moment.
    a.age[id] = this.rng.range(0, sp.maxAge * 0.5);
    return id;
  }

  /**
   * Child of `parent` (and `mate`, or −1 if it reproduces alone): placed next
   * to the parent; genome = uniform crossover of both parents (or a copy of
   * the single parent), then mutated; generation = max of the parents' + 1.
   */
  private spawnChild(parent: number, mate: number): number {
    const a = this.agents;
    const species = a.species[parent];
    const sp = SPECIES[species];
    let x = a.posX[parent] + this.rng.gaussian(0, BIRTH_SPREAD);
    let y = a.posY[parent] + this.rng.gaussian(0, BIRTH_SPREAD);
    x = Math.min(Math.max(x, sp.radius), this.world.width - sp.radius);
    y = Math.min(Math.max(y, sp.radius), this.world.height - sp.radius);
    if (!this.isFreeSpot(species, x, y)) { x = a.posX[parent]; y = a.posY[parent]; }
    const gen = Math.max(a.generation[parent], mate >= 0 ? a.generation[mate] : 0) + 1;
    const id = a.add(species, x, y, this.rng.range(-Math.PI, Math.PI), a.uid[parent], gen);
    if (id < 0) return id;
    if (mate >= 0) {
      uniformCrossover(a.genes, parent, mate, id, this.rng);
      a.children[mate]++;
      this.matings++;
    } else {
      copyGenome(a.genes, parent, id);
    }
    a.children[parent]++;
    mutate(a.genes, id, this.rng);
    this.decodeTraits(id);
    a.energy[id] = sp.childEnergy;
    return id;
  }

  /**
   * Population floor: a mutated copy of a random Hall-of-Fame champion at a
   * random free spot (a random genome only while the hall is still empty).
   */
  private spawnFromHall(species: number): number {
    const sp = SPECIES[species];
    const { width, height } = this.world;
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 100; attempt++) {
      x = this.rng.range(sp.radius, width - sp.radius);
      y = this.rng.range(sp.radius, height - sp.radius);
      if (this.isFreeSpot(species, x, y)) break;
    }
    const a = this.agents;
    const id = a.add(species, x, y, this.rng.range(-Math.PI, Math.PI));
    if (id < 0) return id;
    const gen = this.hall.sampleInto(species, this.rng, a.genes, id);
    if (gen < 0) {
      randomizeGenome(a.genes, id, this.rng);
    } else {
      mutate(a.genes, id, this.rng);
      a.generation[id] = gen + 1;
    }
    this.decodeTraits(id);
    a.energy[id] = sp.startEnergy;
    return id;
  }

  /**
   * Training arenas: caught rabbit i goes back into the arena as fresh prey, at
   * a random free spot at least RESPAWN_CLEARANCE from every fox, rested and
   * fed, with a new uid (so the foxes that tracked it lose it). Its first
   * capture time is kept in caughtAt: its own score ends there.
   */
  private respawnPrey(i: number): void {
    const a = this.agents;
    if (a.caughtAt[i] < 0) a.caughtAt[i] = a.age[i];
    const sp = SPECIES[RABBIT];
    const { width, height } = this.world;
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 50; attempt++) {
      x = this.rng.range(sp.radius, width - sp.radius);
      y = this.rng.range(sp.radius, height - sp.radius);
      if (!this.isFreeSpot(RABBIT, x, y)) continue;
      let clear = true;
      for (let j = 0; j < a.count && clear; j++) {
        if (a.alive[j] && a.species[j] === FOX && (a.posX[j] - x) ** 2 + (a.posY[j] - y) ** 2 < RESPAWN_CLEARANCE ** 2) clear = false;
      }
      if (clear) break;
    }
    a.posX[i] = x;
    a.posY[i] = y;
    a.velX[i] = 0;
    a.velY[i] = 0;
    a.energy[i] = sp.startEnergy;
    a.stamina[i] = 1;
    a.inChase[i] = 0;
    a.calmTime[i] = 0;
    clearTrack(a, i);
    a.renew(i);
  }

  /** A copy of a highlight clip together with this world (terrain and grass grid), so it can be replayed anywhere. */
  clipWithWorld(kind: ClipKind, index: number): Clip | null {
    const c = this.reel?.clip(kind, index) ?? null;
    if (!c) return null;
    const v = this.world.vegetation;
    c.world = {
      width: this.world.width, height: this.world.height,
      obstacles: new Float32Array(this.world.obstacles.flatMap((o) => [o.x, o.y, o.r, o.kind ?? 0])),
      cols: v.cols, rows: v.rows, cellSize: v.cellSize,
    };
    return c;
  }

  /**
   * Game mode (waves): a new animal at (x, y) with this genome (null = the
   * scripted rules with average body genes), rested, with its species' start
   * energy (foxes: full energy). Returns its slot, or −1 if the world is full.
   */
  spawn(species: number, x: number, y: number, heading: number, genome: Float32Array | null, generation = 0): number {
    const a = this.agents;
    const id = a.add(species, x, y, heading, 0, generation);
    if (id < 0) return id;
    if (genome) {
      a.genes.set(genome.subarray(0, GENOME_LENGTH), id * GENOME_LENGTH);
      this.decodeTraits(id);
    } else {
      this.makeScripted(id);
    }
    a.energy[id] = species === FOX ? SPECIES[FOX].maxEnergy : SPECIES[species].startEnergy;
    this.overrideMode[id] = 0;
    this.mark[id] = 0;
    this.fleeing[id] = 0;
    return id;
  }

  /** Game mode: animal i was hit by the player's stone (removed like any death). */
  remove(i: number): void {
    if (this.agents.alive[i]) this.die(i);
  }

  /** Removes agent i and offers its genome to the Hall of Fame. */
  private die(i: number): void {
    const a = this.agents;
    this.hunts.onDeath(a, i, this.tick * DT);
    if (this.options.hallOfFame) this.hall.consider(a.species[i], a.genes, i, ecosystemScore(a.children[i], a.catches[i], a.age[i]), a.uid[i], a.generation[i]);
    a.kill(i);
  }

  /**
   * Mate for agent i: a tournament among mature animals of its species within
   * MATE_RADIUS (the one with most energy among up to MATE_TOURNAMENT random
   * candidates), or −1 if there is none. Uses its species' grid.
   */
  private findMate(i: number): number {
    const a = this.agents;
    const sp = SPECIES[a.species[i]];
    const n = this.grids[a.species[i]].queryRadius(a.posX[i], a.posY[i], MATE_RADIUS, this.neighbours);
    let m = 0;
    for (let k = 0; k < n; k++) {
      const j = this.neighbours[k];
      if (j !== i && a.alive[j] && a.age[j] >= sp.maturity) this.mateCandidates[m++] = j;
    }
    return tournament(this.mateCandidates, m, MATE_TOURNAMENT, a.energy, this.rng);
  }

  private rebuildGrids(): void {
    const a = this.agents;
    for (let s = 0; s < this.grids.length; s++) this.grids[s].rebuild(a.posX, a.posY, a.count, a.alive, a.species, s);
  }

  /** Advances the world by exactly one fixed step of DT seconds. */
  step(): void {
    const a = this.agents;
    a.sightScale = this.env.vision;
    this.rebuildGrids();
    for (let s = 0; s < this.mateGrids.length; s++) this.mateGrids[s].rebuild(a.posX, a.posY, a.count, a.alive, a.species, s);
    for (let i = 0; i < a.count; i++) {
      if (!a.alive[i]) continue;
      const other = a.species[i] === FOX ? RABBIT : FOX;
      updateAwareness(i, a, this.grids[other], this.world, this.rng, DT, this.neighbours);
    }
    this.updateChases();
    for (let i = 0; i < a.count; i++) if (a.alive[i]) this.computeForce(i);
    for (let i = 0; i < a.count; i++) if (a.alive[i]) this.move(i);
    this.hunts.update(a, this.tick * DT, DT);
    this.rebuildGrids();
    this.ecology();
    if (this.tick % VEGETATION_INTERVAL === 0) {
      const veg = this.world.vegetation;
      veg.update(VEGETATION_INTERVAL * DT);
      // Foxes trample the cell they stand on, so grass can't grow tall around them.
      for (let i = 0; i < a.count; i++) if (a.alive[i] && a.species[i] === FOX) veg.trample(a.posX[i], a.posY[i]);
      this.vegetationVersion++;
    }
    if (this.options.populationFloor) {
      for (let s = 0; s < SPECIES.length; s++) {
        while (a.speciesCount[s] < SPECIES[s].minPopulation && this.spawnFromHall(s) >= 0) this.respawns++;
      }
    }
    if (this.recorder && this.tick % RECORD_EVERY === 0) this.recorder.sample(a, this.trackSeen);
    this.tick++;
  }

  /**
   * Copies the clip of `rabbit` (and `fox`, if still the same animal) into the
   * highlight reel, if `score` earns it a place. The clip runs from LEAD_IN s
   * before `startTime` to now (at most RECORD_FRAMES frames). `record` is the
   * hunt or escape record to keep with it.
   */
  private offerClip(kind: ClipKind, score: number, fox: number, foxUid: number, rabbit: number, startTime: number, record: ArrayLike<number>, recOffset: number, recSize: number): void {
    const rec = this.recorder;
    const reel = this.reel;
    if (!rec || !reel) return;
    const index = reel.slotFor(kind, score);
    if (index < 0) return;
    const end = rec.frame;
    const wanted = Math.floor((startTime - LEAD_IN) / (RECORD_EVERY * DT));
    const from = Math.max(wanted, end - RECORD_FRAMES, rec.firstFrame(rabbit));
    if (end - from < 5) return; // too short to be worth watching
    const slot = reel.buffers(kind, index);
    const a = this.agents;
    const hasFox = fox >= 0 && a.uid[fox] === foxUid;
    rec.copy(rabbit, from, end, slot.rabbit);
    if (hasFox) rec.copy(fox, from, end, slot.fox);
    slot.grass.set(this.world.vegetation.grass);
    slot.bodies[0] = a.visionRange[rabbit];
    slot.bodies[1] = a.fov[rabbit];
    slot.bodies[2] = hasFox ? a.visionRange[fox] : 0;
    slot.bodies[3] = hasFox ? a.fov[fox] : 0;
    for (let k = 0; k < recSize; k++) slot.record[k] = record[recOffset + k];
    reel.commit(kind, index, score, from * RECORD_EVERY * DT, end - from, hasFox);
  }

  /**
   * Chase bookkeeping (a measurement, not perception: it may use true
   * positions). A rabbit is chased this tick if some fox is AWARE of it and
   * within CHASE_RADIUS. When a chased rabbit then spends ESCAPE_CALM seconds
   * with no chaser while alive, that counts as one escape.
   */
  private updateChases(): void {
    const a = this.agents;
    const chased = this.chased;
    const measure = this.reel !== null || this.options.measureChases; // only needed for highlights and escape styles
    const time = this.tick * DT;
    chased.fill(0, 0, a.count);
    for (let i = 0; i < a.count; i++) {
      if (!a.alive[i] || a.species[i] !== FOX || !isAware(a, i)) continue;
      const t = a.trackId[i];
      if (!a.alive[t] || a.uid[t] !== a.trackUid[i]) continue;
      const dx = a.posX[t] - a.posX[i];
      const dy = a.posY[t] - a.posY[i];
      if (dx * dx + dy * dy >= CHASE_RADIUS * CHASE_RADIUS) continue;
      if (measure) {
        if (!chased[t] && !a.inChase[t]) this.startChase(t, time); // a new chase begins this tick
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < this.chaseMinDist[t]) { this.chaseMinDist[t] = d; this.chaserSlot[t] = i; this.chaserUid[t] = a.uid[i]; }
        if (!this.chaseSight[t] && segmentBlocked(a.posX[i], a.posY[i], a.posX[t], a.posY[t], this.world.obstacles)) this.chaseSight[t] = 1;
      }
      chased[t] = 1;
    }
    for (let i = 0; i < a.count; i++) {
      if (!a.alive[i] || a.species[i] !== RABBIT) continue;
      if (chased[i]) {
        a.inChase[i] = 1;
        a.calmTime[i] = 0;
      } else if (a.inChase[i] && (a.calmTime[i] += DT) >= ESCAPE_CALM) {
        a.inChase[i] = 0;
        if (a.caughtAt[i] < 0) a.escapes[i]++; // a respawned rabbit's score is frozen
        this.escapes++;
        if (measure) this.recordEscape(i, time);
      }
      if (measure && a.inChase[i]) {
        if (this.world.vegetation.isTall(a.posX[i], a.posY[i])) this.chaseCover[i] += DT;
        const v = Math.hypot(a.velX[i], a.velY[i]) / a.maxSpeed[i];
        if (v > this.chaseMaxSpeed[i]) this.chaseMaxSpeed[i] = v;
      }
    }
  }

  private startChase(r: number, time: number): void {
    this.chaseStart[r] = time;
    this.chaseMinDist[r] = Infinity;
    this.chaserSlot[r] = -1;
    this.chaserUid[r] = 0;
    this.chaseCover[r] = 0;
    this.chaseSight[r] = 0;
    this.chaseMaxSpeed[r] = 0;
  }

  /** Rabbit r just escaped: fill the escape record and offer its clip to the highlight reel. */
  private recordEscape(r: number, time: number): void {
    const a = this.agents;
    const e = this.escapeRecord;
    const fox = this.chaserSlot[r];
    const foxHere = fox >= 0 && a.uid[fox] === this.chaserUid[r];
    e[E_END_TIME] = time;
    e[E_START_TIME] = this.chaseStart[r];
    e[E_RABBIT_UID] = a.uid[r];
    e[E_FOX_UID] = this.chaserUid[r];
    e[E_RABBIT_GEN] = a.generation[r];
    e[E_FOX_GEN] = foxHere ? a.generation[fox] : -1;
    e[E_DURATION] = time - this.chaseStart[r];
    e[E_MIN_DIST] = Number.isFinite(this.chaseMinDist[r]) ? this.chaseMinDist[r] : CHASE_RADIUS;
    e[E_COVER_TIME] = this.chaseCover[r];
    e[E_SIGHT_BROKEN] = this.chaseSight[r];
    e[E_MAX_SPEED] = this.chaseMaxSpeed[r];
    this.escapeStyles[ESCAPE_STYLES.indexOf(labelEscape(e))]++;
    this.escapeMinDistSum += e[E_MIN_DIST];
    this.offerClip('escape', escapeScore(e), fox, this.chaserUid[r], r, this.chaseStart[r], e, 0, ESCAPE_SIZE);
  }

  /** The Vehicle of animal i: a Rabbit or a Fox, by the species now living in slot i. */
  vehicle(i: number): Animal {
    return this.agents.species[i] === FOX ? this.foxBodies[i] : this.rabbitBodies[i];
  }

  private effMax(i: number): number {
    return this.vehicle(i).maxSpeed;
  }

  /**
   * Steering for animal i, through its Vehicle: reflexes first (fixed
   * priority, not controlled by the brain), then the brain's wish with
   * whatever force budget is left (Vehicle.applyForcePriority: Reynolds'
   * truncated running sum). The sum waits in the vehicle's force until move().
   */
  private computeForce(i: number): void {
    const a = this.agents;
    const species = a.species[i];
    const v = this.vehicle(i);
    const maxSpeed = v.maxSpeed;
    const f = this.f;
    v.resetForce();

    // Reflexes: always on, highest priority, not controlled by the brain.
    const lookAhead = LOOK_AHEAD_BASE + Math.hypot(v.vel.x, v.vel.y) * LOOK_AHEAD_TIME;
    v.applyForcePriority(v.avoid(this.world.obstacles, lookAhead, maxSpeed, f));
    if (species === FOX) v.applyForcePriority((v as Fox).avoidTallGrass(this.world.vegetation, lookAhead, maxSpeed, f));
    v.applyForcePriority(v.contain(this.world.width, this.world.height, WALL_MARGIN, maxSpeed, f));
    // Game mode: a fox that perceives the ranger runs from it, before the brain gets the leftover force.
    if (species === FOX && this.scare.active && this.scareReflex(i, v, f, maxSpeed)) v.applyForcePriority(f);

    // Wander angle drifts every tick (random walk, ∝ √dt so it doesn't depend on the step size).
    v.jitterWander(this.rng, this.wanderStep);

    if (i === this.player) this.playerSteer(i, v, f, maxSpeed);
    else if (this.overrideMode[i]) this.overrideSteer(i, v, f, maxSpeed);
    else switch (this.demo) {
      case 'brain':
        if (a.scripted[i]) this.scriptedSteer(v, f, maxSpeed);
        else this.brainSteer(i, v, f, maxSpeed);
        break;
      case 'seek': v.seek(this.target, maxSpeed, f); break;
      case 'arrive': v.arrive(this.target, maxSpeed, ARRIVE_SLOW_RADIUS, f); break;
      case 'flee': v.flee(this.target, maxSpeed, f); break;
      case 'wander': v.wander(v.topSpeed * v.sp.cruiseFraction, f); break;
      case 'scripted': this.scriptedSteer(v, f, maxSpeed); break;
    }
    v.applyForcePriority(f);

    this.forceX[i] = v.force.x;
    this.forceY[i] = v.force.y;
  }

  /**
   * GAME MODE ONLY — fox i and the park ranger. This is a game rule, not
   * evolved behaviour (the brains have no sensor for the ranger), and it obeys
   * the no-omniscience rule: the fox reacts only to what it perceives.
   *  - Perceive: the ranger is within SCARE_HEAR m (heard, any direction), or
   *    within its vision range AND inside its field of view AND not behind a
   *    rock (seen). Then it remembers that spot for SCARE_MEMORY s.
   *  - Flee (Reynolds flee from the remembered spot) while it is within
   *    SCARE_RANGE m: desired speed from 55% of its top speed (far) to 100%
   *    (close), so it panics near the ranger and sprints itself tired.
   * Writes the force into `out` and returns true when the fox flees.
   */
  private scareReflex(i: number, v: Animal, out: Vec2, maxSpeed: number): boolean {
    const a = this.agents;
    // A starving fox (game rule) is too hungry to care about the ranger.
    if (a.energy[i] < this.scare.recklessBelow * SPECIES[FOX].maxEnergy) { this.fleeing[i] = 0; return false; }
    const dx = this.scare.x - a.posX[i];
    const dy = this.scare.y - a.posY[i];
    const d = Math.hypot(dx, dy);
    const heard = d < SCARE_HEAR;
    const seen = d <= a.visionRange[i] * a.sightScale
      && inFov(Math.cos(a.heading[i]), Math.sin(a.heading[i]), dx, dy, a.cosHalfFov[i])
      && !segmentBlocked(a.posX[i], a.posY[i], this.scare.x, this.scare.y, this.world.obstacles);
    if (heard || seen) {
      this.fearTime[i] = SCARE_MEMORY;
      this.fearX[i] = this.scare.x;
      this.fearY[i] = this.scare.y;
    } else {
      this.fearTime[i] -= DT;
    }
    this.fleeing[i] = 0;
    if (this.fearTime[i] <= 0) return false;
    const dist = Math.hypot(this.fearX[i] - a.posX[i], this.fearY[i] - a.posY[i]);
    if (dist >= SCARE_RANGE) return false;
    this.otherPos.x = this.fearX[i];
    this.otherPos.y = this.fearY[i];
    v.flee(this.otherPos, maxSpeed * (0.55 + 0.45 * (1 - dist / SCARE_RANGE)), out);
    this.fleeing[i] = 1;
    return true;
  }

  /**
   * GAME MODE ONLY — a steering override set by the game (herd commands): the
   * vehicle's arrive at, or flee from, a point, at a fraction of the top
   * speed. It replaces the brain for its duration; the reflexes (rocks,
   * walls, tall grass for foxes) were already applied and keep priority.
   */
  private overrideSteer(i: number, v: Animal, out: Vec2, maxSpeed: number): void {
    this.otherPos.x = this.overrideX[i];
    this.otherPos.y = this.overrideY[i];
    const speed = maxSpeed * this.overrideSpeed[i];
    if (this.overrideMode[i] === OVERRIDE_FLEE) v.flee(this.otherPos, speed, out);
    else v.arrive(this.otherPos, speed, 3, out);
    if ((this.overrideTime[i] -= DT) <= 0) this.overrideMode[i] = 0;
  }

  /** Game mode: steer agent i by an override for `seconds` (see overrideSteer). */
  setOverride(i: number, mode: number, x: number, y: number, speed: number, seconds: number): void {
    this.overrideMode[i] = mode;
    this.overrideX[i] = x;
    this.overrideY[i] = y;
    this.overrideSpeed[i] = speed;
    this.overrideTime[i] = seconds;
  }

  /**
   * Game mode: obstacles added at run time (fences), between waves. They are
   * circles like every other obstacle, so collisions, line of sight, feelers
   * and sensors handle them at once.
   */
  addObstacles(list: readonly Obstacle[]): void {
    (this.world.obstacles as Obstacle[]).push(...list);
    this.obstaclesVersion++;
  }

  /** Is (x, y) inside a game-mode safe zone (a burrow)? */
  inSafeZone(x: number, y: number): boolean {
    const z = this.safeZones;
    for (let k = 0; k < z.length; k += 3) {
      const dx = x - z[k];
      const dy = y - z[k + 1];
      if (dx * dx + dy * dy < z[k + 2] * z[k + 2]) return true;
    }
    return false;
  }

  /**
   * The neural brain of agent i — the ACTION SELECTION layer of Reynolds'
   * model; the Vehicle's behaviours are the steering layer:
   *   sensors (25 inputs) → MLP (25 → 12 → 8, weights from its genome) → outputs.
   * Outputs become 4 behaviour weights in [0, 1] (seek target, evade, wander,
   * flock), a desired speed, a lateral offset of the seek point and 2 memory
   * values. The force is the weighted average of the vehicle's behaviours
   * (each computed at the desired speed) plus a speed controller along the heading:
   *
   *   force = Σ w_k · behaviour_k / max(1, Σ w_k)  +  forward · (desiredSpeed − speed)
   *
   * "Target" is the tracked rabbit for a fox and the nearest visible tall grass
   * for a rabbit. These are ACTUATORS (what the body can do), not strategies:
   * nothing says when to use them. Only evolution can make that useful.
   */
  private brainSteer(i: number, v: Animal, out: Vec2, maxSpeed: number): void {
    const a = this.agents;
    const s = this.sensors;
    const fox = a.species[i] === FOX;
    buildSensors(i, a, this.world, this.mateGrids[a.species[i]], this.neighbours, s, (this.tick + i) % COVER_INTERVAL === 0);
    const ob = i * BRAIN_OUTPUTS;
    this.mlp.forward(a.genes, i * GENOME_LENGTH + BRAIN_OFFSET, a.inputs, i * BRAIN_INPUTS, a.outputs, ob);
    const o = a.outputs;
    const wSeek = behaviourWeight(o[ob + OUT_SEEK]);
    const wEvade = behaviourWeight(o[ob + OUT_EVADE]);
    const wWander = behaviourWeight(o[ob + OUT_WANDER]);
    const wFlock = behaviourWeight(o[ob + OUT_FLOCK]);
    const speed = toUnit(o[ob + OUT_SPEED]) * maxSpeed;
    const pos = v.pos;
    const vel = v.vel;
    const f = this.f;
    const aware = isAware(a, i);
    let ax = 0;
    let ay = 0;
    let wsum = 0;

    // Seek the target (with prediction for moving prey), shifted sideways by the lateral output.
    let hasTarget = false;
    let tx = 0;
    let ty = 0;
    if (fox && aware) {
      const d = Math.hypot(s.tgtX - pos.x, s.tgtY - pos.y);
      const t = Math.min(d / Math.max(speed, 1), MAX_PREDICTION);
      tx = s.tgtX + s.tgtVX * t;
      ty = s.tgtY + s.tgtVY * t;
      hasTarget = true;
    } else if (!fox && s.coverFound) {
      tx = s.coverX;
      ty = s.coverY;
      hasTarget = true;
    }
    if (hasTarget) {
      const dx = tx - pos.x;
      const dy = ty - pos.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-6) {
        const off = lateralOffset(o[ob + OUT_LATERAL], d);
        tx += (-dy / d) * off; // left perpendicular of the direction to the target
        ty += (dx / d) * off;
      }
      this.otherPos.x = tx;
      this.otherPos.y = ty;
      v.seek(this.otherPos, speed, f);
      ax += wSeek * f.x; ay += wSeek * f.y; wsum += wSeek;
    }

    // Evade what I track (a fox for a rabbit; for a fox: back off from its prey).
    if (aware) {
      this.otherPos.x = s.tgtX; this.otherPos.y = s.tgtY;
      this.otherVel.x = s.tgtVX; this.otherVel.y = s.tgtVY;
      v.evade(this.otherPos, this.otherVel, speed, MAX_PREDICTION, f);
      ax += wEvade * f.x; ay += wEvade * f.y; wsum += wEvade;
    }

    v.wander(speed, f);
    ax += wWander * f.x; ay += wWander * f.y; wsum += wWander;

    if (s.mates > 0) {
      v.flock(s.mates, s.matesCX, s.matesCY, s.matesVX, s.matesVY, s.sepX, s.sepY, speed, f);
      ax += wFlock * f.x; ay += wFlock * f.y; wsum += wFlock;
    }

    // Speed controller: speed up or brake along the current direction.
    const sp = Math.hypot(vel.x, vel.y);
    const hx = sp > 0.05 ? vel.x / sp : Math.cos(a.heading[i]);
    const hy = sp > 0.05 ? vel.y / sp : Math.sin(a.heading[i]);
    const k = 1 / Math.max(1, wsum);
    out.x = ax * k + hx * (speed - sp);
    out.y = ay * k + hy * (speed - sp);
  }

  /** Scripted animals (comparison mode, tests): the Rabbit's or the Fox's own placeholder behaviour. */
  private scriptedSteer(v: Animal, out: Vec2, maxSpeed: number): void {
    if (v instanceof Fox) v.scripted(!!this.options.alwaysHunt, maxSpeed, out);
    else (v as Rabbit).scripted(this.world, maxSpeed, out);
  }

  /**
   * The person's animal: the vehicle arrives at the pointed ground point
   * (slowing down near it), walking at a speed that doesn't tire (just under
   * the sustainable speed) or sprinting at the stamina-limited top speed;
   * stop = brake. The reflexes (rocks, walls, tall grass for a fox) were
   * already applied before.
   */
  private playerSteer(i: number, v: Animal, out: Vec2, maxSpeed: number): void {
    const a = this.agents;
    if (this.playerStop) {
      // Brake as hard as the body allows: the force is capped at maxForce afterwards.
      out.x = -v.vel.x * 10;
      out.y = -v.vel.y * 10;
      return;
    }
    const speed = this.playerSprint ? maxSpeed : Math.min(maxSpeed, a.maxSpeed[i] * (v.sp.sustainableFraction - 0.05));
    v.arrive(this.playerTarget, speed, 3, out);
  }

  /** What the person's animal knows right now (its own body and its tracked target), for the play view. */
  playerStatus(): PlayerStatus | null {
    const i = this.player;
    if (i < 0) return null;
    const a = this.agents;
    const sp = SPECIES[a.species[i]];
    const tracking = a.alive[i] === 1 && a.trackId[i] >= 0;
    const t = a.trackId[i];
    return {
      uid: a.uid[i], alive: a.alive[i] === 1, species: a.species[i],
      x: a.posX[i], y: a.posY[i], heading: a.heading[i], visionRange: a.visionRange[i], fov: a.fov[i],
      energy: a.energy[i] / sp.maxEnergy, stamina: a.stamina[i], speed: Math.hypot(a.velX[i], a.velY[i]) / a.maxSpeed[i],
      catches: a.catches[i], caughtAt: a.caughtAt[i] >= 0 ? a.caughtAt[i] : a.alive[i] ? -1 : a.age[i],
      aware: tracking && isAware(a, i),
      trackX: tracking ? a.trackX[i] + a.trackVX[i] * a.trackLost[i] : NaN,
      trackY: tracking ? a.trackY[i] + a.trackVY[i] * a.trackLost[i] : NaN,
      trackSeen: tracking && a.alive[t] === 1 && a.uid[t] === a.trackUid[i] && canSee(a, i, t, this.world),
      time: this.tick * DT,
    };
  }

  /**
   * Locomotion of animal i, through its Vehicle: update() (a = F / m, force
   * and speed capped), then the world's constraints — tall grass for a fox,
   * rock collisions, the arena's edge — then heading and stamina.
   */
  private move(i: number): void {
    const a = this.agents;
    const species = a.species[i];
    const v = this.vehicle(i);
    const pos = v.pos;
    const vel = v.vel;
    const oldX = pos.x;
    const oldY = pos.y;
    v.setForce(this.forceX[i], this.forceY[i]);
    v.update(DT);
    const veg = this.world.vegetation;
    if (species === FOX) veg.blockTall(oldX, oldY, pos, vel);
    resolveObstacleCollisions(pos, vel, v.r, this.world.obstacles);
    this.world.confine(pos, vel, v.r);
    // Safety net: if the rock push moved a fox into tall grass, cancel the whole move
    // (the old position was valid for both rocks and grass).
    if (species === FOX && veg.entersTall(oldX, oldY, pos.x, pos.y)) {
      pos.x = oldX; pos.y = oldY;
      vel.x = 0; vel.y = 0;
    }
    v.faceVelocity();

    const sp = v.sp;
    const speed = Math.hypot(vel.x, vel.y);
    const s = a.stamina[i] + staminaRate(sp.sustainableFraction, sp.sprintDuration, sp.recoveryTime, speed, a.maxSpeed[i]) * DT;
    a.stamina[i] = s < 0 ? 0 : s > 1 ? 1 : s;
  }

  /**
   * Energy, food, deaths and reproduction, agent by agent in id order.
   * Births are collected first and created after the loop, so a newborn
   * never gets processed in the tick it was born.
   */
  private ecology(): void {
    const a = this.agents;
    const veg = this.world.vegetation;
    let pending = 0;
    let pendingRabbits = 0;
    let pendingFoxes = 0;

    for (let i = 0; i < a.count; i++) {
      if (!a.alive[i]) continue; // also skips rabbits caught earlier this tick
      const species = a.species[i];
      const sp = SPECIES[species];
      const speed = Math.hypot(a.velX[i], a.velY[i]);

      a.age[i] += DT;
      a.cooldown[i] -= DT;
      a.energy[i] -= energyCostPerSecond(sp, speed, a.visionRange[i], a.fov[i]) * DT;
      a.runEnergy[i] += sp.moveCost * speed * speed * DT;

      if (species === RABBIT) {
        const bite = grazeAmount(sp, veg.heightAt(a.posX[i], a.posY[i]), speed, a.maxSpeed[i], DT);
        if (bite > 0) {
          const eaten = veg.eat(a.posX[i], a.posY[i], bite);
          if (a.caughtAt[i] < 0) { // a respawned rabbit's score is frozen
            a.grassEaten[i] += eaten;
            a.energyGained[i] += eaten * sp.energyPerGrass;
          }
          a.energy[i] += eaten * sp.energyPerGrass;
        }
      } else {
        const prey = this.catchable(i);
        if (prey >= 0) {
          const recorded = this.hunts.written;
          this.hunts.onCatch(a, i, prey, this.tick * DT);
          if (this.reel && this.hunts.written > recorded) {
            const o = ((this.hunts.written - 1) % this.hunts.logCapacity) * RECORD_SIZE;
            const log = this.hunts.log;
            this.offerClip('hunt', huntScore(log, o), i, a.uid[i], prey, log[o + H_END_TIME] - log[o + H_DURATION], log, o, RECORD_SIZE);
          }
          if (this.options.respawnPrey) this.respawnPrey(prey);
          else this.die(prey);
          a.catches[i]++;
          this.caught++;
          const gain = preyEnergyGain(SPECIES[RABBIT]);
          a.energyGained[i] += gain;
          a.energy[i] += gain;
        }
      }

      if (a.energy[i] <= 0) {
        if (i === this.player) a.energy[i] = 0; // a person's animal doesn't starve during a game
        else { this.die(i); this.starved++; continue; }
      }
      if (a.age[i] >= sp.maxAge) { this.die(i); this.oldAge++; continue; }
      if (a.energy[i] > sp.maxEnergy) a.energy[i] = sp.maxEnergy;

      const room = species === RABBIT
        ? a.speciesCount[RABBIT] + pendingRabbits < this.maxOf(RABBIT)
        : a.speciesCount[FOX] + pendingFoxes < this.maxOf(FOX);
      if (this.options.reproduction && room && canReproduce(sp, a.energy[i], a.age[i], a.cooldown[i])) {
        a.energy[i] -= sp.reproCost;
        a.cooldown[i] = sp.reproCooldown;
        const mate = this.findMate(i);
        this.pendingMates[pending] = mate;
        this.pendingMateUids[pending] = mate >= 0 ? a.uid[mate] : 0;
        this.pendingParents[pending++] = i;
        if (species === RABBIT) pendingRabbits++; else pendingFoxes++;
      }
    }

    for (let k = 0; k < pending; k++) {
      const parent = this.pendingParents[k];
      // The parent may have been caught after deciding to reproduce; the baby is lost too.
      if (!a.alive[parent]) continue;
      // The mate may have died since (its slot may even hold a newborn now: check the uid).
      let mate = this.pendingMates[k];
      if (mate >= 0 && (!a.alive[mate] || a.uid[mate] !== this.pendingMateUids[k])) mate = -1;
      if (this.spawnChild(parent, mate) >= 0) this.births++;
    }
  }

  /** Nearest alive rabbit close enough for fox i to catch, or −1. (Touching doesn't need perception.) */
  private catchable(i: number): number {
    const a = this.agents;
    const reach = SPECIES[FOX].radius + SPECIES[RABBIT].radius + CATCH_MARGIN;
    const n = this.grids[RABBIT].queryRadius(a.posX[i], a.posY[i], reach, this.neighbours);
    let best = -1;
    let bestD2 = Infinity;
    for (let k = 0; k < n; k++) {
      const j = this.neighbours[k];
      if (!a.alive[j]) continue;
      if (this.safeZones.length && this.inSafeZone(a.posX[j], a.posY[j])) continue; // game mode: safe in a burrow
      const d2 = (a.posX[j] - a.posX[i]) ** 2 + (a.posY[j] - a.posY[i]) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = j; }
    }
    return best;
  }

  stats(): SimStats {
    const a = this.agents;
    const species: SpeciesStats[] = SPECIES.map((_, s) => ({
      count: 0, genMax: 0, genAvg: 0, maxSpeed: 0, visionRange: 0, fov: 0, sigma: 0, hallBest: this.hall.bestScore(s),
    }));
    for (let i = 0; i < a.count; i++) {
      if (!a.alive[i]) continue;
      const st = species[a.species[i]];
      st.count++;
      st.genMax = Math.max(st.genMax, a.generation[i]);
      st.genAvg += a.generation[i];
      st.maxSpeed += a.maxSpeed[i];
      st.visionRange += a.visionRange[i];
      st.fov += (a.fov[i] * 180) / Math.PI;
      st.sigma += a.genes[i * GENOME_LENGTH + GENE_SIGMA];
    }
    for (const st of species) {
      const n = Math.max(1, st.count);
      st.genAvg /= n; st.maxSpeed /= n; st.visionRange /= n; st.fov /= n; st.sigma /= n;
    }
    return {
      rabbits: a.speciesCount[RABBIT],
      foxes: a.speciesCount[FOX],
      births: this.births,
      starved: this.starved,
      caught: this.caught,
      oldAge: this.oldAge,
      respawns: this.respawns,
      matings: this.matings,
      escapes: this.escapes,
      species,
    };
  }

  /** uid of the alive animal nearest to (x, y) within SELECT_RADIUS, or 0. Called from the UI, not in the tick. */
  selectNear(x: number, y: number): number {
    const a = this.agents;
    let best = 0;
    let bestD2 = SELECT_RADIUS * SELECT_RADIUS;
    for (let i = 0; i < a.count; i++) {
      if (!a.alive[i]) continue;
      const d2 = (a.posX[i] - x) ** 2 + (a.posY[i] - y) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = a.uid[i]; }
    }
    return best;
  }

  /** Parent, grandparent, … of the animal with this uid (allocates: UI only). */
  ancestry(uid: number): { uid: number; generation: number }[] {
    const out: { uid: number; generation: number }[] = [];
    let p = uid < this.parentOf.length ? this.parentOf[uid] : 0;
    while (p > 0 && out.length < ANCESTRY_DEPTH) {
      out.push({ uid: p, generation: this.generationOf[p] });
      p = this.parentOf[p];
    }
    return out;
  }

  /** Debug view of the alive animal with this uid, or null if it is gone. Allocates: UI only. */
  inspect(uid: number): Inspection | null {
    const a = this.agents;
    let i = -1;
    for (let k = 0; k < a.count; k++) if (a.alive[k] && a.uid[k] === uid) { i = k; break; }
    if (i < 0) return null;
    const sp = SPECIES[a.species[i]];
    const x = a.posX[i];
    const y = a.posY[i];
    const hx = Math.cos(a.heading[i]);
    const hy = Math.sin(a.heading[i]);
    const rays: number[] = [];
    const other = a.species[i] === FOX ? RABBIT : FOX;
    const n = this.grids[other].queryRadius(x, y, a.visionRange[i] * a.sightScale, this.neighbours);
    for (let k = 0; k < n; k++) {
      const j = this.neighbours[k];
      if (!a.alive[j]) continue;
      const kind = segmentBlocked(x, y, a.posX[j], a.posY[j], this.world.obstacles) ? 2
        : inFov(hx, hy, a.posX[j] - x, a.posY[j] - y, a.cosHalfFov[i]) ? 0 : 1;
      rays.push(a.posX[j], a.posY[j], kind);
    }
    let track: Inspection['track'] = null;
    if (a.trackId[i] >= 0) {
      this.vehicle(i).believedTarget(this.otherPos, this.otherVel);
      track = { x: this.otherPos.x, y: this.otherPos.y, aware: isAware(a, i), lost: a.trackLost[i] };
    }
    // Recompute the sensors for the debug view (pure: the next tick recomputes them anyway).
    const s = this.sensors;
    buildSensors(i, a, this.world, this.mateGrids[a.species[i]], this.neighbours, s, false);
    const sensorRays: number[] = [];
    for (let k = 0; k < RAY_ANGLES.length; k++) {
      const ang = a.heading[i] + RAY_ANGLES[k];
      sensorRays.push(x + Math.cos(ang) * s.rayDist[k], y + Math.sin(ang) * s.rayDist[k]);
    }
    return {
      inputs: Array.from(a.inputs.subarray(i * BRAIN_INPUTS, (i + 1) * BRAIN_INPUTS)),
      outputs: Array.from(a.outputs.subarray(i * BRAIN_OUTPUTS, (i + 1) * BRAIN_OUTPUTS)),
      sensorRays,
      cover: s.coverFound ? { x: s.coverX, y: s.coverY } : null,
      uid, species: a.species[i], generation: a.generation[i], parentUid: a.parentUid[i],
      age: a.age[i], energy: a.energy[i], maxEnergy: sp.maxEnergy, stamina: a.stamina[i],
      speed: Math.hypot(a.velX[i], a.velY[i]), maxSpeed: a.maxSpeed[i], effMaxSpeed: this.effMax(i),
      visionRange: a.visionRange[i], fov: a.fov[i], reaction: a.reaction[i],
      x, y, heading: a.heading[i], track, rays,
      children: a.children[i], catches: a.catches[i], sigma: a.genes[i * GENOME_LENGTH + GENE_SIGMA],
      ancestry: this.ancestry(uid),
      inCover: this.world.vegetation.isTall(x, y),
      brainDriven: this.demo === 'brain' && !a.scripted[i],
    };
  }

  /**
   * Writes [x, y, heading, species, visionRange, fov, awareness, uid, speed fraction] for each
   * ALIVE agent into out (packed, no gaps) and returns how many were written.
   * With a `viewer` slot (play mode), only the viewer and the animals it can
   * see right now (range, field of view, line of sight) are written: the page
   * never receives what the animal doesn't see. `visible` (game mode: the
   * ranger's eyes) filters the same way for an observer that isn't an animal.
   */
  writeSnapshot(out: Float32Array, viewer = -1, visible?: (i: number) => boolean): number {
    const a = this.agents;
    let n = 0;
    for (let i = 0; i < a.count; i++) {
      if (!a.alive[i]) continue;
      if (viewer >= 0 && i !== viewer && (!a.alive[viewer] || !canSee(a, viewer, i, this.world))) continue;
      if (visible && !visible(i)) continue;
      const j = n * SNAPSHOT_STRIDE;
      out[j] = a.posX[i];
      out[j + 1] = a.posY[i];
      out[j + 2] = a.heading[i];
      out[j + 3] = a.species[i];
      out[j + 4] = a.visionRange[i] * a.sightScale; // what it sees now (cones shrink at night, in fog)
      out[j + 5] = a.fov[i];
      // Play mode: whether another animal has noticed someone is in its head, not visible to the player.
      out[j + 6] = this.mark[i] ? this.mark[i] : this.fleeing[i] && this.scare.active ? AWARE_SCARED
        : a.trackId[i] < 0 || (viewer >= 0 && i !== viewer) ? AWARE_NONE : isAware(a, i) ? AWARE_YES : AWARE_REACTING;
      out[j + 7] = a.uid[i];
      out[j + SNAP_SPEED] = Math.min(1, Math.hypot(a.velX[i], a.velY[i]) / a.maxSpeed[i]);
      n++;
    }
    return n;
  }
}
