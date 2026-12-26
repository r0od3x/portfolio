/**
 * Seeded pseudo-random number generator (mulberry32).
 *
 * One Rng is created from the user's seed and passed everywhere in the
 * simulation. The built-in Math.random is never used (it can't be seeded),
 * so the same seed always gives the same run.
 *
 * mulberry32 keeps a single 32-bit integer of state. Each call adds a
 * constant (0x6D2B79F5) to the state, then scrambles it with xor-shifts and
 * 32-bit multiplications (Math.imul) to produce a well-mixed 32-bit output,
 * which is divided by 2^32 to land in [0, 1).
 */
export class Rng {
  private state: number;
  // Box–Muller produces gaussians in pairs; we keep the second one for the next call.
  private spare = 0;
  private hasSpare = false;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Uniform integer in [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  /**
   * Normally distributed value (Box–Muller transform).
   * From two uniforms u1, u2: r = sqrt(-2 ln u1), θ = 2π u2;
   * r·cos θ and r·sin θ are two independent standard normals.
   */
  gaussian(mean = 0, std = 1): number {
    if (this.hasSpare) {
      this.hasSpare = false;
      return mean + std * this.spare;
    }
    const u1 = 1 - this.next(); // (0, 1] so log(u1) is finite
    const u2 = this.next();
    const r = Math.sqrt(-2 * Math.log(u1));
    const theta = 2 * Math.PI * u2;
    this.spare = r * Math.sin(theta);
    this.hasSpare = true;
    return mean + std * r * Math.cos(theta);
  }
}
