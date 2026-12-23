/** Breeding: six drops, one of them is liked, the rest become its children. Two can be put together. */
import { h } from '../kit/dom';
import type { Drop } from '../stage';
import { kindOf, KINDS } from '../world/kinds';
import { decode, encode, packColors, unpackColors, type Slide } from '../world/link';
import { copy, cross, fixRecipe, mutate, randomMatrix, resize, type Recipe } from '../world/recipe';
import { dice, newSeed, type Rng } from '../world/rng';
import { PALETTES, WORLDS } from '../world/worlds';
import type { Bench, PageId } from './bench';
import type { Page } from './page';
import { knob, sign } from './parts';

interface Pup {
  recipe: Recipe;
  colors: readonly string[];
}
const MANY = 6;
/** how much more it is worth to be shown on the label, by build */
const WORTH = [0.1, 0.4, 0.9, 1.4, 0.9, 0.7, 1.8, 1.2];

export class BreedPage implements Page {
  readonly el: HTMLElement;
  /** where Zpět leads */
  from: PageId = 'titul';
  readonly rush = 9;
  private brood: Pup[] = [];
  private past: { brood: Pup[]; parents: number[] }[] = [];
  /** those that were liked; they live on */
  private parents: number[] = [];
  private wild = false;
  /** the parents are taken over with everything that lives in them */
  private alive = false;
  private readonly wells: { el: HTMLElement; well: HTMLElement; name: HTMLElement; tally: Map<number, number> }[];
  private readonly count = h('small');
  private readonly undo: HTMLButtonElement;
  private readonly how: HTMLButtonElement[];
  private drag: { i: number; x: number; y: number; over: number; k: number; on: boolean } | null = null;
  private quiet = 0;

  constructor(private readonly o: Bench) {
    this.undo = knob('undo', 'Předchozí generace', () => this.back(), { sound: 'back' });
    this.how = ['jemně', 'divoce'].map((t, i) => h('button', { type: 'button', role: 'radio', onclick: () => this.setWild(i === 1) }, t) as HTMLButtonElement);
    this.wells = Array.from({ length: MANY }, (_, i) => {
      const well = h('span', { class: 'slide__well' });
      const name = h('b');
      const open = h('button', { type: 'button', class: 'slide__open', 'aria-label': `Kapka ${i + 1}: chci od ní potomky`, 'data-sound': 'none', 'data-focus': i === 0, onclick: () => this.pick(i) }, well, h('span', { class: 'slide__label paper' }, name));
      const el = h('div', { class: 'slide slide--pup' }, open, h('button', { type: 'button', class: 'slide__look', 'aria-label': `Podívat se na kapku ${i + 1} zblízka`, title: 'Zblízka', 'data-sound': 'slide', onclick: () => this.look(i) }, sign('look')));
      open.addEventListener('pointerdown', (e) => this.grab(e, i));
      return { el, well, name, tally: new Map<number, number>() };
    });
    this.el = h(
      'section',
      { class: 'page boxes breed', 'aria-label': 'Šlechtění' },
      h('div', { class: 'top' }, knob('back', 'Zpět', () => void o.ui.back(), { sound: 'back' }), h('h1', { class: 'top__title' }, 'Šlechtění', this.count), h('span', { class: 'grow' }), this.undo, knob('dice', 'Úplně nové kapky', () => this.fresh(), { sound: 'dice' })),
      h('div', { class: 'breed__bar' }, h('p', null, 'Ťukni na tu, která se ti líbí. Dvě zkřížíš přetažením.'), h('div', { class: 'choice', role: 'radiogroup', 'aria-label': 'Jak moc se potomci liší' }, ...this.how)),
      h('div', { class: 'tray' }, ...this.wells.map((w) => w.el)),
    );
    this.setWild(false);
    this.el.addEventListener('pointermove', (e) => !this.drag && o.stage.gaze(e.clientX, e.clientY));
    this.el.addEventListener('pointerleave', () => (o.stage.attention = null));
  }

  private setWild(on: boolean): void {
    this.wild = on;
    this.how.forEach((b, i) => {
      b.classList.toggle('is-on', !!i === on);
      b.setAttribute('aria-checked', String(!!i === on));
    });
  }

  /** From a drop, from what was there last time, or from nothing. */
  show(from?: Slide): void {
    this.alive = false;
    this.drag = null;
    if (from) {
      this.past = [];
      this.parents = [0];
      this.brood = this.children([{ recipe: copy(from.recipe), colors: from.colors }]);
    } else if (!this.brood.length) {
      const saved = this.o.save.data.brood.flatMap((b): Pup[] => {
        const recipe = decode(b.code);
        return recipe ? [{ recipe, colors: unpackColors(b.colors) ?? PALETTES[0]! }] : [];
      });
      this.brood = saved.length === MANY ? saved : this.strangers();
    }
    this.paint();
  }

  private paint(): void {
    const { save } = this.o;
    this.undo.disabled = !this.past.length;
    this.count.textContent = this.past.length ? `${this.past.length + 1}. generace` : '';
    this.wells.forEach((w, i) => {
      w.tally.clear();
      w.name.textContent = '';
      w.el.classList.toggle('is-parent', this.parents.includes(i));
      w.el.classList.remove('is-target');
    });
    save.update('brood', () => this.brood.map((b) => ({ code: encode(b.recipe), colors: packColors(b.colors.slice(0, 8)) })));
  }

  // ---------------------------------------------------------------- generations

  /** Drops out of nowhere: mostly from crosses of the collection, that is where something lives. */
  private strangers(): Pup[] {
    const rng = dice(newSeed());
    const some = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;
    return Array.from({ length: MANY }, (_, i) => {
      const colors = shuffled(some(PALETTES), rng);
      if (i === 4) {
        const species = 3 + Math.floor(rng() * 3);
        return { recipe: fixRecipe({ species, matrix: randomMatrix(species, rng), weights: new Array(species).fill(1), seed: newSeed() }), colors };
      }
      return { recipe: mutate(cross(some(WORLDS).recipe, some(WORLDS).recipe, rng), rng, 0.35), colors };
    });
  }
  /** `k` = 0 … 1: the first ones stay close to the parent, the last one goes its own way. */
  private child(parents: readonly Pup[], k: number, rng: Rng): Pup {
    const force = this.wild ? 0.45 + 0.45 * k : 0.14 + 0.3 * k;
    const a = parents[0]!;
    const b = parents[1];
    let recipe = b ? mutate(rng() < 0.5 ? cross(a.recipe, b.recipe, rng) : cross(b.recipe, a.recipe, rng), rng, force * 0.5) : mutate(a.recipe, rng, force);
    if (rng() < (this.wild ? 0.2 : 0.05)) recipe = resize(recipe, Math.min(6, Math.max(2, recipe.species + (rng() < 0.6 ? 1 : -1))), rng);
    let colors = b && rng() < 0.5 ? b.colors : a.colors;
    if (rng() < (this.wild ? 0.3 : 0.08)) colors = shuffled(PALETTES[Math.floor(rng() * PALETTES.length)]!, rng);
    if (colors.length < recipe.species) colors = [...colors, ...PALETTES.flat().filter((c) => !colors.includes(c))].slice(0, 8);
    return { recipe, colors };
  }
  /** Parents keep their places, children take the rest. */
  private children(parents: readonly Pup[]): Pup[] {
    const rng = dice(newSeed());
    const steps = shuffled([0, 0.25, 0.5, 0.75, 1], rng);
    let [p, c] = [0, 0];
    return Array.from({ length: MANY }, (_, i) => (this.parents.includes(i) ? parents[p++]! : this.child(parents, steps[c++]!, rng)));
  }

  private pick(i: number): void {
    // a drag ends with a click too
    if (this.drag?.on) return;
    this.next([i]);
  }
  private next(parents: number[]): void {
    this.past.push({ brood: this.brood, parents: this.parents });
    if (this.past.length > 60) this.past.shift();
    const chosen = [...parents].sort((a, b) => a - b);
    this.parents = chosen;
    this.brood = this.children(chosen.map((i) => this.brood[i]!));
    this.alive = true;
    this.o.sound(parents.length > 1 ? 'cross' : 'breed');
    this.paint();
    this.o.relay();
  }
  private fresh(): void {
    this.past.push({ brood: this.brood, parents: this.parents });
    this.parents = [];
    this.alive = false;
    this.brood = this.strangers();
    this.paint();
    this.o.relay();
  }
  private back(): void {
    const was = this.past.pop();
    if (!was) return;
    this.brood = was.brood;
    this.parents = was.parents;
    this.alive = false;
    this.paint();
    this.o.relay();
  }
  private look(i: number): void {
    const { recipe, colors } = this.brood[i]!;
    this.o.go('kapka', { slide: { name: this.wells[i]!.name.textContent || 'Kříženec', recipe: copy(recipe), colors } });
  }

  // ---------------------------------------------------------------- two together

  private grab(e: PointerEvent, i: number): void {
    if (e.button) return;
    const from = [e.clientX, e.clientY] as const;
    const d: NonNullable<BreedPage['drag']> = { i, x: from[0], y: from[1], over: -1, k: 0, on: false };
    this.drag = d;
    const move = (p: PointerEvent): void => {
      if (p.pointerId !== e.pointerId) return;
      d.x = p.clientX;
      d.y = p.clientY;
      if (!d.on && Math.hypot(d.x - from[0], d.y - from[1]) > 12) {
        d.on = true;
        this.o.sound('lift');
        this.wells[i]!.el.classList.add('is-lifted');
      }
      if (!d.on) return;
      d.over = this.wells.findIndex((w, k) => {
        const r = w.el.getBoundingClientRect();
        return k !== i && d.x > r.left && d.x < r.right && d.y > r.top && d.y < r.bottom;
      });
      this.wells.forEach((w, k) => w.el.classList.toggle('is-target', k === d.over));
    };
    const up = (p: PointerEvent): void => {
      if (p.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      this.wells[i]!.el.classList.remove('is-lifted');
      if (!d.on) return void (this.drag = null);
      const over = p.type === 'pointerup' ? d.over : -1;
      // the click that follows must still see that this was a drag
      setTimeout(() => {
        this.drag = null;
        this.arrange();
        if (over >= 0) this.next([i, over]);
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  // ---------------------------------------------------------------- under the lens

  private rects(): DOMRect[] {
    return this.wells.map((w) => w.well.getBoundingClientRect());
  }
  drops(): Drop[] {
    const { stage } = this.o;
    const rects = this.rects();
    const area = rects.reduce((s, r) => s + r.width * r.height, 0) * 0.93;
    const scale = Math.min(31, Math.max(15, Math.sqrt((area * 20.3) / (stage.most * 0.64))));
    // the ones that were liked do not even notice that something has changed around them
    const kept = this.alive && stage.drops.length === MANY ? this.parents.map((i) => [i, stage.crowd(i)] as const) : [];
    this.alive = false;
    return this.brood.map(({ recipe, colors }, i) => {
      const crowd = kept.find(([k]) => k === i)?.[1];
      return { recipe, colors, a: rects[i]!.width / scale / 2, b: rects[i]!.height / scale / 2, round: 2.9, ...(crowd ? { crowd } : {}) };
    });
  }
  arrange(): void {
    const { stage } = this.o;
    const { drag } = this;
    this.rects().forEach((r, i) => {
      if (!stage.drops[i]) return;
      const s = stage.shape(i);
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2, scale: Math.min(r.width / s.a, r.height / s.b) / 2, fade: 1 };
      const k = drag?.on && drag.i === i ? drag.k : 0;
      stage.view(i, k ? { x: at.x + (drag!.x - at.x) * k, y: at.y + (drag!.y - at.y) * k, scale: at.scale * (1 - 0.42 * k), fade: 1 } : at);
    });
  }
  tick(dt: number): void {
    if (this.drag?.on) {
      this.drag.k = Math.min(1, this.drag.k + dt * 7);
      this.arrange();
    }
    this.quiet -= dt;
  }

  /** Who lives there: the most remarkable one gives the drop its name. */
  seen(): void {
    const { stage, save } = this.o;
    for (const w of this.wells) for (const [k, n] of w.tally) w.tally.set(k, n * 0.86);
    for (const b of stage.bodies) {
      const w = this.wells[b.dish];
      if (!w || b.n < 14 || b.age < 0.5) continue;
      const { id } = kindOf(b);
      w.tally.set(id, (w.tally.get(id) ?? 0) + 0.14);
    }
    if (this.quiet > 0 || stage.rushing) return;
    this.quiet = 0.8;
    for (const w of this.wells) {
      let best = 0;
      let who = -1;
      let news = false;
      for (const [k, n] of w.tally) {
        if (n < 0.45) continue;
        if (!save.has(k)) news = true;
        const score = Math.log1p(n) * (WORTH[k >> 2]! + (k & 3 ? 1.1 : 0));
        if (score > best) [best, who] = [score, k];
      }
      const text = who < 0 ? 'Samé tečky' : KINDS[who]!.name;
      if (w.name.textContent !== text) w.name.textContent = text;
      w.el.classList.toggle('has-news', news);
    }
  }
}

function shuffled<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
