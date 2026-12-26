import type { Rng } from '../core/rng';
import { GENOME_LENGTH } from '../brain/genome';

export interface HallEntry {
  score: number;
  uid: number;
  generation: number;
}

/**
 * Hall of Fame: the best genomes ever seen, per species.
 *
 * In the ecosystem an animal's score is computed when it dies (see
 * ecosystemScore). If it beats the worst entry (or the hall isn't full yet), its
 * genome is copied in. Storage is pre-allocated (no allocation when an entry is
 * replaced), and entries are unordered: replacing the worst is O(size).
 *
 * Uses: refill a species that falls below its population floor with mutated
 * champions (instead of random brains, which would throw evolution away), and
 * later (Phase 7) as opponents and exports for training.
 */
export class HallOfFame {
  private readonly genomes: Float32Array[];
  private readonly scores: Float64Array[];
  private readonly uids: Uint32Array[];
  private readonly generations: Uint32Array[];
  private readonly counts: Int32Array;

  constructor(readonly size: number, species: number) {
    this.genomes = Array.from({ length: species }, () => new Float32Array(size * GENOME_LENGTH));
    this.scores = Array.from({ length: species }, () => new Float64Array(size));
    this.uids = Array.from({ length: species }, () => new Uint32Array(size));
    this.generations = Array.from({ length: species }, () => new Uint32Array(size));
    this.counts = new Int32Array(species);
  }

  count(species: number): number {
    return this.counts[species];
  }

  /**
   * Offers the genome in slot `slot` of `genes`. Kept if the hall isn't full,
   * or if it beats the current worst entry (which it replaces). Returns true if kept.
   */
  consider(species: number, genes: Float32Array, slot: number, score: number, uid: number, generation: number): boolean {
    const scores = this.scores[species];
    let target: number;
    if (this.counts[species] < this.size) {
      target = this.counts[species]++;
    } else {
      target = 0;
      for (let k = 1; k < this.size; k++) if (scores[k] < scores[target]) target = k;
      if (score <= scores[target]) return false;
    }
    this.genomes[species].set(genes.subarray(slot * GENOME_LENGTH, (slot + 1) * GENOME_LENGTH), target * GENOME_LENGTH);
    scores[target] = score;
    this.uids[species][target] = uid;
    this.generations[species][target] = generation;
    return true;
  }

  /**
   * Copies a random entry's genome into slot `slot` of `genes` and returns its
   * generation, or −1 if the hall is empty for this species.
   */
  sampleInto(species: number, rng: Rng, genes: Float32Array, slot: number): number {
    const n = this.counts[species];
    if (n === 0) return -1;
    const k = rng.int(n);
    genes.set(this.genomes[species].subarray(k * GENOME_LENGTH, (k + 1) * GENOME_LENGTH), slot * GENOME_LENGTH);
    return this.generations[species][k];
  }

  /** Best score so far for this species (−Infinity if empty). */
  bestScore(species: number): number {
    let best = -Infinity;
    for (let k = 0; k < this.counts[species]; k++) best = Math.max(best, this.scores[species][k]);
    return best;
  }

  /** Entries sorted best first (allocates: for the UI and exports, not for the tick). */
  entries(species: number): HallEntry[] {
    const out: HallEntry[] = [];
    for (let k = 0; k < this.counts[species]; k++) {
      out.push({ score: this.scores[species][k], uid: this.uids[species][k], generation: this.generations[species][k] });
    }
    return out.sort((p, q) => q.score - p.score);
  }

  /** The genome of entry k (a view, not a copy). */
  genome(species: number, k: number): Float32Array {
    return this.genomes[species].subarray(k * GENOME_LENGTH, (k + 1) * GENOME_LENGTH);
  }
}

/**
 * Ecosystem fitness of an animal, computed when it dies. Children are what
 * natural selection really counts (genes passed on); catches reward foxes
 * that hunt well even if they died before breeding; age breaks ties.
 */
export function ecosystemScore(children: number, catches: number, age: number): number {
  return 10 * children + 3 * catches + age / 30;
}
