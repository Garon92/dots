import { describe, expect, it } from 'vitest';
import { colorName, colorNames } from '../src/ui/parts';
import { force, LIMITS, MAX_SPECIES, PHYSICS, tent } from '../src/sim/law';
import { areaOf, inside, pour, refit, type Shape } from '../src/world/drop';
import { decode, encode, fromHash, packColors, toHash, unpackColors } from '../src/world/link';
import { OLD } from '../src/world/old';
import { countsOf, cross, crowdOf, fixRecipe, mutate, randomMatrix, resize, sameLikes, type Recipe } from '../src/world/recipe';
import { dice } from '../src/world/rng';
import { BOXES, PALETTES, WORLDS, worldOf } from '../src/world/worlds';

const DROP: Shape = { x: 3, y: -2, a: 6, b: 4, round: 3.6 };
const sound = (r: Recipe): boolean =>
  r.species >= 1 && r.species <= MAX_SPECIES && r.matrix.length === r.species ** 2 && r.weights.length === r.species && r.matrix.every((v) => v >= -1 && v <= 1) && r.weights.every((w) => w >= 0) &&
  (Object.keys(LIMITS) as (keyof typeof LIMITS)[]).every((k) => r.physics[k] >= LIMITS[k][0] && r.physics[k] <= LIMITS[k][1]);

describe('zákon', () => {
  it('zblízka se odstrkuje každý, dál rozhoduje, kdo má koho rád', () => {
    expect(force(0, 1, 0.3)).toBe(-1);
    expect(force(0.15, 1, 0.3)).toBeCloseTo(-0.5);
    expect(force(0.65, 0.8, 0.3)).toBeCloseTo(0.8);
    expect(force(0.65, -0.8, 0.3)).toBeCloseTo(-0.8);
    expect(force(1, 1, 0.3)).toBe(0);
    expect(force(3, 1, 0.3)).toBe(0);
    for (const beta of LIMITS.beta) expect(tent((1 + beta) / 2, beta)).toBeCloseTo(1);
  });
});

describe('recepty', () => {
  it('ze všeho, co přijde, udělá něco, v čem se dá žít', () => {
    expect(sound(fixRecipe({}))).toBe(true);
    const r = fixRecipe({ species: 40, matrix: [9, -9, Number.NaN], weights: [0, -4], physics: { ...PHYSICS, friction: 7, beta: -1 }, crowd: 99, layout: 'nesmysl' as never, seed: -3 });
    expect(sound(r)).toBe(true);
    expect(r).toMatchObject({ species: 8, crowd: 3, layout: 'random' });
    expect(r.matrix.slice(0, 3)).toEqual([1, -1, 0]);
  });

  it('potomci se podobají rodičům a nikdy nevypadnou z mezí', () => {
    const rng = dice(5);
    const [a, b] = [worldOf('vazky')!.recipe, worldOf('mikrobi')!.recipe];
    for (let i = 0; i < 300; i++) {
      const near = mutate(a, rng, 0.05);
      const far = mutate(a, rng, 0.9);
      const child = cross(a, b, rng);
      for (const r of [near, far, child, resize(a, 1 + (i % 8), rng)]) expect(sound(r)).toBe(true);
      expect(sameLikes(a, near) && near.weights.join() === a.weights.join()).toBe(false);
      expect(child.species).toBe(6);
      // every row of a child comes whole from one of the parents
      for (let c = 0; c < 4; c++) {
        const row = child.matrix.slice(c * 6, c * 6 + 4).join();
        expect([a.matrix.slice(c * 6, c * 6 + 4).join(), b.matrix.slice(c * 4, c * 4 + 4).join()]).toContain(row);
      }
    }
  });

  it('rozdělí tečky na barvy tak, že žádná nechybí', () => {
    expect(countsOf([1, 1, 1], 100).reduce((a, b) => a + b)).toBe(100);
    expect(countsOf([2, 0, 1], 9)).toEqual([6, 0, 3]);
    expect(countsOf([0, 0], 10).reduce((a, b) => a + b)).toBeLessThanOrEqual(10);
    const r = worldOf('krajka')!.recipe;
    const n = Math.round(crowdOf(r, areaOf(DROP)));
    const c = pour(r, DROP, n, 4);
    expect(c.n).toBe(n);
    for (let i = 0; i < n; i++) {
      expect(inside(DROP, c.state[i * 4]!, c.state[i * 4 + 1]!)).toBe(true);
      expect(c.kind[i * 4]).toBeLessThan(5);
      expect(c.kind[i * 4 + 1]).toBe(4);
    }
    expect(pour(r, DROP, n, 4)).toEqual(c);
    for (const layout of ['disc', 'rings', 'stripes', 'clusters', 'spiral'] as const) expect(pour({ ...r, layout }, DROP, 500).n).toBe(500);
  });
});

describe('odkazy', () => {
  it('kapka se vejde do odkazu a vrátí se z něj stejná', () => {
    const rng = dice(9);
    for (let i = 0; i < 60; i++) {
      const recipe = fixRecipe({ species: 1 + (i % 8), matrix: randomMatrix(1 + (i % 8), rng), weights: Array.from({ length: 8 }, () => 0.5 + rng()), crowd: i % 3 ? 1 : 0.7, seed: rng() * 2 ** 32 });
      const back = fromHash(toHash({ name: `Žížalí kapka č. ${i}`, recipe, colors: PALETTES[i % PALETTES.length]! }));
      if (!back || !('slide' in back)) throw new Error('odkaz se ztratil');
      expect(back.slide.name).toBe(`Žížalí kapka č. ${i}`);
      expect(back.slide.recipe).toMatchObject({ species: recipe.species, matrix: recipe.matrix, crowd: recipe.crowd, seed: recipe.seed, layout: 'random' });
      expect(back.slide.colors).toEqual(PALETTES[i % PALETTES.length]!.slice(0, recipe.species));
      const share = (r: Recipe, k: number): number => r.weights[k]! / r.weights.reduce((a, b) => a + b);
      recipe.weights.forEach((_, k) => expect(share(back.slide.recipe, k)).toBeCloseTo(share(recipe, k), 1));
    }
  });

  it('odkazy z minulých Dots pořád někam vedou', () => {
    for (const [id, [name, code]] of Object.entries(OLD)) {
      const r = decode(code);
      expect(r && sound(r), id).toBe(true);
      const there = fromHash(`#p=${id}`);
      if (worldOf(id)) expect(there).toEqual({ world: id });
      else expect(there && 'slide' in there && there.slide.name).toBe(name);
    }
    // an old link knew a density and no colours
    const old = fromHash(`#w=${OLD.hadi![1]}&d=1.4`);
    expect(old && 'slide' in old && [old.slide.recipe.crowd, old.slide.colors.length]).toEqual([1.4, 8]);
  });

  it('rozbitý odkaz nic nerozbije', () => {
    for (const h of ['#w=', '#w=%%%', '#w=AAAA', `#w=${'A'.repeat(900)}`, '#p=neexistuje', `#w=${encode(WORLDS[0]!.recipe).slice(0, 12)}`]) expect(fromHash(h), h).toEqual({ broken: true });
    for (const h of ['', '#', '#cokoli', '#x=1']) expect(fromHash(h)).toBeNull();
    expect(unpackColors('zz')).toBeNull();
    expect(unpackColors(packColors(PALETTES[0]!))).toEqual(PALETTES[0]);
  });
});

describe('krabičky', () => {
  it('šest krabiček po šesti a každá kapka má jméno, větu a barvy', () => {
    expect(BOXES.map((b) => b.worlds.length)).toEqual([6, 6, 6, 6, 6, 6]);
    expect(new Set(WORLDS.map((w) => w.id)).size).toBe(36);
    expect(new Set(WORLDS.map((w) => w.name)).size).toBe(36);
    for (const w of WORLDS) {
      expect(sound(w.recipe), w.id).toBe(true);
      expect(w.colors.length, w.id).toBeGreaterThanOrEqual(w.recipe.species);
      expect(w.say, w.id).toMatch(/^[A-ZÁ-Ž].*[.?]$/);
      expect(w.say.length, w.id).toBeLessThan(70);
    }
  });

  it('barvám říká česky a dvě stejné rozezná', () => {
    expect(colorName('#ff6a52').nom).toBe('červená');
    expect(colorName('#ffd04f').acc).toBe('žlutou');
    expect(colorName('#ffffff').gen).toBe('bílé');
    for (const p of [...PALETTES, ...WORLDS.map((w) => w.colors.slice(0, w.recipe.species))]) {
      const names = colorNames(p).map((c) => c.nom);
      expect(new Set(names).size, `${p.join(' ')}: ${names.join(', ')}`).toBe(p.length);
    }
  });
});

describe('kapka v jiném okně', () => {
  const at = (a: number, b: number): Shape => ({ x: 0, y: 0, a, b, round: 3.6 });
  const recipe = WORLDS[0]!.recipe;
  const full = pour(recipe, at(6, 4), 900);
  const places = (c: { state: Float32Array; n: number }): Set<string> => new Set(Array.from({ length: c.n }, (_, i) => `${c.state[i * 4]!.toFixed(3)} ${c.state[i * 4 + 1]!.toFixed(3)}`));
  const dense = (n: number, s: Shape): number => n / areaOf(s);

  it('v menší zůstane, kdo se vejde, a nikdo se nehne', () => {
    const c = refit(full, recipe, at(6, 4), at(5, 3.5));
    const before = places(full);
    expect([...places(c)].every((p) => before.has(p))).toBe(true);
    expect(dense(c.n, at(5, 3.5)) / dense(900, at(6, 4))).toBeCloseTo(1, 0);
    for (let i = 0; i < c.n; i++) expect(inside(at(5, 3.5), c.state[i * 4]!, c.state[i * 4 + 1]!)).toBe(true);
  });
  it('ve větší zůstanou všichni a kraj se doplní stejně hustě', () => {
    const c = refit(full, recipe, at(6, 4), at(8, 5));
    const after = places(c);
    expect([...places(full)].filter((p) => !after.has(p))).toEqual([]);
    expect(Math.abs(dense(c.n, at(8, 5)) / dense(900, at(6, 4)) - 1)).toBeLessThan(0.08);
    for (let i = 0; i < c.n; i++) expect(c.kind[i * 4]!).toBeLessThan(recipe.species);
  });
  it('s mobilem se otočí i ona', () => {
    const c = refit(full, recipe, at(6, 4), at(4, 6));
    expect(c.n).toBeGreaterThan(880);
    expect([c.state[0], c.state[1]]).toEqual([-full.state[1]!, full.state[0]]);
  });
});
