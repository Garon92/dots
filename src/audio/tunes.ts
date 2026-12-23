/**
 * Tunes of the drops, written in steps of a scale instead of notes: the same tune can be sung in any key and mood.
 *
 *   chords   `1.7` = the seventh chord on the first step, `5.4` = sus4, `1/3` = the third step in the bass
 *   melody   `5` a step, `5'` an octave higher, `5,` lower, `:2` beats (one when it is not said), `.` silence, `*` short
 */
import type { Chord, Note } from '../kit/game/audio/score.ts';

export type Mode = 'dur' | 'lydie' | 'mixo' | 'dorie' | 'moll';
export const SCALES: Record<Mode, readonly number[]> = {
  dur: [0, 2, 4, 5, 7, 9, 11],
  lydie: [0, 2, 4, 6, 7, 9, 11],
  mixo: [0, 2, 4, 5, 7, 9, 10],
  dorie: [0, 2, 3, 5, 7, 9, 10],
  moll: [0, 2, 3, 5, 7, 8, 10],
};

export interface Tune {
  meter: 3 | 4;
  /** chords and melody of the first part and of the second one */
  a: readonly [string, string];
  b: readonly [string, string];
}

export const TUNES = {
  /** bubbles going up */
  bublina: {
    meter: 4,
    a: ['1.9 | 4.7 | 1.9 | 5.4 5 | 6.7 | 4.7 | 2.7 5.4 | 1.9', "5,:.5 1:.5 3:2 2 | 1:.5 4:.5 6:2 5 | 5:1.5 3:.5 5 1' | 1':2 7 5 | 6:1.5 5:.5 3 5 | 6:1.5 5:.5 4 3 | 4 2 5, 2 | 1:3 ."],
    b: ['4.7 | 5 | 3.7 | 6.7 | 4.7 | 5.4 | 1.9 | 5.4', "6:2 1':2 | 2':2 7:2 | 5:2 7:2 | 1':3 6 | 6 1' 3':2 | 2':2 1':2 | 5:3 3 | 2:3 ."],
  },
  /** a swing over the water */
  houpacka: {
    meter: 3,
    a: ['1.9 | 1.9 | 4.7 | 4.7 | 2.7 | 5.4 | 3.7 | 6.7 | 4.7 | 1/3 | 2.7 | 5.4 | 1.9 | 4.7 | 1.9 | 1.9', "3:2 5 | 5:3 | 4:2 6 | 6:3 | 2:2 4 | 5:2 4 | 3:2 5 | 6:3 | 6:2 1' | 5:2 3 | 4:2 2 | 5:2 2 | 3:2 1 | 1:2 6, | 1:3 | .:3"],
    b: ['6.7 | 6.7 | 3.7 | 3.7 | 4.7 | 4.7 | 5.4 | 5', "1':2 7 | 6:3 | 7:2 6 | 5:3 | 6:2 5 | 4:3 | 5:2 6 | 7:3"],
  },
  /** the sun comes to look */
  slunce: {
    meter: 4,
    a: ['1 | 5/7 | 6.7 | 3.7 | 4.7 | 1/3 | 2.7 | 5.4', '5, 3:2 2 | 2 5:2 4 | 3:1.5 2:.5 1:2 | 7,:3 . | 1 6:2 5 | 5 3:2 1 | 2:1.5 3:.5 4:2 | 2:3 .'],
    b: ['4.7 | 5 | 1/3 | 4.7 | 2.7 | 3.7 | 4.7 | 5.4', "4:.5 6:.5 1':2 6 | 7:.5 5:.5 2:2 5 | 5:1.5 3:.5 1':2 | 6:3 . | 4:1.5 6:.5 2':2 | 7:1.5 5:.5 3:2 | 4 6 1':2 | 1':2 2':2"],
  },
  /** little feet */
  kroky: {
    meter: 4,
    a: ['1 | 6.7 | 4 | 1 | 2.7 | 5 | 1 4 | 5 1', "1*:.5 .:.5 3*:.5 .:.5 5 3 | 6*:.5 .:.5 5*:.5 .:.5 3:2 | 4*:.5 .:.5 6*:.5 .:.5 1' 6 | 5*:.5 .:.5 3*:.5 .:.5 1:2 | 2*:.5 .:.5 4*:.5 .:.5 6 4 | 5*:.5 .:.5 7*:.5 .:.5 2':2 | 1' 5 6 4 | 5:.5 4:.5 2:.5 5,:.5 1:2"],
    b: ['4 | 1 | 4 | 1 | 2.7 | 6.7 | 4 | 5', "6:.5 1':.5 6:.5 4:.5 6:2 | 5:.5 1':.5 5:.5 3:.5 5:2 | 6:.5 1':.5 6:.5 4:.5 1':2 | 3' 1' 5:2 | 4:.5 6:.5 4:.5 2:.5 4:2 | 3:.5 6:.5 3:.5 1:.5 3:2 | 4 6 1':2 | 7 6 5:2"],
  },
  /** a night over the pond */
  mesic: {
    meter: 4,
    a: ['1.9 | 6.7 | 3 | 7 | 4.7 | 1.9 | 6.7 | 5.4', "5:2 4 3 | 3:3 1 | 5:2 6 5 | 4:3 2 | 1':2 7 6 | 5:3 3 | 6 5 3 1 | 2:3 ."],
    b: ['6.7 | 7 | 1.9 | 1.9 | 6.7 | 7 | 3 | 5.4', "1':2 3':2 | 2':3 7 | 5:2 1':2 | 1':3 . | 6:2 1':2 | 7:2 2':2 | 7 5 3:2 | 2:3 ."],
  },
  /** wings */
  vazka: {
    meter: 3,
    a: ['1.9 | 1.9 | 4.7 | 4.7 | 7 | 7 | 3 | 5.4', "5:.5 6:.5 5:.5 3:.5 5 | 1':2 5 | 6:.5 1':.5 6:.5 4:.5 6 | 1':3 | 4:.5 5:.5 4:.5 2:.5 4 | 7:2 4 | 3:.5 4:.5 5:2 | 2:3"],
    b: ['6.7 | 7 | 1.9 | 1.9 | 6.7 | 7 | 4.7 | 5.4', "3':2 1' | 2':2 7 | 1':3 | 5:3 | 3':2 1' | 2':2 7 | 3' 1' 6 | 2':3"],
  },
  /** a current that carries everybody */
  proud: {
    meter: 4,
    a: ['1.9 | 3.7 | 4.7 | 1/3 | 2.7 | 1/3 | 4.7 | 5.4', "5:.5 3:.5 5:.5 6:.5 5:2 | 7:.5 5:.5 7:.5 1':.5 7:2 | 6:.5 4:.5 6:.5 1':.5 6:2 | 5:.5 3:.5 2:.5 3:.5 1:2 | 4:.5 2:.5 4:.5 5:.5 6:2 | 5:.5 3:.5 5:.5 6:.5 1':2 | 1':.5 6:.5 5:.5 4:.5 6:2 | 5:3 ."],
    b: ['6.7 | 4.7 | 1.9 | 5 | 6.7 | 4.7 | 2.7 | 5.4', "3':2 1' 6 | 1':3 6 | 5:2 3 5 | 2':3 . | 3':2 1' 6 | 4':2 3' 1' | 2':2 1' 6 | 5:3 ."],
  },
  /** deep down */
  hloubka: {
    meter: 4,
    a: ['1.9 | 6.7 | 4.7 | 5.4 | 1.9 | 3 | 6.7 | 7', "1 5:3 | 5 3:3 | 4 6:2 5 | 5:4 | 5 1':3 | 7 5:3 | 6:2 5 3 | 4:3 ."],
    b: ['4.7 | 7 | 3 | 6.7 | 4.7 | 7 | 1.9 | 1.9', "1':2 6:2 | 2':2 7:2 | 7 5 3:2 | 3:3 1 | 4 5 6:2 | 7 6 4:2 | 5:4 | .:4"],
  },
  /** marbles down the stairs */
  kulicky: {
    meter: 4,
    a: ['1 | 6.7 | 2.7 | 5 | 1 | 6.7 | 4 | 5.4', "3:.75 4:.75 5:.5 1' 5 | 3:.75 2:.75 1:.5 3:2 | 4:.75 5:.75 6:.5 2' 6 | 5:.75 4:.75 2:.5 5:2 | 3:.75 4:.75 5:.5 1' 2' | 3':.75 2':.75 1':.5 6:2 | 1':.75 6:.75 4:.5 6 1' | 2':3 ."],
    b: ['4 | 5 | 3.7 | 6.7 | 2.7 | 5 | 1 | 1', "1' .:.5 6:.5 1':.5 6:.5 4 | 2' .:.5 7:.5 2':.5 7:.5 5 | 7 .:.5 5:.5 7:.5 5:.5 3 | 6 1' 3':2 | 2':.75 1':.75 6:.5 4:2 | 5:.75 7:.75 2':.5 7:2 | 1':3 . | .:4"],
  },
  /** round and round */
  mlynek: {
    meter: 3,
    a: ['1 | 4.7 | 7 | 3 | 6.7 | 4.7 | 5.4 | 1', "1:.5 2:.5 3:.5 5:.5 3 | 4:.5 5:.5 6:.5 1':.5 6 | 7:.5 6:.5 4:.5 2:.5 4 | 5:.5 4:.5 3:.5 5:.5 7 | 6:.5 5:.5 3:.5 1:.5 3 | 4:.5 3:.5 1:.5 6,:.5 4 | 5:.5 4:.5 2:.5 1:.5 2 | 1:3"],
    b: ['3 | 7 | 4.7 | 1.9 | 3 | 7 | 6.7 | 5.4', "5:2 7 | 4:2 2 | 6:2 1' | 5:3 | 3':2 7 | 2':2 4 | 3 6 5 | 2:3"],
  },
  /** dust between the stars; the fourth step floats */
  prach: {
    meter: 4,
    a: ['1.9 | 2/1 | 1.9 | 2/1 | 6.7 | 3.7 | 2 | 5.9', "5:3 4 | 6:3 4 | 5 7 2':2 | 1':3 . | 1':2 7 6 | 7:3 5 | 6 4 2:2 | 5:3 ."],
    b: ['3.7 | 6.7 | 2 | 5.9 | 3.7 | 6.7 | 1.9 | 2/1', "7:2 5:2 | 1':2 3':2 | 2':3 6 | 7:3 . | 7:2 2':2 | 3':2 1':2 | 2':2 7 5 | 6:3 ."],
  },
  /** for those who sleep */
  ukolebavka: {
    meter: 3,
    a: ['1 | 1 | 4.7 | 1 | 6.7 | 2.7 | 5.4 | 1', '3:2 5 | 3:3 | 4 3 4 | 5:3 | 6:2 5 | 4:2 2 | 5 4 2 | 1:3'],
    b: ['4.7 | 1/3 | 2.7 | 5 | 3.7 | 6.7 | 2.7 | 5.4', "1':2 6 | 5:3 | 6:2 4 | 2:3 | 3 5 7 | 1':2 6 | 4 6 4 | 2:3"],
  },
  /** the cover: dot, dot, daaash */
  titul: {
    meter: 3,
    a: ['1.9 | 1.9 | 2/1 | 2/1 | 1.9 | 1.9 | 5.4 | 5.4 | 6.7 | 3.7 | 2 | 5 | 1.9 | 5/7 | 1 | 1', "5:.5 6:.5 2':2 | 7:.5 6:.5 5:2 | 6:.5 7:.5 2':2 | 1':.5 7:.5 6:2 | 5:.5 6:.5 3':2 | 2':.5 7:.5 5:2 | 6 5 2 | 5:3 | 6:.5 7:.5 3':2 | 2':.5 1':.5 7:2 | 1':.5 7:.5 6:2 | 7:.5 6:.5 5:2 | 3:.5 5:.5 1':2 | 7:.5 5:.5 2:2 | 1:3 | .:3"],
    b: ['4.7 | 4.7 | 3.7 | 3.7 | 2.7 | 5.4 | 1.9 | 1.9', "4:.5 6:.5 1':2 | 3':.5 1':.5 6:2 | 5:.5 7:.5 2':2 | 1':.5 7:.5 5:2 | 4:.5 6:.5 1' 6 | 5 1' 2' | 3':3 | 5:3"],
  },
  /** somebody thinks */
  hlavolam: {
    meter: 4,
    a: ['1 | 4.7 | 1 | 5.4 | 6.7 | 3 | 4.7 | 5.4', "1*:.5 .:.5 5*:.5 .:1.5 3*:.5 2*:.5 | .:.5 4*:.5 .:.5 6*:.5 .:2 | 5*:.5 .:.5 1'*:.5 .:1.5 7*:.5 5*:.5 | .:.5 4*:.5 .:.5 2*:.5 .:2 | 6*:.5 .:.5 3*:.5 .:1.5 5*:.5 6*:.5 | .:.5 7*:.5 .:.5 5*:.5 .:2 | 6*:.5 .:.5 4*:.5 .:.5 1'*:.5 .:.5 6*:.5 .:.5 | 5*:.5 .:.5 2*:.5 .:2.5"],
    b: ['6.7 | 7 | 1.9 | 1.9 | 6.7 | 7 | 4.7 | 5.4', "3':.5 1':.5 6:1 .:2 | 2':.5 7:.5 4:1 .:2 | 1':.5 5:.5 3:1 .:2 | .:2 5:.5 3:.5 1 | 3':.5 1':.5 6:1 .:2 | 2':.5 7:.5 4:1 .:2 | 1':.5 6:.5 4:1 6*:.5 .:.5 1'*:.5 .:.5 | 2':1 .:3"],
  },
} as const satisfies Record<string, Tune>;
export type TuneId = keyof typeof TUNES;

// ---------------------------------------------------------------- reading them

const mod = (a: number, n: number): number => ((a % n) + n) % n;
/** Semitones from the first step up; steps are counted from 0 and go on over the octave. */
export const height = (step: number, scale: readonly number[]): number => 12 * Math.floor(step / 7) + scale[mod(step, 7)]!;

const CHORD = /^([1-7])(?:\.([4679]))?(?:\/([1-7]))?$/;

/** '1.9 | 5.4 5' → chords in a key (0 = C). A diminished chord sounds like a mistake here, its neighbour takes its place. */
export function chordsOf(text: string, meter: number, key: number, scale: readonly number[]): Chord[] {
  const out: Chord[] = [];
  const pc = (step: number): number => mod(key + height(step, scale), 12);
  text.split('|').forEach((bar, i) => {
    const names = bar.trim().split(/\s+/);
    const d = meter / names.length;
    names.forEach((name, k) => {
      const m = CHORD.exec(name);
      if (!m) throw new Error(`not a chord: "${name}"`);
      let root = Number(m[1]) - 1;
      const low = m[3] ? Number(m[3]) - 1 : root;
      if (height(root + 4, scale) - height(root, scale) === 6) root += 5; // …the one a third below it
      const steps = [root, root + 2, root + 4];
      if (m[2] === '4') steps[1] = height(root + 3, scale) - height(root, scale) === 6 ? root + 1 : root + 3;
      if (m[2] === '7') steps.push(root + 6);
      if (m[2] === '6') steps.push(root + 5);
      // a ninth a half step above the root would bite
      if (m[2] === '9' && height(root + 1, scale) - height(root, scale) === 2) steps.push(root + 1);
      out.push({ t: i * meter + k * d, d, name, root: pc(root), bass: pc(low), tones: steps.map(pc) });
    });
  });
  return out;
}

const STEP = /^([1-7.])([',]*)(\*?)(?::([\d.]+))?$/;

export interface Sung {
  vel?: number;
  /** steps up or down: 2 = the second voice a third higher */
  up?: number;
  gate?: number;
}
/** A melody in a key; `root` is the MIDI note of the first step. */
export function sing(text: string, meter: number, root: number, scale: readonly number[], o: Sung = {}): Note[] {
  const out: Note[] = [];
  let t = 0;
  text.split('|').forEach((bar, i) => {
    if (Math.abs(t - i * meter) > 1e-6) throw new Error(`bar ${i} starts at beat ${t}: "${text.slice(0, 50)}…"`);
    for (const token of bar.trim().split(/\s+/)) {
      const m = STEP.exec(token);
      if (!m) throw new Error(`cannot read "${token}"`);
      const d = Number(m[4] ?? 1);
      if (m[1] !== '.') {
        const step = Number(m[1]) - 1 + 7 * ([...m[2]!].reduce((a, c) => a + (c === "'" ? 1 : -1), 0)) + (o.up ?? 0);
        const at = t - i * meter;
        // a singer leans on the first beat and on long notes, and lets the ends of phrases go
        const lean = (at === 0 ? 0.06 : at % 1 ? -0.05 : 0) + (d >= 2 ? 0.05 : 0) - (i % 4 === 3 ? 0.06 : 0);
        out.push({ t, d: d * (m[3] ? 0.4 : (o.gate ?? 0.95)), n: root + height(step, scale), v: Math.max(0.1, Math.min(1, (o.vel ?? 0.7) + lean)) });
      }
      t += d;
    }
  });
  return out;
}
