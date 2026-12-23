/** The flow of the microscope: which page lies over which drops and what gets written down. */
import { Camera } from './camera';
import { GameUi } from './kit/game/ui';
import type { LookId } from './render/looks';
import { Save } from './save';
import { NoLens, Stage } from './stage';
import type { Bench, PageId } from './ui/bench';
import { AtlasPage } from './ui/atlas';
import { BoxesPage, type Opened } from './ui/boxes';
import { BreedPage } from './ui/breed';
import { DropPage } from './ui/drop';
import type { Page } from './ui/page';
import { TitlePage } from './ui/title';
import { Water } from './water';
import { fromHash, type Slide } from './world/link';
import { BOXES, worldOf } from './world/worlds';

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

  constructor(private readonly root: HTMLElement) {
    const canvas = root.querySelector('canvas')!;
    this.stage = new Stage(canvas, this.save.data.level);
    if (!this.stage.sim) throw new NoLens();
    this.ui = new GameUi({ app: 'dots', root, outMs: 220, sound: (name) => this.sound(name) });
    this.camera = new Camera(this.stage);
    this.water = new Water(canvas, this.stage, {
      tap: (x, y) => this.stage.drops.length && this.page?.tap?.(x, y, this.stage.bodyAt(...this.stage.toPlane(0, x, y))),
      work: () => {},
      look: () => {},
    });
    const { ui } = this;
    this.title = new TitlePage(ui, this.stage, { look: () => ui.go('krabicky'), breed: () => ui.go('slechteni'), puzzles: () => {}, atlas: () => ui.go('atlas'), settings: () => void ui.openSettings() });
    this.boxes = new BoxesPage(this);
    this.drop = new DropPage(this);
    this.atlas = new AtlasPage(this);
    this.breed = new BreedPage(this);
    this.screens();
    this.stage.onFrame = (dt) => this.frame(dt);
    this.stage.onSeen = () => this.page?.seen?.();
    this.stage.onLevel = (n) => this.save.update('level', () => n);
    let later: ReturnType<typeof setTimeout> | undefined;
    this.stage.onResize = () => {
      this.page?.arrange();
      clearTimeout(later);
      later = setTimeout(() => this.lay(true), 260);
    };
    window.addEventListener('hashchange', () => this.land());
  }

  async boot(): Promise<void> {
    await Promise.all([document.fonts.load('800 40px "Jost Variable"', 'DOTS'), document.fonts.load('500 16px "Jost Variable"', 'ěšč'), document.fonts.load('italic 400 20px "Old Standard TT"', 'Životě'), document.fonts.load('700 20px "Old Standard TT"', 'Podívat ě')]).catch(() => undefined);
    this.stage.start();
    this.ui.go('titul');
    this.land();
    await wait(80);
    const boot = this.root.querySelector('.boot');
    boot?.classList.add('is-gone');
    setTimeout(() => boot?.remove(), 700);
  }

  /** Somebody came through a link. */
  private land(): void {
    const there = fromHash(location.hash);
    if (!there) return;
    history.replaceState(history.state, '', location.pathname + location.search);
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
  sound(name: string, o: { x?: number; k?: number; n?: number } = {}): void {
    void name;
    void o;
  }
  relay(): void {
    this.lay(true);
  }

  private frame(dt: number): void {
    this.water.tick(dt, performance.now());
    this.camera.tick(dt);
    this.page?.tick?.(dt);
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
          this.drop.from = from === 'slechteni' || from === 'atlas' ? from : 'krabicky';
          this.drop.open(what as Opened);
        } else this.drop.show();
        on(this.drop, true, true);
      },
      leave: () => this.drop.leave(),
    });
    ui.screen('slechteni', {
      el: this.breed.el,
      back: 'titul',
      enter: (from) => {
        this.breed.show(from as Slide | undefined);
        on(this.breed, false, false);
      },
    });
    ui.screen('atlas', {
      el: this.atlas.el,
      back: () => this.atlas.back(),
      enter: (_, from) => {
        if (from === 'titul') this.atlas.from = 'titul';
        else if (from === 'kapka' && this.drop.from !== 'atlas') this.atlas.from = 'kapka';
        this.atlas.show();
        on(this.atlas, false, false);
      },
    });
    ui.onChange(() => (this.stage.held = ui.covered));
  }
}
