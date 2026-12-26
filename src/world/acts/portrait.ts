import { tones } from "@/data/tones";
import { hash, lerp, mixPaint, paint, smooth } from "../floor";
import portrait from "../portrait.json";
import type { Act } from "../types";

const FACE = (portrait as string[]).map((h) => {
  const v = parseInt(h, 16);
  return { on: v ? 1 : 0, hex: `#${h.padStart(6, "0")}`, lum: (((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11) / 255 };
});

/** Forty by forty pixels of him. It opens as noise and settles, tile by tile, into the picture. */
export function hero(): Act {
  let settled = 0;
  return {
    id: "hero", bg: tones.hero.bg,
    tiles: (o, ix, iz, x, z, t) => {
      const f = FACE[iz * 40 + ix];
      const n = hash(ix, iz);
      const k = smooth(n * 0.75, n * 0.75 + 0.25, settled);
      const noisy = Math.hypot(x, z) < 19 ? 1 : 0;
      o.on = lerp(noisy, f.on, k);
      const wave = 0.1 * Math.sin(t * 0.9 + x * 0.25 + z * 0.2);
      o.h = lerp(hash(iz, ix) * 3.4, f.lum * 1.1 + wave, k);
      if (f.on) mixPaint(o, n > 0.5 ? "#aab1b5" : "#5d666c", f.hex, k);
      else paint(o, n > 0.5 ? "#c3c9cc" : "#949da2");
    },
    enter: { from: [0, 0], spread: 0.8, hop: 0 },
    shot: { look: [0, 0, 1.5], az: 0, el: 80, fit: [33, 40], wide: [0.735, 0.535, 0.5, 0.88], tall: [0.5, 0.33, 0.84, 0.48] },
    move(s, p) { s.az = lerp(-6, 8, p); s.el = lerp(80, 74, p); },
    update(f) { settled = f.still ? 1 : smooth(0.35, 1.5, f.intro); },
  };
}

/** The same picture, turning slowly while the text goes by. */
export function about(): Act {
  let phone = false;
  return {
  id: "about", bg: tones.about.bg,
  tiles: (o, ix, iz, x, z, t) => {
    const f = FACE[iz * 40 + ix];
    // On a phone the words need the whole screen.
    o.on = phone ? 0 : f.on;
    o.h = f.lum * 1.6 + 0.1 * Math.sin(t * 0.9 + x * 0.25 + z * 0.2);
    paint(o, f.hex);
  },
  enter: { from: [0, 20], spread: 1, hop: 0 },
  shot: { look: [0, 0, 1.5], az: 8, el: 74, fit: [33, 40], wide: [0.735, 0.535, 0.5, 0.88], tall: [0.5, 0.29, 0.8, 0.42] },
  move(s, p) { s.az = lerp(8, -20, p); s.el = lerp(74, 64, p); },
  update(f) { phone = f.portrait; },
  };
}
