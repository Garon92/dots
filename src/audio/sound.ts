/** What is heard when. The sounds themselves are made in bank.ts, the music in songs.ts. */
import { AudioEngine, MusicPlayer, type LoopHandle, type PlayOptions } from '../kit/game/audio';
import type { Tool } from '../water';
import type { Recipe } from '../world/recipe';
import type { BandId } from './bands';
import type { Piece } from './compose';
import type { PageSong } from './songs';

type Songs = typeof import('./songs');
type Voices = typeof import('./fx').VOICE;
type Said = readonly [id: string, o?: PlayOptions];

export interface Tune {
  recipe: Recipe;
  /** one of the 36 drops of the collection */
  world?: string;
}
export interface Scene {
  page: string;
  /** the drop that is on the table */
  drop: Tune | null;
  /** a sheet lies over it */
  covered: boolean;
}
/** How it goes under the lens, every frame. */
export interface Mood {
  /** what works in the water */
  tool: Tool | null;
  /** how fast it moves, 0 … 1 */
  push: number;
  /** where, −1 … 1 */
  x: number;
  /** the time of the drop: 0 = it stands still */
  speed: number;
  /** 0 = the whole drop … 1 = eye to eye */
  near: number;
  /** a puzzle: how much of it is done, 0 … 1 */
  close: number;
  /** somebody only looks */
  watching: boolean;
}
/** A creature as a player: where it is, how big, of which build and which colours. */
export interface Voice {
  x: number;
  n: number;
  k: number;
  who: readonly number[];
}
/** `x` −1 … 1 from left to right, `k` how much or which, `n` how many, `who` colours */
export type Detail = Partial<Voice>;

const STILL: Mood = { tool: null, push: 0, x: 0, speed: 1, near: 0, close: 0, watching: false };

/** Sounds with a name → what to play. Those that need more are in `say`. */
export const SAID: Readonly<Record<string, readonly Said[]>> = {
  tap: [['sklo', { gain: 0.7, vary: 0.03 }]],
  back: [['sklo', { gain: 0.63, rate: 0.82 }]],
  close: [['sklo', { gain: 0.63, rate: 0.82 }]],
  move: [['vroubek', { gain: 0.34, vary: 0.04 }]],
  open: [['sklo', { gain: 0.63, rate: 1.08 }], ['papir', { gain: 0.42, delay: 0.05, vary: 0.05 }]],
  go: [['sklo', { gain: 0.7 }], ['lampa', { gain: 0.56, delay: 0.04 }]],
  page: [['papir', { gain: 0.63, vary: 0.06 }]],
  slide: [['zasunout', { gain: 0.84, vary: 0.04 }]],
  out: [['vysunout', { gain: 0.8, vary: 0.04 }]],
  tool: [['krouzek', { gain: 0.59, vary: 0.05 }]],
  lamp: [['revolver', { gain: 0.84, vary: 0.03 }], ['lampa', { gain: 0.45, delay: 0.33 }]],
  dice: [['koralky', { gain: 0.6, vary: 0.05 }]],
  photo: [['spoust', { gain: 0.5 }]],
  away: [['papir', { gain: 0.48, rate: 1.25 }], ['razitko', { gain: 0.59, delay: 0.38 }]],
  kept: [['zasunout', { gain: 0.84 }], ['razitko', { gain: 0.48, delay: 0.32, rate: 1.1 }]],
  shake: [['zamichat', { gain: 0.46, vary: 0.05 }]],
  breed: [['bublinky', { gain: 0.55, vary: 0.05 }]],
  cross: [['bublinky', { gain: 0.6, vary: 0.05 }], ['bublinky', { gain: 0.35, rate: 0.7, delay: 0.09 }]],
  lift: [['sklo', { gain: 0.56, rate: 1.2 }]],
  hint: [['lampa', { gain: 0.7 }]],
};

const PAGE: Record<string, PageSong> = { titul: 'titul', krabicky: 'titul', slechteni: 'slechteni', hlavolamy: 'hlavolam', hlavolam: 'hlavolam', atlas: 'atlas' };
/** how much of the band plays on a page, and how much of the water is heard there */
const LEVEL: Record<string, readonly [band: number, water: number]> = { titul: [0.55, 0.2], krabicky: [0.34, 0.1], slechteni: [0.45, 0.1], hlavolamy: [0.28, 0.08], hlavolam: [0.3, 0.2], atlas: [0.4, 0.06], kapka: [0.45, 0.3] };

/** the loop of a tool: how loud when it stands and what its movement adds */
export const WORK: Record<Tool, readonly [id: string, still: number, moving: number]> = {
  hand: ['cerit', 0.02, 0.5],
  pull: ['magnet', 0.3, 0.14],
  swirl: ['vir', 0.26, 0.2],
  drop: ['kapani', 0.5, 0.1],
  suck: ['srkani', 0.4, 0.12],
  paint: ['stetec', 0.07, 0.24],
};

const worker = (): Worker => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export class Sound {
  readonly engine = new AudioEngine();
  readonly player = new MusicPlayer(this.engine);
  private songs: Songs | null = null;
  private voices: Voices | null = null;
  private base: Promise<void> | null = null;
  private packs = new Set<BandId>();
  private now: Scene = { page: 'titul', drop: null, covered: false };
  private mood: Mood = STILL;
  private playing: Piece | null = null;
  private level = 1;
  /** hands in the water wake the band up */
  private heat = 0;
  private clock = 0;
  private deep: LoopHandle | null = null;
  private work: { tool: Tool; loop: LoopHandle } | null = null;
  /** seconds until somebody in the drop says something */
  private quiet = 4;
  /** notes that follow one another go up */
  private runs = new Map<string, { n: number; t: number }>();

  /** `ask` = somebody who can be seen and could say something */
  constructor(private readonly ask: () => Voice | null) {}

  /** Starts making the sounds; called once the first picture stands. */
  load(): void {
    void Promise.all([import('./songs'), import('./fx')]).then(([songs, fx]) => {
      this.songs = songs;
      this.voices = fx.VOICE;
      this.choose();
    });
    this.base = this.engine.load(worker, () => import('./bank').then((m) => m.BASE), 'base');
    this.deep = this.engine.loop('hlubina', { gain: 0, fade: 2.5, bus: 'ambience', cutoff: 900 });
  }

  // ---------------------------------------------------------------- players come and go

  /** The base arrives in the order of the bank: beads in a tube are the last ones of the band. */
  private async bring(band: BandId): Promise<void> {
    while (!this.engine.has('koralky')) await new Promise((r) => setTimeout(r, 100));
    if (band === 'louze') return;
    this.packs.add(band);
    await this.engine.pack(band, worker, () => import('./bank').then((m) => m.PACKS[band]));
  }
  private tidy(): void {
    const keep = new Set([this.playing?.band, this.song()?.band]);
    for (const p of this.packs) {
      if (keep.has(p)) continue;
      this.packs.delete(p);
      this.engine.drop(p);
    }
  }

  // ---------------------------------------------------------------- music

  /** Another page, another drop, a sheet over it. */
  scene(s: Scene): void {
    if (s.page !== this.now.page) {
      this.quiet = 4;
      this.heat = 0;
      this.mood = STILL;
    }
    this.now = s;
    this.choose();
    this.blend(this.mood);
  }

  private song(): Piece | null {
    const { songs, now } = this;
    if (!songs) return null;
    return now.page === 'kapka' && now.drop ? songs.songOf(now.drop.recipe, now.drop.world) : songs.PAGES[PAGE[now.page] ?? 'titul'];
  }

  private choose(): void {
    const piece = this.song();
    if (!piece || !this.base || piece === this.playing) return;
    void this.bring(piece.band).then(() => {
      if (this.song() !== piece || this.playing === piece) return;
      const first = !this.playing;
      this.playing = piece;
      this.player.play(piece, first ? 1 : 1.5);
      this.tidy();
    });
  }

  /** How much of the band plays, how fast and from how far. */
  private blend(m: Mood): void {
    const { player } = this;
    const { page, covered } = this.now;
    const [band, water] = LEVEL[page] ?? LEVEL.titul!;
    const drop = page === 'kapka';
    const stands = drop && m.speed === 0;
    // when the time stops, only chords are left, and they drag
    player.intensity = stands ? 0 : m.watching ? 0.32 : clamp(band + this.heat * 0.4 + m.close * 0.3 - m.near * 0.16, 0.12, 1);
    player.tempo = !drop ? 1 : stands ? 0.5 : m.speed < 1 ? 0.76 : m.speed > 1 ? 1.16 : 1;
    const level = covered ? 0.42 : stands ? 0.62 : 1;
    if (level !== this.level) {
      this.level = level;
      this.engine.duck(level, level < 1 ? 1e6 : 0.4);
    }
    this.deep?.gain(water * (1 + 0.8 * m.near) * (covered ? 0.4 : 1), 0.9);
    this.deep?.cutoff(covered || stands ? 340 : drop ? 1100 + 5000 * m.near : 900, 0.7);
    this.deep?.rate(stands ? 0.6 : 1, 1.1);
  }

  /** Every frame. */
  tick(dt: number, m: Mood): void {
    this.clock += dt;
    this.mood = m;
    this.heat = clamp(this.heat + (m.tool ? dt * (0.12 + 0.5 * m.push) : -dt * 0.09), 0, 1);
    this.blend(m);
    this.hands(m);
    // somebody in the drop has something to say, more often when it is looked at from close by
    if (this.now.page !== 'kapka' || this.now.covered || m.speed === 0) return;
    if ((this.quiet -= dt * (1 + m.near)) > 0) return;
    this.quiet = 5 + Math.random() * 9;
    const v = this.ask();
    if (v) this.speak(v, 0.13 + 0.12 * m.near);
  }

  // ---------------------------------------------------------------- hands in the water

  private hands(m: Mood): void {
    const { engine } = this;
    const tool = this.now.covered ? null : m.tool;
    if (this.work && this.work.tool !== tool) {
      this.work.loop.stop(0.35);
      this.work = null;
    }
    if (!tool) return;
    const [id, still, moving] = WORK[tool];
    if (!this.work) {
      this.work = { tool, loop: engine.loop(id, { gain: 0, fade: 0.1, bus: 'sfx', pan: m.x * 0.5, rate: tool === 'pull' ? this.hum : 1 }) };
      if (tool === 'drop') engine.play('pipeta', { gain: 0.5, pan: m.x * 0.5, vary: 0.05 });
    }
    const { loop } = this.work;
    loop.gain(still + moving * m.push, 0.16);
    loop.pan(m.x * 0.5, 0.2);
    if (tool === 'hand' || tool === 'paint') {
      loop.cutoff(800 + (tool === 'hand' ? 7000 : 3800) * m.push, 0.16);
      loop.rate(0.86 + 0.34 * m.push, 0.2);
    } else if (tool === 'pull') loop.rate(this.hum, 0.3);
    else loop.rate(0.94 + 0.16 * m.push, 0.25);
  }
  /** The magnet hums the root of the chord that is playing; its own note is C3. */
  private get hum(): number {
    const root = this.player.now()?.chord?.root ?? 0;
    const up = ((root % 12) + 12) % 12;
    return 2 ** ((up > 6 ? up - 12 : up) / 12);
  }

  // ---------------------------------------------------------------- notes in the key of whatever is playing

  private note(inst: string, midi: number, delay: number, dur: number, gain: number, send = 0.4, pan = 0): void {
    this.engine.play(inst, { midi, delay, dur, gain: gain * 1.3, pan, vel: 0.85, bus: 'music', send });
  }
  /** The i-th step of the present chord above a note. */
  private step(i: number, above: number): number {
    const pcs = this.engine.harmony();
    let m = above;
    for (let k = 0; ; m++) if (pcs.includes(((m % 12) + 12) % 12) && k++ >= i) return m;
  }
  /** seconds in a beat */
  private get beat(): number {
    const s = this.player.song;
    return s ? 60 / (s.bpm * this.player.tempo) : 0.5;
  }
  /** seconds to the next quarter of a beat */
  private get soon(): number {
    const m = this.player.now();
    if (!m) return 0;
    const q = m.phase * 4;
    return ((Math.ceil(q) - q) / 4) * this.beat;
  }
  /** How many times this has happened without a pause. */
  private run(name: string, pause = 1.2): number {
    const r = this.runs.get(name) ?? { n: 0, t: -9 };
    r.n = this.clock - r.t > pause ? 0 : r.n + 1;
    r.t = this.clock;
    this.runs.set(name, r);
    return r.n;
  }
  /** Steps of the chord one after another; the last of them also with a bell. */
  private chime(steps: readonly number[], o: { inst?: string; above?: number; every?: number; delay?: number; gain?: number } = {}): void {
    const { inst = 'kalimba', above = 67, every = this.beat / 4, delay = this.soon, gain = 0.5 } = o;
    steps.forEach((i, k) => {
      const m = this.step(i, above);
      this.note(inst, m, delay + k * every, 1.1, gain);
      if (k === steps.length - 1) this.note('glock', m + 12, delay + k * every, 1.2, gain * 0.4);
    });
  }
  /** Something is done: up the chord, a breath and up again. `more` = twice as long. */
  private fanfare(more: boolean, gain = 0.55): void {
    const e = clamp(this.beat / 2, 0.13, 0.22);
    const t = this.soon + 0.05;
    const line = more ? [0, 1, 2, 3, -1, 2, 3, 4, -1, 3, 4, 5, 6] : [0, 1, 2, 3, -1, 2, 3, 4];
    line.forEach((i, k) => {
      if (i < 0) return;
      const last = k === line.length - 1;
      const at = t + k * e;
      this.note('kalimba', this.step(i, 65), at, last ? 1.6 : 0.6, gain);
      this.note('celesta', this.step(i, 72), at, last ? 1.8 : 0.5, gain * 0.8);
      if (last || line[k + 1] === -1) {
        this.note('glock', this.step(i, 84), at, 1.8, gain * 0.55);
        this.note('harp', this.step(0, 48), at, 1.8, gain);
      }
    });
  }

  // ---------------------------------------------------------------- creatures

  /** Small ones squeak, big ones moo. */
  private speak({ x, n, k }: Voice, gain: number, delay = 0): void {
    const id = this.voices?.[k];
    if (id) this.engine.play(id, { gain, delay, pan: clamp(x * 0.6, -0.7, 0.7), rate: clamp((40 / Math.max(6, n)) ** 0.13, 0.72, 1.3), vary: 0.05, send: 0.3 });
  }
  /** Its colours answer on the instruments they play in the song. */
  private answer(who: readonly number[], x: number, up: readonly number[], delay: number, gain: number): void {
    const { playing } = this;
    who.slice(0, 3).forEach((c, i) => {
      const inst = playing?.channels[`c${c % 6}`]?.inst ?? 'kalimba';
      const low = inst === 'glock' ? 79 : inst === 'celesta' || inst === 'musicbox' ? 72 : inst === 'harp' || inst === 'pizz' ? 55 : 60;
      this.note(inst, this.step(up[i] ?? i, low), delay + (i * this.beat) / 4, 1.1, gain, 0.45, clamp(x * 0.5, -0.6, 0.6));
    });
  }

  // ---------------------------------------------------------------- everything else

  say(name: string, o: Detail = {}): void {
    if (name === 'none') return;
    const { engine } = this;
    const { x = 0, k = 0, n = 0, who = [] } = o;
    const pan = clamp(x * 0.6, -0.7, 0.7);
    for (const [id, p] of SAID[name] ?? []) engine.play(id, { ...p, pan });
    switch (name) {
      case 'go':
        return this.chime([0, 1, 2], { every: 0.06, delay: 0.05, gain: 0.34 });
      case 'splash':
        return engine.play('smoc', { gain: 0.72, pan, vary: 0.08, send: 0.2 });
      case 'poke':
        engine.play('kapka', { gain: 0.3, pan, rate: 0.8 });
        this.speak({ x, n, k, who }, 0.5, 0.03);
        return this.answer(who, x, [0, 2, 1], this.soon + this.beat / 4, 0.46);
      case 'kind': {
        // the bigger the book, the longer the bow
        engine.play('objev', { gain: 0.5 });
        this.speak({ x: 0, n: 40, k, who }, 0.42, 0.55);
        if (n === 32) engine.play('trpyt', { gain: 0.6, delay: 0.5 });
        return this.fanfare(n % 8 === 0, 0.44);
      }
      case 'kept':
        return this.chime([0, 2], { delay: 0.3, every: 0.1, gain: 0.4 });
      case 'dial':
        return engine.play('vroubek', { gain: 0.44, rate: 1 + 0.28 * k, vary: 0.02 });
      case 'watch':
        return this.chime([0, 2, 1, 3], { inst: 'celesta', above: 72, every: this.beat / 2, gain: 0.3 });
      case 'breed':
        return this.chime([1, 0, 2], { delay: 0.12, gain: 0.36 });
      case 'cross':
        this.chime([0, 2, 1, 3], { delay: 0.12, gain: 0.36 });
        return this.chime([2, 0, 3, 1], { inst: 'celesta', above: 74, delay: 0.12 + this.beat / 8, gain: 0.3 });
      case 'card': {
        engine.play('karta', { gain: 0.6, vary: 0.05 });
        // to like goes up, to run away goes down, not to care stays where it is
        const i = 1 + (n % 3);
        const t = 0.07;
        this.note('kalimba', this.step(i, 62), t, 0.7, 0.42);
        if (k) this.note('kalimba', this.step(i + (k > 0 ? 2 : -1), 62), t + 0.11, 0.9, 0.46);
        return;
      }
      case 'hint':
        return this.chime([1, 3], { inst: 'celesta', above: 72, every: 0.16, delay: 0.08, gain: 0.34 });
      case 'near':
        this.note('celesta', this.step(n + 1, 72), 0, 0.9, 0.4);
        return this.note('glock', this.step(n + 1, 84), 0, 0.9, 0.2);
      case 'solved':
        return this.fanfare(false);
      case 'star':
        engine.play('trpyt', { gain: 0.5, delay: 0.2 });
        return this.fanfare(true);
    }
    // the same button again and again climbs a little
    if (name === 'dice') this.note('kalimba', this.step(Math.min(6, this.run('dice', 3)), 65), 0.4, 0.9, 0.36);
  }
}
