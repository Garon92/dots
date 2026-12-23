/** The microscope and what lies under it: drops, light, focus and the time that runs in them. */
import { prefersReducedMotion } from './kit/settings';
import { Eyes, type Attention } from './render/eyes';
import { Lens } from './render/lens';
import type { LookId } from './render/looks';
import { MAX_DISHES, Sim, WIDTH, type DishSpec, type Snapshot, type Touch } from './sim/sim';
import type { Body } from './world/bodies';
import { areaOf, dishOf, inside, pour, type Crowd, type Shape } from './world/drop';
import { Observer } from './world/observer';
import { countsOf, crowdOf, type Recipe } from './world/recipe';

/** one drop to be put under the lens */
export interface Drop {
  recipe: Recipe;
  colors: readonly string[];
  /** half sizes in reaches, 2 = ellipse … more = fuller corners */
  a: number;
  b: number;
  round?: number;
  /** how many dots; otherwise as many as the recipe wants */
  total?: number;
  /** dots that are ready, in places relative to the middle of the drop */
  crowd?: Crowd;
  /** where each of them would like to be: x, y from the middle, how much, and how that place moves (see Sim.setGoals) */
  goals?: Float32Array;
}
/** Where a drop is seen: the middle in CSS points and one reach in them. */
export interface View {
  x: number;
  y: number;
  scale: number;
  fade: number;
}

const CAP = 32768;
/** room between drops, reaches */
const GAP = 1.5;
/** size of a dot, reaches */
const DOT = 0.05;
/** steps in a second of the drop */
const HZ = 60;

/**
 * What the machine can take: points of the canvas in a CSS point, dots under the lens, how much bigger creatures get on a
 * small screen (there are few dots anyway, so fewer of them means bigger ones), and how many steps fit between two
 * pictures, normally and in a hurry.
 */
const LEVELS = [
  { px: 2, dots: 15000, grain: 1, steps: 10, hurry: 8 },
  { px: 1.5, dots: 10500, grain: 1.16, steps: 10, hurry: 5 },
  { px: 1.25, dots: 7500, grain: 1.36, steps: 5, hurry: 4 },
  { px: 1, dots: 5000, grain: 1.6, steps: 3, hurry: 3 },
  // the last resort is blurred, but it moves even where the processor draws instead of a graphics card
  { px: 0.5, dots: 3000, grain: 2, steps: 2, hurry: 2 },
] as const;
const LAST = LEVELS.length - 1;
/** slower than this many pictures a second is too slow */
const SMOOTH = 47;

type Rgb = [number, number, number];
const linear = (hex: string): Rgb => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as Rgb;

/** What draws the picture. Firefox says so itself, the others only when they are asked nicely. */
function cardOf(gl: WebGL2RenderingContext): string {
  const name = String(gl.getParameter(gl.RENDERER));
  const info = /webkit/i.test(name) ? gl.getExtension('WEBGL_debug_renderer_info') : null;
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : name;
}

/** Thrown when the browser cannot do it. */
export class NoLens extends Error {}

export class Stage {
  readonly gl: WebGL2RenderingContext;
  /** drawn by the processor: hardware acceleration is switched off, or there is no graphics card */
  readonly soft: boolean;
  readonly sim: Sim;
  readonly lens: Lens;
  readonly eyes: Eyes;
  /** creatures without eyes, for those who find them scary */
  set blind(on: boolean) {
    this.lens.eyes = on ? null : this.eyes;
  }
  private readonly observer: Observer;
  drops: Drop[] = [];
  private shapes: Shape[] = [];
  private views: View[] = [];
  private paints: Rgb[][] = [];
  bodies: readonly Body[] = [];
  /** id of the body of every dot in `last` */
  owner: Int32Array = new Int32Array(0);
  last: Snapshot = { state: new Float32Array(0), kind: new Uint8Array(0), n: 0 };
  /** size of the screen in CSS points */
  w = 0;
  h = 0;
  /** 0 = stands still */
  speed = 1;
  /** a sheet lies over it: everything waits */
  held = false;
  touches: Touch[] = [];
  attention: Attention | null = null;
  /** seconds in the drops */
  clock = 0;
  /** by the same clock: when `bodies` were where they say */
  seenAt = 0;
  /** seconds outside of them */
  time = 0;
  /** steps still to be made in a hurry */
  private hurry = 0;
  private part = 0;
  private focus: { t: number; change: (() => void) | null; done: () => void; short: boolean } | null = null;
  /** out of focus on purpose, CSS points */
  haze = 0;
  private dim = { v: 1, to: 1 };
  private raf = 0;
  private then = 0;
  private asked = 0;
  /** seconds of the life in the drop: when the last copy was asked for, and when the hurry ended */
  private copied = 0;
  private calm = 0;
  level = 0;
  private readonly pace = { n: 0, sum: 0, rest: 1.5, before: 0, from: 0, vain: 0, locked: false, told: false };
  /** seconds between two pictures when there is nothing to draw: a phone that saves its battery makes only thirty a second */
  private beat = 1 / 60;
  onFrame: (dt: number) => void = () => {};
  onSeen: () => void = () => {};
  onLevel: (level: number) => void = () => {};
  /** Even the lightest picture is too much for this machine. */
  onTired: () => void = () => {};

  constructor(readonly canvas: HTMLCanvasElement, level = 0) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new NoLens('no WebGL 2');
    const float = gl.getExtension('EXT_color_buffer_float');
    if (!float && !gl.getExtension('EXT_color_buffer_half_float')) throw new NoLens('cannot draw into 16-bit floats');
    this.gl = gl;
    this.soft = /swiftshader|llvmpipe|software|basic render/i.test(cardOf(gl));
    this.level = this.soft ? LAST : Math.min(LAST, Math.max(0, level));
    this.sim = new Sim(gl, CAP);
    this.lens = new Lens(gl);
    this.eyes = this.lens.eyes = new Eyes(gl);
    this.observer = new Observer((bodies, owner, s, at) => {
      this.bodies = bodies;
      this.owner = owner;
      this.last = s;
      this.seenAt = at;
      this.gone(s);
      // dots of a hurrying drop are long gone from the places in the copy, eyes would hang in the water
      if (this.hurry > 0 || at < this.calm) this.eyes.forget();
      else this.eyes.meet(bodies, owner, s, (d, k) => this.paints[d]?.[k] ?? [1, 1, 1], this.time);
      this.onSeen();
    });
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      // the card has forgotten everything; a fresh page is the honest way back
      setTimeout(() => location.reload(), 300);
    });
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  /** How many dots this machine should be asked to move. */
  get most(): number {
    return LEVELS[this.level]!.dots;
  }
  /** How much bigger creatures should be on a small screen. */
  get grain(): number {
    return LEVELS[this.level]!.grain;
  }
  private get px(): number {
    return Math.min(LEVELS[this.level]!.px, devicePixelRatio || 1);
  }

  onResize: () => void = () => {};
  private resize(): void {
    const box = this.canvas.getBoundingClientRect();
    const [w, h] = [Math.max(1, Math.round(box.width)), Math.max(1, Math.round(box.height))];
    const px = this.px;
    const [W, H] = [Math.round(w * px), Math.round(h * px)];
    if (this.canvas.width === W && this.canvas.height === H && this.w === w && this.h === h) return;
    this.w = w;
    this.h = h;
    this.canvas.width = W;
    this.canvas.height = H;
    this.lens.resize(W, H, px);
    this.views.forEach((_, i) => this.show(i));
    this.onResize();
  }

  // ---------------------------------------------------------------- what lies there

  /** Puts other drops under the lens. `rush` = seconds of their life that pass quickly at first. */
  fill(drops: readonly Drop[], rush = 0): void {
    const list = drops.slice(0, MAX_DISHES);
    this.drops = list;
    this.shapes = pack(list);
    const sim = this.sim;
    sim.forget();
    this.observer.forget();
    this.eyes.forget();
    this.bodies = [];
    const specs: DishSpec[] = list.map((d, i) => dishOf(d.recipe, this.shapes[i]!));
    const wanted = list.map((d, i) => d.crowd?.n ?? Math.round(d.total ?? crowdOf(d.recipe, areaOf(this.shapes[i]!))));
    const all = wanted.reduce((a, b) => a + b, 0);
    const k = Math.min(1, (CAP - WIDTH * 8) / Math.max(1, all));
    const state = new Float32Array(CAP * 4);
    const kind = new Uint8Array(CAP * 4).fill(255);
    let goals: Float32Array | null = null;
    let at = 0;
    list.forEach((d, i) => {
      const s = this.shapes[i]!;
      const c = d.crowd ? place(d.crowd, s, i) : pour(d.recipe, s, Math.round(wanted[i]! * k), i);
      const n = Math.min(c.n, CAP - at);
      state.set(c.state.subarray(0, n * 4), at * 4);
      kind.set(c.kind.subarray(0, n * 4), at * 4);
      if (d.goals) {
        goals ??= new Float32Array(CAP * 4);
        for (let j = 0; j < Math.min(n, d.goals.length / 4); j++) goals.set([d.goals[j * 4]! + s.x, d.goals[j * 4 + 1]! + s.y, d.goals[j * 4 + 2]!, d.goals[j * 4 + 3]!], (at + j) * 4);
      }
      at += n;
    });
    sim.write(0, state, kind);
    sim.setGoals(goals);
    this.used = at;
    this.room = Math.min(CAP, Math.max(at + 3000, Math.round(this.most * 1.25)));
    this.free = [];
    sim.count = at;
    sim.setDishes(specs);
    this.views = list.map(() => ({ x: 0, y: 0, scale: 1, fade: 0 }));
    this.paints = [];
    list.forEach((d, i) => this.paint(i, d.colors));
    this.hurry = rush * HZ;
    this.part = 0;
    this.clock = this.calm = 0;
    this.pace.rest = 1.5;
  }

  /** rows in use, how many there may be, and dots that were sucked away */
  private used = 0;
  private room = CAP;
  private free: number[] = [];
  private readonly filled = new Map<number, number>();

  /** One more dot. False when the drop is full. */
  add(dish: number, x: number, y: number, species: number): boolean {
    const s = this.shapes[dish];
    if (!s || !inside(s, x, y, 0.985)) return true;
    let i = this.free.pop();
    if (i === undefined) {
      if (this.used >= this.room) return false;
      i = this.used++;
      if (this.used > this.sim.count) this.sim.count = this.used;
    }
    this.filled.set(i, this.time);
    this.sim.place(i, x, y, 0, 0, species, dish);
    return true;
  }
  /** Places of dots that are gone; a copy is a while old, so those filled lately do not count. */
  private gone(s: Snapshot): void {
    for (const [i, t] of this.filled) if (this.time - t > 1.5) this.filled.delete(i);
    this.free = [];
    for (let i = 0; i < Math.min(s.n, this.used); i++) if (s.kind[i * 4]! > 7 && !this.filled.has(i)) this.free.push(i);
  }
  /** How many dots of every colour live in a drop. */
  census(dish: number): number[] {
    const n = new Array<number>(8).fill(0);
    const { kind } = this.last;
    for (let i = 0; i < this.last.n; i++) if (kind[i * 4]! < 8 && kind[i * 4 + 1] === dish) n[kind[i * 4]!]!++;
    return n;
  }

  /** Everybody in a drop right now, in places from its middle. */
  crowd(dish: number): Crowd {
    const { state, kind, n } = this.sim.now();
    const s = this.shapes[dish]!;
    const out: Crowd = { state: new Float32Array(n * 4), kind: new Uint8Array(n * 4), n: 0 };
    for (let i = 0; i < n; i++) {
      if (kind[i * 4]! > 7 || kind[i * 4 + 1] !== dish) continue;
      out.state.set([state[i * 4]! - s.x, state[i * 4 + 1]! - s.y, state[i * 4 + 2]!, state[i * 4 + 3]!], out.n * 4);
      out.kind.set(kind.subarray(i * 4, i * 4 + 4), out.n * 4);
      out.n++;
    }
    return { state: out.state.slice(0, out.n * 4), kind: out.kind.slice(0, out.n * 4), n: out.n };
  }

  /** The same drop by another recipe. Whoever is there stays; only as few dots as possible change their colour, come or go. */
  become(dish: number, recipe: Recipe): void {
    const old = this.drops[dish]?.recipe;
    if (!old) return;
    if (old.species !== recipe.species || old.crowd !== recipe.crowd || old.weights.some((w, i) => w !== recipe.weights[i])) this.mix(dish, recipe, recipe.crowd !== old.crowd);
    this.change(dish, recipe);
  }
  private mix(dish: number, recipe: Recipe, recount: boolean): void {
    const { sim } = this;
    const now = sim.now();
    const mine: number[] = [];
    const empty: number[] = [];
    for (let i = 0; i < Math.min(now.n, this.used); i++) {
      if (now.kind[i * 4]! > 7) empty.push(i);
      else if (now.kind[i * 4 + 1] === dish) mine.push(i);
    }
    const others = this.used - empty.length - mine.length;
    const s = this.shapes[dish]!;
    const total = recount ? Math.max(40, Math.min(this.room - others, Math.round(crowdOf(recipe, areaOf(s))))) : mine.length;
    const more = Math.max(0, total - mine.length - empty.length);
    const rows = Math.min(CAP, Math.ceil((this.used + more) / WIDTH) * WIDTH);
    const state = new Float32Array(rows * 4);
    const kind = new Uint8Array(rows * 4).fill(255);
    state.set(now.state.subarray(0, Math.min(now.n, rows) * 4));
    kind.set(now.kind.subarray(0, Math.min(now.n, rows) * 4));
    const want = countsOf(recipe.weights, total);
    const have = new Array<number>(8).fill(0);
    for (const i of mine) have[kind[i * 4]!]!++;
    const short = want.map((w, c) => w - have[c]!);
    // who has too many gives some away, evenly from everywhere
    const step = 7919 % Math.max(1, mine.length) || 1;
    for (let n = 0, at = 0; n < mine.length; n++, at = (at + step) % mine.length) {
      const i = mine[at]!;
      const c = kind[i * 4]!;
      if (c < recipe.species && short[c]! >= 0) continue;
      const to = short.findIndex((v) => v > 0);
      if (c < short.length) short[c]!++;
      if (to < 0) kind.fill(255, i * 4, i * 4 + 4);
      else {
        short[to]!--;
        kind[i * 4] = to;
      }
    }
    // and the rest rains in
    for (let c = 0; c < short.length; c++) {
      while (short[c]! > 0) {
        const i = empty.pop() ?? this.used++;
        if (i >= rows) break;
        short[c]!--;
        let [x, y] = [0, 0];
        do [x, y] = [s.x + (Math.random() * 2 - 1) * s.a, s.y + (Math.random() * 2 - 1) * s.b];
        while (!inside(s, x, y, 0.97));
        state.set([x, y, 0, 0], i * 4);
        kind.set([c, dish, Math.random() * 256, 0], i * 4);
        this.filled.set(i, this.time);
      }
    }
    this.used = Math.min(this.used, rows);
    this.free = [];
    sim.count = rows;
    sim.write(0, state, kind);
  }

  /** Other colours for a drop. */
  paint(i: number, colors: readonly string[]): void {
    const c = Array.from({ length: 8 }, (_, k) => linear(colors[k % colors.length]!));
    this.paints[i] = c;
    this.sim.setStyle(i, DOT, 1, c, [0, 1, 2, 3, 4, 5, 6, 7]);
  }
  /** Other likes or water, the dots stay where they are. The number of colours must stay the same or grow. */
  change(i: number, recipe: Recipe): void {
    const d = this.drops[i];
    const s = this.shapes[i];
    if (!d || !s) return;
    d.recipe = recipe;
    this.sim.setDish(i, dishOf(recipe, s));
  }
  shape(i: number): Shape {
    return this.shapes[i]!;
  }
  /** The edge of a drop: six waves [size, phase]. */
  wave(i: number, w: Float32Array): void {
    this.sim.setWaves(i, w);
  }

  /** The hurry of a fresh drop: let it pass more quickly for so many seconds of its life. */
  rush(seconds: number): void {
    this.hurry = seconds * HZ;
  }
  get rushing(): boolean {
    return this.hurry > 0;
  }

  // ---------------------------------------------------------------- where it is seen

  view(i: number, v: View): void {
    this.views[i] = v;
    this.show(i);
  }
  viewOf(i: number): View {
    return this.views[i]!;
  }
  private show(i: number): void {
    const v = this.views[i];
    if (!v || !this.drops[i]) return;
    const px = this.lens.px;
    this.sim.setView(i, v.x * px, this.lens.h - v.y * px, v.scale * px, v.fade);
  }
  /** From the screen into the plane of the dots. */
  toPlane(i: number, x: number, y: number): [number, number] {
    const v = this.views[i]!;
    const s = this.shapes[i]!;
    return [s.x + (x - v.x) / v.scale, s.y - (y - v.y) / v.scale];
  }
  toScreen(i: number, x: number, y: number): [number, number] {
    const v = this.views[i]!;
    const s = this.shapes[i]!;
    return [v.x + (x - s.x) * v.scale, v.y - (y - s.y) * v.scale];
  }

  // ---------------------------------------------------------------- light and focus

  get light(): LookId {
    return this.lens.look;
  }
  /** Another lamp: for a moment there is dark in between. */
  set light(id: LookId) {
    if (id === (this.next ?? this.lens.look)) return;
    if (!this.raf) {
      this.lens.look = id;
      return;
    }
    this.next = id;
    this.dim.to = 0;
  }
  private next: LookId | null = null;

  /** Turns the focus away, lets `change` happen there and comes back. */
  refocus(change: () => void, short = false): Promise<void> {
    if (this.focus) {
      // somebody was faster: the change that is waiting happens now
      this.focus.change?.();
      this.focus.done();
    }
    return new Promise((done) => {
      const t = this.focus ? Math.min(this.focus.t, 0.5) : 0;
      this.focus = { t, change, done, short };
    });
  }

  // ---------------------------------------------------------------- time

  /** How often this screen draws at all. Has to be asked before there is anything to draw. */
  rhythm(): Promise<void> {
    return new Promise((done) => {
      const at: number[] = [];
      const look = (t: number): void => {
        if (this.raf) return done();
        at.push(t);
        if (at.length < 12) return void requestAnimationFrame(look);
        const gaps = at.slice(1).map((v, i) => (v - at[i]!) / 1000).sort((a, b) => a - b);
        this.beat = Math.min(1 / 24, gaps[gaps.length >> 1]!);
        done();
      };
      requestAnimationFrame(look);
    });
  }

  start(): void {
    if (this.raf) return;
    this.then = performance.now();
    const loop = (t: number): void => {
      this.raf = requestAnimationFrame(loop);
      const dt = (t - this.then) / 1000;
      this.then = t;
      this.measure(dt);
      this.frame(Math.min(0.1, dt));
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  frame(dt: number): void {
    this.time += dt;
    this.blend(dt);
    this.onFrame(dt);
    const { sim, lens } = this;
    if (sim.poll()) sim.snapshot = this.observer.look(sim.snapshot, sim.plane, this.shapes.map((_, i) => sim.dish(i)?.dt ?? 0.55), this.copied);
    let steps = 0;
    if (!this.held && this.drops.length) {
      this.part += dt * HZ * this.speed;
      const can = LEVELS[this.level]!;
      steps = Math.min(Math.floor(this.part), can.steps);
      this.part -= Math.floor(this.part);
      if (this.hurry > 0 && this.speed > 0) {
        // as many as the machine can take, gently slower at the end
        const extra = Math.min(this.hurry, Math.ceil(Math.min(can.hurry, 1 + this.hurry / 60)));
        this.hurry -= extra;
        steps += extra;
        this.calm = this.clock + steps / HZ;
      }
      for (let i = 0; i < steps; i++) sim.step(this.touches);
      this.clock += steps / HZ;
    }
    const moving = !this.held && this.speed > 0;
    if (steps && !this.observer.busy && this.time - this.asked > (this.level ? 0.14 : 0.1)) {
      this.asked = this.time;
      if (sim.request()) this.copied = this.clock;
    }
    this.eyes.live(dt, this.time, this.attention);
    lens.time = this.time;
    this.glare = Math.max(0, this.glare - dt * (0.6 + this.glare * 3.4));
    lens.flash = this.glare;
    for (const job of this.jobs.splice(0)) job();
    lens.draw(sim, moving ? this.part : 0);
  }

  private blend(dt: number): void {
    const { focus, lens, dim } = this;
    let blur = 0;
    if (focus) {
      const calm = prefersReducedMotion();
      const [out, in_] = focus.short || calm ? [0.14, 0.24] : [0.26, 0.5];
      focus.t += dt / (focus.t < 1 ? out : in_);
      if (focus.t >= 1 && focus.change) {
        const { change } = focus;
        focus.change = null;
        change();
        // the first picture of new drops takes longer, the return must not be skipped because of it
        focus.t = 1;
        this.then = performance.now();
      }
      const k = focus.t < 1 ? focus.t : Math.max(0, 2 - focus.t);
      blur = calm ? 0 : k * k * (3 - 2 * k) * (focus.short ? 9 : 22);
      lens.dim = 1 - 0.85 * k * k * (calm ? 1.1 : 0.55);
      if (focus.t >= 2) {
        this.focus = null;
        lens.dim = 1;
        focus.done();
      }
    }
    lens.blur = Math.max(blur, this.haze);
    if (dim.v !== dim.to) {
      dim.v += Math.sign(dim.to - dim.v) * dt * 6;
      if (dim.to === 0 && dim.v <= 0) {
        dim.v = 0;
        dim.to = 1;
        if (this.next) lens.look = this.next;
        this.next = null;
      } else if (dim.to === 1 && dim.v >= 1) dim.v = 1;
    }
    lens.lamp = dim.v;
  }

  // ---------------------------------------------------------------- what the machine can take

  private measure(dt: number): void {
    const p = this.pace;
    // a tab that has just come back is not slow
    if (p.locked || document.hidden || dt > 2) return;
    if (this.focus || (p.rest > 0 && this.hurry <= 0)) {
      p.rest = Math.max(p.rest - dt, this.focus ? 0.6 : 0);
      p.n = p.sum = 0;
      return;
    }
    p.sum += dt;
    if (++p.n < 90 && (p.sum < 1.6 || p.n < 5)) return;
    const mean = p.sum / p.n;
    p.n = p.sum = 0;
    if (this.hurry > 0) {
      // a fresh drop is always more work; only a picture that has nearly stopped says something
      p.rest = 0.6;
      if (mean > 1 / 14 && this.level < LAST) this.setLevel(this.level + (mean > 1 / 6 ? 3 : 2));
      return;
    }
    if (p.before) {
      p.vain = mean < p.before * 0.88 ? 0 : p.vain + 1;
      p.before = 0;
      if (p.vain > 1) {
        // twice for nothing: the brake is somewhere else, so let it at least look nice
        p.locked = true;
        return this.setLevel(p.from);
      }
    }
    if (mean <= Math.max(1 / SMOOTH, this.beat * 1.3)) return;
    if (mean > 1 / 14 && this.level >= LAST - 1 && !p.told) {
      p.told = true;
      this.onTired();
    }
    // the blurred one is only for those who would not see it move at all
    if (this.level === LAST || (this.level === LAST - 1 && mean < 1 / 24)) return;
    if (!p.vain) p.from = this.level;
    p.before = mean;
    this.setLevel(this.level + (mean > 1 / 9 ? 3 : mean > 1 / 20 ? 2 : 1));
  }
  private setLevel(n: number): void {
    this.level = Math.min(LAST, Math.max(0, n));
    this.pace.rest = 1;
    this.w = 0;
    this.resize();
    this.onLevel(this.level);
  }

  // ---------------------------------------------------------------- photographs

  private readonly jobs: (() => void)[] = [];
  /** A creature, big and in the middle, in the light somebody asks for. Taken with the next picture, nobody sees it. */
  photo(b: Body, size: number, look: LookId, done: (c: HTMLCanvasElement) => void): void {
    this.jobs.push(() => {
      const { lens, sim, canvas } = this;
      const s = this.shapes[b.dish];
      if (!s) return;
      const room = Math.min(this.w, this.h) * 0.86;
      const reach = Math.max(1.1, b.far + 0.55);
      const scale = Math.min(room / (2 * reach), 150);
      const [px, half] = [lens.px, reach * scale];
      const was = { look: lens.look, blur: lens.blur, dim: lens.dim, lamp: lens.lamp, flash: lens.flash };
      Object.assign(lens, { look, blur: 0, dim: 1, lamp: 1, flash: 0 });
      this.views.forEach((_, i) => sim.setView(i, 0, 0, 1, 0));
      sim.setView(b.dish, (this.w / 2 - (b.x - s.x) * scale) * px, lens.h / 2 - (b.y - s.y) * scale * px, scale * px, 1);
      lens.draw(sim, 0);
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d')!.drawImage(canvas, canvas.width / 2 - half * px, canvas.height / 2 - half * px, half * 2 * px, half * 2 * px, 0, 0, size, size);
      Object.assign(lens, was);
      this.views.forEach((_, i) => this.show(i));
      done(c);
    });
  }
  /** What is seen right now. */
  picture(done: (c: HTMLCanvasElement) => void): void {
    this.jobs.push(() => {
      const { lens } = this;
      // the flash that goes with it belongs to the screen, not to the picture
      const was = { blur: lens.blur, dim: lens.dim, lamp: lens.lamp, flash: lens.flash };
      Object.assign(lens, { blur: 0, dim: 1, lamp: 1, flash: 0 });
      lens.draw(this.sim, 0);
      const c = document.createElement('canvas');
      c.width = this.canvas.width;
      c.height = this.canvas.height;
      c.getContext('2d')!.drawImage(this.canvas, 0, 0);
      Object.assign(lens, was);
      done(c);
    });
  }
  /** A flash of light. */
  flash(): void {
    this.glare = prefersReducedMotion() ? 0.3 : 0.85;
  }
  private glare = 0;

  /** Everybody in the drop under this point of the screen looks there. Says which drop it is. */
  gaze(x: number, y: number): number {
    this.attention = null;
    for (let i = 0; i < this.drops.length; i++) {
      if (!(this.views[i]!.fade > 0.5)) continue;
      const [px, py] = this.toPlane(i, x, y);
      if (!inside(this.shapes[i]!, px, py)) continue;
      this.attention = { x: px, y: py };
      return i;
    }
    return -1;
  }

  /** The dot nearest to a place, and whose it is. */
  bodyAt(x: number, y: number, reach = 0.45): Body | null {
    let best = reach * reach;
    let who = -1;
    const { state, kind, n } = this.last;
    for (let i = 0; i < n; i++) {
      if (kind[i * 4]! > 7) continue;
      const q = (state[i * 4]! - x) ** 2 + (state[i * 4 + 1]! - y) ** 2;
      if (q < best && (this.owner[i] ?? -1) >= 0) {
        best = q;
        who = this.owner[i]!;
      }
    }
    return this.bodies.find((b) => b.id === who) ?? null;
  }
}

/** Dots that are ready get their place in the plane. */
function place(c: Crowd, s: Shape, dish: number): Crowd {
  const state = c.state.slice();
  const kind = c.kind.slice();
  for (let i = 0; i < c.n; i++) {
    state[i * 4]! += s.x;
    state[i * 4 + 1]! += s.y;
    kind[i * 4 + 1] = dish;
  }
  return { state, kind, n: c.n };
}

/** Lays drops side by side in rows: the tall ones first, so that little of the plane stays empty. */
function pack(list: readonly Drop[]): Shape[] {
  const out: Shape[] = [];
  const order = list.map((_, i) => i).sort((p, q) => list[q]!.b - list[p]!.b);
  const area = list.reduce((s, d) => s + (2 * d.a + GAP) * (2 * d.b + GAP), 0);
  const wide = Math.max(Math.sqrt(area) * 1.25, ...list.map((d) => 2 * d.a));
  let [x, y, row] = [0, 0, 0];
  for (const i of order) {
    const d = list[i]!;
    if (x > 0 && x + 2 * d.a > wide) {
      x = 0;
      y -= row + GAP;
      row = 0;
    }
    row = Math.max(row, 2 * d.b);
    out[i] = { x: x + d.a, y: y - d.b, a: d.a, b: d.b, round: d.round ?? 2 };
    x += 2 * d.a + GAP;
  }
  if (list.length === 1) Object.assign(out[0]!, { x: 0, y: 0 });
  return out;
}
