import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { clamp01, lerp, smooth } from "./floor";

/**
 * The cast of Save the Rabbits!, posed the way the game poses them: no baked
 * clips, every gait is computed from the speed (ported from the game's
 * rabbit_view.gd / fox_view.gd / ranger_view.gd).
 * Models face +X, +Y is up, +Z is their right.
 */
class Rig {
  readonly root = new THREE.Group();
  protected bones: Record<string, THREE.Object3D> = {};
  protected rest: Record<string, THREE.Vector3> = {};
  protected time: number;
  protected phase = 0;
  speed = 0;
  readonly seed: number;

  constructor(source: THREE.Object3D, seed = 0) {
    this.seed = seed;
    this.time = seed * 3.1;
    const model = clone(source);
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        o.rotation.order = "YXZ"; // Godot's euler order
        this.bones[o.name] = o;
        this.rest[o.name] = o.position.clone();
      }
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    this.root.add(model);
  }
  protected rot(name: string, x: number, y: number, z: number) {
    this.bones[name]?.rotation.set(x, y, z);
  }
  protected lift(name: string, dy: number, dx = 0) {
    const b = this.bones[name];
    if (b) b.position.set(this.rest[name].x + dx, this.rest[name].y + dy, this.rest[name].z);
  }
}

export class Rabbit extends Rig {
  /** Sits up, ears straight. */
  alert = 0;
  /** Dangling (carried, thrown). */
  limp = 0;

  constructor(source: THREE.Object3D, seed = 0) {
    super(source, seed);
    // (the game's bandages for hurt rabbits: everyone is fine here)
    this.root.traverse((o) => {
      if (/^(Bandage|Wrap|Scratches)/.test(o.name)) o.visible = false;
    });
  }

  pose(dt: number, speed: number) {
    this.time += dt;
    this.speed = lerp(this.speed, clamp01(speed), 1 - Math.exp(-12 * dt));
    const s = this.speed;
    const t = this.time;
    if (s > 0.06) this.phase += dt * (1.8 + 2.6 * s);
    const w = smooth(0.03, 0.12, s);
    const u = this.phase % 1;
    let height = 0, pitch: number, hind: number, front: number, foot: number;
    if (u < 0.62) {
      const k = u / 0.62;
      height = Math.sin(Math.PI * k) * (0.1 + 0.32 * s);
      pitch = lerp(0.28, -0.3, k) * (0.4 + 0.6 * s);
      hind = lerp(-0.95, 0.55, k);
      foot = lerp(-0.6, 0.4, k);
      front = Math.sin(Math.PI * k) - 0.15;
    } else {
      const k = (u - 0.62) / 0.38;
      pitch = lerp(-0.3, 0.28, k) * 0.25 * (0.4 + 0.6 * s);
      hind = lerp(0.55, -0.95, k * k);
      foot = lerp(0.4, -0.6, k * k);
      front = lerp(-0.15, -0.35, k);
    }
    height *= w; pitch *= w; hind *= w; foot *= w; front *= w;
    const a = this.alert;
    const graze = (1 - w) * (1 - a) * (1 - this.limp) * smooth(-0.2, 0.4, Math.sin(t * 0.35 + this.seed));
    const neck = -0.55 * graze + 0.03 * Math.sin(t * 11) * graze - 0.35 * a;
    const yaw = 0.25 * Math.sin(t * 0.5 + this.seed * 2) * (1 - w) * (1 - graze);
    this.lift("body", height + 0.1 * a);
    this.rot("body", 0, 0, pitch + 0.6 * a);
    this.rot("neck", 0, yaw, neck);
    const flat = 0.35 + 0.75 * s * w - 0.3 * a + 0.6 * this.limp;
    for (const i of [0, 1]) {
      const side = i ? 1 : -1;
      const twitch = Math.max(0, Math.sin(t * (0.9 - 0.2 * i) + this.seed * 3)) ** 24 * 0.5;
      this.rot(`ear_${i}`, side * 0.18, 0, flat + twitch);
      this.rot(`eartip_${i}`, 0, 0, 0.3 * flat);
      this.rot(`haunch_${i}`, 0, 0, hind - 0.5 * a - 0.7 * this.limp);
      this.rot(`foot_${i}`, 0, 0, foot - hind - 0.4 * this.limp);
      this.rot(`front_${i}`, 0, 0, front - 0.25 * a);
      const blink = (t * 0.23 + this.seed) % 1;
      this.bones[`eye_${i}`]?.scale.set(1, blink < 0.03 ? 0.1 : 1, 1);
    }
  }

  /** The grip of a throw: paws up over the shoulder. */
  grip(k: number) {
    if (k <= 0) return;
    for (const i of [0, 1]) this.rot(`front_${i}`, 0, 0, lerp(-0.1, 1.9, k));
  }
}

const TROT = [0, 0.5, 0.5, 0];
const GALLOP = [0.5, 0.6, 0, 0.1];

export class Fox extends Rig {
  stalk = 0;
  /** Turns the head (radians). */
  look = 0;
  hurt = 0;

  pose(dt: number, speed: number) {
    this.time += dt;
    this.speed = lerp(this.speed, clamp01(speed), 1 - Math.exp(-10 * dt));
    this.hurt = Math.max(0, this.hurt - dt);
    const s = this.speed;
    const t = this.time;
    const w = smooth(0.02, 0.12, s);
    const run = smooth(0.45, 0.8, s);
    if (s > 0.02) this.phase += dt * (1.1 + 2.3 * s);
    const crouch = this.stalk * (1 - run);
    const bob = Math.sin(this.phase * Math.PI * 4) * 0.03 * w * (1 - run) + Math.sin(this.phase * Math.PI * 2) * 0.09 * run;
    this.lift("body", bob - 0.16 * crouch + 0.012 * Math.sin(t * 2.2) * (1 - w));
    this.rot("body", this.hurt * 0.6, 0, Math.cos(this.phase * Math.PI * 2) * 0.13 * run);
    const amp = lerp(0.42, 0.8, run) * w;
    for (let i = 0; i < 4; i++) {
      const u = (this.phase + lerp(TROT[i], GALLOP[i], run)) * Math.PI * 2;
      const fold = Math.max(0, Math.cos(u)) * w;
      this.rot(`upper_${i}`, 0, 0, Math.sin(u) * amp + 0.3 * crouch);
      this.rot(`lower_${i}`, 0, 0, (i < 2 ? -1 : 1) * fold * lerp(0.7, 1.1, run) - 0.5 * crouch);
    }
    this.rot("neck", 0, this.look + 0.3 * Math.sin(t * 0.6 + this.seed) * (1 - w), -0.32 * crouch - 0.12 * run + 0.05 * Math.sin(t * 1.3));
    this.rot("jaw", 0, 0, -0.12 * run - 0.4 * this.hurt);
    for (const i of [0, 1]) this.rot(`ear_${i}`, 0, 0, 0.1 + 0.35 * run + 0.6 * this.hurt);
    for (let i = 0; i < 3; i++) {
      this.rot(`tail_${i}`, 0, 0.28 * Math.sin(t * (1.6 + 5 * s) - i * 0.8), lerp(-0.42, 0.05, run) + 0.22 * i * (1 - run));
    }
    const blink = (t * 0.21 + this.seed) % 1;
    for (const i of [0, 1]) this.bones[`eye_${i}`]?.scale.set(1, blink < 0.03 ? 0.1 : 1 - 0.4 * crouch, 1);
  }

  /** Down on its haunches, watching. */
  sit() {
    this.lift("body", -0.12);
    this.rot("body", 0, 0, 0.5);
    for (const i of [0, 1]) {
      this.rot(`upper_${i}`, 0, 0, -0.5);
      this.rot(`lower_${i}`, 0, 0, 0);
      this.rot(`upper_${i + 2}`, 0, 0, 0.75);
      this.rot(`lower_${i + 2}`, 0, 0, -1.5);
    }
    this.rot("neck", 0, this.look + 0.12 * Math.sin(this.time * 0.6 + this.seed), -0.42);
  }
}
