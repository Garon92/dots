/**
 * Goes through puzzles and finds out which cards solve them and how few are enough:
 *   npx tsx lab/overit.ts [ids] [--soubor=candidates.json] [--jader=6]
 * A file holds a list of { id, start, fixed?, goal, par }. Without it, the puzzles of the game are checked.
 */
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import type { Goal } from '../src/world/goals';
import { PUZZLES, type Sign } from '../src/world/puzzles';
import { attempt, tries, WIDE, type Result, type Try } from './zkouska';

interface Row {
  id: string;
  start: string;
  fixed?: string;
  goal: Goal;
  par: number;
  ways?: readonly string[];
}

if (!isMainThread) parentPort!.on('message', ({ i, job }: { i: number; job: Try }) => parentPort!.postMessage({ i, r: attempt(job) }));
else await main();

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const value = (name: string): string | undefined => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
  const only = args.find((a) => !a.startsWith('--'))?.split(',');
  const file = value('soubor');
  const rows: Row[] = file ? (JSON.parse(readFileSync(file, 'utf8')) as Row[]) : [...PUZZLES];
  const team = Array.from({ length: Number(value('jader')) || Math.max(1, cpus().length - 3) }, () => new Worker(new URL(import.meta.url), { execArgv: ['--import', 'tsx'] }));

  /** Everybody takes a try as soon as he is free. */
  const all = (jobs: Try[]): Promise<Result[]> =>
    new Promise((done) => {
      const out: Result[] = [];
      let [next, left] = [0, jobs.length];
      if (!left) return done(out);
      const give = (w: Worker): void => {
        if (next < jobs.length) w.postMessage({ i: next, job: jobs[next++]! });
      };
      for (const w of team) {
        w.removeAllListeners('message');
        w.on('message', ({ i, r }: { i: number; r: Result }) => {
          out[i] = r;
          if (--left) give(w);
          else done(out);
        });
        give(w);
      }
    });
  const rate = async (row: Row, list: string[]): Promise<{ cards: string; ok: number; mean: number }[]> => {
    const r = await all(list.flatMap((cards) => tries({ ...row, cards })));
    return list.map((cards, i) => {
      const good = r.slice(i * WIDE.length, (i + 1) * WIDE.length).filter((x) => x.after);
      return { cards, ok: good.length, mean: good.reduce((a, x) => a + x.after, 0) / Math.max(1, good.length) };
    });
  };
  const say = (w: { cards: string; ok: number; mean: number }): string => `${w.cards} ${w.ok}/5 ${w.mean.toFixed(1)}s`;

  for (const row of rows) {
    if (only && !only.includes(row.id)) continue;
    const t0 = Date.now();
    const before = (await all(tries({ ...row, cards: row.start }))).map((r) => r.before);
    const known = await rate(row, [...(row.ways ?? [])]);
    console.log(`${row.id} ${row.start} | start ${before.join(' ')}${before.some((b) => b >= 3) ? ' SOLVES ITSELF' : ''}${known.length ? ` | known: ${known.map(say).join('; ')}` : ''}`);
    if (args.includes('--jen-zname')) continue;
    const free = [...row.start].map((_, i) => i).filter((i) => row.fixed?.[i] !== 'x');
    for (let d = 1; d <= row.par; d++) {
      const list: string[] = [];
      const go = (from: number, left: number, cards: string): void => {
        if (!left) return void list.push(cards);
        for (let k = from; k <= free.length - left; k++) for (const s of '0+-' as unknown as Iterable<Sign>) if (s !== row.start[free[k]!]) go(k + 1, left - 1, cards.slice(0, free[k]!) + s + cards.slice(free[k]! + 1));
      };
      go(0, d, row.start);
      const first = await all(list.map((cards, i) => ({ start: row.start, cards, goal: row.goal, seed: 31 + (i % 7) * 613, wide: WIDE[i % 3]! })));
      const rated = await rate(row, list.filter((_, i) => first[i]!.after));
      const sure = rated.filter((w) => w.ok >= 4).sort((a, b) => b.ok - a.ok || a.mean - b.mean);
      console.log(`  ${d}: ${list.length} ways, sure ${sure.map(say).join('; ') || '—'}, sometimes ${rated.filter((w) => w.ok < 4).map((w) => `${w.cards} ${w.ok}`).join(' ') || '—'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      if (sure.length) break;
    }
  }
  process.exit(0);
}
