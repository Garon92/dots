/** One try at a puzzle the way the game does it, on the processor: first the drop as it is given, then all the cards at once. */
import { Watcher } from '../src/world/bodies';
import { nearness, tallyOf, type Goal } from '../src/world/goals';
import { PUZZLE_AREA, recipeOf } from '../src/world/puzzles';
import { countsOf, crowdOf } from '../src/world/recipe';
import { Twin } from './twin';

export interface Try {
  start: string;
  /** the cards after somebody has turned them */
  cards: string;
  goal: Goal;
  seed: number;
  /** width : height of the drop, it is different on every screen */
  wide: number;
  /** how long to wait, seconds */
  long?: number;
}
export interface Result {
  /** how long the wish was true before anybody touched anything */
  before: number;
  /** seconds to the solution, 0 = it never came */
  after: number;
  /** how close it was */
  best: number;
}
/** seconds everything must stay as it was wished, as in the game */
const HOLD = 3;

export function attempt({ start, cards, goal, seed, wide, long = 26 }: Try): Result {
  const recipe = recipeOf(start, seed);
  const total = Math.round(crowdOf(recipe, PUZZLE_AREA));
  const totals = countsOf(recipe.weights, total);
  const [k, r] = [Math.sqrt(wide), Math.sqrt(PUZZLE_AREA / 4 / 0.935)];
  const twin = new Twin(recipe, { x: 0, y: 0, a: r * k, b: r / k, round: 3.6 }, total);
  const watcher = new Watcher();
  const out: Result = { before: 0, after: 0, best: 0 };
  let held = 0;
  const look = (): number => {
    twin.run(0.25);
    const near = nearness(goal, tallyOf(watcher.look(twin.snapshot, twin.plane, [recipe.physics.dt], twin.steps / 60), totals));
    held = near >= 1 ? held + 0.25 : Math.max(0, held - 0.375);
    return near;
  };
  twin.run(9);
  for (let i = 0; i < 24; i++) {
    look();
    // the first looks only teach the watcher who moves how
    if (i < 4) held = 0;
    out.before = Math.max(out.before, held);
  }
  if (start === cards) return out;
  held = 0;
  twin.become(recipeOf(cards));
  for (let t = 0.25; t <= long; t += 0.25) {
    out.best = Math.max(out.best, look());
    if (held < HOLD) continue;
    out.after = t;
    break;
  }
  return out;
}
/** the same tries for everybody: other seeds and other screens */
export const WIDE = [1.3, 0.75, 1.6, 1, 0.65];
export const tries = (o: Pick<Try, 'start' | 'cards' | 'goal'>, many = 5): Try[] => Array.from({ length: many }, (_, k) => ({ ...o, seed: 5003 + k * 1409, wide: WIDE[k % WIDE.length]! }));
