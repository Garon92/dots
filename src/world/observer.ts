/** Sends copies of the drops to somebody who knows creatures. Usually a worker, without one it is done here. */
import type { Snapshot } from '../sim/sim';
import { Watcher, type Body, type Plane } from './bodies';
import type { Answer, Question } from './watch.worker';

/** `at` = when the copy was made, in seconds of the life in the drop */
export type Seen = (bodies: Body[], owner: Int32Array, s: Snapshot, at: number) => void;

export class Observer {
  private worker: Worker | null = null;
  private readonly own = new Watcher();
  private readonly spare: { state: Float32Array; kind: Uint8Array }[] = [];
  private epoch = 0;
  private at = 0;
  /** waiting for an answer */
  busy = false;

  constructor(private readonly seen: Seen) {
    try {
      this.worker = new Worker(new URL('./watch.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<Answer>) => this.answered(e.data);
      this.worker.onerror = () => {
        this.worker = null;
        this.busy = false;
      };
    } catch {
      this.worker = null;
    }
  }

  /** The dots were replaced, nobody from before exists any more. */
  forget(): void {
    this.epoch++;
    this.own.forget();
  }

  /** Takes the buffers of `s` away; put what it returns in their place. */
  look(s: Snapshot, plane: Plane, dt: number[], time: number): Snapshot {
    this.at = time;
    if (!this.worker) {
      this.seen(this.own.look(s, plane, dt, time), this.own.owner, s, time);
      return s;
    }
    this.busy = true;
    const q: Question = { epoch: this.epoch, state: s.state, kind: s.kind, n: s.n, plane: { ...plane }, dt, time };
    this.worker.postMessage(q, [s.state.buffer, s.kind.buffer]);
    const free = this.spare.pop();
    return free ? { ...free, n: 0 } : { state: new Float32Array(0), kind: new Uint8Array(0), n: 0 };
  }

  /** the last answer stays readable until the next one comes */
  private kept: Answer | null = null;
  private answered(a: Answer): void {
    this.busy = false;
    const old = a.epoch === this.epoch ? this.kept : a;
    if (old !== a) {
      this.kept = a;
      this.seen(a.bodies, a.owner, a, this.at);
    }
    if (old && this.spare.length < 2) this.spare.push({ state: old.state, kind: old.kind });
  }
}
