/**
 * Writing music as text. A song is a set of sections; each section has a chord progression and parts.
 *
 *   const A = section(4, 'G | C | D7 | G', (c) => [
 *     part('lead', mel('b4 d5 g5:2 | e5:1.5 c5:.5 e5 g5 | f#5 a5 d5:2 | g5:3 .')),
 *     part('guitar', arp(c, '0 2 1 2 3 2 1 2')),
 *     part('bass', bass(c, '1 . 5 .')),
 *     ...drums(c, { kick: 'x...x...', brush: '..x...x.' }),
 *   ]);
 *
 * Times and lengths are in beats. `|` checks that every bar is full, so a wrong rhythm fails a test, not the ear.
 */

export interface Note {
  /** start, beats from the start of the section */
  t: number;
  /** length in beats */
  d: number;
  /** MIDI note (ignored by drums) */
  n: number;
  /** 0 … 1 */
  v: number;
  /** extra delay in ms (strums, grace notes) */
  ms?: number;
}

export interface Chord {
  t: number;
  d: number;
  name: string;
  /** pitch class of the root 0–11 */
  root: number;
  /** pitch class in the bass */
  bass: number;
  /** pitch classes from the root up */
  tones: number[];
}

export interface Part {
  ch: string;
  notes: Note[];
  /** play only on every pass where this returns true (pass counts from 0) */
  when?: (pass: number) => boolean;
}

export interface Section {
  beats: number;
  meter: number;
  chords: Chord[];
  parts: Part[];
}

export interface ChannelDef {
  /** sound id in the bank */
  inst: string;
  gain: number;
  pan?: number;
  /** reverb send 0 … 1 */
  send?: number;
  /** the channel fades in when the music's intensity reaches this value */
  from?: number;
  /** … and fades out again above this one */
  until?: number;
  /** human looseness: ms of timing scatter (default 5) */
  loose?: number;
  drum?: boolean;
}

export interface Song {
  id: string;
  bpm: number;
  /** 0.5 = straight, 0.62 = light swing, 0.667 = triplets */
  swing?: number;
  gain?: number;
  channels: Record<string, ChannelDef>;
  sections: Record<string, Section>;
  /** order of sections; after the last one the music goes on from `loop` */
  form: string[];
  loop?: number;
}

const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** 'f#5' → 78, 'bb3' → 58 */
export function midiOf(name: string): number {
  const m = /^([a-gA-G])([#b]*)(-?\d)$/.exec(name);
  if (!m) throw new Error(`not a note: "${name}"`);
  let n = STEP[m[1]!.toLowerCase()]!;
  for (const c of m[2]!) n += c === '#' ? 1 : -1;
  return n + (Number(m[3]) + 1) * 12;
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const nameOf = (midi: number): string => `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

export interface MelOptions {
  /** length of a token without its own `:beats` */
  step?: number;
  vel?: number;
  /** sounding part of the written length */
  gate?: number;
  /** semitones */
  up?: number;
  /** beats per bar, checked at every `|` */
  meter?: number;
}

/**
 * Melody text. Tokens: `c5`, `f#4:1.5` (beats), `.` rest, `~` holds the last note one more step,
 * `[c4 e4 g4]:2` chord, `{d5}e5` grace note. Endings: `^` accent, `*` staccato, `?` quiet.
 */
export function mel(text: string, o: MelOptions = {}): Note[] {
  const step = o.step ?? 0.5;
  const meter = o.meter ?? 4;
  const up = o.up ?? 0;
  const out: Note[] = [];
  let t = 0;
  let last: Note[] = [];
  const tokens = text.match(/\[[^\]]*\][^\s|]*|[^\s|]+|\|/g) ?? [];
  for (const raw of tokens) {
    if (raw === '|') {
      if (Math.abs(t / meter - Math.round(t / meter)) > 1e-6) throw new Error(`bar line at beat ${t} (meter ${meter}) in "${text.slice(0, 60)}…"`);
      continue;
    }
    const m = /^(\{[^}]*\})?(\[[^\]]*\]|[a-gA-G][#b]*-?\d|\.|~)([\^*?]*)(?::([\d./]+))?([\^*?]*)$/.exec(raw);
    if (!m) throw new Error(`cannot read "${raw}" in "${text.slice(0, 60)}…"`);
    const d = m[4] ? fraction(m[4]) : step;
    const what = m[2]!;
    const marks = m[3]! + m[5]!;
    if (what === '~') for (const n of last) n.d += d;
    else if (what !== '.') {
      const vel = Math.min(1, (o.vel ?? 0.75) + (marks.includes('^') ? 0.18 : 0) - (marks.includes('?') ? 0.25 : 0));
      const gate = marks.includes('*') ? 0.45 : (o.gate ?? 0.94);
      const names = what.startsWith('[') ? what.slice(1, -1).trim().split(/\s+/) : [what];
      last = names.map((name) => ({ t, d: d * gate, n: midiOf(name) + up, v: vel }));
      if (m[1]) {
        const g = m[1].slice(1, -1).trim().split(/\s+/);
        g.forEach((name, i) => out.push({ t, d: 0.12, n: midiOf(name) + up, v: vel * 0.7, ms: -(g.length - i) * 62 }));
      }
      out.push(...last);
    } else last = [];
    t += d;
  }
  if (Math.abs(t / meter - Math.round(t / meter)) > 1e-6) throw new Error(`melody ends inside a bar (beat ${t}): "${text.slice(0, 60)}…"`);
  return out;
}

function fraction(s: string): number {
  const [a, b] = s.split('/');
  return b ? Number(a) / Number(b) : Number(a);
}

/** Beats covered by a melody text (for tests and for lining up sections). */
export function lengthOf(text: string, o: MelOptions = {}): number {
  let t = 0;
  for (const raw of text.match(/\[[^\]]*\][^\s|]*|[^\s|]+|\|/g) ?? []) {
    if (raw === '|') continue;
    const m = /:([\d./]+)/.exec(raw);
    t += m ? fraction(m[1]!) : (o.step ?? 0.5);
  }
  return t;
}

const QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], 5: [0, 7], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10],
  mmaj7: [0, 3, 7, 11], m7b5: [0, 3, 6, 10], dim: [0, 3, 6], dim7: [0, 3, 6, 9], aug: [0, 4, 8], '7#5': [0, 4, 8, 10], sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10],
  add9: [0, 4, 7, 2], madd9: [0, 3, 7, 2], 9: [0, 4, 7, 10, 2], maj9: [0, 4, 7, 11, 2], m9: [0, 3, 7, 10, 2], '7b9': [0, 4, 7, 10, 1], '6/9': [0, 4, 7, 9, 2], '#11': [0, 4, 7, 11, 6], m11: [0, 3, 7, 10, 2, 5], 13: [0, 4, 7, 10, 2, 9],
};

export function chordOf(name: string, t = 0, d = 4): Chord {
  const m = /^([A-G])([#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(name);
  const quality = m?.[3] ?? '';
  // "C6/9" is a quality, "C/E" a bass note
  const tones = name.endsWith('6/9') ? QUALITIES['6/9'] : QUALITIES[quality];
  if (!m || !tones) throw new Error(`not a chord: "${name}"`);
  const pc = (s: string) => (STEP[s[0]!.toLowerCase()]! + (s[1] === '#' ? 1 : s[1] === 'b' ? 11 : 0)) % 12;
  const root = pc(m[1]! + m[2]!);
  return { t, d, name, root, bass: m[4] ? pc(m[4]) : root, tones: tones.map((x) => (root + x) % 12) };
}

/** 'G | C D | Em7' → chords; several chords in a bar share it evenly, `%` repeats the bar before. */
export function progression(text: string, meter = 4): Chord[] {
  const out: Chord[] = [];
  let prev: string[] = [];
  text.split('|').map((b) => b.trim()).filter(Boolean).forEach((b, i) => {
    const names = b === '%' ? prev : b.split(/\s+/);
    prev = names;
    const d = meter / names.length;
    names.forEach((name, k) => out.push(chordOf(name, i * meter + k * d, d)));
  });
  return out;
}

export function section(meter: number, chords: string, parts: (chords: Chord[]) => (Part | Part[])[]): Section {
  const list = progression(chords, meter);
  const last = list[list.length - 1]!;
  const beats = last.t + last.d;
  const flat = parts(list).flat();
  for (const p of flat) {
    for (const n of p.notes) if (n.t >= beats - 1e-6) throw new Error(`"${p.ch}" runs past the end of its section (beat ${n.t} of ${beats})`);
    p.notes.sort((a, b) => a.t - b.t);
  }
  return { beats, meter, chords: list, parts: flat };
}

export const part = (ch: string, notes: Note[], when?: Part['when']): Part => ({ ch, notes, when });

// ---------------------------------------------------------------- accompaniment

/** Chord tones around `center`, moving as little as possible from the chord before. */
export function voicing(chord: Chord, center: number, count: number, prev?: readonly number[]): number[] {
  const pcs = chord.tones.length > count ? pickTones(chord, count) : chord.tones;
  let best: number[] = [];
  let bestCost = Infinity;
  for (let inv = 0; inv < pcs.length; inv++)
    for (let shift = -1; shift <= 1; shift++) {
      const order = [...pcs.slice(inv), ...pcs.slice(0, inv)];
      const notes: number[] = [];
      let n = center - 12 + shift * 12 + ((((order[0]! - center) % 12) + 12) % 12);
      for (let i = 0; i < count; i++) {
        const pc = order[i % order.length]!;
        while (((n % 12) + 12) % 12 !== pc) n++;
        notes.push(n);
        n++;
      }
      const mid = notes.reduce((a, b) => a + b, 0) / notes.length;
      let cost = Math.abs(mid - center) * 0.8;
      if (prev?.length) notes.forEach((x, i) => (cost += Math.abs(x - (prev[Math.min(i, prev.length - 1)] ?? x)) * 0.7));
      // mud: close intervals low down
      for (let i = 1; i < notes.length; i++) {
        const gap = notes[i]! - notes[i - 1]!;
        if (notes[i]! < 52 && gap < 5) cost += 4;
        if (gap === 1) cost += 6; // a half step inside the hand sounds like a slip
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = notes;
      }
    }
  return best;
}

/** Fewer voices than tones: keep the third and the seventh, then colour, then the fifth and the root. */
function pickTones(c: Chord, count: number): number[] {
  const rank = c.tones.map((pc, i) => ({ pc, i, w: i === 1 ? 0 : i === 3 ? 1 : i >= 4 ? 2 : i === 0 ? 3 : 4 }));
  return rank.sort((a, b) => a.w - b.w).slice(0, count).sort((a, b) => a.i - b.i).map((x) => x.pc);
}

export interface CompOptions {
  /** middle of the hand, MIDI */
  center?: number;
  voices?: number;
  step?: number;
  vel?: number;
  /** length of each stroke in beats (default: until the next stroke) */
  hold?: number;
  /** ms between strings when strumming */
  strum?: number;
}

const walk = (chords: readonly Chord[], o: CompOptions, fn: (chord: Chord, voices: number[], next: Chord | undefined) => void): void => {
  let prev: number[] | undefined;
  chords.forEach((c, i) => {
    const v = voicing(c, o.center ?? 62, o.voices ?? 4, prev);
    prev = v;
    fn(c, v, chords[i + 1]);
  });
};

/**
 * Chord strokes from a pattern per bar: `X` loud, `x` normal, `o` soft, `-` hold, `.` silence.
 * With `strum`, strokes alternate down and up like a hand does.
 */
export function comp(chords: readonly Chord[], pattern: string, o: CompOptions = {}): Note[] {
  const out: Note[] = [];
  const step = o.step ?? 0.5;
  const p = pattern.replace(/\s|\|/g, '');
  walk(chords, o, (c, v) => {
    const n = Math.round(c.d / step);
    for (let i = 0; i < n; i++) {
      const pos = Math.round(c.t / step) + i;
      const k = p[pos % p.length]!;
      if (k === '.' || k === '-') continue;
      let len = 1;
      while (i + len < n && p[(pos + len) % p.length] === '-') len++;
      const vel = (o.vel ?? 0.6) * (k === 'X' ? 1.25 : k === 'o' ? 0.62 : 1);
      const down = pos % 2 === 0;
      const notes = down ? v : [...v].reverse().slice(0, Math.max(2, v.length - 1));
      notes.forEach((m, j) => out.push({ t: c.t + i * step, d: (o.hold ?? len * step) * 0.95, n: m, v: Math.min(1, vel * (1 - j * 0.04)), ms: o.strum ? j * o.strum * (down ? 1 : 0.7) : 0 }));
    }
  });
  return out;
}

/** Broken chord: numbers pick voices of the chord from the lowest (may go past the top: next octave), `.` rests. */
export function arp(chords: readonly Chord[], pattern: string, o: CompOptions = {}): Note[] {
  const out: Note[] = [];
  const step = o.step ?? 0.5;
  const p = pattern.replace(/\|/g, ' ').trim().split(/\s+/);
  walk(chords, o, (c, v) => {
    const n = Math.round(c.d / step);
    for (let i = 0; i < n; i++) {
      const pos = Math.round(c.t / step) + i;
      const k = p[pos % p.length]!;
      if (k === '.') continue;
      const loud = k.endsWith('^');
      for (const s of k.replace('^', '').split('+')) {
        const j = Number(s);
        const m = v[j % v.length]! + 12 * Math.floor(j / v.length);
        out.push({ t: c.t + i * step, d: o.hold ?? step * 1.6, n: m, v: Math.min(1, (o.vel ?? 0.55) * (loud ? 1.3 : i === 0 ? 1.12 : 1)) });
      }
    }
  });
  return out;
}

/** Held chords. */
export function hold(chords: readonly Chord[], o: CompOptions = {}): Note[] {
  const out: Note[] = [];
  walk(chords, o, (c, v) => v.forEach((m) => out.push({ t: c.t, d: c.d * 0.99, n: m, v: o.vel ?? 0.5 })));
  return out;
}

export interface BassOptions {
  /** lowest allowed note */
  low?: number;
  step?: number;
  vel?: number;
  gate?: number;
}

/**
 * Bass line: `1` root, `3` third, `5` fifth, `7` seventh or sixth, `8` octave, `a` leads into the next root by a half step,
 * `d` a scale step below the next root, `-` holds, `.` rests.
 */
export function bass(chords: readonly Chord[], pattern: string, o: BassOptions = {}): Note[] {
  const out: Note[] = [];
  const step = o.step ?? 1;
  const low = o.low ?? 31;
  const p = pattern.replace(/\|/g, ' ').trim().split(/\s+/);
  const at = (pc: number, from: number) => from + ((((pc - from) % 12) + 12) % 12);
  chords.forEach((c, ci) => {
    const next = chords[(ci + 1) % chords.length]!;
    const root = at(c.bass, low);
    const n = Math.round(c.d / step);
    for (let i = 0; i < n; i++) {
      const pos = Math.round(c.t / step) + i;
      const k = p[pos % p.length]!;
      if (k === '.' || k === '-') continue;
      let len = 1;
      while (i + len < n && p[(pos + len) % p.length] === '-') len++;
      let m = root;
      const above = (tone: number | undefined) => (tone === undefined ? root : at(tone, root));
      if (k[0] === '3') m = above(c.tones[1]);
      else if (k[0] === '5') m = above(c.tones[2]) > low + 16 ? above(c.tones[2]) - 12 : above(c.tones[2]);
      else if (k[0] === '7') m = above(c.tones[3] ?? (c.root + 9) % 12);
      else if (k[0] === '8') m = root + 12;
      else if (k[0] === 'a' || k[0] === 'd') {
        const target = at(next.bass, low);
        m = k[0] === 'a' ? target - 1 : target - 2;
        if (m < low - 3) m += 12;
      }
      out.push({ t: c.t + i * step, d: len * step * (o.gate ?? 0.86), n: m, v: Math.min(1, (o.vel ?? 0.8) * (k.endsWith('^') ? 1.2 : i === 0 ? 1.05 : 0.95)) });
    }
  });
  return out;
}

/**
 * Drum lines as text, one string per channel, 16 steps to a 4/4 bar by default (`step` in beats).
 * `X` accent, `x` normal, `o` ghost, `.` rest. Shorter lines repeat; `last` replaces the closing bar with a fill.
 */
export function drums(
  chords: readonly Chord[],
  lines: Record<string, string>,
  o: { step?: number; vel?: number; meter?: number; last?: Record<string, string> } = {},
): Part[] {
  const step = o.step ?? 0.25;
  const meter = o.meter ?? 4;
  const end = chords[chords.length - 1]!;
  const beats = end.t + end.d;
  const steps = Math.round(beats / step);
  const lastBar = Math.round((beats - meter) / step);
  const names = new Set([...Object.keys(lines), ...Object.keys(o.last ?? {})]);
  return [...names].map((ch) => {
    const a = (lines[ch] ?? '.').replace(/[\s|]/g, '');
    const b = o.last?.[ch]?.replace(/[\s|]/g, '');
    const notes: Note[] = [];
    for (let i = 0; i < steps; i++) {
      const k = o.last && i >= lastBar ? (b ? b[(i - lastBar) % b.length]! : '.') : a[i % a.length]!;
      if (k === '.') continue;
      notes.push({ t: i * step, d: step, n: 0, v: (o.vel ?? 0.7) * (k === 'X' ? 1.35 : k === 'o' ? 0.45 : 1) });
    }
    return { ch, notes };
  });
}

/** Move a whole part (octave doubles, answers in another instrument). */
export const shift = (notes: readonly Note[], semitones: number, vel = 1): Note[] => notes.map((n) => ({ ...n, n: n.n + semitones, v: n.v * vel }));

/** Long notes as a tremolo (mandolin, marimba). */
export const tremolo = (notes: readonly Note[], every = 0.125, from = 0.75): Note[] =>
  notes.flatMap((n) => {
    if (n.d < from) return [n];
    const k = Math.floor(n.d / every);
    return Array.from({ length: k }, (_, i) => ({ ...n, t: n.t + i * every, d: every, v: n.v * (0.72 + 0.28 * Math.sin((Math.PI * (i + 1)) / (k + 1))) }));
  });

// ---------------------------------------------------------------- checking a score without hearing it

export interface ScoreIssue {
  section: string;
  beat: number;
  text: string;
}

/**
 * Finds what an ear would trip over: a held melody note a half step from a chord tone, two parts rubbing a half step apart,
 * notes outside an instrument's rendered range.
 */
export function proofread(song: Song, ranges: Record<string, [number, number]> = {}): ScoreIssue[] {
  const issues: ScoreIssue[] = [];
  for (const [name, s] of Object.entries(song.sections)) {
    const pitched = s.parts.filter((p) => {
      const c = song.channels[p.ch];
      if (!c) issues.push({ section: name, beat: 0, text: `channel "${p.ch}" is not defined` });
      return c && !c.drum;
    });
    for (const p of pitched) {
      const range = ranges[song.channels[p.ch]!.inst];
      for (const n of p.notes) {
        if (range && (n.n < range[0] - 2 || n.n > range[1] + 2)) issues.push({ section: name, beat: n.t, text: `${p.ch}: ${nameOf(n.n)} is outside ${nameOf(range[0])}–${nameOf(range[1])}` });
        if (n.d < 0.9 || n.ms) continue;
        const c = s.chords.find((x) => n.t >= x.t - 1e-6 && n.t < x.t + x.d - 1e-6);
        if (!c) continue;
        const pc = n.n % 12;
        if (c.tones.includes(pc) || c.bass === pc) continue;
        // a half step above a chord tone grinds; anything else is colour
        if (c.tones.includes((pc + 11) % 12) && Math.abs(n.t - Math.round(n.t)) < 1e-6)
          issues.push({ section: name, beat: n.t, text: `${p.ch}: ${nameOf(n.n)} held over ${c.name}` });
      }
    }
    for (let a = 0; a < pitched.length; a++)
      for (let b = a + 1; b < pitched.length; b++)
        for (const x of pitched[a]!.notes)
          for (const y of pitched[b]!.notes) {
            const from = Math.max(x.t, y.t);
            const to = Math.min(x.t + x.d, y.t + y.d);
            if (to - from < 0.6) continue;
            const gap = Math.abs(x.n - y.n);
            if (gap === 1 || gap === 13) issues.push({ section: name, beat: from, text: `${pitched[a]!.ch} ${nameOf(x.n)} against ${pitched[b]!.ch} ${nameOf(y.n)}` });
          }
  }
  return issues;
}
