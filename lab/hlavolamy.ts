/** Lets drops with given likes live for a while and writes down what the goals of puzzles would see in them. */
import { Sim, WIDTH } from '../src/sim/sim';
import { Watcher } from '../src/world/bodies';
import { dishOf, pour, type Shape } from '../src/world/drop';
import { nearness, tallyOf, type Goal, type Tally } from '../src/world/goals';
import { likesOf, PUZZLE_AREA, PUZZLES, recipeOf } from '../src/world/puzzles';
import { countsOf, crowdOf, fixRecipe, type Recipe } from '../src/world/recipe';

const gl = document.querySelector('canvas')!.getContext('webgl2', { alpha: false, antialias: false, depth: false })!;
gl.getExtension('EXT_color_buffer_float');
const CAP = WIDTH * 160;
const sim = new Sim(gl, CAP);

export interface Try {
  /** likes, row by row */
  m: number[];
  seed: number;
  /** other than usual shape, width : height */
  wide?: number;
}
/** Pours all the drops next to each other; returns how many dots of every colour each of them got. */
function lay(list: readonly Try[]): { recipes: Recipe[]; shapes: Shape[]; totals: number[][] } {
  const recipes = list.map((t) => fixRecipe({ species: Math.round(Math.sqrt(t.m.length)), matrix: t.m, weights: new Array(Math.round(Math.sqrt(t.m.length))).fill(1), seed: t.seed }));
  const cols = Math.ceil(Math.sqrt(list.length));
  const shapes: Shape[] = list.map((t, i) => {
    const k = Math.sqrt(t.wide ?? 1.2);
    const r = Math.sqrt(PUZZLE_AREA / 4 / 0.935);
    return { x: (i % cols) * 14.5, y: -Math.floor(i / cols) * 14.5, a: r * k, b: r / k, round: 3.6 };
  });
  sim.forget();
  sim.clear();
  sim.setDishes(recipes.map((r, i) => dishOf(r, shapes[i]!)));
  const state = new Float32Array(CAP * 4);
  const kind = new Uint8Array(CAP * 4).fill(255);
  const totals: number[][] = [];
  let at = 0;
  recipes.forEach((r, i) => {
    const total = Math.round(crowdOf(r, PUZZLE_AREA));
    totals.push(countsOf(r.weights, total));
    const c = pour(r, shapes[i]!, total, i);
    state.set(c.state, at * 4);
    kind.set(c.kind, at * 4);
    at += c.n;
  });
  sim.count = at;
  sim.write(0, state, kind);
  return { recipes, shapes, totals };
}
let steps = 0;
function run(seconds: number): void {
  for (let i = 0; i < seconds * 60; i++, steps++) {
    sim.step();
    if (i % 40 === 39) gl.finish();
  }
}

/** `warm` seconds nobody looks, then `looks` looks in `every` seconds. */
export async function measure(list: Try[], warm = 10, looks = 16, every = 0.25): Promise<Tally[][]> {
  const watcher = new Watcher();
  const { recipes, totals } = lay(list);
  const out: Tally[][] = list.map(() => []);
  const dt = recipes.map((r) => r.physics.dt);
  steps = 0;
  run(warm - 1);
  for (let k = 0; k < looks + 4; k++) {
    run(every);
    const bodies = watcher.look(sim.now(), sim.plane, dt, steps / 60);
    // the first four only teach the watcher who moves how
    if (k >= 4) list.forEach((_, i) => out[i]!.push(tallyOf(bodies.filter((b) => b.dish === i), totals[i]!)));
  }
  return out;
}

export interface Game {
  start: string;
  /** cards as somebody turns them after a while */
  cards: string;
  goal: Goal;
  seed: number;
  wide?: number;
}
const TURN: Record<string, string> = { '0': '+', '+': '-', '-': '0' };
/** Cards after every touch of a finger: one after another, and on the way to "runs away" each passes "likes". */
function touches(start: string, cards: string, seed: number): string[] {
  const out: string[] = [];
  let now = start;
  const wrong = [...cards].map((_, k) => k).filter((k) => cards[k] !== start[k]);
  if (seed & 1) wrong.reverse();
  for (const k of wrong) while (now[k] !== cards[k]) out.push((now = now.slice(0, k) + TURN[now[k]!]! + now.slice(k + 1)));
  return out;
}
/**
 * Plays puzzles the way people do: first the drop as it is given, then one card after another, half a second for every
 * touch. Says how long the wish came true before anybody touched anything, and how many seconds after the last card it
 * was solved (0 = never).
 */
export async function play(list: Game[], warm = 9, long = 26, every = 0.25): Promise<{ before: number; after: number; best: number }[]> {
  const watcher = new Watcher();
  const { recipes, shapes, totals } = lay(list.map((g) => ({ m: likesOf(g.start), seed: g.seed, ...(g.wide ? { wide: g.wide } : {}) })));
  const dt = recipes.map((r) => r.physics.dt);
  const out = list.map(() => ({ before: 0, after: 0, best: 0 }));
  const held = list.map(() => 0);
  steps = 0;
  const look = (use: boolean, t: number): void => {
    const bodies = watcher.look(sim.now(), sim.plane, dt, steps / 60);
    if (!use) return;
    list.forEach((g, i) => {
      const near = nearness(g.goal, tallyOf(bodies.filter((b) => b.dish === i), totals[i]!));
      held[i] = near >= 1 ? held[i]! + every : Math.max(0, held[i]! - every * 1.5);
      const o = out[i]!;
      if (t < 0) o.before = Math.max(o.before, held[i]!);
      else {
        o.best = Math.max(o.best, near);
        if (held[i]! >= 3 && !o.after) o.after = t;
      }
    });
  };
  run(warm);
  for (let k = 0; k < 24; k++) {
    run(every);
    look(k > 3, -1);
  }
  held.fill(0);
  const hands = list.map((g) => touches(g.start, g.cards, g.seed));
  for (let k = 0; hands.some((l) => k < l.length); k++) {
    hands.forEach((l, i) => l[k] && sim.setDish(i, dishOf(recipeOf(l[k]!), shapes[i]!)));
    for (let n = 0; n < 2; n++) {
      run(every);
      look(false, 0);
    }
  }
  for (let t = every; t <= long; t += every) {
    run(every);
    look(true, t);
    if (out.every((o) => o.after)) break;
  }
  return out;
}
Object.assign(window, { measure, play, PUZZLES });
