/** The plate with thirty wells, every one of them is a puzzle. What is solved shines and lives the way it should. */
import { plural } from '../kit/cz';
import { h } from '../kit/dom';
import type { LookId } from '../render/looks';
import type { Drop } from '../stage';
import { PUZZLES, recipeOf } from '../world/puzzles';
import type { Bench } from './bench';
import type { Page } from './page';
import { knob, sign } from './parts';

export class PlatePage implements Page {
  readonly el: HTMLElement;
  readonly rush = 8;
  readonly light: LookId = 'temne';
  private readonly score = h('small');
  private readonly say = h('p', { class: 'plate__say', 'aria-hidden': 'true' });
  private readonly wells: { el: HTMLButtonElement; star: HTMLElement }[];

  constructor(private readonly o: Bench) {
    this.wells = PUZZLES.map((p, i) => {
      const star = h('span', { class: 'well__star' }, sign('star'));
      const el = h('button', { type: 'button', class: 'well', 'data-sound': 'slide', onclick: () => o.go('hlavolam', i) }, h('b', null, i + 1), star) as HTMLButtonElement;
      const tell = (): void => void (this.say.textContent = this.about(i));
      el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && tell());
      el.addEventListener('focus', () => o.ui.input === 'keys' && tell());
      el.setAttribute('aria-label', p.name);
      return { el, star };
    });
    this.el = h(
      'section',
      { class: 'page plates', 'aria-label': 'Hlavolamy' },
      h('div', { class: 'top' }, knob('back', 'Zpět', () => void o.ui.back(), { sound: 'back' }), h('h1', { class: 'top__title' }, 'Hlavolamy', this.score)),
      h('div', { class: 'wells' }, ...this.wells.map((w) => w.el)),
      this.say,
    );
    this.el.addEventListener('pointermove', (e) => o.stage.gaze(e.clientX, e.clientY));
    this.el.addEventListener('pointerleave', () => (o.stage.attention = null));
  }

  private about(i: number): string {
    const p = PUZZLES[i]!;
    const s = this.o.save.data.solved[p.id];
    return s ? `${p.name}. Vyřešeno na ${s.cards} ${plural(s.cards, 'kartu', 'karty', 'karet')}.` : p.name;
  }
  /** The first one that waits for somebody. */
  get next(): number {
    const { solved } = this.o.save.data;
    const i = PUZZLES.findIndex((p) => !solved[p.id]);
    return i < 0 ? 0 : i;
  }

  show(): void {
    const { solved } = this.o.save.data;
    const all = PUZZLES.filter((p) => solved[p.id]).length;
    const stars = PUZZLES.filter((p) => solved[p.id]?.star).length;
    this.score.replaceChildren(`${all} z ${PUZZLES.length}`, ...(stars ? [h('span', { class: 'top__stars' }, sign('star'), stars)] : []));
    const { next } = this;
    this.say.textContent = '';
    this.wells.forEach(({ el }, i) => {
      const s = solved[PUZZLES[i]!.id];
      el.classList.toggle('is-solved', !!s);
      el.classList.toggle('has-star', !!s?.star);
      el.classList.toggle('is-next', i === next && !s);
      el.toggleAttribute('data-focus', i === next);
      el.setAttribute('aria-label', `${i + 1}. ${this.about(i)}${s?.star ? ' S hvězdou.' : ''}`);
    });
  }

  drops(): Drop[] {
    const { solved } = this.o.save.data;
    const r = Math.min(2.9, Math.sqrt((this.o.stage.most * 0.92) / Math.max(1, PUZZLES.length) / 20.3 / Math.PI));
    return PUZZLES.map((p, i) => ({ recipe: recipeOf(solved[p.id]?.by ?? p.start, i + 5), colors: p.colors, a: r, b: r, round: 2 }));
  }
  arrange(): void {
    const { stage, save } = this.o;
    const { next } = this;
    this.wells.forEach(({ el }, i) => {
      if (!stage.drops[i]) return;
      const r = el.getBoundingClientRect();
      const s = stage.shape(i);
      const done = !!save.data.solved[PUZZLES[i]!.id];
      stage.view(i, { x: r.left + r.width / 2, y: r.top + r.height / 2, scale: (Math.min(r.width, r.height) * 0.43) / s.a, fade: done ? 1 : i === next ? 0.78 : 0.34 });
    });
  }
}
