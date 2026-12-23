/** One drop on the whole screen: looking, poking, catching. */
import type { Tune } from '../audio/sound';
import { h } from '../kit/dom';
import type { LookId } from '../render/looks';
import { pressed, slideOf, today, type Kept } from '../save';
import type { Drop } from '../stage';
import type { Tool } from '../water';
import { colorsOf, type Body } from '../world/bodies';
import { refit, type Crowd } from '../world/drop';
import { kindOf, type Kind } from '../world/kinds';
import { encode, packColors, type Slide } from '../world/link';
import { copy, type Recipe } from '../world/recipe';
import { newSeed } from '../world/rng';
import { worldOf, type World } from '../world/worlds';
import type { Bench, PageId } from './bench';
import type { Opened } from './boxes';
import type { SignId } from './icons';
import type { Page } from './page';
import { bead, colorName, glass, knob, num, replay, sign } from './parts';
import { RecipePanel } from './recipe';
import { savePicture, sendLink } from './share';
import { talk } from './talk';

const TOOL_NAMES: Record<Tool, string> = { hand: 'Ruka', pull: 'Magnet', swirl: 'Vír', drop: 'Kapátko', suck: 'Savka', paint: 'Štětec' };
export const TOOL_ORDER: readonly Tool[] = ['hand', 'pull', 'swirl', 'drop', 'suck', 'paint'];
export const LAMPS: readonly { id: LookId; name: string }[] = [
  { id: 'temne', name: 'Temné pole' },
  { id: 'svetle', name: 'Světlé pole' },
  { id: 'fluo', name: 'Fluorescence' },
  { id: 'polar', name: 'Polarizace' },
  { id: 'rytina', name: 'Rytina' },
];
/** corners of the drop, the more the squarer */
const ROUND = 3.6;
const SPEEDS: readonly (readonly [number, string])[] = [[0.35, 'pomalu'], [1, 'normálně'], [2, 'rychle']];

type Popup = 'tools' | 'lamp' | 'more' | null;

export class DropPage implements Page {
  readonly el: HTMLElement;
  rush = 0.4;
  slide: Slide = { name: '', recipe: worldOf('mikrobi')!.recipe, colors: worldOf('mikrobi')!.colors };
  world: World | null = null;
  mine: Kept | null = null;
  /** the drop as it came: the music is made of it */
  tune: Tune | null = null;
  /** where Zpět leads */
  from: PageId = 'krabicky';
  /** the drop as it was left, so it can be returned to */
  private left: { crowd: Crowd; slide: Slide; a: number; b: number } | null = null;

  private readonly tag: HTMLButtonElement;
  private readonly tagName = h('b');
  private readonly tagSay = h('span', { class: 'tag__say' });
  private readonly atlas: HTMLButtonElement;
  private readonly count = h('small');
  private readonly bar: HTMLElement;
  private readonly tools = new Map<Tool, HTMLButtonElement>();
  private readonly holder: HTMLButtonElement;
  private readonly pause: HTMLButtonElement;
  private readonly lampKnob: HTMLButtonElement;
  private readonly recipeKnob: HTMLButtonElement;
  private readonly more: HTMLButtonElement;
  private readonly beads = h('div', { class: 'beads', role: 'radiogroup', 'aria-label': 'Barva' });
  private readonly shelf = h('div', { class: 'shelf' });
  private readonly menu = h('div', { class: 'menu' });
  private readonly who = h('div', { class: 'who paper', hidden: true });
  private readonly card = h('button', { type: 'button', class: 'card paper', hidden: true, 'data-sound': 'none' });
  private readonly caption = h('div', { class: 'caption', 'aria-live': 'polite' });
  readonly recipe: RecipePanel;

  constructor(private readonly o: Bench) {
    this.tag = h('button', { type: 'button', class: 'tag paper', 'aria-label': 'Štítek kapky', onclick: () => this.tag.classList.toggle('is-open') }, this.tagName, this.tagSay) as HTMLButtonElement;
    this.atlas = glass('atlas', this.count, () => this.toAtlas(), { cls: 'drop__atlas', sound: 'open', attrs: { 'aria-label': 'Atlas' } });
    this.more = knob('more', 'Další', () => this.popup('more'));
    const tool = (t: Tool): HTMLButtonElement => {
      const b = h('button', { type: 'button', class: 'tool', role: 'radio', 'aria-label': TOOL_NAMES[t], title: TOOL_NAMES[t], 'data-sound': 'tool', onclick: () => this.pick(t) }, sign(t as SignId), h('span', { class: 'tool__name' }, TOOL_NAMES[t])) as HTMLButtonElement;
      this.tools.set(t, b);
      return b;
    };
    this.holder = h('button', { type: 'button', class: 'tool tool--holder', 'aria-label': 'Nástroj', onclick: () => this.popup('tools') }) as HTMLButtonElement;
    this.pause = h('button', { type: 'button', class: 'tool', onclick: () => this.hold() }) as HTMLButtonElement;
    this.lampKnob = h('button', { type: 'button', class: 'tool', 'aria-label': 'Světlo', title: 'Světlo', onclick: () => this.popup('lamp') }, sign('lamp')) as HTMLButtonElement;
    this.recipeKnob = h('button', { type: 'button', class: 'tool tool--word', 'data-sound': 'open', onclick: () => this.toggleRecipe() }, sign('recipe'), h('span', null, 'Recept')) as HTMLButtonElement;
    this.bar = h('div', { class: 'bar' }, this.holder, h('div', { class: 'bar__tools', role: 'radiogroup', 'aria-label': 'Nástroje' }, ...TOOL_ORDER.map(tool)), h('i', { class: 'bar__line' }), this.pause, this.lampKnob, this.recipeKnob);
    this.recipe = new RecipePanel(o, { changed: (r) => this.stir(r), recolor: (c) => this.recolor(c), thrown: () => this.retune(), close: () => this.toggleRecipe(false) });
    this.el = h(
      'section',
      { class: 'page drop', 'aria-label': 'Kapka', 'data-nav': 'off' },
      h('div', { class: 'top' }, knob('back', 'Zpět', () => void o.ui.back(), { sound: 'out' }), this.tag, h('span', { class: 'grow' }), this.atlas, this.more),
      this.who,
      this.card,
      this.caption,
      h('div', { class: 'dock' }, this.shelf, this.beads, this.bar),
      this.menu,
      this.recipe.el,
    );
    this.card.addEventListener('click', () => this.putAway());
  }

  // ---------------------------------------------------------------- a drop comes

  open(what: Opened): void {
    this.world = 'world' in what ? what.world : null;
    this.mine = 'mine' in what ? what.mine : null;
    if ('world' in what) this.slide = { name: what.world.name, recipe: copy(what.world.recipe), colors: what.world.colors };
    else {
      const s = 'mine' in what ? slideOf(what.mine)! : what.slide;
      this.slide = { ...s, recipe: copy(s.recipe) };
    }
    this.tune = { recipe: copy(this.slide.recipe), world: this.world?.id };
    this.left = null;
    this.rush = 0.4;
    this.tagSay.textContent = this.world?.say ?? '';
    this.tag.classList.toggle('is-open', !!this.world);
    this.quiet = 7;
    this.pick('hand');
    this.o.stage.speed = 1;
    this.watching = false;
    this.recipe.load(this.slide);
    this.toggleRecipe(false);
    this.show();
  }
  /** seconds until the sentence on the label folds */
  private quiet = 0;

  show(): void {
    this.tagName.textContent = this.slide.name;
    this.count.textContent = `${this.o.save.found}/32`;
    this.card.hidden = true;
    this.who.hidden = true;
    this.guest = 0;
    this.popup(null);
    this.paused();
    this.el.classList.remove('is-watching');
  }

  /** Esc and the Back gesture: what is open closes first. */
  back(): void {
    if (this.watching) this.stopWatching();
    else if (this.popped) this.popup(null);
    else if (this.recipe.open) this.toggleRecipe(false);
    else this.o.go(this.from);
  }

  /** On the way elsewhere: the drop waits as it is. */
  leave(): void {
    const { stage } = this.o;
    this.stopWatching();
    if (stage.drops.length && this.poured) this.remember();
    this.poured = false;
  }
  /** this drop is the one under the lens */
  private poured = false;
  private remember(): void {
    const { stage } = this.o;
    const { a, b } = stage.shape(0);
    this.left = { crowd: stage.crowd(0), slide: this.slide, a, b };
  }

  /** Part of the screen for the drop, with an open recipe or as if it was closed. */
  private frame(open = this.recipe.open): { x: number; y: number; w: number; h: number } {
    const { w, h: ht } = this.o.stage;
    const low = ht < 460;
    const bottom = low ? 8 : 70 + inset('b');
    const side = open ? this.recipe.el.getBoundingClientRect() : null;
    const f = { x: 8, y: 8 + inset('t'), w: w - 16, h: ht - 8 - inset('t') - bottom };
    if (!side) return f;
    // the panel stands on the right or lies at the bottom
    if (side.width < w * 0.7) f.w = side.left - 16;
    else f.h = side.top - f.y - 8;
    return f;
  }

  /** How big a drop belongs to this screen and to this machine. */
  private size(): { a: number; b: number; round: number } {
    const f = this.frame(false);
    const area = f.w * f.h * 0.92;
    const least = (Math.min(f.w, f.h) < 500 ? 25 : 31) * this.o.stage.grain;
    const unit = Math.max(least, Math.sqrt((area * 20.3 * this.slide.recipe.crowd) / this.o.stage.most));
    return { a: f.w / unit / 2, b: f.h / unit / 2, round: ROUND };
  }
  drops(): Drop[] {
    const { recipe, colors } = this.slide;
    const size = this.size();
    if (this.other) this.remember();
    this.other = false;
    const { left } = this;
    if (left && left.slide === this.slide) {
      this.rush = 0;
      return [{ recipe, colors, ...size, crowd: refit(left.crowd, recipe, { ...left, round: ROUND }, size) }];
    }
    return [{ recipe, colors, ...size }];
  }
  /** the screen has changed so much that the drop needs another shape */
  private other = false;
  resized(): boolean {
    const { camera, stage } = this.o;
    if (!this.poured) return false;
    camera.frame = this.frame();
    camera.show();
    const [was, now] = [stage.shape(0), this.size()];
    this.other = Math.abs(now.a / was.a - 1) > 0.05 || Math.abs(now.b / was.b - 1) > 0.05;
    return !this.other;
  }
  arrange(): void {
    const { camera } = this.o;
    if (!this.o.stage.drops.length) return;
    this.poured = true;
    const { x, y, zoom } = camera;
    const { a, b } = this.o.stage.shape(0);
    camera.reset(this.frame());
    if (!this.left) {
      // the lens comes from a little closer
      camera.zoom = 1.35;
      camera.go(0, 0, 1, 2.4);
    } else if (this.left.a > this.left.b === a > b) {
      // back to the same place
      Object.assign(camera, { x, y, zoom });
      camera.pan(0, 0);
    }
    this.left = null;
  }

  // ---------------------------------------------------------------- time

  tick(dt: number): void {
    if (this.quiet > 0 && (this.quiet -= dt) <= 0) this.tag.classList.remove('is-open');
    this.follow(dt);
    if (this.watching) this.watch(dt);
    if (this.slip > 0 && (this.slip -= dt) <= 0) this.putAway();
    if (this.moving) this.reframe(dt);
  }

  hold(): void {
    const { stage } = this.o;
    stage.speed = stage.speed > 0 ? 0 : this.pace;
    this.paused();
  }
  private pace = 1;
  private paused(): void {
    const still = this.o.stage.speed === 0;
    const text = still ? 'Pustit' : 'Zastavit čas';
    this.pause.innerHTML = '';
    this.pause.append(sign(still ? 'play' : 'pause'));
    this.pause.classList.toggle('is-on', still);
    this.pause.setAttribute('aria-label', text);
    this.pause.title = text;
  }

  // ---------------------------------------------------------------- tools

  pick(t: Tool): void {
    const { water } = this.o;
    water.tool = t;
    for (const [id, b] of this.tools) {
      b.classList.toggle('is-on', id === t);
      b.setAttribute('aria-checked', String(id === t));
    }
    this.holder.replaceChildren(sign(t as SignId), h('span', null, TOOL_NAMES[t]));
    this.paintBeads();
    if (this.popped === 'tools') this.popup(null);
  }
  private paintBeads(): void {
    const { water } = this.o;
    const on = water.tool === 'drop' || water.tool === 'paint';
    this.beads.classList.toggle('is-on', on);
    if (!on) return;
    const { recipe, colors } = this.slide;
    water.color = Math.min(water.color, recipe.species - 1);
    this.beads.replaceChildren(
      ...Array.from({ length: recipe.species }, (_, i) => {
        const b = h('button', { type: 'button', role: 'radio', class: i === water.color ? 'is-on' : '', 'aria-checked': i === water.color, 'aria-label': colorName(colors[i]!).nom, 'data-sound': 'tool', onclick: () => ((water.color = i), this.paintBeads()) }, bead(colors[i]!));
        return b;
      }),
    );
  }

  /** The next colour for the dropper and the brush. */
  nextColor(): void {
    const { water } = this.o;
    if (water.tool !== 'drop' && water.tool !== 'paint') this.pick('drop');
    else water.color = (water.color + 1) % this.slide.recipe.species;
    this.o.sound('tool');
    this.paintBeads();
  }

  private popped: Popup = null;
  get menuOpen(): boolean {
    return !!this.popped;
  }
  popup(p: Popup): void {
    if (p && this.popped === p) p = null;
    this.popped = p;
    this.shelf.replaceChildren();
    this.menu.replaceChildren();
    this.shelf.classList.toggle('is-on', p === 'tools' || p === 'lamp');
    this.menu.classList.toggle('is-on', p === 'more');
    this.lampKnob.classList.toggle('is-open', p === 'lamp');
    this.holder.classList.toggle('is-open', p === 'tools');
    if (p === 'tools') this.shelf.append(...TOOL_ORDER.map((t) => h('button', { type: 'button', class: `shelf__item ${t === this.o.water.tool ? 'is-on' : ''}`, 'data-sound': 'tool', onclick: () => this.pick(t) }, sign(t as SignId), h('span', null, TOOL_NAMES[t]))));
    if (p === 'lamp') this.shelf.append(...LAMPS.map((l) => h('button', { type: 'button', class: `shelf__item ${l.id === this.o.save.data.light ? 'is-on' : ''}`, 'data-sound': 'lamp', onclick: () => this.shine(l.id) }, h('i', { class: `lens lens--${l.id}` }), h('span', null, l.name))));
    if (p === 'more') this.menu.append(...this.items());
  }

  shine(id: LookId): void {
    const { save, stage } = this.o;
    save.update('light', () => id);
    stage.light = id;
    if (this.popped === 'lamp') {
      this.popped = null;
      this.popup('lamp');
    }
  }

  /** The next light, also when the last one is still on its way. */
  nextLamp(): void {
    const i = LAMPS.findIndex((l) => l.id === this.o.save.data.light);
    this.o.sound('lamp');
    this.shine(LAMPS[(i + 1) % LAMPS.length]!.id);
  }

  private items(): Node[] {
    const item = (s: SignId, text: string, run: () => void): HTMLElement => h('button', { type: 'button', class: 'menu__item', onclick: () => (this.popup(null), run()) }, sign(s), h('span', null, text));
    const { stage } = this.o;
    return [
      item('shake', 'Zamíchat', () => this.shake()),
      item('eye', 'Kochat se', () => this.startWatching()),
      item('breed', 'Šlechtit z ní další', () => this.o.go('slechteni', { ...this.slide, recipe: copy(this.slide.recipe) })),
      item('keep', this.mine ? 'Uložit změny' : 'Uložit sklíčko', () => void this.keep()),
      item('link', 'Poslat odkaz', () => void sendLink(this.o, this.slide)),
      item('camera', 'Uložit obrázek', () => savePicture(this.o, this.slide.name)),
      item('gear', 'Nastavení', () => this.o.settings()),
      h('div', { class: 'menu__speed', role: 'radiogroup', 'aria-label': 'Rychlost' }, ...SPEEDS.map(([v, name]) => h('button', { type: 'button', role: 'radio', class: this.pace === v ? 'is-on' : '', 'aria-checked': this.pace === v, onclick: () => {
        this.pace = v;
        stage.speed = v;
        this.paused();
        this.popup(null);
      } }, name))),
    ];
  }

  shake(): void {
    const { stage } = this.o;
    this.slide.recipe.seed = newSeed();
    this.left = null;
    this.rush = 0;
    this.who.hidden = true;
    this.guest = 0;
    this.o.sound('shake');
    void stage.refocus(() => {
      stage.fill(this.drops(), 0);
      const { x, y, zoom } = this.o.camera;
      this.o.camera.reset(this.frame());
      Object.assign(this.o.camera, { x, y, zoom });
      this.o.camera.show();
    }, true);
  }

  // ---------------------------------------------------------------- the recipe

  toggleRecipe(on = !this.recipe.open): void {
    if (on === this.recipe.open) return;
    this.recipe.toggle(on);
    // with the recipe open the keys walk through it, otherwise they belong to the water
    if (on) delete this.el.dataset.nav;
    else this.el.dataset.nav = 'off';
    if (this.o.ui.input === 'keys') (on ? this.recipe.el.querySelector<HTMLElement>('.dial__heart') : this.el)?.focus({ preventScroll: true });
    this.popup(null);
    this.recipeKnob.classList.toggle('is-open', on);
    this.el.classList.toggle('has-recipe', on);
    // the drop needs the room now
    if (on) this.tag.classList.remove('is-open');
    if (this.o.stage.drops.length && this.o.ui.current === 'kapka') this.moving = 0.4;
  }
  /** seconds of the drop sliding aside */
  private moving = 0;
  private reframe(dt: number): void {
    this.moving = Math.max(0, this.moving - dt);
    const { camera } = this.o;
    const to = this.frame();
    const k = this.moving ? 1 - Math.exp(-dt * 13) : 1;
    const f = camera.frame;
    camera.frame = { x: f.x + (to.x - f.x) * k, y: f.y + (to.y - f.y) * k, w: f.w + (to.w - f.w) * k, h: f.h + (to.h - f.h) * k };
    camera.show();
  }

  /** The recipe was changed under living creatures. */
  private stir(r: Recipe): void {
    this.slide.recipe = r;
    this.o.stage.become(0, r);
    this.paintBeads();
  }
  /** The dice made something entirely else out of it. */
  private retune(): void {
    this.tune = { recipe: copy(this.slide.recipe) };
    this.o.retune();
  }
  private recolor(colors: readonly string[]): void {
    this.slide = { ...this.slide, colors };
    this.o.stage.paint(0, colors);
    this.paintBeads();
  }

  async keep(): Promise<void> {
    const { save, ui } = this.o;
    const { mine } = this;
    if (mine) {
      save.update('mine', (v) => v.map((k) => (k.id === mine.id ? { ...k, code: encode(this.slide.recipe), crowd: this.slide.recipe.crowd, colors: packColors(this.slide.colors) } : k)));
      ui.toast({ text: 'Uloženo', sub: this.slide.name, ms: 2000 });
      return;
    }
    const input = h('input', { class: 'field', type: 'text', maxlength: 32, value: this.world ? `${this.slide.name} po svém` : this.slide.name || `Kapka ${save.data.mine.length + 1}`, 'aria-label': 'Jméno kapky' }) as HTMLInputElement;
    const s = ui.sheet<boolean>({ title: 'Jak se bude jmenovat?', body: input, className: 'gk-sheet--small', dismiss: false, actions: [{ label: 'Zpět', value: false, sound: 'back' }, { label: 'Uložit', value: true, kind: 'main' }] });
    input.addEventListener('keydown', (e) => e.key === 'Enter' && s.close(true));
    if (!(await s.closed)) return;
    const kept = save.keep({ ...this.slide, name: input.value.trim() || 'Kapka' });
    if (!kept) return ui.toast({ text: 'Krabička je plná', sub: 'Nejdřív z ní něco vyhoď', ms: 3000 });
    this.mine = kept;
    this.world = null;
    this.slide.name = kept.name;
    this.tagName.textContent = kept.name;
    this.tagSay.textContent = '';
    this.o.sound('kept');
    ui.toast({ text: 'Sklíčko je v krabičce Moje', ms: 2400 });
  }

  // ---------------------------------------------------------------- creatures

  /** id of the creature that wears a name tag */
  private guest = 0;
  private lost = 0;
  private at = { x: 0, y: 0 };

  tap(x: number, y: number, body: Body | null): void {
    if (this.watching) return this.stopWatching();
    if (this.popped) return this.popup(null);
    this.tag.classList.remove('is-open');
    if (!body) {
      this.dismiss();
      this.ripple(x, y);
      this.o.sound('splash', { x: (x / this.o.stage.w) * 2 - 1 });
      return;
    }
    this.meet(body);
  }

  /** Nobody was there, only water. */
  private ripple(x: number, y: number): void {
    const el = h('i', { class: 'ripple', style: `left:${x}px;top:${y}px` });
    this.el.append(el);
    setTimeout(() => el.remove(), 900);
  }

  private meet(b: Body): void {
    const { save, stage } = this.o;
    const kind = kindOf(b);
    const [sx] = stage.toScreen(0, b.x, b.y);
    if (!save.has(kind.id)) return this.catch(b, kind, true);
    this.o.sound('poke', { x: (sx / stage.w) * 2 - 1, n: b.n, k: kind.id >> 2, who: colorsOf(b) });
    this.guest = b.id;
    this.lost = 0;
    this.who.replaceChildren(
      h('b', null, kind.name),
      h('i', null, kind.latin),
      h('button', { type: 'button', class: 'who__shot', 'aria-label': 'Vyměnit v atlasu za tohohle', title: 'Vyměnit v atlasu za tohohle', 'data-sound': 'none', onclick: () => {
        const now = stage.bodies.find((q) => q.id === this.guest);
        if (now) this.catch(now, kind, false);
      } }, sign('camera')),
    );
    this.who.hidden = false;
    replay(this.who, 'is-new');
    [this.at.x, this.at.y] = this.over(b);
    this.stay = 7;
  }
  private stay = 0;
  private dismiss(): void {
    this.guest = 0;
    this.who.hidden = true;
  }

  /** Where the tag hangs: above the creature, or below when there is no room. */
  private over(b: Body): [number, number] {
    const { stage } = this.o;
    const late = Math.min(0.4, stage.clock - this.seenAt);
    const [x, y] = stage.toScreen(0, b.x + b.vx * late, b.y + b.vy * late);
    const r = b.far * stage.viewOf(0).scale;
    return [x, y - r - 10 > 96 ? y - r - 10 : Math.min(stage.h - 120, y + r + 46)];
  }
  private seenAt = 0;
  seen(): void {
    this.seenAt = this.o.stage.seenAt;
  }

  private follow(dt: number): void {
    if (!this.guest) return;
    const b = this.o.stage.bodies.find((q) => q.id === this.guest);
    this.lost = b ? 0 : this.lost + dt;
    this.stay -= dt;
    if (this.lost > 0.4 || this.stay <= 0) return this.dismiss();
    if (b) {
      const [x, y] = this.over(b);
      const k = 1 - Math.exp(-dt * 12);
      this.at.x += (x - this.at.x) * k;
      this.at.y += (y - this.at.y) * k;
    }
    const half = this.who.offsetWidth / 2;
    const x = Math.min(this.o.stage.w - half - 8, Math.max(half + 8, this.at.x));
    this.who.style.transform = `translate(${x.toFixed(1)}px, ${this.at.y.toFixed(1)}px) translate(-50%, -100%)`;
  }

  /** seconds until the card flies away on its own */
  private slip = 0;
  private catch(b: Body, kind: Kind, fresh: boolean): void {
    const { save, stage, ui } = this.o;
    const { recipe, colors, name } = this.slide;
    save.update('atlas', (v) => void (v[kind.id] = { ...pressed(b, stage.last), code: encode(recipe), colors: packColors(colors.slice(0, recipe.species)), from: name, day: today() }));
    stage.flash();
    this.o.sound('photo');
    this.dismiss();
    const n = save.found;
    stage.photo(b, 264, 'rytina', (picture) => {
      picture.className = 'card__photo';
      this.card.replaceChildren(
        picture,
        h('span', { class: 'card__text' }, h('small', null, fresh ? 'Nový druh do atlasu' : 'Nový obrázek do atlasu'), h('b', null, kind.name), h('i', null, kind.latin), h('span', null, `${kind.build.name}, ${kind.nature.name}. ${num(b.n)} teček.`)),
      );
      this.card.setAttribute('aria-label', `${kind.name}, uložit do atlasu`);
      this.card.hidden = false;
      this.card.classList.remove('is-gone');
      replay(this.card, 'is-new');
      this.slip = fresh ? 5 : 2.6;
      if (fresh) this.o.sound('kind', { n, k: kind.id >> 2 });
    });
    if (fresh && n === 1) setTimeout(() => ui.toast({ text: 'První z dvaatřiceti', sub: 'Ťukni na každého, koho ještě neznáš', ms: 4200 }), 5200);
    else if (fresh && n === 32) setTimeout(() => ui.toast({ text: 'Atlas je plný!', sub: 'Všech 32 druhů. To se povedlo málokomu.', ms: 6000 }), 5200);
  }
  private putAway(): void {
    if (this.card.hidden || this.card.classList.contains('is-gone')) return;
    this.slip = 0;
    const a = this.card.getBoundingClientRect();
    const b = this.atlas.getBoundingClientRect();
    this.card.style.setProperty('--dx', `${b.left + b.width / 2 - a.left - a.width / 2}px`);
    this.card.style.setProperty('--dy', `${b.top + b.height / 2 - a.top - a.height / 2}px`);
    this.card.classList.add('is-gone');
    this.o.sound('away');
    setTimeout(() => {
      this.card.hidden = true;
      this.count.textContent = `${this.o.save.found}/32`;
      replay(this.atlas, 'is-hit');
    }, 420);
  }
  private toAtlas(): void {
    this.o.go('atlas', 'kapka');
  }

  // ---------------------------------------------------------------- only looking

  watching = false;
  private star = { id: 0, t: 0, kind: -1 };
  startWatching(): void {
    this.watching = true;
    this.star = { id: 0, t: 0, kind: -1 };
    this.dismiss();
    this.toggleRecipe(false);
    this.el.classList.add('is-watching');
    this.o.ui.keepAwake(true);
    this.o.sound('watch');
  }
  stopWatching(): void {
    if (!this.watching) return;
    this.watching = false;
    this.el.classList.remove('is-watching');
    this.caption.classList.remove('is-on');
    this.o.camera.go(0, 0, 1, 2.6);
    this.o.ui.keepAwake(false);
  }
  private watch(dt: number): void {
    const { stage, camera } = this.o;
    const { star } = this;
    star.t -= dt;
    let b = stage.bodies.find((q) => q.id === star.id);
    if (!b || star.t <= 0) {
      const wanted = stage.bodies.filter((q) => q.n >= 20 && q.age > 0.8 && q.id !== star.id);
      if (!wanted.length) return;
      // somebody of another kind, rather an active one
      const score = (q: Body): number => (kindOf(q).id === star.kind ? 0 : 1.4) + Math.random() * 1.6 + Math.min(1, q.n / 160) + Math.min(1, Math.hypot(q.vx, q.vy) + Math.abs(q.spin) * 0.6);
      b = wanted.reduce((p, q) => (score(q) > score(p) ? q : p));
      const kind = kindOf(b);
      Object.assign(star, { id: b.id, t: 11 + Math.random() * 4, kind: kind.id });
      const jump = star.kind >= 0 && camera.zoom > 1.2;
      const s = stage.shape(0);
      const go = (): void => {
        const q = stage.bodies.find((x) => x.id === star.id);
        if (q) Object.assign(camera, { x: q.x - s.x, y: q.y - s.y });
      };
      if (jump) void stage.refocus(go, true);
      this.caption.classList.remove('is-on');
      setTimeout(() => {
        if (!this.watching || star.id !== b!.id) return;
        this.caption.replaceChildren(h('b', null, kind.name), h('i', null, talk(kind)));
        this.caption.classList.add('is-on');
      }, 1300);
    }
    const s = stage.shape(0);
    const zoom = Math.min(5, Math.max(1.7, (Math.min(stage.w, stage.h) * 0.2) / Math.max(0.9, b.far) / camera.fit));
    camera.go(b.x - s.x, b.y - s.y, zoom, 1.7);
  }
}

/** Free room at an edge of the screen (a notch, a bar of the phone). */
function inset(side: 't' | 'b'): number {
  const root = document.querySelector('.gk');
  return root ? parseFloat(getComputedStyle(root).getPropertyValue(`--safe-${side}`)) || 0 : 0;
}
