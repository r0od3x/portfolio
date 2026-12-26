import * as THREE from "three";
import { gsap } from "gsap";
import { clamp01, hash, lerp, N, paint, smooth } from "../floor";
import type { PieceName } from "../assets";
import type { Act, Ctx } from "../types";

const BACK: PieceName[] = ["rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook"];
const S = 2.35;
type Piece = { g: THREE.Group; kind: PieceName; white: boolean; f: number; r: number; dead: boolean; busy: boolean };

/** Totally Normal Chess, with the game's own pieces and card props. */
export function chess(ctx: Ctx): Act {
  const group = new THREE.Group();
  const { assets, floor } = ctx;
  const ivory = new THREE.MeshStandardMaterial({ color: "#f6ecd2", roughness: 0.38 });
  const onyx = new THREE.MeshStandardMaterial({ color: "#23252c", roughness: 0.28 });
  const gold = new THREE.MeshStandardMaterial({ color: "#e0a93c", roughness: 0.25, metalness: 0.85 });
  let pieces: Piece[] = [];
  /** This board's own holes and shockwaves, handed to the floor only while the board is on it. */
  const push = new Float32Array(N * N);
  let ready = false;
  const wx = (f: number) => f - 3.5;
  const wz = (r: number) => 3.5 - r;
  const tile = (f: number, r: number) => (N / 2 - 4 + (7 - r)) * N + (N / 2 - 4 + f);

  const mesh = (kind: PieceName, white: boolean) => {
    const o = assets[`piece_${kind}`].clone(true);
    o.scale.multiplyScalar(S);
    o.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.isMesh) m.material = (m.material as THREE.Material).name === "gold" ? gold : white ? ivory : onyx;
    });
    if (!white) o.rotation.y = Math.PI;
    return o;
  };
  const prop = (name: string, scale: number) => {
    const o = assets[`prop_${name}`].clone(true);
    o.scale.multiplyScalar(scale);
    const g = new THREE.Group();
    g.add(o);
    group.add(g);
    return g;
  };
  const add = (kind: PieceName, white: boolean, f: number, r: number) => {
    const g = new THREE.Group();
    g.add(mesh(kind, white));
    g.position.set(wx(f), 0, wz(r));
    group.add(g);
    pieces.push({ g, kind, white, f, r, dead: false, busy: false });
  };
  const setUp = () => {
    for (const p of pieces) { gsap.killTweensOf(p.g.position); gsap.killTweensOf(p.g.rotation); group.remove(p.g); }
    pieces = [];
    push.fill(0);
    for (let f = 0; f < 8; f++) {
      add(BACK[f], true, f, 0); add("pawn", true, f, 1);
      add("pawn", false, f, 6); add(BACK[f], false, f, 7);
    }
    // A few moves in: more interesting than a starting row.
    const move = (f: number, r: number, f2: number, r2: number) => {
      const p = pieces.find((q) => q.f === f && q.r === r)!;
      p.f = f2; p.r = r2; p.g.position.set(wx(f2), 0, wz(r2));
    };
    move(4, 1, 4, 3); move(4, 6, 4, 4); move(6, 0, 5, 2); move(1, 7, 2, 5); move(5, 0, 2, 3); move(5, 7, 2, 4);
    ready = true;
  };

  const pick = (ok: (p: Piece) => boolean) => {
    const l = pieces.filter((p) => !p.dead && !p.busy && ok(p));
    return l[Math.floor(Math.random() * l.length)];
  };
  const thump = (x: number, z: number, amp = 0.5) => {
    const k = { r: 0 };
    gsap.to(k, {
      r: 1, duration: 0.9, ease: "power1.out",
      onUpdate() {
        for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
          if (holes.has(tile(f, r))) continue;
          const d = Math.hypot(wx(f) - x, wz(r) - z);
          push[tile(f, r)] = amp * Math.exp(-((d - k.r * 9) ** 2) * 0.9) * (1 - k.r);
        }
      },
    });
  };
  const holes = new Set<number>();
  const kill = (p: Piece, from: THREE.Vector3, power = 1) => {
    p.dead = true;
    const a = Math.atan2(p.g.position.z - from.z, p.g.position.x - from.x) + (Math.random() - 0.5);
    gsap.to(p.g.position, { x: `+=${Math.cos(a) * 9 * power}`, z: `+=${Math.sin(a) * 9 * power}`, duration: 1.5, ease: "none" });
    gsap.to(p.g.position, { y: 4.5 * power, duration: 0.55, ease: "power2.out" });
    gsap.to(p.g.position, { y: -14, duration: 0.95, delay: 0.55, ease: "power2.in", onComplete: () => { p.g.visible = false; } });
    gsap.to(p.g.rotation, { x: 7, z: 5, duration: 1.5, ease: "none" });
  };
  const flash = new THREE.PointLight("#ffb347", 0, 14);
  ctx.scene.add(flash); // Not in the group: a light that comes and goes makes every material recompile.

  const cards: Record<string, () => void> = {
    bomb() {
      const p = pick((q) => !q.white && q.kind !== "king");
      if (!p) return;
      p.busy = true;
      const b = prop("bomb", 3);
      const at = p.g.position;
      b.position.set(at.x + 0.05, 8, at.z + 0.45);
      gsap.timeline()
        .to(b.position, { y: 0.02, duration: 0.5, ease: "power2.in" })
        .call(() => { ctx.play("wood", 0.7); thump(at.x, at.z, 0.18); })
        .to(b.scale, { x: 1.25, y: 1.25, z: 1.25, duration: 0.14, yoyo: true, repeat: 7, ease: "sine.inOut" })
        .call(() => {
          ctx.play("boom", 0.8);
          group.remove(b);
          flash.position.set(at.x, 1.4, at.z);
          gsap.fromTo(flash, { intensity: 220 }, { intensity: 0, duration: 0.7 });
          thump(at.x, at.z, 1.1);
          ctx.emit("shake", 1);
          kill(p, new THREE.Vector3(at.x + 0.4, 0, at.z + 0.6), 1.1);
        });
    },
    beam_me_up() {
      const p = pick((q) => q.white && (q.kind === "knight" || q.kind === "bishop" || q.kind === "rook"));
      if (!p) return;
      p.busy = true;
      const u = prop("beam_me_up", 7);
      const at = p.g.position;
      const cone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.75, 4.6, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: "#8fd8ff", transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
      );
      cone.position.set(at.x, 2.4, at.z);
      group.add(cone);
      u.position.set(at.x - 14, 9, at.z - 8);
      gsap.timeline()
        .to(u.position, { x: at.x, y: 4.6, z: at.z, duration: 0.9, ease: "back.out(1.2)" })
        .to(cone.material, { opacity: 0.42, duration: 0.2 })
        .call(() => ctx.play("chime", 0.6))
        .to(at, { y: 4.3, duration: 1.1, ease: "power1.in" }, "<")
        .to(p.g.rotation, { y: 9, duration: 1.1, ease: "power1.in" }, "<")
        .to(p.g.scale, { x: 0.15, y: 0.15, z: 0.15, duration: 0.5, ease: "power2.in" }, "-=0.45")
        .to(cone.material, { opacity: 0, duration: 0.15 })
        .call(() => { p.dead = true; p.g.visible = false; })
        .to(u.position, { x: "+=16", y: 12, z: "-=10", duration: 0.7, ease: "power2.in" })
        .call(() => { group.remove(u, cone); });
      gsap.to(u.rotation, { y: 22, duration: 3.4, ease: "none" });
    },
    falling_hazard() {
      const free = [...Array(64).keys()].map((i) => [i % 8, (i / 8) | 0]).filter(([f, r]) => r > 1 && r < 6 && !holes.has(tile(f, r)) && !pieces.some((p) => !p.dead && p.f === f && p.r === r));
      const s = free[Math.floor(Math.random() * free.length)];
      const p = s && pick((q) => q.kind !== "king" && Math.abs(q.f - s[0]) < 3);
      if (!s || !p) return;
      p.busy = true;
      const i = tile(s[0], s[1]);
      const x = wx(s[0]), z = wz(s[1]);
      p.f = -1;
      gsap.timeline()
        .to(p.g.position, { x, z, duration: 0.5, ease: "power2.inOut" })
        .to(p.g.position, { y: 0.7, duration: 0.25, yoyo: true, repeat: 1, ease: "power2.out" }, "<")
        .call(() => { ctx.play("wood", 0.8); holes.add(i); })
        .to(p.g.rotation, { z: 0.09, duration: 0.07, yoyo: true, repeat: 5 })
        .call(() => ctx.play("fall", 0.7))
        .to(push, { [i]: -16, duration: 1.1, ease: "power2.in" })
        .to(p.g.position, { y: -16, duration: 1.1, ease: "power2.in" }, "<")
        .to(p.g.rotation, { x: 2, z: 1.4, duration: 1.1 }, "<")
        .call(() => { p.dead = true; p.g.visible = false; });
    },
    identity_crisis() {
      const p = pick((q) => q.white && q.kind !== "king");
      if (!p) return;
      p.busy = true;
      const mask = prop("identity_crisis", 5);
      mask.position.set(p.g.position.x, 2.4, p.g.position.z);
      gsap.fromTo(mask.scale, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1, duration: 0.4, ease: "back.out(2)" });
      gsap.to(mask.rotation, { y: Math.PI * 4, duration: 2.1, ease: "none" });
      const kinds: PieceName[] = ["queen", "knight", "rook", "pawn", "bishop"];
      const tl = gsap.timeline({ delay: 0.3, onComplete: () => { p.busy = false; group.remove(mask); } });
      kinds.forEach((k) => {
        tl.to(p.g.scale, { x: 0.05, z: 0.05, y: 1.35, duration: 0.13, ease: "power2.in" })
          .call(() => { p.kind = k; p.g.clear(); p.g.add(mesh(k, true)); ctx.play("pop", 0.5); })
          .to(p.g.scale, { x: 1, y: 1, z: 1, duration: 0.2, ease: "back.out(3)" });
      });
    },
    final_verdict() {
      const p = pick((q) => !q.white && q.kind !== "king");
      if (!p) return;
      p.busy = true;
      const g = prop("final_verdict", 7.5);
      const at = p.g.position;
      g.position.set(at.x, 1.6, at.z + 2.1);
      g.rotation.x = 1.5;
      gsap.timeline()
        .from(g.scale, { x: 0, y: 0, z: 0, duration: 0.35, ease: "back.out(2)" })
        .to(g.rotation, { x: 1.9, duration: 0.3 })
        .to(g.rotation, { x: 0.12, duration: 0.14, ease: "power3.in" })
        .call(() => { ctx.play("verdict", 0.9); thump(at.x, at.z, 0.7); ctx.emit("shake", 0.6); ctx.emit("shout", "Guilty"); })
        .to(p.g.scale, { y: 0.22, x: 1.4, z: 1.4, duration: 0.1 }, "<")
        .to(g.scale, { x: 0, y: 0, z: 0, duration: 0.3, delay: 0.5 })
        .to(p.g.scale, { y: 1, x: 1, z: 1, duration: 0.9, ease: "elastic.out(1.1, 0.4)" })
        .call(() => { p.busy = false; group.remove(g); });
    },
  };

  return {
    id: "chess", bg: "#15130f", group,
    tiles: (o, ix, iz, x, z) => {
      const d = Math.max(Math.abs(x), Math.abs(z));
      o.on = d < 5 ? 1 : 0;
      if (d < 4) paint(o, (ix + iz) % 2 ? "#3a3530" : "#f3e7c8");
      else { paint(o, "#6d4a26"); o.h = 0.14; }
    },
    enter: { from: [0, 6], flip: true, spread: 1.6, hop: 2.2 },
    shot: { look: [0, 0.2, 0], az: -30, el: 34, fit: [13.5, 10.5], wide: [0.69, 0.42, 0.6, 0.7], tall: [0.5, 0.215, 0.9, 0.29] },
    move(s, p, f) { s.az = lerp(-42, 38, p) + Math.sin(f.t * 0.2) * 3; s.el = lerp(24, 42, smooth(0, 0.6, p)); },
    update(_f, _p, q, out) {
      if (BACK.some((k) => !assets[`piece_${k}`]) || !assets.piece_pawn) return;
      if (!ready) setUp();
      const here = smooth(0.7, 1, q) * (1 - smooth(0, 0.3, out));
      for (let i = 0; i < push.length; i++) if (push[i]) floor.push[i] = push[i] * here;
      for (const [i, p] of pieces.entries()) {
        if (p.dead) continue;
        const h = hash(i, 5);
        // They rain in, and fall away with the board.
        const a = clamp01((q - 0.45 - h * 0.25) / 0.3);
        const d = Math.hypot(p.g.position.x, p.g.position.z) / 6;
        const fall = clamp01((out * 1.9 - d * 0.55 - h * 0.15) / 0.8);
        if (!p.busy) {
          p.g.position.y = (1 - a * a) * 16 + floor.heightAt(p.g.position.x, p.g.position.z) * (fall > 0 ? 0 : a) - fall * fall * 24;
          p.g.rotation.x = fall * (h - 0.5) * 5;
        }
        p.g.visible = a > 0 && fall < 1;
      }
    },
    api: {
      play(name?: string) {
        if (!ready || !assets[`prop_${name}`]) return;
        ctx.play("card", 0.5);
        cards[name!]?.();
        if (pieces.filter((p) => !p.dead).length < 14) setTimeout(() => { holes.clear(); setUp(); }, 3500);
      },
      reset() { holes.clear(); setUp(); ctx.play("wood", 0.7); },
    } as Act["api"],
  };
}
