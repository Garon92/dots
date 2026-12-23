/** One drop: ?id=hadi&n=12000&zoom=1&cas=10  … &matice=6:seed for a random one */
import { Eyes } from '../src/render/eyes';
import { Lens } from '../src/render/lens';
import { JELLY } from '../src/world/bodies';
import { Sim } from '../src/sim/sim';
import { crowdOf, fixRecipe, randomMatrix, type Recipe } from '../src/world/recipe';
import { areaOf, dishOf, pour, type Shape } from '../src/world/drop';
import { Watcher } from '../src/world/bodies';
import { dice } from '../src/world/rng';
import { PRESETS } from './old-presets';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector('canvas')!;
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })!;
gl.getExtension('EXT_color_buffer_float');
gl.getExtension('EXT_color_buffer_half_float');
const PAL = ['#ff5f4a', '#ffc14d', '#4fe0b0', '#46b4ff', '#b98cff', '#ff8ac0', '#d6f25a', '#f4efe0'];
const lin = (h: string): [number, number, number] => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2) as [number, number, number];

let r: Recipe;
let pal = PAL;
if (location.hash.length > 2) {
  const o = JSON.parse(decodeURIComponent(location.hash.slice(1))) as { r: Recipe; pal?: string[] };
  r = o.r;
  pal = o.pal ?? PAL;
} else if (q.get('matice')) {
  const [s, seed] = q.get('matice')!.split(':').map(Number);
  r = fixRecipe({ species: s!, matrix: randomMatrix(s!, dice(seed!)), seed: seed! });
} else {
  const p = PRESETS.find((x) => x.id === (q.get('id') ?? 'bunky'))!;
  r = fixRecipe({ species: p.species, matrix: p.matrix, weights: p.weights, physics: { ...{ rMax: 92, friction: 0.86, dt: 0.55, force: 22, beta: 0.3 }, ...p.physics }, crowd: p.density ?? 1, layout: p.layout ?? 'random', seed: Number(q.get('seme') ?? 7) });
}
const n = Number(q.get('n') ?? 12000);
const px = Math.min(2, devicePixelRatio);
const [W, H] = [innerWidth, innerHeight];
const round = 3;
const unit: Shape = { x: 0, y: 0, a: 1, b: (H - 40) / (W - 40), round };
const k = Math.sqrt(n / crowdOf(r, areaOf(unit)));
const shape: Shape = { ...unit, a: k, b: k * unit.b };
const sim = new Sim(gl, 32768);
sim.setDishes([{ ...dishOf(r, shape), ...(q.has('husta') ? { thick: Number(q.get('husta')) } : {}) }]);
sim.setStyle(0, Number(q.get('tecka') ?? 0.052), 1, pal.map(lin), [0, 1, 2, 3, 4, 5, 6, 7]);
const crowd = pour(r, shape, n);
const rows = Math.ceil(crowd.n / 256);
const st = new Float32Array(rows * 256 * 4);
const kd = new Uint8Array(rows * 256 * 4).fill(255);
st.set(crowd.state);
kd.set(crowd.kind);
sim.write(0, st, kd);
if (q.get('jadro')) [JELLY.r, JELLY.level] = q.get('jadro')!.split(',').map(Number) as [number, number];
sim.stiff = Number(q.get('tuha') ?? sim.stiff);
sim.noise = Number(q.get('teplo') ?? sim.noise);
sim.flow = Number(q.get('proud') ?? sim.flow);
const lens = new Lens(gl);
canvas.width = W * px;
canvas.height = H * px;
lens.resize(W * px, H * px, px);
let zoom = Number(q.get('zoom') ?? 1);
let [cx, cy] = [Number(q.get('x') ?? 0), Number(q.get('y') ?? 0)];
const base = ((W - 40) / 2 / shape.a) * px;
const view = (): void => sim.setView(0, (W * px) / 2 - cx * base * zoom, (H * px) / 2 - cy * base * zoom, base * zoom);
let steps = 0;
const watcher = new Watcher();
const over = document.createElement('canvas');

const run = (count: number): void => {
  for (let i = 0; i < count; i++, steps++) {
    sim.step();
    if (i % 60 === 59) gl.finish();
  }
};
run(Number(q.get('cas') ?? 0) * 60);
lens.blur = Number(q.get('rozostri') ?? 0);
lens.look = (q.get('svetlo') ?? 'temne') as typeof lens.look;
const eyes = new Eyes(gl);
if (q.has('oci')) lens.eyes = eyes;
const meet = (): void => {
  watcher.look(sim.now(), sim.plane, [r.physics.dt], steps / 60);
  eyes.meet(watcher.bodies, watcher.owner, sim.snapshot, (_, k) => lin(pal[k]!), steps / 60);
};
const frame = (): void => {
  view();
  lens.time = steps / 60;
  lens.draw(sim, 0);
};
Object.assign(window, {
  sim, lens, gl, r, shape,
  shot: (s: number) => {
    run(Math.round(s * 60));
    if (lens.eyes) {
      for (let i = 0; i < 40; i++) {
        run(4);
        meet();
        for (let k = 0; k < 4; k++) eyes.live(1 / 60, steps / 60, null);
      }
    }
    frame();
    return canvas.toDataURL('image/png');
  },
  bench: (count: number) => {
    sim.now();
    const t = performance.now();
    run(count);
    sim.now();
    return (performance.now() - t) / count;
  },
  watch: (s: number) => {
    let ms = 0;
    for (let i = 0; i < s * 6; i++) {
      run(10);
      const snap = sim.now();
      const t = performance.now();
      watcher.look(snap, sim.plane, [r.physics.dt], steps / 60);
      ms = performance.now() - t;
    }
    return { ms, bodies: watcher.bodies.map((b) => ({ ...b, dots: 0 })) };
  },
  /** the picture with what the program thinks */
  named: (s: number, name: (b: (typeof watcher.bodies)[number]) => string) => {
    (window as unknown as { watch(s: number): void }).watch(s);
    frame();
    over.width = canvas.width;
    over.height = canvas.height;
    const c = over.getContext('2d')!;
    c.drawImage(canvas, 0, 0);
    c.font = `${11 * px}px Helvetica`;
    c.textAlign = 'center';
    const z = base * zoom;
    for (const b of watcher.bodies) {
      const X = over.width / 2 + (b.x - cx) * z;
      const Y = over.height / 2 - (b.y - cy) * z;
      c.fillStyle = '#fff';
      name(b).split('\n').forEach((t, i) => c.fillText(t, X, Y + b.far * z + (12 + i * 11) * px));
      c.strokeStyle = 'rgba(255,255,255,.4)';
      c.beginPath();
      c.moveTo(X, Y);
      c.lineTo(X + b.vx * z, Y - b.vy * z);
      c.stroke();
    }
    return over.toDataURL('image/png');
  },
  look: (z: number, x: number, y: number) => ([zoom, cx, cy] = [z, x, y]),
});
if (!q.has('stoj')) {
  let last = performance.now();
  const loop = (t: number): void => {
    run(Math.min(2, Math.round((t - last) / 16.7)));
    last = t;
    frame();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
} else frame();
