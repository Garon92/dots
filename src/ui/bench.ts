/** Everything a page may reach for: the microscope, the memory, the sounds and the other pages. */
import type { Detail } from '../audio/sound';
import type { Camera } from '../camera';
import type { GameUi } from '../kit/game/ui';
import type { Save } from '../save';
import type { Stage } from '../stage';
import type { Water } from '../water';

export type PageId = 'titul' | 'krabicky' | 'kapka' | 'slechteni' | 'hlavolamy' | 'hlavolam' | 'atlas';

export interface Bench {
  readonly stage: Stage;
  readonly save: Save;
  readonly ui: GameUi;
  readonly water: Water;
  readonly camera: Camera;
  go(page: PageId, params?: unknown): void;
  sound(name: string, o?: Detail): void;
  /** Another drop lies on the table: it has its own music. */
  retune(): void;
  settings(): void;
  /** Turns the lens away, lets `change` happen and comes back. */
  relay(): void;
}
