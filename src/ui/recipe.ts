/** The recipe of a drop: one colour in the middle, the others on rays around it. Nearer = it likes them more. */
import { h } from '../kit/dom';
import { MAX_SPECIES } from '../sim/law';
import { clamp, copy, randomMatrix, resize, round2, type Recipe } from '../world/recipe';
import { dice, newSeed } from '../world/rng';
import type { Slide } from '../world/link';
import { PALETTES } from '../world/worlds';
import type { Bench } from './bench';
import { bead, colorNames, knob, replay, type ColorName } from './parts';

export interface RecipeHooks {
  changed(r: Recipe): void;
  recolor(colors: readonly string[]): void;
  /** the dice chose all the likes */
  thrown(): void;
  close(): void;
}

/** where love ends and where fear begins on a ray, percents of the dial */
const NEAR = 17.5;
const FAR = 45.5;
const rOf = (v: number): number => NEAR + ((1 - v) / 2) * (FAR - NEAR);
const vOf = (r: number): number => {
  const v = clamp(1 - ((r - NEAR) / (FAR - NEAR)) * 2, -1, 1);
  return Math.abs(v) < 0.07 ? 0 : round2(v);
};

/** One slider of the water: which number it turns and what it is called on the way. */
interface Dial {
  name: string;
  get: (r: Recipe) => number;
  set: (r: Recipe, v: number) => void;
  words: readonly (readonly [number, string])[];
}
const log = (lo: number, hi: number): { to: (v: number) => number; from: (k: number) => number } => ({ to: (v) => clamp(Math.log(v / lo) / Math.log(hi / lo), 0, 1), from: (k) => lo * (hi / lo) ** k });
const CROWD = log(0.35, 1.9);
const SLIDE = log(0.03, 0.5);
const POWER = log(6, 50);
const DIALS: readonly Dial[] = [
  { name: 'Tečky', get: (r) => CROWD.to(r.crowd), set: (r, v) => (r.crowd = round2(CROWD.from(v))), words: [[0.3, 'pusto'], [0.52, 'volno'], [0.72, 'tak akorát'], [0.88, 'plno'], [2, 'tlačenice']] },
  { name: 'Voda', get: (r) => 1 - SLIDE.to(1 - r.physics.friction), set: (r, v) => (r.physics.friction = round2(1 - SLIDE.from(1 - v))), words: [[0.14, 'med'], [0.34, 'olej'], [0.62, 'voda'], [0.84, 'limonáda'], [2, 'skoro vzduch']] },
  { name: 'Nálada', get: (r) => POWER.to(r.physics.force), set: (r, v) => (r.physics.force = Math.round(POWER.from(v))), words: [[0.2, 'lenost'], [0.44, 'klídek'], [0.72, 'pohoda'], [0.9, 'divočina'], [2, 'blázinec']] },
];

interface Step {
  recipe: Recipe;
  colors: readonly string[];
}

export class RecipePanel {
  readonly el: HTMLElement;
  open = false;
  private r: Recipe | null = null;
  private colors: readonly string[] = [];
  private names: ColorName[] = [];
  /** the colour in the middle */
  private sel = 0;
  private past: Step[] = [];
  /** as it was before somebody took hold of something */
  private held: Step | null = null;

  private readonly dial: HTMLElement;
  private readonly art = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private rays: SVGLineElement[] = [];
  private beads: HTMLButtonElement[] = [];
  private readonly heart = h('button', { type: 'button', class: 'dial__heart', 'data-sound': 'none', 'data-focus': true });
  private readonly flag = h('span', { class: 'dial__flag', 'aria-hidden': 'true' });
  private readonly say = h('p', { class: 'recipe__say' });
  private readonly tube = h('div', { class: 'tube', role: 'group', 'aria-label': 'Kolik je které barvy' });
  private readonly less: HTMLButtonElement;
  private readonly moreOf: HTMLButtonElement;
  private readonly undo: HTMLButtonElement;
  private readonly home: HTMLButtonElement;
  private readonly sliders: { d: Dial; input: HTMLInputElement; word: HTMLElement }[];
  private readonly tabs: HTMLButtonElement[];

  constructor(
    private readonly o: Bench,
    private readonly on: RecipeHooks,
  ) {
    this.art.setAttribute('viewBox', '0 0 100 100');
    this.art.setAttribute('aria-hidden', 'true');
    this.dial = h('div', { class: 'dial', role: 'group', 'aria-label': 'Kdo má koho rád' }, this.art, this.heart, this.flag);
    this.heart.addEventListener('click', () => this.pick((this.sel + 1) % this.r!.species));
    this.dial.addEventListener('pointerdown', (e) => this.grab(e));
    this.undo = knob('undo', 'O krok zpátky', () => this.back(), { cls: 'knob--s', sound: 'back' });
    this.home = h('button', { type: 'button', class: 'recipe__home', 'data-sound': 'back', onclick: () => this.original() }, 'Vrátit původní') as HTMLButtonElement;
    this.less = knob('minus', 'O barvu míň', () => this.count(-1), { cls: 'knob--s' });
    this.moreOf = knob('plus', 'O barvu víc', () => this.count(1), { cls: 'knob--s' });
    this.sliders = DIALS.map((d) => {
      const input = h('input', { type: 'range', class: 'gk-range', min: 0, max: 1, step: 0.01, 'aria-label': d.name }) as HTMLInputElement;
      const word = h('output');
      input.addEventListener('input', () => this.turn(d, Number(input.value)));
      input.addEventListener('change', () => this.commit());
      return { d, input, word };
    });
    this.tabs = ['Kdo s kým', 'Voda'].map((t, i) => h('button', { type: 'button', role: 'tab', 'data-sound': 'page', onclick: () => this.tab(i) }, t) as HTMLButtonElement);
    this.el = h(
      'aside',
      { class: 'recipe', 'aria-label': 'Recept' },
      h(
        'header',
        { class: 'recipe__head' },
        h('h2', null, 'Recept'),
        h('div', { class: 'recipe__tabs', role: 'tablist' }, ...this.tabs),
        h('span', { class: 'grow' }),
        this.undo,
        knob('dice', 'Náhodný recept', () => this.random(), { cls: 'knob--s', sound: 'dice' }),
        knob('paint', 'Jiné barvy', () => this.repaint(), { cls: 'knob--s', sound: 'tool' }),
        knob('close', 'Zavřít recept', () => on.close(), { cls: 'knob--s', sound: 'back' }),
      ),
      h('div', { class: 'recipe__likes' }, this.dial, h('div', { class: 'recipe__words' }, this.say, this.home)),
      h('div', { class: 'recipe__water' }, h('div', { class: 'recipe__mix' }, this.less, this.tube, this.moreOf), ...this.sliders.map(({ d, input, word }) => h('label', { class: 'recipe__dial' }, h('span', null, d.name), input, word))),
    );
    this.el.inert = true;
    this.tab(0);
  }

  private tab(i: number): void {
    this.el.dataset.tab = String(i);
    this.tabs.forEach((t, k) => t.setAttribute('aria-selected', String(k === i)));
  }

  load(s: Slide): void {
    this.r = copy(s.recipe);
    this.colors = s.colors;
    this.sel = 0;
    this.past = [];
    this.held = null;
    this.tab(0);
    this.build();
  }
  toggle(on: boolean): void {
    this.open = on;
    this.el.inert = !on;
    this.el.classList.toggle('is-on', on);
    this.flag.classList.remove('is-on');
  }
  /** Something has changed since the drop was opened. */
  get touched(): boolean {
    return this.past.length > 0;
  }

  // ---------------------------------------------------------------- drawing

  private build(): void {
    const r = this.r!;
    const S = r.species;
    this.names = colorNames(this.colors.slice(0, S));
    this.sel = Math.min(this.sel, S - 1);
    const ns = this.art.namespaceURI!;
    this.art.innerHTML = `<circle class="dial__rim" cx="50" cy="50" r="48.900"/><circle class="dial__ticks" cx="50" cy="50" r="47.900" pathLength="360"/><circle class="dial__far" cx="50" cy="50" r="${rOf(-1)}"/><circle class="dial__zero" cx="50" cy="50" r="${rOf(0)}" pathLength="120"/><circle class="dial__near" cx="50" cy="50" r="${rOf(1)}"/>`;
    this.rays = Array.from({ length: S }, () => {
      const l = document.createElementNS(ns, 'line') as SVGLineElement;
      this.art.append(l);
      return l;
    });
    for (const b of this.beads) b.remove();
    this.beads = Array.from({ length: S }, (_, i) => {
      const b = h('button', { type: 'button', class: 'dial__bead', role: 'slider', 'aria-valuemin': -1, 'aria-valuemax': 1, 'data-sound': 'none', 'data-i': i, onkeydown: (e: Event) => this.key(e as KeyboardEvent, i) }, bead(this.colors[i]!)) as HTMLButtonElement;
      this.dial.insertBefore(b, this.flag);
      return b;
    });
    this.dial.classList.toggle('is-many', S > 5);
    this.fillTube();
    for (const s of this.sliders) this.show(s);
    this.place();
    this.less.disabled = S <= 1;
    this.moreOf.disabled = S >= MAX_SPECIES;
    this.undo.disabled = this.home.hidden = !this.past.length;
  }

  private angle(i: number): number {
    return -Math.PI / 2 + (i * 2 * Math.PI) / this.r!.species;
  }
  private place(): void {
    const r = this.r!;
    const S = r.species;
    this.heart.replaceChildren(bead(this.colors[this.sel]!));
    this.heart.setAttribute('aria-label', `Uprostřed je ${this.names[this.sel]!.nom}. Ukázat další barvu`);
    for (let i = 0; i < S; i++) {
      const v = r.matrix[this.sel * S + i]!;
      const [x, y, a] = [Math.cos(this.angle(i)), Math.sin(this.angle(i)), rOf(v)];
      const b = this.beads[i]!;
      b.style.left = `${50 + x * a}%`;
      b.style.top = `${50 + y * a}%`;
      b.setAttribute('aria-valuenow', String(v));
      b.setAttribute('aria-label', `${this.names[this.sel]!.nom} a ${i === this.sel ? 'ona sama' : this.names[i]!.nom}`);
      b.setAttribute('aria-valuetext', word(v));
      const l = this.rays[i]!;
      for (const [k, q] of [['x1', 50 + x * 9.5], ['y1', 50 + y * 9.5], ['x2', 50 + x * (a - 5)], ['y2', 50 + y * (a - 5)]] as const) l.setAttribute(k, q.toFixed(2));
      l.setAttribute('class', v === 0 ? 'ray' : v > 0 ? 'ray ray--likes' : 'ray ray--flees');
      l.style.cssText = `--c:${this.colors[i]};--v:${Math.abs(v)};`;
    }
    this.say.replaceChildren(...this.sentence());
  }

  /** "Červená miluje modrou, vyhýbá se žluté a zelené si nevšímá." */
  private sentence(): (Node | string)[] {
    const r = this.r!;
    const S = r.species;
    const groups: { is: (v: number) => boolean; verb: string; case: 'acc' | 'gen'; self: string }[] = [
      { is: (v) => v >= 0.65, verb: 'miluje', case: 'acc', self: 'sebe' },
      { is: (v) => v > 0 && v < 0.65, verb: 'má ráda', case: 'acc', self: 'sebe' },
      { is: (v) => v < 0 && v > -0.65, verb: 'vyhýbá se', case: 'gen', self: 'sobě' },
      { is: (v) => v <= -0.65, verb: 'prchá před', case: 'acc', self: 'sebou' },
      { is: (v) => v === 0, verb: 'nevšímá si', case: 'gen', self: 'sebe' },
    ];
    const parts: (Node | string)[][] = [];
    for (const g of groups) {
      const who = Array.from({ length: S }, (_, i) => i).filter((i) => g.is(r.matrix[this.sel * S + i]!));
      if (!who.length) continue;
      const list: (Node | string)[] = [`${g.verb} `];
      who.forEach((i, k) => {
        if (k) list.push(k === who.length - 1 ? ' a ' : ', ');
        list.push(this.word(i, i === this.sel ? g.self : this.names[i]![g.case]));
      });
      parts.push(list);
    }
    const out: (Node | string)[] = [this.word(this.sel, cap(this.names[this.sel]!.nom)), ' '];
    parts.forEach((p, k) => {
      if (k) out.push(k === parts.length - 1 ? ' a ' : ', ');
      out.push(...p);
    });
    return [...out, '.'];
  }
  private word(i: number, text: string): HTMLElement {
    return h('span', { class: 'hue', style: `--c:${this.colors[i]}` }, text);
  }

  // ---------------------------------------------------------------- likes

  private pick(i: number): void {
    if (i === this.sel) return replay(this.heart, 'is-hit');
    this.sel = i;
    this.o.sound('tool');
    this.place();
    replay(this.heart, 'is-hit');
  }

  /** Takes a bead, or the ray that is the nearest one to the finger. */
  private grab(e: PointerEvent): void {
    if (!this.r || (e.target as Element).closest('.dial__heart')) return;
    const box = this.dial.getBoundingClientRect();
    const S = this.r.species;
    const at = (p: PointerEvent): [number, number] => [((p.clientX - box.left) / box.width) * 100 - 50, ((p.clientY - box.top) / box.height) * 100 - 50];
    const [x0, y0] = at(e);
    const on = (e.target as Element).closest<HTMLElement>('.dial__bead');
    let i = on ? Number(on.dataset.i) : 0;
    if (!on) {
      if (Math.hypot(x0, y0) > 50 || Math.hypot(x0, y0) < 11) return;
      const q = (k: number): number => Math.cos(this.angle(k)) * x0 + Math.sin(this.angle(k)) * y0;
      for (let k = 1; k < S; k++) if (q(k) > q(i)) i = k;
    }
    e.preventDefault();
    const [cx, cy] = [Math.cos(this.angle(i)), Math.sin(this.angle(i))];
    // the bead must not jump under the finger
    const slip = on ? rOf(this.r.matrix[this.sel * S + i]!) - (x0 * cx + y0 * cy) : 0;
    let moved = !on;
    const move = (p: PointerEvent): void => {
      const [x, y] = at(p);
      if (!moved && Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < 5) return;
      moved = true;
      this.feel(i, vOf(x * cx + y * cy + slip));
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      this.dial.classList.remove('is-held');
      this.flag.classList.remove('is-on');
      if (moved) this.commit();
      else this.pick(i);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    this.dial.classList.add('is-held');
    if (!on) move(e);
  }

  private feel(i: number, v: number): void {
    const r = this.r!;
    const at = this.sel * r.species + i;
    const was = r.matrix[at]!;
    this.hold();
    if (v !== was) {
      r.matrix[at] = v;
      if (Math.round(v * 10) !== Math.round(was * 10)) this.o.sound('dial', { k: v });
      this.place();
      this.on.changed(copy(r));
    }
    this.flag.textContent = word(v);
    const b = this.beads[i]!;
    this.flag.style.left = b.style.left;
    this.flag.style.top = b.style.top;
    this.flag.classList.add('is-on');
  }
  private key(e: KeyboardEvent, i: number): void {
    const by = { ArrowUp: 0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowLeft: -0.1 }[e.key];
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.pick(i);
    } else if (by) {
      e.preventDefault();
      e.stopPropagation();
      this.feel(i, round2(clamp(this.r!.matrix[this.sel * this.r!.species + i]! + by, -1, 1)));
      this.commit();
      // the beads are new ones
      this.beads[i]!.focus({ preventScroll: true });
    }
  }

  // ---------------------------------------------------------------- how many of each

  private fillTube(): void {
    const { weights, species: S } = this.r!;
    const sum = weights.reduce((a, b) => a + b, 0);
    this.tube.replaceChildren(...weights.map((w, i) => h('i', { style: `--c:${this.colors[i]};flex-grow:${w}` })));
    let at = 0;
    for (let i = 0; i < S - 1; i++) {
      at += weights[i]! / sum;
      const grip = h('button', { type: 'button', class: 'tube__grip', role: 'slider', style: `left:${at * 100}%`, 'aria-label': `Poměr: ${this.names[i]!.nom} a ${this.names[i + 1]!.nom}`, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(at * 100), 'data-sound': 'none' });
      grip.addEventListener('pointerdown', (e) => this.pull(e, i));
      grip.addEventListener('keydown', (e) => {
        const by = { ArrowRight: 0.03, ArrowUp: 0.03, ArrowLeft: -0.03, ArrowDown: -0.03 }[e.key];
        if (!by) return;
        e.preventDefault();
        e.stopPropagation();
        this.pour(i, by * sum);
        this.commit();
        (this.tube.querySelectorAll('.tube__grip')[i] as HTMLElement | undefined)?.focus();
      });
      this.tube.append(grip);
    }
  }
  /** The border between two colours moves. */
  private pour(i: number, by: number): void {
    const { weights } = this.r!;
    const sum = weights.reduce((a, b) => a + b, 0);
    const [a, b] = [weights[i]!, weights[i + 1]!];
    const least = Math.min(sum * 0.02, a, b);
    const d = clamp(by, least - a, b - least);
    this.hold();
    weights[i] = round2(a + d);
    weights[i + 1] = round2(b - d);
  }
  private pull(e: PointerEvent, i: number): void {
    e.preventDefault();
    const { width } = this.tube.getBoundingClientRect();
    let x = e.clientX;
    let last = 0;
    const sum = this.r!.weights.reduce((a, b) => a + b, 0);
    const grip = e.currentTarget as HTMLElement;
    grip.setPointerCapture(e.pointerId);
    const move = (p: PointerEvent): void => {
      const before = this.r!.weights[i]!;
      this.pour(i, ((p.clientX - x) / width) * sum);
      x += ((this.r!.weights[i]! - before) / sum) * width;
      [...this.tube.querySelectorAll('i')].forEach((el, k) => (el.style.flexGrow = String(this.r!.weights[k])));
      grip.style.left = `${(this.r!.weights.slice(0, i + 1).reduce((a, b) => a + b, 0) / sum) * 100}%`;
      if (p.timeStamp - last > 130) {
        last = p.timeStamp;
        this.on.changed(copy(this.r!));
      }
    };
    const up = (): void => {
      grip.removeEventListener('pointermove', move);
      this.on.changed(copy(this.r!));
      this.commit();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up, { once: true });
    grip.addEventListener('pointercancel', up, { once: true });
  }

  private count(by: number): void {
    const r = this.r!;
    const n = clamp(r.species + by, 1, MAX_SPECIES);
    if (n === r.species) return;
    this.hold();
    this.r = resize(r, n, dice(newSeed()));
    if (this.colors.length < n) this.colors = [...this.colors, ...PALETTES.flat().filter((c) => !this.colors.includes(c))].slice(0, MAX_SPECIES);
    if (by > 0) this.sel = n - 1;
    this.on.recolor(this.colors);
    this.on.changed(copy(this.r));
    this.commit();
  }

  // ---------------------------------------------------------------- water

  private show(s: { d: Dial; input: HTMLInputElement; word: HTMLElement }): void {
    const v = s.d.get(this.r!);
    s.input.value = String(v);
    s.input.style.setProperty('--v', `${v * 100}%`);
    s.word.textContent = s.d.words.find(([to]) => v < to)![1];
  }
  private last = 0;
  private turn(d: Dial, v: number): void {
    this.hold();
    d.set(this.r!, v);
    const s = this.sliders.find((x) => x.d === d)!;
    s.input.style.setProperty('--v', `${v * 100}%`);
    const text = d.words.find(([to]) => v < to)![1];
    if (text !== s.word.textContent) {
      s.word.textContent = text;
      this.o.sound('dial', { k: v * 2 - 1 });
    }
    const now = performance.now();
    if (now - this.last < 90) return;
    this.last = now;
    this.on.changed(copy(this.r!));
  }

  // ---------------------------------------------------------------- back and forth

  /** Remembers how it was, once for every movement of a hand. */
  private hold(): void {
    this.held ??= { recipe: copy(this.r!), colors: this.colors };
  }
  private commit(): void {
    if (!this.held) return;
    this.past.push(this.held);
    if (this.past.length > 120) this.past.splice(1, 1);
    this.held = null;
    this.on.changed(copy(this.r!));
    this.build();
  }
  private to(s: Step): void {
    this.r = copy(s.recipe);
    this.colors = s.colors;
    this.held = null;
    this.on.recolor(this.colors);
    this.on.changed(copy(this.r));
    this.build();
  }
  private back(): void {
    const s = this.past.pop();
    if (s) this.to(s);
  }
  private original(): void {
    const s = this.past[0];
    this.past = [];
    if (s) this.to(s);
  }
  private random(): void {
    this.hold();
    this.r!.matrix = randomMatrix(this.r!.species, dice(newSeed()));
    this.commit();
    this.on.thrown();
  }
  private repaint(): void {
    this.hold();
    const S = this.r!.species;
    const now = PALETTES.findIndex((p) => p.slice(0, S).join() === this.colors.slice(0, S).join());
    this.colors = PALETTES[(now + 1) % PALETTES.length]!;
    this.on.recolor(this.colors);
    this.commit();
  }
}

const word = (v: number): string => (v >= 0.65 ? 'miluje' : v > 0 ? 'má ráda' : v === 0 ? 'nic' : v > -0.65 ? 'vyhýbá se' : 'prchá');
const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
