/**
 * The law of src/sim/sim.ts once more, on the processor. It is a lot slower and counts every pair exactly instead of
 * through maps, but it needs no graphics card, so tests and scripts can use it.
 */
import type { Snapshot } from '../src/sim/sim';
import { dishOf, pour, type Shape } from '../src/world/drop';
import type { Recipe } from '../src/world/recipe';

/** the same numbers as in Sim */
const STIFF = 0.025;
const FLOW = 0.0016;

export class Twin {
  readonly n: number;
  readonly state: Float32Array;
  readonly kind: Uint8Array;
  steps = 0;
  private dish: ReturnType<typeof dishOf>;
  private readonly cols: number;
  private readonly rows: number;
  private readonly first: Int32Array;
  private readonly order: Int32Array;
  private readonly fx: Float32Array;
  private readonly fy: Float32Array;
  private readonly near: Float32Array;

  constructor(recipe: Recipe, readonly shape: Shape, total: number) {
    const c = pour(recipe, shape, total);
    this.n = c.n;
    this.state = c.state;
    this.kind = c.kind;
    this.dish = dishOf(recipe, shape);
    this.cols = Math.ceil(shape.a * 2) + 4;
    this.rows = Math.ceil(shape.b * 2) + 4;
    this.first = new Int32Array(this.cols * this.rows + 1);
    this.order = new Int32Array(this.n);
    this.fx = new Float32Array(this.n);
    this.fy = new Float32Array(this.n);
    this.near = new Float32Array(this.n);
  }

  /** Other likes under living creatures. */
  become(recipe: Recipe): void {
    this.dish = dishOf(recipe, this.shape);
  }

  /** Dots by squares of one reach. */
  private sort(): void {
    const { state, first, order, cols, rows, n, shape } = this;
    const cell = (i: number): number => {
      const x = Math.min(cols - 2, Math.max(1, Math.floor(state[i * 4]! - shape.x + shape.a) + 2));
      const y = Math.min(rows - 2, Math.max(1, Math.floor(state[i * 4 + 1]! - shape.y + shape.b) + 2));
      return y * cols + x;
    };
    first.fill(0);
    for (let i = 0; i < n; i++) first[cell(i) + 1]!++;
    for (let c = 0; c < cols * rows; c++) first[c + 1]! += first[c]!;
    const at = first.slice();
    for (let i = 0; i < n; i++) order[at[cell(i)]!++] = i;
  }

  private look(): void {
    const { state, kind, first, order, cols, rows, fx, fy, near, dish } = this;
    const { matrix, species: S, beta } = dish;
    fx.fill(0);
    fy.fill(0);
    near.fill(1);
    const pair = (i: number, j: number): void => {
      const dx = state[j * 4]! - state[i * 4]!;
      const dy = state[j * 4 + 1]! - state[i * 4 + 1]!;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 1) return;
      const r = Math.sqrt(d2);
      const q = (1 - d2) * (1 - d2);
      near[i]! += q;
      near[j]! += q;
      let a: number;
      let b: number;
      if (r < beta) {
        // pushing is made harder by the crowd around the one who is pushed, that is why it is kept apart
        a = b = r / beta - 1;
        const k = 1 / Math.max(r, 1e-4);
        this.px[i]! += dx * k * a;
        this.py[i]! += dy * k * a;
        this.px[j]! -= dx * k * b;
        this.py[j]! -= dy * k * b;
        return;
      }
      const t = (1 - Math.abs(2 * r - 1 - beta) / (1 - beta)) / r;
      a = matrix[kind[i * 4]! * S + kind[j * 4]!]! * t;
      b = matrix[kind[j * 4]! * S + kind[i * 4]!]! * t;
      fx[i]! += dx * a;
      fy[i]! += dy * a;
      fx[j]! -= dx * b;
      fy[j]! -= dy * b;
    };
    this.px.fill(0);
    this.py.fill(0);
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        const c = y * cols + x;
        for (let p = first[c]!; p < first[c + 1]!; p++) {
          const i = order[p]!;
          for (let q = p + 1; q < first[c + 1]!; q++) pair(i, order[q]!);
          for (const o of [c + 1, c + cols - 1, c + cols, c + cols + 1]) for (let q = first[o]!; q < first[o + 1]!; q++) pair(i, order[q]!);
        }
      }
    }
  }
  private readonly px = new Float32Array(200_000);
  private readonly py = new Float32Array(200_000);

  private edge(x: number, y: number): [gap: number, nx: number, ny: number] {
    const { x: cx, y: cy, a, b, round: e } = this.shape;
    const [qx, qy] = [(x - cx) / a, (y - cy) / b];
    const [ax, ay] = [Math.abs(qx) + 1e-3, Math.abs(qy) + 1e-3];
    const s = (ax ** e + ay ** e) ** (1 / e);
    const gx = (ax ** (e - 1) * Math.sign(qx) * s ** (1 - e)) / a;
    const gy = (ay ** (e - 1) * Math.sign(qy) * s ** (1 - e)) / b;
    const len = Math.max(Math.hypot(gx, gy), 1e-5);
    return [(1 - s) / len, gx / len, gy / len];
  }

  step(): void {
    this.steps++;
    this.sort();
    this.look();
    const { state, fx, fy, near, dish, shape, n, px, py } = this;
    const { kick, friction, dt, thick } = dish;
    const wall = Math.min(0.3, shape.a * 0.2);
    const t = (this.steps / 60) * 0.05;
    const stream = (x: number, y: number): number => {
      const k = 1 - Math.min(1, x ** 4 + y ** 4);
      return k * k * (Math.sin(x * 3.1 + t) * Math.cos(y * 2.7 - t * 0.7) + 0.7 * Math.sin(x * 5.3 - t * 1.3 + 1) * Math.sin(y * 4.6 + t * 0.9));
    };
    for (let i = 0; i < n; i++) {
      const at = i * 4;
      const crowd = near[i]!;
      const hard = 1 + crowd * STIFF;
      let ax = fx[i]! + px[i]! * hard;
      let ay = fy[i]! + py[i]! * hard;
      let x = state[at]!;
      let y = state[at + 1]!;
      const [gap, nx, ny] = this.edge(x, y);
      if (gap < wall) {
        const k = (1 - gap / wall) ** 2 * 26;
        ax -= nx * k;
        ay -= ny * k;
      }
      const slow = kick / (1 + crowd * thick * hard);
      let vx = (state[at + 2]! + ax * slow) * friction;
      let vy = (state[at + 3]! + ay * slow) * friction;
      const speed = Math.hypot(vx, vy);
      if (speed > 1) {
        vx /= speed;
        vy /= speed;
      }
      x += vx * dt;
      y += vy * dt;
      const [qx, qy] = [(x - shape.x) / shape.a, (y - shape.y) / shape.b];
      const m = stream(qx, qy);
      x += ((stream(qx, qy + 0.01) - m) / 0.01) * FLOW * (shape.a / shape.b);
      y += ((m - stream(qx + 0.01, qy)) / 0.01) * FLOW;
      const [out, ox, oy] = this.edge(x, y);
      if (out < 0) {
        x += ox * out;
        y += oy * out;
        const k = Math.max(0, vx * ox + vy * oy);
        vx -= ox * k;
        vy -= oy * k;
      }
      state[at] = x;
      state[at + 1] = y;
      state[at + 2] = vx;
      state[at + 3] = vy;
    }
  }
  run(seconds: number): void {
    for (let i = 0; i < seconds * 60; i++) this.step();
  }

  get snapshot(): Snapshot {
    return { state: this.state, kind: this.kind, n: this.n };
  }
  get plane(): { x: number; y: number; w: number; h: number } {
    const { x, y, a, b } = this.shape;
    return { x: x - a - 1, y: y - b - 1, w: 2 * a + 2, h: 2 * b + 2 };
  }
}
