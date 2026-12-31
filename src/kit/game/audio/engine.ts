/**
 * The sound of a game: one AudioContext, three buses (music, effects, ambience), a shared reverb and a limiter.
 *
 *   export const audio = new AudioEngine();
 *   audio.load(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), () => import('./bank').then((m) => m.BANK));
 *   audio.play('boom', { pan: -0.3, gain: 0.8 });
 *   const hum = audio.loop('engine', { gain: 0.2 });  hum.rate(1.3);  hum.stop(0.2);
 *
 * The context starts on the first tap or key. Volumes come from the shared settings (sound, volume, music, musicVolume).
 * Sounds arrive from the worker one by one; playing one that is not there yet is silently skipped.
 */
import { getSettings, subscribeSettings } from '../../settings';
import type { Bank, SampleMessage } from './bank';
import type { Rendered } from './dsp';

interface Stored {
  key: number;
  vel: number;
  buffer: AudioBuffer;
  loop?: [number, number];
}

interface Sound {
  kind: SampleMessage['kind'];
  release: number;
  ring: boolean;
  samples: Stored[];
  last: number;
}

/** Sounds loaded on top of the base. Two packs may hold the same instrument; the newest whole one is heard. */
interface Pack {
  sounds: Map<string, Sound>;
  whole: boolean;
  done: Promise<void>;
  stop(): void;
}

export type BusName = 'music' | 'sfx' | 'ambience';

export interface PlayOptions {
  gain?: number;
  /** −1 left … 1 right */
  pan?: number;
  /** playback rate on top of the pitch */
  rate?: number;
  /** random pitch scatter as a share, e.g. 0.05 */
  vary?: number;
  /** seconds from now */
  delay?: number;
  /** MIDI note for pitched sounds */
  midi?: number;
  /** seconds for pitched sounds */
  dur?: number;
  vel?: number;
  bus?: BusName;
  /** reverb send 0 … 1 */
  send?: number;
  /** muffle: low-pass in Hz */
  cutoff?: number;
}

export interface LoopHandle {
  gain(v: number, time?: number): void;
  rate(v: number, time?: number): void;
  pan(v: number, time?: number): void;
  cutoff(hz: number, time?: number): void;
  stop(fade?: number): void;
  readonly playing: boolean;
}

const curve = (v: number): number => v ** 1.7;
/** Loudness of the buses at full volume; the limiter catches what comes together. */
const LOUD: Record<BusName, number> = { music: 1.8, sfx: 1.9, ambience: 1.4 };

export class AudioEngine {
  ctx: BaseAudioContext | null = null;
  /** exact pitch classes sounding now; the music player keeps it up to date so effects can stay in key */
  harmony: () => readonly number[] = () => [0, 2, 4, 7, 9];

  private sounds = new Map<string, Sound>();
  private buses: Record<BusName, GainNode> | null = null;
  private master!: GainNode;
  private duckGain!: GainNode;
  private reverb: ConvolverNode | null = null;
  private room: AudioBuffer | null = null;
  private send!: GainNode;
  private active = 0;
  private recent = new Map<string, number>();
  private waiting = new Map<string, (() => void)[]>();
  private complete = false;
  private completeListeners: (() => void)[] = [];
  private unlockListeners: (() => void)[] = [];
  private offline: boolean;

  constructor(context?: BaseAudioContext) {
    this.offline = !!context;
    if (context) this.build(context);
    else if (typeof window !== 'undefined') {
      const wake = () => this.unlock();
      for (const e of ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const) window.addEventListener(e, wake, { capture: true, passive: true });
      document.addEventListener('visibilitychange', () => {
        const c = this.ctx as AudioContext | null;
        if (!c) return;
        if (document.hidden) void c.suspend().catch(() => undefined);
        else void c.resume().catch(() => undefined);
      });
      subscribeSettings(() => this.applySettings());
    }
  }

  /** Runs once the context has really started (the first gesture). */
  onUnlock(fn: () => void): void {
    if (this.ctx?.state === 'running') fn();
    else this.unlockListeners.push(fn);
  }

  get running(): boolean {
    return this.ctx?.state === 'running' || (this.offline && !!this.ctx);
  }

  unlock(): void {
    if (this.offline) return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        // play along with other apps and obey the silent switch on iPhones and iPads
        const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (session) session.type = 'ambient';
        this.build(new Ctor({ latencyHint: 'interactive' }));
      } catch {
        return;
      }
    }
    const c = this.ctx as unknown as AudioContext;
    const started = () => {
      if (c.state !== 'running') return;
      for (const fn of this.unlockListeners.splice(0)) fn();
    };
    if (c.state === 'running') started();
    else if (!document.hidden) void c.resume().then(started).catch(() => undefined);
  }

  private build(ctx: BaseAudioContext): void {
    this.ctx = ctx;
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -5;
    limiter.knee.value = 4;
    limiter.ratio.value = 16;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.16;
    this.master.connect(limiter).connect(ctx.destination);
    const music = ctx.createGain();
    const sfx = ctx.createGain();
    const ambience = ctx.createGain();
    this.duckGain = ctx.createGain();
    music.connect(this.duckGain).connect(this.master);
    sfx.connect(this.master);
    ambience.connect(this.master);
    this.buses = { music, sfx, ambience };
    this.send = ctx.createGain();
    this.reverb = ctx.createConvolver();
    this.reverb.normalize = false;
    this.send.connect(this.reverb).connect(this.master);
    this.setSpace();
    this.applySettings();
  }

  /** A convolver only takes a response at the context's own rate, so it is stretched to fit here. */
  private setSpace(): void {
    const from = this.sound('space')?.samples[0]?.buffer;
    if (!from || from === this.room || !this.reverb || !this.ctx) return;
    this.room = from;
    const rate = this.ctx.sampleRate;
    const n = Math.floor((from.length - 1) * (rate / from.sampleRate));
    const to = new AudioBuffer({ length: n, numberOfChannels: from.numberOfChannels, sampleRate: rate });
    const k = Math.sqrt(from.sampleRate / rate);
    for (let c = 0; c < from.numberOfChannels; c++) {
      const a = from.getChannelData(c);
      const b = to.getChannelData(c);
      for (let i = 0; i < n; i++) {
        const x = (i * from.sampleRate) / rate;
        const j = Math.floor(x);
        b[i] = (a[j]! + (a[j + 1]! - a[j]!) * (x - j)) * k;
      }
    }
    this.reverb.buffer = to;
  }

  private applySettings(): void {
    if (!this.ctx || !this.buses) return;
    const s = getSettings();
    const t = this.ctx.currentTime;
    const set = (g: GainNode, v: number) => (this.offline ? (g.gain.value = v) : g.gain.setTargetAtTime(v, t, 0.03));
    if (this.offline) {
      set(this.master, 1);
      set(this.buses.music, 0.62);
      set(this.buses.sfx, 0.8);
      set(this.buses.ambience, 0.6);
      return;
    }
    set(this.master, s.sound ? 1 : 0);
    set(this.buses.music, s.music ? curve(s.musicVolume) * LOUD.music : 0);
    set(this.buses.sfx, curve(s.volume) * LOUD.sfx);
    set(this.buses.ambience, curve(s.volume) * LOUD.ambience);
  }

  // ---------------------------------------------------------------- bank

  /** Take in one rendered sound (from the worker, or directly in tests). */
  add(m: SampleMessage, into = this.sounds): void {
    let s = into.get(m.id);
    if (!s) into.set(m.id, (s = { kind: m.kind, release: m.release, ring: m.ring, samples: [], last: -1 }));
    s.samples.push({ key: m.key, vel: m.vel, buffer: toBuffer(m.sample), loop: m.sample.loop });
    if (into === this.sounds) this.arrived(m.id);
  }

  private arrived(id: string): void {
    if (id === 'space') this.setSpace();
    const w = this.waiting.get(id);
    if (!w) return;
    this.waiting.delete(id);
    for (const fn of w) fn();
  }

  /** The newest whole pack wins over the older one and over the base. */
  private sound(id: string): Sound | undefined {
    let found = this.sounds.get(id);
    for (const p of this.packs.values()) if (p.whole) found = p.sounds.get(id) ?? found;
    return found;
  }

  /** Render the bank in a worker; without workers fall back to small slices on the page. */
  load(worker: () => Worker, bank: () => Promise<Bank>, ask?: string): Promise<void> {
    return this.fetch(worker, bank, ask, this.sounds).done.then(() => {
      this.complete = true;
      for (const fn of this.completeListeners.splice(0)) fn();
    });
  }

  /**
   * Sounds that only one part of the game needs: the instruments of one world, maybe its own `space`.
   * They are heard once all of them are here. Asking for a pack again costs nothing.
   */
  pack(name: string, worker: () => Worker, bank: () => Promise<Bank>): Promise<void> {
    const have = this.packs.get(name);
    if (have) return have.done;
    const sounds = new Map<string, Sound>();
    const { done, stop } = this.fetch(worker, bank, name, sounds);
    const p: Pack = { sounds, whole: false, stop, done: done.then(() => {
      if (this.packs.get(name) !== p) return;
      p.whole = true;
      for (const id of sounds.keys()) this.arrived(id);
    }) };
    this.packs.set(name, p);
    return p.done;
  }

  /** Forget a pack. Notes that still sound keep sounding. */
  drop(name: string): void {
    this.packs.get(name)?.stop();
    if (this.packs.delete(name)) this.setSpace();
  }

  private packs = new Map<string, Pack>();

  private fetch(worker: () => Worker, bank: () => Promise<Bank>, ask: string | undefined, into: Map<string, Sound>): { done: Promise<void>; stop(): void } {
    let stopped = false;
    let w: Worker | null = null;
    const done = new Promise<void>((resolve) => {
      let got = 0;
      const local = async () => {
        const { renderBank } = await import('./bank');
        const it = renderBank(await bank());
        const slice = () => {
          if (stopped) return;
          const until = performance.now() + 12;
          while (performance.now() < until) {
            const { value, done: end } = it.next();
            if (end) return resolve();
            if (value) this.add(value, into);
          }
          setTimeout(slice, 16);
        };
        slice();
      };
      try {
        w = worker();
        w.onmessage = (e: MessageEvent<SampleMessage | { done: true }>) => {
          if (stopped) return;
          if ('done' in e.data) {
            w?.terminate();
            resolve();
          } else {
            got++;
            this.add(e.data, into);
          }
        };
        w.onerror = () => {
          w?.terminate();
          if (got === 0) void local();
          else resolve();
        };
        if (ask) w.postMessage({ pack: ask });
      } catch {
        void local();
      }
    });
    return {
      done,
      stop: () => {
        stopped = true;
        w?.terminate();
      },
    };
  }

  has(id: string): boolean {
    return !!this.sound(id);
  }

  whenComplete(fn: () => void): void {
    if (this.complete) fn();
    else this.completeListeners.push(fn);
  }

  // ---------------------------------------------------------------- playing

  private pickSample(s: Sound, midi: number, vel: number): { sample: Stored; rate: number } | null {
    if (s.kind === 'hit') {
      const n = s.samples.length;
      if (!n) return null;
      let i = Math.floor(Math.random() * n);
      if (n > 1 && i === s.last) i = (i + 1) % n;
      s.last = i;
      return { sample: s.samples[i]!, rate: 1 };
    }
    let best: Stored | null = null;
    let cost = Infinity;
    for (const x of s.samples) {
      const c = Math.abs(x.key - midi) * 4 + Math.abs(x.vel - vel) * 6;
      if (c < cost) {
        cost = c;
        best = x;
      }
    }
    return best && { sample: best, rate: 2 ** ((midi - best.key) / 12) };
  }

  /** Schedule one sound at an exact context time into any node. Used by the music player. */
  voice(id: string, dest: AudioNode, at: number, o: { midi?: number; dur?: number; vel?: number; gain?: number; rate?: number }): void {
    const ctx = this.ctx;
    const s = this.sound(id);
    if (!ctx || !s) return;
    const vel = o.vel ?? 0.8;
    const pick = this.pickSample(s, o.midi ?? 60, vel);
    if (!pick) return;
    const { sample } = pick;
    const src = ctx.createBufferSource();
    src.buffer = sample.buffer;
    src.playbackRate.value = pick.rate * (o.rate ?? 1);
    const g = ctx.createGain();
    // recorded layers already hold part of the dynamics
    const loud = (o.gain ?? 1) * vel ** 1.25 / 0.78;
    g.gain.setValueAtTime(loud, at);
    src.connect(g).connect(dest);
    src.start(at);
    const natural = sample.buffer.duration / src.playbackRate.value;
    if (sample.loop) {
      src.loop = true;
      src.loopStart = sample.loop[0];
      src.loopEnd = sample.loop[1];
    }
    if (!s.ring && o.dur !== undefined && (sample.loop || o.dur < natural)) {
      const end = at + Math.max(0.03, o.dur);
      g.gain.setValueAtTime(loud, end);
      g.gain.setTargetAtTime(0, end, s.release / 3.2);
      src.stop(end + s.release * 2.2);
    } else if (sample.loop) src.stop(at + (o.dur ?? 4) + s.release);
    this.active++;
    src.onended = () => {
      this.active--;
      g.disconnect();
    };
  }

  /**
   * Notes that answer the player (a fanfare, a bell for a star) go with the music. When the music is turned off, they
   * join the effects: who plays without a band still wants to hear that something was won.
   */
  answerBus(bus: BusName): BusName {
    if (bus !== 'music' || this.offline) return bus;
    const s = getSettings();
    return s.music && s.musicVolume > 0 ? 'music' : 'sfx';
  }

  /** Fire a sound effect. */
  play(id: string, o: PlayOptions = {}): void {
    const ctx = this.ctx;
    const s = this.sound(id);
    if (!ctx || !s || !this.buses || !this.running) return;
    if (!this.offline) {
      const set = getSettings();
      if (!set.sound || set.volume <= 0) return;
      const now = performance.now();
      if (now - (this.recent.get(id) ?? -1e9) < 24 && !o.delay) return;
      this.recent.set(id, now);
      if (this.active > 72) return;
    }
    const at = ctx.currentTime + (o.delay ?? 0) + 0.002;
    const bus = this.buses[this.answerBus(o.bus ?? 'sfx')];
    const pan = ctx.createStereoPanner?.();
    const out = ctx.createGain();
    out.gain.value = 1;
    let head: AudioNode = out;
    if (o.cutoff) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.cutoff;
      f.connect(out);
      head = f;
    }
    if (pan) {
      pan.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
      out.connect(pan).connect(bus);
    } else out.connect(bus);
    if (o.send) {
      const g = ctx.createGain();
      g.gain.value = o.send * bus.gain.value;
      out.connect(g).connect(this.send);
    }
    const rate = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (o.vary ?? 0));
    this.voice(id, head, at, { midi: o.midi, dur: o.dur, vel: o.vel ?? 0.8, gain: o.gain ?? 1, rate });
    if (!this.offline) setTimeout(() => out.disconnect(), ((o.delay ?? 0) + 7) * 1000);
  }

  /** Keep a sound running until it is stopped (engines, wind, rain). Starts as soon as it is rendered. */
  loop(id: string, o: { gain?: number; rate?: number; pan?: number; cutoff?: number; bus?: BusName; fade?: number; send?: number } = {}): LoopHandle {
    const engine = this;
    let node: { src: AudioBufferSourceNode; g: GainNode; f: BiquadFilterNode; p: StereoPannerNode | null } | null = null;
    let stopped = false;
    const want = { gain: o.gain ?? 1, rate: o.rate ?? 1, pan: o.pan ?? 0, cutoff: o.cutoff ?? 20000 };
    const start = () => {
      const ctx = engine.ctx;
      const s = engine.sound(id);
      if (stopped || node || !ctx || !engine.buses) return;
      if (!s) {
        engine.waiting.set(id, [...(engine.waiting.get(id) ?? []), start]);
        return;
      }
      const sample = s.samples[0]!;
      const src = ctx.createBufferSource();
      src.buffer = sample.buffer;
      src.loop = true;
      if (sample.loop) {
        src.loopStart = sample.loop[0];
        src.loopEnd = sample.loop[1];
      }
      src.playbackRate.value = want.rate;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = want.cutoff;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, ctx.currentTime);
      g.gain.setTargetAtTime(want.gain, ctx.currentTime, (o.fade ?? 0.4) / 3);
      const p = ctx.createStereoPanner?.() ?? null;
      src.connect(f).connect(g);
      const bus = engine.buses[o.bus ?? 'ambience'];
      if (p) {
        p.pan.value = want.pan;
        g.connect(p).connect(bus);
      } else g.connect(bus);
      src.start(0, Math.random() * (sample.loop?.[0] ?? sample.buffer.duration * 0.5));
      node = { src, g, f, p };
    };
    if (this.offline) start();
    else this.onUnlock(start);
    const move = (param: AudioParam | undefined, v: number, time: number) => param?.setTargetAtTime(v, engine.ctx!.currentTime, Math.max(0.005, time / 3));
    return {
      gain: (v, time = 0.12) => {
        want.gain = v;
        move(node?.g.gain, v, time);
      },
      rate: (v, time = 0.12) => {
        want.rate = v;
        move(node?.src.playbackRate, v, time);
      },
      pan: (v, time = 0.12) => {
        want.pan = v;
        move(node?.p?.pan, v, time);
      },
      cutoff: (hz, time = 0.12) => {
        want.cutoff = hz;
        move(node?.f.frequency, hz, time);
      },
      stop: (fade = 0.4) => {
        stopped = true;
        if (!node || !engine.ctx) return;
        const { src, g } = node;
        g.gain.setTargetAtTime(0, engine.ctx.currentTime, fade / 4);
        src.stop(engine.ctx.currentTime + fade * 1.6);
        node = null;
      },
      get playing() {
        return !stopped;
      },
    };
  }

  /** Push the music down for a moment (explosions, fanfares). */
  duck(amount = 0.45, seconds = 0.5): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.duckGain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(amount, t, 0.025);
    g.setTargetAtTime(1, t + seconds * 0.5, seconds * 0.45);
  }

  /** Nearest note to `midi` that belongs to the music's current chord: effects that ring in key. */
  inKey(midi: number): number {
    const pcs = this.harmony();
    for (let d = 0; d < 7; d++) {
      if (pcs.includes((((midi + d) % 12) + 12) % 12)) return midi + d;
      if (pcs.includes((((midi - d) % 12) + 12) % 12)) return midi - d;
    }
    return midi;
  }

  /**
   * The `step`-th tone of the music's current chord, counted up from the note `above` (0 = the first one at or over it).
   * It is counted, not looked for: no step and no chord, however odd, can keep it going round and round.
   */
  chordTone(step: number, above: number): number {
    const pcs = this.harmony();
    const from = Math.round(above);
    const up: number[] = [];
    for (let d = 0; d < 12; d++) if (pcs.includes((((from + d) % 12) + 12) % 12)) up.push(from + d);
    if (!up.length) return from;
    const k = Math.max(0, Math.min(60, Math.round(step) || 0));
    return up[k % up.length]! + 12 * Math.floor(k / up.length);
  }

  /** A mixer channel for the music player, or for a phrase on top of it. */
  channel(gain: number, pan: number, send: number, bus: BusName = 'music'): { input: GainNode; free(): void } {
    const ctx = this.ctx!;
    const input = ctx.createGain();
    input.gain.value = gain;
    const p = ctx.createStereoPanner?.();
    const wet = ctx.createGain();
    wet.gain.value = send;
    const out: AudioNode = p ?? input;
    if (p) {
      p.pan.value = pan;
      input.connect(p);
    }
    out.connect(this.buses![bus]);
    // the reverb follows the music volume, so muting the music mutes its room too
    const follow = ctx.createGain();
    if (bus !== 'music') follow.gain.value = this.buses![bus].gain.value;
    out.connect(wet).connect(follow).connect(bus === 'music' ? this.musicSend() : this.send);
    return {
      input,
      free: () => {
        input.disconnect();
        p?.disconnect();
        wet.disconnect();
        follow.disconnect();
      },
    };
  }

  private musicWet: GainNode | null = null;
  private musicSend(): GainNode {
    if (this.musicWet) return this.musicWet;
    const g = this.ctx!.createGain();
    g.connect(this.send);
    const sync = () => {
      const s = getSettings();
      g.gain.setTargetAtTime(this.offline ? 0.62 : s.music ? curve(s.musicVolume) * LOUD.music : 0, this.ctx!.currentTime, 0.03);
    };
    if (this.offline) g.gain.value = 0.62;
    else {
      sync();
      subscribeSettings(sync);
    }
    this.musicWet = g;
    return g;
  }
}

function toBuffer(r: Rendered): AudioBuffer {
  const b = new AudioBuffer({ length: r.ch[0]!.length, numberOfChannels: r.ch.length, sampleRate: r.rate });
  r.ch.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  return b;
}
