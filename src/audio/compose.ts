/**
 * Music out of a recipe. The tune, the key and the band come from the world or from its numbers; in the middle of every
 * song the colours play alone: each has a loop of its own length, and whoever likes somebody comes in right behind him.
 */
import { arp, bass, hold, part, voicing, type Chord, type Note, type Part, type Section, type Song } from '../kit/game/audio/score.ts';
import { dice, type Rng } from '../world/rng.ts';
import { BANDS, type BandId } from './bands.ts';
import { chordsOf, SCALES, sing, TUNES, type Mode, type TuneId } from './tunes.ts';

export interface Score {
  band: BandId;
  tune: TuneId;
  mode: Mode;
  /** pitch class of the first step, 0 = C */
  key: number;
  bpm: number;
  /** which broken chord goes under it, and which rhythm */
  figure?: number;
  groove?: number;
}
/** What the middle part needs to know about a drop. */
export interface Likes {
  species: number;
  matrix: readonly number[];
  weights: readonly number[];
  seed: number;
}

/** Broken chords, eighths: numbers pick voices from the lowest. */
const FIGURES: Record<3 | 4, readonly string[]> = {
  4: ['0 2 1 2 3 2 1 2', '0 1 2 3 4 3 2 1', '0 . 2 . 3 . 2 .', '0 2 3 . 1 2 3 .', '0 . . 2 . . 3 .', '0 1 2 4 . 3 . 2', '0 3 2 3 1 3 2 3', '. 0 2 3 . 1 3 2'],
  3: ['0 2 3 4 3 2', '0 . 2 3 2 .', '0 1 2 3 4 3', '0 . 1 2 . 3', '. 1 2 3 2 1', '0 3 1 3 2 3', '0 2 4 . 3 .', '0 . 3 . 2 .'],
};
const BASSES: Record<3 | 4, readonly string[]> = { 4: ['1 - - -', '1 - 5 -', '1 - - 5', '1 . 5 .'], 3: ['1 - -', '1 - 5', '1 - -', '1 . 5'] };
/** Rhythms: low, high, shaker, drops; sixteenths in a 4/4 bar, eighths in a 3/4 one. */
const GROOVES: Record<3 | 4, readonly (readonly [string, string, string, string])[]> = {
  4: [
    ['x.........o.....', '....x.......x...', 'o.x.o.x.o.x.o.x.', 'x.......x..x....'],
    ['x.....x...x.....', '...x..x....x..x.', 'x.o.x.o.x.o.x.o.', '..x.......x...x.'],
    ['x.......o.x.....', '....x..o....x...', 'o.o.x.o.o.o.x.o.', 'x..x..x.........'],
    ['x...x...x...x...', '..x...x...x...x.', '....x.......x...', '......x.......x.'],
  ],
  3: [
    ['x.....', '..x.x.', 'o.x.x.', 'x....x'],
    ['x..o..', '..x..x', 'x.o.o.', '...x.x'],
    ['x.....', '....x.', '..o.x.', 'x.x...'],
    ['x...o.', '..x...', 'o.o.x.', '.x...x'],
  ],
};

/** Notes that hold the chords together from below: from each chord the one that is nearest to the last. */
function thread(chords: readonly Chord[], from: number, vel: number): Note[] {
  let at = from;
  return chords.map((c) => {
    const third = c.tones[1]!;
    const tones = [third, c.tones[3] ?? c.tones[2]!, c.tones[2]!];
    let best = at;
    let cost = Infinity;
    tones.forEach((pc, i) => {
      for (const n of [-1, 0, 1].map((o) => at + (((pc - at) % 12) + 12) % 12 + o * 12)) {
        const w = Math.abs(n - at) + Math.abs(n - from) * 0.35 + i * 0.8;
        if (w < cost) [cost, best] = [w, n];
      }
    });
    at = best;
    return { t: c.t, d: c.d * 0.96, n: best, v: vel };
  });
}

/** Two or three high notes at the end of every other bar. */
function sparks(chords: readonly Chord[], meter: number, center: number, rng: Rng, every = 2): Note[] {
  const out: Note[] = [];
  for (const c of chords) {
    const bar = Math.round(c.t / meter);
    if (c.t % meter > 1e-6 || bar % every !== every - 1) continue;
    const v = voicing(c, center, 3);
    const n = 2 + Math.floor(rng() * 2);
    const start = c.d - n * 0.5;
    for (let i = 0; i < n; i++) out.push({ t: c.t + start + i * 0.5, d: 0.9, n: v[(i + bar) % 3]!, v: 0.42 + 0.12 * rng() });
  }
  return out;
}

/** Every colour walks in its own circle. */
function circles(chords: readonly Chord[], beats: number, r: Likes, band: BandId, rng: Rng): Part[] {
  const { cells } = BANDS[band];
  const lengths = [5, 7, 8, 6, 11, 9, 10, 13];
  const turn = Math.floor(rng() * lengths.length);
  const sum = r.weights.reduce((a, b) => a + b, 0) || 1;
  const starts: number[] = [];
  const parts: Part[] = [];
  const n = Math.min(6, r.species);
  for (let i = 0; i < n; i++) {
    const cell = cells[i % cells.length]!;
    const center = cell.center + (i >= cells.length ? 7 : 0);
    const loop = lengths[(turn + i * 3) % lengths.length]!;
    // whom does it like the most, and whom does it run from
    let [friend, best] = [-1, 0.3];
    let [foe, worst] = [-1, -0.3];
    for (let j = 0; j < i; j++) {
      const like = r.matrix[i * r.species + j]!;
      if (like > best) [friend, best] = [j, like];
      if (like < worst) [foe, worst] = [j, like];
    }
    const start = friend >= 0 ? starts[friend]! + 1 : foe >= 0 ? starts[foe]! + 4 : Math.floor(rng() * loop);
    starts.push(start % 16);
    const self = r.matrix[i * r.species + i]!;
    // who likes its own kind stays close together, who does not leaps around
    const count = 2 + Math.floor(rng() * 2) + (self > 0.2 ? 1 : 0);
    const walk = Array.from({ length: count }, (_, k) => (self > 0 ? k % 3 : [0, 3, 1, 4][k % 4]!));
    const gaps = Array.from({ length: count }, () => (rng() < 0.7 ? 1 : 2));
    const loud = 0.42 + 0.3 * Math.min(1, (r.weights[i]! / sum) * n * 0.7);
    const notes: Note[] = [];
    for (let t = (start % loop) - loop; t < beats * 2; t += loop) {
      let at = t;
      for (let k = 0; k < count; k++) {
        const b = at / 2;
        if (b >= 0 && b < beats - 0.01) {
          const c = chords.find((x) => b >= x.t - 1e-6 && b < x.t + x.d - 1e-6)!;
          const v = voicing(c, center, 3);
          const p = walk[k]!;
          notes.push({ t: b, d: 1.1, n: v[p % 3]! + (p >= 3 ? 12 : 0), v: loud * (1 - k * 0.09) });
        }
        at += gaps[k]!;
      }
    }
    parts.push(part(`c${i}`, notes));
  }
  return parts;
}

const section = (meter: number, chords: Chord[], parts: Part[]): Section => {
  const last = chords[chords.length - 1]!;
  for (const p of parts) p.notes.sort((a, b) => a.t - b.t);
  return { meter, chords, beats: last.t + last.d, parts };
};
/** The first bars of a progression. */
const bars = (chords: readonly Chord[], n: number, meter: number): Chord[] => chords.filter((c) => c.t < n * meter - 1e-6);

/** The lowest first step a player likes. */
export const rootFor = (low: number, key: number): number => low + ((((key - low) % 12) + 12) % 12);

export interface Piece extends Song {
  /** who has to be here before it starts */
  band: BandId;
}

export function compose(id: string, s: Score, likes?: Likes): Piece {
  const tune = TUNES[s.tune];
  const { meter } = tune;
  const scale = SCALES[s.mode];
  const band = BANDS[s.band];
  const rng = dice((likes?.seed ?? 1) ^ (s.key * 7919 + s.bpm * 104729));
  const [a, b] = [chordsOf(tune.a[0], meter, s.key, scale), chordsOf(tune.b[0], meter, s.key, scale)];
  const figure = FIGURES[meter][(s.figure ?? 0) % 8]!;
  const lead = rootFor(band.lead, s.key);
  const second = rootFor(band.second, s.key);
  const tops = rootFor(band.tops, s.key);
  const groove = GROOVES[meter][(s.groove ?? 0) % 4]!;
  const low = BASSES[meter][(s.groove ?? 0) % 4]!;

  const pad = (c: readonly Chord[], vel = 0.5): Part => part('pad', hold(c, { center: band.pad, voices: 3, vel }));
  const broken = (c: readonly Chord[], vel = 0.5): Part => part('arp', arp(c, figure, { center: band.arp, voices: 4, vel, hold: 1.4 }));
  const ground = (c: readonly Chord[]): Part => part('bass', bass(c, low, { low: 31, vel: 0.62, gate: 0.94 }));
  const beat = (c: readonly Chord[], quiet = 1): Part[] => {
    const end = c[c.length - 1]!;
    const beats = end.t + end.d;
    const step = meter === 3 ? 0.5 : 0.25;
    return groove.map((line, k) => {
      const notes: Note[] = [];
      for (let i = 0; i * step < beats - 1e-6; i++) {
        const x = line[i % line.length];
        if (x && x !== '.') notes.push({ t: i * step, d: step, n: 0, v: (x === 'o' ? 0.4 : 0.68) * quiet });
      }
      return part(`p${k + 1}`, notes);
    });
  };

  // a few seconds of chords, then somebody has to start singing
  const intro = bars(b, (2 * meter * 60) / s.bpm < 3.7 ? 4 : 2, meter);
  const head = bars(a, 4, meter);
  const mid = [...a.filter((c) => c.t < 8 * meter - 1e-6)];
  const midEnd = mid[mid.length - 1]!.t + mid[mid.length - 1]!.d;
  const sections: Record<string, Section> = {
    I: section(meter, intro, [pad(intro, 0.42), broken(intro, 0.42), part('tops', sparks(intro, meter, tops + 4, rng))]),
    A: section(meter, a, [pad(a), broken(a), ground(a), part('lead', sing(tune.a[1], meter, lead, scale)), part('tops', sparks(a, meter, tops + 4, rng, 4)), ...beat(a, 0.8)]),
    J: section(meter, head, [pad(head), broken(head, 0.56), ground(head), part('tops', sing(tune.a[1].split('|').slice(0, 2).join('|'), meter, tops, scale, { vel: 0.46 })), ...beat(head)]),
    B: section(meter, b, [pad(b, 0.56), broken(b, 0.46), ground(b), part('second', sing(tune.b[1], meter, second, scale)), part('lead', thread(b, lead - 1, 0.4)), part('tops', sparks(b, meter, tops + 4, rng)), ...beat(b)]),
    R: section(meter, a, [pad(a, 0.56), broken(a, 0.52), ground(a), part('second', sing(tune.a[1], meter, second, scale)), part('lead', thread(a, lead + 2, 0.42)), part('tops', sparks(a, meter, tops + 4, rng)), ...beat(a)]),
  };
  const form = ['I', 'A', 'J', 'B', 'R'];
  if (likes) {
    sections.C = section(meter, mid, [pad(mid, 0.44), part('bass', bass(mid, '1', { low: 31, vel: 0.5, step: meter, gate: 0.96 })), ...circles(mid, midEnd, likes, s.band, rng), beat(mid, 0.7)[3]!]);
    form.push('C');
  }
  const used = new Set(Object.values(sections).flatMap((x) => x.parts.map((p) => p.ch)));
  const channels = Object.fromEntries(Object.entries(band.channels).filter(([ch]) => used.has(ch)));
  return { id, band: s.band, bpm: s.bpm, gain: 1.5, channels, sections, form, loop: 1 };
}
