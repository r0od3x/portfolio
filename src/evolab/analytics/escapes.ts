/**
 * Escape records: one per escape (a chased rabbit that got away: see
 * Simulation.updateChases), measured while the chase lasted. Like hunt
 * records, a measurement only; the labels below come from these numbers, never
 * from the rabbit's brain.
 */
export const E_END_TIME = 0;
export const E_RABBIT_UID = 1;
export const E_FOX_UID = 2; // the chaser that came closest
export const E_RABBIT_GEN = 3;
export const E_FOX_GEN = 4;
export const E_DURATION = 5; // s, from the first chased tick to the escape (includes the calm seconds)
export const E_MIN_DIST = 6; // closest any chaser came (m)
export const E_COVER_TIME = 7; // s spent in tall grass during the chase
export const E_SIGHT_BROKEN = 8; // 1 if a rock or wall blocked a chaser's view of it during the chase
export const E_MAX_SPEED = 9; // highest speed / its top speed
export const E_START_TIME = 10;
export const ESCAPE_SIZE = 11;

/**
 * How it got away, checked in this order:
 *   hid          spent a good part of the chase in tall grass (foxes can't enter it, and notice 70% less)
 *   brokeSight   a rock or a wall came between it and the chaser
 *   outran       ran close to its top speed
 *   dodged       none of the above: turned away, or the fox gave up
 */
export type EscapeStyle = 'hid' | 'brokeSight' | 'outran' | 'dodged';
export const ESCAPE_STYLES: EscapeStyle[] = ['hid', 'brokeSight', 'outran', 'dodged'];
export const ESCAPE_LABELS: Record<EscapeStyle, string> = {
  hid: 'hid in tall grass',
  brokeSight: 'broke line of sight',
  outran: 'outran it',
  dodged: 'dodged',
};

export const ESCAPE_RULES = {
  /** Hid: at least this many seconds in tall grass… */
  hideTime: 1.5,
  /** …or at least this share of the chase. */
  hideShare: 0.3,
  /** Outran: reached at least this fraction of its top speed. */
  outrunSpeed: 0.8,
} as const;

export function labelEscape(rec: ArrayLike<number>, offset = 0): EscapeStyle {
  const R = ESCAPE_RULES;
  const cover = rec[offset + E_COVER_TIME];
  if (cover >= R.hideTime || cover >= R.hideShare * rec[offset + E_DURATION]) return 'hid';
  if (rec[offset + E_SIGHT_BROKEN] === 1) return 'brokeSight';
  if (rec[offset + E_MAX_SPEED] >= R.outrunSpeed) return 'outran';
  return 'dodged';
}

/** One line, e.g. "Escape — hid in tall grass: fox came within 1.8 m, 2.4 s in cover, 7.3 s chase". */
export function describeEscape(rec: ArrayLike<number>, offset = 0): string {
  const style = labelEscape(rec, offset);
  const parts = [`fox came within ${rec[offset + E_MIN_DIST].toFixed(1)} m`];
  if (rec[offset + E_COVER_TIME] > 0) parts.push(`${rec[offset + E_COVER_TIME].toFixed(1)} s in cover`);
  parts.push(`top speed ${(rec[offset + E_MAX_SPEED] * 100).toFixed(0)}%`);
  parts.push(`${rec[offset + E_DURATION].toFixed(1)} s chase`);
  return `Escape (${ESCAPE_LABELS[style]}): ${parts.join(', ')}`;
}
