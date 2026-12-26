/**
 * Field-of-view test.
 *
 * The animal looks along its heading h = (cos θ, sin θ). A target at offset
 * d = (dx, dy) is inside the vision cone of full angle `fov` when the angle
 * between h and d is at most fov/2, i.e. when
 *
 *   cos(angle) = (h · d) / |d|  ≥  cos(fov / 2)
 *
 * Comparing cosines avoids computing any angle (no atan2), and the cosine of
 * the half-angle is precomputed once per animal (it's a gene). For fov ≥ 360°,
 * cos(180°) = −1 and everything passes.
 */
export function inFov(headingX: number, headingY: number, dx: number, dy: number, cosHalfFov: number): boolean {
  const d = Math.hypot(dx, dy);
  if (d < 1e-9) return true; // on top of me: I notice it
  return (headingX * dx + headingY * dy) / d >= cosHalfFov;
}

/** cos(fov / 2), the threshold used by inFov. */
export function cosHalf(fov: number): number {
  return Math.cos(Math.min(fov, 2 * Math.PI) / 2);
}
