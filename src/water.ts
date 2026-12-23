/** Hands in the water: fingers, a mouse and a finger that is moved by keys. */
import type { Camera } from './camera';
import type { Touch } from './sim/sim';
import type { Stage } from './stage';

export type Tool = 'hand' | 'pull' | 'swirl' | 'drop' | 'suck' | 'paint';
export const TOOLS: readonly Tool[] = ['hand', 'pull', 'swirl', 'drop', 'suck', 'paint'];
/** how far a tool works, reaches */
const REACH: Record<Tool, number> = { hand: 1.7, pull: 3.6, swirl: 3.2, drop: 0.5, suck: 1.5, paint: 1.3 };

interface Finger {
  id: number;
  x: number;
  y: number;
  /** where and when it came */
  x0: number;
  y0: number;
  t0: number;
  /** speed in points per second */
  vx: number;
  vy: number;
  t: number;
  /** it is working, not just touching */
  works: boolean;
  mouse: boolean;
}

export interface WaterEvents {
  /** a short touch without a movement */
  tap(x: number, y: number): void;
}

/** a finger that has not moved further than this only wants to know who it is */
const STILL = 9;
const SOON = 320;

export class Water {
  tool: Tool = 'hand';
  color = 0;
  /** where the drop is looked at from; without it two fingers mean two hands */
  camera: Camera | null = null;
  enabled = false;
  private readonly fingers = new Map<number, Finger>();
  /** two fingers on the glass */
  private pinch: { d: number; x: number; y: number } | null = null;
  private pinched = false;
  private panning = false;
  /** the last place of a mouse over the water */
  hover: { x: number; y: number } | null = null;
  /** what the hands are doing, for the ear: `push` 0 … 1, `x` −1 … 1 */
  readonly hands: { tool: Tool | null; push: number; x: number } = { tool: null, push: 0, x: 0 };
  /** a finger moved by keys, points */
  ghost: { x: number; y: number; down: boolean; vx: number; vy: number } | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly stage: Stage,
    private readonly on: WaterEvents,
  ) {
    const at = (e: PointerEvent): [number, number] => [e.clientX, e.clientY];
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      this.ghost = null;
      canvas.setPointerCapture(e.pointerId);
      const [x, y] = at(e);
      if (e.pointerType === 'mouse' && e.button !== 0) {
        this.panning = true;
      }
      this.fingers.set(e.pointerId, { id: e.pointerId, x, y, x0: x, y0: y, t0: e.timeStamp, vx: 0, vy: 0, t: e.timeStamp, works: false, mouse: e.pointerType === 'mouse' });
      if (this.camera && this.fingers.size === 2) this.grip();
    });
    canvas.addEventListener('pointermove', (e) => {
      const [x, y] = at(e);
      if (e.pointerType === 'mouse') this.hover = { x, y };
      const f = this.fingers.get(e.pointerId);
      if (!f) return;
      const dt = Math.max(1, e.timeStamp - f.t);
      const k = 1 - Math.exp(-dt / 40);
      f.vx += (((x - f.x) / dt) * 1000 - f.vx) * k;
      f.vy += (((y - f.y) / dt) * 1000 - f.vy) * k;
      const [dx, dy] = [x - f.x, y - f.y];
      f.x = x;
      f.y = y;
      f.t = e.timeStamp;
      if (this.pinch) return this.squeeze();
      if (this.panning) {
        this.camera?.pan(dx, dy);
      }
    });
    const up = (e: PointerEvent): void => {
      const f = this.fingers.get(e.pointerId);
      if (!f) return;
      this.fingers.delete(e.pointerId);
      const short = !this.pinched && !this.panning && !f.works && e.timeStamp - f.t0 < SOON && Math.hypot(f.x - f.x0, f.y - f.y0) < STILL;
      if (short && e.type === 'pointerup') this.on.tap(f.x, f.y);
      if (this.fingers.size < 2) this.pinch = null;
      if (!this.fingers.size) this.pinched = this.panning = false;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => (this.hover = null));
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabled || !this.camera) return;
        e.preventDefault();
        // a pinch on a touchpad comes as a wheel with ctrl
        if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX) * 0.6) this.camera.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : e.deltaMode ? 0.06 : 0.0022)), e.clientX, e.clientY);
        else this.camera.pan(-e.deltaX, 0);
      },
      { passive: false },
    );
  }

  private pair(): [Finger, Finger] {
    const [a, b] = [...this.fingers.values()];
    return [a!, b!];
  }
  private grip(): void {
    const [a, b] = this.pair();
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.pinched = true;
  }
  private squeeze(): void {
    const { pinch, camera } = this;
    if (!pinch || !camera) return;
    const [a, b] = this.pair();
    const d = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
    const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    camera.pan(x - pinch.x, y - pinch.y);
    camera.zoomAt(d / Math.max(20, pinch.d), x, y);
    this.pinch = { d, x, y };
  }

  /** Somebody only touches the water, from the keyboard. */
  tap(x: number, y: number): void {
    this.on.tap(x, y);
  }

  /** Everybody lets go. */
  release(): void {
    this.fingers.clear();
    this.pinch = null;
    this.pinched = this.panning = false;
    this.ghost = null;
    this.stage.touches = [];
    this.hands.tool = null;
  }

  private lot = 0;
  /** Every frame: what the fingers do to the dots. */
  tick(dt: number, now: number): void {
    const { stage, tool } = this;
    const touches: Touch[] = [];
    const list: { x: number; y: number; vx: number; vy: number }[] = [];
    if (this.enabled && !this.pinch && !this.panning && !this.pinched) {
      for (const f of this.fingers.values()) {
        // a mouse that stands still sends nothing
        if (now - f.t > 60) f.vx = f.vy = 0;
        if (!f.works) f.works = Math.hypot(f.x - f.x0, f.y - f.y0) >= STILL || (tool !== 'hand' && now - f.t0 > 120) || now - f.t0 > SOON;
        if (f.works) list.push(f);
      }
    }
    const g = this.ghost;
    if (g?.down) list.push(g);
    if (stage.drops.length) {
      const { scale } = stage.viewOf(0);
      // from close by a finger is as big as it looks, not as big as it was
      const near = Math.max(0.4, Math.min(1, (this.camera ? this.camera.fit / scale : 1) ** 0.6));
      for (const f of list) {
        const [x, y] = stage.toPlane(0, f.x, f.y);
        const r = Math.max(REACH[tool] * near, 26 / scale);
        const [vx, vy] = [f.vx / scale / 60, -f.vy / scale / 60];
        const speed = Math.hypot(vx, vy);
        const slow = speed > 0.5 ? 0.5 / speed : 1;
        if (tool === 'drop') this.pour(x, y, dt, near);
        else touches.push({ mode: tool, x, y, r, vx: vx * slow, vy: vy * slow, power: tool === 'hand' ? (speed > 0.004 ? 1 : 0.35) : 1, color: this.color });
      }
    }
    stage.touches = touches;
    const { hands } = this;
    const f0 = list[0];
    hands.tool = f0 ? tool : null;
    const fast = Math.max(0, ...list.map((f) => Math.hypot(f.vx, f.vy))) / (1.5 * Math.min(stage.w, stage.h));
    hands.push += (Math.min(1, fast) - hands.push) * (1 - Math.exp(-dt * 14));
    if (f0) hands.x = (f0.x / stage.w) * 2 - 1;
    const at = list[0] ?? this.hover ?? g;
    stage.attention = at && this.enabled && stage.drops.length ? (([x, y]) => ({ x, y }))(stage.toPlane(0, at.x, at.y)) : null;
  }

  private pour(x: number, y: number, dt: number, near: number): void {
    this.lot += dt * 110;
    while (this.lot >= 1) {
      this.lot--;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 0.34 * near;
      this.stage.add(0, x + Math.cos(a) * r, y + Math.sin(a) * r, this.color);
    }
  }
}
