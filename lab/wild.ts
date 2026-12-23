/** Random worlds for the lab: the same style and number always give the same one. */
import { fixRecipe, randomMatrix, round2, type Recipe } from '../src/world/recipe';
import { dice, type Rng } from '../src/world/rng';

/** Ways to throw the dice. Pure chance is rarely the prettiest. */
export function wild(seed: number, style: string, species: number): Recipe {
  const rng: Rng = dice(seed * 7919 + 13);
  const S = species || 2 + Math.floor(rng() * 5);
  let m: number[];
  const near = (a: number, b: number): number => Math.min((a - b + S) % S, (b - a + S) % S);
  if (style === 'retez') {
    const self = rng() * 1.4 - 0.4;
    const fwd = 0.3 + rng() * 0.7;
    const back = rng() * 1.6 - 0.8;
    const rest = rng() * 0.9 - 0.6;
    m = Array.from({ length: S * S }, (_, i) => {
      const [a, b] = [Math.floor(i / S), i % S];
      return a === b ? self : b === (a + 1) % S ? fwd : a === (b + 1) % S ? back : rest;
    });
  } else if (style === 'soumer') {
    m = randomMatrix(S, rng);
    for (let a = 0; a < S; a++) for (let b = 0; b < a; b++) m[a * S + b] = m[b * S + a]!;
  } else if (style === 'vrstvy') {
    const c = [rng() * 1.3 - 0.3, rng() * 1.5 - 0.5, rng() * 1.2 - 0.8, rng() * 1.2 - 0.9];
    m = Array.from({ length: S * S }, (_, i) => c[Math.min(3, near(Math.floor(i / S), i % S))]! + (rng() - 0.5) * 0.25);
  } else if (style === 'kruh') {
    const [c0, next, prev, c2, c3] = [rng() * 1.1 - 0.3, 0.55 + rng() * 0.45, rng() * 1.1 - 0.1, -rng(), -0.3 - rng() * 0.7];
    m = Array.from({ length: S * S }, (_, i) => {
      const [a, b] = [Math.floor(i / S), i % S];
      const d = near(a, b);
      return d === 0 ? c0 : b === (a + 1) % S ? next : a === (b + 1) % S ? prev : d === 2 ? c2 : c3;
    });
  } else m = randomMatrix(S, rng);
  const weights = Array.from({ length: S }, () => round2(0.4 + rng() * 1.2));
  return fixRecipe({ species: S, matrix: m, weights, seed });
}
