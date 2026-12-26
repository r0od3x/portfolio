import { DT, type SimConfig } from '../core/config';
import { FOX, RABBIT, SPECIES } from '../agents/species';
import { Simulation } from '../sim/simulation';
import type { AgentResult } from './fitness';
import { RECORD_SIZE } from '../analytics/hunts';

/** A small world for training: 100 × 100 m, a few rocks, a few tall-grass patches. */
export const ARENA_SIZE = 50;
/** Arena terrain: a couple of walls (with rabbit gaps) and a rock pile. */
export const ARENA_TERRAIN = { walls: 2, rockClusters: 1, boulders: 1 };
export const ARENA_PATCHES = 3;

export interface ArenaSetup {
  /** Seed of this arena (terrain, starting positions, randomness of the run). */
  seed: number;
  /** Brain-driven animals: one genome (GENOME_LENGTH numbers) each. */
  rabbits: Float32Array[];
  foxes: Float32Array[];
  /** Extra animals driven by the hand-written rules (benchmark opponents). */
  scriptedRabbits?: number;
  scriptedFoxes?: number;
  /** Duration of the run, in simulated seconds. */
  seconds: number;
  /** Side of the square arena in metres (default ARENA_SIZE). Smaller = more encounters. */
  size?: number;
  /** Starting energy of every fox as a fraction of its maximum (default: the species' start energy). */
  foxEnergy?: number;
  /** Scripted foxes hunt even when not hungry (a fair benchmark opponent). Default false. */
  alwaysHunt?: boolean;
  /** Caught rabbits are put back as fresh prey (training: constant prey density). Default false. */
  respawnPrey?: boolean;
  /** Measure chases so every escape gets a style label (comparison tests). Default false. */
  measureChases?: boolean;
  /** Flight recorder + highlight reel (highlights of a generation). Default false. */
  record?: boolean;
  /** Terrain other than the standard arena's (game mode: adds trees and logs). Default ARENA_TERRAIN, ARENA_PATCHES. */
  terrain?: { walls?: number; rockClusters?: number; boulders?: number; trees?: number; logs?: number; tallGrassPatches?: number };
}

export interface ArenaResult {
  /** One result per genome, in the order given (rabbits[], foxes[]). */
  rabbits: AgentResult[];
  foxes: AgentResult[];
  /** Same measurements for the scripted animals. */
  scriptedRabbits: AgentResult[];
  scriptedFoxes: AgentResult[];
}

/**
 * Builds the Simulation of an arena, ready to run: the SAME Simulation as the
 * ecosystem (same physics, senses, brains, energy rules), only with births,
 * the population floor and the Hall of Fame switched off, so each animal is
 * judged on its own life for a fixed duration.
 *
 * Slot layout: rabbits first (genomes, then scripted), then foxes (genomes,
 * then scripted). With no births, slots are never reused, so an animal's
 * counters stay readable after its death.
 *
 * Used headless by runArena, and live by the side-by-side demo: the worker
 * steps the very same arena, so what you watch is what was measured.
 */
export function createArenaSim(setup: ArenaSetup): Simulation {
  const nR = setup.rabbits.length + (setup.scriptedRabbits ?? 0);
  const nF = setup.foxes.length + (setup.scriptedFoxes ?? 0);
  const config: SimConfig = {
    seed: setup.seed,
    worldWidth: setup.size ?? ARENA_SIZE,
    worldHeight: setup.size ?? ARENA_SIZE,
    rabbitCount: nR,
    foxCount: nF,
    maxRabbits: Math.max(1, nR),
    maxFoxes: Math.max(1, nF),
    ...ARENA_TERRAIN,
    tallGrassPatches: ARENA_PATCHES,
    ...setup.terrain,
  };
  const sim = new Simulation(config, {
    reproduction: false, populationFloor: false, hallOfFame: false,
    alwaysHunt: setup.alwaysHunt ?? false, respawnPrey: setup.respawnPrey ?? false,
    measureChases: setup.measureChases ?? false, record: setup.record ?? false,
  });
  const a = sim.agents;

  for (let i = 0; i < nR; i++) {
    if (i < setup.rabbits.length) sim.setGenome(i, setup.rabbits[i]);
    else sim.makeScripted(i);
  }
  for (let k = 0; k < nF; k++) {
    const i = nR + k;
    if (k < setup.foxes.length) sim.setGenome(i, setup.foxes[k]);
    else sim.makeScripted(i);
  }
  for (let i = 0; i < nR + nF; i++) {
    a.age[i] = 0; // age = time survived in the arena
    if (a.species[i] === FOX && setup.foxEnergy !== undefined) a.energy[i] = setup.foxEnergy * SPECIES[FOX].maxEnergy;
  }
  return sim;
}

/** Number of ticks an arena lasts. */
export function arenaTicks(setup: ArenaSetup): number {
  return Math.round(setup.seconds / DT);
}

/** True once nothing can change any more: one species is gone (no catch or escape is possible). */
export function arenaOver(sim: Simulation): boolean {
  return sim.agents.speciesCount[RABBIT] === 0 || sim.agents.speciesCount[FOX] === 0;
}

/** Reads every animal's measurements out of a finished (or running) arena. */
export function measureArena(sim: Simulation, setup: ArenaSetup): ArenaResult {
  const a = sim.agents;
  const nR = setup.rabbits.length + (setup.scriptedRabbits ?? 0);
  const nF = setup.foxes.length + (setup.scriptedFoxes ?? 0);
  const result = (i: number): AgentResult => ({
    // First capture (prey respawn), else death, else the whole arena.
    survival: a.caughtAt[i] >= 0 ? a.caughtAt[i] : a.alive[i] ? setup.seconds : a.age[i],
    catches: a.catches[i],
    energyGained: a.energyGained[i],
    runEnergy: a.runEnergy[i],
    grassEaten: a.grassEaten[i],
    escapes: a.escapes[i],
  });
  const range = (from: number, to: number) => Array.from({ length: to - from }, (_, k) => result(from + k));
  return {
    rabbits: range(0, setup.rabbits.length),
    scriptedRabbits: range(setup.rabbits.length, nR),
    foxes: range(nR, nR + setup.foxes.length),
    scriptedFoxes: range(nR + setup.foxes.length, nR + nF),
  };
}

/** Steps an arena to its end (time up, or nothing left to hunt: the rest couldn't change any catch or escape). */
function play(setup: ArenaSetup): Simulation {
  const sim = createArenaSim(setup);
  const ticks = arenaTicks(setup);
  for (let t = 0; t < ticks; t++) {
    sim.step();
    if (arenaOver(sim)) break;
  }
  return sim;
}

/** Runs one headless arena to the end and measures every animal. Deterministic for a given setup. */
export function runArena(setup: ArenaSetup): ArenaResult {
  const sim = play(setup);
  return measureArena(sim, setup);
}

/** runArena, plus every hunt record of the arena and its escape counts per style (for the strategy mix). */
export function runArenaDetailed(setup: ArenaSetup): { result: ArenaResult; hunts: Float64Array; escapeStyles: Int32Array; escapeMinDistSum: number } {
  const sim = play(setup);
  const n = Math.min(sim.hunts.written, sim.hunts.logCapacity);
  return { result: measureArena(sim, setup), hunts: sim.hunts.log.slice(0, n * RECORD_SIZE), escapeStyles: sim.escapeStyles.slice(), escapeMinDistSum: sim.escapeMinDistSum };
}
