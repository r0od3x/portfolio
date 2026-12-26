import type { Agents } from '../agents/agent';
import { BRAIN_INPUTS, BRAIN_OUTPUTS } from '../brain/genome';
import { isAware } from '../perception/detection';

/**
 * Flight recorder: every animal's last RECORD_FRAMES frames (20 s at 10
 * frames per second), so that when something interesting ends (a catch, an
 * escape) we can cut the clip that led to it and replay it with what each
 * animal sensed and decided.
 *
 * One big Float32Array, allocated once: slot i owns RECORD_FRAMES frames of
 * FRAME_SIZE numbers, used as a ring. All slots are sampled at the same ticks,
 * so frame number f is the same moment for every animal (tick = f ×
 * RECORD_EVERY): clips of two animals line up by index. When a slot is reused
 * by a newborn, its older frames are marked as not belonging to it.
 *
 * A measurement only: it reads the state, never changes it (recording on or
 * off gives the same run).
 */
export const RECORD_EVERY = 3; // ticks between frames (30 ticks/s → 10 frames/s)
export const RECORD_FRAMES = 200; // 20 s

// Frame layout.
export const FR_X = 0;
export const FR_Y = 1;
export const FR_HEADING = 2;
export const FR_SPEED = 3; // fraction of its own top speed
/** 0 = nothing tracked, 1 = noticed (still reacting), 2 = aware. */
export const FR_AWARE = 4;
/** Where it BELIEVES its target/threat is (dead-reckoned while out of sight); NaN if none. */
export const FR_TRACK_X = 5;
export const FR_TRACK_Y = 6;
export const FR_SEEN = 7; // 1 if the tracked animal is in sight right now, 0 if remembered
/** Copies of these brain inputs (sensors.ts indices). */
export const RECORDED_INPUTS = [1, 2, 3, 4, 6, 8, 12, 22] as const; // tgt close, sin, cos, closing, in its FOV, cover close, stamina, in cover
export const FR_INPUTS = 8;
export const FR_OUTPUTS = FR_INPUTS + RECORDED_INPUTS.length; // the 8 brain outputs
export const FRAME_SIZE = FR_OUTPUTS + BRAIN_OUTPUTS;

export class Recorder {
  /** Frames taken so far (frame f was taken at tick f × RECORD_EVERY). */
  frame = 0;
  readonly data: Float32Array;
  /** uid of the animal recorded in each slot, and the first frame that belongs to it. */
  private readonly uidAt: Uint32Array;
  private readonly bornFrame: Int32Array;

  constructor(readonly capacity: number) {
    this.data = new Float32Array(capacity * RECORD_FRAMES * FRAME_SIZE);
    this.uidAt = new Uint32Array(capacity);
    this.bornFrame = new Int32Array(capacity);
  }

  /** Records one frame of every alive animal. `seen(i)` = is i's tracked animal in sight now. */
  sample(a: Agents, seen: (i: number) => boolean): void {
    const p = this.frame % RECORD_FRAMES;
    for (let i = 0; i < a.count; i++) {
      if (!a.alive[i]) continue;
      if (this.uidAt[i] !== a.uid[i]) { this.uidAt[i] = a.uid[i]; this.bornFrame[i] = this.frame; }
      const o = (i * RECORD_FRAMES + p) * FRAME_SIZE;
      const d = this.data;
      d[o + FR_X] = a.posX[i];
      d[o + FR_Y] = a.posY[i];
      d[o + FR_HEADING] = a.heading[i];
      d[o + FR_SPEED] = Math.hypot(a.velX[i], a.velY[i]) / a.maxSpeed[i];
      const tracking = a.trackId[i] >= 0;
      d[o + FR_AWARE] = !tracking ? 0 : isAware(a, i) ? 2 : 1;
      d[o + FR_TRACK_X] = tracking ? a.trackX[i] + a.trackVX[i] * a.trackLost[i] : NaN;
      d[o + FR_TRACK_Y] = tracking ? a.trackY[i] + a.trackVY[i] * a.trackLost[i] : NaN;
      d[o + FR_SEEN] = tracking && seen(i) ? 1 : 0;
      const ib = i * BRAIN_INPUTS;
      for (let k = 0; k < RECORDED_INPUTS.length; k++) d[o + FR_INPUTS + k] = a.inputs[ib + RECORDED_INPUTS[k]];
      const ob = i * BRAIN_OUTPUTS;
      for (let k = 0; k < BRAIN_OUTPUTS; k++) d[o + FR_OUTPUTS + k] = a.outputs[ob + k];
    }
    this.frame++;
  }

  /** The oldest frame still available for the animal now in `slot`. */
  firstFrame(slot: number): number {
    return Math.max(this.bornFrame[slot], this.frame - RECORD_FRAMES);
  }

  /**
   * Copies frames [from, to) of `slot` into `out` (frame k of the copy at
   * k × FRAME_SIZE). Frames that are not available (too old, or before this
   * animal was born) are filled with NaN. No allocation.
   */
  copy(slot: number, from: number, to: number, out: Float32Array): void {
    const first = this.firstFrame(slot);
    for (let f = from; f < to; f++) {
      const dst = (f - from) * FRAME_SIZE;
      if (f < first || f >= this.frame) { out.fill(NaN, dst, dst + FRAME_SIZE); continue; }
      const src = (slot * RECORD_FRAMES + (f % RECORD_FRAMES)) * FRAME_SIZE;
      out.set(this.data.subarray(src, src + FRAME_SIZE), dst);
    }
  }
}
