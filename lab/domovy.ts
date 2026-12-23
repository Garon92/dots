/**
 * Counts who lives where: three drops of every world, fourteen seconds each. The atlas sends people there.
 *   npx tsx lab/domovy.ts [--jader=6] [--zapsat]      – prints the table, or writes src/world/homes.ts
 */
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { Watcher } from '../src/world/bodies';
import { areaOf } from '../src/world/drop';
import { KINDS, kindOf } from '../src/world/kinds';
import { crowdOf } from '../src/world/recipe';
import { WORLDS } from '../src/world/worlds';
import { Twin } from './twin';

/** about as big as a drop on a computer */
const SHAPE = { x: 0, y: 0, a: 10.4, b: 8.4, round: 3 };
const [SEEDS, WARM, LONG, EVERY] = [3, 12, 14, 0.5];

/** Average number of every kind in one drop of a world. */
function count(world: number, k: number): number[] {
  const recipe = { ...WORLDS[world]!.recipe };
  recipe.seed = (recipe.seed + k * 7919) >>> 0;
  const twin = new Twin(recipe, SHAPE, Math.round(crowdOf(recipe, areaOf(SHAPE))));
  const watcher = new Watcher();
  const out = new Array<number>(32).fill(0);
  // the first looks only teach the watcher who moves how
  twin.run(WARM - 1);
  for (let t = -1; t < LONG; t += EVERY) {
    twin.run(EVERY);
    const bodies = watcher.look(twin.snapshot, twin.plane, [recipe.physics.dt], twin.steps / 60);
    if (t >= 0) for (const b of bodies) if (b.n >= 8) out[kindOf(b).id]! += EVERY / LONG;
  }
  return out;
}

if (!isMainThread) parentPort!.on('message', ([w, k]: [number, number]) => parentPort!.postMessage([w, count(w, k)]));
else {
  const args = process.argv.slice(2);
  const jobs = WORLDS.flatMap((_, w) => Array.from({ length: SEEDS }, (_, k) => [w, k] as const));
  const sums = WORLDS.map(() => new Array<number>(32).fill(0));
  let left = jobs.length;
  const cores = Number(args.find((a) => a.startsWith('--jader='))?.slice(8)) || Math.max(1, cpus().length - 3);
  for (let i = 0; i < cores; i++) {
    const w = new Worker(new URL(import.meta.url), { execArgv: ['--import', 'tsx'] });
    const next = (): void => {
      const job = jobs.shift();
      if (job) w.postMessage(job);
      else void w.terminate();
    };
    w.on('message', ([at, n]: [number, number[]]) => {
      n.forEach((v, k) => (sums[at]![k]! += v / SEEDS));
      if (!--left) end();
      next();
    });
    next();
  }
  const end = (): void => {
    const table = WORLDS.map((w, i) => ({ w, list: sums[i]!.map((v, k) => [k, v >= 10 ? Math.round(v) : Math.round(v * 10) / 10] as const).filter(([, v]) => v >= 0.3).sort((a, b) => b[1] - a[1]) }));
    if (!args.includes('--zapsat')) {
      for (const { w, list } of table) console.log(`${w.name.padEnd(15)} ${list.map(([k, v]) => `${KINDS[k]!.name} ${v}`).join(', ')}`);
      const nowhere = KINDS.filter((k) => !table.some(({ list }) => list.some(([id]) => id === k.id)));
      console.log(`Nobody has seen: ${nowhere.map((k) => k.name).join(', ') || '–'}`);
      return;
    }
    writeFileSync(
      new URL('../src/world/homes.ts', import.meta.url),
      `/**
 * Who lives where. Counted by the watcher himself: three drops of every world, fourteen seconds each (lab/domovy.ts).
 * World → kinds with the average number of them, the commonest first.
 */
export const HOMES: Readonly<Record<string, readonly (readonly [kind: number, many: number])[]>> = {
${table.map(({ w, list }) => `  ${w.id}: [${list.map(([k, v]) => `[${k}, ${v}]`).join(', ')}],`).join('\n')}
};
`,
    );
  };
}
