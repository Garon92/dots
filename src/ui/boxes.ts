/** Boxes of slides. Under every glass there is a drop, and it lives. */
import { plural } from '../kit/cz';
import { h } from '../kit/dom';
import type { Drop } from '../stage';
import { slideOf, type Kept } from '../save';
import { HOMES } from '../world/homes';
import type { Slide } from '../world/link';
import { BOXES, type World } from '../world/worlds';
import type { Bench } from './bench';
import type { Page } from './page';
import { knob, sign } from './parts';

/** what can be opened: a world of the collection or somebody's own slide */
export type Opened = { world: World } | { mine: Kept } | { slide: Slide };
const PER = 6;

export class BoxesPage implements Page {
  readonly el: HTMLElement;
  readonly rush = 9;
  private readonly tabs: HTMLButtonElement[];
  private readonly strip: HTMLElement;
  private readonly from = h('p', { class: 'boxes__from' });
  private readonly tray = h('div', { class: 'tray' });
  private readonly pager = h('div', { class: 'boxes__pager' });
  /** 6 = the own one */
  box = 0;
  private leaf = 0;
  private slides: { drop: Slide; el: HTMLElement; well: HTMLElement }[] = [];
  /** the slide that is just being put under the lens */
  private dive: { i: number; t: number } | null = null;

  constructor(private readonly o: Bench) {
    this.tabs = [...BOXES.map((b) => b.name), 'Moje'].map((name, i) => h('button', { type: 'button', class: 'tab', role: 'tab', 'data-sound': 'page', onclick: () => this.pick(i) }, name) as HTMLButtonElement);
    this.strip = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Krabičky' }, ...this.tabs);
    this.el = h('section', { class: 'page boxes', 'aria-label': 'Krabičky se sklíčky' }, h('div', { class: 'top boxes__top' }, knob('back', 'Zpět', () => void o.ui.back(), { sound: 'back' }), this.strip), this.from, this.tray, this.pager);
    this.el.addEventListener('pointermove', (e) => this.watch(e.clientX, e.clientY));
    this.el.addEventListener('pointerleave', () => (o.stage.attention = null));
  }

  show(box = this.box): void {
    this.box = box;
    this.dive = null;
    this.fill();
  }

  private pick(i: number): void {
    if (i === this.box) return;
    this.box = i;
    this.leaf = 0;
    this.fill();
    this.o.relay();
  }

  private fill(): void {
    const { save } = this.o;
    this.tabs.forEach((t, i) => {
      t.setAttribute('aria-selected', String(i === this.box));
      t.classList.toggle('is-on', i === this.box);
    });
    this.tabs[this.box]!.scrollIntoView({ block: 'nearest', inline: 'center' });
    const mine = this.box === PER;
    const box = BOXES[this.box];
    const own = save.data.mine;
    const leaves = Math.max(1, Math.ceil(own.length / PER));
    this.leaf = Math.min(this.leaf, leaves - 1);
    this.from.textContent = mine ? (own.length ? `${own.length} ${plural(own.length, 'uložené sklíčko', 'uložená sklíčka', 'uložených sklíček')}` : '') : box!.from;
    this.slides = [];
    this.tray.replaceChildren();
    this.tray.classList.toggle('is-empty', mine && !own.length);
    if (mine && !own.length) {
      this.tray.append(h('div', { class: 'boxes__empty paper' }, h('b', null, 'Tady je zatím prázdno'), h('p', null, 'Když si v kapce zahraješ s recepty nebo vyšlechtíš něco pěkného, ulož si to. Najdeš to tady.')));
    } else if (mine) own.slice(this.leaf * PER, this.leaf * PER + PER).forEach((k) => this.slip(slideOf(k)!, { mine: k }, h('small', null, dateOf(k.day)), true));
    else
      for (const w of box!.worlds) {
        const homes = HOMES[w.id] ?? [];
        const have = homes.filter(([k]) => save.has(k)).length;
        this.slip({ name: w.name, recipe: w.recipe, colors: w.colors }, { world: w }, h('span', { class: 'pips', role: 'img', 'aria-label': `V atlasu ${have} z ${homes.length} zdejších druhů` }, ...homes.map(([k]) => h('i', { class: save.has(k) ? 'is-on' : '' }))));
      }
    this.pager.replaceChildren();
    if (mine && leaves > 1) for (let i = 0; i < leaves; i++) this.pager.append(h('button', { type: 'button', class: `pager__dot ${i === this.leaf ? 'is-on' : ''}`, 'aria-label': `Strana ${i + 1}`, 'data-sound': 'page', onclick: () => this.turn(i) }));
  }
  private turn(leaf: number): void {
    this.leaf = leaf;
    this.fill();
    this.o.relay();
  }

  private slip(drop: Slide, what: Opened, below: Node, own = false): void {
    const i = this.slides.length;
    const well = h('span', { class: 'slide__well' });
    const open = h('button', { type: 'button', class: 'slide__open', 'aria-label': `Podívat se na kapku ${drop.name}`, 'data-sound': 'slide', 'data-focus': i === 0, onclick: () => this.open(i, what) }, well, h('span', { class: 'slide__label paper' }, h('b', null, drop.name), below));
    const el = h('div', { class: 'slide' }, open);
    if (own && 'mine' in what) el.append(h('button', { type: 'button', class: 'slide__more', 'aria-label': `Přejmenovat nebo vyhodit ${drop.name}`, onclick: () => void this.edit(what.mine) }, sign('more')));
    this.slides.push({ drop, el, well });
    this.tray.append(el);
  }

  private open(i: number, what: Opened): void {
    this.dive = { i, t: 0 };
    this.slides.forEach((s, k) => s.el.classList.toggle('is-away', k !== i));
    this.o.go('kapka', what);
  }

  private async edit(k: Kept): Promise<void> {
    const { ui, save } = this.o;
    const input = h('input', { class: 'field', type: 'text', maxlength: 32, value: k.name, 'aria-label': 'Jméno kapky' }) as HTMLInputElement;
    const s = ui.sheet<'ok' | 'drop' | 'no'>({ title: 'Štítek', body: input, className: 'gk-sheet--small', dismiss: 'no', actions: [{ label: 'Vyhodit', value: 'drop', kind: 'danger' }, { label: 'Uložit', value: 'ok', kind: 'main' }] });
    input.addEventListener('keydown', (e) => e.key === 'Enter' && s.close('ok'));
    const answer = await s.closed;
    if (answer === 'no') return;
    if (answer === 'drop') {
      if (!(await ui.confirm({ title: `Vyhodit ${k.name}?`, text: 'Vrátit se to nedá.', yes: 'Vyhodit', danger: true }))) return;
      save.update('mine', (v) => v.filter((x) => x.id !== k.id));
    } else save.update('mine', (v) => v.map((x) => (x.id === k.id ? { ...x, name: input.value.trim().slice(0, 32) || x.name } : x)));
    this.fill();
    if (answer === 'drop') this.o.relay();
  }

  // ---------------------------------------------------------------- under the lens

  private rects(): DOMRect[] {
    return this.slides.map((s) => s.well.getBoundingClientRect());
  }
  drops(): Drop[] {
    const rects = this.rects();
    const area = rects.reduce((s, r) => s + r.width * r.height, 0) * 0.93;
    const { stage } = this.o;
    const scale = Math.min(31, Math.max(15, Math.sqrt((area * 20.3) / (stage.most * 0.64))));
    return this.slides.map(({ drop }, i) => ({ recipe: drop.recipe, colors: drop.colors, a: rects[i]!.width / scale / 2, b: rects[i]!.height / scale / 2, round: 2.9 }));
  }
  arrange(): void {
    const { stage } = this.o;
    this.rects().forEach((r, i) => {
      if (!stage.drops[i]) return;
      const s = stage.shape(i);
      stage.view(i, { x: r.left + r.width / 2, y: r.top + r.height / 2, scale: Math.min(r.width / s.a, r.height / s.b) / 2, fade: 1 });
    });
  }

  /** A slide is on its way under the lens: it grows and the others stay behind. */
  tick(dt: number): void {
    const { dive, o } = this;
    if (!dive) return;
    dive.t = Math.min(1, dive.t + dt / 0.3);
    const k = dive.t * dive.t;
    const { stage } = o;
    this.rects().forEach((r, i) => {
      if (!stage.drops[i]) return;
      const s = stage.shape(i);
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2, scale: Math.min(r.width / s.a, r.height / s.b) / 2, fade: 1 };
      if (i === dive.i) stage.view(i, { x: at.x + (stage.w / 2 - at.x) * k, y: at.y + (stage.h / 2 - at.y) * k, scale: at.scale * (1 + k * 1.5), fade: 1 });
      else stage.view(i, { ...at, fade: 1 - k });
    });
  }

  /** Everybody looks at the mouse. */
  private watch(x: number, y: number): void {
    const { stage } = this.o;
    stage.attention = null;
    stage.drops.forEach((_, i) => {
      const [px, py] = stage.toPlane(i, x, y);
      const s = stage.shape(i);
      if (Math.abs(px - s.x) < s.a && Math.abs(py - s.y) < s.b) stage.attention = { x: px, y: py };
    });
  }
}

const MONTHS = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
export function dateOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return y && m && d ? `${d}. ${MONTHS[m - 1]} ${y}` : '';
}
