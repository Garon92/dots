/**
 * The microscope: draws the drops of a `Sim` the way they are lit.
 *
 *   jelly   every dot adds a soft hump into a small map; where the map is high enough there is a body with a skin
 *   scene   table, water, bodies, dots, eyes – in light that may be brighter than the screen
 *   glow    the bright places spill over
 *   finish  colours for the screen, grain, darker corners
 */
import { DOTS, MAX_DISHES, type Sim } from '../sim/sim';
import type { Eyes } from './eyes';
import { FULL, full, Program, Target, target, type GL } from './gl';
import { JELLY } from '../world/bodies';
import { LOOKS, SHELL, type LookId } from './looks';

export const NOISE = `
float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.03 + 7.1) * 0.25 + noise(p * 4.01 + 3.7) * 0.125 + noise(p * 8.1) * 0.0625; }
`;

const COMMON = `
${DOTS}
uniform vec2 uView;
uniform float uTime;
uniform float uPx;
uniform float uBlur;
`;

/** Soft humps of the jelly map. */
const HUMP_VS = `
${COMMON}
uniform float uAhead;
uniform float uSmall; // points of the canvas in one point of the map
flat out vec3 vCol;
out vec2 vP;
void main() {
  ivec2 at = spot(gl_InstanceID);
  uvec4 k = texelFetch(uKind, at, 0);
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  vP = vec2(0.0);
  vCol = vec3(0.0);
  if (k.r > 7u) return;
  vec4 view = dish(k.g, 22);
  if (view.w <= 0.0) return;
  vec4 s = dot_(at);
  vec2 c = (s.xy + s.zw * dish(k.g, 17).z * uAhead - dish(k.g, 16).xy) * view.z + view.xy;
  float r = max(JELLY_R * view.z, uSmall * 1.5);
  vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vCol = dish(k.g, 24 + int(k.r)).rgb;
  gl_Position = vec4((c + vP * r) / uView * 2.0 - 1.0, 0.0, 1.0);
}`;
const HUMP_FS = `
flat in vec3 vCol;
in vec2 vP;
out vec4 o;
void main() {
  float x = max(0.0, 1.0 - dot(vP, vP));
  float w = x * x * x;
  o = vec4(vCol * w, w);
}`;

/** One quad per drop. */
const DROP_VS = `
${COMMON}
flat out uint vDish;
out vec2 vAt;
void main() {
  uint d = uint(gl_InstanceID);
  vDish = d;
  vec4 view = dish(d, 22), box = dish(d, 16);
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec2 half_ = box.zw * view.z * 1.12 + 24.0 * uPx;
  vec2 c = view.xy + p * half_;
  vAt = c;
  gl_Position = view.w > 0.0 && box.z > 0.0 ? vec4(c / uView * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
}`;

/** The dots themselves. */
const DOT_VS = `
${COMMON}
uniform float uAhead;
out vec2 vP;
flat out vec4 vCol;
flat out vec4 vInfo; // size in points, shape, seed, share of light when out of focus
flat out vec2 vTurn;
void main() {
  ivec2 at = spot(gl_InstanceID);
  uvec4 k = texelFetch(uKind, at, 0);
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  vP = vec2(0.0);
  vCol = vInfo = vec4(0.0);
  vTurn = vec2(1.0, 0.0);
  if (k.r > 7u) return;
  vec4 view = dish(k.g, 22);
  if (view.w <= 0.0) return;
  vec4 s = dot_(at);
  vec4 style = dish(k.g, 23), look = dish(k.g, 24 + int(k.r));
  float seed = float(k.b) / 255.0, age = float(k.a) / 14.0;
  float grow = age >= 1.0 ? 1.0 : 1.0 - pow(1.0 - age, 3.0) * cos(age * 5.0);
  vec2 c = (s.xy + s.zw * dish(k.g, 17).z * uAhead - dish(k.g, 16).xy) * view.z + view.xy;
  float r = max(style.x * view.z * (0.86 + 0.28 * seed), 1.05 * uPx) * grow;
  // a dot that has just been born has no size at all
  float R = max(r + uBlur, 0.02);
  vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float a = seed * 40.0 + uTime * (0.4 + seed) * (k.b % 2u == 0u ? 1.0 : -1.0);
  vTurn = vec2(cos(a), sin(a));
  vCol = vec4(look.rgb, view.w);
  vInfo = vec4(R, look.w, seed, (r * r) / (R * R));
  gl_Position = vec4((c + vP * (R + 1.5)) / uView * 2.0 - 1.0, 0.0, 1.0);
  vP *= (R + 1.5) / R;
}`;

const DOWN_FS = `
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uFirst;
in vec2 at;
out vec4 o;
vec3 take(vec2 d) {
  vec3 c = texture(uFrom, at + d * uTexel).rgb;
  if (uFirst <= 0.0) return c;
  // one broken point would grow into a black hole on the way through all the maps
  c = mix(vec3(0.0), min(c, 64.0), greaterThanEqual(c, vec3(0.0)));
  return c / (1.0 + max(c.r, max(c.g, c.b)) * uFirst);
}
void main() {
  vec3 c = take(vec2(0.0)) * 4.0 + take(vec2(1, 1)) + take(vec2(-1, 1)) + take(vec2(1, -1)) + take(vec2(-1, -1));
  o = vec4(c / 8.0, 1.0);
}`;
const UP_FS = `
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uPart;
in vec2 at;
out vec4 o;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uFrom, at + vec2(-2, 0) * uTexel).rgb + texture(uFrom, at + vec2(2, 0) * uTexel).rgb + texture(uFrom, at + vec2(0, 2) * uTexel).rgb + texture(uFrom, at + vec2(0, -2) * uTexel).rgb;
  c += 2.0 * (texture(uFrom, at + vec2(1, 1) * uTexel).rgb + texture(uFrom, at + vec2(-1, 1) * uTexel).rgb + texture(uFrom, at + vec2(1, -1) * uTexel).rgb + texture(uFrom, at + vec2(-1, -1) * uTexel).rgb);
  o = vec4(c / 12.0 * uPart, 1.0);
}`;

const FINISH_FS = `
${NOISE}
uniform sampler2D uScene;
uniform sampler2D uGlow;
uniform vec2 uView;
uniform float uTime;
uniform float uPx;
uniform float uFlash;
uniform float uLamp;
in vec2 at;
out vec4 o;
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
FINISH
void main() {
  vec3 c = finish(at) * uLamp;
  c = mix(c, vec3(1.0, 0.98, 0.92), uFlash);
  c = srgb(clamp(c, 0.0, 1.0));
  c += (hash1(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0 * 1.6;
  o = vec4(c, 1.0);
}`;

interface Programs {
  table: Program;
  drop: Program;
  dot: Program;
  finish: Program;
}

export class Lens {
  private readonly hump: Program;
  private readonly down: Program;
  private readonly up: Program;
  private readonly looks = new Map<LookId, Programs>();
  private jelly!: Target;
  private scene!: Target;
  private glow: Target[] = [];
  w = 0;
  h = 0;
  /** points of the canvas in one CSS point */
  px = 1;
  look: LookId = 'temne';
  /** out of focus, in CSS points */
  blur = 0;
  flash = 0;
  /** darker for a moment: while another drop or another lamp is on its way */
  dim = 1;
  lamp = 1;
  time = 0;
  eyes: Eyes | null = null;

  constructor(readonly gl: GL) {
    const defs = `#define JELLY_R ${JELLY.r.toFixed(3)}\n#define JELLY_AT ${JELLY.level.toFixed(3)}\n`;
    this.hump = new Program(gl, 'hump', defs + HUMP_VS, HUMP_FS);
    this.down = new Program(gl, 'down', FULL, DOWN_FS);
    this.up = new Program(gl, 'up', FULL, UP_FS);
  }

  private programs(id: LookId): Programs {
    let p = this.looks.get(id);
    if (!p) {
      const { gl } = this;
      const l = LOOKS[id];
      const defs = `#define JELLY_R ${JELLY.r.toFixed(3)}\n#define JELLY_AT ${JELLY.level.toFixed(3)}\n${NOISE}`;
      p = {
        table: new Program(gl, `${id}.table`, FULL, `uniform vec2 uView;\nuniform float uTime;\nuniform float uPx;\nuniform vec2 uShift;\n${defs}\n${l.table}\nin vec2 at;\nout vec4 o;\nvoid main() { o = vec4(table(at * uView), 1.0); }`),
        drop: new Program(gl, `${id}.drop`, DROP_VS, `${COMMON}\nuniform sampler2D uJelly;\n${defs}\n${JELLY_FS}\n${l.drop}`),
        dot: new Program(gl, `${id}.dot`, DOT_VS, `uniform float uPx;\nuniform float uTime;\nin vec2 vP;\nflat in vec4 vCol;\nflat in vec4 vInfo;\nflat in vec2 vTurn;\nout vec4 o;\n${NOISE}\n${SHELL}\n${l.dot}`),
        finish: new Program(gl, `${id}.finish`, FULL, FINISH_FS.replace('FINISH', l.finish)),
      };
      this.looks.set(id, p);
    }
    return p;
  }

  /** Lets the driver prepare another look before somebody asks for it; true = it is ready. */
  prepare(id: LookId): boolean {
    return Object.values(this.programs(id) as unknown as Record<string, Program>).every((p) => p.ready);
  }

  /** Size in points of the canvas. */
  resize(w: number, h: number, px: number): void {
    if (w === this.w && h === this.h && px === this.px) return;
    const { gl } = this;
    this.w = w;
    this.h = h;
    this.px = px;
    this.scene?.free();
    this.jelly?.free();
    for (const t of this.glow) t.free();
    this.scene = target(gl, 'rgba16f', w, h);
    this.small = Math.max(2, Math.round(2.2 * px));
    this.jelly = target(gl, 'rgba16f', w / this.small, h / this.small);
    this.glow = [];
    for (let i = 1, k = 2; i <= 6 && Math.min(w, h) / k > 6; i++, k *= 2) this.glow.push(target(gl, 'rgba16f', w / k, h / k));
  }
  private small = 3;

  draw(sim: Sim, ahead: number, into: Target | null = null): void {
    const { gl, w, h, px, time } = this;
    const p = this.programs(this.look);
    const u = { ...sim.uniforms, uView: [w, h] as const, uTime: time, uPx: px, uBlur: this.blur * px, uAhead: ahead };
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.jelly.clear();
    this.hump.use({ ...u, uSmall: this.small });
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sim.count);

    gl.disable(gl.BLEND);
    this.scene.bind();
    p.table.use({ uView: [w, h], uTime: time, uPx: px, uShift: [0, 0] });
    full(gl);
    gl.enable(gl.BLEND);
    // everything brings its light and says how much of what is behind it stays
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    p.drop.use({ ...u, uJelly: this.jelly.tex });
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, MAX_DISHES);
    p.dot.use(u);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sim.count);
    this.eyes?.draw(u, this.look);
    gl.disable(gl.BLEND);

    let from = this.scene;
    this.glow.forEach((t, i) => {
      t.bind();
      this.down.use({ uFrom: from.tex, uTexel: [1 / from.w, 1 / from.h], uFirst: i === 0 ? 0.12 : 0 });
      full(gl);
      from = t;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.glow.length - 1; i > 0; i--) {
      const a = this.glow[i]!;
      this.glow[i - 1]!.bind();
      this.up.use({ uFrom: a.tex, uTexel: [0.5 / a.w, 0.5 / a.h], uPart: 0.86 });
      full(gl);
    }
    gl.disable(gl.BLEND);
    if (into) into.bind();
    else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
    }
    p.finish.use({ uScene: this.scene.tex, uGlow: this.glow[0]!.tex, uView: [w, h], uTime: time, uPx: px, uFlash: this.flash, uLamp: this.dim * this.lamp });
    full(gl);
  }
}

/** Reads the jelly map: how deep inside a body a point is. */
const JELLY_FS = `
flat in uint vDish;
in vec2 vAt;
out vec4 o;
/** smooth sample, a B-spline in four taps */
vec4 smoothly(vec2 uv) {
  vec2 size = vec2(textureSize(uJelly, 0));
  vec2 p = uv * size - 0.5, f = fract(p), i = p - f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 + 3.0 * f * f * f - 6.0 * f * f) / 6.0;
  vec2 w3 = f * f * f / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3;
  vec2 pa = (i - 0.5 + w1 / a) / size + 0.0, pb = (i + 1.5 + w3 / b) / size;
  return (texture(uJelly, vec2(pa.x, pa.y)) * a.x + texture(uJelly, vec2(pb.x, pa.y)) * b.x) * a.y + (texture(uJelly, vec2(pa.x, pb.y)) * a.x + texture(uJelly, vec2(pb.x, pb.y)) * b.x) * b.y;
}
/** Light around a drop: only outside, and gone before the picture of the drop ends. */
float around(float gap) {
  vec4 view = dish(vDish, 22), box = dish(vDish, 16);
  float m = 22.0 + 0.11 * min(box.z, box.w) * view.z / uPx;
  return step(gap, 0.0) * smoothstep(-m, -0.15 * m, gap);
}
struct Body { float d; vec2 n; vec3 col; float deep; };
/** d = points of the canvas inside of the skin, n = direction to the middle */
Body body(vec2 p) {
  vec2 size = vec2(textureSize(uJelly, 0)), uv = p / uView, e = 1.0 / size;
  vec4 m = smoothly(uv);
  float gx = smoothly(uv + vec2(e.x, 0.0)).a - smoothly(uv - vec2(e.x, 0.0)).a;
  float gy = smoothly(uv + vec2(0.0, e.y)).a - smoothly(uv - vec2(0.0, e.y)).a;
  vec2 g = vec2(gx, gy) * 0.5 * size / uView;
  float len = length(g);
  Body b;
  b.d = (m.a - JELLY_AT) / max(len, 0.0006);
  b.n = g / max(len, 1e-5);
  b.col = m.rgb / max(m.a, 0.02);
  b.deep = m.a;
  return b;
}
`;
