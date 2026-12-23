/** Many random worlds at once: ?od=0&druhu=4 (0 = any) &styl=nahoda|retez|jadro… */
import { Lens } from '../src/render/lens';
import { Sim } from '../src/sim/sim';
import { crowdOf, type Recipe } from '../src/world/recipe';
import { wild } from './wild';
import { areaOf, dishOf, pour, type Shape } from '../src/world/drop';
import { Watcher } from '../src/world/bodies';
import { buildOf, kindOf, towards } from '../src/world/kinds';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector('canvas')!;
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true })!;
gl.getExtension('EXT_color_buffer_float');
const PALS = ['#ff5f4a #ffc14d #4fe0b0 #46b4ff #b98cff #ff8ac0', '#ffd166 #ff5d8f #38d6c4 #7aa2ff #f4efe0 #ff9f45', '#7af0c0 #ff7a59 #ffd84d #5aa9ff #e59bff #c9f26b', '#ff9c5b #57d3ff #f25f8b #b6f06b #ffe08a #9d8bff', '#e8f3ff #37c6ff #ff5470 #ffc94f #54e08c #c58bff'].map((p) => p.split(' '));
const lin = (h: string): [number, number, number] => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2) as [number, number, number];

const cols = Number(q.get('sloupcu') ?? 8);
const R = Number(q.get('r') ?? 4.7);
const px = devicePixelRatio;
const [W, H] = [innerWidth * px, innerHeight * px];
canvas.width = W;
canvas.height = H;
const lens = new Lens(gl);
lens.resize(W, H, px);
const over = document.createElement('canvas');
const watcher = new Watcher();
let sim: Sim;
let recipes: Recipe[] = [];
let names: string[] = [];
let steps = 0;

function restart(list: Recipe[], labels: string[], palettes: string[][] = []): void {
  recipes = list;
  names = labels;
  steps = 0;
  watcher.forget();
  const rowsN = Math.ceil(list.length / cols);
  const shapes: Shape[] = list.map((_, i) => ({ x: (i % cols) * (2 * R + 1.6), y: -Math.floor(i / cols) * (2 * R + 1.6), a: R, b: R, round: Number(q.get('roh') ?? 2) }));
  const most = Math.floor((32 * 2600) / list.length);
  const totals = recipes.map((r, i) => Math.min(most, Math.round(crowdOf(r, areaOf(shapes[i]!)))));
  sim ??= new Sim(gl, 32 * 2600);
  sim.clear();
  sim.setDishes(recipes.map((r, i) => dishOf(r, shapes[i]!)));
  let at = 0;
  const state = new Float32Array(sim.cap * 4);
  const kind = new Uint8Array(sim.cap * 4).fill(255);
  recipes.forEach((r, i) => {
    const c = pour(r, shapes[i]!, totals[i]!, i);
    state.set(c.state, at * 4);
    kind.set(c.kind, at * 4);
    at += c.n;
    sim.setStyle(i, Number(q.get('tecka') ?? 0.055), 1, (palettes[i] ?? PALS[r.seed % PALS.length]!).map(lin), [0, 1, 2, 3, 4, 5, 6, 7]);
    const cell = Math.min(W / cols, H / rowsN);
    sim.setView(i, ((i % cols) + 0.5) * (W / cols), H - (Math.floor(i / cols) + 0.5) * (H / rowsN), (cell * 0.46) / R);
  });
  sim.write(0, state, kind);
  lens.draw(sim, 0);
}
const from = Number(q.get('od') ?? 0);
const style = q.get('styl') ?? 'nahoda';
const list = q.get('sem') ? q.get('sem')!.split(',').map(Number) : Array.from({ length: Number(q.get('kolik') ?? 32) }, (_, i) => from + i);
restart(list.map((s) => wild(s, style, Number(q.get('druhu') ?? 0))), list.map(String));
Object.assign(window, {
  restart, sim: sim!,
  get recipes() {
    return recipes;
  },
  shot: (s: number) => {
    for (let i = 0; i < s * 60; i++, steps++) {
      sim.step();
      if (i % 60 === 59) gl.finish();
    }
    lens.draw(sim, 0);
    over.width = W;
    over.height = H;
    const c = over.getContext('2d')!;
    c.drawImage(canvas, 0, 0);
    c.fillStyle = '#fff';
    c.font = `${12 * px}px Helvetica`;
    const rowsN = Math.ceil(recipes.length / cols);
    names.forEach((n, i) => c.fillText(n, (i % cols) * (W / cols) + 4 * px, Math.floor(i / cols) * (H / rowsN) + 14 * px));
    return over.toDataURL('image/png');
  },
  watch: (s: number) => {
    for (let i = 0; i < s * 6; i++) {
      for (let k = 0; k < 10; k++, steps++) sim.step();
      watcher.look(sim.now(), sim.plane, recipes.map((r) => r.physics.dt), steps / 60);
    }
    return watcher.bodies.map((b) => ({ ...b, dots: 0 }));
  },
  /** how many of each kind lived long enough in each world: [dish][kind] = seconds × creatures */
  census: (warm: number, s: number, want = -1) => {
    const sum = recipes.map(() => new Array<number>(33).fill(0));
    for (let i = 0; i < warm * 60; i++, steps++) sim.step();
    for (let i = 0; i < s * 5; i++) {
      for (let k = 0; k < 12; k++, steps++) sim.step();
      watcher.look(sim.now(), sim.plane, recipes.map((r) => r.physics.dt), steps / 60);
      for (const b of watcher.bodies) {
        if (b.age < 1.2) continue;
        sum[b.dish]![kindOf(b).id]! += 0.2;
        if (want >= 0 && buildOf(b) === want >> 2) sum[b.dish]![32]! += 0.2 * Math.min(1.2, towards(b, want >> 2, want & 3)) ** 2;
      }
    }
    return sum;
  },
});
