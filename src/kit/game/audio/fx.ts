/**
 * Sound effects made from the same building blocks as the instruments: blasts, water, air, wood, metal, animals.
 * Every factory takes an id and a few knobs, so two games never share the same boom.
 *
 * One-shots come in variants and are played with `audio.play(id)`; the ones marked "loop" go to `audio.loop(id)`,
 * where the game bends their rate, loudness and cutoff.
 */
import {
  ad, biquad, brownNoise, clamp, cycle, edges, glide, highpass1, level, loopable, lowpass1, mixInto, modal, noise, pinkNoise, points, Rng, saturate, scale, seconds, shape, smooth, sweep, TAU, tone, type Rendered,
} from './dsp.ts';
import { burst, done, hit, RATE, swish, type HitDef } from './percussion.ts';

const at = (t: number, rate = RATE): number => Math.round(t * rate);

/** Both channels rendered separately: wide, without phase tricks. */
const wide = (side: (k: 0 | 1) => Float32Array): [Float32Array, Float32Array] => [side(0), side(1)];

/** Pull two channels together so a wide sound still sits in the middle. */
function narrow(ch: [Float32Array, Float32Array], k: number): [Float32Array, Float32Array] {
  const [a, b] = ch;
  for (let i = 0; i < a.length; i++) {
    const m = (a[i]! + b[i]!) / 2;
    a[i] = m + (a[i]! - m) * k;
    b[i] = m + (b[i]! - m) * k;
  }
  return ch;
}

/** Drive measured from the sound's own peak: the hit stays a hit instead of turning into a buzz. */
function warm(chs: readonly Float32Array[], drive: number): void {
  const p = Math.max(1e-6, ...chs.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
  for (const c of chs) saturate(scale(c, 1 / p), drive);
}

/** Slow random curve 0 … 1 (gusts, flicker): a new target every `every` seconds. */
function wander(dur: number, every: number, rng: Rng): (t: number) => number {
  const n = Math.ceil(dur / every) + 2;
  const v = Array.from({ length: n }, () => rng.next());
  return (t) => {
    const x = clamp(t / every, 0, n - 1.001);
    const i = Math.floor(x);
    return v[i]! + (v[i + 1]! - v[i]!) * smooth(0, 1, x - i);
  };
}

function endless(id: string, dur: number, rate: number, target: number, render: (n: number, rng: Rng) => Float32Array[]): HitDef {
  return hit(id, 1, (_v, rng) => {
    const fade = Math.min(0.8, dur * 0.2);
    const ch = render(at(dur + fade, rate), rng);
    level(ch, rate, target, 0.9);
    let loop: [number, number] = [0, dur];
    const out = ch.map((c) => {
      const l = loopable(c, rate, fade, fade);
      loop = l.loop;
      return l.x;
    });
    return { rate, ch: out, loop };
  });
}

// ---------------------------------------------------------------- blasts

export interface BlastOptions {
  /** 0.5 a cracker … 1 a shell … 2 the ground shakes */
  size?: number;
  variants?: number;
  /** falling stones and clods 0 … 2 */
  debris?: number;
  /** falling tin parts 0 … 2 */
  tin?: number;
  /** answers from the hills 0 … 1 */
  echo?: number;
  target?: number;
}

export const explosion = (id = 'boom', o: BlastOptions = {}): HitDef =>
  hit(id, o.variants ?? 3, (_v, rng) => {
    const size = o.size ?? 1;
    const dur = 0.7 + 1.25 * size;
    const n = at(dur);
    const sub = glide(dur, RATE, (t) => (34 + 74 * Math.exp(-t * (11 / size))) * size ** -0.25, ad(0.003, 0.62 * size + 0.1));
    const cut = rng.range(4300, 5600);
    const ch = wide(() => {
      const x = noise(n, rng);
      sweep(x, 'low', (t) => 170 + cut * Math.exp(-t * (8.5 / size)), 0.62, RATE);
      shape(x, RATE, (t) => (1 - Math.exp(-t * 1400)) * (0.78 * Math.exp(-t * (8 / size)) + 0.22 * Math.exp(-t * (2.7 / size))));
      const low = brownNoise(n, rng);
      lowpass1(low, 190, RATE);
      const shake = wander(dur, 0.05, rng);
      shape(low, RATE, (t) => (1 - Math.exp(-t * 60)) * Math.exp(-t * (2.6 / size)) * (0.55 + 0.9 * shake(t)));
      mixInto(x, low, 0, 2.4);
      mixInto(x, burst(0.05, rng, 'high', 2400, 0.7, 0.0002, 0.02, 0.75));
      return x;
    });
    narrow(ch, 0.7);
    for (const x of ch) mixInto(x, sub, 0, 0.95);
    warm(ch, 1.7);
    const falls = Math.round((o.debris ?? 1) * 20 * size);
    for (let k = 0; k < falls; k++) {
      const t = 0.14 + (dur - 0.3) * rng.next() ** 1.5;
      const g = (0.05 + 0.13 * rng.next()) * Math.exp(-t * 1.1);
      const stone = rng.next() < 0.45;
      const s = stone
        ? modal(rng.range(700, 2300), 0.06, RATE, [[1, 1, 0.03], [1.7, 0.6, 0.02], [2.9, 0.3, 0.012]], { soft: 0.1, rng })
        : burst(0.05, rng, 'band', rng.range(600, 2200), 0.9, 0.002, rng.range(0.015, 0.04), 1.8);
      const p = rng.next();
      mixInto(ch[0], s, at(t), g * Math.cos((p * Math.PI) / 2) * 1.3);
      mixInto(ch[1], s, at(t), g * Math.sin((p * Math.PI) / 2) * 1.3);
    }
    const parts = Math.round((o.tin ?? 0) * 9 * Math.sqrt(size));
    for (let k = 0; k < parts; k++) {
      const t = 0.1 + (dur - 0.45) * rng.next() ** 1.2;
      const s = tinHit(rng, rng.range(900, 2600), rng.range(0.08, 0.24));
      const p = rng.next();
      const g = 0.16 * rng.range(0.4, 1) * Math.exp(-t * 0.8);
      mixInto(ch[0], s, at(t), g * Math.cos((p * Math.PI) / 2) * 1.3);
      mixInto(ch[1], s, at(t), g * Math.sin((p * Math.PI) / 2) * 1.3);
    }
    if (o.echo) {
      const src = ch.map((c) => lowpass1(lowpass1(c.slice(0, at(dur * 0.6)), 900, RATE), 1400, RATE));
      for (const [t, g] of [[0.19, 0.3], [0.34, 0.2], [0.55, 0.11]] as const) {
        mixInto(ch[0], src[1]!, at(t), g * o.echo);
        mixInto(ch[1], src[0]!, at(t * 1.07), g * o.echo);
      }
    }
    return done(ch, o.target ?? 0.27, RATE, 180);
  });

/** A tin plate falling on something: the inharmonic mess of a thin sheet. */
export function tinHit(rng: Rng, hz: number, t60: number): Float32Array {
  const list = [1, 1.41, 1.93, 2.57, 3.16, 4.22, 5.47].map((r, i) => [r * rng.range(0.97, 1.03), rng.range(0.35, 1) / (1 + i * 0.35), t60 * rng.range(0.35, 1)] as const);
  const x = modal(hz, Math.min(1.2, t60 * 1.4), RATE, list, { soft: 0.06, rng });
  mixInto(x, burst(0.012, rng, 'high', 3200, 0.8, 0.0002, 0.006, 0.7));
  return x;
}

export interface ShotOptions {
  /** thump pitch: 60 a howitzer, 130 a pop gun */
  hz?: number;
  /** 0 dry … 1 long barrel */
  tube?: number;
  /** share of sharp crack */
  crack?: number;
  variants?: number;
  target?: number;
}

/** Gun: thump in the chest, breath of the barrel, a short crack. */
export const shot = (id = 'shot', o: ShotOptions = {}): HitDef =>
  hit(id, o.variants ?? 3, (_v, rng) => {
    const f = (o.hz ?? 78) * rng.range(0.97, 1.03);
    const tube = o.tube ?? 0.6;
    const x = glide(0.8, RATE, (t) => f * (0.78 + 1.9 * Math.exp(-t * 34)), ad(0.0014, 0.2 + 0.14 * tube));
    const n = noise(x.length, rng);
    sweep(n, 'low', (t) => 260 + 5200 * Math.exp(-t * 30), 0.7, RATE);
    shape(n, RATE, (t) => (1 - Math.exp(-t * 2200)) * (0.86 * Math.exp(-t * 34) + 0.14 * Math.exp(-t * 7)));
    mixInto(x, n, 0, 1.5);
    mixInto(x, modal(f * 2.15, 0.5, RATE, [[1, 1, 0.12 + 0.2 * tube], [2.04, 0.55, 0.09 + 0.12 * tube], [3.1, 0.3, 0.06 + 0.07 * tube]], { soft: 0.9, rng }), 0, 0.5 * tube);
    mixInto(x, burst(0.03, rng, 'high', 2600, 0.7, 0.0002, 0.012, (o.crack ?? 0.6) * 0.8));
    warm([x], 1.7);
    return done(x, o.target ?? 0.26, RATE, 60);
  });

/** Light case dropped after a shot, coin in a tin, screw on a table. */
export const tinkle = (id = 'tinkle', o: { hz?: number; count?: number; variants?: number; target?: number } = {}): HitDef =>
  hit(id, o.variants ?? 3, (_v, rng) => {
    const x = seconds(0.75, RATE);
    let t = 0;
    let gap = rng.range(0.1, 0.14);
    let g = 1;
    for (let k = 0; k < (o.count ?? 4); k++) {
      mixInto(x, tinHit(rng, (o.hz ?? 2100) * rng.range(0.92, 1.1), 0.13), at(t), g);
      t += gap;
      gap *= 0.66;
      g *= 0.62;
    }
    return done(x, o.target ?? 0.09, RATE, 40);
  });

// ---------------------------------------------------------------- knocks

export type Stuff = 'wood' | 'stone' | 'dirt' | 'tin' | 'iron' | 'glass' | 'ice' | 'soft';

/** One knock on a material. `hz` moves its size: small things ring higher. */
export const knock = (id: string, stuff: Stuff, o: { hz?: number; variants?: number; target?: number } = {}): HitDef =>
  hit(id, o.variants ?? 4, (_v, rng) => {
    const r = rng.range(0.94, 1.06);
    let x: Float32Array;
    let level = 0.17;
    switch (stuff) {
      case 'wood':
        x = modal((o.hz ?? 310) * r, 0.3, RATE, [[1, 1, 0.09], [2.42, 0.6, 0.06], [4.1, 0.35, 0.035], [6.3, 0.15, 0.02]], { soft: 0.18, rng });
        mixInto(x, burst(0.05, rng, 'band', 1300, 0.8, 0.0004, 0.02, 0.9));
        break;
      case 'stone':
        x = modal((o.hz ?? 640) * r, 0.2, RATE, [[1, 1, 0.045], [1.83, 0.8, 0.035], [2.9, 0.5, 0.025], [4.4, 0.3, 0.016]], { soft: 0.08, rng });
        mixInto(x, burst(0.06, rng, 'band', 2300, 0.7, 0.0003, 0.028, 1.1));
        break;
      case 'dirt':
        x = glide(0.34, RATE, (t) => (o.hz ?? 82) * r * (1 + 0.7 * Math.exp(-t * 40)), ad(0.002, 0.16));
        mixInto(x, burst(0.3, rng, 'low', 900, 0.7, 0.002, 0.11, 1.7));
        mixInto(x, burst(0.2, rng, 'band', 1900, 0.7, 0.012, 0.09, 0.5));
        level = 0.2;
        break;
      case 'tin':
        x = tinHit(rng, (o.hz ?? 760) * r, 0.24);
        mixInto(x, glide(0.12, RATE, () => 150 * r, ad(0.001, 0.07)), 0, 0.5);
        break;
      case 'iron':
        x = modal((o.hz ?? 420) * r, 0.9, RATE, [[1, 1, 0.55], [1.58, 0.75, 0.42], [2.24, 0.6, 0.34], [2.92, 0.5, 0.26], [4.16, 0.35, 0.17], [5.43, 0.25, 0.1]], { soft: 0.05, rng });
        mixInto(x, burst(0.02, rng, 'high', 2600, 0.7, 0.0002, 0.01, 0.9));
        warm([x], 1.2);
        break;
      case 'glass':
        x = modal((o.hz ?? 1700) * r, 0.7, RATE, [[1, 1, 0.42], [2.32, 0.55, 0.25], [4.25, 0.3, 0.14], [6.63, 0.18, 0.08]], { soft: 0.06, rng });
        level = 0.11;
        break;
      case 'ice':
        x = seconds(0.32, RATE);
        for (let k = 0; k < 5; k++) mixInto(x, modal((o.hz ?? 1500) * rng.range(0.8, 2.1), 0.2, RATE, [[1, 1, 0.08], [1.93, 0.6, 0.05], [3.4, 0.4, 0.03]], { soft: 0.05, rng }), at(rng.range(0, 0.035)), 0.7 ** k);
        mixInto(x, burst(0.1, rng, 'high', 3800, 0.7, 0.0004, 0.05, 0.7));
        level = 0.14;
        break;
      case 'soft':
        x = glide(0.2, RATE, (t) => (o.hz ?? 150) * r * (1 + 0.4 * Math.exp(-t * 45)), ad(0.004, 0.11));
        mixInto(x, burst(0.14, rng, 'low', 700, 0.7, 0.004, 0.06, 0.8));
        break;
    }
    return done(x, o.target ?? level, RATE, 25);
  });

/** Something falls apart: a run of knocks that thins out. */
export const crumble = (id: string, stuff: Stuff, o: { count?: number; dur?: number; hz?: number; variants?: number; target?: number } = {}): HitDef =>
  hit(id, o.variants ?? 3, (_v, rng) => {
    const dur = o.dur ?? 0.7;
    const x = seconds(dur + 0.35, RATE);
    const one = knock('k', stuff, { hz: o.hz, target: 0.2 });
    for (let k = 0; k < (o.count ?? 9); k++) {
      const u = k === 0 ? 0 : rng.next() ** 1.7;
      mixInto(x, one.render(0, rng).ch[0]!, at(u * dur), (k === 0 ? 1 : rng.range(0.3, 0.8)) * (1 - 0.65 * u));
    }
    return done(x, o.target ?? 0.19, RATE, 60);
  });

/** Dry click for ratchets, sliders, dials. */
export const tick = (id = 'tick', o: { hz?: number; t60?: number; variants?: number; target?: number } = {}): HitDef =>
  hit(id, o.variants ?? 3, (_v, rng) => {
    const x = modal((o.hz ?? 2300) * rng.range(0.97, 1.03), 0.08, RATE, [[1, 1, o.t60 ?? 0.018], [1.67, 0.6, (o.t60 ?? 0.018) * 0.7], [2.71, 0.35, (o.t60 ?? 0.018) * 0.5]], { soft: 0.05, rng });
    mixInto(x, burst(0.008, rng, 'band', (o.hz ?? 2300) * 1.8, 0.8, 0.0002, 0.004, 0.6));
    return done(x, o.target ?? 0.07, RATE, 8);
  });

/** Two-part mechanical click: button, latch, clip. */
export const latch = (id = 'latch', o: { hz?: number; gap?: number; target?: number } = {}): HitDef =>
  hit(id, 2, (_v, rng) => {
    const x = seconds(0.2, RATE);
    const hz = o.hz ?? 1150;
    mixInto(x, modal(hz * 0.72, 0.1, RATE, [[1, 1, 0.03], [2.3, 0.6, 0.018], [4.4, 0.4, 0.01]], { soft: 0.1, rng }), 0, 0.7);
    mixInto(x, burst(0.02, rng, 'band', 2600, 0.8, 0.0003, 0.008, 0.6), 0, 0.7);
    const g = at((o.gap ?? 0.038) * rng.range(0.9, 1.1));
    mixInto(x, modal(hz, 0.1, RATE, [[1, 1, 0.035], [2.1, 0.7, 0.02], [3.8, 0.5, 0.012]], { soft: 0.06, rng }), g);
    mixInto(x, burst(0.02, rng, 'high', 3000, 0.8, 0.0002, 0.008, 0.7), g);
    return done(x, o.target ?? 0.13, RATE, 12);
  });

// ---------------------------------------------------------------- air

export const whoosh = (id = 'whoosh', o: { dur?: number; from?: number; to?: number; q?: number; peak?: number; variants?: number; target?: number } = {}): HitDef =>
  hit(id, o.variants ?? 3, (_v, rng) => {
    const r = rng.range(0.92, 1.08);
    const go = () => swish((o.dur ?? 0.4) * rng.range(0.97, 1.03), rng, (o.from ?? 380) * r, (o.to ?? 1900) * r, o.q ?? 1, o.peak ?? 0.5);
    const a = go();
    const b = go();
    const n = Math.min(a.length, b.length);
    return done(narrow([a.slice(0, n), b.slice(0, n)], 0.55), o.target ?? 0.1, RATE, 20);
  });

/** Falling-shell whistle (loop); bend it with `rate`. */
export const fallWhistle = (id = 'fall', o: { hz?: number; breath?: number } = {}): HitDef =>
  endless(id, 1.6, 32000, 0.13, (n, rng) => {
    const hz = o.hz ?? 1150;
    const x = tone({ hz, dur: n / 32000, rate: 32000, rng, tables: [cycle([1, 0.12, 0.05], hz, 32000)], amp: () => 1, vibrato: { hz: 7.5, cents: 16, delay: 0 }, drift: 5 });
    const b = noise(n, rng);
    biquad(b, 'band', hz, 7, 32000);
    mixInto(x, b, 0, (o.breath ?? 0.5) * 4);
    return [x];
  });

/** Wind (loop): gusts wander through a band. */
export const wind = (id = 'wind', o: { low?: number; high?: number; whistle?: number; dur?: number } = {}): HitDef =>
  endless(id, o.dur ?? 9, 22050, 0.09, (n, rng) =>
    wide(() => {
      const dur = n / 22050;
      const x = pinkNoise(n, rng);
      const g = wander(dur, 1.3, rng);
      const g2 = wander(dur, 0.45, rng);
      const lo = o.low ?? 220;
      const hi = o.high ?? 900;
      sweep(x, 'band', (t) => lo * (hi / lo) ** (0.75 * g(t) + 0.25 * g2(t)), 0.8, 22050);
      shape(x, 22050, (t) => 0.35 + 0.65 * g(t));
      if (o.whistle) {
        const w = noise(n, rng);
        sweep(w, 'band', (t) => 620 + 420 * g(t) + 60 * g2(t), 22, 22050);
        shape(w, 22050, (t) => g(t) ** 2.5);
        mixInto(x, w, 0, o.whistle * 1.6);
      }
      return x;
    }),
  );

/** Sharp inflow of air before something big, stops dead at the end. */
export const inhale = (id = 'inhale', dur = 0.7): HitDef =>
  hit(id, 1, (_v, rng) => {
    const x = pinkNoise(at(dur), rng);
    sweep(x, 'band', (t) => 260 + 3400 * (t / dur) ** 2.2, 1.1, RATE);
    shape(x, RATE, (t) => (t / dur) ** 2.6);
    return done(x, 0.13, RATE, 6);
  });

// ---------------------------------------------------------------- water

/** One air bubble: a sine that rises while it dies. */
function drop(rng: Rng, hz: number, dur = 0.09, rise = 0.9): Float32Array {
  const len = dur * rng.range(0.7, 1.3);
  return glide(len, RATE, (t) => hz * (1 + rise * (t / len) ** 1.6), (t) => (1 - Math.exp(-t * 900)) * Math.exp((-5.2 * t) / len));
}

export const bubble = (id = 'bubble', o: { hz?: number; count?: number; dur?: number; variants?: number; target?: number } = {}): HitDef =>
  hit(id, o.variants ?? 4, (_v, rng) => {
    const count = o.count ?? 1;
    const dur = o.dur ?? 0.12 + count * 0.05;
    const x = seconds(dur + 0.2, RATE);
    for (let k = 0; k < count; k++) mixInto(x, drop(rng, (o.hz ?? 620) * rng.range(0.7, 1.55), 0.1), at(k === 0 ? 0 : rng.next() * dur), k === 0 ? 1 : rng.range(0.3, 0.9));
    return done(x, o.target ?? 0.12, RATE, 20);
  });

/** Something falls into water. */
export const splash = (id = 'splash', o: { size?: number; variants?: number; target?: number } = {}): HitDef =>
  hit(id, o.variants ?? 3, (_v, rng) => {
    const s = o.size ?? 1;
    const dur = 0.55 + 0.8 * s;
    const ch = wide(() => {
      const x = seconds(dur + 0.2, RATE);
      const slap = noise(at(dur), rng);
      sweep(slap, 'band', (t) => 700 + 1900 * Math.exp(-t * 9) + 500 * smooth(0.05, 0.3, t), 0.55, RATE);
      shape(slap, RATE, (t) => (1 - Math.exp(-t * 700)) * (0.7 * Math.exp(-t * (15 / s)) + 0.3 * Math.exp(-t * (4.4 / s))));
      mixInto(x, slap, 0, 1);
      const spray = noise(at(dur), rng);
      highpass1(spray, 3600, RATE);
      const g = wander(dur, 0.03, rng);
      shape(spray, RATE, (t) => smooth(0.03, 0.12, t) * Math.exp(-t * (4.6 / s)) * (0.3 + g(t)));
      mixInto(x, spray, at(0.02), 0.32);
      for (let k = 0; k < 10 * s + 4; k++) mixInto(x, drop(rng, rng.range(330, 1500) / Math.sqrt(s), 0.08), at(0.06 + rng.next() ** 1.4 * dur * 0.8), rng.range(0.1, 0.36));
      return x;
    });
    const plunge = glide(0.3, RATE, (t) => (190 + 120 * smooth(0.02, 0.18, t)) / Math.sqrt(s), ad(0.004, 0.17));
    for (const x of ch) mixInto(x, plunge, at(0.012), 0.6 * Math.min(1.3, s));
    return done(narrow(ch, 0.7), o.target ?? 0.17, RATE, 80);
  });

/** Running water (loop): hundreds of small bubbles over a soft hiss. `depth` 0 brook … 1 river. */
export const stream = (id = 'stream', o: { depth?: number; dur?: number } = {}): HitDef =>
  endless(id, o.dur ?? 7, 32000, 0.08, (n, rng) =>
    wide(() => {
      const depth = o.depth ?? 0.3;
      const dur = n / 32000;
      const x = pinkNoise(n, rng);
      biquad(x, 'band', 900 - 500 * depth, 0.5, 32000);
      scale(x, 0.5 + 0.6 * depth);
      const per = 60 - 25 * depth;
      for (let k = 0; k < per * dur; k++) {
        const len = rng.range(0.02, 0.09) * (1 + depth);
        const hz = (260 + 1700 * rng.next() ** 1.6) * (1.25 - 0.6 * depth);
        const d = glide(len, 32000, (t) => hz * (1 + 0.5 * (t / len)), (t) => Math.sin((Math.PI * t) / len) ** 1.3);
        mixInto(x, d, Math.floor(rng.next() * (n - d.length)), rng.range(0.03, 0.16));
      }
      return x;
    }),
  );

/** Rain (loop) from a drizzle to a downpour; `on` picks what it falls on. */
export const rain = (id = 'rain', o: { heavy?: number; on?: 'leaves' | 'water' | 'roof'; dur?: number } = {}): HitDef =>
  endless(id, o.dur ?? 6, 32000, 0.085, (n, rng) =>
    wide(() => {
      const heavy = o.heavy ?? 0.5;
      const x = noise(n, rng);
      highpass1(x, 1500, 32000);
      lowpass1(x, 7800, 32000);
      scale(x, 0.1 + 0.3 * heavy);
      const on = o.on ?? 'leaves';
      for (let k = 0; k < (n / 32000) * (70 + 160 * heavy); k++) {
        const p = Math.floor(rng.next() * (n - 2600));
        const g = rng.range(0.05, 0.5) * rng.next();
        if (on === 'water') {
          const hz = rng.range(900, 3200);
          mixInto(x, glide(0.035, 32000, (t) => hz * (1 + 9 * t), (t) => Math.exp(-t * 130)), p, g);
        } else mixInto(x, modal(rng.range(on === 'roof' ? 500 : 1500, on === 'roof' ? 1900 : 5200), 0.03, 32000, [[1, 1, 0.014], [1.7, 0.7, 0.01]], { soft: 0.08, rng }), p, g * 1.4);
      }
      return x;
    }),
  );

/** Slow lapping at the shore (loop). */
export const lapping = (id = 'lapping', dur = 8): HitDef =>
  endless(id, dur, 22050, 0.06, (n, rng) =>
    wide(() => {
      const x = seconds(n / 22050, 22050);
      let t = 0;
      while (t < n / 22050 - 2) {
        const w = pinkNoise(at(1.6, 22050), rng);
        sweep(w, 'band', (u) => 300 + 700 * Math.sin((Math.PI * u) / 1.6), 0.8, 22050);
        shape(w, 22050, (u) => Math.sin((Math.PI * Math.min(1, u / 1.6)) ** 0.8) ** 2);
        mixInto(x, w, at(t, 22050), rng.range(0.4, 1));
        t += rng.range(0.7, 1.5);
      }
      mixInto(x, pinkNoise(n, rng), 0, 0.05);
      return x;
    }),
  );

// ---------------------------------------------------------------- fire, electricity, machines

/** Fire (loop): breath of the flame plus crackling. */
export const fire = (id = 'fire', dur = 6): HitDef =>
  endless(id, dur, 32000, 0.07, (n, rng) =>
    wide(() => {
      const x = brownNoise(n, rng);
      const g = wander(n / 32000, 0.14, rng);
      shape(x, 32000, (t) => 0.4 + 0.6 * g(t));
      for (let k = 0; k < (n / 32000) * 16; k++) {
        const b = noise(Math.floor(rng.range(30, 260)), rng);
        shape(b, 32000, (t) => Math.exp(-t * 700));
        mixInto(x, b, Math.floor(rng.next() * (n - 300)), rng.range(0.1, 0.9) * rng.next());
      }
      return x;
    }),
  );

/** Spark jumping across a wire. */
export const zap = (id = 'zap', o: { dur?: number; hz?: number; variants?: number; target?: number } = {}): HitDef =>
  hit(id, o.variants ?? 3, (_v, rng) => {
    const dur = o.dur ?? 0.28;
    const hz = o.hz ?? 100;
    const x = seconds(dur, RATE);
    const gate = wander(dur, 0.012, rng);
    let p = 0;
    for (let i = 0; i < x.length; i++) {
      p += hz / RATE;
      const saw = 2 * (p % 1) - 1;
      x[i] = (Math.sign(saw) * Math.abs(saw) ** 6 + rng.bi() * 0.8) * (gate(i / RATE) > 0.42 ? 1 : 0.12);
    }
    biquad(x, 'high', 900, 0.7, RATE);
    biquad(x, 'peak', 3600, 1, RATE, 6);
    shape(x, RATE, (t) => (1 - Math.exp(-t * 3000)) * Math.exp((-3.2 * t) / dur));
    mixInto(x, burst(0.03, rng, 'high', 2000, 0.7, 0.0002, 0.012, 1.2));
    warm([x], 1.5);
    return done(x, o.target ?? 0.17, RATE, 14);
  });

/** Small engine (loop): firing strokes through a tin body. `rate` is the throttle. */
export const motor = (id = 'motor', o: { hz?: number; tin?: number; growl?: number } = {}): HitDef =>
  hit(id, 1, (_v, rng) => {
    const rate = 32000;
    const hz = o.hz ?? 31;
    const cycles = 32;
    const period = Math.round(rate / hz);
    const x = new Float32Array(period * cycles * 2);
    for (let k = 0; k < cycles; k++) {
      // two cylinders: every other stroke is a little weaker
      const g = (k % 2 ? 0.78 : 1) * rng.range(0.88, 1.08);
      const stroke = seconds(0.075, rate);
      mixInto(stroke, glide(0.07, rate, (t) => 74 + 90 * Math.exp(-t * 70), ad(0.002, 0.05)), 0, 1);
      const b = noise(Math.floor(0.04 * rate), rng);
      lowpass1(b, 1300, rate);
      shape(b, rate, ad(0.001, 0.022));
      mixInto(stroke, b, 0, 0.9 * (o.growl ?? 1));
      mixInto(stroke, modal(620 * rng.range(0.97, 1.03), 0.05, rate, [[1, 1, 0.03], [2.3, 0.7, 0.02], [4.1, 0.4, 0.012]], { soft: 0.1, rng }), 0, 0.28 * (o.tin ?? 1));
      const start = k * period + Math.floor(rng.range(-0.015, 0.015) * period);
      for (let i = 0; i < stroke.length; i++) {
        const j = (start + i + period * cycles) % (period * cycles);
        x[j] = x[j]! + stroke[i]! * g;
      }
    }
    // the loop closes on itself, so a second copy after it is all the player needs
    x.copyWithin(period * cycles, 0, period * cycles);
    level([x], rate, 0.13, 0.9);
    const len = (period * cycles) / rate;
    return { rate, ch: [x], loop: [0, len] };
  });

/** Servo hum (loop) for turrets, reels and cranks. */
export const servo = (id = 'servo', hz = 210): HitDef =>
  endless(id, 1.5, 32000, 0.08, (n, rng) => {
    const x = tone({ hz, dur: n / 32000, rate: 32000, rng, tables: [cycle([1, 0.5, 0.65, 0.2, 0.3, 0.1, 0.12], hz, 32000)], amp: () => 1, vibrato: { hz: 23, cents: 14, delay: 0, tremolo: 0.25 }, drift: 3 });
    const b = noise(n, rng);
    biquad(b, 'band', hz * 11, 2, 32000);
    mixInto(x, b, 0, 0.5);
    return [x];
  });

// ---------------------------------------------------------------- animals

/** Buzzing insect (loop). `rate` follows its speed, `hz` its size: 180 a fly, 420 a mosquito. */
export const buzz = (id = 'buzz', o: { hz?: number; nasal?: number; flutter?: number } = {}): HitDef =>
  endless(id, 2.4, 32000, 0.09, (n, rng) => {
    const hz = o.hz ?? 420;
    const nasal = o.nasal ?? 1;
    const levels = Array.from({ length: 22 }, (_, i) => {
      const f = hz * (i + 1);
      const form = Math.exp(-(((f - 1250) / 700) ** 2)) + 0.65 * Math.exp(-(((f - 2900) / 900) ** 2));
      return (1 / (i + 1) ** 0.9) * 0.45 + form * nasal * 0.7;
    });
    const phases = levels.map(() => rng.next() * TAU);
    const flutter = wander(n / 32000, 0.05, rng);
    const x = tone({ hz, dur: n / 32000, rate: 32000, rng, tables: [cycle(levels, hz, 32000, phases)], amp: (t) => 0.7 + 0.3 * flutter(t), vibrato: { hz: 5.3, cents: 24 * (o.flutter ?? 1), delay: 0, tremolo: 0.1 }, drift: 18 });
    return [x];
  });

type Syllable = readonly [dur: number, from: number, to: number, gap: number, level?: number, trill?: number];

function song(list: readonly Syllable[], rng: Rng, air = 0.04): Float32Array {
  const total = list.reduce((s, [d, , , g]) => s + d + g, 0);
  const x = seconds(total + 0.1, RATE);
  let t = 0;
  const k = rng.range(0.95, 1.05);
  for (const [d, from, to, gap, lv = 1, trill = 0] of list) {
    const y = glide(d, RATE, (u) => k * (from * (to / from) ** (u / d) + (trill ? trill * Math.sin(TAU * 38 * u) : 0)), (u) => Math.sin(Math.PI * Math.min(1, u / d)) ** 0.7);
    mixInto(x, y, at(t), lv);
    if (air) mixInto(x, shape(biquad(noise(y.length, rng), 'band', (from + to) / 2, 5, RATE), RATE, (u) => Math.sin(Math.PI * Math.min(1, u / d))), at(t), air * 5 * lv);
    t += d + gap;
  }
  return x;
}

export type Bird = 'tit' | 'finch' | 'blackbird' | 'cuckoo' | 'swallow' | 'warbler' | 'gull' | 'lark';

export const bird = (id: string, kind: Bird, target = 0.07): HitDef =>
  hit(id, kind === 'cuckoo' ? 1 : 3, (v, rng) => {
    const r = (a: number, b: number) => rng.range(a, b);
    const list: Syllable[] = [];
    switch (kind) {
      case 'tit':
        for (let i = 0; i < 3 + v; i++) list.push([0.085, 4700, 4500, 0.05], [0.11, 3500, 3350, 0.07]);
        break;
      case 'finch':
        for (let i = 0; i < 9 + v; i++) list.push([0.055, 4600 - i * 170, 3500 - i * 110, 0.022, 0.6 + i * 0.04]);
        list.push([0.14, 2300, 4100, 0.02], [0.12, 3900, 2200, 0]);
        break;
      case 'blackbird':
        for (let i = 0; i < 4; i++) list.push([r(0.12, 0.26), r(1700, 2500), r(1700, 2600), r(0.03, 0.08), 1, i === 2 ? 60 : 0]);
        list.push([0.06, 3900, 5200, 0.02, 0.4], [0.05, 5000, 3800, 0, 0.35]);
        break;
      case 'cuckoo':
        list.push([0.2, 660, 655, 0.17], [0.32, 523, 518, 0.9], [0.2, 660, 655, 0.17], [0.32, 523, 518, 0]);
        break;
      case 'swallow':
        for (let i = 0; i < 12; i++) list.push([r(0.025, 0.06), r(3200, 6200), r(3200, 6200), r(0.008, 0.03), r(0.4, 1)]);
        break;
      case 'warbler':
        for (let i = 0; i < 10; i++) list.push([r(0.05, 0.12), r(2500, 4800), r(2500, 4800), r(0.015, 0.05), r(0.6, 1), r(0, 120)]);
        break;
      case 'lark':
        for (let i = 0; i < 16; i++) list.push([r(0.03, 0.07), r(3000, 5200), r(3400, 5600), 0.012, r(0.5, 1), 90]);
        break;
      case 'gull':
        for (let i = 0; i < 3; i++) list.push([0.34 - i * 0.05, 1500, 980, 0.12, 1 - i * 0.2, 45]);
        break;
    }
    const x = song(list, rng, kind === 'cuckoo' ? 0.02 : 0.03);
    if (kind === 'gull') warm([x], 2.4);
    return done(x, target, RATE, 20);
  });

export const crickets = (id = 'crickets', dur = 6): HitDef =>
  endless(id, dur, 32000, 0.05, (n, rng) =>
    wide(() => {
      const x = seconds(n / 32000, 32000);
      for (let c = 0; c < 3; c++) {
        const hz = rng.range(3900, 4900);
        const period = rng.range(0.42, 0.8);
        const pulses = 2 + rng.int(3);
        const g = [1, 0.5, 0.3][c]!;
        for (let t = rng.next() * period; t < n / 32000 - 0.2; t += period * rng.range(0.96, 1.04))
          for (let k = 0; k < pulses; k++) mixInto(x, glide(0.021, 32000, () => hz, (u) => Math.sin((Math.PI * u) / 0.021) ** 1.2), at(t + k * 0.031, 32000), g);
      }
      return x;
    }),
  );

export const frog = (id = 'frog'): HitDef =>
  hit(id, 3, (_v, rng) => {
    const hz = rng.range(560, 680);
    const pulses = 14 + rng.int(8);
    const x = seconds(pulses * 0.021 + 0.2, RATE);
    for (let k = 0; k < pulses; k++) {
      const p = modal(hz * (1 + 0.1 * (k / pulses)), 0.04, RATE, [[1, 1, 0.024], [1.92, 0.85, 0.018], [2.9, 0.5, 0.013], [4.1, 0.25, 0.009]], { soft: 0.4, rng });
      mixInto(x, p, at(k * 0.021), Math.sin((Math.PI * (k + 1)) / (pulses + 1)) ** 0.6);
    }
    warm([x], 1.5);
    return done(x, 0.09, RATE, 30);
  });

export const owl = (id = 'owl'): HitDef =>
  hit(id, 2, (v, rng) => {
    const hz = 372 * rng.range(0.98, 1.02);
    const list: [number, number, number][] = v === 0 ? [[0, 0.42, 1], [0.95, 0.13, 0.6], [1.16, 0.75, 1]] : [[0, 0.7, 1]];
    const x = seconds(2.3, RATE);
    for (const [t, d, g] of list) {
      const y = tone({ hz, dur: d + 0.1, rate: RATE, rng, tables: [cycle([1, 0.16, 0.05], hz, RATE)], amp: (u) => smooth(0, 0.07, u) * (1 - smooth(d - 0.12, d + 0.08, u)), cents: (u) => -120 * (1 - smooth(0, 0.09, u)) - 90 * smooth(d - 0.2, d + 0.1, u), vibrato: { hz: 8, cents: 18, delay: 0.2 } });
      const b = noise(y.length, rng);
      biquad(b, 'band', hz * 1.5, 1.4, RATE);
      shape(b, RATE, (u) => Math.sin(Math.PI * Math.min(1, u / (d + 0.1))));
      mixInto(y, b, 0, 0.3);
      mixInto(x, y, at(t), g);
    }
    return done(x, 0.09, RATE, 60);
  });

export const woodpecker = (id = 'woodpecker'): HitDef =>
  hit(id, 2, (_v, rng) => {
    const x = seconds(1, RATE);
    let t = 0;
    for (let k = 0; k < 15; k++) {
      mixInto(x, modal(640 * rng.range(0.98, 1.02), 0.08, RATE, [[1, 1, 0.04], [2.3, 0.6, 0.026], [4.2, 0.3, 0.014]], { soft: 0.1, rng }), at(t), Math.sin((Math.PI * (k + 1.5)) / 17) ** 0.7);
      t += 0.053 - k * 0.0011;
    }
    return done(x, 0.08, RATE, 40);
  });

// ---------------------------------------------------------------- toys, rewards, paper

/** Cork, bubble wrap, balloon: a short rising blip with a snap. */
export const pop = (id = 'pop', o: { hz?: number; snap?: number; variants?: number; target?: number } = {}): HitDef =>
  hit(id, o.variants ?? 4, (_v, rng) => {
    const hz = (o.hz ?? 520) * rng.range(0.92, 1.1);
    const x = glide(0.14, RATE, (t) => hz * (0.55 + 1.5 * smooth(0, 0.035, t)), (t) => (1 - Math.exp(-t * 1800)) * Math.exp(-t * 62));
    mixInto(x, burst(0.02, rng, 'band', 2400, 0.7, 0.0002, 0.008, o.snap ?? 0.8));
    return done(x, o.target ?? 0.17, RATE, 12);
  });

/** Boing of a trampoline or a spring. */
export const spring = (id = 'spring', o: { hz?: number; target?: number } = {}): HitDef =>
  hit(id, 2, (_v, rng) => {
    const hz = (o.hz ?? 165) * rng.range(0.96, 1.05);
    const wob = (t: number) => hz * (1 + 0.55 * smooth(0, 0.16, t) + 0.18 * Math.sin(TAU * 13 * t) * Math.exp(-t * 4));
    const x = glide(0.65, RATE, wob, ad(0.003, 0.5));
    mixInto(x, glide(0.65, RATE, (t) => wob(t) * 2.01, ad(0.003, 0.36)), 0, 0.5);
    mixInto(x, glide(0.65, RATE, (t) => wob(t) * 4.03, ad(0.002, 0.2)), 0, 0.25);
    mixInto(x, burst(0.05, rng, 'low', 500, 0.7, 0.001, 0.03, 1.2));
    warm([x], 1.3);
    return done(x, o.target ?? 0.18, RATE, 60);
  });

/** Rising shimmer of small bells (rewards, portals, magic). */
export const sparkle = (id = 'sparkle', o: { dur?: number; notes?: readonly number[]; count?: number; target?: number; down?: boolean } = {}): HitDef =>
  hit(id, 2, (_v, rng) => {
    const dur = o.dur ?? 0.8;
    const pcs = o.notes ?? [84, 86, 88, 91, 93, 96, 98, 100, 103];
    const count = o.count ?? 14;
    const ch = [seconds(dur + 0.9, RATE), seconds(dur + 0.9, RATE)] as [Float32Array, Float32Array];
    for (let k = 0; k < count; k++) {
      const u = k / (count - 1);
      const i = clamp(Math.round((o.down ? 1 - u : u) * (pcs.length - 1) + rng.range(-1, 1)), 0, pcs.length - 1);
      const s = modal(440 * 2 ** ((pcs[i]! - 69) / 12), 0.8, RATE, [[1, 1, 0.55], [2.76, 0.32, 0.2], [5.4, 0.14, 0.09]], { soft: 0.1, rng });
      const p = rng.next();
      const g = 0.4 + 0.6 * Math.sin(Math.PI * (0.15 + 0.75 * u));
      mixInto(ch[0], s, at(u * dur), g * Math.cos((p * Math.PI) / 2));
      mixInto(ch[1], s, at(u * dur), g * Math.sin((p * Math.PI) / 2));
    }
    return done(ch, o.target ?? 0.1, RATE, 120);
  });

/** Gate through space: a swirling band of air with a low pulse. */
export const warp = (id = 'warp', o: { up?: boolean; dur?: number; target?: number } = {}): HitDef =>
  hit(id, 2, (_v, rng) => {
    const dur = o.dur ?? 0.7;
    const up = o.up ?? true;
    const pos = (t: number) => (up ? t / dur : 1 - t / dur);
    const ch = wide((k) => {
      const x = noise(at(dur), rng);
      sweep(x, 'band', (t) => 260 * 9 ** pos(t) * (1 + 0.25 * Math.sin(TAU * 9 * t + k * 2)), 3.2, RATE);
      shape(x, RATE, (t) => Math.sin((Math.PI * t) / dur) ** 0.8);
      mixInto(x, glide(dur, RATE, (t) => 130 * 5 ** pos(t), (t) => Math.sin((Math.PI * t) / dur) * (0.6 + 0.4 * Math.sin(TAU * 17 * t + k))), 0, 0.35);
      return x;
    });
    return done(ch, o.target ?? 0.13, RATE, 40);
  });

/** Sheet of paper: page turn, card, stamp slip. */
export const paper = (id = 'paper', o: { dur?: number; target?: number; variants?: number } = {}): HitDef =>
  hit(id, o.variants ?? 3, (_v, rng) => {
    const dur = (o.dur ?? 0.34) * rng.range(0.9, 1.1);
    const g = wander(dur, 0.011, rng);
    const x = noise(at(dur), rng);
    sweep(x, 'band', (t) => 2100 + 2600 * Math.sin((Math.PI * t) / dur) + 900 * g(t), 0.7, RATE);
    shape(x, RATE, (t) => Math.sin((Math.PI * t) / dur) ** 1.5 * (0.25 + 0.9 * g(t) ** 2));
    mixInto(x, burst(0.04, rng, 'low', 700, 0.7, 0.002, 0.025, 0.7), at(dur * 0.86));
    return done(x, o.target ?? 0.075, RATE, 20);
  });

/** Pencil or chalk on paper (loop). */
export const scribble = (id = 'scribble', hz = 2700): HitDef =>
  endless(id, 2, 32000, 0.05, (n, rng) => {
    const x = noise(n, rng);
    const g = wander(n / 32000, 0.07, rng);
    sweep(x, 'band', (t) => hz * (0.8 + 0.5 * g(t)), 1.1, 32000);
    shape(x, 32000, (t) => g(t) ** 1.5);
    return [x];
  });

/** Open palm: on a table, on an arm, in the air next to your ear. */
export const slap = (id = 'slap', o: { hz?: number; wet?: number; variants?: number; target?: number } = {}): HitDef =>
  hit(id, o.variants ?? 4, (_v, rng) => {
    const x = seconds(0.32, RATE);
    mixInto(x, burst(0.06, rng, 'band', rng.range(1100, 1450), 0.7, 0.0003, 0.028, 1.3));
    mixInto(x, burst(0.02, rng, 'high', 3000, 0.7, 0.0002, 0.009, 0.8));
    mixInto(x, glide(0.16, RATE, (t) => (o.hz ?? 165) * (1 + 0.8 * Math.exp(-t * 60)), ad(0.0012, 0.09)), 0, 0.8);
    if (o.wet) mixInto(x, drop(rng, 480, 0.07, 1.4), at(0.012), o.wet * 0.6);
    warm([x], 1.4);
    return done(x, o.target ?? 0.22, RATE, 20);
  });

/** Fuse, sparkler or gas (loop). */
export const hiss = (id = 'hiss', o: { hz?: number; crackle?: number } = {}): HitDef =>
  endless(id, 1.8, 32000, 0.07, (n, rng) => {
    const x = noise(n, rng);
    const g = wander(n / 32000, 0.02, rng);
    biquad(x, 'band', o.hz ?? 5200, 0.7, 32000);
    shape(x, 32000, (t) => 0.55 + 0.45 * g(t));
    for (let k = 0; k < (n / 32000) * 60 * (o.crackle ?? 1); k++) {
      const b = noise(40 + rng.int(120), rng);
      shape(b, 32000, (t) => Math.exp(-t * 900));
      mixInto(x, b, Math.floor(rng.next() * (n - 200)), rng.range(0.1, 0.8));
    }
    return [x];
  });

/** Thunder: a crack that rolls away. `near` 0 … 1. */
export const thunder = (id = 'thunder', near = 0.4): HitDef =>
  hit(id, 2, (_v, rng) => {
    const dur = 5.2;
    const rate = 22050;
    const ch = wide(() => {
      const x = brownNoise(at(dur, rate), rng);
      const g = wander(dur, 0.22, rng);
      const env = points([[0, 0], [0.06 + 0.3 * (1 - near), 1], [0.9, 0.55], [2.2, 0.4], [dur, 0]]);
      sweep(x, 'low', (t) => 90 + (300 + 900 * near) * Math.exp(-t * 0.9), 0.6, rate);
      shape(x, rate, (t) => env(t) * (0.35 + 0.95 * g(t)));
      if (near > 0.3) {
        const c = noise(at(0.5, rate), rng);
        const j = wander(0.5, 0.012, rng);
        highpass1(c, 700, rate);
        shape(c, rate, (t) => Math.exp(-t * 11) * j(t) ** 2);
        mixInto(x, c, at(0.03, rate), near * 0.5);
      }
      return x;
    });
    edges(ch[0], rate, 3, 400);
    edges(ch[1], rate, 3, 400);
    return { rate, ch: level(ch, rate, 0.17, 0.92) } satisfies Rendered;
  });

export { burst, done, drop, endless, hit, narrow, wander, warm, wide };
