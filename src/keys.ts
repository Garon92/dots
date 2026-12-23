/** Keys and gamepads. Over the water a brass ring goes instead of a finger, everywhere else they walk through buttons. */
import type { Camera } from './camera';
import type { GameUi } from './kit/game/ui';
import type { Stage } from './stage';
import { DropPage, LAMPS, TOOL_ORDER } from './ui/drop';
import type { Page } from './ui/page';
import type { Water } from './water';

export interface KeyWorld {
  ui: GameUi;
  stage: Stage;
  water: Water;
  camera: Camera;
  page: Page | null;
  sound(name: string): void;
}
type Way = readonly [number, number];
const WAYS: Record<string, Way> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
/** seconds before a held stick starts to run through buttons, and between its steps */
const [WAIT, STEP] = [0.34, 0.12];
/** a press shorter than this (seconds) without a movement is a tap */
const TAP = 0.3;

export class Keys {
  private readonly held = new Set<string>();
  private readonly ring = document.createElement('i');
  /** place and speed of the ring, points */
  private at = { x: 0, y: 0, vx: 0, vy: 0 };
  private shown = false;
  /** seconds the button is down, and how far the ring got meanwhile */
  private down: { t: number; way: number } | null = null;
  private pad: { was: boolean[]; way: string; t: number; stick: [number, number]; look: [number, number]; zoom: number; press: boolean } = { was: [], way: '', t: 0, stick: [0, 0], look: [0, 0], zoom: 0, press: false };

  constructor(private readonly o: KeyWorld, root: HTMLElement) {
    this.ring.className = 'ghost';
    this.ring.hidden = true;
    root.append(this.ring);
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      if (e.code === 'Space' || e.code === 'Enter') this.lift();
    });
    window.addEventListener('blur', () => this.forget());
    window.addEventListener('pointerdown', () => this.hide(), { capture: true });
  }

  private get drop(): DropPage | null {
    return this.o.page instanceof DropPage && this.o.ui.current === 'kapka' && !this.o.ui.covered ? this.o.page : null;
  }
  /** Keys belong to a button or to a slider somebody has walked to. */
  private get elsewhere(): boolean {
    const el = document.activeElement;
    return el instanceof HTMLElement && el.matches('button, input, a');
  }

  private key(e: KeyboardEvent): void {
    const { drop } = this;
    if (!drop || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).matches?.('input[type="text"]')) return;
    if (drop.watching) {
      if (e.code !== 'Escape') drop.stopWatching();
      return;
    }
    const { code } = e;
    const n = /^(?:Digit|Numpad)([1-6])$/.exec(code);
    const once = (run: () => void): void => {
      e.preventDefault();
      if (!e.repeat) run();
    };
    if (n) return once(() => (this.o.sound('tool'), drop.pick(TOOL_ORDER[Number(n[1]) - 1]!)));
    if (code === 'KeyP') return once(() => drop.hold());
    if (code === 'KeyR') return once(() => drop.toggleRecipe());
    if (code === 'KeyL') return once(() => this.lamp());
    if (code === 'KeyZ') return once(() => drop.shake());
    if (code === 'KeyK') return once(() => drop.startWatching());
    if (code === 'KeyC') return once(() => drop.nextColor());
    if (/^(Equal|Minus|NumpadAdd|NumpadSubtract)$/.test(code)) {
      e.preventDefault();
      this.held.add(code);
      return;
    }
    if (drop.recipe.open) return;
    if (WAYS[code]) {
      if (this.elsewhere && (document.activeElement as HTMLElement).matches('input')) return;
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur?.();
      this.held.add(code);
      this.show();
    } else if ((code === 'Space' || code === 'Enter') && !this.elsewhere) once(() => (this.show(), this.press()));
  }

  private lamp(): void {
    const { drop } = this;
    if (!drop) return;
    const i = LAMPS.findIndex((l) => l.id === this.o.stage.light);
    this.o.sound('lamp');
    drop.shine(LAMPS[(i + 1) % LAMPS.length]!.id);
  }

  // ---------------------------------------------------------------- the ring over the water

  private show(): void {
    if (this.shown) return;
    const { stage } = this.o;
    this.shown = true;
    this.ring.hidden = false;
    const out = this.at.x < 20 || this.at.x > stage.w - 20 || this.at.y < 20 || this.at.y > stage.h - 20;
    if (out) this.at = { x: stage.w / 2, y: stage.h / 2, vx: 0, vy: 0 };
  }
  private hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.ring.hidden = true;
    this.down = null;
    this.held.clear();
    this.o.water.ghost = null;
  }
  private forget(): void {
    this.held.clear();
    this.down = null;
    if (this.o.water.ghost) this.o.water.ghost.down = false;
  }
  private press(): void {
    this.down ??= { t: 0, way: 0 };
  }
  private lift(): void {
    const d = this.down;
    this.down = null;
    if (d && d.t < TAP && d.way < 9) this.o.water.tap(this.at.x, this.at.y);
  }

  /** Every frame. */
  tick(dt: number): void {
    this.gamepad(dt);
    const { drop } = this;
    const { water, stage, camera } = this.o;
    if (!drop || drop.watching) {
      if (this.shown) this.hide();
      return;
    }
    let [wx, wy] = this.pad.stick;
    for (const k of this.held) if (WAYS[k]) [wx, wy] = [wx + WAYS[k][0], wy + WAYS[k][1]];
    const long = Math.hypot(wx, wy);
    if (long > 1) [wx, wy] = [wx / long, wy / long];
    const zoom = (this.held.has('Equal') || this.held.has('NumpadAdd') ? 1 : 0) - (this.held.has('Minus') || this.held.has('NumpadSubtract') ? 1 : 0) + this.pad.zoom;
    if (zoom) camera.zoomAt(Math.exp(zoom * dt * 1.7), this.shown ? this.at.x : stage.w / 2, this.shown ? this.at.y : stage.h / 2);
    if (this.pad.look[0] || this.pad.look[1]) camera.pan(-this.pad.look[0] * dt * 620, -this.pad.look[1] * dt * 620);
    if (!this.shown) return;
    const { at } = this;
    const k = 1 - Math.exp(-dt * 9);
    at.vx += (wx * 560 - at.vx) * k;
    at.vy += (wy * 560 - at.vy) * k;
    const [x, y] = [at.x + at.vx * dt, at.y + at.vy * dt];
    // at the edge the drop moves instead of the ring
    const edge = 46;
    at.x = Math.min(stage.w - edge, Math.max(edge, x));
    at.y = Math.min(stage.h - edge, Math.max(edge, y));
    if (camera.zoom > 1.02 && (x !== at.x || y !== at.y)) camera.pan(at.x - x, at.y - y);
    if (this.down) {
      this.down.t += dt;
      this.down.way += Math.hypot(at.vx, at.vy) * dt;
    }
    const works = !!this.down && (this.down.t > TAP || this.down.way >= 9);
    water.ghost = { x: at.x, y: at.y, vx: at.vx, vy: at.vy, down: works };
    this.ring.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    this.ring.classList.toggle('is-down', !!this.down);
  }

  // ---------------------------------------------------------------- gamepads

  private gamepad(dt: number): void {
    const p = [...(navigator.getGamepads?.() ?? [])].find((x) => x?.connected);
    const { pad } = this;
    if (!p) {
      pad.stick = [0, 0];
      pad.look = [0, 0];
      pad.zoom = 0;
      return;
    }
    const b = p.buttons.map((x) => x.pressed);
    const hit = (k: number): boolean => !!b[k] && !pad.was[k];
    const dead = (v: number): number => (Math.abs(v) < 0.2 ? 0 : v);
    const [x, y] = [dead(p.axes[0] ?? 0) + (b[15] ? 1 : 0) - (b[14] ? 1 : 0), dead(p.axes[1] ?? 0) + (b[13] ? 1 : 0) - (b[12] ? 1 : 0)];
    const { ui } = this.o;
    const { drop } = this;
    if (hit(1)) ui.back();
    if (drop && !drop.recipe.open && !drop.watching && !drop.menuOpen) {
      pad.stick = [x, y];
      pad.look = [dead(p.axes[2] ?? 0), dead(p.axes[3] ?? 0)];
      pad.zoom = (p.buttons[7]?.value ?? 0) - (p.buttons[6]?.value ?? 0);
      if (x || y || hit(0)) this.show();
      if (hit(0)) this.press();
      if (!b[0] && pad.press) this.lift();
      pad.press = !!b[0];
      if (hit(2)) this.lamp();
      if (hit(3)) drop.toggleRecipe();
      if (hit(4) || hit(5)) {
        this.o.sound('tool');
        drop.pick(TOOL_ORDER[(TOOL_ORDER.indexOf(this.o.water.tool) + (b[5] ? 1 : TOOL_ORDER.length - 1)) % TOOL_ORDER.length]!);
      }
      if (hit(9)) drop.hold();
      if (hit(8)) drop.startWatching();
    } else {
      pad.stick = [0, 0];
      pad.look = [0, 0];
      pad.zoom = 0;
      if (drop?.watching && (hit(0) || hit(8) || hit(9))) drop.stopWatching();
      const far = Math.max(Math.abs(x), Math.abs(y)) > (pad.way ? 0.35 : 0.55);
      const way = !far ? '' : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
      pad.t = way === pad.way ? pad.t - dt : WAIT;
      if (way && (way !== pad.way || pad.t <= 0)) {
        if (way === pad.way) pad.t = STEP;
        ui.move({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[way] as [number, number]);
      }
      pad.way = way;
      if (hit(0)) ui.press();
      if (hit(3) && drop?.recipe.open) drop.toggleRecipe();
      // triggers turn whatever has the focus
      const by = (b[7] ? 1 : 0) - (b[6] ? 1 : 0);
      if (by && (hit(6) || hit(7) || (this.slow -= dt) <= 0)) {
        this.slow = 0.09;
        this.turn(by);
      }
    }
    pad.was = b;
  }
  private slow = 0;
  /** One step of a slider or of a bead in the recipe. */
  private turn(by: number): void {
    const el = document.activeElement;
    if (el instanceof HTMLInputElement && el.type === 'range') {
      const step = Number(el.step) || 0.05;
      el.value = String(Number(el.value) + by * Math.max(step, 0.04));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (el?.getAttribute('role') === 'slider') el.dispatchEvent(new KeyboardEvent('keydown', { key: by > 0 ? 'ArrowUp' : 'ArrowDown', bubbles: true }));
  }
}
