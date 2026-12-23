/** What a puzzle wants to see in the drop, and how it is recognised. The lab that looks for puzzles uses the same rules. */
import type { Body } from './bodies';
import { kindOf, LAYERED } from './kinds';

/** A look at a drop, only what goals ask about. */
export interface Tally {
  /** creatures by the number of their kind */
  kinds: number[];
  /** round cells by the colour inside × 8 + the colour outside */
  cells: Record<number, number>;
  /** which part of every colour belongs to somebody */
  held: number[];
  /** which part of those belongs to creatures of a single colour */
  pure: number;
  /** creatures that have a fair part of every colour */
  whole: number;
  /** colours that have at least one creature only of their own */
  own: number;
}

export type Goal =
  /** nobody swims alone */
  | { want: 'held' }
  /** creatures of a build, of a nature, or both */
  | { want: 'kind'; build?: number; nature?: number; many: number }
  /** cells with one colour inside and another one around it */
  | { want: 'cell'; core: number; coat: number; many: number }
  /** everybody holds together, but only with his own colour */
  | { want: 'apart' }
  /** creatures made of all the colours */
  | { want: 'together'; many: number }
  /** as many of the eight builds as possible, all at once */
  | { want: 'ark'; many: number }
  /** one colour roams alone, the others hold together */
  | { want: 'loose'; color: number }
  /** two wishes at once */
  | { want: 'both'; a: Goal; b: Goal };

/** `total` = how many dots of every colour there are. */
export function tallyOf(bodies: readonly Body[], total: readonly number[]): Tally {
  const t: Tally = { kinds: new Array<number>(32).fill(0), cells: {}, held: total.map(() => 0), pure: 0, whole: 0, own: 0 };
  let all = 0;
  const own = new Set<number>();
  for (const b of bodies) {
    if (b.n < 10) continue;
    const kind = kindOf(b);
    t.kinds[kind.id]!++;
    const least = b.n * (0.5 / total.length);
    let fair = 0;
    total.forEach((_, c) => {
      t.held[c]! += b.counts[c]!;
      if (b.counts[c]! >= least) fair++;
    });
    all += b.n;
    const top = Math.max(...b.counts);
    if (top >= b.n * 0.94) {
      t.pure += b.n;
      if (b.n >= 26) own.add(b.counts.indexOf(top));
    }
    if (b.n >= 26 && fair === total.length) t.whole++;
    // a coat in four lumps, like the legs of a turtle, is a coat all the same
    if (kind.build.id === 'bunka' || (kind.build.id === 'ameba' && b.layers > LAYERED)) t.cells[b.core * 8 + b.coat] = (t.cells[b.core * 8 + b.coat] ?? 0) + 1;
  }
  t.held = t.held.map((v, c) => v / Math.max(1, total[c]!));
  t.pure = all ? t.pure / all : 0;
  t.own = own.size;
  return t;
}

/** Which of the eight builds live in the drop. */
export const buildsIn = (t: Tally): Set<number> => new Set(t.kinds.flatMap((n, id) => (n ? [id >> 2] : [])));

/** How far it is: 1 = this is it. */
export function nearness(g: Goal, t: Tally): number {
  const { held } = t;
  const low = Math.min(...held);
  switch (g.want) {
    case 'kind': {
      let n = 0;
      for (let id = 0; id < 32; id++) if ((g.build === undefined || id >> 2 === g.build) && (g.nature === undefined || (id & 3) === g.nature) && (g.build !== undefined || id > 3)) n += t.kinds[id]!;
      return Math.min(1, n / g.many);
    }
    case 'cell':
      return Math.min(1, (t.cells[g.core * 8 + g.coat] ?? 0) / g.many);
    case 'together':
      return Math.min(1, t.whole / g.many);
    case 'ark':
      return Math.min(1, buildsIn(t).size / g.many);
    case 'held':
      return Math.min(1, low / 0.9);
    case 'both':
      return Math.min(nearness(g.a, t), nearness(g.b, t));
    case 'apart':
      return Math.min(1, low / 0.8, t.pure / 0.94, t.own / held.length);
    case 'loose': {
      const rest = held.filter((_, c) => c !== g.color);
      return Math.min(1, (1 - held[g.color]!) / 0.88, Math.min(...rest) / 0.8);
    }
  }
}
