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
  private readonly at: Int32Array;
  private readonly cell: Int32Array;
  /** from here on in the order of the squares: which dot, where, whose, and what works on it */
  private readonly order: Int32Array;
  private readonly sx: Float64Array;
  private readonly sy: Float64Array;
  private readonly sk: Uint8Array;
  private readonly fx: Float64Array;
  private readonly fy: Float64Array;
  private readonly px: Float64Array;
  private readonly py: Float64Array;
  private readonly near: Float64Array;

  constructor(recipe: Recipe, readonly shape: Shape, total: number) {
    const c = pour(recipe, shape, total);
    this.n = c.n;
    this.state = c.state;
    this.kind = c.kind;
    this.dish = dishOf(recipe, shape);
    this.cols = Math.ceil(shape.a * 2) + 4;
    this.rows = Math.ceil(shape.b * 2) + 4;
    this.first = new Int32Array(this.cols * this.rows + 1);
    this.at = new Int32Array(this.first.length);
    this.cell = new Int32Array(this.n);
    this.order = new Int32Array(this.n);
    this.sk = new Uint8Array(this.n);
    [this.sx, this.sy, this.fx, this.fy, this.px, this.py, this.near] = Array.from({ length: 7 }, () => new Float64Array(this.n)) as [Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array];
  }

  /** Other likes under living creatures. */
  become(recipe: Recipe): void {
    this.dish = dishOf(recipe, this.shape);
  }

  /** Dots by squares of one reach, neighbours next to each other in the memory. */
  private sort(): void {
    const { state, kind, first, order, cols, rows, n, shape, at, cell, sx, sy, sk } = this;
    first.fill(0);
    for (let i = 0; i < n; i++) {
      const x = Math.min(cols - 2, Math.max(1, Math.floor(state[i * 4]! - shape.x + shape.a) + 2));
      const y = Math.min(rows - 2, Math.max(1, Math.floor(state[i * 4 + 1]! - shape.y + shape.b) + 2));
      first[(cell[i] = y * cols + x) + 1]!++;
    }
    for (let c = 0; c < cols * rows; c++) first[c + 1]! += first[c]!;
    at.set(first);
    for (let i = 0; i < n; i++) {
      const p = at[cell[i]!]!++;
      order[p] = i;
      sx[p] = state[i * 4]!;
      sy[p] = state[i * 4 + 1]!;
      sk[p] = kind[i * 4]!;
    }
  }

  /** Who pushes and pulls whom. Pushing is made harder by the crowd around, that is why it is kept apart. */
  private look(): void {
    const { first, cols, rows, sx, sy, sk, fx, fy, px, py, near } = this;
    const { matrix, species: S, beta } = this.dish;
    for (const a of [fx, fy, px, py]) a.fill(0);
    near.fill(1);
    const [mid, half] = [(1 + beta) / 2, (1 - beta) / 2];
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        const c = y * cols + x;
        const end = first[c + 1]!;
        for (let p = first[c]!; p < end; p++) {
          const [x0, y0, k0] = [sx[p]!, sy[p]!, sk[p]!];
          // the rest of its own square, the one to the right and three above
          for (let part = 0; part < 3; part++) {
            const from = part === 0 ? p + 1 : part === 1 ? end : first[c + cols - 1]!;
            const to = part === 0 ? end : part === 1 ? first[c + 2]! : first[c + cols + 2]!;
            for (let q = from; q < to; q++) {
              const dx = sx[q]! - x0;
              const dy = sy[q]! - y0;
              const d2 = dx * dx + dy * dy;
              if (d2 >= 1) continue;
              const r = Math.sqrt(d2);
              const w = (1 - d2) * (1 - d2);
              near[p]! += w;
              near[q]! += w;
              if (r < beta) {
                const f = (r / beta - 1) / Math.max(r, 1e-4);
                px[p]! += dx * f;
                py[p]! += dy * f;
                px[q]! -= dx * f;
                py[q]! -= dy * f;
                continue;
              }
              const t = (1 - Math.abs(r - mid) / half) / r;
              const k1 = sk[q]!;
              const f0 = matrix[k0 * S + k1]! * t;
              const f1 = matrix[k1 * S + k0]! * t;
              fx[p]! += dx * f0;
              fy[p]! += dy * f0;
              fx[q]! -= dx * f1;
              fy[q]! -= dy * f1;
            }
          }
        }
      }
    }
  }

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
    const { state, order, fx, fy, near, dish, shape, n, px, py } = this;
    const { kick, friction, dt, thick } = dish;
    const wall = Math.min(0.3, shape.a * 0.2);
    const t = (this.steps / 60) * 0.05;
    const stream = (x: number, y: number): number => {
      const k = 1 - Math.min(1, x ** 4 + y ** 4);
      return k * k * (Math.sin(x * 3.1 + t) * Math.cos(y * 2.7 - t * 0.7) + 0.7 * Math.sin(x * 5.3 - t * 1.3 + 1) * Math.sin(y * 4.6 + t * 0.9));
    };
    for (let i = 0; i < n; i++) {
      const at = order[i]! * 4;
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
