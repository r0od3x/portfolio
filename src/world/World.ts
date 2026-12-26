import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MODELS, loadModels, type Assets } from "./assets";
import { BASE, clamp01, Floor, lerp, type TileFn } from "./floor";
import { chess } from "./acts/chess";
import { meadow } from "./acts/meadow";
import { about, hero } from "./acts/portrait";
import { steps, year } from "./acts/record";
import { boosted, clear, clinic, plate, racks } from "./acts/work";
import { playSound } from "./sound";
import type { Act, Area, Ctx, Frame, Shot } from "./types";

type Listener = (data: unknown) => void;
type Mark = { top: number; height: number };

const FOV = 26;
const nothing: TileFn = (o) => { o.on = 0; };

/**
 * Runs the 3D side of the page. The page is a list of sections marked
 * `data-act`; each has an act here with the same name. Scrolling from one
 * section to the next blends their floors, their shots and their page colours.
 */
export class World {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 400);
  private floor = new Floor();
  private assets: Assets = {};
  private acts: Act[] = [];
  private marks: Mark[] = [];
  private listeners = new Map<string, Set<Listener>>();
  private sun = new THREE.DirectionalLight("#fffaf2", 2.15);
  private raf = 0;
  private time = 0;
  private before = 0;
  private y = 0;
  private intro = 0;
  private open = false;
  private shake = 0;
  private pointer = new THREE.Vector2(9, 9);
  private aim = new THREE.Vector2();
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private hit = new THREE.Vector3();
  private index = -1;
  private canvas: HTMLCanvasElement;
  private back: HTMLElement;
  private still: boolean;
  private slow = 0;

  constructor(canvas: HTMLCanvasElement, back: HTMLElement, still: boolean) {
    this.canvas = canvas;
    this.back = back;
    this.still = still;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const { scene, sun } = this;
    const pm = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.3;
    scene.add(new THREE.HemisphereLight("#ffffff", "#c9cfe6", 0.55));
    sun.castShadow = true;
    const big = innerWidth > 900;
    sun.shadow.mapSize.setScalar(big ? 2048 : 1024);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
    scene.add(sun, sun.target, this.floor.mesh);
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.ShadowMaterial({ opacity: 0.17 }));
    paper.rotation.x = -Math.PI / 2;
    paper.position.y = BASE - 0.01;
    paper.receiveShadow = true;
    scene.add(paper);
  }

  on(name: string, fn: Listener) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name)!.add(fn);
    return () => { this.listeners.get(name)?.delete(fn); };
  }
  private emit = (name: string, data?: unknown) => {
    if (name === "shake") this.shake = data as number;
    this.listeners.get(name)?.forEach((fn) => fn(data));
  };
  call(act: string, fn: string, arg?: unknown) {
    const f = this.acts.find((a) => a.id === act)?.api?.[fn] as ((a?: unknown) => void) | undefined;
    f?.(arg);
  }

  load() {
    const ctx: Ctx = {
      scene: this.scene, floor: this.floor, assets: this.assets, emit: this.emit, play: playSound,
    };
    this.acts = [
      hero(), about(), racks(), boosted(ctx), plate(), clinic(ctx), steps(),
      chess(ctx), meadow(ctx), clear("more"), clear("skills"), year(),
    ];
    for (const a of this.acts) if (a.group) { a.group.visible = false; this.scene.add(a.group); }
    this.measure();
    this.canvas.addEventListener("webglcontextlost", this.lost);
    addEventListener("resize", this.measure);
    addEventListener("pointermove", this.move, { passive: true });
    addEventListener("pointerdown", this.down);
    this.observer = new ResizeObserver(this.measure);
    this.observer.observe(document.body);
    this.before = performance.now();
    this.y = scrollY;
    this.raf = requestAnimationFrame(this.tick);
    // One at a time matters less here: a missing prop only means one act stays empty.
    void Promise.all(MODELS.map((name) => loadModels([name], this.assets).catch((e) => console.warn("Model missing:", name, e))))
      .then(() => { this.unseen = this.acts.filter((a) => a.group); });
  }
  private observer?: ResizeObserver;
  /** Acts the graphics card hasn't drawn yet, and when the page last moved. */
  private unseen: Act[] = [];
  private movedAt = 0;

  /** Draws one coming act underneath the next real frame, while nobody is scrolling, so its first entrance doesn't stutter. */
  private rehearse(ms: number) {
    if (scrollY !== this.y) this.movedAt = ms;
    if (!this.unseen.length || (this.open && this.intro < 1.6) || ms - this.movedAt < 300) return;
    this.movedAt = ms;
    const act = this.unseen.shift()!;
    if (this.acts.indexOf(act) <= this.index + 1) return;
    act.group!.visible = true;
    act.update?.({ t: this.time, dt: 0, pos: this.acts.indexOf(act), portrait: this.camera.aspect < 0.85, still: true, intro: 1.6 }, 0.3, 1, 0);
    const culled: THREE.Object3D[] = [];
    act.group!.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    this.renderer.render(this.scene, this.camera);
    for (const o of culled) o.frustumCulled = true;
  }

  /** Lets the opening move start. */
  begin() { this.open = true; }

  destroy() {
    cancelAnimationFrame(this.raf);
    removeEventListener("resize", this.measure);
    removeEventListener("pointermove", this.move);
    removeEventListener("pointerdown", this.down);
    this.observer?.disconnect();
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    this.renderer.dispose();
  }

  /** The graphics card gave up: the page carries on without it. */
  private lost = () => { cancelAnimationFrame(this.raf); this.emit("lost"); };

  private measure = () => {
    const w = innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.marks = this.acts.map((a) => {
      const el = document.querySelector<HTMLElement>(`[data-act="${a.id}"]`);
      if (!el) return { top: 1e9, height: 1 };
      const r = el.getBoundingClientRect();
      return { top: r.top + scrollY, height: r.height };
    });
  };
  private move = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    this.pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  };
  private down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("a,button,input,label,[data-solid]")) return;
    const p = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    this.ray.setFromCamera(p, this.camera);
    this.acts[this.index]?.click?.(this.ray);
  };

  private shotOf(act: Act, p: number, f: Frame): Shot {
    const s: Shot = { ...act.shot, look: [...act.shot.look], fit: [...act.shot.fit] };
    act.move?.(s, p, f);
    return s;
  }

  private tick = (ms: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const raw = (ms - this.before) / 1000;
    this.before = ms;
    if (document.hidden) return;
    const dt = Math.min(raw, 0.05);
    this.rehearse(ms);
    this.frame(dt);
    // A machine that can't keep up gets fewer pixels, not fewer frames.
    this.slow = raw > 0.03 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 50 && this.renderer.getPixelRatio() > 0.8) {
      this.renderer.setPixelRatio(Math.max(0.75, this.renderer.getPixelRatio() * 0.75));
      this.slow = 0;
    }
  };

  private frame(dt: number) {
    const { acts, marks, floor, camera } = this;
    this.time += dt;
    if (this.open) this.intro = this.still ? 1.6 : Math.min(1.6, this.intro + dt / 2);
    this.y = scrollY;
    const vh = innerHeight;
    const arrive = (i: number) => clamp01((this.y - (marks[i].top - vh)) / vh);
    const through = (i: number) => clamp01((this.y - marks[i].top) / Math.max(1, marks[i].height - vh));

    let i = 0;
    for (let k = 1; k < acts.length; k++) if (this.y > marks[k].top - vh) i = k;
    let q = i === 0 ? 1 : arrive(i);
    if (this.still) q = q > 0.5 ? 1 : 0;
    const prev = Math.max(0, i - 1);
    const f: Frame = { t: this.time, dt, pos: i === 0 ? 0 : i - 1 + q, portrait: camera.aspect < 0.85, still: this.still, intro: this.intro };
    const now = q > 0.5 ? i : prev;
    if (now !== this.index) this.emit("act", acts[(this.index = now)].id);

    // ── Page colour: the boundary between two sections is a real edge ──
    const edge = i === 0 ? vh : marks[i].top - this.y;
    this.back.style.setProperty("--a", acts[prev].bg);
    this.back.style.setProperty("--b", acts[i].bg);
    this.back.style.setProperty("--edge", `${i === 0 ? 0 : Math.max(0, edge)}px`);

    // ── Pointer ──
    this.aim.x = lerp(this.aim.x, Math.abs(this.pointer.x) > 1 ? 0 : this.pointer.x, 0.06);
    this.aim.y = lerp(this.aim.y, Math.abs(this.pointer.y) > 1 ? 0 : this.pointer.y, 0.06);
    this.ray.setFromCamera(this.pointer, camera);
    floor.pointer = Math.abs(this.pointer.x) <= 1 && this.ray.ray.intersectPlane(this.plane, this.hit) ? this.hit : null;

    // ── Actors, then the floor they stand on ──
    floor.push.fill(0);
    acts.forEach((a, k) => {
      const on = k === i || k === prev;
      if (a.group) a.group.visible = on;
      if (on) a.update?.(f, through(k), k === 0 ? 1 : k === i ? q : 1, k + 1 < acts.length ? (k === i ? 0 : k === prev ? q : 1) : 0);
    });
    const settled = i === 0 && this.intro < 1.2;
    if (settled) floor.update(nothing, acts[0].tiles, acts[0].enter, clamp01(this.intro / 0.75), this.time, 0, through(0), dt);
    else floor.update(acts[prev].tiles, acts[i].tiles, acts[i].enter, q, this.time, through(prev), through(i), dt);

    // ── Camera ──
    const a = this.shotOf(acts[prev], through(prev), f);
    const b = this.shotOf(acts[i], through(i), f);
    const e = q * q * (3 - 2 * q);
    const [ra, rb] = [this.resolve(a, f.portrait), this.resolve(b, f.portrait)];
    const m = (x: number, y: number) => lerp(x, y, e);
    const az = THREE.MathUtils.degToRad(m(a.az, b.az) + this.aim.x * 4);
    const el = THREE.MathUtils.degToRad(Math.min(89.5, m(a.el, b.el) + this.aim.y * -2.5));
    const dist = Math.exp(m(Math.log(ra.dist), Math.log(rb.dist)));
    const look = new THREE.Vector3(m(a.look[0], b.look[0]), m(a.look[1], b.look[1]), m(a.look[2], b.look[2]));
    camera.position.set(look.x + dist * Math.sin(az) * Math.cos(el), look.y + dist * Math.sin(el), look.z + dist * Math.cos(az) * Math.cos(el));
    if (this.shake > 0.01) {
      this.shake *= Math.exp(-7 * dt);
      camera.position.x += Math.sin(this.time * 71) * this.shake * 0.5;
      camera.position.y += Math.sin(this.time * 93) * this.shake * 0.5;
    }
    camera.lookAt(look);
    const w = innerWidth, h = this.canvas.clientHeight || vh;
    camera.setViewOffset(w, h, (0.5 - m(ra.area[0], rb.area[0])) * w, (0.5 - m(ra.area[1], rb.area[1])) * h, w, h);

    // The sun follows the shot, so the shadows always get the whole map.
    const reach = Math.min(30, m(Math.max(...a.fit), Math.max(...b.fit)) * 0.72 + 2);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -reach;
    sc.right = sc.top = reach;
    sc.near = 1;
    sc.far = 90;
    sc.updateProjectionMatrix();
    this.sun.target.position.copy(look);
    this.sun.position.set(look.x - 14, look.y + 30, look.z + 15);

    this.renderer.render(this.scene, camera);
  }

  /** How far back the camera must stand for the shot to fit its part of the screen. */
  private resolve(s: Shot, portrait: boolean): { dist: number; area: Area } {
    const area = portrait ? s.tall : s.wide;
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 2;
    return { area, dist: Math.max(s.fit[1] / (t * area[3]), s.fit[0] / (t * this.camera.aspect * area[2])) };
  }
}
