import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/sim/sim';
import { HOMES } from '../src/world/homes';
import { colorsOf, Watcher, type Body } from '../src/world/bodies';
import { buildsIn, nearness, tallyOf, type Goal } from '../src/world/goals';
import { BUILDS, KINDS, kindOf, NATURES } from '../src/world/kinds';
import { dice } from '../src/world/rng';
import { WORLDS } from '../src/world/worlds';
import { pressed, revived } from '../src/save';
import { talk } from '../src/ui/talk';

const PLANE = { x: -12, y: -12, w: 24, h: 24 };
type Dot = readonly [x: number, y: number, color: number];

/** a creature made by hand: dots spread evenly over a shape */
function make(n: number, shape: (u: number, v: number) => Dot | null): Dot[] {
  const rng = dice(n);
  const out: Dot[] = [];
  while (out.length < n) {
    const d = shape(rng() * 2 - 1, rng() * 2 - 1);
    if (d) out.push(d);
  }
  return out;
}
const disc = (r: number, color: (d: number, x: number, y: number) => number) => (u: number, v: number): Dot | null => (u * u + v * v < 1 ? [u * r, v * r, color(Math.hypot(u, v), u, v)] : null);

/** Lets it live for a second and a half; `move` says where a dot is at the time t and how fast. */
function watch(dots: readonly Dot[], move: (d: Dot, t: number, i: number) => readonly [number, number, number, number] = ([x, y]) => [x, y, 0, 0]): Body[] {
  const w = new Watcher();
  let bodies: Body[] = [];
  for (let t = 0; t < 2.4; t += 0.15) {
    const s: Snapshot = { state: new Float32Array(dots.length * 4), kind: new Uint8Array(dots.length * 4), n: dots.length };
    dots.forEach((d, i) => {
      // speeds in the drop are reaches per step of the law
      const [x, y, vx, vy] = move(d, t, i);
      s.state.set([x, y, vx / 60, vy / 60], i * 4);
      s.kind.set([d[2], 0, 0, 0], i * 4);
    });
    bodies = w.look(s, PLANE, [1], t);
  }
  return bodies;
}
const only = (dots: readonly Dot[], move?: Parameters<typeof watch>[1]): Body => {
  const b = watch(dots, move);
  expect(b).toHaveLength(1);
  return b[0]!;
};
const name = (b: Body): string => kindOf(b).name;

const ball = make(130, disc(0.62, () => 0));
const egg = make(130, disc(0.62, (d) => (d < 0.62 ? 2 : 1)));
const train = make(150, (u, v) => [u * 2, v * 0.28, Math.floor((u + 1) * 3) % 2]);
const worm = make(150, (u, v) => [u * 2, v * 0.28, 1]);
const donut = make(260, (u, v) => (Math.hypot(u, v) < 1 && Math.hypot(u, v) > 0.66 ? [u * 1.5, v * 1.5, 0] : null));
const giant = make(900, disc(1.9, () => 3));

describe('tvorové', () => {
  it('pozná stavbu těla', () => {
    expect(name(only(make(12, disc(0.2, () => 0))))).toBe('Zrnko');
    expect(name(only(ball))).toBe('Knedlík');
    const e = only(egg);
    expect(name(e)).toBe('Vajíčko');
    expect([e.core, e.coat]).toEqual([2, 1]);
    expect(name(only(train))).toBe('Housenka');
    expect(name(only(worm))).toBe('Žížala');
    expect(name(only(donut))).toBe('Kobliha');
    expect(name(only(giant))).toBe('Ostrov');
  });

  it('obr s pár dírami je pořád obr, obr kolem jedné velké je kobliha', () => {
    const gaps = [[-1, -0.7], [1.1, -0.5], [0, 1.2]] as const;
    const maze = only(make(1300, (u, v) => (Math.hypot(u, v) < 1 && gaps.every(([x, y]) => Math.hypot(u * 2.4 - x, v * 2.4 - y) > 0.72) ? [u * 2.4, v * 2.4, 0] : null)));
    expect(maze.hole).toBeGreaterThan(0.055);
    expect(name(maze)).toBe('Ostrov');
    expect(name(only(make(1300, (u, v) => (Math.hypot(u, v) < 1 && Math.hypot(u, v) > 0.62 ? [u * 2.9, v * 2.9, 0] : null))))).toBe('Kobliha');
  });

  it('pozná povahu', () => {
    const swim = ([x, y]: Dot, t: number) => [x - 3 + t * 1.5, y, 1.5, 0] as const;
    expect(name(only(ball, swim))).toBe('Pulec');
    expect(name(only(giant, swim))).toBe('Velryba');
    const turn = (w: number) => ([x, y]: Dot, t: number) => {
      const [c, s] = [Math.cos(w * t), Math.sin(w * t)];
      const [a, b] = [x * c - y * s, x * s + y * c];
      return [a, b, -b * w, a * w] as const;
    };
    expect(name(only(ball, turn(3)))).toBe('Káča');
    expect(name(only(train, turn(-1.5)))).toBe('Vrtule');
    const boil = ([x, y]: Dot, _: number, i: number) => [x, y, Math.cos(i * 2.4) * 4, Math.sin(i * 2.4) * 4] as const;
    expect(name(only(ball, boil))).toBe('Třasořitka');
  });

  it('drží si svoje číslo, i když se hýbe, a dva vedle sebe si nesplete', () => {
    const two = [...ball.map(([x, y]) => [x - 3, y, 0] as const), ...ball.map(([x, y]) => [x + 3, y, 1] as const)];
    const w = new Watcher();
    const ids = new Set<string>();
    for (let t = 0; t < 3; t += 0.15) {
      const s: Snapshot = { state: new Float32Array(two.length * 4), kind: new Uint8Array(two.length * 4), n: two.length };
      two.forEach(([x, y, c], i) => {
        s.state.set([x, y + (c ? t : -t), 0, (c ? 1 : -1) / 60], i * 4);
        s.kind[i * 4] = c;
      });
      const b = w.look(s, PLANE, [1], t).sort((p, q) => p.x - q.x);
      expect(b).toHaveLength(2);
      ids.add(b.map((q) => `${colorsOf(q)}:${q.id}`).join());
    }
    expect(ids.size).toBe(1);
  });

  it('do atlasu se vejde celý a vypadá stejně', () => {
    const w = new Watcher();
    const s: Snapshot = { state: new Float32Array(egg.length * 4), kind: new Uint8Array(egg.length * 4), n: egg.length };
    egg.forEach(([x, y, c], i) => (s.state.set([x + 2, y - 1, 0, 0], i * 4), (s.kind[i * 4] = c)));
    const [b] = w.look(s, PLANE, [1], 0);
    const p = pressed(b!, s);
    const back = revived(p);
    expect(p.n).toBe(b!.dots.length);
    expect(back.n).toBe(p.n);
    b!.dots.forEach((d, i) => {
      expect(back.state[i * 4]!).toBeCloseTo(s.state[d * 4]! - b!.x, 2);
      expect(back.kind[i * 4]).toBe(s.kind[d * 4]);
    });
    // of a giant only so many dots are kept that it does not fill the memory
    const g = make(4000, disc(4, () => 0));
    const gs: Snapshot = { state: new Float32Array(g.length * 4), kind: new Uint8Array(g.length * 4), n: g.length };
    g.forEach(([x, y], i) => gs.state.set([x, y, 0, 0], i * 4));
    const big = pressed(new Watcher().look(gs, PLANE, [1], 0)[0]!, gs);
    expect(big.n).toBeLessThanOrEqual(1400);
    expect(big.dots.length).toBeLessThan(6000);
  });
});

describe('soustava', () => {
  it('32 druhů, každý má jméno, čtvrtý pád, větu a latinu', () => {
    expect(KINDS).toHaveLength(32);
    expect(new Set(KINDS.map((k) => k.name)).size).toBe(32);
    expect(new Set(KINDS.map((k) => k.latin)).size).toBe(32);
    KINDS.forEach((k, i) => {
      expect(k.id).toBe(i);
      expect(BUILDS.indexOf(k.build) * 4 + NATURES.indexOf(k.nature)).toBe(i);
      expect(k.note).toMatch(/^[A-ZÁ-Ž].*[.?]$/);
      expect(k.whom[0]).toBe(k.whom[0]!.toLowerCase());
    });
  });

  it('každý druh někde žije, jen kolotoč se musí vyšlechtit', () => {
    const at = new Set(Object.values(HOMES).flatMap((l) => l.map(([k]) => k)));
    expect(KINDS.filter((k) => !at.has(k.id)).map((k) => k.name)).toEqual(['Kolotoč']);
    expect(Object.keys(HOMES).sort()).toEqual(WORLDS.map((w) => w.id).sort());
    for (const list of Object.values(HOMES)) expect([...list].sort((a, b) => b[1] - a[1])).toEqual(list);
  });

  it('přírodovědec o nikom nemlčí a neopakuje se', () => {
    for (const k of KINDS) {
      const said = Array.from({ length: 12 }, () => talk(k));
      said.forEach((s, i) => expect(s.length > 1 && s !== said[i - 1]).toBe(true));
    }
  });
});

describe('přání hlavolamů', () => {
  const total = [130, 130, 130];
  const tally = (...bodies: Body[]) => tallyOf(bodies, total);
  it('spočítá tvory podle stavby, povahy i barev', () => {
    const want = (g: Goal, ...b: Body[]) => nearness(g, tally(...b));
    const [e, t] = [only(egg), only(train)];
    expect(want({ want: 'kind', build: 3, many: 2 }, t)).toBe(0.5);
    expect(want({ want: 'kind', build: 3, many: 2 }, t, t)).toBe(1);
    expect(want({ want: 'kind', build: 3, nature: 1, many: 1 }, t)).toBe(0);
    expect(want({ want: 'cell', core: 2, coat: 1, many: 1 }, e)).toBe(1);
    expect(want({ want: 'cell', core: 1, coat: 2, many: 1 }, e)).toBe(0);
    expect(want({ want: 'both', a: { want: 'kind', build: 3, many: 1 }, b: { want: 'cell', core: 2, coat: 1, many: 2 } }, t, e)).toBe(0.5);
  });
  it('na archu patří každý tvar jednou, další stejný už nepomůže', () => {
    const [e, t, d] = [only(egg), only(train), only(donut)];
    expect(buildsIn(tally(e, t, e))).toEqual(new Set([2, 3]));
    expect(nearness({ want: 'ark', many: 3 }, tally(e, e, e))).toBeCloseTo(1 / 3);
    expect(nearness({ want: 'ark', many: 3 }, tally(e, t, d))).toBe(1);
  });
  it('pozná, kdo zůstal sám a kdo se s nikým nemíchá', () => {
    const one = (c: number) => only(make(130, disc(0.62, () => c)));
    const all = tally(one(0), one(1), one(2));
    expect(nearness({ want: 'held' }, all)).toBe(1);
    expect(nearness({ want: 'apart' }, all)).toBe(1);
    expect(nearness({ want: 'held' }, tally(one(0), one(1)))).toBe(0);
    expect(nearness({ want: 'loose', color: 2 }, tally(one(0), one(1)))).toBe(1);
    expect(nearness({ want: 'loose', color: 2 }, all)).toBe(0);
    const mixed = only(make(130, disc(0.62, (_, x) => (x < -0.3 ? 0 : x < 0.3 ? 1 : 2))));
    expect(nearness({ want: 'together', many: 1 }, tally(mixed))).toBe(1);
    expect(nearness({ want: 'apart' }, tally(mixed))).toBeLessThan(0.5);
  });
});
