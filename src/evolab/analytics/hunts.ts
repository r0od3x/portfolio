import type { Agents } from '../agents/agent';
import { FOX } from '../agents/species';
import { isAware } from '../perception/detection';

/**
 * Hunt records: one per hunt, from the moment a fox becomes AWARE of a rabbit
 * until it catches it ("caught") or gives up / loses it ("lost": track
 * forgotten or switched, or one of them died of something else). Lost hunts
 * shorter than MIN_HUNT_SECONDS are glimpses and are dropped.
 *
 * These are measurements for analysis (they may use true positions); they
 * never feed back into the animals' behaviour.
 *
 * Record layout (Float64, RECORD_SIZE numbers each), stored in a ring buffer
 * allocated once, so recording never allocates inside the tick.
 */
export const H_END_TIME = 0; // simulation time (s) when the hunt ended
export const H_FOX_UID = 1;
export const H_RABBIT_UID = 2;
export const H_FOX_GEN = 3;
export const H_CAUGHT = 4; // 1 = caught, 0 = lost
export const H_DURATION = 5; // s
export const H_DETECT_DIST = 6; // fox–rabbit distance when the fox noticed it (m)
export const H_ATTACK_ANGLE = 7; // deg, rabbit heading vs direction rabbit→fox at the attack (0 = in front, 180 = behind)
export const H_MIN_DIST = 8; // closest approach (m)
export const H_UNSEEN_TIME = 9; // s within the rabbit's vision range without the rabbit being aware of this fox
export const H_APPROACH_SPEED = 10; // mean speed / top speed before the sprint
export const H_SPRINT_SPEED = 11; // mean speed / top speed from the sprint on (NaN if the fox never sprinted)
export const H_CURVATURE = 12; // path length / straight distance (1 = straight line, capped at 10)
export const H_WAIT_TIME = 13; // s spent almost still (speed < 15% of top speed)
export const H_SPRINT_AT = 14; // s after the start when the sprint began (−1 = never)
export const RECORD_SIZE = 15;

export const HUNT_FIELD_NAMES = [
  'end time', 'fox uid', 'rabbit uid', 'fox generation', 'caught', 'duration', 'detection distance', 'attack angle',
  'closest distance', 'time unseen', 'approach speed', 'sprint speed', 'curvature', 'waiting time', 'sprint at',
] as const;

/** Speed fraction above which the fox counts as sprinting (the attack). */
export const SPRINT_FRACTION = 0.7;
/** Speed fraction below which the fox counts as waiting (ambush). */
export const WAIT_FRACTION = 0.15;
const MAX_CURVATURE = 10;
/**
 * A lost hunt shorter than this is only a glimpse (the fox noticed a rabbit,
 * then switched to a closer one or lost it at once): not recorded, not counted.
 */
export const MIN_HUNT_SECONDS = 1;

/**
 * Angle (degrees, 0–180) between the rabbit's heading and the direction from
 * the rabbit to the fox: 0° = the fox is straight in front of the rabbit,
 * 90° = on its side, 180° = straight behind it.
 */
export function attackAngle(rabbitHeading: number, dx: number, dy: number): number {
  const d = Math.hypot(dx, dy);
  if (d < 1e-9) return 0;
  const c = (Math.cos(rabbitHeading) * dx + Math.sin(rabbitHeading) * dy) / d;
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

export class HuntTracker {
  /** Cumulative counters. */
  started = 0;
  caught = 0;
  lost = 0;
  /** Records written so far (also the index of the next record). */
  written = 0;

  // Per-fox state, indexed by agent slot.
  private readonly active: Uint8Array;
  private readonly rabbitSlot: Int32Array;
  private readonly rabbitUid: Uint32Array;
  private readonly start: Float64Array;
  private readonly detectDist: Float64Array;
  private readonly startX: Float64Array;
  private readonly startY: Float64Array;
  private readonly lastX: Float64Array;
  private readonly lastY: Float64Array;
  private readonly pathLen: Float64Array;
  private readonly minDist: Float64Array;
  private readonly angleAtMin: Float64Array;
  private readonly angleAtSprint: Float64Array;
  private readonly unseen: Float64Array;
  private readonly preSpeed: Float64Array;
  private readonly preTime: Float64Array;
  private readonly postSpeed: Float64Array;
  private readonly postTime: Float64Array;
  private readonly sprintAt: Float64Array;
  private readonly wait: Float64Array;

  /** Ring buffer of records. */
  readonly log: Float64Array;

  constructor(agentCapacity: number, readonly logCapacity = 4096) {
    const f64 = () => new Float64Array(agentCapacity);
    this.active = new Uint8Array(agentCapacity);
    this.rabbitSlot = new Int32Array(agentCapacity);
    this.rabbitUid = new Uint32Array(agentCapacity);
    this.start = f64(); this.detectDist = f64();
    this.startX = f64(); this.startY = f64(); this.lastX = f64(); this.lastY = f64();
    this.pathLen = f64(); this.minDist = f64(); this.angleAtMin = f64(); this.angleAtSprint = f64();
    this.unseen = f64(); this.preSpeed = f64(); this.preTime = f64(); this.postSpeed = f64(); this.postTime = f64();
    this.sprintAt = f64(); this.wait = f64();
    this.log = new Float64Array(logCapacity * RECORD_SIZE);
  }

  /**
   * Called every tick after movement. Starts hunts for foxes that just became
   * aware of a rabbit, updates running hunts, and ends hunts whose fox lost or
   * switched its target.
   */
  update(a: Agents, time: number, dt: number): void {
    for (let i = 0; i < a.count; i++) {
      if (!a.alive[i] || a.species[i] !== FOX) continue;
      const aware = isAware(a, i);
      if (this.active[i]) {
        const r = this.rabbitSlot[i];
        const valid = aware && a.trackUid[i] === this.rabbitUid[i] && a.alive[r] && a.uid[r] === this.rabbitUid[i];
        if (!valid) this.finish(a, i, false, time);
        else this.step(a, i, r, time, dt);
      }
      if (!this.active[i] && aware) {
        const r = a.trackId[i];
        if (r >= 0 && a.alive[r] && a.uid[r] === a.trackUid[i]) this.begin(a, i, r, time);
      }
    }
  }

  private begin(a: Agents, i: number, r: number, time: number): void {
    const dx = a.posX[i] - a.posX[r];
    const dy = a.posY[i] - a.posY[r];
    const d = Math.hypot(dx, dy);
    this.active[i] = 1;
    this.rabbitSlot[i] = r;
    this.rabbitUid[i] = a.uid[r];
    this.start[i] = time;
    this.detectDist[i] = d;
    this.startX[i] = this.lastX[i] = a.posX[i];
    this.startY[i] = this.lastY[i] = a.posY[i];
    this.pathLen[i] = 0;
    this.minDist[i] = d;
    this.angleAtMin[i] = attackAngle(a.heading[r], dx, dy);
    this.angleAtSprint[i] = -1;
    this.unseen[i] = 0;
    this.preSpeed[i] = 0; this.preTime[i] = 0; this.postSpeed[i] = 0; this.postTime[i] = 0;
    this.sprintAt[i] = -1;
    this.wait[i] = 0;
    this.started++;
  }

  private step(a: Agents, i: number, r: number, time: number, dt: number): void {
    const dx = a.posX[i] - a.posX[r];
    const dy = a.posY[i] - a.posY[r];
    const d = Math.hypot(dx, dy);
    if (d < this.minDist[i]) {
      this.minDist[i] = d;
      this.angleAtMin[i] = attackAngle(a.heading[r], dx, dy);
    }
    this.pathLen[i] += Math.hypot(a.posX[i] - this.lastX[i], a.posY[i] - this.lastY[i]);
    this.lastX[i] = a.posX[i];
    this.lastY[i] = a.posY[i];

    const f = Math.hypot(a.velX[i], a.velY[i]) / a.maxSpeed[i];
    if (this.sprintAt[i] < 0 && f > SPRINT_FRACTION) {
      this.sprintAt[i] = time - this.start[i];
      this.angleAtSprint[i] = attackAngle(a.heading[r], dx, dy);
    }
    if (this.sprintAt[i] < 0) { this.preSpeed[i] += f * dt; this.preTime[i] += dt; }
    else { this.postSpeed[i] += f * dt; this.postTime[i] += dt; }
    if (f < WAIT_FRACTION) this.wait[i] += dt;

    // Inside the rabbit's vision range but the rabbit isn't aware of THIS fox: stealth.
    const rabbitSeesMe = isAware(a, r) && a.trackUid[r] === a.uid[i];
    if (d <= a.visionRange[r] && !rabbitSeesMe) this.unseen[i] += dt;
  }

  /** The fox in slot `fox` just caught the rabbit in slot `prey` (call before the prey is removed). */
  onCatch(a: Agents, fox: number, prey: number, time: number): void {
    if (this.active[fox] && this.rabbitUid[fox] === a.uid[prey]) {
      // Count the final approach to the catch point.
      this.pathLen[fox] += Math.hypot(a.posX[fox] - this.lastX[fox], a.posY[fox] - this.lastY[fox]);
      this.finish(a, fox, true, time);
    }
  }

  /** An agent died: a fox's running hunt ends as lost. */
  onDeath(a: Agents, slot: number, time: number): void {
    if (a.species[slot] === FOX && this.active[slot]) this.finish(a, slot, false, time);
  }

  private finish(a: Agents, i: number, caught: boolean, time: number): void {
    this.active[i] = 0;
    if (!caught && time - this.start[i] < MIN_HUNT_SECONDS) {
      this.started--; // a glimpse, not a hunt
      return;
    }
    if (caught) this.caught++; else this.lost++;
    const o = (this.written % this.logCapacity) * RECORD_SIZE;
    const L = this.log;
    const chord = Math.hypot(a.posX[i] - this.startX[i], a.posY[i] - this.startY[i]);
    L[o + H_END_TIME] = time;
    L[o + H_FOX_UID] = a.uid[i];
    L[o + H_RABBIT_UID] = this.rabbitUid[i];
    L[o + H_FOX_GEN] = a.generation[i];
    L[o + H_CAUGHT] = caught ? 1 : 0;
    L[o + H_DURATION] = time - this.start[i];
    L[o + H_DETECT_DIST] = this.detectDist[i];
    L[o + H_ATTACK_ANGLE] = this.angleAtSprint[i] >= 0 ? this.angleAtSprint[i] : this.angleAtMin[i];
    L[o + H_MIN_DIST] = this.minDist[i];
    L[o + H_UNSEEN_TIME] = this.unseen[i];
    L[o + H_APPROACH_SPEED] = this.preTime[i] > 0 ? this.preSpeed[i] / this.preTime[i] : 0;
    L[o + H_SPRINT_SPEED] = this.postTime[i] > 0 ? this.postSpeed[i] / this.postTime[i] : NaN;
    L[o + H_CURVATURE] = chord > 1 ? Math.min(MAX_CURVATURE, Math.max(1, this.pathLen[i] / chord)) : 1;
    L[o + H_WAIT_TIME] = this.wait[i];
    L[o + H_SPRINT_AT] = this.sprintAt[i];
    this.written++;
  }

  /**
   * Copies the records written since record number `from` (oldest first). If
   * the ring buffer has overwritten some of them, only the ones still stored
   * are returned. Allocates: for the worker → page messages, not the tick.
   */
  recordsSince(from: number): Float64Array {
    const first = Math.max(from, this.written - this.logCapacity);
    const n = Math.max(0, this.written - first);
    const out = new Float64Array(n * RECORD_SIZE);
    for (let k = 0; k < n; k++) {
      const src = ((first + k) % this.logCapacity) * RECORD_SIZE;
      out.set(this.log.subarray(src, src + RECORD_SIZE), k * RECORD_SIZE);
    }
    return out;
  }
}

/** Fields averaged in a hunt summary (for caught and for lost hunts separately). */
export const SUMMARY_FIELDS = [
  H_DURATION, H_DETECT_DIST, H_ATTACK_ANGLE, H_UNSEEN_TIME, H_APPROACH_SPEED, H_SPRINT_SPEED, H_CURVATURE, H_WAIT_TIME,
] as const;
/** Attack-angle histogram: 6 bins of 30° (0–30° = from the front … 150–180° = from behind). */
export const ANGLE_BINS = 6;

export interface HuntSummary {
  count: number;
  caught: number;
  /** caught / count (0 if no hunts). */
  successRate: number;
  /** meanCaught[k] / meanLost[k]: average of SUMMARY_FIELDS[k] over caught / lost hunts, ignoring NaN values (NaN if none). */
  meanCaught: number[];
  meanLost: number[];
  /** Share of caught / lost hunts in which the fox sprinted. */
  sprintedCaught: number;
  sprintedLost: number;
  /** Attack angles of caught and of lost hunts, counted per 30° bin. */
  anglesCaught: number[];
  anglesLost: number[];
}

/** Summarises the last `max` records of a packed record array (RECORD_SIZE numbers per hunt). */
export function summarizeHunts(records: ArrayLike<number>, max = Infinity): HuntSummary {
  const total = Math.floor(records.length / RECORD_SIZE);
  const from = Math.max(0, total - max);
  const sums = [new Array(SUMMARY_FIELDS.length).fill(0), new Array(SUMMARY_FIELDS.length).fill(0)];
  const valid = [new Array(SUMMARY_FIELDS.length).fill(0), new Array(SUMMARY_FIELDS.length).fill(0)];
  const counts = [0, 0];
  const sprinted = [0, 0];
  const angles = [new Array(ANGLE_BINS).fill(0), new Array(ANGLE_BINS).fill(0)];
  for (let h = from; h < total; h++) {
    const o = h * RECORD_SIZE;
    const c = records[o + H_CAUGHT] === 1 ? 0 : 1; // 0 = caught, 1 = lost
    counts[c]++;
    SUMMARY_FIELDS.forEach((f, k) => {
      const v = records[o + f];
      if (Number.isFinite(v)) { sums[c][k] += v; valid[c][k]++; }
    });
    if (records[o + H_SPRINT_AT] >= 0) sprinted[c]++;
    const bin = Math.min(ANGLE_BINS - 1, Math.floor(records[o + H_ATTACK_ANGLE] / (180 / ANGLE_BINS)));
    angles[c][bin]++;
  }
  const count = counts[0] + counts[1];
  return {
    count,
    caught: counts[0],
    successRate: count ? counts[0] / count : 0,
    meanCaught: sums[0].map((s, k) => (valid[0][k] ? s / valid[0][k] : NaN)),
    meanLost: sums[1].map((s, k) => (valid[1][k] ? s / valid[1][k] : NaN)),
    sprintedCaught: counts[0] ? sprinted[0] / counts[0] : NaN,
    sprintedLost: counts[1] ? sprinted[1] / counts[1] : NaN,
    anglesCaught: angles[0],
    anglesLost: angles[1],
  };
}
