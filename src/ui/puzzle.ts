/** One puzzle: a drop, a wish, and cards that say who likes whom. */
import { plural } from '../kit/cz';
import { h } from '../kit/dom';
import type { LookId } from '../render/looks';
import type { Drop } from '../stage';
import { areaOf } from '../world/drop';
import { buildsIn, nearness, tallyOf, type Goal } from '../world/goals';
import { BUILDS } from '../world/kinds';
import { distance, nearestWay, PUZZLE_AREA, PUZZLES, recipeOf, speciesOf, turned, type Puzzle, type Sign } from '../world/puzzles';
import { clamp, countsOf } from '../world/recipe';
import type { Body } from '../world/bodies';
import type { Bench } from './bench';
import { goalArt } from './goalart';
import type { Page } from './page';
import { colorNames, glass, knob, plate, replay, sign, type ColorName } from './parts';

/** seconds everything must stay as it was wished */
const HOLD = 3;
/** seconds of patience with the right cards: until a kind word, and until some advice */
const GOOD = 9;
const UNLUCKY = 30;
const ROUND = 3.6;
const RING = 2 * Math.PI * 45;

export class PuzzlePage implements Page {
  readonly el: HTMLElement;
  readonly light: LookId = 'temne';
  rush = 9;
  private i = 0;
  private p: Puzzle = PUZZLES[0]!;
  private cards = '';
  private names: ColorName[] = [];
  private ties: HTMLButtonElement[] = [];
  private totals: number[] = [];
  /** the hint was used, so there will be no star */
  private helped = false;
  private near = 0;
  private held = 0;
  private solved = false;
  private then = 0;
  /** 0 … 1, how much of the goal is there; the band follows it */
  get close(): number {
    return this.solved ? 1 : Math.min(1, this.near) * 0.6 + Math.min(1, this.held / HOLD) * 0.4;
  }

  private readonly title = h('b');
  private readonly number = h('small');
  private readonly art = h('span', { class: 'wish__art' });
  private readonly ask = h('p');
  /** all eight builds in a row, who is here lights up */
  private readonly crew = h('div', { class: 'wish__crew', 'aria-hidden': 'true' });
  private readonly ring: SVGCircleElement;
  private readonly full: SVGCircleElement;
  private readonly grid = h('div', { class: 'ties', role: 'group', 'aria-label': 'Kdo má koho rád' });
  private readonly say = h('p', { class: 'puzzle__say', 'aria-live': 'polite' });
  private readonly count = h('span', { class: 'puzzle__count' });
  private readonly result = h('div', { class: 'result', hidden: true });
  private readonly panel: HTMLElement;
  private readonly body: HTMLElement;
  private readonly reset: HTMLButtonElement;
  private readonly mixer: HTMLButtonElement;
  private readonly hint: HTMLButtonElement;
  /** how long the right cards have been lying here for nothing */
  private patience = 0;
  private readonly halo = h('i', { class: 'halo', hidden: true });

  constructor(private readonly o: Bench) {
    const ring = h('span', { class: 'wish__ring', html: `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45"/><circle class="near" cx="50" cy="50" r="45" stroke-dasharray="0 ${RING}"/><circle class="full" cx="50" cy="50" r="45" stroke-dasharray="0 ${RING}"/></svg>` });
    this.ring = ring.querySelector('.near')!;
    this.full = ring.querySelector('.full')!;
    this.reset = knob('undo', 'Vrátit karty na začátek', () => this.again(), { sound: 'back' });
    this.mixer = knob('shake', 'Zamíchat', () => this.shake(), { sound: 'none' });
    this.hint = knob('bulb', 'Poradit', () => this.advise(), { sound: 'none' });
    this.panel = h(
      'aside',
      { class: 'puzzle__panel' },
      h('div', { class: 'wish paper' }, h('span', { class: 'wish__pic' }, ring, this.art), h('div', { class: 'wish__text' }, this.ask), this.crew),
      (this.body = h('div', { class: 'puzzle__body' }, this.grid, h('div', { class: 'puzzle__foot' }, this.say, this.count), this.result)),
    );
    this.el = h(
      'section',
      { class: 'page puzzle', 'aria-label': 'Hlavolam' },
      h('div', { class: 'top' }, knob('back', 'Zpět na všechny hlavolamy', () => void o.ui.back(), { sound: 'out' }), h('h1', { class: 'top__title' }, this.title, this.number), h('span', { class: 'grow' }), this.reset, this.mixer, this.hint),
      this.halo,
      this.panel,
    );
  }

  /** A puzzle from its beginning; without a number the one that is here stays as it was. */
  open(i?: number): void {
    if (i === undefined) return;
    this.i = clamp(i, 0, PUZZLES.length - 1);
    this.p = PUZZLES[this.i]!;
    this.cards = this.p.start;
    this.helped = false;
    this.solved = false;
    this.calm();
    const { p } = this;
    this.names = colorNames(p.colors);
    this.title.textContent = p.name;
    this.number.textContent = `${this.i + 1} z ${PUZZLES.length}`;
    this.ask.textContent = p.ask;
    this.art.innerHTML = goalArt(p.goal, p.colors);
    this.crew.replaceChildren(...(p.goal.want === 'ark' ? BUILDS.map((b, build) => h('span', { title: b.name, html: goalArt({ want: 'kind', build, many: 1 }, p.colors) })) : []));
    this.result.hidden = true;
    this.body.style.minHeight = '';
    this.halo.hidden = true;
    this.el.classList.remove('is-solved');
    this.deal();
    this.say.textContent = this.i === 0 ? 'Karty se otáčejí ťuknutím.' : '';
    this.rush = 9;
  }
  private calm(): void {
    this.near = 0;
    this.held = 0;
    this.wait(0);
    this.draw();
  }
  /**
   * Even the right cards need a while, and sometimes the dots have bad luck. Somebody who leaves them alone gets to know
   * that it was worth it.
   */
  private wait(dt: number): void {
    const was = this.patience;
    const now = (this.patience = dt && this.near < 0.95 && this.p.ways.includes(this.cards) ? was + dt : 0);
    if (was < GOOD && now >= GOOD) this.say.textContent = 'Vypadá to nadějně. Ještě chvilku vydrž.';
    if (was < UNLUCKY && now >= UNLUCKY) {
      this.say.textContent = 'Karty jsou dobře. Zkus kapku zamíchat.';
      this.o.sound('hint');
    }
    this.mixer.classList.toggle('is-wanted', now >= UNLUCKY);
  }

  // ---------------------------------------------------------------- cards

  private deal(): void {
    const { p } = this;
    const S = speciesOf(p.start);
    this.grid.style.setProperty('--n', String(S));
    this.ties = [...this.cards].map((_, k) => {
      const [a, b] = [Math.floor(k / S), k % S];
      const fixed = p.fixed?.[k] === 'x';
      const el = h(
        'button',
        { type: 'button', class: `tie ${fixed ? 'is-fixed' : 'paper'}`, 'data-sound': 'none', disabled: fixed, onclick: () => this.turn(k) },
        h('i', { class: 'tie__who', style: `--c:${p.colors[a]}` }, h('b'), h('b')),
        h('span', { class: 'tie__sign' }, sign('heart', 'tie__heart'), h('i', { class: 'tie__lines' }), h('i', { class: 'tie__dots' })),
        h('i', { class: 'tie__whom', style: `--c:${p.colors[b]}` }),
        h('span', { class: 'tie__tip' }),
      ) as HTMLButtonElement;
      return el;
    });
    this.ties.find((t) => !t.disabled)?.setAttribute('data-focus', '');
    this.grid.replaceChildren(...this.ties);
    this.face();
  }
  private face(): void {
    this.ties.forEach((el, k) => {
      el.dataset.v = this.cards[k];
      el.classList.toggle('is-turned', this.cards[k] !== this.p.start[k]);
      el.setAttribute('aria-label', this.sentence(k, this.cards[k] as Sign));
    });
    const n = distance(this.cards, this.p.start);
    this.reset.disabled = !n || this.solved;
    this.count.replaceChildren(`Otočeno ${n}`, h('span', { class: this.helped || n > this.p.par ? 'is-off' : '', title: `Na hvězdu nejvýš ${this.p.par} ${plural(this.p.par, 'karta', 'karty', 'karet')}` }, sign('star'), ` do ${this.p.par}`));
  }

  /** "Červená utíká před modrou." */
  private sentence(k: number, v: Sign): string {
    const S = speciesOf(this.cards);
    const [a, b] = [Math.floor(k / S), k % S];
    const who = this.names[a]!.nom;
    const Who = who[0]!.toUpperCase() + who.slice(1);
    const whom = this.names[b]!;
    if (a === b) return v === '+' ? `${Who} drží pohromadě.` : v === '-' ? `${Who} utíká i sama před sebou.` : `${Who} si sama sebe nevšímá.`;
    return v === '+' ? `${Who} má ráda ${whom.acc}.` : v === '-' ? `${Who} utíká před ${whom.acc}.` : `${Who} si ${whom.gen} nevšímá.`;
  }

  private turn(k: number): void {
    if (this.solved || this.p.fixed?.[k] === 'x') return;
    this.put(k, turned(this.cards[k] as Sign));
  }
  private put(k: number, v: Sign): void {
    this.cards = this.cards.slice(0, k) + v + this.cards.slice(k + 1);
    this.o.sound('card', { k: v === '+' ? 1 : v === '-' ? -1 : 0, n: k });
    replay(this.ties[k]!, 'is-new');
    this.say.textContent = this.sentence(k, v);
    this.forgetHint();
    this.face();
    this.held = 0;
    this.wait(0);
    this.o.stage.change(0, recipeOf(this.cards));
  }
  private again(): void {
    this.cards = this.p.start;
    this.held = 0;
    this.wait(0);
    this.say.textContent = '';
    this.forgetHint();
    this.face();
    this.ties.forEach((t) => replay(t, 'is-new'));
    this.o.stage.change(0, recipeOf(this.cards));
  }
  private shake(): void {
    this.o.sound('shake');
    this.held = 0;
    this.wait(0);
    this.rush = 0;
    this.o.relay();
  }

  // ---------------------------------------------------------------- help

  private forgetHint(): void {
    for (const t of this.ties) t.classList.remove('is-hint');
  }
  /** Shows one card that has to be turned, and how. */
  private advise(): void {
    if (this.solved || !this.p.ways.length) return;
    const way = nearestWay(this.p, this.cards);
    const wrong = [...way].map((_, k) => k).filter((k) => way[k] !== this.cards[k]);
    this.forgetHint();
    if (!wrong.length) {
      this.say.textContent = 'Karty jsou dobře. Dej jim chvilku, nebo kapku zamíchej.';
      this.o.sound('hint');
      return;
    }
    const k = wrong[0]!;
    this.helped = true;
    this.o.sound('hint');
    const t = this.ties[k]!;
    t.dataset.tip = way[k];
    t.querySelector('.tie__tip')!.replaceChildren(way[k] === '+' ? sign('heart') : way[k] === '-' ? h('i', { class: 'tie__lines' }) : h('i', { class: 'tie__dots' }));
    t.classList.add('is-hint');
    this.say.textContent = `Zkus tohle: ${this.sentence(k, way[k] as Sign).replace(/^./, (c) => c.toLowerCase())}`;
    this.face();
  }

  // ---------------------------------------------------------------- under the lens

  private frame(): { x: number; y: number; w: number; h: number } {
    const { w, h: ht } = this.o.stage;
    const p = this.panel.getBoundingClientRect();
    const top = this.el.querySelector('.top')!.getBoundingClientRect().bottom + 6;
    // the cards stand next to the drop, or lie under it
    if (p.left > w * 0.4) return { x: 10, y: ht < 460 ? 8 : top, w: p.left - 22, h: ht - (ht < 460 ? 8 : top) - 12 };
    return { x: 8, y: top, w: w - 16, h: p.top - top - 8 };
  }
  private get wide(): number {
    const f = this.frame();
    return clamp(f.w / Math.max(1, f.h), 0.62, 1.7);
  }
  resized(): boolean {
    const { stage } = this.o;
    if (stage.drops.length !== 1) return false;
    const s = stage.shape(0);
    this.arrange();
    return Math.abs(this.wide / (s.a / s.b) - 1) < 0.08;
  }
  drops(): Drop[] {
    const { wide } = this;
    const b = Math.sqrt(PUZZLE_AREA / areaOf({ x: 0, y: 0, a: wide, b: 1, round: ROUND }));
    const recipe = recipeOf(this.cards, 7919 + Math.floor(Math.random() * 1e6));
    return [{ recipe, colors: this.p.colors, a: b * wide, b, round: ROUND }];
  }
  arrange(): void {
    const { stage } = this.o;
    if (!stage.drops.length) return;
    const f = this.frame();
    const s = stage.shape(0);
    const scale = Math.min(f.w / s.a, f.h / s.b) / 2;
    const [x, y] = [f.x + f.w / 2, f.y + f.h / 2];
    stage.view(0, { x, y, scale, fade: 1 });
    this.totals = countsOf(stage.drops[0]!.recipe.weights, Math.round(20.3 * PUZZLE_AREA));
    this.halo.style.cssText = `left:${x - s.a * scale}px;top:${y - s.b * scale}px;width:${2 * s.a * scale}px;height:${2 * s.b * scale}px`;
  }

  /** How close it is, and for how long. */
  seen(): void {
    const { stage } = this.o;
    const dt = clamp(stage.clock - this.then, 0, 0.5);
    this.then = stage.clock;
    if (stage.rushing || !this.totals.length || this.solved) return;
    const tally = tallyOf(stage.bodies as Body[], this.totals);
    const near = nearness(this.p.goal, tally);
    if (this.p.goal.want === 'ark') {
      const here = buildsIn(tally);
      [...this.crew.children].forEach((el, i) => el.classList.toggle('is-here', here.has(i)));
    }
    this.near += (near - this.near) * (near > this.near ? 0.5 : 0.25);
    // a creature may hide for a moment, that does not spoil everything
    const before = Math.floor(this.held);
    this.held = near >= 1 ? this.held + dt : Math.max(0, this.held - dt * 1.5);
    if (Math.floor(this.held) > before) this.o.sound('near', { n: Math.floor(this.held) });
    this.draw();
    this.wait(dt);
    if (this.held >= HOLD) this.win();
  }
  private draw(): void {
    this.ring.setAttribute('stroke-dasharray', `${(RING * Math.min(1, this.near)).toFixed(1)} ${RING}`);
    this.full.setAttribute('stroke-dasharray', `${(RING * Math.min(1, this.held / HOLD)).toFixed(1)} ${RING}`);
  }

  // ---------------------------------------------------------------- the end

  private win(): void {
    const { p, o } = this;
    this.solved = true;
    this.held = HOLD;
    this.draw();
    const cards = Math.max(1, distance(this.cards, p.start));
    const star = !this.helped && cards <= p.par;
    const was = o.save.data.solved[p.id];
    // a better way replaces the old one, a worse one does not
    if (!was || (star && !was.star) || (star === was.star && cards < was.cards)) o.save.update('solved', (v) => void (v[p.id] = { by: this.cards, cards, star }));
    o.sound(star ? 'star' : 'solved');
    this.forgetHint();
    this.face();
    this.halo.hidden = false;
    replay(this.halo, 'is-new');
    this.body.style.minHeight = `${this.body.offsetHeight}px`;
    this.el.classList.add('is-solved');
    const { solved } = o.save.data;
    const all = PUZZLES.filter((x) => solved[x.id]).length;
    const left = PUZZLES.map((_, k) => (this.i + 1 + k) % PUZZLES.length).find((k) => !solved[PUZZLES[k]!.id]);
    const on = `${cards} ${plural(cards, 'kartu', 'karty', 'karet')}`;
    const note = star ? (cards < p.par ? `Jen na ${on}. To ani my neuměli.` : `Na ${on}, líp to nejde.`) : this.helped ? 'S trochou pomoci. Bez rady by byla hvězda.' : `Na ${on}. Hvězda je za ${p.par}.`;
    this.result.replaceChildren(
      h('div', { class: `result__star ${star ? 'is-on' : ''}` }, sign('star')),
      h('b', null, p.done),
      h('p', null, note),
      h(
        'div',
        { class: 'result__go' },
        left === undefined ? plate(all === PUZZLES.length ? 'Hotovo všech třicet!' : 'Hlavolamy', () => o.go('hlavolamy')) : plate('Další hlavolam', () => o.go('hlavolam', left)),
        h('div', { class: 'result__more' }, glass('look', 'Prohlédnout', () => o.go('kapka', { slide: { name: p.name, recipe: recipeOf(this.cards), colors: p.colors } }), { sound: 'slide' }), glass('undo', 'Znovu', () => o.go('hlavolam', this.i), { sound: 'back' })),
      ),
    );
    this.result.hidden = false;
    replay(this.result, 'is-new');
    if (o.ui.input === 'keys') this.result.querySelector<HTMLElement>('[data-focus]')?.focus();
  }

  tap(x: number, y: number): void {
    this.o.stage.gaze(x, y);
    this.o.sound('splash', { x: (x / this.o.stage.w) * 2 - 1 });
  }
}
export type { Goal };
