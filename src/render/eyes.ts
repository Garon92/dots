/**
 * Eyes. Every creature big enough to be looked at looks back.
 *
 * An eye hangs on a few dots of the body and the card reads where they are just now, so it sits in the flesh and turns
 * with it. The processor only decides which dots to hold on to, where to look and when to blink.
 */
import type { Body } from '../world/bodies';
import type { Snapshot } from '../sim/sim';
import { DOTS } from '../sim/sim';
import { LOOKS, type LookId } from './looks';
import { Program, type GL, type Tex } from './gl';

/** dots one eye holds on to */
const HOLD = 4;
/** they belong together when they are this close, further than the other number they do not */
const [NEAR, LOST] = [0.45, 0.9];
const MOST = 160;
/** floats of one eye in the buffer: dots, offset + size, gaze + lid + fade, colour + wide */
const SIZE = 16;
/** reaches in one piece of a slice across a head */
const BIN = 0.08;
/** smaller bodies are too small for eyes */
const LEAST = 16;

const VS = `
${DOTS}
layout(location = 0) in vec4 aHold;
layout(location = 1) in vec4 aPlace;
layout(location = 2) in vec4 aLook;
layout(location = 3) in vec4 aCol;
uniform vec2 uView;
uniform float uPx;
uniform float uAhead;
uniform float uBlur;
out vec2 vP;
flat out vec4 vLook;
flat out vec4 vCol;
flat out float vR;
void main() {
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  vP = vec2(0.0);
  vLook = vCol = vec4(0.0);
  vR = 1.0;
  uint d = texelFetch(uKind, spot(int(aHold.x)), 0).g;
  vec4 view = dish(d, 22);
  float r = aPlace.z * view.z, small = r / uPx;
  float fade = aLook.w * smoothstep(1.9, 3.1, small) * view.w * (1.0 - smoothstep(1.0, 5.0, uBlur / uPx));
  if (fade <= 0.0) return;
  float ahead = dish(d, 17).z * uAhead;
  vec2 q[${HOLD}];
  for (int i = 0; i < ${HOLD}; i++) { vec4 s = dot_(spot(int(aHold[i]))); q[i] = s.xy + s.zw * ahead; }
  // a dot that was torn away from the others does not take the eye along
  int m = 0;
  float least = 1e9;
  for (int i = 0; i < ${HOLD}; i++) {
    float all = 0.0;
    for (int j = 0; j < ${HOLD}; j++) all += distance(q[i], q[j]);
    if (all < least) { least = all; m = i; }
  }
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${HOLD}; i++) sum += vec3(q[i], 1.0) * (1.0 - smoothstep(${NEAR.toFixed(2)}, ${LOST.toFixed(2)}, distance(q[i], q[m])));
  vec2 p = sum.xy / sum.z + aPlace.xy;
  vP = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * (1.25 + 1.5 * uPx / r);
  vLook = vec4(aLook.xyz, fade);
  vCol = aCol;
  vR = r;
  vec2 c = (p - dish(d, 16).xy) * view.z + view.xy + vP * r;
  gl_Position = vec4(c / uView * 2.0 - 1.0, 0.0, 1.0);
}`;
const FS = `
in vec2 vP;
flat in vec4 vLook;
flat in vec4 vCol;
flat in float vR;
uniform vec3 uWhite;
uniform vec3 uPupil;
uniform vec3 uLine;
uniform float uLid;
uniform float uPx;
out vec4 o;
void main() {
  float aa = 0.8 / vR, r = length(vP);
  float ball = smoothstep(1.0 + aa, 1.0 - aa, r);
  float wall = max(0.09, 0.8 * uPx / vR);
  // white, a little darker below the brow
  vec3 c = uWhite * (0.94 - 0.16 * smoothstep(-0.2, 1.0, vP.y) - 0.1 * r * r);
  vec2 g = vLook.xy * 0.4;
  float squeeze = 1.0 - 0.22 * dot(vLook.xy, vLook.xy);
  vec2 q = vP - g;
  vec2 dir = normalize(vLook.xy + 1e-4);
  q += dir * dot(q, dir) * (1.0 / squeeze - 1.0);
  float e = length(q), size = vCol.w;
  vec3 iris = mix(vCol.rgb, uPupil, 0.45 + 0.35 * smoothstep(0.1, -0.5, q.y));
  c = mix(c, iris, smoothstep(size * 1.38 + aa, size * 1.38 - aa, e));
  c = mix(c, uPupil, smoothstep(size + aa, size - aa, e));
  c = mix(c, uWhite, smoothstep(0.17 + aa, 0.17 - aa, length(vP - g * 0.8 - vec2(-0.2, 0.26))));
  c = mix(c, uWhite, 0.7 * smoothstep(0.08 + aa, 0.08 - aa, length(vP - g * 0.8 - vec2(0.17, -0.2))));
  // lids meet a little below the middle
  float lid = vLook.z;
  float up = mix(1.12, -0.3, lid) - vP.x * vP.x * mix(0.35, -0.22, lid);
  float down = mix(-1.15, -0.3, smoothstep(0.55, 1.0, lid)) + vP.x * vP.x * mix(0.5, 0.22, lid);
  float shut = max(smoothstep(up - aa, up + aa, vP.y), smoothstep(down + aa, down - aa, vP.y));
  vec3 skin = vCol.rgb * uLid * (0.82 + 0.3 * vP.y);
  c = mix(c, skin, shut);
  float lash = max(smoothstep(wall + aa, wall - aa, abs(vP.y - up)), smoothstep(wall + aa, wall - aa, abs(vP.y - down)) * smoothstep(0.6, 1.0, lid));
  c = mix(c, uLine, lash * smoothstep(0.02, 0.1, lid));
  // a closed eye is only a line in the skin
  c = mix(c, uLine, smoothstep(1.0 - wall - aa, 1.0 - wall + aa, r) * (1.0 - 0.82 * smoothstep(0.8, 1.0, lid)));
  float a = ball * vLook.w;
  o = vec4(c * a, a);
}`;

interface Pair {
  hold: Int32Array;
  /** offset of both eyes that is on its way to nothing */
  off: [number, number, number, number];
  r: number;
  /** where it looks and where it wants to look */
  gx: number;
  gy: number;
  tx: number;
  ty: number;
  glance: number;
  blink: number;
  lid: number;
  nap: number;
  fade: number;
  /** where a long body had its head */
  hx?: number;
  hy?: number;
  wide: number;
  col: [number, number, number];
  body: Body | null;
  seen: number;
}

interface Places {
  a: readonly [number, number];
  b: readonly [number, number];
  r: number;
  long: boolean;
}

export interface Attention {
  /** something worth looking at, in the plane */
  x: number;
  y: number;
}

export class Eyes {
  private readonly program: Program;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private readonly data = new Float32Array(MOST * SIZE);
  private n = 0;
  private readonly pairs = new Map<number, Pair>();
  /** across a head, see places() */
  private readonly slice = new Uint8Array(64);
  on = true;

  constructor(readonly gl: GL) {
    this.program = new Program(gl, 'eyes', VS, FS);
    this.vao = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SIZE * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  forget(): void {
    this.pairs.clear();
    this.n = 0;
  }

  /** After every look at the drop: who has eyes and which dots they hold on to. `owner` = id of the body of every dot. */
  meet(bodies: readonly Body[], owner: Int32Array, s: Snapshot, colors: (dish: number, species: number) => readonly [number, number, number], time: number): void {
    for (const p of this.pairs.values()) p.body = null;
    const chosen = bodies.filter((b) => b.n >= LEAST && b.age > 0.5).sort((a, b) => b.n - a.n).slice(0, MOST / 2);
    for (const b of chosen) {
      let p = this.pairs.get(b.id);
      if (!p) {
        p = { hold: new Int32Array(HOLD * 2).fill(-1), off: [0, 0, 0, 0], r: 0, gx: 0, gy: 0, tx: 0, ty: 0, glance: 0, blink: time + Math.random() * 3, lid: 1, nap: time + 2 + Math.random() * 5, fade: 0, wide: 0.5, col: [1, 1, 1], body: null, seen: time };
        this.pairs.set(b.id, p);
      }
      p.body = b;
      p.seen = time;
      const c = colors(b.dish, b.coat);
      p.col = [c[0], c[1], c[2]];
      this.hold(p, b, s, owner);
    }
  }

  /** Where the eyes belong: next to each other in a round body, at one end of a long or a torn one. */
  private places(p: Pair, b: Body, s: Snapshot): Places {
    const { state } = s;
    let long = b.long > 1.55 || b.hole > 0.04;
    if (!long && b.round < 0.7) {
      // nobody at home in the middle: a crescent
      long = !b.dots.some((d) => (state[d * 4]! - b.x) ** 2 + (state[d * 4 + 1]! - b.y) ** 2 < 0.09);
    }
    if (!long) {
      const wide = b.r * (b.round < 0.7 ? 0.8 : 1);
      const r = Math.min(0.5, Math.max(0.11, wide * 0.235));
      const w = r * 1.22;
      return { a: [b.x - w, b.y + wide * 0.12], b: [b.x + w, b.y + wide * 0.12], r, long };
    }
    // the two ends
    const end = (x: number, y: number): number => {
      let [far, at] = [-1, b.dots[0]!];
      for (const d of b.dots) {
        const q = (state[d * 4]! - x) ** 2 + (state[d * 4 + 1]! - y) ** 2;
        if (q > far) [far, at] = [q, d];
      }
      return at;
    };
    const one = end(b.x, b.y);
    const two = end(state[one * 4]!, state[one * 4 + 1]!);
    const [ax, ay, bx, by] = [state[one * 4]!, state[one * 4 + 1]!, state[two * 4]!, state[two * 4 + 1]!];
    // it swims with the head first, otherwise the head stays where it was
    const along = b.vx * (ax - bx) + b.vy * (ay - by);
    const near = p.hx === undefined ? 0 : Math.hypot(bx - p.hx, by - p.hy!) - Math.hypot(ax - p.hx, ay - p.hy!);
    const first = Math.abs(along) > 0.35 * Math.hypot(ax - bx, ay - by) ? along > 0 : near !== 0 ? near > 0 : true;
    const [ex, ey] = first ? [ax, ay] : [bx, by];
    [p.hx, p.hy] = [ex, ey];
    const girth = Math.min(b.r, Math.max(0.25, (b.r * b.r * 1.5) / Math.max(0.3, b.far)));
    let [mx, my, n] = [0, 0, 0];
    const reach = (girth * 1.5) ** 2;
    for (const d of b.dots) {
      const [x, y] = [state[d * 4]!, state[d * 4 + 1]!];
      if ((x - ex) ** 2 + (y - ey) ** 2 > reach) continue;
      mx += x;
      my += y;
      n++;
    }
    mx /= n;
    my /= n;
    const len = Math.hypot(ex - mx, ey - my) || 1;
    const [ux, uy] = [(ex - mx) / len, (ey - my) / len];
    // how wide the head is there: from the middle to both sides as far as the flesh goes without a gap
    const flesh = this.slice.fill(0);
    const mid = flesh.length >> 1;
    for (const d of b.dots) {
      const [x, y] = [state[d * 4]! - mx, state[d * 4 + 1]! - my];
      if (Math.abs(x * ux + y * uy) < 0.25) flesh[Math.max(0, Math.min(flesh.length - 1, mid + Math.floor((y * ux - x * uy) / BIN)))] = 1;
    }
    let [left, right] = [mid, mid];
    while (left > 0 && (flesh[left - 1] || flesh[left - 2])) left--;
    while (right < flesh.length - 1 && (flesh[right + 1] || flesh[right + 2])) right++;
    const across = Math.min(girth * 1.3, ((right - left + 1) * BIN) / 2);
    // a head that is thicker on one side has its eyes in the middle of it, not in the middle of the body
    const shift = Math.max(-girth, Math.min(girth, ((left + right + 1) / 2 - mid) * BIN));
    mx -= uy * shift;
    my += ux * shift;
    const r = Math.min(0.42, Math.max(0.1, Math.min(girth * 0.27, across * 0.44)));
    const w = r * 1.18;
    // the left one stays on the left
    const k = -uy * w > 0 ? -1 : 1;
    return { a: [mx - uy * w * k, my + ux * w * k], b: [mx + uy * w * k, my - ux * w * k], r, long };
  }

  /** Where an eye is without its offset, the same way the card finds it. */
  private middle(p: Pair, s: Snapshot, eye: number): [number, number] {
    const q = Array.from({ length: HOLD }, (_, i) => {
      const d = p.hold[eye * HOLD + i]!;
      return [s.state[d * 4]!, s.state[d * 4 + 1]!] as const;
    });
    const gap = (a: readonly [number, number], b: readonly [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let [m, least] = [q[0]!, 1e9];
    for (const a of q) {
      const all = q.reduce((n, b) => n + gap(a, b), 0);
      if (all < least) [m, least] = [a, all];
    }
    let [x, y, n] = [0, 0, 0];
    for (const a of q) {
      const t = Math.min(1, Math.max(0, (gap(a, m) - LOST) / (NEAR - LOST)));
      const k = t * t * (3 - 2 * t);
      x += a[0] * k;
      y += a[1] * k;
      n += k;
    }
    return [x / n, y / n];
  }

  private hold(p: Pair, b: Body, s: Snapshot, owner: Int32Array): void {
    const want = this.places(p, b, s);
    p.r = p.r ? p.r + (want.r - p.r) * 0.2 : want.r;
    const fresh = p.hold[0]! < 0;
    if (!fresh) {
      const [ax, ay] = this.middle(p, s, 0);
      const [bx, by] = this.middle(p, s, 1);
      const apart = Math.hypot(ax - bx, ay - by) / (Math.hypot(want.a[0] - want.b[0], want.a[1] - want.b[1]) || 1);
      const off = Math.hypot((ax + bx - want.a[0] - want.b[0]) / 2, (ay + by - want.a[1] - want.b[1]) / 2);
      // a turning body may carry its eyes around, only not out of the flesh
      const free = want.long ? p.r * 2.6 : Math.max(p.r * 1.6, b.r * 0.42);
      if (apart > 0.72 && apart < 1.5 && off < free && p.hold.every((d) => owner[d] === b.id)) return;
      // both eyes are the same, so they never have to cross: each one goes to the nearer place
      const far = (at: readonly [number, number], x: number, y: number): number => Math.hypot(at[0] - x, at[1] - y);
      const swap = far(want.b, ax, ay) + far(want.a, bx, by) < far(want.a, ax, ay) + far(want.b, bx, by);
      this.grab(p, b, s, 0, swap ? want.b : want.a, [ax + p.off[0], ay + p.off[1]]);
      this.grab(p, b, s, 1, swap ? want.a : want.b, [bx + p.off[2], by + p.off[3]]);
      return;
    }
    this.grab(p, b, s, 0, want.a, null);
    this.grab(p, b, s, 1, want.b, null);
  }

  /** Takes the dots closest to a place; whatever the eye would jump by turns into an offset. */
  private grab(p: Pair, b: Body, s: Snapshot, eye: number, at: readonly [number, number], was: [number, number] | null): void {
    const best = new Array<number>(HOLD).fill(-1);
    const far = new Array<number>(HOLD).fill(1e9);
    for (const d of b.dots) {
      const q = (s.state[d * 4]! - at[0]) ** 2 + (s.state[d * 4 + 1]! - at[1]) ** 2;
      if (q >= far[HOLD - 1]!) continue;
      let i = HOLD - 1;
      while (i > 0 && far[i - 1]! > q) {
        far[i] = far[i - 1]!;
        best[i] = best[i - 1]!;
        i--;
      }
      far[i] = q;
      best[i] = d;
    }
    for (let i = 0; i < HOLD; i++) p.hold[eye * HOLD + i] = best[i]! >= 0 ? best[i]! : best[0]!;
    if (!was) {
      p.off[eye * 2] = p.off[eye * 2 + 1] = 0;
      return;
    }
    const [x, y] = this.middle(p, s, eye);
    const [ox, oy] = [was[0] - x, was[1] - y];
    const len = Math.hypot(ox, oy);
    const k = len > 1.2 ? 0 : 1;
    p.off[eye * 2] = ox * k;
    p.off[eye * 2 + 1] = oy * k;
  }

  /** Every frame. `dt` in seconds of the audience, not of the drop. */
  live(dt: number, time: number, attention: Attention | null): void {
    const { data } = this;
    let n = 0;
    for (const [id, p] of this.pairs) {
      const b = p.body;
      p.fade += (b && this.on ? 1 : -1) * dt * 3.5;
      if (p.fade <= 0 && (!b || time - p.seen > 2)) {
        this.pairs.delete(id);
        continue;
      }
      p.fade = Math.min(1, Math.max(0, p.fade));
      const slow = Math.exp(-dt * 5);
      for (let i = 0; i < 4; i++) p.off[i]! *= slow;
      if (b) this.behave(p, b, time, attention);
      const k = 1 - Math.exp(-dt * 14);
      p.gx += (p.tx - p.gx) * k;
      p.gy += (p.ty - p.gy) * k;
      const blinking = time > p.blink && time < p.blink + 0.13;
      if (time > p.blink + 0.13) p.blink = time + (Math.random() < 0.18 ? 0.12 : 1.6 + Math.random() * 4.5);
      const speed = b ? Math.hypot(b.vx, b.vy) : 0;
      const wild = b ? Math.min(1, b.boil / 4) : 0;
      const asleep = time > p.nap;
      const rest = blinking || asleep ? 1 : Math.max(0, 0.34 - speed * 0.7 - wild);
      p.lid += (rest - p.lid) * (1 - Math.exp(-dt * (blinking ? 45 : asleep ? 4 : 16)));
      p.wide += ((asleep ? 0.5 : 0.52 - 0.2 * wild) - p.wide) * (1 - Math.exp(-dt * 6));
      if (n + 2 > MOST) continue;
      for (let e = 0; e < 2; e++) {
        const o = n++ * SIZE;
        for (let i = 0; i < HOLD; i++) data[o + i] = p.hold[e * HOLD + i]!;
        data[o + 4] = p.off[e * 2]!;
        data[o + 5] = p.off[e * 2 + 1]!;
        data[o + 6] = p.r * (0.6 + 0.4 * p.fade);
        data[o + 8] = p.gx;
        data[o + 9] = p.gy;
        data[o + 10] = p.lid;
        data[o + 11] = p.fade;
        data.set(p.col, o + 12);
        data[o + 15] = p.wide;
      }
    }
    this.n = n;
  }

  private behave(p: Pair, b: Body, time: number, at: Attention | null): void {
    const speed = Math.hypot(b.vx, b.vy);
    if (at) {
      const [dx, dy] = [at.x - b.x, at.y - b.y];
      const d = Math.hypot(dx, dy);
      if (d < 7 + b.r) {
        const k = Math.min(1, d / (b.r * 0.8 + 0.2)) / Math.max(d, 1e-3);
        p.tx = dx * k;
        p.ty = dy * k;
        // somebody is near: no time to sleep
        if (d < 4 + b.r) p.nap = Math.max(p.nap, time + 3 + Math.random() * 4);
        p.glance = time + 0.4;
        return;
      }
    }
    if (speed > 0.35 || Math.abs(b.spin) > 0.8) p.nap = Math.max(p.nap, time + 4 + Math.random() * 6);
    if (time > p.nap + 14 + (b.id % 9)) p.nap = time + 5 + Math.random() * 9;
    if (time < p.glance) return;
    p.glance = time + 0.5 + Math.random() * 2.4;
    if (speed > 0.3 && Math.random() < 0.7) [p.tx, p.ty] = [(b.vx / speed) * 0.85, (b.vy / speed) * 0.85];
    else {
      const a = Math.random() * Math.PI * 2;
      const k = Math.random() ** 0.5 * 0.9;
      [p.tx, p.ty] = [Math.cos(a) * k, Math.sin(a) * k * 0.8];
    }
  }

  draw(u: { uState: Tex; uKind: Tex; uDish: Tex; uView: readonly [number, number]; uPx: number; uAhead: number; uBlur: number }, look: LookId): void {
    if (!this.n) return;
    const { gl } = this;
    const { eye } = LOOKS[look];
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * SIZE);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.program.use({ ...u, uWhite: eye.white, uPupil: eye.pupil, uLine: eye.line, uLid: eye.lid });
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
    gl.bindVertexArray(null);
  }
}
