/** Which drop sounds how. Keys and moods were chosen by hand, a drop of your own gets them from its numbers. */
import type { Recipe } from '../world/recipe.ts';
import { dice } from '../world/rng.ts';
import type { BandId } from './bands.ts';
import { compose, type Piece, type Score } from './compose.ts';
import type { Mode, TuneId } from './tunes.ts';

const [C, Cis, D, Es, E, F, Fis, G, As, A, B, H] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

type Row = readonly [band: BandId, tune: TuneId, mode: Mode, key: number, bpm: number, figure: number, groove: number];
export const DROPS: Record<string, Row> = {
  // a puddle after the rain
  mikrobi: ['louze', 'bublina', 'dur', G, 88, 0, 0],
  hvezdice: ['louze', 'prach', 'lydie', F, 76, 2, 2],
  slunicka: ['louze', 'slunce', 'dur', D, 84, 1, 0],
  panacci: ['louze', 'kroky', 'mixo', G, 104, 3, 3],
  ouska: ['louze', 'kulicky', 'dur', A, 96, 4, 1],
  stuzky: ['louze', 'mlynek', 'dorie', D, 92, 0, 1],
  // the pond
  rybicky: ['rybnik', 'proud', 'dur', D, 92, 1, 1],
  ameby: ['rybnik', 'hloubka', 'moll', A, 66, 2, 2],
  vazky: ['rybnik', 'vazka', 'mixo', G, 112, 2, 0],
  zelvicky: ['rybnik', 'ukolebavka', 'dur', F, 80, 1, 2],
  zizaly: ['rybnik', 'houpacka', 'dur', C, 100, 0, 1],
  brouci: ['rybnik', 'slunce', 'mixo', A, 80, 6, 3],
  // the kitchen sink
  bonbony: ['drez', 'kroky', 'dur', C, 112, 0, 0],
  melouny: ['drez', 'kulicky', 'mixo', F, 100, 3, 1],
  oka: ['drez', 'houpacka', 'dur', G, 108, 3, 0],
  precliky: ['drez', 'mlynek', 'mixo', D, 100, 5, 3],
  cukrkandl: ['drez', 'ukolebavka', 'lydie', D, 88, 2, 2],
  vcely: ['drez', 'bublina', 'mixo', C, 108, 6, 1],
  // the sea
  utes: ['more', 'prach', 'lydie', D, 66, 0, 2],
  hejna: ['more', 'proud', 'dorie', E, 88, 1, 1],
  krabi: ['more', 'kroky', 'dorie', D, 92, 4, 3],
  kosti: ['more', 'mesic', 'moll', D, 70, 2, 0],
  hlavouni: ['more', 'hloubka', 'moll', E, 64, 5, 2],
  perlorodky: ['more', 'ukolebavka', 'dur', C, 72, 0, 0],
  // the soil
  blechy: ['puda', 'kulicky', 'dorie', D, 112, 7, 1],
  koralky: ['puda', 'mlynek', 'moll', C, 104, 2, 1],
  prstynky: ['puda', 'houpacka', 'dur', D, 96, 5, 0],
  cvrnkacky: ['puda', 'kulicky', 'dur', C, 104, 4, 3],
  klobouky: ['puda', 'kroky', 'mixo', D, 96, 3, 0],
  krajka: ['puda', 'vazka', 'dorie', E, 92, 0, 2],
  // from somewhere else
  planety: ['odjinud', 'prach', 'lydie', C, 70, 2, 2],
  molekuly: ['odjinud', 'bublina', 'dur', D, 84, 5, 1],
  talire: ['odjinud', 'mesic', 'lydie', E, 84, 4, 1],
  mapa: ['odjinud', 'hloubka', 'moll', D, 70, 1, 0],
  otisk: ['odjinud', 'mesic', 'moll', C, 74, 7, 2],
  mlynek: ['odjinud', 'mlynek', 'dorie', E, 96, 1, 3],
};
const score = ([band, tune, mode, key, bpm, figure, groove]: Row): Score => ({ band, tune, mode, key, bpm, figure, groove });

/** Songs of pages. */
export const PAGES = {
  titul: compose('titul', score(['louze', 'titul', 'lydie', F, 104, 1, 0])),
  atlas: compose('atlas', score(['drez', 'titul', 'lydie', F, 76, 0, 2])),
  slechteni: compose('slechteni', score(['rybnik', 'houpacka', 'dur', D, 108, 4, 1])),
  hlavolam: compose('hlavolam', score(['puda', 'hlavolam', 'dorie', D, 92, 2, 3])),
} as const satisfies Record<string, Piece>;
export type PageSong = keyof typeof PAGES;

/** What moods suit which tune; everything here was checked for wrong notes, see tests/audio.test.ts */
const FREE: readonly (readonly [TuneId, readonly Mode[]])[] = [
  ['bublina', ['dur', 'mixo', 'dorie']],
  ['houpacka', ['dur']],
  ['slunce', ['dur', 'mixo', 'dorie', 'moll']],
  ['kroky', ['dur', 'mixo', 'dorie']],
  ['mesic', ['moll', 'lydie']],
  ['vazka', ['mixo', 'dorie', 'moll']],
  ['proud', ['dur', 'mixo', 'dorie', 'moll', 'lydie']],
  ['hloubka', ['moll']],
  ['kulicky', ['dur', 'mixo', 'dorie', 'moll']],
  ['mlynek', ['mixo', 'dorie', 'moll']],
  ['prach', ['lydie']],
  ['ukolebavka', ['dur', 'lydie', 'mixo', 'dorie']],
];
const SAD = new Set<Mode>(['dorie', 'moll']);
/** keys every band can sing */
const KEYS: Record<BandId, readonly number[]> = { louze: [C, Cis, F, Fis, G, As, A, B, H], rybnik: [C, Cis, D, F, Fis, G, As, A], drez: [C, Cis, D, Es, F, G, As, A], more: [C, Cis, D, Es, E, F, A, B, H], puda: [C, Cis, D, Es, E, B, H], odjinud: [C, Cis, D, Es, E, F, B, H] };

/** The music of a drop nobody has named: the likes choose the mood, the water the pace. */
export function scoreOf(r: Recipe): Score {
  let h = 2166136261;
  for (const v of r.matrix) h = Math.imul(h ^ (Math.round(v * 100) + 128), 16777619);
  const rng = dice(h);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;
  const n = r.matrix.length;
  const love = r.matrix.reduce((a, b) => a + b, 0) / n;
  // who wants what does not get it: a restless drop
  let chase = 0;
  for (let i = 0; i < r.species; i++) for (let j = 0; j < i; j++) chase += Math.abs(r.matrix[i * r.species + j]! - r.matrix[j * r.species + i]!);
  chase /= Math.max(1, (r.species * (r.species - 1)) / 2);
  const wild = Math.min(1, chase * 0.6 + r.physics.force / 60 + r.physics.friction * 0.25);
  const sad = love < -0.12 ? rng() < 0.75 : rng() < 0.25;
  const [tune, modes] = pick(FREE.filter(([, m]) => m.some((x) => SAD.has(x) === sad)));
  const band = pick<BandId>(['louze', 'rybnik', 'drez', 'more', 'puda', 'odjinud']);
  return { band, tune, mode: pick(modes.filter((x) => SAD.has(x) === sad)), key: pick(KEYS[band]), bpm: Math.round(64 + wild * 44 + rng() * 8), figure: Math.floor(rng() * 8), groove: Math.floor(rng() * 4) };
}

const made = new Map<string, Piece>();
/** The song of a drop; the same drop always gets the same one. */
export function songOf(r: Recipe, world?: string): Piece {
  const id = world ?? `${r.species}:${r.matrix.join()}`;
  let s = made.get(id);
  if (!s) {
    const row = world ? DROPS[world] : undefined;
    s = compose(id, row ? score(row) : scoreOf(r), r);
    if (made.size > 60) made.clear();
    made.set(id, s);
  }
  return s;
}
