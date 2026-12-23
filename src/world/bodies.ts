/**
 * Finds the creatures in a drop: the same soft map the microscope draws jelly from, cut at the same height, so a body
 * here is exactly a body in the picture. `Watcher` keeps an eye on them from one look to the next and knows who is who.
 */
import type { Snapshot } from '../sim/sim';

/** width of the hump one dot makes, in reaches, and how high the map must be for a body */
export const JELLY = { r: 0.4, level: 2.3 };
const CELL = 0.1;
const NOBODY = -1;

export interface Body {
  /** stays the same as long as the creature lives */
  id: number;
  dish: number;
  /** how many dots */
  n: number;
  x: number;
  y: number;
  /** reaches per second */
  vx: number;
  vy: number;
  /** turns to the left, radians per second */
  spin: number;
  /** how much it stirs inside, reaches per second */
  boil: number;
  /** radius of a circle of the same area */
  r: number;
  /** the furthest dot */
  far: number;
  /** 1 = circle, less = the skin is longer than it has to be */
  round: number;
  /** length : width */
  long: number;
  /** direction of the longer side */
  angle: number;
  /** share of the biggest hole in the whole */
  hole: number;
  /** dots of every colour */
  counts: number[];
  /** colours that matter */
  colors: number;
  /** how far apart the colours are from the middle out: 0 = mixed, over 0.3 = layers */
  layers: number;
  /** how many times the colour changes along the longer side */
  stripes: number;
  /** colour in the middle and on the surface */
  core: number;
  coat: number;
  /** seconds since it was first seen */
  age: number;
  /** how many bodies the dots of this one came from last time, and whether it broke off a bigger one */
  merged: boolean;
  split: boolean;
  /** numbers of its dots */
  dots: Uint32Array;
}

export interface Plane {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Colours that can be seen on it, the most common one first. */
export const colorsOf = (b: Pick<Body, 'counts' | 'n'>): number[] =>
  b.counts.map((n, i) => ({ n, i })).filter((c) => c.n > b.n * 0.12).sort((p, q) => q.n - p.n).map((c) => c.i);

interface Raw extends Omit<Body, 'id' | 'age' | 'merged' | 'split'> {
  label: number;
}

/** Work space that is kept between looks. */
class Desk {
  map = new Float32Array(0);
  label = new Int32Array(0);
  queue = new Int32Array(0);
  owner = new Int32Array(0);
  size(cells: number, dots: number): void {
    if (this.map.length < cells) {
      this.map = new Float32Array(cells);
      this.label = new Int32Array(cells);
      this.queue = new Int32Array(cells);
    }
    if (this.owner.length < dots) this.owner = new Int32Array(dots);
  }
}
const desk = new Desk();

/**
 * One look. `dt` of every dish turns speeds into reaches per second. Smaller groups than `least` dots are nobody.
 * Returns the bodies; `owner` says for every dot which of them it belongs to (−1 = swims alone).
 */
export function findBodies(s: Snapshot, plane: Plane, dt: readonly number[], least = 5): { bodies: Raw[]; owner: Int32Array } {
  const W = Math.ceil(plane.w / CELL) + 10;
  const H = Math.ceil(plane.h / CELL) + 10;
  const x0 = plane.x - 5 * CELL;
  const y0 = plane.y - 5 * CELL;
  desk.size(W * H, s.n);
  const { map, label, queue, owner } = desk;
  map.fill(0, 0, W * H);
  label.fill(NOBODY, 0, W * H);
  owner.fill(NOBODY, 0, s.n);
  const { state, kind } = s;
  const R2 = JELLY.r * JELLY.r;
  const reach = JELLY.r / CELL;
  for (let i = 0; i < s.n; i++) {
    if (kind[i * 4]! > 7) continue;
    const gx = (state[i * 4]! - x0) / CELL;
    const gy = (state[i * 4 + 1]! - y0) / CELL;
    const c0 = Math.max(0, Math.ceil(gx - reach));
    const c1 = Math.min(W - 1, Math.floor(gx + reach));
    const r0 = Math.max(0, Math.ceil(gy - reach));
    const r1 = Math.min(H - 1, Math.floor(gy + reach));
    for (let r = r0; r <= r1; r++) {
      const dy = (r - gy) * CELL;
      const row = r * W;
      for (let c = c0; c <= c1; c++) {
        const dx = (c - gx) * CELL;
        const q = 1 - (dx * dx + dy * dy) / R2;
        if (q > 0) map[row + c]! += q * q * q;
      }
    }
  }
  const { level } = JELLY;
  const side = [-1, 1, -W, W];
  // bodies: connected places above the level
  let bodies = 0;
  for (let i = 0; i < W * H; i++) {
    if (map[i]! < level || label[i] !== NOBODY) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    label[i] = bodies;
    while (head < tail) {
      const c = queue[head++]!;
      for (let k = 0; k < 4; k++) {
        const d = c + side[k]!;
        if (d >= 0 && d < W * H && label[d] === NOBODY && map[d]! >= level) {
          label[d] = bodies;
          queue[tail++] = d;
        }
      }
    }
    bodies++;
  }
  const area = new Float64Array(bodies);
  const skin = new Float64Array(bodies);
  for (let i = 0; i < W * H; i++) if (label[i]! >= 0) area[label[i]!]! += CELL * CELL;
  // the length of the skin, square by square, and the area between the cells more exactly
  const cut = (a: number, b: number): number => (level - a) / (b - a);
  for (let r = 0; r < H - 1; r++) {
    for (let c = 0; c < W - 1; c++) {
      const i = r * W + c;
      const a = map[i]!;
      const b = map[i + 1]!;
      const d = map[i + W]!;
      const e = map[i + W + 1]!;
      const k = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) | (d >= level ? 4 : 0) | (e >= level ? 8 : 0);
      if (k === 0 || k === 15) continue;
      const pts: number[] = [];
      if ((k & 1) !== (k & 2) >> 1) pts.push(cut(a, b), 0);
      if ((k & 2) >> 1 !== (k & 8) >> 3) pts.push(1, cut(b, e));
      if ((k & 4) >> 2 !== (k & 8) >> 3) pts.push(cut(d, e), 1);
      if ((k & 1) !== (k & 4) >> 2) pts.push(0, cut(a, d));
      const who = k & 1 ? label[i]! : k & 2 ? label[i + 1]! : k & 4 ? label[i + W]! : label[i + W + 1]!;
      for (let p = 0; p + 3 < pts.length; p += 4) skin[who]! += Math.hypot(pts[p]! - pts[p + 2]!, pts[p + 1]! - pts[p + 3]!) * CELL;
    }
  }
  // holes: water that cannot be reached from the table
  const hole = new Float64Array(bodies);
  const flood = (from: number, mark: number): { cells: number; next: number } => {
    let head = 0;
    let tail = 0;
    let next = NOBODY;
    queue[tail++] = from;
    label[from] = mark;
    while (head < tail) {
      const c = queue[head++]!;
      for (let k = 0; k < 4; k++) {
        const d = c + side[k]!;
        if (d < 0 || d >= W * H) continue;
        if (label[d] === NOBODY) {
          label[d] = mark;
          queue[tail++] = d;
        } else if (label[d]! >= 0) next = label[d]!;
      }
    }
    return { cells: tail, next };
  };
  flood(0, -2);
  for (let i = 0; i < W * H; i++) {
    if (label[i] !== NOBODY) continue;
    const { cells, next } = flood(i, -3);
    if (next >= 0) hole[next] = Math.max(hole[next]!, cells * CELL * CELL);
  }
  // whose is every dot: the highest place around it
  const n = new Uint32Array(bodies);
  for (let i = 0; i < s.n; i++) {
    if (kind[i * 4]! > 7) continue;
    const c = Math.round((state[i * 4]! - x0) / CELL);
    const r = Math.round((state[i * 4 + 1]! - y0) / CELL);
    let best = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const j = (r + dr) * W + c + dc;
        if (j < 0 || j >= W * H) continue;
        if (label[j]! >= 0 && map[j]! > best) {
          best = map[j]!;
          owner[i] = label[j]!;
        }
      }
    }
    if (owner[i]! >= 0) n[owner[i]!]!++;
  }
  const start = new Uint32Array(bodies + 1);
  for (let b = 0; b < bodies; b++) start[b + 1] = start[b]! + n[b]!;
  const list = new Uint32Array(start[bodies]!);
  const at = start.slice();
  for (let i = 0; i < s.n; i++) if (owner[i]! >= 0) list[at[owner[i]!]!++] = i;

  const out: Raw[] = [];
  const renamed = new Int32Array(bodies).fill(NOBODY);
  for (let b = 0; b < bodies; b++) {
    if (n[b]! < least) continue;
    const dots = list.slice(start[b]!, start[b + 1]!);
    renamed[b] = out.length;
    out.push(measure(b, dots, s, area[b]!, skin[b]!, hole[b]!, dt));
  }
  for (let i = 0; i < s.n; i++) if (owner[i]! >= 0) owner[i] = renamed[owner[i]!]!;
  return { bodies: out, owner };
}

function measure(label: number, dots: Uint32Array, s: Snapshot, area: number, skin: number, hole: number, dts: readonly number[]): Raw {
  const { state, kind } = s;
  const n = dots.length;
  const dish = kind[dots[0]! * 4 + 1]!;
  const k = (dts[dish] ?? 0.55) * 60;
  let [x, y, vx, vy] = [0, 0, 0, 0];
  const counts = new Array<number>(8).fill(0);
  for (const i of dots) {
    x += state[i * 4]!;
    y += state[i * 4 + 1]!;
    vx += state[i * 4 + 2]!;
    vy += state[i * 4 + 3]!;
    counts[kind[i * 4]!]!++;
  }
  x /= n;
  y /= n;
  vx /= n;
  vy /= n;
  let [xx, xy, yy, turn, far, spread] = [0, 0, 0, 0, 0, 0];
  const radii = new Array<number>(8).fill(0);
  for (const i of dots) {
    const dx = state[i * 4]! - x;
    const dy = state[i * 4 + 1]! - y;
    const d2 = dx * dx + dy * dy;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
    turn += dx * (state[i * 4 + 3]! - vy) - dy * (state[i * 4 + 2]! - vx);
    const d = Math.sqrt(d2);
    spread += d;
    radii[kind[i * 4]!]! += d;
    if (d > far) far = d;
  }
  const inertia = xx + yy;
  const spin = inertia > 1e-6 ? turn / inertia : 0;
  let boil = 0;
  for (const i of dots) {
    const dx = state[i * 4]! - x;
    const dy = state[i * 4 + 1]! - y;
    boil += (state[i * 4 + 2]! - vx + spin * dy) ** 2 + (state[i * 4 + 3]! - vy - spin * dx) ** 2;
  }
  const mean = (xx + yy) / 2;
  const diff = Math.hypot((xx - yy) / 2, xy);
  const least = Math.max(2, n * 0.1);
  let [core, coat, lo, hi, colors] = [0, 0, 9, -1, 0];
  spread = Math.max(1e-6, spread / n);
  counts.forEach((c, i) => {
    if (c < least) return;
    colors++;
    const d = radii[i]! / c / spread;
    if (d < lo) [lo, core] = [d, i];
    if (d > hi) [hi, coat] = [d, i];
  });
  const angle = Math.atan2(2 * xy, xx - yy) / 2;
  const whole = area + hole;
  return {
    label, dish, n, x, y, vx: vx * k, vy: vy * k, spin: spin * k, boil: Math.sqrt(boil / n) * k,
    r: Math.sqrt(whole / Math.PI), far, round: skin > 0 ? Math.min(1, (4 * Math.PI * area) / (skin * skin)) : 1,
    long: Math.sqrt((mean + diff + 1e-6) / Math.max(1e-6, mean - diff + 1e-6)), angle,
    hole: hole / Math.max(1e-6, whole), counts, colors, layers: colors > 1 ? hi - lo : 0, stripes: colors > 1 ? stripes(dots, s, x, y, angle, far) : 0, core, coat, dots,
  };
}

const SLICE = 0.13;
/** Cuts a body across and counts how often the prevailing colour changes from slice to slice. */
function stripes(dots: Uint32Array, s: Snapshot, x: number, y: number, angle: number, far: number): number {
  const N = Math.min(400, Math.ceil((2 * far) / SLICE) + 1);
  const bins = new Uint16Array(N * 8);
  const cx = Math.cos(angle);
  const cy = Math.sin(angle);
  for (const i of dots) {
    const at = Math.floor(((s.state[i * 4]! - x) * cx + (s.state[i * 4 + 1]! - y) * cy + far) / SLICE);
    if (at >= 0 && at < N) bins[at * 8 + s.kind[i * 4]!]!++;
  }
  let last = -1;
  let changes = 0;
  for (let b = 0; b < N; b++) {
    let [best, most, all] = [-1, 0, 0];
    for (let c = 0; c < 8; c++) {
      const n = bins[b * 8 + c]!;
      all += n;
      if (n > most) [best, most] = [c, n];
    }
    if (all < 2 || most < all * 0.6) continue;
    if (last >= 0 && best !== last) changes++;
    last = best;
  }
  return changes;
}

/** Knows the creatures from the last look again and evens out what jumps. */
export class Watcher {
  bodies: Body[] = [];
  /** id of the body of every dot, −1 = nobody's */
  owner = new Int32Array(0);
  private next = 1;
  private at = 0;

  /** `time` in seconds of the life in the drop. */
  look(s: Snapshot, plane: Plane, dt: readonly number[], time: number): Body[] {
    const { bodies, owner } = findBodies(s, plane, dt);
    const old = new Map(this.bodies.map((b) => [b.id, b]));
    const pass = Math.max(0.02, Math.min(1, time - this.at));
    this.at = time;
    // which of the old ones do its dots come from
    const votes = bodies.map((b) => {
      const v = new Map<number, number>();
      for (const i of b.dots) {
        const id = this.owner[i] ?? NOBODY;
        if (id >= 0) v.set(id, (v.get(id) ?? 0) + 1);
      }
      return v;
    });
    const heirs = new Map<number, { of: number; share: number }>();
    votes.forEach((v, of) => {
      for (const [id, share] of v) if (share > (heirs.get(id)?.share ?? 0)) heirs.set(id, { of, share });
    });
    const ids = bodies.map((b, i) => {
      let id = 0;
      let most = 0;
      let from = 0;
      let split = false;
      for (const [k, share] of votes[i]!) {
        const was = old.get(k);
        if (!was) continue;
        if (share > was.n * 0.3 && share >= 5) from++;
        if (heirs.get(k)!.of === i) {
          if (share > most) [id, most] = [k, share];
        } else if (share > b.n * 0.6 && share > was.n * 0.15) split = true;
      }
      return { id: most > b.n * 0.25 ? id : 0, merged: from > 1, split };
    });
    const mark = new Int32Array(s.n).fill(NOBODY);
    this.bodies = bodies.map((b, i) => {
      const { merged, split } = ids[i]!;
      const id = ids[i]!.id || this.next++;
      const was = old.get(id);
      for (const d of b.dots) mark[d] = id;
      const { label: _, ...rest } = b;
      if (!was) return { ...rest, id, age: 0, merged, split };
      // speeds are taken from where it really got, over about a second
      const k = 1 - Math.exp(-pass / 0.7);
      const mix = (a: number, c: number): number => a + (c - a) * k;
      const jump = merged || Math.abs(was.n - b.n) > b.n * 0.3;
      return {
        ...rest, id, age: was.age + pass, merged, split,
        vx: mix(was.vx, jump ? b.vx : (b.x - was.x) / pass), vy: mix(was.vy, jump ? b.vy : (b.y - was.y) / pass),
        spin: mix(was.spin, b.spin), boil: mix(was.boil, b.boil), round: mix(was.round, b.round), long: mix(was.long, b.long), hole: mix(was.hole, b.hole), layers: mix(was.layers, b.layers), r: mix(was.r, b.r),
      };
    });
    for (let i = 0; i < s.n; i++) if (owner[i] === NOBODY) mark[i] = NOBODY;
    this.owner = mark;
    return this.bodies;
  }
  forget(): void {
    this.bodies = [];
    this.owner = new Int32Array(0);
    this.at = 0;
  }
}
