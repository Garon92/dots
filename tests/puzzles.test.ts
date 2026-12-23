import { describe, expect, it } from 'vitest';
import { attempt, tries } from '../lab/zkouska';
import { goalArt } from '../src/ui/goalart';
import { distance, likesOf, nearestWay, PUZZLES, recipeOf, speciesOf, turned, type Puzzle } from '../src/world/puzzles';

/** `SLOW=1 npx vitest run tests/puzzles.test.ts` lets every one of them live; it takes a few minutes. */
const SLOW = !!process.env.SLOW;
const QUICK = ['samotarky', 'lina', 'party', 'papinaky'];

describe('hlavolamy', () => {
  it('je jich třicet a každý dává smysl', () => {
    expect(PUZZLES).toHaveLength(30);
    expect(new Set(PUZZLES.map((p) => p.id)).size).toBe(30);
    expect(new Set(PUZZLES.map((p) => p.name)).size).toBe(30);
    for (const p of PUZZLES) {
      expect(p.start, p.id).toMatch(/^[0+-]{4}$|^[0+-]{9}$/);
      expect(p.colors.length, p.id).toBe(speciesOf(p.start));
      expect(new Set(p.colors).size, p.id).toBe(p.colors.length);
      if (p.fixed) expect(p.fixed.length, p.id).toBe(p.start.length);
      expect(p.ask, p.id).toMatch(/[.!]$/);
      expect(p.ask.length, p.id).toBeLessThan(95);
      expect(goalArt(p.goal, p.colors), p.id).not.toMatch(/NaN|undefined/);
    }
  });

  it('ke každému je řešení, kratší než na par to nejde a zamčených karet se nedotkne', () => {
    for (const p of PUZZLES) {
      expect(p.ways.length, p.id).toBeGreaterThan(0);
      expect(new Set(p.ways).size, p.id).toBe(p.ways.length);
      expect(Math.min(...p.ways.map((w) => distance(w, p.start))), p.id).toBe(p.par);
      for (const w of p.ways) {
        expect(w, p.id).toMatch(p.start.length === 4 ? /^[0+-]{4}$/ : /^[0+-]{9}$/);
        for (let k = 0; k < w.length; k++) if (p.fixed?.[k] === 'x') expect(w[k], p.id).toBe(p.start[k]);
      }
      expect(p.ways).toContain(nearestWay(p, p.start));
    }
  });

  it('karta se otáčí dokola a recept se drží karet', () => {
    expect(['0', '+', '-'].map((s) => turned(s as '0'))).toEqual(['+', '-', '0']);
    expect(likesOf('+0-0')).toEqual([0.7, 0, -0.7, 0]);
    expect(recipeOf('+0-0').matrix).toEqual([0.7, 0, -0.7, 0]);
  });

  const plays = (p: Puzzle, many: number): void => {
    const jobs = tries({ start: p.start, cards: p.start, goal: p.goal }, many);
    const before = jobs.map((t) => attempt(t).before);
    expect(Math.max(...before), `${p.name} se vyřeší sám`).toBeLessThan(3);
    const after = jobs.map((t) => attempt({ ...t, cards: p.ways[0]!, long: 40 }).after);
    expect(after.filter(Boolean).length, `${p.name}: ${p.ways[0]} (${after.join(', ')})`).toBeGreaterThanOrEqual(Math.ceil(many * 0.6));
  };
  it.each(PUZZLES.filter((p) => SLOW || QUICK.includes(p.id)).map((p) => [p.name, p] as const))(
    '%s: sám se nevyřeší, s kartami ano',
    (_, p) => plays(p, SLOW ? 3 : 1),
    240_000,
  );
});
