/**
 * Drums and small percussion. Each hit is rendered in a few variants, so repeated strokes never sound stamped.
 * The same `HitDef` type carries game sound effects (see fx.ts).
 */
import {
  ad, biquad, db, edges, glide, highpass1, level, lowpass1, mixInto, modal, noise, pinkNoise, Rng, saturate, scale, seconds, shape, smooth, sweep, TAU, type Rendered,
} from './dsp.ts';

export interface HitDef {
  kind: 'hit';
  id: string;
  variants: number;
  render(variant: number, rng: Rng): Rendered;
}

export const hit = (id: string, variants: number, render: HitDef['render']): HitDef => ({ kind: 'hit', id, variants, render });

export const RATE = 44100;

/** Finish a mono or stereo hit: clean edges, target loudness. */
export function done(x: Float32Array | [Float32Array, Float32Array], target = 0.2, rate = RATE, tail = 8): Rendered {
  const ch = Array.isArray(x) ? [...x] : [x];
  for (const c of ch) edges(c, rate, 0.15, tail);
  return { rate, ch: level(ch, rate, target, 0.95) };
}

/** Filtered noise burst with attack and T60. */
export function burst(dur: number, rng: Rng, kind: 'low' | 'band' | 'high', hz: number, q: number, attack: number, t60: number, gain = 1): Float32Array {
  const x = noise(Math.round(dur * RATE), rng);
  biquad(x, kind, hz, q, RATE);
  shape(x, RATE, ad(attack, t60));
  return scale(x, gain);
}

export const kick = (id = 'kick'): HitDef =>
  hit(id, 2, (_v, rng) => {
    const top = rng.range(125, 140);
    const x = glide(0.5, RATE, (t) => 50 + top * Math.exp(-t * 42), ad(0.0015, 0.36));
    mixInto(x, burst(0.03, rng, 'low', 3200, 0.7, 0.0003, 0.012, 0.8));
    mixInto(x, burst(0.12, rng, 'low', 260, 0.7, 0.001, 0.06, 0.7));
    saturate(x, 1.6);
    return done(x, 0.3);
  });

/** Marching bass drum: big soft beater and a skin that keeps moving. */
export const bassDrum = (id = 'bassdrum'): HitDef =>
  hit(id, 3, (_v, rng) => {
    const f = rng.range(55, 58);
    const x = modal(f, 1, RATE, [[1, 1, 0.75], [1.59, 0.55, 0.42], [2.14, 0.3, 0.3], [2.65, 0.2, 0.22], [3.5, 0.1, 0.14]], { soft: 2.2, rng });
    mixInto(x, glide(0.12, RATE, (t) => 60 + 60 * Math.exp(-t * 60), ad(0.002, 0.09)), 0, 0.7);
    mixInto(x, burst(0.12, rng, 'low', 420, 0.7, 0.002, 0.055, 1.5));
    mixInto(x, burst(0.03, rng, 'band', 1500, 0.7, 0.001, 0.012, 0.35));
    saturate(x, 1.25);
    return done(x, 0.3);
  });

interface SnareOptions {
  head?: number;
  wires?: number;
  crack?: number;
  soft?: boolean;
}

export const snare = (id = 'snare', o: SnareOptions = {}): HitDef =>
  hit(id, 4, (_v, rng) => {
    const head = (o.head ?? 188) * rng.range(0.985, 1.015);
    const x = seconds(0.42, RATE);
    mixInto(x, modal(head, 0.3, RATE, [[1, 1, 0.13], [1.59, 0.7, 0.1], [2.13, 0.45, 0.07], [2.9, 0.25, 0.05]], { soft: 0.3, rng }), 0, 0.8);
    mixInto(x, glide(0.05, RATE, (t) => head * (1.5 - 0.5 * smooth(0, 0.02, t)), ad(0.0005, 0.04)), 0, 0.5);
    const w = noise(Math.round(0.4 * RATE), rng);
    highpass1(w, 1300, RATE);
    biquad(w, 'peak', 3300, 0.8, RATE, 5);
    lowpass1(w, o.soft ? 5200 : 9500, RATE);
    shape(w, RATE, ad(0.001, o.wires ?? 0.17));
    mixInto(x, w, Math.round(rng.range(0.0005, 0.0025) * RATE), 0.62);
    if (!o.soft) mixInto(x, burst(0.02, rng, 'high', 2600, 0.7, 0.0002, 0.008, (o.crack ?? 1) * 0.9));
    if (!o.soft) saturate(x, 1.3);
    return done(x, o.soft ? 0.12 : 0.24);
  });

/** Tight marching snare for rolls and paradiddles. */
export const fieldSnare = (id = 'fieldsnare'): HitDef => snare(id, { head: 232, wires: 0.105, crack: 1.3 });
export const ghostSnare = (id = 'ghost'): HitDef => snare(id, { head: 215, wires: 0.085, soft: true });

export const rim = (id = 'rim'): HitDef =>
  hit(id, 2, (_v, rng) => {
    const x = modal(rng.range(790, 830), 0.12, RATE, [[1, 1, 0.045], [2.17, 0.7, 0.035], [3.3, 0.45, 0.025], [0.48, 0.5, 0.04]], { soft: 0.05, rng });
    mixInto(x, burst(0.015, rng, 'high', 3000, 0.7, 0.0002, 0.006, 0.7));
    return done(x, 0.17);
  });

export const brushTap = (id = 'brush'): HitDef =>
  hit(id, 4, (_v, rng) => {
    const x = burst(0.2, rng, 'band', rng.range(3300, 3900), 0.6, 0.004, 0.1);
    mixInto(x, modal(205, 0.12, RATE, [[1, 1, 0.07], [1.6, 0.5, 0.05]], { soft: 0.8, rng }), 0, 0.22);
    lowpass1(x, 7600, RATE);
    return done(x, 0.11);
  });

/** Circular stir over the snare head. */
export const brushStir = (id = 'stir'): HitDef =>
  hit(id, 3, (_v, rng) => {
    const x = noise(Math.round(0.42 * RATE), rng);
    sweep(x, 'band', (t) => 2400 + 2600 * Math.sin((Math.PI * t) / 0.42), 0.9, RATE);
    shape(x, RATE, (t) => Math.sin((Math.PI * t) / 0.42) ** 1.4 * (0.85 + 0.15 * Math.sin(t * 90)));
    return done(x, 0.06, RATE, 30);
  });

const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800, 1034, 1357];

function metal(dur: number, rng: Rng, spread = 0.02): Float32Array {
  const x = seconds(dur, RATE);
  for (const f0 of METAL) {
    const f = f0 * 2.05 * rng.range(1 - spread, 1 + spread);
    let p = rng.next();
    for (let i = 0; i < x.length; i++) {
      p += f / RATE;
      if (p >= 1) p -= 1;
      x[i] = x[i]! + (p < 0.5 ? 0.125 : -0.125);
    }
  }
  return x;
}

const hatOf = (id: string, t60: number, dur: number, target: number, hp: number): HitDef =>
  hit(id, 3, (_v, rng) => {
    const x = metal(dur, rng);
    mixInto(x, noise(x.length, rng), 0, 0.55);
    biquad(x, 'high', hp, 0.8, RATE);
    highpass1(x, hp * 0.7, RATE);
    shape(x, RATE, ad(0.0006, t60));
    return done(x, target);
  });

export const hat = (id = 'hat'): HitDef => hatOf(id, 0.055, 0.1, 0.085, 7200);
export const openHat = (id = 'openhat'): HitDef => hatOf(id, 0.5, 0.6, 0.085, 6600);

export const ride = (id = 'ride'): HitDef =>
  hit(id, 3, (_v, rng) => {
    const x = metal(1.5, rng, 0.03);
    mixInto(x, noise(x.length, rng), 0, 0.3);
    biquad(x, 'high', 4200, 0.7, RATE);
    shape(x, RATE, (t) => 0.75 * Math.exp(-t * 26) + 0.25 * Math.exp(-t * 3.4));
    mixInto(x, modal(rng.range(3150, 3250), 0.5, RATE, [[1, 1, 0.22], [1.47, 0.6, 0.18], [2.09, 0.4, 0.12]], { soft: 0.05, rng }), 0, 0.12);
    return done(x, 0.08, RATE, 200);
  });

export const crash = (id = 'crash'): HitDef =>
  hit(id, 2, (_v, rng) => {
    const side = (): Float32Array => {
      const x = noise(Math.round(2.4 * RATE), rng);
      mixInto(x, metal(2.4, rng, 0.05), 0, 0.9);
      highpass1(x, 420, RATE);
      sweep(x, 'low', (t) => 2600 + 9500 * Math.exp(-t * 2.2), 0.7, RATE);
      return shape(x, RATE, (t) => (1 - Math.exp(-t * 700)) * (0.7 * Math.exp(-t * 7) + 0.4 * Math.exp(-t * 2)));
    };
    return done([side(), side()], 0.17, RATE, 300);
  });

/** Mallet roll on a suspended cymbal: rises for `dur` seconds and stops at the top. */
export const cymbalSwell = (dur = 1.8, id = 'swell'): HitDef =>
  hit(id, 1, (_v, rng) => {
    const side = (): Float32Array => {
      const x = noise(Math.round((dur + 0.5) * RATE), rng);
      mixInto(x, metal(dur + 0.5, rng, 0.05), 0, 0.8);
      highpass1(x, 500, RATE);
      sweep(x, 'low', (t) => 700 + 8500 * smooth(0, dur, t) ** 2, 0.7, RATE);
      return shape(x, RATE, (t) => (t < dur ? (t / dur) ** 2.4 : Math.exp(-(t - dur) * 11)));
    };
    return done([side(), side()], 0.13, RATE, 80);
  });

export const shaker = (id = 'shaker'): HitDef =>
  hit(id, 4, (_v, rng) => {
    const x = noise(Math.round(0.13 * RATE), rng);
    biquad(x, 'band', rng.range(6200, 7000), 0.9, RATE);
    highpass1(x, 3200, RATE);
    const up = rng.range(0.018, 0.026);
    shape(x, RATE, (t) => (t < up ? (t / up) ** 1.6 : Math.exp(-(t - up) * 62)));
    return done(x, 0.07);
  });

function jingles(dur: number, rng: Rng, lo: number, hi: number, count: number, t60: number): Float32Array {
  const x = seconds(dur, RATE);
  for (let i = 0; i < count; i++) {
    const f = rng.range(lo, hi);
    mixInto(x, modal(f, t60, RATE, [[1, 1, rng.range(t60 * 0.4, t60)], [rng.range(1.2, 1.5), 0.6, t60 * 0.4]], { soft: 0.05, rng }), Math.round(rng.range(0, 0.012) * RATE), 1 / count);
  }
  return x;
}

export const tambourine = (id = 'tambourine'): HitDef =>
  hit(id, 4, (_v, rng) => {
    const x = jingles(0.32, rng, 5200, 11500, 14, 0.22);
    mixInto(x, burst(0.12, rng, 'high', 5200, 0.8, 0.0006, 0.06, 0.12));
    mixInto(x, burst(0.03, rng, 'band', 900, 1, 0.0005, 0.015, 0.1));
    return done(x, 0.08);
  });

export const sleighBells = (id = 'sleigh'): HitDef =>
  hit(id, 4, (_v, rng) => {
    const x = seconds(0.4, RATE);
    for (let k = 0; k < 4; k++) mixInto(x, jingles(0.3, rng, 3400, 8200, 9, 0.24), Math.round(rng.range(0, 0.07) * RATE), k === 0 ? 1 : 0.6);
    return done(x, 0.07);
  });

export const clap = (id = 'clap'): HitDef =>
  hit(id, 4, (_v, rng) => {
    const x = seconds(0.34, RATE);
    let at = 0;
    for (let k = 0; k < 4; k++) {
      mixInto(x, burst(0.05, rng, 'band', rng.range(1000, 1500), 1, 0.0004, 0.02), Math.round(at * RATE), 0.8);
      at += rng.range(0.006, 0.012);
    }
    mixInto(x, burst(0.28, rng, 'band', 1250, 0.7, 0.001, 0.17, 0.55), Math.round(at * RATE));
    return done(x, 0.17);
  });

export const fingerSnap = (id = 'snap'): HitDef =>
  hit(id, 4, (_v, rng) => {
    const x = seconds(0.26, RATE);
    const f = rng.range(1900, 2250);
    mixInto(x, burst(0.02, rng, 'band', 1100, 1, 0.001, 0.012, 0.3));
    mixInto(x, modal(f, 0.06, RATE, [[1, 1, 0.028], [1.62, 0.5, 0.02], [0.6, 0.4, 0.03]], { soft: 0.06, rng }), Math.round(0.011 * RATE), 0.7);
    mixInto(x, burst(0.05, rng, 'band', 2700, 1.2, 0.0002, 0.026, 1), Math.round(0.011 * RATE));
    // the little room every finger snap brings along
    for (const [t, g] of [[0.019, 0.22], [0.031, 0.15], [0.047, 0.1], [0.066, 0.07]] as const) mixInto(x, burst(0.05, rng, 'band', 2100, 0.8, 0.001, 0.05, g), Math.round((0.011 + t) * RATE));
    return done(x, 0.13);
  });

export const cajon = (slap: boolean, id = slap ? 'cajonslap' : 'cajon'): HitDef =>
  hit(id, 3, (_v, rng) => {
    if (slap) {
      const x = modal(rng.range(215, 230), 0.25, RATE, [[1, 1, 0.09], [1.9, 0.7, 0.07], [3.1, 0.4, 0.045]], { soft: 0.2, rng });
      mixInto(x, burst(0.16, rng, 'high', 2200, 0.7, 0.0006, 0.075, 0.55));
      mixInto(x, burst(0.04, rng, 'band', 1100, 0.8, 0.0004, 0.02, 0.8));
      return done(x, 0.2);
    }
    const x = glide(0.4, RATE, (t) => 74 + 46 * Math.exp(-t * 50), ad(0.002, 0.26));
    mixInto(x, burst(0.08, rng, 'band', 420, 0.8, 0.001, 0.035, 0.9));
    return done(x, 0.27);
  });

/** Skin drum with a pitch: bongos, congas, toms, taiko. */
export const skin = (id: string, hz: number, t60: number, o: { slap?: number; bend?: number; target?: number; grit?: number } = {}): HitDef =>
  hit(id, 3, (_v, rng) => {
    const f = hz * rng.range(0.99, 1.01);
    const dur = Math.min(1.8, t60 * 1.4 + 0.08);
    const x = glide(dur, RATE, (t) => f * (1 + (o.bend ?? 0.25) * Math.exp(-t * 34)), ad(0.0012, t60));
    mixInto(x, modal(f, dur, RATE, [[1.59, 0.5, t60 * 0.55], [2.14, 0.32, t60 * 0.42], [2.65, 0.18, t60 * 0.3], [3.16, 0.1, t60 * 0.2]], { soft: 0.4, rng }));
    mixInto(x, burst(0.05, rng, 'band', Math.min(4200, hz * 9), 0.7, 0.0004, 0.018, 0.9 * (o.slap ?? 0.6)));
    mixInto(x, burst(0.14, rng, 'low', hz * 4, 0.7, 0.001, 0.05, 0.5));
    if (o.grit) saturate(x, 1 + o.grit);
    return done(x, o.target ?? 0.21, RATE, 20);
  });

export const bongoHi = (): HitDef => skin('bongohi', 415, 0.13, { slap: 1 });
export const bongoLo = (): HitDef => skin('bongolo', 300, 0.18, { slap: 0.9 });
export const conga = (): HitDef => skin('conga', 205, 0.34, { slap: 0.7 });
export const tomHi = (): HitDef => skin('tomhi', 176, 0.42, { slap: 0.6, target: 0.24 });
export const tomLo = (): HitDef => skin('tomlo', 104, 0.6, { slap: 0.5, target: 0.27 });
export const taiko = (): HitDef => skin('taiko', 64, 1.05, { slap: 0.45, bend: 0.5, target: 0.3, grit: 0.5 });

const block = (id: string, hz: number, partials: [number, number, number][], target: number): HitDef =>
  hit(id, 2, (_v, rng) => {
    const x = modal(hz * rng.range(0.99, 1.01), 0.2, RATE, partials, { soft: 0.07, rng });
    mixInto(x, burst(0.01, rng, 'band', hz * 2.2, 1, 0.0002, 0.005, 0.5));
    return done(x, target);
  });

export const woodblock = (id = 'woodblock', hz = 960): HitDef => block(id, hz, [[1, 1, 0.075], [2.57, 0.45, 0.04], [4.1, 0.2, 0.02], [0.52, 0.3, 0.05]], 0.15);
export const claves = (id = 'claves'): HitDef => block(id, 2480, [[1, 1, 0.075], [2.4, 0.25, 0.03]], 0.13);

export const cowbell = (id = 'cowbell'): HitDef =>
  hit(id, 2, (_v, rng) => {
    const x = modal(rng.range(555, 566), 0.4, RATE, [[1, 1, 0.24], [1.504, 0.9, 0.2], [2.94, 0.45, 0.12], [3.95, 0.35, 0.09], [5.2, 0.2, 0.06]], { soft: 0.08, rng });
    saturate(x, 1.5);
    return done(x, 0.13);
  });

export const triangle = (id = 'triangle', damped = false): HitDef =>
  hit(id, 2, (_v, rng) => {
    const t = damped ? 0.13 : 2.1;
    const x = modal(rng.range(1300, 1320), damped ? 0.2 : 1.9, RATE, [[1, 0.3, t], [2.71, 0.8, t], [4.13, 1, t * 0.8], [5.3, 0.7, t * 0.7], [6.8, 0.5, t * 0.5], [8.45, 0.3, t * 0.35]], { soft: 0.05, rng });
    return done(x, 0.055, RATE, damped ? 10 : 200);
  });

export const castanets = (id = 'castanets'): HitDef =>
  hit(id, 4, (_v, rng) => {
    const x = seconds(0.12, RATE);
    const n = rng.next() < 0.5 ? 1 : 2;
    for (let k = 0; k < n; k++)
      mixInto(x, modal(rng.range(1850, 2150), 0.06, RATE, [[1, 1, 0.03], [1.48, 0.7, 0.025], [2.6, 0.35, 0.015]], { soft: 0.04, rng }), Math.round(k * rng.range(0.012, 0.02) * RATE), k ? 0.6 : 1);
    return done(x, 0.13);
  });

export const guiro = (id = 'guiro'): HitDef =>
  hit(id, 2, (_v, rng) => {
    const x = seconds(0.3, RATE);
    const n = 15;
    for (let k = 0; k < n; k++) {
      const at = 0.21 * (k / n) ** 0.9;
      mixInto(x, burst(0.02, rng, 'band', 2300 + k * 60, 2.4, 0.0003, 0.012, 0.4 + 0.6 * (k / n)), Math.round(at * RATE));
    }
    return done(x, 0.1);
  });

/** Short roll of soft strokes that swells into the next bar (military drum pick-up). */
export const snareRoll = (dur = 1, id = 'roll'): HitDef =>
  hit(id, 1, (_v, rng) => {
    const x = seconds(dur + 0.25, RATE);
    const strokes = Math.round(dur * 23);
    const one = ghostSnare().render(0, rng).ch[0]!;
    const two = ghostSnare().render(1, rng).ch[0]!;
    for (let k = 0; k < strokes; k++) {
      const t = (k / strokes) * dur;
      const v = 0.25 + 0.75 * (t / dur) ** 1.6;
      mixInto(x, k % 2 ? one : two, Math.round((t + rng.range(0, 0.004)) * RATE), v * rng.range(0.85, 1.05));
    }
    return done(x, 0.17, RATE, 60);
  });

/** Air moving past: shared by drums (swishes) and effects. */
export function swish(dur: number, rng: Rng, from: number, to: number, q: number, peakAt = 0.45): Float32Array {
  const x = pinkNoise(Math.round(dur * RATE), rng);
  sweep(x, 'band', (t) => from * (to / from) ** (t / dur), q, RATE);
  shape(x, RATE, (t) => {
    const u = t / dur;
    return u < peakAt ? smooth(0, peakAt, u) : 1 - smooth(peakAt, 1, u);
  });
  return x;
}

export { db, TAU };
