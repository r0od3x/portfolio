import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/**
 * The floor: one 40 × 40 grid of tiles, one instanced mesh, for the whole site.
 * Every section is only another answer to "how high, what colour, is it there?"
 * for each tile; between two sections the answers are blended tile by tile, in a
 * wave that starts somewhere, and the tiles can flip over on the way.
 */
export const N = 40;
export const COUNT = N * N;
/** Underside of the floor (tile tops are at their own height above 0). */
export const BASE = -0.35;

export type Tile = { h: number; on: number; r: number; g: number; b: number };
export type TileFn = (tile: Tile, ix: number, iz: number, x: number, z: number, t: number, p: number) => void;

export type Enter = {
  /** Where the wave starts (world x, z). */
  from: [number, number];
  flip?: boolean;
  /** How high tiles jump on the way. */
  hop?: number;
  /** 0 = all together, 3 = a slow wave. */
  spread?: number;
};

const cache = new Map<string, THREE.Color>();
/** Sets a tile's colour from a hex string (converted once, then cached). */
export function paint(tile: Tile, hex: string, k = 1) {
  let c = cache.get(hex);
  if (!c) cache.set(hex, (c = new THREE.Color(hex)));
  tile.r = c.r * k;
  tile.g = c.g * k;
  tile.b = c.b * k;
}
export function mixPaint(tile: Tile, a: string, b: string, k: number) {
  paint(tile, a);
  const { r, g, b: bl } = tile;
  paint(tile, b);
  tile.r = r + (tile.r - r) * k;
  tile.g = g + (tile.g - g) * k;
  tile.b = bl + (tile.b - bl) * k;
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, v: number) => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/** Cheap, stable per-tile randomness. */
export const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export class Floor {
  readonly mesh: THREE.InstancedMesh;
  /** Extra height per tile, written by whoever wants to push the floor around (holes, shockwaves). */
  readonly push = new Float32Array(COUNT);
  /** Current top height per tile, for things that stand on it. */
  readonly top = new Float32Array(COUNT);
  /** Pointer on the floor plane, or null. */
  pointer: THREE.Vector3 | null = null;
  private lift = new Float32Array(COUNT);
  private a: Tile = { h: 0, on: 0, r: 0, g: 0, b: 0 };
  private b: Tile = { h: 0, on: 0, r: 0, g: 0, b: 0 };

  constructor() {
    const geo = new RoundedBoxGeometry(1, 1, 1, 1, 0.045);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0 });
    this.mesh = new THREE.InstancedMesh(geo, mat, COUNT);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Height of the floor under a world point. */
  heightAt(x: number, z: number) {
    const ix = Math.floor(x + N / 2);
    const iz = Math.floor(z + N / 2);
    return ix < 0 || iz < 0 || ix >= N || iz >= N ? 0 : this.top[iz * N + ix];
  }

  update(from: TileFn, to: TileFn, enter: Enter, q: number, t: number, pFrom: number, pTo: number, dt: number) {
    const { a, b, mesh } = this;
    const m = mesh.instanceMatrix.array as Float32Array;
    const col = mesh.instanceColor!.array as Float32Array;
    const spread = enter.spread ?? 1.2;
    const reach = 26;
    const ease = 1 - Math.exp(-9 * dt);
    for (let i = 0; i < COUNT; i++) {
      const ix = i % N;
      const iz = (i / N) | 0;
      const x = ix - N / 2 + 0.5;
      const z = iz - N / 2 + 0.5;
      let w = 1;
      if (q < 1) {
        const d = Math.hypot(x - enter.from[0], z - enter.from[1]) / reach;
        w = clamp01(q * (1 + spread) - Math.min(d, 1) * spread);
        w = w * w * (3 - 2 * w);
      }
      let angle = 0;
      let hop = 0;
      if (w > 0) {
        b.h = 0; b.on = 1;
        to(b, ix, iz, x, z, t, pTo);
      }
      if (w < 1) {
        a.h = 0; a.on = 1;
        from(a, ix, iz, x, z, t, pFrom);
      }
      const s = w >= 1 ? b : a;
      let { h, on, r, g, b: bl } = s;
      if (w > 0 && w < 1) {
        h = lerp(a.h, b.h, w);
        on = lerp(a.on, b.on, w);
        hop = (enter.hop ?? 0.6) * Math.sin(Math.PI * w);
        const both = a.on > 0.5 && b.on > 0.5;
        if (enter.flip && both && h < 1.4) {
          angle = Math.PI * w;
          if (w >= 0.5) ({ r, g, b: bl } = b);
        } else if (a.on < 0.02) ({ r, g, b: bl } = b);
        else if (b.on >= 0.02) {
          r = lerp(a.r, b.r, w); g = lerp(a.g, b.g, w); bl = lerp(a.b, b.b, w);
        }
      }
      // The floor leans up a little towards the pointer.
      let want = 0;
      if (this.pointer && on > 0.5) {
        const d2 = (x - this.pointer.x) ** 2 + (z - this.pointer.z) ** 2;
        if (d2 < 9) want = 0.22 * Math.exp(-d2 * 0.55);
      }
      this.lift[i] += (want - this.lift[i]) * ease;
      const tall = h - BASE;
      const y = h - tall / 2 + hop + this.push[i] + this.lift[i];
      const c = Math.cos(angle);
      const sn = Math.sin(angle);
      const wide = on * 0.972;
      const o = i * 16;
      m[o] = wide; m[o + 1] = 0; m[o + 2] = 0;
      m[o + 4] = 0; m[o + 5] = tall * c * (on < 0.01 ? 0 : 1); m[o + 6] = tall * sn;
      m[o + 8] = 0; m[o + 9] = -wide * sn; m[o + 10] = wide * c;
      m[o + 12] = x; m[o + 13] = on < 0.01 ? -50 : y; m[o + 14] = z; m[o + 15] = 1;
      this.top[i] = h + hop + this.push[i] + this.lift[i];
      col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = bl;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }
}
