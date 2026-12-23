/** Sounds of a small laboratory where something swims: thin glass, brass, paper, water and those who live in it. */
import { ad, biquad, brownNoise, cycle, glide, lowpass1, mixInto, modal, noise, pinkNoise, Rng, sawLevels, seconds, shape, smooth, sweep, TAU, tone } from '../kit/game/audio/dsp.ts';
import { burst, done, drop, endless, hit, narrow, wander, wide } from '../kit/game/audio/fx.ts';
import { RATE, type HitDef } from '../kit/game/audio/percussion.ts';

const at = (t: number, rate = RATE): number => Math.round(t * rate);
/** seconds of a loop that are left when its seam is hidden */
const period = (dur: number, count: number): number => (dur * 0.8) / count;

// ---------------------------------------------------------------- glass, brass, paper

const pane = (rng: Rng, hz: number, t60: number): Float32Array => modal(hz, 0.22, RATE, [[1, 1, t60], [2.32, 0.55, t60 * 0.6], [4.25, 0.32, t60 * 0.35], [6.63, 0.14, t60 * 0.2]], { soft: 0.05, rng });

/** A nail on a slide. */
export const glass = (): HitDef =>
  hit('sklo', 4, (_v, rng) => {
    const x = seconds(0.24, RATE);
    mixInto(x, pane(rng, 1720 * rng.range(0.96, 1.05), 0.07));
    mixInto(x, burst(0.012, rng, 'band', 3600, 0.8, 0.0003, 0.005, 0.5));
    mixInto(x, modal(420, 0.08, RATE, [[1, 0.6, 0.03]], { soft: 0.4, rng }));
    return done(x, 0.08, RATE, 16);
  });

/** A slide is pushed under the lens: it scrapes along the brass and stops. */
export const slideIn = (id = 'zasunout', out = false): HitDef =>
  hit(id, 3, (_v, rng) => {
    const dur = 0.26;
    const g = wander(dur, 0.018, rng);
    const x = seconds(0.6, RATE);
    const air = noise(at(dur), rng);
    sweep(air, 'band', (t) => (out ? 4700 - 1500 * (t / dur) : 3000 + 1900 * (t / dur)), 1.3, RATE);
    shape(air, RATE, (t) => Math.sin((Math.PI * t) / dur) ** 0.8 * (0.3 + 0.8 * g(t)));
    mixInto(x, air, at(out ? 0.03 : 0), 0.5);
    mixInto(x, pane(rng, 1380 * rng.range(0.97, 1.04), 0.13), at(out ? 0 : dur * 0.96), 1);
    mixInto(x, modal(640, 0.12, RATE, [[1, 1, 0.045], [2.7, 0.5, 0.03]], { soft: 0.3, rng }), at(out ? 0.004 : dur * 0.97), 0.6);
    return done(x, 0.085, RATE, 40);
  });

/** One notch of a knurled ring. */
export const notch = (): HitDef =>
  hit('vroubek', 5, (_v, rng) => {
    const x = seconds(0.07, RATE);
    mixInto(x, modal(2350 * rng.range(0.94, 1.07), 0.05, RATE, [[1, 1, 0.014], [1.71, 0.6, 0.01], [3.3, 0.3, 0.006], [0.4, 0.5, 0.018]], { soft: 0.06, rng }));
    return done(x, 0.075, RATE, 10);
  });

/** Another tool: the ring turns by three notches. */
export const ring = (): HitDef =>
  hit('krouzek', 3, (_v, rng) => {
    const x = seconds(0.26, RATE);
    let t = 0;
    for (let i = 0; i < 3; i++) {
      mixInto(x, modal((1900 + i * 130) * rng.range(0.97, 1.03), 0.06, RATE, [[1, 1, 0.018], [1.71, 0.6, 0.012], [3.3, 0.3, 0.008], [0.4, 0.6, 0.026]], { soft: 0.08, rng }), at(t), [0.55, 0.7, 1][i]!);
      t += rng.range(0.036, 0.052);
    }
    return done(x, 0.09, RATE, 20);
  });

/** The turret with lenses turns and falls into place; meanwhile the picture is out of focus. */
export const turret = (): HitDef =>
  hit('revolver', 3, (_v, rng) => {
    const dur = 0.34;
    const x = seconds(0.8, RATE);
    const rub = pinkNoise(at(dur), rng);
    sweep(rub, 'band', (t) => 480 + 620 * (t / dur), 1.6, RATE);
    shape(rub, RATE, (t) => Math.sin((Math.PI * t) / dur) ** 1.2);
    mixInto(x, rub, 0, 0.8);
    mixInto(x, modal(980, 0.3, RATE, [[1, 1, 0.08], [2.13, 0.7, 0.05], [3.9, 0.35, 0.03], [0.33, 0.7, 0.05]], { soft: 0.14, rng }), at(dur * 0.93), 0.75);
    mixInto(x, pane(rng, 2640, 0.24), at(dur * 0.95), 0.16);
    return done(x, 0.085, RATE, 60);
  });

/** Switch of the lamp and a thread that warms up. */
export const lamp = (): HitDef =>
  hit('lampa', 3, (_v, rng) => {
    const x = seconds(0.7, RATE);
    mixInto(x, modal(1240 * rng.range(0.97, 1.03), 0.1, RATE, [[1, 1, 0.022], [2.4, 0.6, 0.014], [0.42, 0.9, 0.035]], { soft: 0.12, rng }));
    mixInto(x, burst(0.02, rng, 'band', 2700, 0.8, 0.0003, 0.008, 0.7), at(0.052));
    mixInto(x, modal(3480 * rng.range(0.98, 1.02), 0.6, RATE, [[1, 1, 0.42], [1.52, 0.5, 0.26]], { soft: 0.02, rng }), at(0.07), 0.1);
    return done(x, 0.09, RATE, 60);
  });

/** Old camera on top of the microscope. */
export const shutter = (): HitDef =>
  hit('spoust', 2, (_v, rng) => {
    const x = seconds(0.42, RATE);
    const clack = (t: number, hz: number, g: number): void => {
      mixInto(x, modal(hz * rng.range(0.98, 1.02), 0.09, RATE, [[1, 1, 0.028], [1.93, 0.7, 0.02], [3.4, 0.5, 0.012], [0.38, 0.9, 0.04]], { soft: 0.07, rng }), at(t), g);
      mixInto(x, burst(0.03, rng, 'band', 3300, 0.6, 0.0004, 0.012, 0.9), at(t), g);
    };
    clack(0, 1120, 1);
    const curtain = noise(at(0.05), rng);
    biquad(curtain, 'band', 4200, 0.9, RATE);
    mixInto(x, curtain, at(0.012), 0.35);
    clack(0.066, 890, 0.85);
    return done(x, 0.13, RATE, 30);
  });

/** Beads in a glass tube: dice of this place. */
export const beads = (): HitDef =>
  hit('koralky', 3, (_v, rng) => {
    const x = seconds(0.75, RATE);
    const n = 13;
    for (let k = 0; k < n; k++) {
      const t = k < 9 ? 0.02 + 0.036 * k * rng.range(0.85, 1.15) : 0.38 + (k - 9) * 0.06 * rng.range(0.7, 1.3);
      mixInto(x, pane(rng, rng.range(1900, 3300), 0.045), at(t), (k < 9 ? 0.6 : 0.8 - (k - 9) * 0.16) * rng.range(0.6, 1));
    }
    return done(x, 0.085, RATE, 40);
  });

/** A cardboard sign is turned over. */
export const card = (): HitDef =>
  hit('karta', 4, (_v, rng) => {
    const dur = 0.12;
    const x = seconds(0.24, RATE);
    const air = noise(at(dur), rng);
    sweep(air, 'band', (t) => 1500 + 2600 * (t / dur), 0.8, RATE);
    shape(air, RATE, (t) => Math.sin((Math.PI * t) / dur) ** 1.6);
    mixInto(x, air, 0, 0.55);
    mixInto(x, burst(0.05, rng, 'band', 820, 0.7, 0.0008, 0.02, 1), at(dur * 0.8), 0.9);
    mixInto(x, burst(0.03, rng, 'band', 2600, 0.7, 0.0004, 0.01, 1), at(dur * 0.8), 0.5);
    return done(x, 0.1, RATE, 24);
  });

/** A creature gets its page: a stamp on thick paper. */
export const stamp = (): HitDef =>
  hit('razitko', 2, (_v, rng) => {
    const x = seconds(0.4, RATE);
    mixInto(x, glide(0.16, RATE, (t) => 96 + 90 * Math.exp(-t * 60), ad(0.0015, 0.11)), 0, 1.1);
    mixInto(x, modal(330, 0.16, RATE, [[1, 1, 0.05], [2.2, 0.5, 0.03], [3.7, 0.25, 0.02]], { soft: 0.6, rng }), 0, 0.7);
    mixInto(x, burst(0.05, rng, 'band', 1300, 0.7, 0.0006, 0.02, 0.8));
    mixInto(x, burst(0.03, rng, 'band', 2300, 0.9, 0.002, 0.018, 0.35), at(0.16));
    return done(x, 0.17, RATE, 20);
  });

// ---------------------------------------------------------------- water

/** A single drop, also a player in the band. */
export const drip = (): HitDef =>
  hit('kapka', 6, (v, rng) => {
    const x = seconds(0.34, RATE);
    const hz = [760, 910, 1140, 680, 1010, 1350][v]!;
    mixInto(x, drop(rng, hz, 0.085, 1.2), at(0.004), 1);
    mixInto(x, drop(rng, hz * 1.9, 0.05, 0.8), at(0.03), 0.22);
    mixInto(x, burst(0.01, rng, 'band', 3800, 0.8, 0.0003, 0.004, 0.35));
    return done(x, 0.1, RATE, 40);
  });

/** A finger dips in. */
export const dip = (): HitDef =>
  hit('smoc', 5, (_v, rng) => {
    const x = seconds(0.5, RATE);
    const hz = 420 * rng.range(0.85, 1.25);
    mixInto(x, drop(rng, hz, 0.12, 1.5), at(0.006), 1);
    mixInto(x, drop(rng, hz * 1.8, 0.07, 1.1), at(0.05), 0.4);
    const wet = noise(at(0.09), rng);
    biquad(wet, 'band', 2400, 0.7, RATE);
    shape(wet, RATE, (t) => (1 - Math.exp(-t * 700)) * Math.exp(-t * 55));
    mixInto(x, wet, 0, 0.25);
    for (let k = 0; k < 3; k++) mixInto(x, drop(rng, rng.range(1100, 2300), 0.05), at(rng.range(0.1, 0.3)), rng.range(0.06, 0.16));
    return done(x, 0.12, RATE, 40);
  });

/** Lots of small ones. */
export const fizz = (): HitDef =>
  hit('bublinky', 3, (_v, rng) => {
    const x = seconds(1.1, RATE);
    for (let k = 0; k < 16; k++) mixInto(x, drop(rng, 620 * 2 ** rng.range(-0.3, 1.5), 0.07, 1.1), at(rng.next() ** 1.3 * 0.75), rng.range(0.25, 0.9));
    return done(x, 0.1, RATE, 60);
  });

/** The tube is shaken: three waves from one wall to the other. */
export const slosh = (): HitDef =>
  hit('zamichat', 2, (_v, rng) => {
    const ch = wide((k) => {
      const x = seconds(1.25, RATE);
      for (let i = 0; i < 3; i++) {
        const d = 0.3;
        const w = pinkNoise(at(d), rng);
        sweep(w, 'band', (t) => 380 + 900 * Math.sin((Math.PI * t) / d), 0.8, RATE);
        shape(w, RATE, (t) => Math.sin((Math.PI * t) / d) ** 1.5);
        mixInto(x, w, at(i * 0.17 + (i % 2 === k ? 0 : 0.012)), i % 2 === k ? 1 : 0.55);
        for (let b = 0; b < 5; b++) mixInto(x, drop(rng, rng.range(420, 1500), 0.08, 1), at(i * 0.17 + rng.range(0.08, 0.36)), rng.range(0.15, 0.5));
      }
      return x;
    });
    return done(narrow(ch, 0.75), 0.13, RATE, 80);
  });

/** The pipette lets a fat drop fall on the glass. */
export const pipette = (): HitDef =>
  hit('pipeta', 3, (_v, rng) => {
    const x = seconds(0.75, RATE);
    mixInto(x, glide(0.09, RATE, (t) => 260 + 900 * (t / 0.09) ** 2, ad(0.004, 0.06)), 0, 0.4);
    mixInto(x, drop(rng, 330 * rng.range(0.94, 1.08), 0.14, 1.7), at(0.12), 1);
    mixInto(x, drop(rng, 640, 0.09, 1.3), at(0.17), 0.45);
    mixInto(x, pane(rng, 2100, 0.2), at(0.118), 0.12);
    return done(x, 0.13, RATE, 60);
  });

// loops

/** What it sounds like under the glass, all the time. */
export const depth = (): HitDef =>
  endless('hlubina', 11, 22050, 0.07, (n, rng) =>
    wide(() => {
      const dur = n / 22050;
      const x = brownNoise(n, rng);
      biquad(x, 'high', 70, 0.7, 22050);
      const g = wander(dur, 1.4, rng);
      sweep(x, 'low', (t) => 260 + 240 * g(t), 0.7, 22050);
      const soft = pinkNoise(n, rng);
      biquad(soft, 'band', 620, 0.8, 22050);
      const g2 = wander(dur, 0.9, rng);
      shape(soft, 22050, (t) => 0.2 + 0.8 * g2(t));
      mixInto(x, soft, 0, 0.35);
      for (let k = 0; k < 9; k++) {
        // a chain of bubbles goes up somewhere
        let t = rng.next() * (dur - 1);
        const hz = rng.range(420, 980);
        for (let i = 0; i < 3 + rng.int(4); i++) {
          const len = rng.range(0.05, 0.09);
          mixInto(x, glide(len, 22050, (u) => hz * (1 + 0.1 * i) * (1 + 0.8 * (u / len)), (u) => Math.sin((Math.PI * u) / len) ** 1.2), at(t, 22050), rng.range(0.1, 0.24));
          t += rng.range(0.07, 0.16);
        }
      }
      return x;
    }),
  );

/** A hand goes through the water (loop); loudness and brightness follow its speed. */
export const stir = (): HitDef =>
  endless('cerit', 3.2, 32000, 0.09, (n, rng) =>
    wide(() => {
      const dur = n / 32000;
      const x = pinkNoise(n, rng);
      const [g, g2] = [wander(dur, 0.13, rng), wander(dur, 0.05, rng)];
      sweep(x, 'band', (t) => 420 + 900 * g(t), 0.75, 32000);
      shape(x, 32000, (t) => 0.35 + 0.45 * g(t) + 0.3 * g2(t));
      for (let k = 0; k < 26; k++) {
        const len = rng.range(0.03, 0.08);
        const hz = rng.range(380, 1700);
        mixInto(x, glide(len, 32000, (u) => hz * (1 + 0.8 * (u / len)), (u) => Math.sin((Math.PI * u) / len) ** 1.2), Math.floor(rng.next() * (n - 4000)), rng.range(0.08, 0.3));
      }
      return x;
    }),
  );

/** The magnet (loop): two coils that are not quite in tune. C3, the rate brings it into the key. */
export const magnet = (): HitDef =>
  endless('magnet', 3.2, 32000, 0.08, (n, rng) => {
    const dur = n / 32000;
    // whole numbers of waves between the seams keep it quiet there
    const f = Math.round(130.81 * dur * 0.8) / (dur * 0.8);
    const beat = 5 / (dur * 0.8);
    return wide((k) => {
      const x = tone({ hz: f, dur, rate: 32000, rng, tables: [cycle([1, 0.42, 0.3, 0.1, 0.12, 0.03, 0.05], f, 32000)], amp: (t) => 0.72 + 0.28 * Math.sin(TAU * beat * t + k * 1.6), drift: 0 });
      const air = noise(n, rng);
      biquad(air, 'band', 2300, 2.4, 32000);
      shape(air, 32000, (t) => 0.5 + 0.5 * Math.sin(TAU * beat * 3 * t + k));
      mixInto(x, air, 0, 0.04);
      return x;
    });
  });

/** A whirl (loop): it goes round five times. */
export const whirl = (): HitDef =>
  endless('vir', 3, 32000, 0.09, (n, rng) =>
    wide((k) => {
      const one = period(3, 5);
      const x = pinkNoise(n, rng);
      const turn = (t: number): number => 0.5 + 0.5 * Math.sin((TAU * t) / one + k * 2.2);
      sweep(x, 'band', (t) => 330 + 820 * turn(t), 1.3, 32000);
      shape(x, 32000, (t) => 0.3 + 0.7 * turn(t));
      const low = brownNoise(n, rng);
      biquad(low, 'band', 190, 0.9, 32000);
      mixInto(x, low, 0, 0.6);
      return x;
    }),
  );

/** The pipette drinks (loop). */
export const slurp = (): HitDef =>
  endless('srkani', 1.7, 32000, 0.09, (n, rng) => {
    const dur = n / 32000;
    const g = wander(dur, 0.03, rng);
    const x = noise(n, rng);
    sweep(x, 'band', (t) => 900 + 900 * g(t), 3.4, 32000);
    shape(x, 32000, (t) => 0.35 + 0.65 * g(t));
    for (let t = 0.01; t < dur - 0.07; t += rng.range(0.016, 0.045)) {
      const len = rng.range(0.025, 0.05);
      const hz = rng.range(520, 1500);
      mixInto(x, glide(len, 32000, (u) => hz * (1.5 - 0.6 * (u / len)), (u) => Math.sin((Math.PI * u) / len)), at(t, 32000), rng.range(0.2, 0.6));
    }
    return [x];
  });

/** A wet brush on glass (loop). */
export const brush = (): HitDef =>
  endless('stetec', 2.4, 32000, 0.085, (n, rng) =>
    wide(() => {
      const dur = n / 32000;
      const g = wander(dur, 0.09, rng);
      const x = pinkNoise(n, rng);
      sweep(x, 'band', (t) => 1500 + 1700 * g(t), 0.8, 32000);
      return shape(x, 32000, (t) => 0.3 + 0.7 * g(t));
    }),
  );

/** Drop after drop (loop). */
export const drips = (): HitDef =>
  endless('kapani', 2.6, 32000, 0.1, (n, rng) =>
    wide((k) => {
      const dur = n / 32000;
      const x = seconds(dur, 32000);
      for (let i = 0; i < 24; i++) {
        const t = (i + rng.range(0.1, 0.7)) * (dur / 24.5);
        const len = rng.range(0.05, 0.09);
        const hz = 640 * 2 ** rng.range(-0.3, 1.1);
        mixInto(x, glide(len, 32000, (u) => hz * (1 + 1.1 * (u / len) ** 1.6), (u) => (1 - Math.exp(-u * 900)) * Math.exp((-5 * u) / len)), at(t, 32000), rng.range(0.4, 1) * (i % 2 === k ? 1 : 0.5));
      }
      return x;
    }),
  );

// ---------------------------------------------------------------- who lives here

/** A throat full of water: a cord, a mouth that opens and closes, bubbles. */
function throat(rng: Rng, dur: number, o: { hz: (t: number) => number; amp: (t: number) => number; mouth: (t: number) => number; q?: number; wet?: number; rough?: number; buzz?: number }): Float32Array {
  const base = 220;
  const cord = tone({
    hz: base, dur, rate: RATE, rng, tables: [cycle(sawLevels(40, 26, o.buzz ?? 1.25), base, RATE)], amp: (t) => o.amp(t) * (1 + (o.rough ?? 0) * Math.sin(TAU * 31 * t)),
    cents: (t) => 1200 * Math.log2(o.hz(t) / base), drift: 10,
  });
  const x = seconds(dur + 0.12, RATE);
  mixInto(x, sweep(cord.slice(), 'band', o.mouth, o.q ?? 4, RATE), 0, 1);
  mixInto(x, sweep(cord.slice(), 'band', (t) => o.mouth(t) * 2.6, (o.q ?? 4) * 1.4, RATE), 0, 0.24);
  lowpass1(cord, 900, RATE);
  mixInto(x, cord, 0, 0.12);
  for (let k = 0; k < (o.wet ?? 2); k++) mixInto(x, drop(rng, rng.range(500, 1500), 0.06, 1), at(rng.next() * dur), rng.range(0.05, 0.14));
  return x;
}
const swell = (dur: number, peak = 0.35) => (t: number): number => smooth(0, dur * peak, t) * (1 - smooth(dur * Math.max(peak, 0.5), dur, t));

/** A grain: pip. */
const pip = (): HitDef =>
  hit('h-zrnko', 4, (v, rng) => {
    const x = seconds(0.26, RATE);
    const say = (t: number, hz: number, g: number): void => void mixInto(x, glide(0.055, RATE, (u) => hz * (1 + 0.45 * (u / 0.055)), (u) => Math.sin((Math.PI * u) / 0.055) ** 0.8), at(t), g);
    say(0, 1500 * rng.range(0.94, 1.08), 1);
    if (v % 2) say(0.085, 1880 * rng.range(0.96, 1.06), 0.8);
    return done(x, 0.075, RATE, 20);
  });
/** A ball: blup. */
const blup = (): HitDef =>
  hit('h-kulicka', 4, (_v, rng) => {
    const d = 0.19 * rng.range(0.9, 1.15);
    const hz = 330 * rng.range(0.9, 1.15);
    return done(throat(rng, d, { hz: (t) => hz * (0.8 + 0.75 * smooth(0, d * 0.7, t)), amp: swell(d, 0.25), mouth: (t) => 380 + 620 * Math.sin((Math.PI * t) / d) }), 0.1, RATE, 30);
  });
/** A cell: who-blup, there are two of them in there. */
const twoVoices = (): HitDef =>
  hit('h-bunka', 4, (_v, rng) => {
    const x = seconds(0.55, RATE);
    const hz = 290 * rng.range(0.92, 1.1);
    mixInto(x, throat(rng, 0.17, { hz: (t) => hz * (1 + 0.25 * (t / 0.17)), amp: swell(0.17, 0.3), mouth: (t) => 420 + 300 * (t / 0.17) }));
    mixInto(x, throat(rng, 0.22, { hz: (t) => hz * 1.5 * (1 + 0.14 * Math.sin((Math.PI * t) / 0.22)), amp: swell(0.22, 0.2), mouth: (t) => 640 + 520 * Math.sin((Math.PI * t) / 0.22) }), at(0.15), 0.9);
    return done(x, 0.1, RATE, 30);
  });
/** A caterpillar purrs through all its rings. */
const purr = (): HitDef =>
  hit('h-housenka', 4, (_v, rng) => {
    const x = seconds(0.5, RATE);
    const n = 5 + rng.int(3);
    const hz = 430 * rng.range(0.92, 1.1);
    for (let i = 0; i < n; i++) mixInto(x, throat(rng, 0.055, { hz: () => hz * (1 + 0.075 * i), amp: swell(0.055, 0.25), mouth: () => 700 + 110 * i, q: 3, wet: 0 }), at(i * 0.048), 0.55 + (0.45 * i) / n);
    return done(x, 0.09, RATE, 30);
  });
/** A snake: a long question. */
const question = (): HitDef =>
  hit('h-had', 3, (_v, rng) => {
    const d = 0.5 * rng.range(0.9, 1.15);
    const hz = 340 * rng.range(0.92, 1.1);
    return done(throat(rng, d, { hz: (t) => hz * (1 + 0.16 * Math.sin((TAU * t) / d) + 0.95 * smooth(d * 0.45, d, t)) * (1 + 0.012 * Math.sin(TAU * 6 * t)), amp: swell(d, 0.3), mouth: (t) => 520 + 900 * smooth(0, d, t), buzz: 1.4 }), 0.09, RATE, 40);
  });
/** An amoeba: porridge. */
const goo = (): HitDef =>
  hit('h-ameba', 3, (_v, rng) => {
    const d = 0.55 * rng.range(0.9, 1.1);
    const g = wander(d, 0.06, rng);
    const hz = 150 * rng.range(0.92, 1.12);
    return done(throat(rng, d, { hz: (t) => hz * (0.85 + 0.5 * g(t)), amp: (t) => swell(d, 0.2)(t) * (0.4 + 0.7 * g(t)), mouth: (t) => 300 + 800 * g(t), wet: 9, rough: 0.35 }), 0.11, RATE, 40);
  });
/** A ring sings like a wet glass. */
const bowl = (): HitDef =>
  hit('h-kruh', 3, (_v, rng) => {
    const x = seconds(1.3, RATE);
    const hz = 587 * rng.range(0.97, 1.03);
    mixInto(x, tone({ hz, dur: 1.2, rate: RATE, rng, tables: [cycle([1, 0.05, 0.22, 0.02, 0.05], hz, RATE)], amp: (t) => smooth(0, 0.12, t) * Math.exp(-t * 3.1) * (0.8 + 0.2 * Math.sin(TAU * 7 * t)), cents: (t) => 70 * smooth(0, 0.3, t), drift: 4 }));
    mixInto(x, modal(hz * 2.76, 0.9, RATE, [[1, 0.4, 0.5]], { soft: 0.02, rng }), 0, 0.2);
    return done(x, 0.085, RATE, 90);
  });
/** A giant: somewhere between a whale and a cow. */
const moo = (): HitDef =>
  hit('h-obr', 3, (_v, rng) => {
    const d = 1.15 * rng.range(0.9, 1.15);
    const hz = 92 * rng.range(0.93, 1.1);
    return done(throat(rng, d, { hz: (t) => hz * (1 + 0.55 * Math.max(0, Math.sin((Math.PI * t) / d)) ** 1.5) * (1 + 0.01 * Math.sin(TAU * 5 * t)), amp: swell(d, 0.35), mouth: (t) => 260 + 380 * Math.sin((Math.PI * t) / d), q: 2.4, wet: 5, buzz: 1.1 }), 0.14, RATE, 80);
  });
export const VOICES = (): HitDef[] => [pip(), blup(), twoVoices(), purr(), question(), goo(), bowl(), moo()];
/** by the number of the build, see world/kinds.ts */
export const VOICE = ['h-zrnko', 'h-kulicka', 'h-bunka', 'h-housenka', 'h-had', 'h-ameba', 'h-kruh', 'h-obr'] as const;

/** Light behind the glass gets stronger: something new was seen. */
export const dawn = (): HitDef =>
  hit('objev', 1, (_v, rng) => {
    const ch = wide(() => {
      const x = seconds(1.5, RATE);
      const air = pinkNoise(at(1), rng);
      sweep(air, 'band', (t) => 900 + 3800 * t ** 1.6, 1.4, RATE);
      shape(air, RATE, (t) => (t < 0.55 ? (t / 0.55) ** 2.2 : Math.exp(-(t - 0.55) * 7)));
      mixInto(x, air, 0, 0.32);
      for (let k = 0; k < 14; k++) mixInto(x, pane(rng, rng.range(2300, 4600), 0.2), at(0.45 + rng.next() ** 1.4 * 0.7), rng.range(0.05, 0.2));
      return x;
    });
    return done(narrow(ch, 0.85), 0.08, RATE, 160);
  });
