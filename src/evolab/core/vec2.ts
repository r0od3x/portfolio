/**
 * 2D vector helpers for the ground plane (x, y).
 *
 * Every function writes into an `out` vector passed by the caller instead of
 * returning a new object, so the tick loop can reuse pre-allocated vectors
 * and never allocates. `out` may be the same object as an input.
 */
export interface Vec2 {
  x: number;
  y: number;
}

/** Allocates a vector. Call at setup time only, never inside the tick loop. */
export function vec2(x = 0, y = 0): Vec2 {
  return { x, y };
}

export function set(out: Vec2, x: number, y: number): Vec2 {
  out.x = x;
  out.y = y;
  return out;
}

export function copy(out: Vec2, a: Vec2): Vec2 {
  out.x = a.x;
  out.y = a.y;
  return out;
}

export function add(out: Vec2, a: Vec2, b: Vec2): Vec2 {
  out.x = a.x + b.x;
  out.y = a.y + b.y;
  return out;
}

export function sub(out: Vec2, a: Vec2, b: Vec2): Vec2 {
  out.x = a.x - b.x;
  out.y = a.y - b.y;
  return out;
}

export function scale(out: Vec2, a: Vec2, s: number): Vec2 {
  out.x = a.x * s;
  out.y = a.y * s;
  return out;
}

/** out = a + b * s (common for integration: pos += vel * dt). */
export function addScaled(out: Vec2, a: Vec2, b: Vec2, s: number): Vec2 {
  out.x = a.x + b.x * s;
  out.y = a.y + b.y * s;
  return out;
}

export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function lengthSq(a: Vec2): number {
  return a.x * a.x + a.y * a.y;
}

export function length(a: Vec2): number {
  return Math.sqrt(a.x * a.x + a.y * a.y);
}

export function distSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.sqrt(distSq(a, b));
}

/** Unit vector in the direction of a; the zero vector stays zero. */
export function normalize(out: Vec2, a: Vec2): Vec2 {
  const len = length(a);
  if (len > 0) {
    out.x = a.x / len;
    out.y = a.y / len;
  } else {
    out.x = 0;
    out.y = 0;
  }
  return out;
}

/** Caps the length of a at max, keeping its direction (used for maxForce / maxSpeed). */
export function limit(out: Vec2, a: Vec2, max: number): Vec2 {
  const lenSq = lengthSq(a);
  if (lenSq > max * max) {
    const s = max / Math.sqrt(lenSq);
    out.x = a.x * s;
    out.y = a.y * s;
  } else {
    out.x = a.x;
    out.y = a.y;
  }
  return out;
}

/** Angle of a in radians, measured from the +x axis, in (-π, π]. */
export function heading(a: Vec2): number {
  return Math.atan2(a.y, a.x);
}

/** Vector of length len pointing at angle (radians). */
export function fromAngle(out: Vec2, angle: number, len = 1): Vec2 {
  out.x = Math.cos(angle) * len;
  out.y = Math.sin(angle) * len;
  return out;
}
