/**
 * Offline synthesis building blocks for the game audio engine. Pure number crunching: no DOM and no WebAudio,
 * so the same code runs in a Web Worker, in the page and in Node (tests, loudness checks).
 *
 * Everything works on mono Float32Arrays at an explicit sample rate; `Rendered` is what a bank entry returns.
 */

export const TAU = Math.PI * 2;

export const midiHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

export const db = (v: number): number => 10 ** (v / 20);

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** One rendered sound: 1 or 2 channels, optional loop points in seconds. */
export interface Rendered {
  rate: number;
  ch: Float32Array[];
  loop?: [number, number];
}

/** Small deterministic generator (mulberry32): the same bank always renders to the same sound. */
export class Rng {
  private s: number;
  constructor(seed = 1) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** −1 … 1 */
  bi(): number {
    return this.next() * 2 - 1;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  gauss(): number {
    let u = 0;
    while (u === 0) u = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * this.next());
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)] as T;
  }
}

/** Stable seed from a string (FNV-1a). */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const seconds = (dur: number, rate: number): Float32Array => new Float32Array(Math.max(1, Math.round(dur * rate)));

// ---------------------------------------------------------------- filters (in place)

export function lowpass1(x: Float32Array, hz: number, rate: number): Float32Array {
  const a = 1 - Math.exp((-TAU * Math.min(hz, rate * 0.49)) / rate);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i]! - y);
    x[i] = y;
  }
  return x;
}

export function highpass1(x: Float32Array, hz: number, rate: number): Float32Array {
  const a = 1 - Math.exp((-TAU * Math.min(hz, rate * 0.49)) / rate);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i]! - y);
    x[i] = x[i]! - y;
  }
  return x;
}

export type FilterKind = 'low' | 'high' | 'band' | 'notch' | 'peak' | 'lowshelf' | 'highshelf';

/** RBJ biquad, in place. `gain` in dB is used by peak and shelves. */
export function biquad(x: Float32Array, kind: FilterKind, hz: number, q: number, rate: number, gain = 0): Float32Array {
  const w = (TAU * clamp(hz, 5, rate * 0.49)) / rate;
  const cs = Math.cos(w);
  const sn = Math.sin(w);
  const al = sn / (2 * q);
  const A = 10 ** (gain / 40);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  switch (kind) {
    case 'low':
      b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al;
      break;
    case 'high':
      b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al;
      break;
    case 'band':
      b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al;
      break;
    case 'notch':
      b0 = 1; b1 = -2 * cs; b2 = 1; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al;
      break;
    case 'peak':
      b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A;
      break;
    case 'lowshelf': {
      const s = 2 * Math.sqrt(A) * al;
      b0 = A * (A + 1 - (A - 1) * cs + s); b1 = 2 * A * (A - 1 - (A + 1) * cs); b2 = A * (A + 1 - (A - 1) * cs - s);
      a0 = A + 1 + (A - 1) * cs + s; a1 = -2 * (A - 1 + (A + 1) * cs); a2 = A + 1 + (A - 1) * cs - s;
      break;
    }
    case 'highshelf': {
      const s = 2 * Math.sqrt(A) * al;
      b0 = A * (A + 1 + (A - 1) * cs + s); b1 = -2 * A * (A - 1 + (A + 1) * cs); b2 = A * (A + 1 + (A - 1) * cs - s);
      a0 = A + 1 - (A - 1) * cs + s; a1 = 2 * (A - 1 - (A + 1) * cs); a2 = A + 1 - (A - 1) * cs - s;
      break;
    }
  }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y;
    x[i] = y;
  }
  return x;
}

/** State-variable filter whose cutoff follows `hz(t)`; stable while it moves. */
export function sweep(x: Float32Array, kind: 'low' | 'band' | 'high', hz: (t: number) => number, q: number, rate: number): Float32Array {
  let s1 = 0, s2 = 0, g = 0, k = 1 / q, a1 = 0, a2 = 0, a3 = 0;
  for (let i = 0; i < x.length; i++) {
    if ((i & 15) === 0) {
      g = Math.tan((Math.PI * clamp(hz(i / rate), 10, rate * 0.47)) / rate);
      k = 1 / q;
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
    }
    const v0 = x[i]!;
    const v3 = v0 - s2;
    const v1 = a1 * s1 + a2 * v3;
    const v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1;
    s2 = 2 * v2 - s2;
    x[i] = kind === 'low' ? v2 : kind === 'band' ? v1 * k : v0 - k * v1 - v2;
  }
  return x;
}

// ---------------------------------------------------------------- level tools

/** Fade the first and last milliseconds so no sound clicks. */
export function edges(x: Float32Array, rate: number, inMs = 1, outMs = 12): Float32Array {
  const a = Math.min(x.length, Math.round((inMs / 1000) * rate));
  const b = Math.min(x.length, Math.round((outMs / 1000) * rate));
  for (let i = 0; i < a; i++) x[i] = x[i]! * (i / a);
  for (let i = 0; i < b; i++) x[x.length - 1 - i] = x[x.length - 1 - i]! * (i / b);
  return x;
}

export function peakOf(chs: readonly Float32Array[]): number {
  let p = 0;
  for (const x of chs) for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]!));
  return p;
}

export function scale(x: Float32Array, k: number): Float32Array {
  for (let i = 0; i < x.length; i++) x[i] = x[i]! * k;
  return x;
}

export function dcBlock(x: Float32Array, rate: number): Float32Array {
  return highpass1(x, 12, rate);
}

/** Loudest 50 ms window (RMS over all channels): a fair measure for plucks and hits as well as for held tones. */
export function loudness(chs: readonly Float32Array[], rate: number): number {
  const n = chs[0]?.length ?? 0;
  const win = Math.max(8, Math.round(rate * 0.05));
  let best = 0;
  for (let a = 0; a < n; a += win) {
    let sum = 0;
    const b = Math.min(n, a + win);
    for (const x of chs) for (let i = a; i < b; i++) sum += x[i]! * x[i]!;
    best = Math.max(best, sum / (win * chs.length));
  }
  return Math.sqrt(best);
}

/** Bring a sound to a target loudness; peaks are kept under `ceiling`. */
export function level(chs: Float32Array[], rate: number, target = 0.16, ceiling = 0.92): Float32Array[] {
  const l = loudness(chs, rate);
  if (l <= 1e-9) return chs;
  let k = target / l;
  const p = peakOf(chs) * k;
  if (p > ceiling) k *= ceiling / p;
  for (const x of chs) scale(x, k);
  return chs;
}

export function mixInto(dst: Float32Array, src: Float32Array, at = 0, gain = 1): Float32Array {
  const n = Math.min(src.length, dst.length - at);
  for (let i = Math.max(0, -at); i < n; i++) dst[at + i] = dst[at + i]! + src[i]! * gain;
  return dst;
}

export function saturate(x: Float32Array, drive: number): Float32Array {
  const k = 1 / Math.tanh(drive);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i]! * drive) * k;
  return x;
}

// ---------------------------------------------------------------- sources

export function noise(n: number, rng: Rng): Float32Array {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = rng.bi();
  return x;
}

/** Noise with −3 dB per octave (Paul Kellet's filter). */
export function pinkNoise(n: number, rng: Rng): Float32Array {
  const x = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = rng.bi();
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    x[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  return x;
}

/** Brown noise: rumble, wind, distant thunder. */
export function brownNoise(n: number, rng: Rng): Float32Array {
  const x = new Float32Array(n);
  let y = 0;
  for (let i = 0; i < n; i++) {
    y = (y + 0.02 * rng.bi()) / 1.02;
    x[i] = y * 3.5;
  }
  return x;
}

/** Multiply by an amplitude curve. */
export function shape(x: Float32Array, rate: number, amp: (t: number) => number): Float32Array {
  for (let i = 0; i < x.length; i++) x[i] = x[i]! * amp(i / rate);
  return x;
}

/** Attack (s) then exponential fall with the given T60 (s). */
export const ad = (attack: number, t60: number) => (t: number): number =>
  (t < attack ? t / attack : 1) * Math.exp((-6.9078 * Math.max(0, t - attack)) / t60);

/** Piecewise-linear envelope from [time, value] points. */
export function points(list: readonly (readonly [number, number])[]): (t: number) => number {
  return (t) => {
    if (t <= list[0]![0]) return list[0]![1];
    for (let i = 1; i < list.length; i++) {
      const [t1, v1] = list[i]!;
      if (t <= t1) {
        const [t0, v0] = list[i - 1]!;
        return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0 || 1e-9);
      }
    }
    return list[list.length - 1]![1];
  };
}

/** Sine whose pitch follows `hz(t)`. */
export function glide(dur: number, rate: number, hz: (t: number) => number, amp: (t: number) => number): Float32Array {
  const x = seconds(dur, rate);
  let p = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / rate;
    p += hz(t) / rate;
    x[i] = Math.sin(TAU * p) * amp(t);
  }
  return x;
}

export interface StringOptions {
  hz: number;
  dur: number;
  rate: number;
  /** seconds to −60 dB for the fundamental … */
  t60: number;
  /** … and for partials around 4 kHz: small = soft nylon or gut, large = bright steel */
  t60hi: number;
  /** where the string is plucked, 0.05 (bridge, thin) … 0.5 (middle, hollow) */
  pick: number;
  /** brightness of the pluck itself, Hz */
  bright: number;
  /** 0 … 1 share of noise in the pluck (finger or pick scrape) */
  grit?: number;
  /** cents between the two vibration planes: a slow, natural shimmer */
  spread?: number;
  rng: Rng;
}

function stringLoop(o: StringOptions, hz: number, t60: number, out: Float32Array, gain: number): void {
  const { rate, rng } = o;
  const w = (TAU * hz) / rate;
  const g0 = 10 ** (-3 / (hz * t60));
  const gh = 10 ** (-3 / (hz * Math.min(o.t60hi, t60)));
  const wh = (TAU * Math.min(4000, rate * 0.4)) / rate;
  // one-pole loss filter that decays the fundamental with t60 and 4 kHz with t60hi
  const r2 = Math.min(gh / g0, 0.999999) ** 2;
  const c = Math.cos(wh);
  const A = r2 - 1;
  const B = 2 * r2 * c - 2;
  const root = Math.sqrt(Math.max(0, B * B - 4 * A * A));
  let a = (-B + root) / (2 * A);
  if (Math.abs(a) >= 1) a = (-B - root) / (2 * A);
  if (!Number.isFinite(a)) a = 0;
  const lpDelay = -Math.atan2(a * Math.sin(w), 1 + a * Math.cos(w)) / w;
  const total = rate / hz - lpDelay;
  const N = Math.max(2, Math.floor(total - 0.2));
  const frac = total - N;
  const eta = (1 - frac) / (1 + frac);
  // pluck: two opposite pulses (the wave travelling both ways from the pick) + a bit of noise, softened in a circle
  const buf = new Float32Array(N);
  const grit = o.grit ?? 0.2;
  for (let i = 0; i < N; i++) buf[i] = rng.bi() * grit * 0.35;
  buf[0] = buf[0]! + 1;
  const k = Math.max(1, Math.round(N * o.pick));
  buf[k % N] = buf[k % N]! - 1;
  const la = 1 - Math.exp((-TAU * Math.min(o.bright, rate * 0.45)) / rate);
  let y1 = 0, y2 = 0;
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < N; i++) {
      y1 += la * (buf[i]! - y1);
      y2 += la * (y1 - y2);
      if (pass === 1) buf[i] = y2;
    }
  let mean = 0;
  for (let i = 0; i < N; i++) mean += buf[i]!;
  mean /= N;
  let e = 0;
  for (let i = 0; i < N; i++) {
    buf[i] = buf[i]! - mean;
    e += buf[i]! * buf[i]!;
  }
  const norm = gain / Math.sqrt(e / N + 1e-12);
  let pos = 0, ax = 0, ay = 0, lp = 0;
  const b = g0 * (1 + a);
  for (let i = 0; i < out.length; i++) {
    const x = buf[pos]!;
    const ap = eta * x + ax - eta * ay;
    ax = x;
    ay = ap;
    lp = b * ap - a * lp;
    buf[pos] = lp;
    out[i] = out[i]! + x * norm;
    if (++pos === N) pos = 0;
  }
}

/** Plucked string (extended Karplus–Strong) with two vibration planes. */
export function pluck(o: StringOptions): Float32Array {
  const out = seconds(o.dur, o.rate);
  const cents = o.spread ?? 0.8;
  stringLoop(o, o.hz * 2 ** (-cents / 2400), o.t60, out, 1);
  stringLoop(o, o.hz * 2 ** (cents / 2400), o.t60 * 0.55, out, 0.7);
  return out;
}

/** Wooden or metal body: a few resonances around the dry sound. */
export function body(x: Float32Array, rate: number, modes: readonly (readonly [hz: number, q: number, gain: number])[], dry = 1): Float32Array {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i]! * dry;
  for (const [hz, q, gain] of modes) mixInto(out, biquad(x.slice(), 'band', hz, q, rate), 0, gain);
  return out;
}

/** Struck bar, bell or drum head: decaying partials given as [ratio, level, T60]. */
export function modal(
  hz: number,
  dur: number,
  rate: number,
  partials: readonly (readonly [ratio: number, amp: number, t60: number])[],
  o: { soft?: number; rng?: Rng } = {},
): Float32Array {
  const out = seconds(dur, rate);
  for (const [ratio, amp, t60] of partials) {
    const f = hz * ratio;
    if (f > rate * 0.45) continue;
    const w = (TAU * f) / rate;
    const r = Math.exp(-6.9078 / (t60 * rate));
    const ph = o.rng ? o.rng.range(-0.3, 0.3) : 0;
    let y1 = amp * Math.sin(ph - w);
    let y2 = amp * Math.sin(ph - 2 * w) / r;
    const c1 = 2 * r * Math.cos(w);
    const c2 = r * r;
    const n = Math.min(out.length, Math.ceil(t60 * 1.35 * rate));
    for (let i = 0; i < n; i++) {
      const y = c1 * y1 - c2 * y2;
      y2 = y1;
      y1 = y;
      out[i] = out[i]! + y;
    }
  }
  const soft = (o.soft ?? 0.4) / 1000;
  const m = Math.min(out.length, Math.ceil(soft * 8 * rate));
  for (let i = 0; i < m; i++) out[i] = out[i]! * (1 - Math.exp(-i / (soft * rate)));
  return out;
}

// ---------------------------------------------------------------- wavetables (winds, reeds, brass, strings)

const TABLE = 2048;

/** One cycle from harmonic levels; harmonics above ~45 % of the sample rate are left out. */
export function cycle(levels: readonly number[], hz: number, rate: number, phases?: readonly number[]): Float32Array {
  const t = new Float32Array(TABLE + 1);
  let energy = 0;
  levels.forEach((a, k) => {
    const n = k + 1;
    if (!a || n * hz > rate * 0.45) return;
    energy += a * a;
    const ph = phases?.[k] ?? 0;
    for (let i = 0; i <= TABLE; i++) t[i] = t[i]! + a * Math.sin((TAU * n * i) / TABLE + ph);
  });
  const k = 1 / Math.sqrt(energy / 2 || 1);
  for (let i = 0; i <= TABLE; i++) t[i] = t[i]! * k;
  return t;
}

export interface ToneOptions {
  hz: number;
  dur: number;
  rate: number;
  /** dull → bright cycles; `bright(t)` 0…1 moves between them */
  tables: readonly Float32Array[];
  amp: (t: number) => number;
  bright?: (t: number) => number;
  /** pitch in cents over time (scoops, falls) */
  cents?: (t: number) => number;
  vibrato?: { hz: number; cents: number; delay: number; tremolo?: number };
  /** slow random drift in cents: no player holds a perfect pitch */
  drift?: number;
  phase?: number;
  rng: Rng;
}

/** Sustained tone read from wavetables with vibrato, drift and moving brightness. */
export function tone(o: ToneOptions, out = seconds(o.dur, o.rate), gain = 1): Float32Array {
  const { rate, rng, tables } = o;
  let p = o.phase ?? rng.next();
  let drift = 0, target = 0;
  const vib = o.vibrato;
  const vp = rng.next();
  const n = Math.min(out.length, Math.round(o.dur * rate));
  const last = tables.length - 1;
  let inc = o.hz / rate, a = 0, bi = 0, bf = 0, da = 0, dInc = 0;
  const STEP = 32;
  const at = (i: number) => {
    const t = i / rate;
    let cents = (o.cents?.(t) ?? 0) + drift;
    // the envelope is asked a little past the end; a fractional power of a negative number must not poison the mix
    let amp = (o.amp(t) || 0) * gain;
    if (vib) {
      const depth = smooth(vib.delay, vib.delay + 0.35, t);
      const s = Math.sin(TAU * (vib.hz * t * (1 + 0.02 * Math.sin(t * 1.7)) + vp));
      cents += s * vib.cents * depth;
      amp *= 1 + s * (vib.tremolo ?? 0) * depth;
    }
    return { inc: (o.hz * 2 ** (cents / 1200)) / rate, amp };
  };
  let cur = at(0);
  for (let i = 0; i < n; i++) {
    if (i % STEP === 0) {
      if (o.drift) {
        if (i % (STEP * 40) === 0) target = rng.gauss() * o.drift;
        drift += (target - drift) * 0.02;
      }
      inc = cur.inc;
      a = cur.amp;
      const nxt = at(i + STEP);
      dInc = (nxt.inc - inc) / STEP;
      da = (nxt.amp - a) / STEP;
      cur = nxt;
      const b = clamp(o.bright?.(i / rate) ?? 0, 0, 1) * last;
      bi = Math.min(last - 1, Math.floor(b));
      if (bi < 0) bi = 0;
      bf = last === 0 ? 0 : b - bi;
    }
    const x = p * TABLE;
    const j = x | 0;
    const f = x - j;
    const t0 = tables[bi]!;
    let y = t0[j]! + (t0[j + 1]! - t0[j]!) * f;
    if (bf > 0) {
      const t1 = tables[bi + 1]!;
      y += (t1[j]! + (t1[j + 1]! - t1[j]!) * f - y) * bf;
    }
    out[i] = out[i]! + y * a;
    a += da;
    inc += dInc;
    p += inc;
    if (p >= 1) p -= Math.floor(p);
  }
  return out;
}

/** Sawtooth-like harmonic levels with a gentle roll-off above `cut` harmonics. */
export const sawLevels = (count: number, cut: number, tilt = 1): number[] =>
  Array.from({ length: count }, (_, i) => 1 / (i + 1) ** tilt / (1 + ((i + 1) / cut) ** 4));

/** Make a stationary sound loop: the end is blended into the start of the loop. */
export function loopable(x: Float32Array, rate: number, from: number, fade: number): { x: Float32Array; loop: [number, number] } {
  const f = Math.round(fade * rate);
  const a = Math.round(from * rate);
  const end = x.length - f;
  const out = x.slice(0, end);
  for (let i = 0; i < f; i++) {
    const t = i / f;
    // the last `fade` seconds slide under the material just before the loop start
    out[end - f + i] = x[end - f + i]! * Math.cos((t * Math.PI) / 2) + x[a - f + i]! * Math.sin((t * Math.PI) / 2);
  }
  return { x: out, loop: [from, end / rate] };
}

// ---------------------------------------------------------------- space

export interface SpaceOptions {
  rate: number;
  /** T60 in seconds for lows and highs */
  t60: number;
  t60hi: number;
  /** gap before the first reflection, s */
  pre: number;
  /** early reflections: how many and over what time, s */
  early: number;
  earlyTime: number;
  /** highest frequency in the tail, Hz */
  bright: number;
  rng: Rng;
}

/** Stereo impulse response for a convolver: early reflections + a tail whose highs die first. */
export function impulse(o: SpaceOptions): Float32Array[] {
  const n = Math.round((o.pre + o.t60 * 1.05) * o.rate);
  const out: Float32Array[] = [];
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n);
    const start = Math.round((o.pre + o.earlyTime * 0.35) * o.rate);
    let lo = 0;
    const a = 1 - Math.exp((-TAU * 1800) / o.rate);
    let top = 0;
    const b = 1 - Math.exp((-TAU * o.bright) / o.rate);
    for (let i = start; i < n; i++) {
      const t = (i - start) / o.rate;
      top += b * (o.rng.bi() - top);
      lo += a * (top - lo);
      const fadeIn = Math.min(1, t / (o.earlyTime * 0.9 + 0.004));
      x[i] = (lo * 10 ** ((-3 * t) / o.t60) + (top - lo) * 10 ** ((-3 * t) / o.t60hi)) * fadeIn;
    }
    for (let e = 0; e < o.early; e++) {
      const t = o.pre + o.earlyTime * ((e + o.rng.next()) / o.early) ** 1.3;
      const i = Math.min(n - 2, Math.round(t * o.rate));
      const amp = (o.rng.next() < 0.5 ? -1 : 1) * 1.6 * 10 ** ((-1.6 * t) / (o.earlyTime + 0.02));
      x[i] = x[i]! + amp;
      x[i + 1] = x[i + 1]! + amp * 0.5;
    }
    highpass1(x, 120, o.rate);
    out.push(x);
  }
  let e = 0;
  for (const x of out) for (let i = 0; i < x.length; i++) e += x[i]! * x[i]!;
  const k = 1 / Math.sqrt(e / 2 || 1);
  for (const x of out) scale(x, k);
  return out;
}
