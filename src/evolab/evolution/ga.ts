import type { Rng } from '../core/rng';
import { BODY_GENES, BRAIN_OFFSET, GENE_SIGMA, GENOME_LENGTH } from '../brain/genome';

/**
 * Genetic-algorithm operators, on genomes stored in a flat Float32Array
 * (GENOME_LENGTH numbers per slot). Pure functions + the shared seeded RNG,
 * no allocation: they are called inside the simulation tick.
 */

/** Probability that each gene is mutated at birth. */
export const MUTATION_RATE = 0.1;
/** Learning rate τ of the self-adaptive step size: σ' = σ · exp(τ · N(0, 1)). */
export const SIGMA_TAU = 0.2;
/** σ is kept in this range (too small = evolution freezes, too big = children are random). */
export const SIGMA_BOUNDS: readonly [number, number] = [0.01, 0.5];
/** Body genes live in [0, 1], so their mutation step is scaled down. */
const BODY_SIGMA_SCALE = 0.5;

/**
 * Uniform crossover: every gene of the child is taken from parent A or parent
 * B with probability ½ each. Works gene by gene, so a child mixes traits and
 * brain weights of both parents. The child slot may be neither parent.
 */
export function uniformCrossover(genes: Float32Array, a: number, b: number, child: number, rng: Rng): void {
  const pa = a * GENOME_LENGTH;
  const pb = b * GENOME_LENGTH;
  const pc = child * GENOME_LENGTH;
  for (let k = 0; k < GENOME_LENGTH; k++) genes[pc + k] = rng.next() < 0.5 ? genes[pa + k] : genes[pb + k];
}

/**
 * Self-adaptive gaussian mutation (as in Evolution Strategies):
 *  1. the genome's own step size mutates first: σ' = σ · exp(τ · N(0, 1)),
 *     clamped to SIGMA_BOUNDS (log-normal: it can grow or shrink by the same factor);
 *  2. then each gene, with probability `rate`, gets + N(0, σ')
 *     (body genes: + N(0, σ'/2), clamped to [0, 1]).
 * Genomes whose σ produces good children spread, so the mutation size itself
 * evolves: large while exploring, smaller once a good solution is found.
 */
export function mutate(genes: Float32Array, slot: number, rng: Rng, rate = MUTATION_RATE): void {
  const base = slot * GENOME_LENGTH;
  let sigma = genes[base + GENE_SIGMA] * Math.exp(SIGMA_TAU * rng.gaussian());
  sigma = Math.min(SIGMA_BOUNDS[1], Math.max(SIGMA_BOUNDS[0], sigma));
  genes[base + GENE_SIGMA] = sigma;
  for (let k = 0; k < BODY_GENES; k++) {
    if (rng.next() >= rate) continue;
    const v = genes[base + k] + rng.gaussian(0, sigma * BODY_SIGMA_SCALE);
    genes[base + k] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  for (let k = BRAIN_OFFSET; k < GENOME_LENGTH; k++) {
    if (rng.next() < rate) genes[base + k] += rng.gaussian(0, sigma);
  }
}

/**
 * Tournament selection: draw up to k distinct candidates at random (from the
 * first n entries of `candidates`) and return the one with the highest
 * `fitness`. Larger k = stronger selection pressure; k = 1 = pure chance.
 * Returns −1 if there are no candidates. Shuffles `candidates` in place
 * (partial Fisher–Yates), which is fine for a scratch buffer.
 */
export function tournament(candidates: Int32Array, n: number, k: number, fitness: ArrayLike<number>, rng: Rng): number {
  if (n <= 0) return -1;
  const m = Math.min(k, n);
  let best = -1;
  let bestFit = -Infinity;
  for (let t = 0; t < m; t++) {
    const r = t + rng.int(n - t);
    const tmp = candidates[t];
    candidates[t] = candidates[r];
    candidates[r] = tmp;
    const c = candidates[t];
    if (fitness[c] > bestFit) { bestFit = fitness[c]; best = c; }
  }
  return best;
}
