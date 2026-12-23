/** What a drop is made of: who likes whom, how many of each there are and what the water is like. */
import { LIMITS, MAX_SPECIES, PHYSICS, density, type Physics } from '../sim/law';
import { gauss, type Rng } from './rng';

export type Layout = 'random' | 'disc' | 'rings' | 'stripes' | 'clusters' | 'spiral';
/** order matters, links hold the index */
export const LAYOUTS: readonly Layout[] = ['random', 'disc', 'rings', 'stripes', 'clusters', 'spiral'];

export interface Recipe {
  species: number;
  /** species × species, −1 … 1 in hundredths; row a, column b = how much a likes b */
  matrix: number[];
  /** shares of the colours */
  weights: number[];
  physics: Physics;
  /** how crowded it is, 1 = as usual */
  crowd: number;
  layout: Layout;
  seed: number;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const round2 = (v: number): number => Math.round(v * 100) / 100 || 0;

/** Dots in a drop that covers `area` square reaches. */
export const crowdOf = (r: Recipe, area: number): number => density(r.physics) * r.crowd * area;

/** Shares → whole numbers that add up to `total`. */
export function countsOf(weights: readonly number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  const raw = weights.map((w) => (Math.max(0, w) / sum) * total);
  const out = raw.map(Math.floor);
  let rest = Math.round(total) - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; rest > 0 && k < order.length; k++, rest--) out[order[k]![1]]!++;
  return out;
}

export function fixRecipe(o: Partial<Recipe>): Recipe {
  const species = clamp(Math.round(o.species ?? 3), 1, MAX_SPECIES);
  const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const matrix = Array.from({ length: species * species }, (_, i) => round2(clamp(num(o.matrix?.[i], 0), -1, 1)));
  let weights = Array.from({ length: species }, (_, i) => clamp(num(o.weights?.[i], 1), 0, 100));
  if (weights.every((w) => w === 0)) weights = weights.map(() => 1);
  const physics = { ...PHYSICS };
  for (const k of Object.keys(LIMITS) as (keyof Physics)[]) physics[k] = clamp(num(o.physics?.[k], PHYSICS[k]), ...LIMITS[k]);
  return { species, matrix, weights, physics, crowd: clamp(num(o.crowd, 1), 0.1, 3), layout: LAYOUTS.includes(o.layout as Layout) ? o.layout! : 'random', seed: num(o.seed, 1) >>> 0 };
}
export const copy = (r: Recipe): Recipe => ({ ...r, matrix: r.matrix.slice(), weights: r.weights.slice(), physics: { ...r.physics } });

// ---------------------------------------------------------------- changing the likes

export const randomMatrix = (species: number, rng: Rng): number[] => Array.from({ length: species * species }, () => round2(rng() * 2 - 1));

/** Child of one world: some of the likes move a little, now and then one of them a lot. */
export function mutate(r: Recipe, rng: Rng, strength: number): Recipe {
  const c = copy(r);
  let changed = 0;
  for (let i = 0; i < c.matrix.length; i++) {
    if (rng() > 0.12 + strength * 0.4) continue;
    c.matrix[i] = round2(clamp(rng() < 0.08 + strength * 0.16 ? rng() * 2 - 1 : c.matrix[i]! + gauss(rng) * (0.12 + strength * 0.4), -1, 1));
    changed++;
  }
  if (!changed) {
    const i = Math.floor(rng() * c.matrix.length);
    c.matrix[i] = round2(clamp(c.matrix[i]! + (rng() < 0.5 ? -0.4 : 0.4), -1, 1));
  }
  if (rng() < strength * 0.5) {
    const i = Math.floor(rng() * c.weights.length);
    c.weights[i] = round2(clamp(c.weights[i]! * (0.5 + rng() * 1.3), 0.2, 3));
  }
  c.seed = (rng() * 4294967296) >>> 0;
  return c;
}

/** Child of two: each colour takes its likes from one of the parents. */
export function cross(a: Recipe, b: Recipe, rng: Rng): Recipe {
  const big = a.species >= b.species ? a : b;
  const small = big === a ? b : a;
  const c = copy(big);
  const S = big.species;
  for (let i = 0; i < small.species; i++) if (rng() < 0.5) for (let j = 0; j < small.species; j++) c.matrix[i * S + j] = small.matrix[i * small.species + j]!;
  if (rng() < 0.5) c.physics = { ...small.physics };
  c.seed = (rng() * 4294967296) >>> 0;
  return c;
}

/** Another number of colours. Those that stay keep their likes, new ones are shy. */
export function resize(r: Recipe, species: number, rng: Rng): Recipe {
  const c = copy(r);
  c.species = clamp(species, 1, MAX_SPECIES);
  c.matrix = [];
  for (let a = 0; a < c.species; a++) for (let b = 0; b < c.species; b++) c.matrix.push(a < r.species && b < r.species ? r.matrix[a * r.species + b]! : round2((rng() * 2 - 1) * 0.7));
  c.weights = Array.from({ length: c.species }, (_, i) => r.weights[i] ?? 1);
  return c;
}

export const sameLikes = (a: Recipe, b: Recipe): boolean => a.species === b.species && a.matrix.every((v, i) => Math.abs(v - b.matrix[i]!) < 0.005);
