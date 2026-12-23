/**
 * Breeds worlds until they are full of one kind of creature. Needs the dev server and a browser:
 *   WS=address.txt LAB=http://localhost:5178/dots/lab/many.html npx tsx lab/evolve.ts <kind> [generations] [out.json]
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { cross, fixRecipe, mutate, randomMatrix, type Recipe } from '../src/world/recipe';
import { KINDS } from '../src/world/kinds';
import { dice } from '../src/world/rng';

const [want, gens = '10', out = 'evolved.jsonl'] = process.argv.slice(2);
const kind = KINDS.find((k) => k.name.toLowerCase() === want!.toLowerCase()) ?? KINDS[Number(want)]!;
const seed = Number(process.env.SEED ?? 1);
const rng = dice(seed * 977 + kind.id);
const b = process.env.WS ? await chromium.connect(readFileSync(process.env.WS, 'utf8').trim()) : await chromium.launch({ channel: 'chrome' });
const ctx = await b.newContext({ viewport: { width: 1000, height: 500 } });
const p = await ctx.newPage();
await p.goto(`${process.env.LAB ?? 'http://localhost:5178/dots/lab/many.html'}?kolik=2`);
await p.waitForTimeout(400);
await p.waitForFunction(() => 'census' in window);

const fresh = (): Recipe => {
  const S = 2 + Math.floor(rng() * 4);
  return fixRecipe({ species: S, matrix: randomMatrix(S, rng), weights: Array.from({ length: S }, () => 0.4 + rng()), seed: rng() * 1e9 });
};
type Judged = { r: Recipe; fit: number; sum: number[] };
let best: Judged[] = [];
if (process.env.FROM && existsSync(process.env.FROM)) {
  for (const l of readFileSync(process.env.FROM, 'utf8').trim().split('\n')) {
    const o = JSON.parse(l) as { r: Recipe };
    best.push({ r: o.r, fit: 0, sum: [] });
  }
}
for (let g = 0; g < Number(gens); g++) {
  const pool: Recipe[] = [];
  while (pool.length < 32) {
    if (g === 0 && best[pool.length]) pool.push(best[pool.length]!.r);
    else if (best.length < 4 || rng() < 0.12) pool.push(fresh());
    else {
      const pick = (): Recipe => best[Math.floor(rng() ** 1.6 * best.length)]!.r;
      const a = pick();
      pool.push(mutate(rng() < 0.3 ? cross(a, pick(), rng) : a, rng, rng() * 0.7));
    }
  }
  const sums = (await p.evaluate(({ pool, want }) => {
    const w = window as unknown as { restart(r: unknown[], n: string[]): void; census(a: number, b: number, k: number): number[][] };
    w.restart(pool, pool.map((_, i) => String(i)));
    return w.census(16, 4, want);
  }, { pool, want: kind.id })) as number[][];
  const judged = sums.map((sum, i) => {
    const row = sum.slice(kind.id - (kind.id % 4)).slice(0, 4).reduce((x, y) => x + y, 0);
    const col = sum.reduce((x, y, k) => x + (k < 32 && k % 4 === kind.id % 4 && k >= 4 ? y : 0), 0);
    return { r: pool[i]!, sum, fit: Math.min(12, sum[kind.id]!) + Math.min(12, sum[32]!) + Math.min(3, row) * 0.1 + Math.min(3, col) * 0.05 };
  });
  best = [...judged, ...best.map((x) => ({ ...x, fit: x.fit * 0.93 }))].sort((x, y) => y.fit - x.fit).slice(0, 10);
  console.log(`${kind.name} ${g}: ${best.slice(0, 5).map((x) => x.fit.toFixed(2)).join(' ')}`);
}
for (const x of best.slice(0, 4)) appendFileSync(out, `${JSON.stringify({ kind: kind.name, fit: +x.fit.toFixed(2), r: x.r })}\n`);
await ctx.close();
process.exit(0);
