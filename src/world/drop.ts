/** Dots at the start: which one stands where. */
import type { DishSpec } from '../sim/sim';
import { kick } from '../sim/law';
import { countsOf, type Recipe } from './recipe';
import { dice, gauss } from './rng';

/** how much the water thickens per neighbour */
export const THICK = 0.1;

export interface Shape {
  x: number;
  y: number;
  a: number;
  b: number;
  round: number;
}
/** Area of a superellipse. */
export function areaOf(s: Shape): number {
  let sum = 0;
  const N = 64;
  for (let i = 0; i < N; i++) sum += (1 - ((i + 0.5) / N) ** s.round) ** (1 / s.round);
  return (4 * s.a * s.b * sum) / N;
}
export const inside = (s: Shape, x: number, y: number, k = 1): boolean => Math.abs((x - s.x) / s.a) ** s.round + Math.abs((y - s.y) / s.b) ** s.round < k ** s.round;

export function dishOf(r: Recipe, s: Shape): DishSpec {
  const p = r.physics;
  return { ...s, species: r.species, matrix: r.matrix, kick: kick(p), friction: p.friction, dt: p.dt, beta: p.beta, thick: THICK };
}

export interface Crowd {
  /** x, y, vx, vy */
  state: Float32Array;
  /** species, dish, seed, age */
  kind: Uint8Array;
  n: number;
}

/** `total` dots of a recipe in a drop. The same recipe gives the same start. */
export function pour(r: Recipe, s: Shape, total: number, dish = 0): Crowd {
  const rng = dice(r.seed);
  const counts = countsOf(r.weights, total);
  const n = counts.reduce((a, b) => a + b, 0);
  const state = new Float32Array(n * 4);
  const kind = new Uint8Array(n * 4);
  const small = Math.min(s.a, s.b);
  const nests = counts.map(() => {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * 0.72;
    return [Math.cos(a) * d * s.a, Math.sin(a) * d * s.b] as const;
  });
  // colours take turns, so any part of the list is a fair sample
  const left = counts.slice();
  for (let i = 0; i < n; i++) {
    let c = 0;
    let best = -1;
    for (let k = 0; k < left.length; k++) {
      const share = left[k]! / Math.max(1, counts[k]!);
      if (left[k]! > 0 && share + rng() * 0.02 > best) {
        best = share;
        c = k;
      }
    }
    left[c]!--;
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 40; tries++) {
      if (r.layout === 'disc') {
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * small * 0.62;
        x = Math.cos(a) * d;
        y = Math.sin(a) * d;
      } else if (r.layout === 'rings') {
        const a = rng() * Math.PI * 2;
        const d = small * (0.14 + (0.72 * (c + 0.5)) / r.species) + gauss(rng) * small * 0.02;
        x = Math.cos(a) * d;
        y = Math.sin(a) * d;
      } else if (r.layout === 'stripes') {
        x = (((c + rng()) / r.species) * 2 - 1) * s.a;
        y = (rng() * 2 - 1) * s.b;
      } else if (r.layout === 'clusters') {
        x = nests[c]![0] + gauss(rng) * small * 0.2;
        y = nests[c]![1] + gauss(rng) * small * 0.2;
      } else if (r.layout === 'spiral') {
        const t = rng();
        const a = (c / r.species + t * 1.6) * Math.PI * 2;
        x = Math.cos(a) * t * small * 0.86 + gauss(rng) * small * 0.03;
        y = Math.sin(a) * t * small * 0.86 + gauss(rng) * small * 0.03;
      } else {
        x = (rng() * 2 - 1) * s.a;
        y = (rng() * 2 - 1) * s.b;
      }
      if (inside(s, s.x + x, s.y + y, 0.985)) break;
      if (tries === 39) x = y = 0;
    }
    state.set([s.x + x, s.y + y, (rng() - 0.5) * 0.02, (rng() - 0.5) * 0.02], i * 4);
    kind.set([c, dish, rng() * 256, 0], i * 4);
  }
  return { state, kind, n };
}
