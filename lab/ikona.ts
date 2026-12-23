/** Icon of the app: somebody looks back from the eyepiece. ?maska leaves room around it for systems that cut icons their own way. */
import { Stage } from '../src/stage';
import type { Body } from '../src/world/bodies';
import type { Crowd } from '../src/world/drop';
import { fixRecipe } from '../src/world/recipe';

document.body.classList.toggle('maska', new URLSearchParams(location.search).has('maska'));
const stage = new Stage(document.querySelector('canvas')!);
stage.lens.look = 'temne';

/** dots of a round body from its middle out, evenly: x, y, colour */
const body = (n: number, r: number, color: (d: number) => number, x = 0, y = 0): [number, number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const d = Math.sqrt((i + 0.5) / n);
    const a = i * 2.39996;
    return [x + Math.cos(a) * d * r, y + Math.sin(a) * d * r, color(d)];
  });
const HERO = 0.96;
const dots = [
  ...body(330, HERO, (d) => (d < 0.62 ? 1 : 0)),
  // a few neighbours, so that it does not look lonely
  ...body(5, 0.095, () => 2, -1.2, 0.93),
  ...body(5, 0.09, () => 3, 1.26, -0.94),
  ...body(4, 0.08, () => 1, -0.98, -1.17),
];
const n = dots.length;
const crowd: Crowd = { state: new Float32Array(n * 4), kind: new Uint8Array(n * 4), n };
const goals = new Float32Array(n * 4);
dots.forEach(([x, y, c], i) => {
  crowd.state.set([x, y, 0, 0], i * 4);
  crowd.kind.set([c, 0, (i * 97) & 255, 200], i * 4);
  goals.set([x, y, 1, -100.03], i * 4);
});
const recipe = fixRecipe({ species: 4, matrix: new Array(16).fill(0), weights: [1, 1, 1, 1], seed: 1 });
// in an icon the eyes are what matters: they are big and wide open
const eyes = stage.eyes as unknown as { places: (p: unknown, b: Body) => unknown; live: (dt: number, time: number, at: unknown) => void; data: Float32Array };
eyes.places = (_, b) => ({ a: [b.x - 0.42, b.y + 0.07], b: [b.x + 0.42, b.y + 0.07], r: 0.4, long: false });
const live = eyes.live.bind(eyes);
eyes.live = (...a) => {
  live(...a);
  for (let i = 10; i < 32; i += 16) eyes.data[i] = 0.02;
};
const lay = (): void => {
  stage.fill([{ recipe, colors: ['#ff7f62', '#ffcf5a', '#54d9bd', '#b49bff'], a: 2.05, b: 2.05, round: 2, crowd, goals }]);
  stage.view(0, { x: stage.w / 2, y: stage.h / 2, scale: stage.w / 3.3, fade: 1 });
};
lay();
stage.onResize = lay;
stage.onFrame = () => {
  stage.sim.goalPower = 3;
  stage.gaze(stage.w * 0.72, stage.h * 0.2);
};
stage.start();
Object.assign(window, { stage });
