import type { SpeciesConfig } from './species';

/**
 * Ecology rules: the energy budget that drives natural selection.
 * Pure functions, so they are easy to test and to explain.
 */

/** Fraction of the prey's body energy the predator actually gets (the rest is lost). */
export const TRANSFER_RATIO = 0.6;

/** Extra distance (beyond touching bodies) at which a predator catches its prey. */
export const CATCH_MARGIN = 0.3;

/**
 * Energy spent per second:
 *
 *   basal + k_move · speed² + k_vision · visionRange + k_fov · fov
 *
 * - basal: the cost of being alive,
 * - speed²: movement cost grows with the SQUARE of speed (kinetic energy ∝ v²),
 *   so sprinting is expensive and strolling almost free,
 * - vision: seeing further or wider costs energy every second (a big brain and
 *   eyes are expensive), so better senses are never free: evolution must
 *   decide whether they are worth it.
 */
export function energyCostPerSecond(sp: SpeciesConfig, speed: number, visionRange: number, fov: number): number {
  return sp.basalCost + sp.moveCost * speed * speed + sp.visionCost * visionRange + sp.fovCost * fov;
}

/**
 * How much grass height a grazer eats this tick. Only while moving slowly
 * (eating means stopping, which is risky), at most biteRate·dt and never more
 * than what's in the cell.
 */
export function grazeAmount(sp: SpeciesConfig, grass: number, speed: number, maxSpeed: number, dt: number): number {
  if (sp.biteRate <= 0 || speed > sp.maxEatSpeedFraction * maxSpeed) return 0;
  return Math.min(grass, sp.biteRate * dt);
}

/** Energy a predator gains from eating one prey. */
export function preyEnergyGain(prey: SpeciesConfig): number {
  return TRANSFER_RATIO * prey.bodyEnergy;
}

/** Old enough, enough energy, and not just given birth. */
export function canReproduce(sp: SpeciesConfig, energy: number, age: number, cooldown: number): boolean {
  return age >= sp.maturity && energy >= sp.reproThreshold && cooldown <= 0;
}
