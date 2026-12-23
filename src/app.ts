/** The flow of the microscope: which page lies over which drops and what gets written down. */
import { Camera } from './camera';
import { GameUi } from './kit/game/ui';
import { Save } from './save';
import { NoLens, Stage } from './stage';
import type { Page } from './ui/page';
import { TitlePage } from './ui/title';
import { Water } from './water';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export class App {
  readonly save = new Save();
  readonly stage: Stage;
  readonly ui: GameUi;
  readonly camera: Camera;
  readonly water: Water;
  page: Page | null = null;
  private readonly title: TitlePage;

  constructor(private readonly root: HTMLElement) {
    const canvas = root.querySelector('canvas')!;
    this.stage = new Stage(canvas, this.save.data.level);
    if (!this.stage.sim) throw new NoLens();
    this.ui = new GameUi({ app: 'dots', root, outMs: 220 });
    this.camera = new Camera(this.stage);
    this.water = new Water(canvas, this.stage, {
      tap: (x, y) => this.page?.tap?.(x, y, this.stage.bodyAt(...this.stage.toPlane(0, x, y))),
      work: () => {},
      look: () => {},
    });
    const { ui } = this;
    this.title = new TitlePage(ui, this.stage, { look: () => {}, breed: () => {}, puzzles: () => {}, atlas: () => {}, settings: () => void ui.openSettings() });
    this.screens();
    this.stage.onFrame = (dt) => this.frame(dt);
    this.stage.onSeen = () => this.page?.seen?.();
    let later: ReturnType<typeof setTimeout> | undefined;
    this.stage.onResize = () => {
      this.page?.arrange();
      clearTimeout(later);
      later = setTimeout(() => this.lay(true), 260);
    };
  }

  async boot(): Promise<void> {
    await Promise.all([document.fonts.load('800 40px "Jost Variable"', 'DOTS'), document.fonts.load('500 16px "Jost Variable"', 'ěšč'), document.fonts.load('italic 400 20px "Old Standard TT"', 'Život'), document.fonts.load('700 20px "Old Standard TT"', 'Podívat ě')]).catch(() => undefined);
    this.stage.start();
    this.ui.go('titul');
    await wait(80);
    const boot = this.root.querySelector('.boot');
    boot?.classList.add('is-gone');
    setTimeout(() => boot?.remove(), 700);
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
      stage.fill(page.drops(), page.rush ?? 0);
      page.arrange();
    }, again);
  }

  private screens(): void {
    const { ui, save } = this;
    const on = (p: Page): void => {
      this.page = p;
      this.water.release();
      this.lay();
    };
    ui.screen('titul', { el: this.title.el, back: 'exit', enter: () => {
      this.title.show(save.found);
      this.water.enabled = true;
      this.water.camera = null;
      on(this.title);
    } });
    ui.onChange(() => (this.stage.held = ui.covered));
  }
}
