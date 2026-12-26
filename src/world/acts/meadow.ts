import * as THREE from "three";
import { FOX } from "@/evolab/agents/species";
import { createArenaSim } from "@/evolab/evolution/arena";
import type { Simulation } from "@/evolab/sim/simulation";
import { clamp01, hash, lerp, mixPaint, smooth } from "../floor";
import { Fox, Rabbit } from "../rigs";
import type { Act, Ctx } from "../types";
import { GENERATIONS } from "./generations";

const SIZE = 32;
const FOXES = 3;
const RABBITS = 9;
const GENES = 420;

type Brains = { elites: { g: number; fox: string; rabbit: string }[]; curve: number[] };
const decode = (b64: string) => {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  const all = new Float32Array(bytes.buffer);
  return (n: number) => Array.from({ length: n }, (_, i) => all.slice((i % 4) * GENES, (i % 4) * GENES + GENES));
};

/** Ground: soft bumps, from two sines (cheap, and always the same). */
const bump = (x: number, z: number) => 0.32 * (0.5 + 0.5 * Math.sin(x * 0.33 + 1) * Math.cos(z * 0.29)) ** 1.5;

/**
 * Save the Rabbits!: EvoLab's own simulation, unchanged, running live. The
 * foxes are steered by the networks its genetic algorithm evolved; the slider
 * picks which generation's weights they get.
 */
export function meadow(ctx: Ctx): Act {
  const group = new THREE.Group();
  const { assets, floor } = ctx;
  let brains: Brains | null = null;
  let sim: Simulation | null = null;
  let gen = GENERATIONS.length - 1;
  let seed = 6;
  /** With reduced motion the hunt waits until someone touches it. */
  let asked = false;
  let clock = 0;
  let ticks = 0;
  let caught = 0;
  let saved = 0;
  let scareFor = 0;
  let built = false;
  const rabbits: Rabbit[] = [];
  const foxes: Fox[] = [];
  const last = new Float32Array((FOXES + RABBITS) * 3);
  const now = new Float32Array((FOXES + RABBITS) * 3);
  const grown = new Float32Array(FOXES + RABBITS).fill(1);
  const scenery = new THREE.Group();
  const stones = new THREE.Group();
  group.add(scenery, stones);
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34), new THREE.MeshStandardMaterial({ color: "#7d7f86", roughness: 0.9, flatShading: true }));
  rock.castShadow = true;
  rock.visible = false;
  group.add(rock);
  const shot = { k: 1, from: new THREE.Vector3(), to: new THREE.Vector3() };

  void fetch("/evolab/brains.json").then((r) => r.json()).then((b: Brains) => { brains = b; ctx.emit("curve", b.curve); })
    .catch((e) => console.warn("No brains, no foxes:", e));

  const read = (into: Float32Array) => {
    const a = sim!.agents;
    for (let i = 0; i < FOXES + RABBITS; i++) {
      into[i * 3] = a.posX[i] - SIZE / 2;
      into[i * 3 + 1] = a.posY[i] - SIZE / 2;
      into[i * 3 + 2] = a.heading[i];
    }
  };
  const start = () => {
    if (!brains) return;
    const e = brains.elites[gen];
    const prey = brains.elites[brains.elites.length - 1];
    sim = createArenaSim({
      seed, size: SIZE, seconds: 3600, respawnPrey: true, foxEnergy: 0.35,
      rabbits: decode(prey.rabbit)(RABBITS), foxes: decode(e.fox)(FOXES),
      terrain: { walls: 1, rockClusters: 1, boulders: 2, tallGrassPatches: 2 },
    });
    ticks = 0; caught = 0; clock = 0;
    read(now);
    last.set(now);
    stones.clear();
    if (assets.nature) for (const o of sim.world.obstacles) {
      const m = assets.nature.getObjectByName(hash(o.x, o.y) > 0.5 ? "Rock_Medium_1" : "Rock_Medium_3");
      if (!m) continue;
      const g = new THREE.Group();
      g.add(m.clone());
      g.scale.setScalar(o.r / 1.15);
      const x = o.x - SIZE / 2, z = o.y - SIZE / 2;
      g.position.set(x, bump(x, z) - 0.05, z);
      g.rotation.y = hash(o.y, o.x) * 6;
      stones.add(g);
    }
    ctx.emit("hunt", { gen: e.g, caught, seconds: 0, saved });
  };

  const plant = (name: string, spots: { x: number; z: number; s: number }[], cast = true) => {
    const src = assets.nature.getObjectByName(name) as THREE.Mesh | undefined;
    if (!src) return;
    src.updateMatrix();
    const im = new THREE.InstancedMesh(src.geometry, src.material, spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    spots.forEach((p, i) => {
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, hash(p.x, p.z) * 6.28);
      m.compose(new THREE.Vector3(p.x, bump(p.x, p.z) - 0.04, p.z), q, new THREE.Vector3().setScalar(p.s)).multiply(src.matrix);
      im.setMatrixAt(i, m);
    });
    im.castShadow = cast;
    im.receiveShadow = true;
    im.frustumCulled = false;
    scenery.add(im);
  };
  const build = () => {
    built = true;
    const trees = ["Pine_1", "Pine_2", "Common_Tree_3", "Blossom_Tree_1", "Birch_Tree_1"];
    const edge: { x: number; z: number; s: number }[][] = trees.map(() => []);
    for (let i = 0; i < 92; i++) {
      const a = (i / 92) * Math.PI * 2;
      const d = 17.4 + hash(i, 1) * 2.1;
      const k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const x = Math.cos(a) * d * k, z = Math.sin(a) * d * k;
      if (Math.abs(x) > 19.6 || Math.abs(z) > 19.6 || z > 14 || (x < -15 && z > -15)) continue; // open towards the camera and the text
      edge[Math.floor(hash(i, 7) * 4.99)].push({ x, z, s: 0.42 + hash(i, 3) * 0.3 });
    }
    trees.forEach((n, i) => plant(n, edge[i]));
    const scatter = (n: number, salt: number, s: number, lim = 18.5) => Array.from({ length: n }, (_, i) => ({ x: (hash(i, salt) - 0.5) * 2 * lim, z: (hash(i, salt + 1) - 0.5) * 2 * lim, s: s * (0.7 + hash(i, salt + 2) * 0.6) }));
    plant("Grass_Common_Tall", scatter(230, 11, 0.62), false);
    plant("Grass_Common_Short", scatter(200, 21, 0.75), false);
    plant("Flower_3_Group", scatter(42, 31, 0.42), false);
    plant("Flower_4_Group", scatter(30, 41, 0.4), false);
    plant("Bush_Common_Flowers", scatter(12, 51, 0.7, 19).filter((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) > 15));
    for (let i = 0; i < RABBITS; i++) { const r = new Rabbit(assets.rabbit, i + 1); rabbits.push(r); group.add(r.root); }
    for (let i = 0; i < FOXES; i++) { const x = new Fox(assets.fox, i + 1); foxes.push(x); group.add(x.root); }
  };
  const hit = new THREE.Vector3();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  return {
    id: "rabbits", bg: "#a9dcef", group,
    tiles: (o, ix, iz, x, z) => {
      const d = Math.max(Math.abs(x), Math.abs(z));
      o.on = d < 18 || x > 0 || z < -16 ? (x < -17 ? 0 : 1) : 0;
      o.h = bump(x, z) + (d > 16 ? 0.25 + hash(ix, iz) * 0.35 : 0);
      const n = hash(ix, iz);
      mixPaint(o, d > 16 ? "#4d8a3c" : "#7fae3f", d > 16 ? "#3d7338" : "#98bf4b", n);
    },
    enter: { from: [0, 0], spread: 2, hop: -5 },
    shot: { look: [1, 0.4, -1], az: 0, el: 42, fit: [36, 25], wide: [0.735, 0.5, 0.6, 0.94], tall: [0.5, 0.2, 1.25, 0.42] },
    move(s, p) { s.az = lerp(-14, 4, p); s.el = lerp(50, 38, p); },
    update(f, _p, q, out) {
      if (!assets.nature || !assets.rabbit || !assets.fox) return;
      if (!built) build();
      if (!sim) start();
      const grow = smooth(0.8, 1, q) * (1 - smooth(0.15, 0.7, out));
      scenery.scale.set(1, Math.max(0.001, grow), 1);
      stones.scale.set(1, Math.max(0.001, grow), 1);
      scenery.visible = stones.visible = grow > 0.01;
      if (!sim) return;
      const live = q > 0.6 && out < 0.5 && (!f.still || asked);
      if (live) {
        scareFor -= f.dt;
        if (scareFor <= 0) sim.scare.active = false;
        clock += Math.min(f.dt, 0.1) * 30;
        while (clock >= 1) {
          clock--;
          last.set(now);
          sim.step();
          read(now);
          if (++ticks % 30 === 0) ctx.emit("hunt", { gen: GENERATIONS[gen], caught, seconds: ticks / 30, saved });
          if (sim.caught > caught) {
            caught = sim.caught;
            ctx.play("squeak", 0.25);
            ctx.emit("hunt", { gen: GENERATIONS[gen], caught, seconds: ticks / 30, saved });
          }
        }
      }
      const a = sim.agents;
      for (let i = 0; i < RABBITS + FOXES; i++) {
        const o = i * 3;
        const jump = Math.hypot(now[o] - last[o], now[o + 1] - last[o + 1]) > 2;
        if (jump) { grown[i] = 0; last[o] = now[o]; last[o + 1] = now[o + 1]; }
        grown[i] = Math.min(1, grown[i] + f.dt * 2);
        const x = lerp(last[o], now[o], clock), z = lerp(last[o + 1], now[o + 1], clock);
        let turn = now[o + 2] - last[o + 2];
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        const rig = i < RABBITS ? rabbits[i] : foxes[i - RABBITS];
        const v = live ? Math.hypot(a.velX[i], a.velY[i]) / a.maxSpeed[i] : 0;
        if (rig instanceof Rabbit) rig.alert = a.trackId[i] >= 0 && v < 0.15 ? 1 : 0;
        else rig.stalk = a.trackId[i] >= 0 && v < 0.5 ? 1 : 0;
        rig.pose(f.dt, v);
        rig.root.position.set(x, floor.heightAt(x, z), z);
        rig.root.rotation.y = -(last[o + 2] + turn * clock);
        rig.root.scale.setScalar(Math.max(0.0001, (i < RABBITS ? 1.55 : 1.5) * grow * smooth(0, 1, grown[i])));
      }
      if (shot.k < 1) {
        shot.k = Math.min(1, shot.k + f.dt * 2.4);
        rock.visible = shot.k < 1;
        rock.position.lerpVectors(shot.from, shot.to, shot.k);
        rock.position.y += Math.sin(Math.PI * shot.k) * 5;
        rock.rotation.x += f.dt * 9;
        if (shot.k >= 1) {
          ctx.play("thud", 0.6);
          sim.scare.x = shot.to.x + SIZE / 2;
          sim.scare.y = shot.to.z + SIZE / 2;
          sim.scare.active = true;
          scareFor = 1.6;
          let near = false;
          for (let i = RABBITS; i < RABBITS + FOXES; i++) {
            if (a.species[i] !== FOX || Math.hypot(now[i * 3] - shot.to.x, now[i * 3 + 1] - shot.to.z) > 2.4) continue;
            near = true;
            foxes[i - RABBITS].hurt = 0.6;
          }
          if (near) {
            saved++;
            ctx.play("yelp", 0.6);
            if (saved === 1) ctx.emit("shout", "Bonk");
            ctx.emit("hunt", { gen: GENERATIONS[gen], caught, seconds: ticks / 30, saved });
          }
        }
      }
    },
    click(ray) {
      if (!sim || !ray.ray.intersectPlane(ground, hit) || Math.max(Math.abs(hit.x), Math.abs(hit.z)) > 17) return false;
      asked = true;
      shot.from.set(0, 3, 20);
      shot.to.copy(hit);
      shot.k = 0;
      ctx.play("throw", 0.5);
      return true;
    },
    api: {
      generation(i?: number) { asked = true; gen = clamp01(i! / (GENERATIONS.length - 1)) * (GENERATIONS.length - 1) | 0; start(); },
      again() { seed++; start(); },
    } as Act["api"],
  };
}
