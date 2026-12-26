/**
 * Gradient boosting on a small 2D regression problem: squared error, depth-3
 * trees, shrinkage 0.35. Each round fits a tree to what the previous ones got
 * wrong. Kept after every round so the scroll can go back and forth.
 */
export const SIDE = 24;
const ROUNDS = 40;
const DEPTH = 3;
const RATE = 0.35;

function target(x: number, z: number) {
  const a = Math.exp(-((x - 0.3) ** 2 + (z - 0.32) ** 2) * 14);
  const b = 0.75 * Math.exp(-((x - 0.72) ** 2 + (z - 0.66) ** 2) * 22);
  const c = 0.12 * Math.sin(x * 9) * Math.cos(z * 7);
  return Math.min(1, Math.max(0, 0.16 + 0.8 * a + b + c));
}

function grow(rows: number[], res: Float32Array, out: Float32Array, depth: number) {
  const n = rows.length;
  let sum = 0;
  for (const i of rows) sum += res[i];
  let best = (sum * sum) / n + 1e-6;
  let axis = -1;
  let cut = 0;
  if (depth > 0 && n >= 8) {
    for (const ax of [0, 1]) {
      const s = new Float64Array(SIDE);
      const c = new Float64Array(SIDE);
      for (const i of rows) {
        const v = ax ? (i / SIDE) | 0 : i % SIDE;
        s[v] += res[i];
        c[v]++;
      }
      let ls = 0, lc = 0;
      for (let v = 0; v < SIDE - 1; v++) {
        ls += s[v];
        lc += c[v];
        if (!lc || lc === n) continue;
        const gain = (ls * ls) / lc + ((sum - ls) ** 2) / (n - lc);
        if (gain > best) { best = gain; axis = ax; cut = v; }
      }
    }
  }
  if (axis < 0) {
    for (const i of rows) out[i] += (RATE * sum) / n;
    return;
  }
  const left: number[] = [], right: number[] = [];
  for (const i of rows) ((axis ? (i / SIDE) | 0 : i % SIDE) <= cut ? left : right).push(i);
  grow(left, res, out, depth - 1);
  grow(right, res, out, depth - 1);
}

export function boost() {
  const n = SIDE * SIDE;
  const y = Float32Array.from({ length: n }, (_, i) => target((i % SIDE) / (SIDE - 1), ((i / SIDE) | 0) / (SIDE - 1)));
  const mean = y.reduce((s, v) => s + v, 0) / n;
  let pred = new Float32Array(n).fill(mean);
  const rounds = [pred];
  const err = (p: Float32Array) => Math.sqrt(p.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / n);
  const rmse = [err(pred)];
  const all = Array.from({ length: n }, (_, i) => i);
  for (let r = 0; r < ROUNDS; r++) {
    const res = y.map((v, i) => v - pred[i]);
    pred = pred.slice();
    grow(all, res, pred, DEPTH);
    rounds.push(pred);
    rmse.push(err(pred));
  }
  return { rounds, rmse };
}
