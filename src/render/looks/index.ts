/** Ways to light a drop. Each one brings its own water, bodies, dots and finish. */
import { dark } from './dark';

export interface Look {
  /** vec3 table(vec2 p): what lies around the drops */
  table: string;
  /** a whole fragment shader body for one drop */
  drop: string;
  /** a whole fragment shader body for one dot */
  dot: string;
  /** vec3 finish(vec2 at): from light to the screen */
  finish: string;
}
export type LookId = 'temne';
export const LOOKS: Record<LookId, Look> = { temne: dark };
