/**
 * Pitched instruments, synthesised note by note into short samples. A game lists the ones it needs in its bank:
 *
 *   export const BANK = [nylonGuitar(), flute(), pizzicato({ from: 48, to: 84 }), …];
 *
 * Every factory takes a range (MIDI notes) and an optional id, so one game can hold two colours of one instrument.
 * Notes between the rendered roots are reached by playback rate, never by more than two semitones.
 */
import {
  ad, body, clamp, cycle, db, edges, highpass1, impulse, level, loopable, lowpass1, midiHz, mixInto, modal, noise, pinkNoise, biquad,
  pluck, points, Rng, saturate, sawLevels, scale, seconds, shape, smooth, sweep, TAU, tone, type Rendered,
} from './dsp.ts';

export interface InstrumentDef {
  kind: 'pitched';
  id: string;
  roots: readonly number[];
  /** velocities that get their own rendering, ascending */
  layers: readonly number[];
  /** fade after the written end of a note, s */
  release: number;
  /** rings out regardless of the written length */
  ring: boolean;
  render(midi: number, vel: number, rng: Rng): Rendered;
}

export interface Range {
  id?: string;
  from?: number;
  to?: number;
  step?: number;
  /** how many strengths of a stroke get their own recording; one is enough for a player in the background and saves memory */
  layers?: readonly number[];
}

const rootsOf = (from: number, to: number, step: number): number[] => {
  const out: number[] = [];
  for (let m = from; m < to + step - 1; m += step) out.push(m);
  return out;
};

function def(
  id: string,
  r: Range | undefined,
  d: { from: number; to: number; step?: number; layers?: readonly number[]; release: number; ring?: boolean },
  render: InstrumentDef['render'],
): InstrumentDef {
  return {
    kind: 'pitched',
    id: r?.id ?? id,
    roots: rootsOf(r?.from ?? d.from, r?.to ?? d.to, r?.step ?? d.step ?? 3),
    layers: r?.layers ?? d.layers ?? [0.8],
    release: d.release,
    ring: d.ring ?? false,
    render,
  };
}

const mono = (x: Float32Array, rate: number, target = 0.16, tail = 30): Rendered => {
  edges(x, rate, 0.4, tail);
  return { rate, ch: level([x], rate, target) };
};

const stereo = (l: Float32Array, r: Float32Array, rate: number, target = 0.16, tail = 30): Rendered => {
  edges(l, rate, 0.4, tail);
  edges(r, rate, 0.4, tail);
  return { rate, ch: level([l, r], rate, target) };
};

function panInto(l: Float32Array, r: Float32Array, x: Float32Array, pan: number, at = 0, gain = 1): void {
  mixInto(l, x, at, gain * Math.cos(((pan + 1) * Math.PI) / 4));
  mixInto(r, x, at, gain * Math.sin(((pan + 1) * Math.PI) / 4));
}

/** Quieter recordings of softer strokes: the engine adds the rest of the dynamics by gain. */
const byVel = (vel: number): number => 0.75 + 0.25 * vel;

/** Short filtered knock: fingertip, mallet, key. */
function knock(rate: number, rng: Rng, hz: number, q: number, t60: number, gain: number): Float32Array {
  const n = noise(Math.round(rate * Math.min(0.3, t60 * 1.4)), rng);
  biquad(n, 'band', hz, q, rate);
  shape(n, rate, ad(0.0006, t60));
  return scale(n, gain);
}

// ================================================================ strings

export const nylonGuitar = (r?: Range): InstrumentDef =>
  def('guitar', r, { from: 40, to: 84, layers: [0.45, 0.9], release: 0.16 }, (midi, vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const t60 = 5.2 * (82 / hz) ** 0.48;
    const x = pluck({ hz, dur: Math.min(3.4, t60 * 0.95), rate, t60, t60hi: 0.3 + 0.18 * vel, pick: 0.21, bright: 1500 + vel * 2900, grit: 0.12, spread: 0.7, rng });
    const y = body(x, rate, [[104, 5, 0.75], [206, 7, 0.6], [392, 7, 0.32], [570, 8, 0.22], [905, 7, 0.14]], 0.8);
    mixInto(y, knock(rate, rng, 240, 1.2, 0.05, 1.6 * vel));
    return mono(y, rate, 0.17 * byVel(vel));
  });

export const ukulele = (r?: Range): InstrumentDef =>
  def('ukulele', r, { from: 60, to: 88, layers: [0.5, 0.9], release: 0.1 }, (midi, vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const t60 = 1.5 * (262 / hz) ** 0.4;
    const x = pluck({ hz, dur: Math.min(1.7, t60 * 1.1), rate, t60, t60hi: 0.2 + 0.12 * vel, pick: 0.33, bright: 1900 + vel * 3000, grit: 0.16, spread: 1.4, rng });
    const y = body(x, rate, [[262, 5, 0.9], [488, 6, 0.6], [790, 6, 0.35], [1310, 6, 0.2]], 0.65);
    mixInto(y, knock(rate, rng, 420, 1.1, 0.035, 1.4 * vel));
    return mono(y, rate, 0.16 * byVel(vel));
  });

export const banjo = (r?: Range): InstrumentDef =>
  def('banjo', r, { from: 50, to: 86, release: 0.08 }, (midi, vel, rng) => {
    const rate = 44100;
    const hz = midiHz(midi);
    const x = pluck({ hz, dur: 1.3, rate, t60: 1.25 * (262 / hz) ** 0.35, t60hi: 0.36, pick: 0.12, bright: 5200, grit: 0.25, spread: 2.2, rng });
    const y = body(x, rate, [[310, 3, 0.9], [640, 3.5, 0.8], [1180, 3, 0.55], [2300, 2.5, 0.35]], 0.35);
    mixInto(y, knock(rate, rng, 900, 0.9, 0.03, 1.8 * vel));
    return mono(y, rate, 0.15);
  });

/** Pairs of steel strings; written long notes are played as a tremolo by the composer, not here. */
export const mandolin = (r?: Range): InstrumentDef =>
  def('mandolin', r, { from: 55, to: 91, release: 0.09 }, (midi, vel, rng) => {
    const rate = 44100;
    const hz = midiHz(midi);
    const make = (cents: number) =>
      pluck({ hz: hz * 2 ** (cents / 1200), dur: 1.5, rate, t60: 1.4 * (262 / hz) ** 0.4, t60hi: 0.42, pick: 0.16, bright: 3200 + vel * 2600, grit: 0.2, spread: 1, rng });
    const a = make(-5);
    mixInto(a, make(6), Math.round(rate * 0.004), 0.85);
    const y = body(a, rate, [[290, 4, 0.7], [560, 5, 0.6], [1050, 5, 0.35]], 0.6);
    return mono(y, rate, 0.15);
  });

export const harp = (r?: Range): InstrumentDef =>
  def('harp', r, { from: 38, to: 98, step: 4, layers: [0.45, 0.9], release: 0.7 }, (midi, vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const t60 = 4.6 * (262 / hz) ** 0.5;
    const x = pluck({ hz, dur: Math.min(3.6, t60), rate, t60, t60hi: 0.42 + 0.25 * vel, pick: 0.42, bright: 1300 + vel * 2600, grit: 0.05, spread: 0.6, rng });
    const y = body(x, rate, [[172, 4, 0.4], [335, 5, 0.35], [620, 5, 0.2]], 0.9);
    return mono(y, rate, 0.15 * byVel(vel));
  });

/** Small string section plucking together, in stereo. */
export const pizzicato = (r?: Range): InstrumentDef =>
  def('pizz', r, { from: 43, to: 88, layers: [0.45, 0.95], release: 0.12, ring: true }, (midi, vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const dur = clamp(1.15 * (196 / hz) ** 0.3, 0.55, 1.3);
    const l = seconds(dur, rate);
    const rr = seconds(dur, rate);
    for (let i = 0; i < 4; i++) {
      const x = pluck({
        hz: hz * 2 ** ((rng.gauss() * 4) / 1200), dur: dur - 0.02, rate, t60: dur * 0.85, t60hi: 0.05 + 0.035 * vel, pick: rng.range(0.2, 0.3), bright: 1500 + vel * 3000, grit: 0.22, spread: 1.6, rng,
      });
      panInto(l, rr, x, (i / 3) * 1.2 - 0.6, i === 0 ? 0 : Math.round(rng.range(0.001, 0.013) * rate));
    }
    for (const c of [l, rr]) c.set(body(c, rate, [[285, 4, 0.9], [462, 5, 0.75], [715, 5, 0.45], [1260, 4, 0.35], [2600, 2.5, 0.2]], 0.5));
    return stereo(l, rr, rate, 0.17 * byVel(vel));
  });

/** Plucked double bass. */
export const uprightBass = (r?: Range): InstrumentDef =>
  def('bass', r, { from: 28, to: 55, layers: [0.5, 0.95], release: 0.09 }, (midi, vel, rng) => {
    const rate = 22050;
    const hz = midiHz(midi);
    const t60 = 2 * (55 / hz) ** 0.35;
    const x = pluck({ hz, dur: 1.9, rate, t60, t60hi: 0.05 + 0.04 * vel, pick: 0.17, bright: 700 + vel * 1500, grit: 0.15, spread: 1.2, rng });
    const y = body(x, rate, [[64, 3, 0.7], [108, 4, 0.8], [196, 4, 0.5], [340, 4, 0.3], [720, 3, 0.2]], 0.75);
    mixInto(y, knock(rate, rng, 150, 0.9, 0.07, 1.5 * vel));
    // a touch of drive keeps the note audible on small speakers
    level([y], rate, 0.3, 1.4);
    saturate(y, 1.3);
    return mono(y, rate, 0.2 * byVel(vel));
  });

/** Bowed section in stereo: `legato` holds and loops, otherwise short strokes. */
export const strings = (r?: Range & { legato?: boolean }): InstrumentDef => {
  const legato = r?.legato ?? true;
  return def(legato ? 'strings' : 'spiccato', r, { from: 43, to: 88, step: legato ? 4 : 3, release: legato ? 0.45 : 0.1, ring: !legato }, (midi, vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const dur = legato ? 4.4 : 0.42;
    const l = seconds(dur, rate);
    const rr = seconds(dur, rate);
    const n = legato ? 6 : 4;
    const count = clamp(Math.floor(9000 / hz), 6, 60);
    const swellOf = (at: number, i: number) =>
      legato
        ? (t: number) => smooth(at, at + 0.22 + 0.1 * (i / n), t)
        : (t: number) => smooth(at, at + 0.014, t) * Math.exp(-Math.max(0, t - at - 0.05) * 13);
    for (let i = 0; i < n; i++) {
      const table = cycle(sawLevels(count, clamp(3600 / hz, 3, 40), 1.02), hz, rate, Array.from({ length: count }, () => rng.range(-0.6, 0.6)));
      const at = legato ? rng.range(0, 0.05) : rng.range(0, 0.012);
      const x = tone({
        hz: hz * 2 ** ((rng.gauss() * 5) / 1200), dur, rate, tables: [table], amp: swellOf(at, i), rng, drift: 3,
        vibrato: legato ? { hz: rng.range(4.9, 5.8), cents: rng.range(9, 15), delay: 0.15, tremolo: 0.04 } : undefined,
      });
      panInto(l, rr, x, (i / (n - 1)) * 1.7 - 0.85);
    }
    for (const c of [l, rr]) {
      const b = biquad(noise(c.length, rng), 'band', clamp(hz * 5, 1800, 5200), 0.8, rate);
      const swell = swellOf(0.01, 1);
      const k0 = (legato ? 0.05 : 0.16) * Math.sqrt(n);
      for (let k = 0; k < c.length; k++) c[k] = c[k]! + b[k]! * swell(k / rate) * k0;
      c.set(body(c, rate, [[275, 3, 0.35], [470, 4, 0.4], [1100, 2.5, 0.35], [2900, 2, 0.3]], 0.55));
    }
    for (const c of [l, rr]) {
      highpass1(c, 90, rate);
      lowpass1(c, 5200 + vel * 2500, rate);
    }
    if (!legato) return stereo(l, rr, rate, 0.16, 60);
    const a = loopable(l, rate, 1.4, 0.9);
    const b = loopable(rr, rate, 1.4, 0.9);
    edges(a.x, rate, 1, 0);
    edges(b.x, rate, 1, 0);
    return { rate, ch: level([a.x, b.x], rate, 0.13), loop: a.loop };
  });
};

// ================================================================ bars, bells, keys

interface BarOptions {
  partials: (hz: number, vel: number) => [number, number, number][];
  dur: (hz: number) => number;
  soft: number;
  rate?: number;
  knock?: [hz: number, q: number, t60: number, gain: number];
  target?: number;
}

const bar = (id: string, r: Range | undefined, from: number, to: number, o: BarOptions, extra: { release?: number; step?: number; ring?: boolean } = {}): InstrumentDef =>
  def(id, r, { from, to, step: extra.step ?? 4, layers: [0.45, 0.95], release: extra.release ?? 0.5, ring: extra.ring ?? true }, (midi, vel, rng) => {
    const rate = o.rate ?? 44100;
    const hz = midiHz(midi);
    const x = modal(hz, o.dur(hz), rate, o.partials(hz, vel), { soft: o.soft * (1.6 - vel), rng });
    if (o.knock) mixInto(x, knock(rate, rng, o.knock[0], o.knock[1], o.knock[2], o.knock[3] * (0.4 + 0.8 * vel)));
    return mono(x, rate, (o.target ?? 0.16) * byVel(vel), 60);
  });

export const marimba = (r?: Range): InstrumentDef =>
  bar('marimba', r, 45, 96, {
    partials: (hz, v) => {
      const t = 1.5 * (220 / hz) ** 0.72;
      return [[1, 1, t], [3.98, 0.26 * v, t * 0.22], [9.4, 0.1 * v * v, t * 0.08], [2.01, 0.03, t * 0.5]];
    },
    dur: (hz) => clamp(1.6 * (220 / hz) ** 0.7, 0.35, 2), soft: 0.55, rate: 32000, knock: [520, 0.9, 0.03, 0.5],
  });

export const xylophone = (r?: Range): InstrumentDef =>
  bar('xylophone', r, 65, 101, {
    partials: (hz, v) => {
      const t = 0.62 * (523 / hz) ** 0.6;
      return [[1, 1, t], [3, 0.5 * v, t * 0.4], [6.1, 0.28 * v, t * 0.18], [10.2, 0.12 * v * v, t * 0.08]];
    },
    dur: (hz) => clamp(0.7 * (523 / hz) ** 0.5, 0.25, 0.9), soft: 0.12, knock: [1900, 1, 0.014, 0.7],
  });

export const vibraphone = (r?: Range): InstrumentDef =>
  def('vibes', r, { from: 53, to: 89, step: 4, layers: [0.45, 0.95], release: 0.55 }, (midi, vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const t = 5.5 * (262 / hz) ** 0.45;
    const x = modal(hz, 4, rate, [[1, 1, t], [4, 0.17 * vel, t * 0.32], [10.1, 0.07 * vel * vel, t * 0.08]], { soft: 0.7 * (1.6 - vel), rng });
    // the rotating discs in the tubes
    const ph = rng.next() * TAU;
    for (let i = 0; i < x.length; i++) x[i] = x[i]! * (1 - 0.2 * (0.5 + 0.5 * Math.sin((TAU * 4.6 * i) / rate + ph)));
    return mono(x, rate, 0.15 * byVel(vel), 200);
  });

export const glockenspiel = (r?: Range): InstrumentDef =>
  bar('glock', r, 77, 108, {
    partials: (hz, v) => {
      const t = 2.6 * (1046 / hz) ** 0.5;
      return [[1, 1, t], [2.756, 0.32 * v, t * 0.45], [5.404, 0.18 * v, t * 0.2], [8.93, 0.08 * v * v, t * 0.1]];
    },
    dur: (hz) => clamp(2.4 * (1046 / hz) ** 0.4, 1, 2.8), soft: 0.1, knock: [4200, 1, 0.01, 0.5], target: 0.12,
  });

export const celesta = (r?: Range): InstrumentDef =>
  bar('celesta', r, 60, 103, {
    partials: (hz, v) => {
      const t = 2.4 * (523 / hz) ** 0.55;
      return [[1, 1, t], [2.0, 0.09, t * 0.6], [3.94, 0.18 * v, t * 0.28], [6.9, 0.07 * v, t * 0.12]];
    },
    dur: (hz) => clamp(2.1 * (523 / hz) ** 0.45, 0.9, 2.6), soft: 0.3, knock: [1600, 0.8, 0.02, 0.35], target: 0.14,
  });

export const musicBox = (r?: Range): InstrumentDef =>
  bar('musicbox', r, 67, 103, {
    partials: (hz, v) => {
      const t = 1.7 * (784 / hz) ** 0.5;
      return [[1, 1, t], [2.02, 0.12, t * 0.7], [3.03, 0.1 * v, t * 0.4], [6.27, 0.22 * v, t * 0.16], [11.6, 0.06, t * 0.05]];
    },
    dur: (hz) => clamp(1.9 * (784 / hz) ** 0.4, 0.8, 2.2), soft: 0.08, knock: [3200, 1.4, 0.012, 0.8], target: 0.13,
  });

export const kalimba = (r?: Range): InstrumentDef =>
  bar('kalimba', r, 53, 93, {
    partials: (hz, v) => {
      const t = 1.5 * (330 / hz) ** 0.55;
      return [[1, 1, t], [2.0, 0.05, t * 0.8], [5.42, 0.2 * v, t * 0.16], [8.3, 0.07 * v, t * 0.08]];
    },
    dur: (hz) => clamp(1.7 * (330 / hz) ** 0.5, 0.6, 2.2), soft: 0.35, rate: 32000, knock: [310, 1.1, 0.045, 1.3],
  });

export const handbell = (r?: Range): InstrumentDef =>
  bar('bell', r, 60, 96, {
    partials: (hz, v) => {
      const t = 4.6 * (523 / hz) ** 0.5;
      return [[0.5, 0.1, t], [1, 1, t], [1.19, 0.13, t * 0.5], [2, 0.42, t * 0.6], [3.01, 0.26 * v, t * 0.34], [4.17, 0.16 * v, t * 0.2], [5.43, 0.09 * v, t * 0.12]];
    },
    dur: () => 3.6, soft: 0.25, target: 0.13,
  });

export const steelDrum = (r?: Range): InstrumentDef =>
  bar('steeldrum', r, 55, 86, {
    partials: (hz, v) => {
      const t = 1.4 * (392 / hz) ** 0.4;
      return [[1, 1, t], [2.0, 0.62, t * 0.8], [3.0, 0.24 * v, t * 0.5], [4.02, 0.2 * v, t * 0.35], [5.9, 0.1 * v, t * 0.2], [1.005, 0.4, t * 0.7]];
    },
    dur: () => 1.5, soft: 0.9, knock: [700, 0.8, 0.02, 0.5],
  });

/** Tuned kettle drum. */
export const timpani = (r?: Range): InstrumentDef =>
  def('timpani', r, { from: 36, to: 57, step: 4, layers: [0.45, 0.95], release: 0.5, ring: true }, (midi, vel, rng) => {
    const rate = 22050;
    const hz = midiHz(midi);
    const x = modal(hz, 1.9, rate, [[1, 1, 1.7], [1.504, 0.6, 1.3], [1.98, 0.42, 1], [2.44, 0.22, 0.8], [2.9, 0.14, 0.6], [0.52, 0.18, 0.35]], { soft: 0.8 * (1.7 - vel), rng });
    const head = lowpass1(noise(Math.round(rate * 0.2), rng), 500 + vel * 900, rate);
    shape(head, rate, ad(0.001, 0.1));
    mixInto(x, head, 0, 0.9 * vel);
    return mono(x, rate, 0.2 * byVel(vel), 120);
  });

/** Electric piano: soft bell on the attack, warm sine underneath, gentle stereo tremolo. */
export const electricPiano = (r?: Range): InstrumentDef =>
  def('epiano', r, { from: 40, to: 88, step: 4, layers: [0.4, 0.9], release: 0.22 }, (midi, vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const dur = 3.8;
    const l = seconds(dur, rate);
    const rr = seconds(dur, rate);
    const t60 = 5.5 * (262 / hz) ** 0.4;
    const w = TAU * hz;
    const tine = Math.min(14, Math.floor(9000 / hz));
    const ph = rng.next() * TAU;
    for (let i = 0; i < l.length; i++) {
      const t = i / rate;
      const e = Math.exp((-6.9 * t) / t60) * (1 - Math.exp(-t * 900));
      const idx = (0.35 + 1.25 * vel) * Math.exp(-t * 2.4) * clamp(420 / hz, 0.35, 1.2);
      const bell = 0.16 * vel * Math.exp(-t * 9) * Math.sin(w * tine * t);
      const y = (Math.sin(w * t + idx * Math.sin(w * t)) + 0.22 * Math.sin(w * 2 * t) * Math.exp(-t * 1.6) + bell) * e;
      const pan = 0.16 * Math.sin(TAU * 4.3 * t + ph);
      l[i] = y * (1 - pan);
      rr[i] = y * (1 + pan);
    }
    return stereo(l, rr, rate, 0.15 * byVel(vel), 250);
  });

/** Upright piano with a little felt: three detuned strings per note and a soft hammer. */
export const piano = (r?: Range): InstrumentDef =>
  def('piano', r, { from: 33, to: 93, step: 4, layers: [0.4, 0.9], release: 0.16 }, (midi, vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const dur = clamp(4.2 * (262 / hz) ** 0.35, 1.4, 4.4);
    const t60 = 7 * (262 / hz) ** 0.55;
    const B = 0.00016 * 2 ** ((midi - 45) / 14);
    const partials: [number, number, number][] = [];
    const max = Math.min(26, Math.floor(8500 / hz));
    const cut = (700 + 2600 * vel * vel) / hz + 1.2;
    for (let k = 1; k <= max; k++) {
      const strike = Math.abs(Math.sin(Math.PI * k * 0.125));
      const amp = ((0.25 + strike) / k ** 0.75) / (1 + (k / cut) ** 2.6);
      const f = k * Math.sqrt(1 + B * k * k);
      const t = t60 / (1 + 0.22 * k);
      partials.push([f * 2 ** (rng.range(-0.7, 0.7) / 1200), amp, t], [f * 2 ** (rng.range(0.5, 1.6) / 1200), amp * 0.6, t * 0.45]);
    }
    const x = modal(hz, dur, rate, partials, { soft: 0.5 * (1.7 - vel), rng });
    const y = body(x, rate, [[95, 2, 0.35], [220, 2, 0.3], [1700, 1.5, 0.12]], 0.9);
    mixInto(y, knock(rate, rng, 190, 0.8, 0.07, 0.9 * vel));
    return mono(y, rate, 0.16 * byVel(vel), 180);
  });

// ================================================================ winds and reeds

interface WindOptions {
  dull: number[];
  bright: number[];
  attack: number;
  /** level the note settles to after the attack */
  settle: number;
  vibrato: { hz: number; cents: number; delay: number; tremolo?: number };
  scoop: number;
  breath: number;
  breathHz: (hz: number) => number;
  chiff: number;
  dur: number;
  rate?: number;
  target?: number;
  lowHz?: number;
}

const wind = (id: string, r: Range | undefined, from: number, to: number, o: WindOptions, release = 0.09): InstrumentDef =>
  def(id, r, { from, to, release }, (midi, vel, rng) => {
    const rate = o.rate ?? 32000;
    const hz = midiHz(midi);
    const env = (t: number) => (1 - Math.exp(-t / (o.attack * 0.4))) * (o.settle + (1 - o.settle) * Math.exp(-t * 4));
    const x = tone({
      hz, dur: o.dur, rate, rng, tables: [cycle(o.dull, hz, rate), cycle(o.bright, hz, rate)], amp: env, drift: 2,
      bright: (t) => clamp(0.35 + 0.45 * vel + 0.35 * Math.exp(-t * 7) - 0.5 * Math.exp(-t / o.attack), 0, 1),
      cents: (t) => o.scoop * Math.exp(-t / 0.035), vibrato: o.vibrato,
    });
    const n = pinkNoise(x.length, rng);
    biquad(n, 'band', clamp(o.breathHz(hz), 300, 9000), 1.4, rate);
    const chiff = ad(0.004, 0.09);
    for (let i = 0; i < x.length; i++) {
      const t = i / rate;
      x[i] = x[i]! + n[i]! * 9 * (o.breath * env(t) + o.chiff * chiff(t));
    }
    if (o.lowHz) highpass1(x, o.lowHz, rate);
    return mono(x, rate, o.target ?? 0.14, 220);
  });

export const flute = (r?: Range): InstrumentDef =>
  wind('flute', r, 60, 93, {
    dull: [1, 0.22, 0.07, 0.03], bright: [1, 0.55, 0.3, 0.14, 0.08, 0.05, 0.03], attack: 0.07, settle: 0.85,
    vibrato: { hz: 5, cents: 11, delay: 0.22, tremolo: 0.1 }, scoop: -35, breath: 0.05, breathHz: (hz) => hz * 2.2, chiff: 0.14, dur: 3.4,
  }, 0.12);

export const piccolo = (r?: Range): InstrumentDef =>
  wind('piccolo', r, 72, 100, {
    dull: [1, 0.3, 0.1, 0.04], bright: [1, 0.6, 0.32, 0.15, 0.06], attack: 0.03, settle: 0.8,
    vibrato: { hz: 5.6, cents: 9, delay: 0.25, tremolo: 0.06 }, scoop: -30, breath: 0.045, breathHz: (hz) => hz * 1.8, chiff: 0.2, dur: 1.8, rate: 44100, target: 0.12,
  }, 0.06);

/** Somebody whistling, slightly late on every pitch. */
export const whistle = (r?: Range): InstrumentDef =>
  wind('whistle', r, 69, 96, {
    dull: [1, 0.05, 0.01], bright: [1, 0.12, 0.05, 0.02], attack: 0.05, settle: 0.9,
    vibrato: { hz: 5.4, cents: 22, delay: 0.18, tremolo: 0.12 }, scoop: -130, breath: 0.09, breathHz: (hz) => hz * 1.02, chiff: 0.1, dur: 2.6, target: 0.12,
  }, 0.1);

export const ocarina = (r?: Range): InstrumentDef =>
  wind('ocarina', r, 60, 90, {
    dull: [1, 0.1, 0.05, 0.02], bright: [1, 0.24, 0.16, 0.06, 0.03], attack: 0.05, settle: 0.88,
    vibrato: { hz: 5.1, cents: 13, delay: 0.25, tremolo: 0.07 }, scoop: -60, breath: 0.06, breathHz: (hz) => hz * 1.6, chiff: 0.16, dur: 2.8,
  }, 0.1);

export const clarinet = (r?: Range): InstrumentDef =>
  wind('clarinet', r, 50, 87, {
    dull: [1, 0.03, 0.34, 0.03, 0.12, 0.03, 0.05], bright: [1, 0.06, 0.78, 0.1, 0.5, 0.13, 0.28, 0.12, 0.16, 0.08, 0.08, 0.05], attack: 0.045, settle: 0.86,
    vibrato: { hz: 4.8, cents: 5, delay: 0.35, tremolo: 0.03 }, scoop: -28, breath: 0.02, breathHz: () => 2600, chiff: 0.05, dur: 2.8,
  }, 0.08);

/** The joker of the orchestra: short low notes sound like tiptoeing. */
export const bassoon = (r?: Range): InstrumentDef =>
  wind('bassoon', r, 34, 67, {
    dull: [0.7, 1, 0.8, 0.4, 0.2, 0.12, 0.06], bright: [0.5, 0.95, 1, 0.85, 0.5, 0.35, 0.3, 0.22, 0.16, 0.12, 0.09, 0.06], attack: 0.035, settle: 0.78,
    vibrato: { hz: 4.9, cents: 8, delay: 0.3, tremolo: 0.04 }, scoop: -40, breath: 0.02, breathHz: () => 1500, chiff: 0.06, dur: 1.9,
  }, 0.07);

export const tuba = (r?: Range): InstrumentDef =>
  wind('tuba', r, 26, 53, {
    dull: [1, 0.55, 0.25, 0.1, 0.04], bright: [1, 0.95, 0.72, 0.48, 0.3, 0.19, 0.12, 0.07, 0.04], attack: 0.045, settle: 0.72,
    vibrato: { hz: 4.6, cents: 4, delay: 0.5, tremolo: 0.03 }, scoop: -70, breath: 0.02, breathHz: () => 700, chiff: 0.07, dur: 1.7, rate: 22050, target: 0.2,
  }, 0.07);

/** Trumpets and trombones in stereo; `mute` puts the plunger in. */
export const brass = (r?: Range & { mute?: boolean }): InstrumentDef => {
  const mute = r?.mute ?? false;
  return def(mute ? 'mutebrass' : 'brass', r, { from: 46, to: 84, layers: [0.55, 0.95], release: 0.1 }, (midi, vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const dur = 2.2;
    const l = seconds(dur, rate);
    const rr = seconds(dur, rate);
    const count = clamp(Math.floor(9500 / hz), 5, 24);
    // trumpet bell: strong partials around 1.1 kHz, falling above 2.5 kHz
    const lv = (cut: number) => Array.from({ length: count }, (_, i) => {
      const f = hz * (i + 1);
      return (0.55 + 1.1 * Math.exp(-(((f - 1150) / 900) ** 2))) / (1 + (f / cut) ** 3) / (i + 1) ** 0.35;
    });
    const tables = [cycle(lv(700), hz, rate), cycle(lv(1700), hz, rate), cycle(lv(3600), hz, rate)];
    const n = mute ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const late = i * 0.006 + rng.range(0, 0.006);
      const x = tone({
        hz: hz * 2 ** ((rng.gauss() * 4) / 1200), dur, rate, tables, rng, drift: 3,
        amp: (t) => smooth(late, late + 0.03, t) * (0.72 + 0.28 * Math.exp(-(t - late) * 7)),
        bright: (t) => clamp((0.35 + 0.6 * vel) * smooth(late, late + 0.055, t) * (0.72 + 0.3 * Math.exp(-(t - late) * 5)), 0, 1),
        cents: (t) => -55 * Math.exp(-Math.max(0, t - late) / 0.022),
        vibrato: { hz: rng.range(5, 5.6), cents: 9, delay: 0.35, tremolo: 0.04 },
      });
      if (mute) {
        const cut = highpass1(x, 480, rate);
        sweep(cut, 'band', (t) => 900 + 900 * smooth(0, 0.14, t), 1.6, rate);
      }
      panInto(l, rr, x, n === 1 ? 0 : (i - 1) * 0.7);
    }
    return stereo(l, rr, rate, 0.15 * byVel(vel), 200);
  });
};

/** Musette accordion: two reeds a few cents apart. */
export const accordion = (r?: Range): InstrumentDef =>
  def('accordion', r, { from: 48, to: 90, step: 4, release: 0.09 }, (midi, vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const dur = 3.4;
    const l = seconds(dur, rate);
    const rr = seconds(dur, rate);
    const count = clamp(Math.floor(10000 / hz), 6, 40);
    const lv = Array.from({ length: count }, (_, i) => {
      const f = hz * (i + 1);
      return (1 / (i + 1) ** 0.85) * (1 + 0.8 * Math.exp(-(((f - 1400) / 700) ** 2))) / (1 + (f / 4200) ** 2);
    });
    const table = cycle(lv, hz, rate, lv.map(() => rng.range(-1, 1)));
    const amp = (t: number) => smooth(0, 0.05, t) * (0.9 + 0.1 * Math.sin(t * 2.4));
    for (const [c, pan, g] of [[-7, -0.6, 1], [7, 0.6, 1], [0, 0, 0.55]] as const) {
      const x = tone({ hz: hz * 2 ** (c / 1200), dur, rate, tables: [table], amp, rng, drift: 1 });
      panInto(l, rr, x, pan, 0, g);
    }
    const a = loopable(l, rate, 0.9, 0.5);
    const b = loopable(rr, rate, 0.9, 0.5);
    return { rate, ch: level([a.x, b.x], rate, 0.12 * byVel(vel)), loop: a.loop };
  });

/** Harmonica: one reed, a nasal body and a hand opening over it. */
export const harmonica = (r?: Range): InstrumentDef =>
  def('harmonica', r, { from: 55, to: 88, step: 3, release: 0.1 }, (midi, _vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const count = clamp(Math.floor(9500 / hz), 5, 30);
    const table = cycle(Array.from({ length: count }, (_, i) => 1 / (i + 1) ** 0.7), hz, rate, Array.from({ length: count }, () => rng.range(-1, 1)));
    const dur = 2.6;
    const x = tone({
      hz, dur, rate, tables: [table], rng, drift: 2, amp: (t) => smooth(0, 0.045, t) * (0.85 + 0.15 * Math.exp(-t * 5)),
      cents: (t) => -45 * Math.exp(-t / 0.04), vibrato: { hz: 5.6, cents: 6, delay: 0.3, tremolo: 0.22 },
    });
    const y = body(x, rate, [[900, 1.4, 1], [1900, 1.6, 0.9], [3300, 2, 0.4]], 0.25);
    highpass1(y, 250, rate);
    return mono(y, rate, 0.13, 220);
  });

// ================================================================ pads and voices

/** Warm analogue-like pad; opens slowly and loops. */
export const warmPad = (r?: Range & { cutoff?: number }): InstrumentDef =>
  def('pad', r, { from: 36, to: 84, step: 5, release: 1.4 }, (midi, _vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const dur = 7.5;
    const l = seconds(dur, rate);
    const rr = seconds(dur, rate);
    const count = clamp(Math.floor(5000 / hz), 5, 40);
    for (let i = 0; i < 6; i++) {
      const table = cycle(sawLevels(count, clamp(1500 / hz, 1.6, 14), 1.1), hz, rate, Array.from({ length: count }, () => rng.range(-2, 2)));
      const x = tone({ hz: hz * 2 ** (((i - 2.5) * 5 + rng.gauss()) / 1200), dur, rate, tables: [table], amp: (t) => smooth(0, 0.9, t), rng, drift: 4 });
      panInto(l, rr, x, (i / 5) * 1.8 - 0.9);
    }
    const cut = r?.cutoff ?? 1100;
    for (const c of [l, rr]) {
      const ph = rng.next() * TAU;
      sweep(c, 'low', (t) => cut * (0.55 + 0.45 * smooth(0, 1.8, t)) * (1 + 0.16 * Math.sin((TAU * t) / 5 + ph)), 0.8, rate);
    }
    const a = loopable(l, rate, 2.4, 1.6);
    const b = loopable(rr, rate, 2.4, 1.6);
    return { rate, ch: level([a.x, b.x], rate, 0.12), loop: a.loop };
  });

/** Rubbed glasses: pure partials that breathe separately. */
export const glassPad = (r?: Range): InstrumentDef =>
  def('glass', r, { from: 55, to: 96, step: 5, release: 1.6 }, (midi, _vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const dur = 7;
    const l = seconds(dur, rate);
    const rr = seconds(dur, rate);
    for (const [ratio, g] of [[1, 1], [2.003, 0.3], [2.998, 0.16], [4.21, 0.07], [5.43, 0.04]] as const) {
      if (hz * ratio > 9000) continue;
      const sp = rng.range(0.18, 0.5), ph = rng.next() * TAU;
      const x = glideTone(hz * ratio, dur, rate, (t) => g * smooth(0, 0.8 + ratio * 0.12, t) * (0.7 + 0.3 * Math.sin(TAU * sp * t + ph)), rng);
      panInto(l, rr, x, rng.range(-0.7, 0.7));
    }
    const a = loopable(l, rate, 2.2, 1.5);
    const b = loopable(rr, rate, 2.2, 1.5);
    return { rate, ch: level([a.x, b.x], rate, 0.1), loop: a.loop };
  });

function glideTone(hz: number, dur: number, rate: number, amp: (t: number) => number, rng: Rng): Float32Array {
  return tone({ hz, dur, rate, tables: [cycle([1], hz, rate)], amp, rng, drift: 2 });
}

/** Wordless voices: 'u' for a hush, 'a' for wide open. */
export const choir = (r?: Range & { vowel?: 'a' | 'u' }): InstrumentDef => {
  const vowel = r?.vowel ?? 'u';
  return def(vowel === 'a' ? 'choir' : 'hum', r, { from: 48, to: 84, step: 4, release: 0.7 }, (midi, _vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const dur = 5.4;
    const l = seconds(dur, rate);
    const rr = seconds(dur, rate);
    const count = clamp(Math.floor(6000 / hz), 6, 40);
    const high = midi > 64;
    const F: [number, number, number][] = vowel === 'a'
      ? high ? [[850, 5, 1], [1250, 6, 0.55], [2900, 8, 0.22]] : [[690, 5, 1], [1100, 6, 0.5], [2600, 8, 0.18]]
      : high ? [[390, 3.5, 1], [820, 5, 0.3], [2750, 8, 0.05]] : [[330, 3.5, 1], [720, 5, 0.28], [2450, 8, 0.04]];
    for (let i = 0; i < 7; i++) {
      const table = cycle(sawLevels(count, 30, 1.25), hz, rate, Array.from({ length: count }, () => rng.range(-0.4, 0.4)));
      const at = rng.range(0, 0.1);
      const x = tone({
        hz: hz * 2 ** ((rng.gauss() * 7) / 1200), dur, rate, tables: [table], amp: (t) => smooth(at, at + 0.45, t), rng, drift: 6,
        vibrato: { hz: rng.range(4.6, 5.8), cents: rng.range(12, 22), delay: 0.3, tremolo: 0.05 },
      });
      panInto(l, rr, x, (i / 6) * 1.8 - 0.9);
    }
    for (const c of [l, rr]) {
      const br = pinkNoise(c.length, rng);
      for (let k = 0; k < c.length; k++) c[k] = c[k]! + br[k]! * 0.5 * smooth(0, 0.4, k / rate);
      c.set(body(c, rate, F.map(([f, q, g]) => [f * rng.range(0.97, 1.03), q, g] as [number, number, number]), 0.06));
    }
    const a = loopable(l, rate, 1.8, 1.2);
    const b = loopable(rr, rate, 1.8, 1.2);
    return { rate, ch: level([a.x, b.x], rate, 0.12), loop: a.loop };
  });
};

/** Theremin-like singing sine for space and spooks. */
export const theremin = (r?: Range): InstrumentDef =>
  def('theremin', r, { from: 55, to: 88, step: 4, release: 0.25 }, (midi, _vel, rng) => {
    const rate = 32000;
    const hz = midiHz(midi);
    const x = tone({
      hz, dur: 3.2, rate, rng, tables: [cycle([1, 0.18, 0.09, 0.03], hz, rate)], drift: 4,
      amp: (t) => smooth(0, 0.12, t), cents: (t) => -220 * Math.exp(-t / 0.07), vibrato: { hz: 6.1, cents: 34, delay: 0.1, tremolo: 0.1 },
    });
    return mono(x, rate, 0.13, 260);
  });

/** Round synthetic bass with a filter that closes after the attack. */
export const synthBass = (r?: Range & { cutoff?: number }): InstrumentDef =>
  def('synthbass', r, { from: 28, to: 55, step: 4, layers: [0.5, 0.95], release: 0.08 }, (midi, vel, rng) => {
    const rate = 22050;
    const hz = midiHz(midi);
    const count = clamp(Math.floor(6000 / hz), 8, 60);
    const x = tone({ hz, dur: 2, rate, rng, tables: [cycle(sawLevels(count, 60, 1), hz, rate)], amp: (t) => smooth(0, 0.006, t) * (0.65 + 0.35 * Math.exp(-t * 4)), phase: 0 });
    tone({ hz: hz * 1.004, dur: 2, rate, rng, tables: [cycle(sawLevels(count, 60, 1), hz, rate)], amp: (t) => smooth(0, 0.006, t) * 0.6, phase: 0.3 }, x);
    const cut = r?.cutoff ?? 900;
    sweep(x, 'low', (t) => 130 + cut * vel * Math.exp(-t * 7), 1.3, rate);
    saturate(level([x], rate, 0.3, 1.2)[0]!, 1.2);
    return mono(x, rate, 0.2 * byVel(vel), 100);
  });

// ================================================================ rooms

export interface SpaceDef {
  kind: 'space';
  id: string;
  render(rng: Rng): Rendered;
}

const SPACES = {
  room: { t60: 0.55, t60hi: 0.3, pre: 0.004, early: 14, earlyTime: 0.035, bright: 6500 },
  studio: { t60: 1.1, t60hi: 0.6, pre: 0.012, early: 16, earlyTime: 0.05, bright: 7500 },
  hall: { t60: 2.1, t60hi: 0.95, pre: 0.02, early: 18, earlyTime: 0.08, bright: 7000 },
  meadow: { t60: 1.5, t60hi: 0.5, pre: 0.03, early: 9, earlyTime: 0.14, bright: 4200 },
  cave: { t60: 3.4, t60hi: 1.1, pre: 0.03, early: 16, earlyTime: 0.12, bright: 5200 },
  cosmos: { t60: 5.2, t60hi: 2.2, pre: 0.04, early: 12, earlyTime: 0.16, bright: 6500 },
} as const;

/** Reverb for the engine's shared effect send. */
export const space = (preset: keyof typeof SPACES): SpaceDef => ({
  kind: 'space',
  id: 'space',
  render: (rng) => ({ rate: 32000, ch: impulse({ rate: 32000, rng, ...SPACES[preset] }) }),
});

/** Re-exported for games that build their own notes. */
export { ad, body, cycle, db, level, modal, mono as monoSound, stereo as stereoSound, points, tone };
