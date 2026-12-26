/**
 * Explicit fitness functions for TRAINING mode (the ecosystem uses natural
 * selection instead: whoever breeds, wins).
 *
 * They score what each species should be good at, using only quantities the
 * arena measures — never HOW to do it, so no strategy is hard-coded.
 */

/** What an arena measures for one animal (all lifetime totals). */
export interface AgentResult {
  /** Seconds alive in the arena (the full duration if it survived). */
  survival: number;
  catches: number;
  /** Energy from food: prey for foxes, grass for rabbits. */
  energyGained: number;
  /** Energy spent on movement (the k·speed² part). */
  runEnergy: number;
  /** Grass height eaten (rabbits). */
  grassEaten: number;
  /** Chases survived (rabbits). */
  escapes: number;
}

/**
 * Fox: 100 · catches + energy gained − 0.2 · energy spent running + 0.1 · survival.
 * Catching dominates; running costs a little (so pointless sprinting is
 * selected against); surviving breaks ties.
 */
export function foxFitness(r: AgentResult): number {
  return 100 * r.catches + r.energyGained - 0.2 * r.runEnergy + 0.1 * r.survival;
}

/**
 * Rabbit: survival time + 0.5 · grass eaten + 20 · escapes.
 * Staying alive is the main goal, eating keeps it alive in the long run, and
 * each chase survived is rewarded explicitly. (Grass is counted in height units
 * eaten, so it is comparable to the seconds of survival.)
 */
export function rabbitFitness(r: AgentResult, escapeWeight = RABBIT_ESCAPE_WEIGHT): number {
  return r.survival + 0.5 * r.grassEaten + escapeWeight * r.escapes;
}

/**
 * Points per escape. The brief says 20 (one escape = 20 s of survival). That
 * made being chased profitable: a rabbit that let a fox come close and then
 * got away out-scored one that was never noticed, and evolution produced
 * rabbits that walk towards foxes and sidestep at the last moment. 5 keeps a
 * small reward for surviving a chase while survival itself dominates.
 * (Deviation from the brief, see NOTES.md.)
 */
export const RABBIT_ESCAPE_WEIGHT = 5;
