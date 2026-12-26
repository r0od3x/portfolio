import {
  H_APPROACH_SPEED, H_ATTACK_ANGLE, H_CAUGHT, H_CURVATURE, H_DETECT_DIST, H_DURATION, H_MIN_DIST, H_SPRINT_AT,
  H_UNSEEN_TIME, H_WAIT_TIME, RECORD_SIZE,
} from './hunts';

/**
 * Hunting strategy labels, read ONLY from a hunt's measurements (hunts.ts).
 * Nothing in the simulation knows these labels: no fox is ever told to
 * stalk or flank. They describe, after the fact, what a hunt looked like,
 * so we can count how often each style appears and whether evolution makes
 * some of them more common.
 *
 * One label per hunt, checked in this order (the most specific first):
 *   ambush        waited (almost still) a long time, then sprinted
 *   stalking      approached slowly, then sprinted
 *   flanking      attacked from the side or behind, along a curved path
 *   direct        sprinted at the rabbit (the plain chase)
 *   opportunistic never sprinted: caught (or lost) a rabbit that came close
 */
export type HuntStrategy = 'ambush' | 'stalking' | 'flanking' | 'direct' | 'opportunistic';
export const STRATEGIES: HuntStrategy[] = ['ambush', 'stalking', 'flanking', 'direct', 'opportunistic'];

export const STRATEGY_LABELS: Record<HuntStrategy, string> = {
  ambush: 'ambush',
  stalking: 'stalking',
  flanking: 'flanking',
  direct: 'direct pursuit',
  opportunistic: 'opportunistic',
};

/** The thresholds (from the project brief, to tune). */
export const STRATEGY_RULES = {
  /** Ambush: at least this long (s) almost still before the sprint. */
  ambushWait: 3,
  /** Stalking: mean approach speed below this fraction of top speed… */
  stalkSpeed: 0.4,
  /** …for at least this long (s) before the sprint. */
  stalkTime: 1.5,
  /** Flanking: attack angle above this (deg; 0 = in front of the rabbit)… */
  flankAngle: 60,
  /** …and a path at least this much longer than the straight line. */
  flankCurvature: 1.2,
} as const;

/** The label of the hunt record stored at `offset` (RECORD_SIZE numbers). */
export function labelHunt(rec: ArrayLike<number>, offset = 0): HuntStrategy {
  const R = STRATEGY_RULES;
  const sprintAt = rec[offset + H_SPRINT_AT];
  const sprinted = sprintAt >= 0;
  if (!sprinted) return 'opportunistic';
  if (rec[offset + H_WAIT_TIME] >= R.ambushWait) return 'ambush';
  if (sprintAt >= R.stalkTime && rec[offset + H_APPROACH_SPEED] < R.stalkSpeed) return 'stalking';
  if (rec[offset + H_ATTACK_ANGLE] > R.flankAngle && rec[offset + H_CURVATURE] >= R.flankCurvature) return 'flanking';
  return 'direct';
}

export interface StrategyCount {
  hunts: number;
  caught: number;
}

/** How many hunts (and catches) of each strategy in `count` records of a flat log (oldest first is fine). */
export function strategyMix(records: ArrayLike<number>, count = Math.floor(records.length / RECORD_SIZE)): Record<HuntStrategy, StrategyCount> {
  const mix = Object.fromEntries(STRATEGIES.map((s) => [s, { hunts: 0, caught: 0 }])) as Record<HuntStrategy, StrategyCount>;
  for (let k = 0; k < count; k++) {
    const o = k * RECORD_SIZE;
    const m = mix[labelHunt(records, o)];
    m.hunts++;
    if (records[o + H_CAUGHT] === 1) m.caught++;
  }
  return mix;
}

/**
 * A one-line title for a hunt, e.g. "Flanking catch: attacked at 112° after
 * 3.4 s unseen, noticed at 18 m, 6.2 s". Used by the highlights.
 */
export function describeHunt(rec: ArrayLike<number>, offset = 0): string {
  const s = labelHunt(rec, offset);
  const caught = rec[offset + H_CAUGHT] === 1;
  const name = STRATEGY_LABELS[s];
  const head = `${name[0].toUpperCase()}${name.slice(1)} ${caught ? 'catch' : 'attempt'}`;
  const parts: string[] = [];
  if (s === 'ambush') parts.push(`waited ${rec[offset + H_WAIT_TIME].toFixed(1)} s`);
  if (s === 'stalking') parts.push(`crept in at ${(rec[offset + H_APPROACH_SPEED] * 100).toFixed(0)}% speed`);
  if (s !== 'opportunistic') parts.push(`attacked at ${rec[offset + H_ATTACK_ANGLE].toFixed(0)}°`);
  if (rec[offset + H_UNSEEN_TIME] >= 0.5) parts.push(`${rec[offset + H_UNSEEN_TIME].toFixed(1)} s unseen`);
  parts.push(`noticed at ${rec[offset + H_DETECT_DIST].toFixed(0)} m`);
  if (!caught) parts.push(`closest ${rec[offset + H_MIN_DIST].toFixed(1)} m`);
  parts.push(`${rec[offset + H_DURATION].toFixed(1)} s`);
  return `${head}: ${parts.join(', ')}`;
}
