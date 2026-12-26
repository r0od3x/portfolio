import * as THREE from "three";
import { clamp01, hash, lerp, mixPaint, paint, smooth, type Tile } from "../floor";
import { tones } from "@/data/tones";
import type { Act, Ctx } from "../types";
import { boost, SIDE } from "./boost";

const wide: [number, number, number, number] = [0.715, 0.52, 0.53, 0.84];
const tall: [number, number, number, number] = [0.5, 0.25, 0.92, 0.36];

const HEAT = ["#17394d", "#2f7583", "#9cc3b4", "#f0d089", "#dd7a34"];
/** Low to high, the way a plot would show it. */
function heat(o: Tile, v: number) {
  const k = clamp01(v) * (HEAT.length - 1), i = Math.min(HEAT.length - 2, Math.floor(k));
  mixPaint(o, HEAT[i], HEAT[i + 1], k - i);
}

/** MaintiDoc: ten storage bays with the same amber light. One of them turns out to be the fault you came for. */
export function racks(): Act {
  const group = new THREE.Group();
  const bays = Array.from({ length: 10 }, (_, i) => ({ x: ((i % 5) - 2) * 5, z: i < 5 ? -3 : 3 }));
  const bayAt = (x: number, z: number) => bays.findIndex((b) => Math.abs(x - b.x) < 2 && Math.abs(z - b.z) < 1);
  const H = 5;
  const slot = new THREE.InstancedMesh(new THREE.BoxGeometry(1.62, 0.42, 0.06), new THREE.MeshStandardMaterial({ color: "#101417", roughness: 0.35 }), 10 * 2 * 7);
  const lamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 14, 10), new THREE.MeshBasicMaterial(), 10);
  const halo = new THREE.InstancedMesh(new THREE.SphereGeometry(0.36, 14, 10), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.28, depthWrite: false }), 10);
  group.add(slot, lamp, halo);
  const m = new THREE.Matrix4();
  const amber = new THREE.Color("#ffa51f");
  const green = new THREE.Color("#4fd08a");
  const off = new THREE.Color("#4b545a");
  const c = new THREE.Color();
  const FOUND = 7;
  return {
    id: "maintidoc", bg: tones.maintidoc.bg, group,
    tiles: (o, _ix, _iz, x, z) => {
      const b = bayAt(x, z);
      const floorOn = Math.abs(x) < 13 && Math.abs(z) < 5;
      o.on = floorOn ? 1 : 0;
      o.h = b >= 0 ? H : 0;
      if (b >= 0) paint(o, "#aeb6ba");
      else paint(o, "#2c343a");
    },
    enter: { from: [0, 20], spread: 1.6, hop: 1 },
    shot: { look: [0, 1.6, 0], az: 24, el: 30, fit: [28, 17], wide, tall },
    move(s, p) { s.az = lerp(30, -14, p); s.el = lerp(34, 24, p); },
    update(f, p, q, out) {
      const up = clamp01((q - 0.55) / 0.45) * (1 - clamp01(out * 3));
      let n = 0;
      bays.forEach((b, i) => {
        for (const col of [-0.9, 0.9]) for (let r = 0; r < 7; r++) {
          m.makeScale(up, up, 1).setPosition(b.x + col, 0.5 + r * 0.6, b.z + 1.0);
          slot.setMatrixAt(n++, m);
        }
        const found = smooth(0.42 + 0.02 * i, 0.5 + 0.02 * i, p);
        const pulse = i === FOUND ? 1 + 0.25 * Math.sin(f.t * 5) * found : 1;
        m.makeScale(up * pulse, up * pulse, up * pulse).setPosition(b.x + 1.55, H + 0.3, b.z + 0.55);
        lamp.setMatrixAt(i, m);
        halo.setMatrixAt(i, m);
        c.copy(amber).lerp(i === FOUND ? green : off, found);
        lamp.setColorAt(i, c);
        halo.setColorAt(i, c);
      });
      for (const im of [slot, lamp, halo]) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    },
  };
}

/** NutriVision: a plate of food, 24 pixels across. A scan turns the picture into energy. */
export function plate(): Act {
  type Px = { h: number; hex: string; kcal: number };
  const px: (Px | null)[] = [];
  for (let iz = 0; iz < 40; iz++) for (let ix = 0; ix < 40; ix++) {
    const x = ix - 19.5, z = iz - 19.5;
    const r = Math.hypot(x, z);
    const n = hash(ix, iz);
    let v: Px | null = null;
    if (r < 12) v = { h: r > 10.2 ? 0.75 : 0.25, hex: r > 10.2 ? "#ffffff" : "#e9eced", kcal: 0.02 };
    const rice = Math.hypot(x + 4, z + 3);
    const egg = Math.hypot(x - 3.5, z + 4.5);
    const fish = Math.abs((x - 3) * 0.5 + (z - 3.6) * 0.86);
    const along = Math.abs((x - 3) * 0.86 - (z - 3.6) * 0.5);
    if (r < 10) {
      if (rice < 4.6) v = { h: 0.5 + 2.2 * Math.sqrt(Math.max(0, 1 - (rice / 4.8) ** 2)) + n * 0.3, hex: n > 0.55 ? "#fff0c9" : "#fbe5b2", kcal: 0.62 };
      else if (egg < 3.1) v = egg < 1.5 ? { h: 1.5 - egg * 0.2, hex: "#ffb300", kcal: 0.8 } : { h: 0.6, hex: "#ffffff", kcal: 0.3 };
      else if (fish < 2.1 && along < 5) v = { h: 1.15 + n * 0.15, hex: Math.round(along * 1.3) % 2 ? "#ff7f50" : "#ff9d74", kcal: 1 };
      else if (x < -1.5 && z > 1.5 && n > 0.22) v = { h: 0.5 + n * 1.3, hex: n > 0.6 ? "#3fae49" : "#2a8a3a", kcal: 0.12 };
      else if (n > 0.95) v = { h: 0.6, hex: "#e2372b", kcal: 0.1 };
    }
    px.push(v);
  }
  return {
    id: "nutrivision", bg: tones.nutrivision.bg,
    tiles: (o, ix, iz, x, _z, t, p) => {
      const v = px[iz * 40 + ix];
      o.on = v ? 1 : 0;
      if (!v) return;
      const scan = lerp(-14, 14, smooth(0.2, 0.85, p));
      const k = clamp01((scan - x) / 1.2);
      if (k <= 0) { o.h = v.h; paint(o, v.hex); }
      else {
        o.h = lerp(v.h, 0.1 + v.kcal * 5.2 + 0.06 * Math.sin(t * 2 + ix), k);
        heat(o, v.kcal);
        if (Math.abs(scan - x) < 0.9 && p > 0.2 && p < 0.86) paint(o, "#ffffff");
      }
    },
    enter: { from: [0, 0], flip: true, spread: 1.4, hop: 1.5 },
    shot: { look: [0, 0.6, 0], az: -20, el: 48, fit: [26, 20], wide, tall },
    move(s, p) { s.az = lerp(-28, 26, p); s.el = lerp(62, 34, p); },
  };
}

/** minixgb: actual gradient boosting, fitted in your browser, one tree per bit of scroll. */
export function boosted(ctx: Ctx): Act {
  const fit = boost();
  let shown = -1;
  const half = SIDE / 2;
  let round = 0;
  return {
    id: "minixgb", bg: tones.minixgb.bg,
    tiles: (o, ix, iz, x, z) => {
      const cx = ix - 20 + half, cz = iz - 20 + half;
      if (cx < 0 || cz < 0 || cx >= SIDE || cz >= SIDE) { o.on = 0; void x; void z; return; }
      const r0 = Math.floor(round), k = round - r0;
      const i = cz * SIDE + cx;
      const v = lerp(fit.rounds[r0][i], fit.rounds[Math.min(r0 + 1, fit.rounds.length - 1)][i], k);
      o.h = 0.3 + v * 5.4;
      heat(o, v);
    },
    enter: { from: [12, 12], spread: 1.6, hop: 1 },
    shot: { look: [0, 1.4, 0], az: 35, el: 34, fit: [33, 24], wide, tall },
    move(s, p) { s.az = lerp(20, 62, p); },
    update(_f, p) {
      round = clamp01((p - 0.08) / 0.8) * (fit.rounds.length - 1);
      const r = Math.round(round);
      if (r !== shown) ctx.emit("boost", { round: (shown = r), rmse: fit.rmse[r], total: fit.rounds.length - 1 });
    },
  };
}

/** MedAI: intake, triage, doctor, report. Nothing reaches the report until a person opens the gate. */
export function clinic(ctx: Ctx): Act {
  const at = [-10.5, -3.5, 3.5, 10.5];
  let approved = 0;
  let ok = false;
  let pulse = -11;
  return {
    id: "medai", bg: tones.medai.bg,
    tiles: (o, _ix, _iz, x, z) => {
      const isle = at.findIndex((a) => Math.abs(x - a) < 2.5 && Math.abs(z) < 2.5);
      const path = Math.abs(z) < 1 && Math.abs(x) < 11;
      const gate = Math.abs(x - 7) < 0.6 && Math.abs(z) < 2.5;
      o.on = isle >= 0 || path || gate ? 1 : 0;
      if (!o.on) return;
      const lit = Math.exp(-((x - pulse) ** 2) * 0.5);
      if (gate) {
        o.h = lerp(2.8, 0, approved);
        mixPaint(o, "#f5a524", "#4fd08a", approved);
        if (approved > 0.98 && !path) o.on = 0;
      } else if (isle >= 0) {
        const lx = Math.round(x - at[isle]), lz = Math.round(z);
        const ring = Math.max(Math.abs(lx), Math.abs(lz));
        const shape = [
          (2 - ring) * 0.7, // a question, gathered in
          [0, 2.6, 0, 1.2, 0][lx + 2] + (lx === -2 ? 0.5 : 0), // cases sorted by urgency
          ring === 2 ? 1.5 : 0, // a room with one person in it
          approved * (lz % 2 ? 0.2 : 1.1), // lines of a report
        ][isle];
        o.h = 0.5 + shape;
        mixPaint(o, "#c3cacd", "#f5a524", isle === 3 ? 0 : lit * 0.85);
        if (isle === 3) mixPaint(o, "#3b454c", "#4fd08a", approved * (lz % 2 ? 0.55 : 1));
      } else {
        o.h = 0.05 + lit * 0.5;
        mixPaint(o, "#3b454c", "#f5a524", lit);
      }
    },
    enter: { from: [-14, 0], spread: 1.6, hop: 1.6 },
    shot: { look: [0, 0.8, 0], az: -18, el: 36, fit: [23, 15], wide, tall },
    move(s, p) { s.az = lerp(-44, -20, p); },
    update(f) {
      approved = f.still ? +ok : lerp(approved, ok ? 1 : 0, 1 - Math.exp(-5 * f.dt));
      pulse += f.still ? 0 : f.dt * 5.5;
      if (pulse > (ok ? 13.5 : 7)) pulse = -12;
    },
    api: {
      approve() {
        ok = !ok;
        ctx.play(ok ? "chime" : "wood", 0.4);
        ctx.emit("approved", ok);
      },
    },
  };
}

/** Behind the lists the floor clears out, so there's nothing to read through. */
export const clear = (id: string): Act => ({
  id, bg: tones[id].bg,
  tiles: (o) => { o.on = 0; o.h = -6; },
  enter: { from: [0, -10], spread: 1.8, hop: 1 },
  shot: { look: [0, 0, 0], az: 0, el: 52, fit: [38, 24], wide: [0.5, 0.5, 1, 1], tall: [0.5, 0.5, 1.6, 1] },
});
