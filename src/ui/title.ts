/** The cover: the name is alive, the rest are buttons. */
import { h } from '../kit/dom';
import type { GameUi } from '../kit/game/ui';
import type { Drop, Stage } from '../stage';
import { dice } from '../world/rng';
import { inside, type Crowd } from '../world/drop';
import { fixRecipe } from '../world/recipe';
import { worldOf } from '../world/worlds';
import type { Page } from './page';
import { glass, knob, plate } from './parts';

export interface TitleHooks {
  look: () => void;
  breed: () => void;
  puzzles: () => void;
  atlas: () => void;
  settings: () => void;
}

const NAME = 'DOTS';
const COLORS = ['#ff7f62', '#ffcf5a', '#54d9bd', '#b49bff', '#3f8fb8', '#2f7f8f', '#6aa9c9', '#3c6f9f'];
/** how far apart the dots of a letter would like to stand, reaches */
const STEP = 0.168;

/** Points inside of the letters: x, y (middle = 0, y goes up), number of the letter. The name is `width` reaches wide. */
function letters(width: number): { x: number; y: number; k: number }[] {
  const H = 160;
  const c = document.createElement('canvas');
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const font = `800 ${H}px "Jost Variable", Jost, "Trebuchet MS", sans-serif`;
  g.font = font;
  const gap = H * 0.075;
  const wide = [...NAME].map((l) => g.measureText(l).width);
  const all = wide.reduce((a, b) => a + b, 0) + gap * (NAME.length - 1);
  c.width = Math.ceil(all);
  c.height = Math.ceil(H * 1.1);
  g.font = font;
  g.textBaseline = 'alphabetic';
  const out: { x: number; y: number; k: number }[] = [];
  const unit = width / all;
  let left = 0;
  [...NAME].forEach((l, k) => {
    g.clearRect(0, 0, c.width, c.height);
    g.fillText(l, left, H * 0.88);
    left += wide[k]! + gap;
    const { data } = g.getImageData(0, 0, c.width, c.height);
    const s = STEP / unit;
    for (let r = 0, y = s / 2; y < c.height; y += s * 0.866, r++) {
      for (let x = (r % 2) * s * 0.5 + s / 4; x < c.width; x += s) {
        if (data[(Math.floor(y) * c.width + Math.floor(x)) * 4 + 3]! > 128) out.push({ x: (x - all / 2) * unit, y: (H * 0.53 - y) * unit, k });
      }
    }
  });
  return out;
}

export class TitlePage implements Page {
  readonly el: HTMLElement;
  private readonly found = h('small');
  private power = 0;
  /** the middle of the name on the screen */
  private at = { x: 0, y: 0, scale: 30 };

  constructor(
    ui: GameUi,
    private readonly stage: Stage,
    o: TitleHooks,
  ) {
    this.el = h(
      'section',
      { class: 'page title', 'aria-label': 'Dots' },
      h('h1', { class: 'sr' }, 'Dots'),
      h('div', { class: 'top' }, ui.homeLink(), h('span', { class: 'grow' }), knob('gear', 'Nastavení', o.settings, { sound: 'open' })),
      h(
        'nav',
        { class: 'title__menu' },
        h('p', { class: 'title__motto' }, 'Život v kapce vody'),
        plate('Podívat se', o.look),
        h(
          'div',
          { class: 'title__ways' },
          glass('breed', h('span', null, 'Šlechtění'), o.breed, { sound: 'open' }),
          glass('puzzle', h('span', null, 'Hlavolamy'), o.puzzles, { sound: 'open' }),
          glass('atlas', h('span', null, 'Atlas ', this.found), o.atlas, { sound: 'open' }),
        ),
      ),
    );
  }

  show(found: number): void {
    this.found.textContent = `${found}/32`;
  }

  drops(): Drop[] {
    const { w, h: ht } = this.stage;
    const tall = ht > w;
    // the name is as wide as the screen allows, but it leaves room for the buttons
    const width = Math.min(w * (tall ? 0.9 : 0.66), ht * (tall ? 1.4 : 1.12), 900);
    const reaches = 24;
    const scale = width / reaches;
    this.at = { x: w / 2, y: ht * (tall ? 0.36 : 0.35), scale };
    const [a, b] = [(w / scale / 2) * 1.04, (ht / scale / 2) * 1.04];
    const middle = (this.at.y - ht / 2) / scale;
    const name = letters(reaches);
    const rng = dice(12);
    const swim = Math.min(1500, Math.round(a * b * 4 * 1.7));
    const n = name.length + swim;
    const crowd: Crowd = { state: new Float32Array(n * 4), kind: new Uint8Array(n * 4), n };
    const goals = new Float32Array(n * 4);
    const shape = { x: 0, y: 0, a, b, round: 9 };
    for (let i = 0; i < n; i++) {
      const p = name[i];
      // everybody starts somewhere around and finds his place
      let [x, y] = [0, 0];
      do [x, y] = p ? [p.x + (rng() - 0.5) * 9, p.y - middle + (rng() - 0.5) * 9] : [(rng() * 2 - 1) * a, (rng() * 2 - 1) * b];
      while (!inside(shape, x, y, 0.97));
      crowd.state.set([x, y, 0, 0], i * 4);
      crowd.kind.set([p ? p.k : 4 + (i % 4), 0, rng() * 256, 0], i * 4);
      if (p) goals.set([p.x, p.y - middle, 1], i * 4);
    }
    // letters keep together and mind nobody, the small ones live their own life and keep out of the way
    const small = worldOf('mikrobi')!.recipe.matrix;
    const matrix = Array.from({ length: 64 }, (_, i) => {
      const [p, q] = [i >> 3, i & 7];
      if (p < 4) return p === q ? 0.03 : q < 4 ? -0.1 : 0;
      return q < 4 ? -0.75 : small[(p - 4) * 4 + q - 4]!;
    });
    this.power = 0;
    return [{ recipe: fixRecipe({ species: 8, matrix, weights: new Array(8).fill(1) }), colors: COLORS, a, b, round: 9, crowd, goals }];
  }

  arrange(): void {
    const { w, h: ht } = this.stage;
    this.stage.view(0, { x: w / 2, y: ht / 2, scale: this.at.scale, fade: 1 });
  }

  tick(dt: number): void {
    this.power = Math.min(1, this.power + dt * 0.55);
    this.stage.sim.goalPower = this.power * this.power * 3.2;
  }
}
