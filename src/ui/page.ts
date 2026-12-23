/** One page of the microscope: what lies under the lens and what lies over it. */
import type { LookId } from '../render/looks';
import type { Body } from '../world/bodies';
import type { Drop } from '../stage';

export interface Page {
  readonly el: HTMLElement;
  /** What to put under the lens. */
  drops(): Drop[];
  /** seconds of life that pass quickly at first, so nobody has to look at chaos */
  readonly rush?: number;
  /** its own light, otherwise the one that was chosen */
  readonly light?: LookId;
  /** The size of the screen is known: where the drops are seen. */
  arrange(): void;
  /** The screen has another size. True when the same drops fit it, otherwise others are asked for in a moment. */
  resized?(): boolean;
  tick?(dt: number): void;
  /** Somebody has touched the water; `body` is the creature that was there. */
  tap?(x: number, y: number, body: Body | null): void;
  /** New look at the creatures. */
  seen?(): void;
}
