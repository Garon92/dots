/** Looks for creatures away from the thread that draws. */
import { Watcher, type Body, type Plane } from './bodies';

export interface Question {
  epoch: number;
  state: Float32Array;
  kind: Uint8Array;
  n: number;
  plane: Plane;
  dt: number[];
  time: number;
}
export interface Answer {
  epoch: number;
  bodies: Body[];
  owner: Int32Array;
  state: Float32Array;
  kind: Uint8Array;
  n: number;
}

const watcher = new Watcher();
let epoch = -1;
self.onmessage = (e: MessageEvent<Question>) => {
  const q = e.data;
  if (q.epoch !== epoch) {
    epoch = q.epoch;
    watcher.forget();
  }
  const bodies = watcher.look({ state: q.state, kind: q.kind, n: q.n }, q.plane, q.dt, q.time);
  const answer: Answer = { epoch, bodies, owner: watcher.owner.slice(), state: q.state, kind: q.kind, n: q.n };
  (self as unknown as Worker).postMessage(answer, [answer.owner.buffer, q.state.buffer, q.kind.buffer]);
};
