/** Dots at the start: which one stands where. */
import type { DishSpec } from '../sim/sim';
import { kick } from '../sim/law';
import { countsOf, type Recipe } from './recipe';
import { dice, gauss, newSeed } from './rng';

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
/** Throws the dice until a place lies in the drop; a drop squeezed to nothing gets its middle, nobody throws for ever. */
export function somewhere(s: Shape, toss: () => readonly [number, number]): readonly [number, number] {
  for (let i = 0; i < 200; i++) {
    const at = toss();
    if (inside(s, at[0], at[1], 0.97)) return at;
  }
  return [s.x, s.y];
}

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

/**
 * The same life in a drop of another shape: whoever fits in stays where he was, and what is new at the edges is as
 * full as the rest. When a phone is turned, the drop turns with it. Places are counted from the middle of the drop.
 */
export function refit(c: Crowd, r: Recipe, was: Pick<Shape, 'a' | 'b' | 'round'>, now: Pick<Shape, 'a' | 'b' | 'round'>): Crowd {
  const turn = was.a > was.b !== now.a > now.b;
  const old: Shape = { x: 0, y: 0, a: turn ? was.b : was.a, b: turn ? was.a : was.b, round: was.round };
  const next: Shape = { ...now, x: 0, y: 0 };
  const more = pour({ ...r, layout: 'random', seed: newSeed() }, next, Math.round((c.n * areaOf(next)) / areaOf(old)));
  const state = new Float32Array((c.n + more.n) * 4);
  const kind = new Uint8Array((c.n + more.n) * 4);
  let n = 0;
  const take = (from: Crowd, i: number, place: readonly number[]): void => {
    state.set(place, n * 4);
    kind.set(from.kind.subarray(i * 4, i * 4 + 4), n * 4);
    n++;
  };
  for (let i = 0; i < c.n; i++) {
    const [x, y, vx, vy] = c.state.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
    const place = turn ? [-y, x, -vy, vx] : [x, y, vx, vy];
    if (inside(next, place[0]!, place[1]!, 0.99)) take(c, i, place);
  }
  for (let i = 0; i < more.n; i++) if (!inside(old, more.state[i * 4]!, more.state[i * 4 + 1]!)) take(more, i, more.state.subarray(i * 4, i * 4 + 4) as unknown as number[]);
  return { state: state.slice(0, n * 4), kind: kind.slice(0, n * 4), n };
}
