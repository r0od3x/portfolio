import { DT } from '../core/config';
import { H_DETECT_DIST, H_DURATION, H_FOX_GEN, H_FOX_UID, H_RABBIT_UID, H_UNSEEN_TIME, RECORD_SIZE } from './hunts';
import { describeHunt, labelHunt, STRATEGY_LABELS } from './strategies';
import {
  describeEscape, E_DURATION, E_FOX_GEN, E_FOX_UID, E_RABBIT_GEN, E_RABBIT_UID, ESCAPE_LABELS,
  ESCAPE_SIZE, labelEscape,
} from './escapes';
import { FRAME_SIZE, RECORD_EVERY, RECORD_FRAMES } from './recorder';

/**
 * The highlight reel: the 5 best catches and the 5 best escapes seen so far, each
 * with its clip (both animals' recorded frames) and the grass at that moment.
 *
 * "Best" = an interest score from the measurements (see huntScore /
 * escapeScore): long, sneaky or unusual hunts, close-call escapes. Storage is
 * pre-allocated (REEL_SIZE slots per kind); a new clip replaces the
 * lowest-scoring one only if it beats it, so the tick never allocates.
 */
export type ClipKind = 'hunt' | 'escape';
/** Only the very best are kept: each new clip must beat the weakest of these to get in. */
export const REEL_SIZE = 5;
/** Seconds of lead-in before the hunt or chase started (enough to see the whole approach). */
export const LEAD_IN = 5;

/**
 * Interest of a catch: longer hunts, time unseen, a non-trivial style
 * (ambush, stalking, flanking) and spotting the rabbit from far away all count.
 * Opportunistic catches (no sprint: the rabbit walked into the fox) get a big
 * penalty, so they only fill the reel while there is nothing better.
 */
export function huntScore(rec: ArrayLike<number>, o = 0): number {
  const style = labelHunt(rec, o);
  // Other scores stay within 5–50, so −100 puts every opportunistic catch below every real chase.
  const special = style === 'ambush' || style === 'stalking' || style === 'flanking' ? 6 : style === 'opportunistic' ? -100 : 0;
  return 5 + 1.5 * Math.min(rec[o + H_DURATION], 12) + 2 * Math.min(rec[o + H_UNSEEN_TIME], 6) + special + Math.min(rec[o + H_DETECT_DIST], 40) / 5;
}

/**
 * Interest of an escape, or −Infinity if it shouldn't be shown at all.
 * "Dodged" escapes (no cover, no broken sight, no real run: often the fox just
 * walked past) never enter the reel. The others score by the length of the
 * chase and how the rabbit got away; a close call is NOT a bonus (it rewarded
 * rabbits that let the fox come close).
 */
export function escapeScore(rec: ArrayLike<number>, o = 0): number {
  const style = labelEscape(rec, o);
  if (style === 'dodged') return -Infinity;
  const how = style === 'brokeSight' ? 8 : 6; // hid / outran: 6
  return 5 + Math.min(rec[o + E_DURATION], 12) + how;
}

interface Slot {
  used: boolean;
  /** Unique, never reused: a slot can be taken over by a better clip, its id changes. */
  id: number;
  score: number;
  /** Simulation time (s) of the clip's first frame, and the number of frames. */
  startTime: number;
  frames: number;
  hasFox: boolean;
  fox: Float32Array;
  rabbit: Float32Array;
  grass: Float32Array;
  record: Float64Array;
  /** Vision range (m) and field of view (rad): rabbit, then fox. */
  bodies: Float64Array;
}

/** A short description for the highlight list. */
export interface ClipSummary {
  kind: ClipKind;
  /** Slot in the reel (to request the clip) and unique id (to recognise it). */
  index: number;
  id: number;
  score: number;
  title: string;
  /** The style label (e.g. "flanking", "hid in tall grass"). */
  label: string;
  /** Simulation time (s) when it ended. */
  endTime: number;
}

/** The world a clip happened in: size, rocks (x, y, r, kind per obstacle) and the grass grid's shape. */
export interface ClipWorld {
  width: number;
  height: number;
  obstacles: Float32Array;
  cols: number;
  rows: number;
  cellSize: number;
}

/** A full clip, ready to replay (copies: safe to send to the page). */
export interface Clip extends ClipSummary {
  /** Its world (filled by Simulation.clipWithWorld; every arena has its own terrain). */
  world?: ClipWorld;
  startTime: number;
  /** Seconds between frames. */
  frameDt: number;
  frames: number;
  /** FRAME_SIZE numbers per frame (NaN where the animal wasn't recorded); fox null if its frames were lost. */
  fox: Float32Array | null;
  rabbit: Float32Array;
  /** Grass heights when it ended (row-major, the vegetation grid). */
  grass: Float32Array;
  /** The hunt record (RECORD_SIZE) or escape record (ESCAPE_SIZE). */
  record: number[];
  foxUid: number;
  rabbitUid: number;
  foxGen: number;
  /** Escapes only (hunt records don't store it): −1 for hunts. */
  rabbitGen: number;
  /** Their senses, for drawing the vision cones. */
  rabbitBody: { vision: number; fov: number };
  foxBody: { vision: number; fov: number };
}

export class HighlightReel {
  /** Increases whenever a clip is stored (the page refreshes its list). */
  version = 0;
  private nextId = 1;
  private readonly slots: Record<ClipKind, Slot[]>;

  constructor(grassCells: number) {
    const make = (recordSize: number): Slot => ({
      used: false, id: 0, score: 0, startTime: 0, frames: 0, hasFox: false,
      fox: new Float32Array(RECORD_FRAMES * FRAME_SIZE),
      rabbit: new Float32Array(RECORD_FRAMES * FRAME_SIZE),
      grass: new Float32Array(grassCells),
      record: new Float64Array(recordSize),
      bodies: new Float64Array(4),
    });
    this.slots = {
      hunt: Array.from({ length: REEL_SIZE }, () => make(RECORD_SIZE)),
      escape: Array.from({ length: REEL_SIZE }, () => make(ESCAPE_SIZE)),
    };
  }

  /** The slot a clip with this score would take (a free one, else the lowest if it beats it), or −1. */
  slotFor(kind: ClipKind, score: number): number {
    if (!Number.isFinite(score)) return -1; // not worth showing
    const s = this.slots[kind];
    let low = -1;
    for (let k = 0; k < s.length; k++) {
      if (!s[k].used) return k;
      if (low < 0 || s[k].score < s[low].score) low = k;
    }
    return score > s[low].score ? low : -1;
  }

  /** The slot's buffers, for the simulation to fill in place (then call commit). */
  buffers(kind: ClipKind, index: number): Slot {
    return this.slots[kind][index];
  }

  commit(kind: ClipKind, index: number, score: number, startTime: number, frames: number, hasFox: boolean): void {
    const s = this.slots[kind][index];
    s.used = true;
    s.id = this.nextId++;
    s.score = score;
    s.startTime = startTime;
    s.frames = frames;
    s.hasFox = hasFox;
    this.version++;
  }

  private summary(kind: ClipKind, index: number): ClipSummary {
    const s = this.slots[kind][index];
    const r = s.record;
    const hunt = kind === 'hunt';
    return {
      kind, index, id: s.id, score: s.score,
      title: hunt ? describeHunt(r) : describeEscape(r),
      label: hunt ? STRATEGY_LABELS[labelHunt(r)] : ESCAPE_LABELS[labelEscape(r)],
      endTime: s.startTime + s.frames * RECORD_EVERY * DT,
    };
  }

  /** All stored clips, best first per kind (allocates: for the UI). */
  summaries(): ClipSummary[] {
    const out: ClipSummary[] = [];
    for (const kind of ['hunt', 'escape'] as ClipKind[]) {
      const list = this.slots[kind].map((s, k) => ({ s, k })).filter((x) => x.s.used).sort((p, q) => q.s.score - p.s.score);
      for (const { k } of list) out.push(this.summary(kind, k));
    }
    return out;
  }

  /** A copy of one clip (allocates: for the UI), or null if the slot is empty. */
  clip(kind: ClipKind, index: number): Clip | null {
    const s = this.slots[kind]?.[index];
    if (!s?.used) return null;
    const n = s.frames * FRAME_SIZE;
    const r = s.record;
    const hunt = kind === 'hunt';
    return {
      ...this.summary(kind, index),
      startTime: s.startTime,
      frameDt: RECORD_EVERY * DT,
      frames: s.frames,
      fox: s.hasFox ? s.fox.slice(0, n) : null,
      rabbit: s.rabbit.slice(0, n),
      grass: s.grass.slice(),
      record: Array.from(r),
      foxUid: hunt ? r[H_FOX_UID] : r[E_FOX_UID],
      rabbitUid: hunt ? r[H_RABBIT_UID] : r[E_RABBIT_UID],
      foxGen: hunt ? r[H_FOX_GEN] : r[E_FOX_GEN],
      rabbitGen: hunt ? -1 : r[E_RABBIT_GEN],
      rabbitBody: { vision: s.bodies[0], fov: s.bodies[1] },
      foxBody: { vision: s.bodies[2], fov: s.bodies[3] },
    };
  }
}
