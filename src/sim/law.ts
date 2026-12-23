/**
 * How the dots feel about each other. Lengths are in units of the reach: a dot sees nobody further than 1.
 *
 *   closer than `beta`   everybody pushes everybody away, the more the closer
 *   beta … 1             a tent with its top in the middle; its height comes from the matrix: + goes there, − runs away
 */
export const MAX_SPECIES = 8;
export const MIN_SPECIES = 1;

export function tent(r: number, beta: number): number {
  return Math.max(0, 1 - Math.abs(2 * r - 1 - beta) / (1 - beta));
}
/** Positive pulls towards the other dot. */
export function force(r: number, like: number, beta: number): number {
  if (r < beta) return r / beta - 1;
  return r < 1 ? like * tent(r, beta) : 0;
}

/** The numbers people can turn. Stored the way old links have them. */
export interface Physics {
  /** reach in points of an old screen; only its share of `force` and of the density matters */
  rMax: number;
  /** what is left of the speed after one step */
  friction: number;
  dt: number;
  force: number;
  beta: number;
}
export const PHYSICS: Physics = { rMax: 92, friction: 0.86, dt: 0.55, force: 22, beta: 0.3 };
export const LIMITS: Record<keyof Physics, readonly [number, number]> = {
  rMax: [30, 180],
  friction: [0.5, 0.98],
  dt: [0.1, 1],
  force: [4, 50],
  beta: [0.2, 0.5],
};
/** Dots in a square of 1 × 1 reach when nothing else is asked for: 2400 in a million old points. */
export const density = (p: Physics): number => (2400 * p.rMax * p.rMax) / 1e6;
/** Speed gained in one step from a force of 1. */
export const kick = (p: Physics): number => (p.force * p.dt) / p.rMax;
