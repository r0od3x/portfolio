import { tones } from "@/data/tones";
import { record } from "@/data/content";
import { clamp01, lerp, mixPaint, paint, smooth } from "../floor";
import type { Act } from "../types";

const SMALL: Record<string, string> = {
  "2": "111001111100111", "4": "101101111001001", "5": "111100111001111", "6": "111100111101111", "7": "111001001001001",
};
const STEP = 40 / record.length;
const rise = (i: number) => 0.4 + i * 1.5;

/** One step per stage, its year raised in tiles. The one being read turns dark. */
export function steps(): Act {
  let at = 0;
  return {
    id: "record", bg: tones.record.bg,
    tiles: (o, ix, iz, _x, z) => {
      const i = Math.floor(ix / STEP);
      // Steps already read sink away, which also keeps the text clear.
      const gone = clamp01((at - i - 0.15) * 1.6);
      o.on = Math.abs(z) < 5 && gone < 1 ? 1 - gone * 0.6 : 0;
      if (!o.on) return;
      const near = clamp01(1.15 - Math.abs(at - i));
      o.h = rise(i) * (1 - gone) - gone * 0.3;
      mixPaint(o, "#c5cbce", "#20262b", near);
      // Two digits, three tiles wide, with a tile of margin and one between them.
      const col = (ix % STEP) - 1, row = iz - 18, c = col % 4;
      if (col >= 0 && c < 3 && row >= 0 && row < 5 && SMALL[record[i].year[col >> 2]][row * 3 + c] === "1") {
        o.h += 0.45 * (1 - gone);
        mixPaint(o, "#8d979d", "#f5a524", near);
      }
    },
    enter: { from: [-20, 0], spread: 2, hop: 0.6 },
    shot: { look: [0, 2, 0], az: -20, el: 42, fit: [17, 13], wide: [0.71, 0.52, 0.52, 0.8], tall: [0.5, 0.27, 0.98, 0.4] },
    move(s, p) {
      const k = clamp01(p) * (record.length - 1);
      s.look = [-20 + STEP / 2 + k * STEP, rise(k), 0];
      s.az = lerp(-26, 14, p);
    },
    update(f, p) {
      const want = Math.round(clamp01(p) * (record.length - 1));
      at = f.still ? want : lerp(at, want, 1 - Math.exp(-7 * f.dt));
    },
  };
}

const BIG: Record<string, string> = {
  "2": "111100011111100010001111", "0": "111110011001100110011111", "7": "111100010001000100010001",
};

/** The year he's free, written on the floor. */
export function year(): Act {
  let want = 0;
  let up = 0;
  let here = 0;
  return {
    id: "contact", bg: tones.contact.bg,
    tiles: (o, ix, iz, x, z, t) => {
      // It assembles once the words above it have settled.
      const k = smooth(0, 0.35, here * 1.35 - (ix / 40) * 1);
      o.on = Math.abs(z) < 9 ? k : 0;
      if (!o.on) return;
      o.h = 0.12 * Math.sin(x * 0.35 + t * 0.8) * Math.cos(z * 0.4 - t * 0.5);
      paint(o, "#2b3238");
      o.h -= (1 - k) * 2;
      const c = ix - 1, r = iz - 14;
      const d = Math.floor(c / 10), cc = (c - d * 10) >> 1;
      if (c < 0 || d > 3 || cc > 3 || r < 0 || r > 11 || BIG["2027"[d]][(r >> 1) * 4 + cc] !== "1") return;
      o.h += 1.3 + up * (1.2 + 0.7 * Math.sin(t * 3 - ix * 0.3));
      mixPaint(o, "#dfe4e6", "#f5a524", up);
    },
    enter: { from: [0, 0], spread: 0, hop: 0 },
    shot: { look: [0, 0.5, 0], az: 0, el: 46, fit: [42, 16], wide: [0.5, 0.74, 0.86, 0.46], tall: [0.5, 0.74, 0.96, 0.3] },
    move(s, p, f) { s.az = f.still ? 0 : Math.sin(f.t * 0.2) * 7; s.el = lerp(62, 44, p); },
    update(f, _p, q) { here = f.still ? 1 : smooth(0.86, 1, q); up = lerp(up, want, 1 - Math.exp(-6 * f.dt)); },
    api: { raise(on?: boolean) { want = on ? 1 : 0; } } as Act["api"],
  };
}
