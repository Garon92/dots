/** Ways to light a drop. Each one brings its own water, bodies, dots and finish. */
import { bright } from './bright';
import { dark } from './dark';
import { etch } from './etch';
import { fluo } from './fluo';
import { polar } from './polar';

type Rgb = readonly [number, number, number];
export interface Look {
  /** vec3 table(vec2 p): what lies around the drops */
  table: string;
  /** a whole fragment shader body for one drop */
  drop: string;
  /** a whole fragment shader body for one dot */
  dot: string;
  /** vec3 finish(vec2 at): from light to the screen */
  finish: string;
  /** colours of eyes; `lid` = how dark the lid is against the body */
  eye: { white: Rgb; pupil: Rgb; line: Rgb; lid: number };
}
export type LookId = 'temne' | 'svetle' | 'fluo' | 'polar' | 'rytina';
export const LOOKS: Record<LookId, Look> = { temne: dark, svetle: bright, fluo, polar, rytina: etch };

/** What a dot looks like from close by: a little shell with something inside. */
export const SHELL = `
struct Shell { float r; float body; float wall; float core; float spark; float marks; };
const vec2 KIND[8] = vec2[8](vec2(0.0, 0.0), vec2(6.0, 0.07), vec2(3.0, 0.13), vec2(5.0, 0.15), vec2(2.0, 0.16), vec2(4.0, 0.1), vec2(8.0, 0.06), vec2(1.0, 0.0));
Shell shell(vec2 p, vec2 turn, int id, float w) {
  vec2 q = vec2(p.x * turn.x - p.y * turn.y, p.x * turn.y + p.y * turn.x);
  float a = atan(q.y, q.x);
  Shell s;
  s.r = length(p) / (0.86 + KIND[id].y * cos(KIND[id].x * a));
  s.body = smoothstep(1.0 + w, 1.0 - w, s.r);
  s.wall = exp(-pow((s.r - 0.9) / (0.09 + w), 2.0));
  vec2 off = vec2(0.1, 0.06);
  s.core = smoothstep(0.42, 0.3, length(q - off));
  s.spark = smoothstep(0.16, 0.04, length(q - off - vec2(-0.1, 0.12)));
  s.marks = id == 0 ? 0.0 : smoothstep(0.35, 0.9, cos(KIND[id].x * a)) * smoothstep(0.2, 0.08, abs(s.r - 0.64));
  if (id == 7) s.core = smoothstep(0.62, 0.5, length(q)) * smoothstep(0.46, 0.56, length(q - vec2(0.26, 0.0)));
  return s;
}
`;
