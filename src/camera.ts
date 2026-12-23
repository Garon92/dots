/** Looks at one drop: how near, at which place, and whom it follows. */
import type { Stage } from './stage';

export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class Camera {
  /** the place in the middle of the frame, reaches from the middle of the drop */
  x = 0;
  y = 0;
  zoom = 1;
  /** where it is going; null = it stays */
  private goal: { x: number; y: number; zoom: number; k: number } | null = null;
  /** part of the screen the drop has for itself */
  frame: Frame = { x: 0, y: 0, w: 1, h: 1 };
  most = 7;

  constructor(
    private readonly stage: Stage,
    private readonly dish = 0,
  ) {}

  /** Points in one reach when the whole drop is seen. */
  get fit(): number {
    const s = this.stage.shape(this.dish);
    return Math.min(this.frame.w / (2 * s.a), this.frame.h / (2 * s.b));
  }
  get scale(): number {
    return this.fit * this.zoom;
  }

  /** A new drop: from the middle, whole. */
  reset(frame: Frame): void {
    this.frame = frame;
    this.x = this.y = 0;
    this.zoom = 1;
    this.goal = null;
    this.show();
  }

  show(fade = 1): void {
    const { frame: f, scale } = this;
    this.stage.view(this.dish, { x: f.x + f.w / 2 - this.x * scale, y: f.y + f.h / 2 + this.y * scale, scale, fade });
  }

  /** Nobody gets lost: the middle of the frame stays in the drop. */
  private hold(): void {
    const s = this.stage.shape(this.dish);
    this.zoom = Math.min(this.most, Math.max(1, this.zoom));
    const free = 1 - 1 / this.zoom;
    const [mx, my] = [s.a * free, s.b * free];
    this.x = Math.min(mx, Math.max(-mx, this.x));
    this.y = Math.min(my, Math.max(-my, this.y));
  }

  /** Nearer or further, the place under the finger stays there. */
  zoomAt(k: number, sx: number, sy: number): void {
    this.goal = null;
    const f = this.frame;
    const [dx, dy] = [sx - (f.x + f.w / 2), f.y + f.h / 2 - sy];
    const before = this.scale;
    this.zoom = Math.min(this.most, Math.max(1, this.zoom * k));
    this.x += dx / before - dx / this.scale;
    this.y += dy / before - dy / this.scale;
    this.hold();
    this.show();
  }
  pan(dx: number, dy: number): void {
    this.goal = null;
    this.x -= dx / this.scale;
    this.y += dy / this.scale;
    this.hold();
    this.show();
  }

  /** Swims there on its own. `x`, `y` in reaches from the middle; `k` = how eagerly. */
  go(x: number, y: number, zoom: number, k = 3): void {
    this.goal = { x, y, zoom, k };
  }
  stop(): void {
    this.goal = null;
  }
  get moving(): boolean {
    return !!this.goal;
  }

  tick(dt: number): void {
    const g = this.goal;
    if (!g) return;
    const k = 1 - Math.exp(-dt * g.k);
    this.x += (g.x - this.x) * k;
    this.y += (g.y - this.y) * k;
    this.zoom *= (g.zoom / this.zoom) ** k;
    this.hold();
    if (Math.abs(g.zoom / this.zoom - 1) < 0.002 && Math.hypot(g.x - this.x, g.y - this.y) < 0.004) this.goal = null;
    this.show();
  }
}
