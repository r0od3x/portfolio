/** Fixed simulation time step: 30 ticks per simulated second. */
export const DT = 1 / 30;

export interface SimConfig {
  seed: number;
  /** World size in metres; the world spans [0, worldWidth] × [0, worldHeight]. */
  worldWidth: number;
  worldHeight: number;
  /** Starting populations. */
  rabbitCount: number;
  foxCount: number;
  /** Population caps: no births above these. */
  maxRabbits: number;
  maxFoxes: number;
  /** Terrain: dry-stone walls (with rabbit-sized gaps), rock piles, big single boulders. */
  walls: number;
  rockClusters: number;
  boulders: number;
  /** Number of fertile patches where grass can grow tall enough to be cover. */
  tallGrassPatches: number;
  /** Game mode scenery: tree groves and fallen logs (absent = 0, as in every experiment). */
  trees?: number;
  logs?: number;
  /**
   * Optional trained champions (from training mode). seedGenomes[species] holds
   * k genomes back to back (k × GENOME_LENGTH numbers); the starting animals of
   * that species get mutated copies of them instead of random genomes.
   */
  seedGenomes?: (Float32Array | null)[];
  /** Training generation of those champions (the animals start at that generation). */
  seedGeneration?: number;
}

export const defaultConfig: SimConfig = {
  seed: 12345,
  worldWidth: 120,
  worldHeight: 120,
  rabbitCount: 40,
  foxCount: 8,
  maxRabbits: 120,
  maxFoxes: 20,
  walls: 4,
  rockClusters: 3,
  boulders: 3,
  tallGrassPatches: 4,
};

/** What the setup screen lets the user change, with the allowed range (inclusive, whole numbers). */
export const SETUP_LIMITS = {
  worldSize: [60, 240],
  rabbitCount: [1, 300],
  foxCount: [1, 60],
  maxRabbits: [10, 600],
  maxFoxes: [2, 100],
  walls: [0, 12],
  rockClusters: [0, 12],
  boulders: [0, 20],
  tallGrassPatches: [0, 16],
} as const;

const clampInt = (v: number, [lo, hi]: readonly [number, number], fallback: number) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback;

/**
 * Makes a config safe to run, whatever was typed in the setup screen: every
 * number is rounded and clamped to SETUP_LIMITS (non-numbers fall back to the
 * defaults), the population caps are at least the starting counts, and the
 * seed is a 32-bit unsigned integer (what mulberry32 takes).
 */
export function sanitizeConfig(c: SimConfig): SimConfig {
  const L = SETUP_LIMITS;
  const d = defaultConfig;
  const rabbitCount = clampInt(c.rabbitCount, L.rabbitCount, d.rabbitCount);
  const foxCount = clampInt(c.foxCount, L.foxCount, d.foxCount);
  return {
    ...c,
    seed: Number.isFinite(c.seed) ? Math.trunc(c.seed) >>> 0 : d.seed,
    worldWidth: clampInt(c.worldWidth, L.worldSize, d.worldWidth),
    worldHeight: clampInt(c.worldHeight, L.worldSize, d.worldHeight),
    rabbitCount,
    foxCount,
    maxRabbits: Math.max(rabbitCount, clampInt(c.maxRabbits, L.maxRabbits, d.maxRabbits)),
    maxFoxes: Math.max(foxCount, clampInt(c.maxFoxes, L.maxFoxes, d.maxFoxes)),
    walls: clampInt(c.walls, L.walls, d.walls),
    rockClusters: clampInt(c.rockClusters, L.rockClusters, d.rockClusters),
    boulders: clampInt(c.boulders, L.boulders, d.boulders),
    tallGrassPatches: clampInt(c.tallGrassPatches, L.tallGrassPatches, d.tallGrassPatches),
  };
}

/**
 * Which behaviour drives the agents.
 * - brain: each animal's evolved neural network decides (the real thing)
 * - scripted: the old hand-written placeholder (foxes hunt when hungry, rabbits evade / graze / wander), for comparison
 * - wander: everyone wanders
 * - seek / arrive / flee: everyone reacts to the clicked target point
 * Ecology (energy, eating, births, deaths) runs in every mode.
 */
export type DemoMode = 'brain' | 'scripted' | 'wander' | 'seek' | 'arrive' | 'flee';
export const DEMO_MODES: DemoMode[] = ['brain', 'scripted', 'wander', 'seek', 'arrive', 'flee'];
