/**
 * The life of the dots, counted on the graphics card.
 *
 * Every step each dot is stamped into two maps with additive blending: how hard it pushes whoever stands close (one map
 * for all) and how strongly it draws whoever stands further away (one tile per colour). Then every dot reads both maps
 * at its own place, multiplies the tiles by its row of the matrix and moves. The price grows with the number of dots
 * only, no matter how tightly they are packed. The maps are shifted by a random part of a cell every step, so nothing
 * lines up with their grid. A third, rough map knows how crowded it is: water gets thick in a crowd, otherwise the
 * strong forces between hundreds of neighbours would throw everybody around.
 *
 * Several drops ("dishes") can live side by side in one plane, further apart than anybody can see.
 *
 * Places and speeds are floats kept as bits in textures of whole numbers. Not every phone can draw into a texture of
 * 32-bit floats, but each one with WebGL 2 can draw into this.
 */
import { FULL, full, Program, Target, texture, type GL, type Tex } from '../render/gl';
import { MAX_SPECIES } from './law';

export const WIDTH = 256;
const DISH_TEXELS = 32;
export const MAX_DISHES = 32;
/** cells per reach */
const PULL = 8;
const PUSH = 20;
const CROWD = 4;
/** what a dot can see plus the shift of the map, in reaches */
const MARGIN = 1.3;
export const DEAD = 255;

export interface DishSpec {
  /** centre in the plane */
  x: number;
  y: number;
  /** half sizes */
  a: number;
  b: number;
  /** 2 = ellipse, more = fuller corners */
  round: number;
  species: number;
  /** species × species: row a, column b = how much a likes b */
  matrix: ArrayLike<number>;
  kick: number;
  friction: number;
  dt: number;
  beta: number;
  /** how much the water thickens per neighbour */
  thick: number;
}

/** A finger or a tool in the water. */
export interface Touch {
  mode: 'hand' | 'pull' | 'swirl' | 'suck' | 'paint';
  x: number;
  y: number;
  r: number;
  /** speed of the finger, reaches per step */
  vx: number;
  vy: number;
  power: number;
  /** colour for painting */
  color?: number;
}
const MODES: Record<Touch['mode'], number> = { hand: 1, pull: 2, swirl: 3, suck: 4, paint: 5 };
export const MAX_TOUCHES = 4;

/** What the processor gets to see: positions a few frames old. */
export interface Snapshot {
  /** x, y, vx, vy */
  state: Float32Array;
  /** species (255 = nobody), dish, seed, age */
  kind: Uint8Array;
  n: number;
}

/** Shared by everything that draws or moves dots. */
export const DOTS = `
uniform usampler2D uState;
uniform usampler2D uKind;
uniform sampler2D uDish;
vec4 dot_(ivec2 at) { return uintBitsToFloat(texelFetch(uState, at, 0)); }
ivec2 spot(int i) { return ivec2(i & ${WIDTH - 1}, i >> ${Math.log2(WIDTH)}); }
vec4 dish(uint d, int i) { return texelFetch(uDish, ivec2(i, int(d)), 0); }
/** Distance to the edge of a drop (positive inside) and the direction out. */
float edge(uint d, vec2 p, out vec2 n) {
  vec4 box = dish(d, 16);
  vec4 more = dish(d, 18);
  vec2 q = (p - box.xy) / box.zw;
  float e = more.x;
  vec2 a = abs(q) + 1e-3; // smaller numbers would vanish in the powers
  float s = pow(pow(a.x, e) + pow(a.y, e), 1.0 / e);
  vec2 g = pow(a, vec2(e - 1.0)) * sign(q) * pow(s, 1.0 - e) / box.zw;
  float len = max(length(g), 1e-5);
  n = g / len;
  float t = angle(q);
  vec4 w0 = dish(d, 19), w1 = dish(d, 20), w2 = dish(d, 21);
  float w = w0.x * cos(2.0 * t + w0.y) + w0.z * cos(3.0 * t + w0.w) + w1.x * cos(4.0 * t + w1.y) + w1.z * cos(5.0 * t + w1.w) + w2.x * cos(6.0 * t + w2.y) + w2.z * cos(7.0 * t + w2.w);
  return (1.0 + w - s) / len;
}
`;

const STAMP = (map: 'push' | 'pull' | 'crowd'): string => `
${DOTS}
uniform vec4 uMap;   // corner of the map, cells per reach
uniform vec2 uSize;  // cells of one tile
uniform vec2 uTiles;
flat out vec2 vAt;
flat out vec2 vR;
void main() {
  ivec2 at = spot(gl_VertexID);
  uvec4 k = texelFetch(uKind, at, 0);
  vAt = vec2(0.0);
  vR = vec2(1.0);
  gl_PointSize = 1.0;
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  if (k.r > 7u) return;
  float beta = dish(k.g, 17).w;
  vec2 t = (dot_(at).xy - uMap.xy) * uMap.z;
  vR = vec2(uMap.z${map === 'push' ? ' * beta' : ''}, beta);
  ${map === 'pull' ? 't += vec2(float(int(k.r) % int(uTiles.x)), float(int(k.r) / int(uTiles.x))) * uSize;' : ''}
  vAt = t;
  gl_Position = vec4(t / (uSize * uTiles) * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 2.0 * vR.x + 1.0;
}`;

const PUSH_FS = `
flat in vec2 vAt;
flat in vec2 vR;
out vec2 o;
void main() {
  vec2 d = vAt - gl_FragCoord.xy;
  float r = length(d);
  o = r < vR.x ? d / max(r, 1e-4) * (r / vR.x - 1.0) : vec2(0.0);
}`;
const PULL_FS = `
flat in vec2 vAt;
flat in vec2 vR;
out vec2 o;
void main() {
  vec2 d = vAt - gl_FragCoord.xy;
  float r = length(d);
  float f = 1.0 - abs(2.0 * r / vR.x - 1.0 - vR.y) / (1.0 - vR.y);
  o = d / max(r, 1e-4) * max(f, 0.0);
}`;

const CROWD_FS = `
flat in vec2 vAt;
flat in vec2 vR;
out vec4 o;
void main() {
  vec2 d = (vAt - gl_FragCoord.xy) / vR.x;
  float q = max(0.0, 1.0 - dot(d, d));
  o = vec4(q * q);
}`;

const MOVE_FS = `
${DOTS}
uniform sampler2D uPush;
uniform sampler2D uPull;
uniform sampler2D uCrowd;
uniform sampler2D uGoal;
uniform vec4 uCrowdMap;
uniform vec2 uCrowdSize;
uniform vec4 uPushMap;
uniform vec4 uPullMap;
uniform vec2 uPushSize;
uniform vec2 uPullSize;
uniform vec2 uTiles;
uniform int uSpecies;
uniform int uTick;
uniform float uGoalPower;
uniform float uSway;
uniform float uSince;
uniform float uNoise;
uniform float uStiff;
uniform float uFlow;
uniform float uClock;
uniform float uTime;
uniform int uTouches;
uniform vec4 uTouch[${MAX_TOUCHES}];
uniform vec4 uTouch2[${MAX_TOUCHES}];
layout(location = 0) out uvec4 oState;
layout(location = 1) out uvec4 oKind;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

/** The water in a drop goes slowly round, it is warmer above the lamp. No water leaves: the flow runs along the edge. */
float stream(vec2 q, float n) {
  float t = uClock * 0.05 + n * 17.0;
  float k = 1.0 - min(1.0, dot(q * q, q * q));
  return k * k * (sin(q.x * 3.1 + t) * cos(q.y * 2.7 - t * 0.7) + 0.7 * sin(q.x * 5.3 - t * 1.3 + 1.0) * sin(q.y * 4.6 + t * 0.9));
}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec4 s = dot_(at);
  uvec4 k = texelFetch(uKind, at, 0);
  oState = floatBitsToUint(s);
  oKind = k;
  if (k.r > 7u) return;
  vec4 ph = dish(k.g, 17);
  vec2 p = s.xy, v = s.zw;

  // in a crowd the water is thick and everybody minds his own space more
  float near = texture(uCrowd, (p - uCrowdMap.xy) * uCrowdMap.z / uCrowdSize).r;
  // everybody who is too close
  vec2 t = (p - uPushMap.xy) * uPushMap.z;
  vec2 f = texture(uPush, t / uPushSize).xy;
  // …without what this dot has stamped there itself
  vec2 c = floor(t - 0.5) + 0.5, w = t - c;
  float reach = uPushMap.z * ph.w;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1);
    vec2 d = t - (c + o);
    float r = length(d);
    if (r < reach) f -= mix(1.0 - w.x, w.x, o.x) * mix(1.0 - w.y, w.y, o.y) * d / max(r, 1e-4) * (r / reach - 1.0);
  }

  f *= 1.0 + near * uStiff;

  // every colour further away, as this one likes it
  vec4 like0 = dish(k.g, int(k.r) * 2), like1 = dish(k.g, int(k.r) * 2 + 1);
  vec2 u = (p - uPullMap.xy) * uPullMap.z;
  vec2 all = uPullSize * uTiles;
  for (int i = 0; i < uSpecies; i++) {
    float like = i < 4 ? like0[i] : like1[i - 4];
    vec2 tile = vec2(float(i % int(uTiles.x)), float(i / int(uTiles.x))) * uPullSize;
    f += like * texture(uPull, (u + tile) / all).xy;
  }

  // the edge of the drop
  vec2 n;
  float gap = edge(k.g, p, n);
  float wall = dish(k.g, 18).y;
  if (gap < wall) { float x = 1.0 - gap / wall; f -= n * x * x * 26.0; }

  // fingers and tools
  float paint = 0.0;
  for (int i = 0; i < uTouches; i++) {
    vec4 a = uTouch[i], b = uTouch2[i];
    vec2 d = a.xy - p;
    float r = length(d);
    if (r >= a.z) continue;
    float x = 1.0 - r / a.z;
    vec2 dir = d / max(r, 1e-4);
    if (a.w < 1.5) {
      f -= dir * x * 9.0 * b.z;
      v += (b.xy - v) * min(1.0, x * 1.6) * 0.35 * min(1.0, length(b.xy) * 30.0);
    } else if (a.w < 2.5) f += dir * min(x * 3.0, 1.0) * 6.0 * b.z;
    else if (a.w < 3.5) f += (vec2(-dir.y, dir.x) * 5.4 * x + dir * 1.9 * x) * b.z;
    else if (a.w < 4.5) {
      f += dir * 16.0 * b.z;
      if (r < a.z * 0.16) { oKind = uvec4(${DEAD}u, k.gba); oState = floatBitsToUint(vec4(p, 0.0, 0.0)); return; }
    } else if (r < a.z * 0.7 && hash(vec2(at) + uTime) < 0.12) paint = b.w + 1.0;
  }

  // letters, and creatures pinned into the atlas
  if (uGoalPower > 0.0) {
    vec4 goal = texelFetch(uGoal, at, 0);
    vec2 to = goal.xy;
    float how = abs(goal.w);
    if (how > 0.0) {
      vec2 mid = dish(k.g, 16).xy, q = to - mid;
      if (how < 50.0) {
        // goes round the middle
        float a = uSince * goal.w, l = length(q);
        q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * (1.0 + 0.045 * sin(angle(q) * 4.0 - uSince * 5.0) * smoothstep(0.0, 1.0, l));
      } else if (goal.w < 0.0) q *= 1.0 + (how - 100.0) * sin(uSince * 1.5 + float(k.g) * 2.4);
      else {
        // boils
        float t = angle(q), h = hash(vec2(at)), h2 = hash(vec2(at.yx) + 3.0);
        q *= 1.0 + 0.10 * sin(3.0 * t + uSince * 3.7) + 0.07 * sin(5.0 * t - uSince * 5.3);
        q += (how - 100.0) * vec2(sin(uSince * (7.0 + 6.0 * h) + 40.0 * h2), cos(uSince * (7.0 + 6.0 * h2) + 40.0 * h));
      }
      to = mid + q;
    } else to += uSway * vec2(sin(goal.y * 1.1 + uClock * 1.3 + goal.x * 0.35), 1.3 * sin(goal.x * 0.8 - uClock * 1.7));
    vec2 d = to - p;
    float r = length(d);
    f += d / max(r, 0.05) * min(r * 9.0, 7.0) * goal.z * uGoalPower;
  }
  if (uNoise > 0.0) f += (vec2(hash(vec2(at) + uTime), hash(vec2(at.yx) + uTime + 7.7)) - 0.5) * uNoise;

  v = (v + f * ph.x / (1.0 + near * dish(k.g, 18).w * (1.0 + near * uStiff))) * ph.y;
  float speed = length(v);
  if (!(speed < 1.0)) v = speed > 1.0 ? v / speed : vec2(0.0);
  p += v * ph.z;
  if (uFlow > 0.0) {
    vec4 box = dish(k.g, 16);
    vec2 q = (p - box.xy) / box.zw;
    float n = float(k.g), e = 0.01, m = stream(q, n);
    p += vec2(stream(q + vec2(0.0, e), n) - m, m - stream(q + vec2(e, 0.0), n)) / e * uFlow * vec2(box.z / box.w, 1.0);
  }
  gap = edge(k.g, p, n);
  if (gap < 0.0) { p += n * gap; v -= n * max(0.0, dot(v, n)); }
  oState = floatBitsToUint(vec4(p, v));
  if (paint > 0.5) { if (uint(paint - 0.5) != k.r) { oKind.r = uint(paint - 0.5); oKind.a = 0u; } }
  else if (uTick == 1 && k.a < 255u) oKind.a = k.a + 1u;
}`;

export class Sim {
  readonly rows: number;
  private readonly bufs: [Target, Target];
  private cur = 0;
  private readonly dishes: Tex;
  private readonly dishData = new Float32Array(DISH_TEXELS * MAX_DISHES * 4);
  private readonly specs: (DishSpec | null)[] = Array.from({ length: MAX_DISHES }, () => null);
  private push!: Target;
  private pull!: Target;
  private crowd!: Target;
  /** corner and size of the plane */
  plane = { x: 0, y: 0, w: 0, h: 0 };
  private tiles: [number, number] = [4, 2];
  private species = 2;
  private goal: Tex | null = null;
  goalPower = 0;
  private goalAt = 0;
  /** how much the goals rock, reaches */
  sway = 0.11;
  noise = 0;
  /** how much more room a dot wants per neighbour */
  stiff = 0.025;
  /** how fast the water goes round, reaches per step */
  flow = 0.0016;
  private readonly pPush: Program;
  private readonly pPull: Program;
  private readonly pCrowd: Program;
  private readonly pMove: Program;
  private steps = 0;

  constructor(
    readonly gl: GL,
    /** most dots that can live here */
    readonly cap: number,
  ) {
    this.rows = Math.ceil(cap / WIDTH);
    this.cap = this.rows * WIDTH;
    const buf = (): Target => new Target(gl, [texture(gl, 'rgba32ui', WIDTH, this.rows), texture(gl, 'rgba8ui', WIDTH, this.rows)]);
    this.bufs = [buf(), buf()];
    this.dishes = texture(gl, 'rgba32f', DISH_TEXELS, MAX_DISHES);
    this.pPush = new Program(gl, 'push', STAMP('push'), PUSH_FS);
    this.pPull = new Program(gl, 'pull', STAMP('pull'), PULL_FS);
    this.pCrowd = new Program(gl, 'crowd', STAMP('crowd'), CROWD_FS);
    this.pMove = new Program(gl, 'move', FULL, MOVE_FS);
    this.clear();
  }

  /** What drawing needs to find the dots. */
  get uniforms(): { uState: Tex; uKind: Tex; uDish: Tex } {
    const t = this.bufs[this.cur]!.texs;
    return { uState: t[0]!, uKind: t[1]!, uDish: this.dishes };
  }
  get ok(): boolean {
    return this.bufs[0].ok && this.push.ok && this.crowd.ok;
  }

  /** Dots beyond this number are nobody: they are not even looked at. Whole rows. */
  get count(): number {
    return this.live;
  }
  set count(n: number) {
    this.live = Math.min(this.cap, Math.ceil(n / WIDTH) * WIDTH);
  }
  private live = 0;

  /** Nobody anywhere. */
  clear(): void {
    const { gl } = this;
    this.live = this.cap;
    for (const b of this.bufs) {
      b.bind();
      gl.clearBufferuiv(gl.COLOR, 0, [0, 0, 0, 0]);
      gl.clearBufferuiv(gl.COLOR, 1, [DEAD, 0, 0, 0]);
    }
  }

  /** Writes whole rows of dots from `row` on. */
  write(row: number, state: Float32Array, kind: Uint8Array): void {
    const n = state.length / 4 / WIDTH;
    const t = this.bufs[this.cur]!.texs;
    t[0]!.put(0, row, WIDTH, n, new Uint32Array(state.buffer, state.byteOffset, state.length));
    t[1]!.put(0, row, WIDTH, n, kind);
  }
  /** Writes one dot. */
  place(i: number, x: number, y: number, vx: number, vy: number, species: number, dish = 0): void {
    const t = this.bufs[this.cur]!.texs;
    const [c, r] = [i % WIDTH, Math.floor(i / WIDTH)];
    t[0]!.put(c, r, 1, 1, new Uint32Array(new Float32Array([x, y, vx, vy]).buffer));
    t[1]!.put(c, r, 1, 1, new Uint8Array([species, dish, Math.random() * 256, 0]));
  }

  /** The drops; the plane grows around them. */
  setDishes(list: readonly DishSpec[]): void {
    this.specs.fill(null);
    list.forEach((d, i) => (this.specs[i] = d));
    this.dishData.fill(0);
    let [x0, y0, x1, y1, species] = [1e9, 1e9, -1e9, -1e9, 1];
    list.forEach((d, i) => {
      this.fill(i, d);
      x0 = Math.min(x0, d.x - d.a * 1.06);
      y0 = Math.min(y0, d.y - d.b * 1.06);
      x1 = Math.max(x1, d.x + d.a * 1.06);
      y1 = Math.max(y1, d.y + d.b * 1.06);
      species = Math.max(species, d.species);
    });
    // nothing lies there, an atlas without a single picture for example
    if (!list.length) [x0, y0, x1, y1] = [-1, -1, 1, 1];
    this.dishes.put(0, 0, DISH_TEXELS, MAX_DISHES, this.dishData);
    this.species = species;
    this.tiles = species > 4 ? [4, 2] : [Math.max(1, species), 1];
    this.plane = { x: x0 - MARGIN, y: y0 - MARGIN, w: x1 - x0 + 2 * MARGIN, h: y1 - y0 + 2 * MARGIN };
    const size = (cells: number): [number, number] => [Math.ceil(this.plane.w * cells) + 2, Math.ceil(this.plane.h * cells) + 2];
    const fit = (old: Target | undefined, w: number, h: number, f: 'rg16f' | 'r16f' = 'rg16f'): Target => {
      if (old && old.w === w && old.h === h) return old;
      old?.free();
      return new Target(this.gl, [texture(this.gl, f, w, h, { smooth: true })]);
    };
    const a = size(PUSH);
    const b = size(PULL);
    const c = size(CROWD);
    this.crowd = fit(this.crowd, c[0], c[1], 'r16f');
    this.push = fit(this.push, a[0], a[1]);
    this.pull = fit(this.pull, b[0] * this.tiles[0], b[1] * this.tiles[1]);
  }
  /** New likes or physics of one drop; it must not change its place or size. */
  setDish(i: number, d: DishSpec): void {
    this.specs[i] = d;
    this.fill(i, d);
    const at = i * DISH_TEXELS * 4;
    this.dishes.put(0, i, 19, 1, this.dishData.subarray(at, at + 19 * 4));
  }
  dish(i: number): DishSpec | null {
    return this.specs[i] ?? null;
  }
  /** Six waves around the edge: [size, phase] of 2…7 bumps. */
  setWaves(i: number, w: Float32Array): void {
    const at = (i * DISH_TEXELS + 19) * 4;
    this.dishData.set(w.subarray(0, 12), at);
    this.dishes.put(19, i, 3, 1, this.dishData.subarray(at, at + 12));
  }
  /** Where on the screen a drop is drawn: its centre and one reach, in points of the canvas (y goes up); `fade` 0…1. */
  setView(i: number, x: number, y: number, scale: number, fade = 1): void {
    this.putDish(i, 22, [x, y, scale, fade]);
  }
  /** Size of a dot in reaches, how much jelly there is, and the eight colours (linear light) with the shapes of the dots. */
  setStyle(i: number, size: number, jelly: number, colors: readonly (readonly [number, number, number])[], shapes: readonly number[]): void {
    const o = [size, jelly, 0, 0];
    for (let k = 0; k < MAX_SPECIES; k++) o.push(...(colors[k] ?? [1, 1, 1]), shapes[k] ?? 0);
    this.putDish(i, 23, o);
  }
  private putDish(i: number, texel: number, values: readonly number[]): void {
    const at = (i * DISH_TEXELS + texel) * 4;
    this.dishData.set(values, at);
    this.dishes.put(texel, i, values.length / 4, 1, this.dishData.subarray(at, at + values.length));
  }
  private fill(i: number, d: DishSpec): void {
    const at = i * DISH_TEXELS * 4;
    const { dishData: o } = this;
    for (let a = 0; a < MAX_SPECIES; a++) for (let b = 0; b < MAX_SPECIES; b++) o[at + a * 8 + b] = a < d.species && b < d.species ? (d.matrix[a * d.species + b] ?? 0) : 0;
    o.set([d.x, d.y, d.a, d.b, d.kick, d.friction, d.dt, d.beta, d.round, Math.min(0.3, d.a * 0.2), d.species, d.thick], at + 64);
  }

  /**
   * Where every dot would like to be: x, y, how much, and how that place moves: 0 sways like the letters on the cover,
   * under 50 goes round the middle of the drop (radians a second), −100 − x breathes, 100 + x boils.
   */
  setGoals(data: Float32Array | null): void {
    if (!data) {
      this.goalPower = 0;
      return;
    }
    this.goal ??= texture(this.gl, 'rgba32f', WIDTH, this.rows);
    this.goalAt = this.steps;
    const full = new Float32Array(this.cap * 4);
    full.set(data.subarray(0, full.length));
    this.goal.put(0, 0, WIDTH, this.rows, full);
  }

  step(touches: readonly Touch[] = []): void {
    const { gl, plane, tiles } = this;
    if (!this.push) return;
    this.steps++;
    const u = this.uniforms;
    const map = (cells: number): [number, number, number, number] => [plane.x - (1 + Math.random()) / cells, plane.y - (1 + Math.random()) / cells, cells, 0];
    const a = map(PUSH);
    const b = map(PULL);
    const c = map(CROWD);
    const crowdSize = [this.crowd.w, this.crowd.h] as const;
    const pullSize = [this.pull.w / tiles[0], this.pull.h / tiles[1]] as const;
    const pushSize = [this.push.w, this.push.h] as const;
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.push.clear();
    this.pPush.use({ ...u, uMap: a, uSize: pushSize, uTiles: [1, 1] });
    gl.drawArrays(gl.POINTS, 0, this.live);
    this.pull.clear();
    this.pPull.use({ ...u, uMap: b, uSize: pullSize, uTiles: tiles });
    gl.drawArrays(gl.POINTS, 0, this.live);
    this.crowd.clear();
    this.pCrowd.use({ ...u, uMap: c, uSize: crowdSize, uTiles: [1, 1] });
    gl.drawArrays(gl.POINTS, 0, this.live);
    gl.disable(gl.BLEND);
    const to = this.bufs[1 - this.cur]!;
    to.bind();
    const n = Math.min(MAX_TOUCHES, touches.length);
    const t1 = new Float32Array(MAX_TOUCHES * 4);
    const t2 = new Float32Array(MAX_TOUCHES * 4);
    for (let i = 0; i < n; i++) {
      const t = touches[i]!;
      t1.set([t.x, t.y, t.r, MODES[t.mode]], i * 4);
      t2.set([t.vx, t.vy, t.power, t.color ?? 0], i * 4);
    }
    this.pMove.use({
      ...u, uPush: this.push.tex, uPull: this.pull.tex, uCrowd: this.crowd.tex, uCrowdMap: c, uCrowdSize: crowdSize, ...(this.goal ? { uGoal: this.goal } : {}),
      uPushMap: a, uPullMap: b, uPushSize: pushSize, uPullSize: pullSize, uTiles: tiles, uSpecies: this.species,
      uTick: this.steps % 3 === 0 ? 1 : 0, uGoalPower: this.goal ? this.goalPower : 0, uSway: this.sway, uNoise: this.noise, uStiff: this.stiff, uFlow: this.flow, uClock: this.steps / 60, uSince: (this.steps - this.goalAt) / 60, uTime: (this.steps * 0.618) % 61, uTouches: n, uTouch: t1, uTouch2: t2,
    });
    full(gl);
    this.cur = 1 - this.cur;
  }

  // ---------------------------------------------------------------- looking at it from the processor

  /** One buffer for the places, one for the kinds; fresh ones every time, that is what browsers are quick at. */
  private pbo: WebGLBuffer[] = [];
  private fence: WebGLSync | null = null;
  private asked = 0;
  /** the last copy; whoever takes the buffers away puts others there */
  snapshot: Snapshot = { state: new Float32Array(0), kind: new Uint8Array(0), n: 0 };

  /** Asks for a copy of all dots, unless one is on its way. */
  request(): boolean {
    if (this.fence) return false;
    const { gl } = this;
    this.asked = this.live;
    const rows = this.live / WIDTH;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bufs[this.cur]!.fbo);
    this.pbo = [16, 4].map((bytes, i) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, this.live * bytes, gl.STREAM_READ);
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
      gl.readPixels(0, 0, WIDTH, rows, gl.RGBA_INTEGER, i ? gl.UNSIGNED_BYTE : gl.UNSIGNED_INT, 0);
      return b;
    });
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return true;
  }
  /** True once when the copy has arrived. */
  poll(): boolean {
    const { gl } = this;
    if (!this.fence) return false;
    if (gl.getSyncParameter(this.fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    this.take();
    return true;
  }
  private take(): void {
    const { gl, asked } = this;
    gl.deleteSync(this.fence);
    this.fence = null;
    let s = this.snapshot;
    if (s.state.length < asked * 4) s = this.snapshot = { state: new Float32Array(this.cap * 4), kind: new Uint8Array(this.cap * 4), n: 0 };
    s.n = asked;
    this.pbo.forEach((b, i) => {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, i ? s.kind : s.state, 0, asked * 4);
    });
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.toss();
  }
  /** Waits for the card. For the lab and for moments when nothing moves. */
  now(): Snapshot {
    this.forget();
    this.request();
    this.gl.finish();
    this.take();
    return this.snapshot;
  }
  /** Forgets a copy that is on its way: the dots were replaced. */
  forget(): void {
    if (this.fence) this.gl.deleteSync(this.fence);
    this.fence = null;
    this.toss();
  }
  private toss(): void {
    for (const b of this.pbo) this.gl.deleteBuffer(b);
    this.pbo = [];
  }
  free(): void {
    this.forget();
    for (const t of [...this.bufs, this.push, this.pull, this.crowd]) t?.free();
    this.dishes.free();
    this.goal?.free();
  }
}
