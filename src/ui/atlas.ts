/** The atlas: eight builds times four natures, every caught creature alive on its place in the table. */
import { h } from '../kit/dom';
import { revived, type Specimen } from '../save';
import type { Drop } from '../stage';
import { HOMES } from '../world/homes';
import { BUILDS, KINDS, NATURES, type Kind } from '../world/kinds';
import { decode, unpackColors } from '../world/link';
import { PALETTES, worldOf, type World } from '../world/worlds';
import type { Bench } from './bench';
import { dateOf } from './boxes';
import type { Page } from './page';
import { glass, knob, num, plate } from './parts';

const CAROUSEL = 26;
/** drops where somebody of this kind lives, the best ones first */
export function homesOf(kind: number, many = 3): World[] {
  return Object.entries(HOMES)
    .flatMap(([id, list]) => list.filter(([k]) => k === kind).map(([, n]) => ({ id, n })))
    .sort((a, b) => b.n - a.n)
    .slice(0, many)
    .flatMap(({ id }) => worldOf(id) ?? []);
}

interface Cell {
  kind: Kind;
  el: HTMLButtonElement;
  well: HTMLElement;
}

export class AtlasPage implements Page {
  readonly el: HTMLElement;
  readonly light = 'rytina';
  /** where Zpět leads */
  from: 'titul' | 'kapka' = 'titul';
  private readonly cells: Cell[];
  private readonly count = h('span', { class: 'atlas__count' });
  private readonly big = h('div', { class: 'atlas__big' });
  private readonly text = h('article', { class: 'atlas__text' });
  /** kinds that are under the lens, in the order of the drops */
  private order: number[] = [];
  /** somebody has been taken out of the table: 0 = in its place, 1 = big */
  private out: { kind: number; k: number; open: boolean } | null = null;

  constructor(private readonly o: Bench) {
    this.cells = KINDS.map((kind) => {
      const well = h('span', { class: 'atlas__well' });
      const el = h('button', { type: 'button', class: 'atlas__cell', style: `--b:${kind.id >> 2};--n:${kind.id & 3}`, 'data-sound': 'page', 'data-focus': kind.id === 0, onclick: () => this.open(kind) }, well, h('b')) as HTMLButtonElement;
      return { kind, el, well };
    });
    this.el = h(
      'section',
      { class: 'page atlas', 'aria-label': 'Atlas' },
      h('div', { class: 'top' }, knob('back', 'Zpět', () => void o.ui.back(), { sound: 'back' }), h('h1', null, 'Atlas'), this.count),
      h(
        'div',
        { class: 'atlas__table' },
        ...BUILDS.map((b, i) => h('span', { class: 'atlas__build', style: `--b:${i}` }, b.name)),
        ...NATURES.map((n, i) => h('span', { class: 'atlas__nature', style: `--n:${i}` }, n.name)),
        ...this.cells.map((c) => c.el),
      ),
      h('div', { class: 'atlas__detail' }, this.big, this.text),
    );
    this.el.addEventListener('pointermove', (e) => o.stage.gaze(e.clientX, e.clientY));
    this.el.addEventListener('pointerleave', () => (o.stage.attention = null));
  }

  show(): void {
    const { save } = this.o;
    this.out = null;
    this.el.classList.remove('is-open');
    this.count.textContent = save.found === 32 ? 'všech 32 druhů' : `${save.found} z 32 druhů`;
    this.order = [];
    for (const { kind, el } of this.cells) {
      const have = save.has(kind.id);
      if (have) this.order.push(kind.id);
      el.classList.toggle('is-empty', !have);
      el.lastElementChild!.textContent = have ? kind.name : '';
      el.setAttribute('aria-label', have ? kind.name : `Zatím neznámý: ${kind.build.name.toLowerCase()}, ${kind.nature.name}`);
    }
  }

  back(): void {
    if (this.out?.open) this.close();
    else this.o.go(this.from);
  }

  // ---------------------------------------------------------------- one of them

  private open(kind: Kind): void {
    this.out = { kind: kind.id, k: 0, open: true };
    this.el.classList.add('is-open');
    const s = this.o.save.data.atlas[kind.id];
    this.big.classList.toggle('is-empty', !s);
    const facts = h('p', { class: 'atlas__facts' }, `${kind.build.name}, ${kind.nature.name}. ${kind.build.how}`);
    if (s) {
      this.text.replaceChildren(
        h('h2', null, kind.name),
        h('i', null, kind.latin),
        h('p', null, kind.note),
        facts,
        h('p', { class: 'atlas__facts' }, `${num(s.n)} teček z kapky ${s.from}${s.day ? `, ${dateOf(s.day)}` : ''}.`),
        plate('Vypustit do kapky', () => this.release(kind.id)),
      );
      return;
    }
    const rare = kind.id === CAROUSEL;
    this.text.replaceChildren(
      ...[
        h('h2', null, 'Zatím neznámý'),
        h('i', null, kind.latin),
        rare ? h('p', null, 'Sám se roztočí málokdy. Vezmi koblihu a zatoč s ní vírem.') : null,
        facts,
        h('p', { class: 'atlas__facts' }, 'Zkus ho hledat tady:'),
        h('div', { class: 'atlas__homes' }, ...homesOf(rare ? CAROUSEL - 2 : kind.id).map((w) => glass('look', w.name, () => this.visit(w), { sound: 'slide' }))),
      ].filter((x) => x !== null),
    );
  }
  private close(): void {
    if (this.out) this.out.open = false;
    this.el.classList.remove('is-open');
  }

  private visit(world: World): void {
    // the drop somebody came from is gone now
    this.from = 'titul';
    this.o.go('kapka', { world });
  }
  private release(kind: number): void {
    const s = this.o.save.data.atlas[kind]!;
    const recipe = decode(s.code)!;
    const world = Object.keys(HOMES).map(worldOf).find((w) => w?.name === s.from);
    this.from = 'titul';
    this.o.go('kapka', { slide: { name: s.from || KINDS[kind]!.name, recipe: { ...recipe, crowd: world?.recipe.crowd ?? 1 }, colors: colorsOf(s.colors) } });
  }

  // ---------------------------------------------------------------- under the lens

  drops(): Drop[] {
    return this.order.map((id) => pinned(this.o.save.data.atlas[id]!, id & 3));
  }
  arrange(): void {
    this.place();
  }
  private place(): void {
    const { stage } = this.o;
    const { out } = this;
    const e = out ? out.k * out.k * (3 - 2 * out.k) : 0;
    const to = this.big.getBoundingClientRect();
    this.order.forEach((id, i) => {
      if (!stage.drops[i]) return;
      const r = this.cells[id]!.well.getBoundingClientRect();
      const { a } = stage.shape(i);
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2, scale: r.width / a / 2.12, fade: 1 };
      if (out?.kind === id) {
        const big = { x: to.left + to.width / 2, y: to.top + to.height / 2, scale: to.width / a / 2.12 };
        stage.view(i, { x: at.x + (big.x - at.x) * e, y: at.y + (big.y - at.y) * e, scale: at.scale * (big.scale / at.scale) ** e, fade: 1 });
      } else stage.view(i, { ...at, fade: 1 - e });
    });
  }
  tick(dt: number): void {
    this.o.stage.sim.goalPower = 3;
    const { out } = this;
    if (!out) return;
    const was = out.k;
    out.k = Math.min(1, Math.max(0, out.k + (out.open ? dt : -dt) / 0.36));
    if (out.k !== was) this.place();
    if (!out.open && out.k === 0) this.out = null;
  }
}

/**
 * A caught creature keeps the shape it was photographed in, only its nature goes on: it breathes, swims in a circle,
 * turns or boils. Left to its likes it would fall apart, there is nobody around who held it together.
 */
function pinned(s: Specimen, nature: number): Drop {
  const recipe = decode(s.code)!;
  const crowd = revived(s);
  const goals = new Float32Array(crowd.n * 4);
  const [vx, vy, spin] = s.move ?? [0, 0, 0];
  const speed = Math.hypot(vx, vy);
  let r = s.far * 1.12 + 0.36;
  // how the places move: under 50 = turns around the middle, −100 − x = breathes, 100 + x = boils
  let how = -100.03;
  let [ox, oy] = [0, 0];
  if (nature === 1) {
    // beside the middle, so that it swims there the way it was heading
    const side = 0.45 * s.far + 0.45;
    const [hx, hy] = speed > 0.05 ? [vx / speed, vy / speed] : [1, 0];
    [ox, oy] = [hy * side, -hx * side];
    r = side + s.far + 0.3;
    how = Math.min(1.5, Math.max(0.55, speed / side));
  } else if (nature === 2) how = (spin < 0 ? -1 : 1) * Math.min(2.4, Math.max(0.7, Math.abs(spin)));
  else if (nature === 3) {
    r = s.far * 1.24 + 0.4;
    how = 100.07;
  }
  for (let i = 0; i < crowd.n; i++) {
    crowd.state[i * 4]! += ox;
    crowd.state[i * 4 + 1]! += oy;
    goals.set([crowd.state[i * 4]!, crowd.state[i * 4 + 1]!, 1, how], i * 4);
  }
  r = Math.max(1, r);
  return { recipe: { ...recipe, matrix: recipe.matrix.map(() => 0) }, colors: colorsOf(s.colors), a: r, b: r, round: 2, crowd, goals };
}

function colorsOf(packed: string): string[] {
  return [...(unpackColors(packed) ?? []), ...PALETTES[0]!].slice(0, 8);
}
