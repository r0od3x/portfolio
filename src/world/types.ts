import type * as THREE from "three";
import type { Assets } from "./assets";
import type { Enter, Floor, TileFn } from "./floor";

/** Part of the screen a shot is framed in, as fractions: centre x, centre y, width, height. */
export type Area = [number, number, number, number];

export type Shot = {
  look: [number, number, number];
  /** Around the vertical axis, degrees; 0 looks along −Z. */
  az: number;
  /** Above the floor, degrees; 90 looks straight down. */
  el: number;
  /** World units (width, height) that must fit in the area. */
  fit: [number, number];
  wide: Area;
  /** Same, on a portrait screen. */
  tall: Area;
};

export type Frame = {
  t: number;
  dt: number;
  /** Which act we're in, as a fraction: 2.3 = 30% of the way from act 2 to act 3. */
  pos: number;
  portrait: boolean;
  still: boolean;
  /** Opening move, 0 → 1. */
  intro: number;
};

export type Ctx = {
  scene: THREE.Scene;
  floor: Floor;
  assets: Assets;
  emit: (name: string, data?: unknown) => void;
  play: (sound: string, volume?: number) => void;
};

export type Act = {
  id: string;
  /** Page colour behind the 3D. */
  bg: string;
  tiles: TileFn;
  enter: Enter;
  shot: Shot;
  /** Changes the shot with the scroll through the act. */
  move?: (shot: Shot, p: number, f: Frame) => void;
  group?: THREE.Group;
  /** p: scroll through the act; q: how far it has arrived; out: how far the next one has. */
  update?: (f: Frame, p: number, q: number, out: number) => void;
  click?: (ray: THREE.Raycaster) => boolean;
  /** Called by the page (buttons, sliders). */
  api?: Record<string, (arg?: never) => void>;
};
