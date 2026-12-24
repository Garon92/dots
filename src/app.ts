/** The flow of the microscope: which page lies over which drops and what gets written down. */
import { Sound, type Detail, type Voice } from './audio/sound';
import { Camera } from './camera';
import { Keys } from './keys';
import { recordActivity } from './kit/activity';
import { h } from './kit/dom';
import { GameUi } from './kit/game/ui';
import { renewWhen } from './kit/game/renew';
import { LOOKS, type LookId } from './render/looks';
import { Save, today } from './save';
import { NoLens, Stage } from './stage';
import type { Bench, PageId } from './ui/bench';
import { AtlasPage } from './ui/atlas';
import { BoxesPage, type Opened } from './ui/boxes';
import { BreedPage } from './ui/breed';
import { DropPage } from './ui/drop';
import type { Page } from './ui/page';
import { PlatePage } from './ui/plate';
import { PuzzlePage } from './ui/puzzle';
import { TitlePage } from './ui/title';
import { Water } from './water';
import { colorsOf } from './world/bodies';
import { kindOf } from './world/kinds';
import { fromHash, type Slide } from './world/link';
import { PUZZLES } from './world/puzzles';
import { BOXES, worldOf } from './world/worlds';

/** What fingers do not need to know: keys over a drop. */
const KEYS: readonly (readonly [string, string])[] = [
  ['Šipky', 'pohyb po kapce'], ['Mezerník', 'ťuknout, podržet'], ['1 až 6', 'nástroje'], ['C', 'barva do kapátka'], ['+ −', 'přiblížit, oddálit'], ['P', 'zastavit čas'],
  ['R', 'recept'], ['L', 'další světlo'], ['Z', 'zamíchat'], ['K', 'jen se koukat'], ['M', 'ticho'], ['Esc', 'zpátky'],
];
/** Pages with an address of their own, like garon.cz/dots/#hlavolamy. */
const PAGES = ['krabicky', 'slechteni', 'hlavolamy', 'atlas'] as const;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export class App implements Bench {
  readonly save = new Save();
  readonly stage: Stage;
  readonly ui: GameUi;
  readonly camera: Camera;
  readonly water: Water;
  page: Page | null = null;
  readonly title: TitlePage;
  readonly boxes: BoxesPage;
  readonly drop: DropPage;
  readonly atlas: AtlasPage;
  readonly breed: BreedPage;
  readonly plate: PlatePage;
  private readonly keys: Keys;
  readonly puzzle: PuzzlePage;
  readonly ear = new Sound(() => this.somebody());

  constructor(private readonly root: HTMLElement) {
    const canvas = root.querySelector('canvas')!;
    const { level, tuned } = this.save.data;
    // one busy afternoon must not spoil the picture for good: every day a step better gets a chance
    this.stage = new Stage(canvas, tuned === today() ? level : level - 1);
    if (this.stage.level !== level) this.tuned(this.stage.level);
    if (!this.stage.sim) throw new NoLens();
    this.ui = new GameUi({ app: 'dots', root, outMs: 220, sound: (name) => this.sound(name) });
    this.camera = new Camera(this.stage);
    this.water = new Water(canvas, this.stage, {
      tap: (x, y) => this.stage.drops.length && this.page?.tap?.(x, y, this.stage.bodyAt(...this.stage.toPlane(0, x, y))),
    });
    const { ui } = this;
    this.title = new TitlePage(ui, this.stage, { look: () => ui.go('krabicky'), breed: () => ui.go('slechteni'), puzzles: () => ui.go('hlavolamy'), atlas: () => ui.go('atlas'), settings: () => this.settings() });
    this.boxes = new BoxesPage(this);
    this.drop = new DropPage(this);
    this.atlas = new AtlasPage(this);
    this.breed = new BreedPage(this);
    this.plate = new PlatePage(this);
    this.puzzle = new PuzzlePage(this);
    this.keys = new Keys(this, root);
    this.screens();
    this.stage.blind = !this.save.data.eyes;
    this.stage.onFrame = (dt) => this.frame(dt);
    this.stage.onSeen = () => this.page?.seen?.();
    this.stage.onLevel = (n) => this.tuned(n);
    this.stage.onTired = () => this.tired();
    let later: ReturnType<typeof setTimeout> | undefined;
    this.stage.onResize = () => {
      const { page } = this;
      clearTimeout(later);
      if (!page || page.resized?.()) return;
      if (!page.resized) page.arrange();
      later = setTimeout(() => this.lay(true), 260);
    };
    window.addEventListener('hashchange', () => this.land());
  }

  /** A phone cannot do anything about it, on a computer it is nearly always one switch. */
  private tired(): void {
    if (matchMedia('(pointer: coarse)').matches || !this.save.first('trha')) return;
    this.ui.toast({ text: 'Kapka se trhá', sub: 'Pomůže zapnout v prohlížeči hardwarovou akceleraci', ms: 8000 });
  }
  private tuned(level: number): void {
    this.save.update('level', () => level);
    this.save.update('tuned', () => today());
  }

  async boot(): Promise<void> {
    renewWhen(() => this.ui.current === 'titul' && !this.ui.covered);
    // a hidden tab draws nothing, so the rhythm of the screen may not be waited for
    const rhythm = Promise.race([this.stage.rhythm(), wait(500)]);
    await Promise.all([rhythm, document.fonts.load('800 40px "Jost Variable"', 'DOTS'), document.fonts.load('500 16px "Jost Variable"', 'ěšč'), document.fonts.load('italic 400 20px "Old Standard TT"', 'Životě'), document.fonts.load('700 20px "Old Standard TT"', 'Podívat ě')]).catch(() => undefined);
    this.stage.start();
    this.written();
    this.ui.go('titul');
    this.land();
    await wait(80);
    const boot = this.root.querySelector('.boot');
    boot?.classList.add('is-gone');
    setTimeout(() => boot?.remove(), 700);
    this.ear.load();
    this.lamps();
    if (this.stage.soft) setTimeout(() => this.tired(), 2500);
  }

  /** The other lights get ready one after another, so that nobody waits for them later. */
  private lamps(): void {
    const rest = (Object.keys(LOOKS) as LookId[]).filter((id) => id !== this.stage.lens.look);
    const next = (): void => {
      if (!rest.length) return;
      if (this.stage.lens.prepare(rest[0]!)) rest.shift();
      setTimeout(next, 350);
    };
    setTimeout(next, 1500);
  }

  /** Somebody came through a link: to one of the pages, or to a drop. */
  private land(): void {
    const page = PAGES.find((id) => location.hash === `#${id}`);
    const there = fromHash(location.hash);
    if (!page && !there) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    if (!there) return this.ui.go(page!);
    if ('broken' in there) return this.ui.toast({ text: 'Odkaz nešel přečíst', sub: 'Asi se cestou zkrátil', ms: 4000 });
    const world = 'world' in there ? worldOf(there.world) : null;
    if (world) this.boxes.box = BOXES.findIndex((b) => b.worlds.includes(world));
    this.ui.go('krabicky');
    this.ui.go('kapka', world ? { world } : there);
  }

  // ---------------------------------------------------------------- what pages may ask for

  go(page: PageId, params?: unknown): void {
    this.ui.go(page, params);
  }
  sound(name: string, o?: Detail): void {
    this.ear.say(name, o);
  }
  retune(): void {
    const { ui, drop } = this;
    this.ear.scene({ page: ui.current ?? 'titul', drop: drop.tune, covered: ui.covered });
  }
  /** One of those who can be seen and have been here for a while. */
  private somebody(): Voice | null {
    const { stage } = this;
    const near = stage.bodies.map((b) => ({ b, at: stage.drops.length ? stage.toScreen(0, b.x, b.y) : [0, 0] as const })).filter(({ b, at: [x, y] }) => b.n >= 10 && b.age > 1 && x > 0 && y > 0 && x < stage.w && y < stage.h);
    const one = near[Math.floor(Math.random() * near.length)];
    return one ? { x: (one.at[0] / stage.w) * 2 - 1, n: one.b.n, k: kindOf(one.b).id >> 2, who: colorsOf(one.b) } : null;
  }
  relay(): void {
    this.lay(true);
  }
  settings(): void {
    const { save, stage, ui } = this;
    ui.openSettings({
      rows: [
        { kind: 'switch', label: 'Oči', hint: 'Bez nich je to skoro vážná věda', get: () => save.data.eyes, set: (v) => (save.update('eyes', () => v), (stage.blind = !v)) },
        { kind: 'node', el: h('dl', { class: 'keys if-keys' }, h('dt', { class: 'keys__title' }, 'Klávesy nad kapkou', h('small', null, 'Hrát se dá i s ovladačem')), ...KEYS.map(([k, what]) => h('div', null, h('dt', null, h('kbd', null, k)), h('dd', null, what)))) },
      ],
      about: h(
        'div',
        { class: 'gk-about' },
        h('p', null, 'Každá tečka se řídí jen tím, kterou barvu má ráda a před kterou utíká. Nic z toho, co v kapce vidíš, nikdo nenakreslil: tvorové se z teček skládají sami.'),
        h('p', null, 'Hudba, zvuky, kresba i program vznikly přímo pro Dots. Písma Jost a Old Standard.'),
      ),
      reset: {
        text: 'Zmizí atlas, uložená sklíčka i vyřešené hlavolamy.',
        run: () => {
          save.clear();
          stage.blind = false;
          this.written();
          ui.back();
          ui.go('titul');
        },
      },
    });
  }

  /** What garon.cz may say about the last visit. */
  written(): void {
    const { found, data } = this.save;
    const solved = Object.keys(data.solved).length;
    recordActivity('dots', { metric: { value: found, of: 32, unit: ['druh', 'druhy', 'druhů'] }, progress: found / 32, note: solved ? `Hlavolamy ${solved}/${PUZZLES.length}` : null });
  }

  private frame(dt: number): void {
    this.keys.tick(dt);
    this.water.tick(dt, performance.now());
    this.camera.tick(dt);
    this.page?.tick?.(dt);
    const { page, camera, drop, puzzle, stage, water } = this;
    this.ear.tick(dt, { ...water.hands, speed: stage.speed, near: page === drop ? Math.min(1, Math.max(0, (camera.zoom - 1.2) / 2.6)) : 0, close: page === puzzle ? puzzle.close : 0, watching: drop.watching });
  }

  /** Puts what belongs to the page under the lens. */
  private lay(again = false): void {
    const { page, stage } = this;
    if (!page) return;
    void stage.refocus(() => {
      if (this.page !== page) return;
      this.lamp(page.light ?? this.save.data.light);
      stage.fill(page.drops(), page.rush ?? 0);
      page.arrange();
    }, again);
  }
  private lamp(id: LookId): void {
    this.stage.lens.look = id;
    this.root.dataset.lamp = id;
  }

  private screens(): void {
    const { ui, save, water } = this;
    /** `hands` = fingers work in the water, `near` = the drop can be looked at from close by */
    const on = (p: Page, hands: boolean, near: boolean): void => {
      this.page = p;
      water.release();
      water.enabled = hands;
      water.tool = 'hand';
      water.camera = near ? this.camera : null;
      this.camera.stop();
      this.stage.speed = 1;
      this.lay();
    };
    ui.screen('titul', {
      el: this.title.el,
      back: 'exit',
      enter: () => {
        this.title.show(save.found);
        on(this.title, true, false);
      },
    });
    ui.screen('krabicky', {
      el: this.boxes.el,
      back: 'titul',
      enter: () => {
        this.boxes.show();
        on(this.boxes, false, false);
      },
    });
    ui.screen('kapka', {
      el: this.drop.el,
      back: () => this.drop.back(),
      enter: (what, from) => {
        if (what) {
          this.drop.from = from === 'slechteni' || from === 'atlas' || from === 'hlavolam' ? from : 'krabicky';
          this.drop.open(what as Opened);
        } else this.drop.show();
        on(this.drop, true, true);
      },
      leave: () => this.drop.leave(),
    });
    ui.screen('slechteni', {
      el: this.breed.el,
      back: () => ui.go(this.breed.from),
      enter: (one, from) => {
        // back leads to the drop they came from, as long as it is still the same one
        if (one && from === 'kapka') this.breed.from = 'kapka';
        else if (from !== 'kapka' || this.drop.from === 'slechteni') this.breed.from = 'titul';
        this.breed.show(one as Slide | undefined);
        on(this.breed, false, false);
      },
    });
    ui.screen('hlavolamy', {
      el: this.plate.el,
      back: 'titul',
      enter: () => {
        this.plate.show();
        on(this.plate, false, false);
      },
    });
    ui.screen('hlavolam', {
      el: this.puzzle.el,
      back: 'hlavolamy',
      enter: (i) => {
        this.puzzle.open(i as number | undefined);
        on(this.puzzle, true, false);
      },
    });
    ui.screen('atlas', {
      el: this.atlas.el,
      back: () => this.atlas.back(),
      enter: (_, from) => {
        // a drop that was opened from the atlas leads back to it, so the way out must be another one
        this.atlas.from = from === 'kapka' && this.drop.from !== 'atlas' ? 'kapka' : 'titul';
        this.atlas.show();
        on(this.atlas, false, false);
      },
    });
    ui.onChange(() => {
      this.stage.held = ui.covered;
      this.written();
      this.retune();
    });
    addEventListener('pagehide', () => this.written());
  }
}
