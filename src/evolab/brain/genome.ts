import type { Rng } from '../core/rng';
import { mlpWeightCount } from './mlp';

/**
 * Genome = what a child inherits from its parents.
 *
 * Stored flat: agent slot i owns genes [i·GENOME_LENGTH, (i+1)·GENOME_LENGTH)
 * of one big Float32Array, so births copy numbers instead of allocating.
 *
 *   [ body genes (3) | mutation σ (1) | brain weights (416) ]
 *
 * - Body genes are in [0, 1], mapped to a trait range by the species (top
 *   speed, vision range, field of view). Each has an energy cost, so "more" is
 *   never free.
 * - σ is this genome's own mutation step size (self-adaptive mutation, see ga.ts).
 * - Brain weights are the MLP's weights and biases (any real number).
 */
export const GENE_MAX_SPEED = 0;
export const GENE_VISION_RANGE = 1;
export const GENE_FOV = 2;
export const BODY_GENES = 3;
export const GENE_SIGMA = 3;

/** Brain size: 25 sensor inputs → 12 hidden neurons → 8 outputs. */
export const BRAIN_INPUTS = 25;
export const BRAIN_HIDDEN = 12;
export const BRAIN_OUTPUTS = 8;
export const BRAIN_OFFSET = BODY_GENES + 1;
export const BRAIN_WEIGHTS = mlpWeightCount(BRAIN_INPUTS, BRAIN_HIDDEN, BRAIN_OUTPUTS);

export const GENOME_LENGTH = BRAIN_OFFSET + BRAIN_WEIGHTS;

/** Std-dev of random biases. */
const BIAS_STD = 0.2;
/** Range of the initial mutation step size σ (log-uniform). */
export const SIGMA_INIT: readonly [number, number] = [0.05, 0.2];

/**
 * Random genome: body genes uniform in [0, 1]; σ log-uniform in SIGMA_INIT;
 * brain weights gaussian with std = 1/√(fan-in) ("Xavier" scaling), so a
 * random network's neurons are neither all saturated at ±1 nor all ≈ 0 —
 * random but varied behaviour.
 */
export function randomizeGenome(genes: Float32Array, slot: number, rng: Rng): void {
  const base = slot * GENOME_LENGTH;
  for (let k = 0; k < BODY_GENES; k++) genes[base + k] = rng.next();
  genes[base + GENE_SIGMA] = Math.exp(rng.range(Math.log(SIGMA_INIT[0]), Math.log(SIGMA_INIT[1])));
  let p = base + BRAIN_OFFSET;
  const s1 = 1 / Math.sqrt(BRAIN_INPUTS);
  const s2 = 1 / Math.sqrt(BRAIN_HIDDEN);
  for (let k = 0; k < BRAIN_HIDDEN * BRAIN_INPUTS; k++) genes[p++] = rng.gaussian(0, s1);
  for (let k = 0; k < BRAIN_HIDDEN; k++) genes[p++] = rng.gaussian(0, BIAS_STD);
  for (let k = 0; k < BRAIN_OUTPUTS * BRAIN_HIDDEN; k++) genes[p++] = rng.gaussian(0, s2);
  for (let k = 0; k < BRAIN_OUTPUTS; k++) genes[p++] = rng.gaussian(0, BIAS_STD);
}

/** Exact copy of one slot's genome into another. */
export function copyGenome(genes: Float32Array, fromSlot: number, toSlot: number): void {
  genes.copyWithin(toSlot * GENOME_LENGTH, fromSlot * GENOME_LENGTH, (fromSlot + 1) * GENOME_LENGTH);
}

/** Maps a gene in [0, 1] linearly onto [min, max]. */
export function geneToRange(gene: number, range: readonly [number, number]): number {
  return range[0] + (range[1] - range[0]) * gene;
}
