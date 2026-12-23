/**
 * A bank is the list of sounds one game needs. It is rendered in a Web Worker while the title screen shows,
 * in the order it is written: put menu sounds first, then the title music, then the rest.
 *
 *   // src/audio/bank.ts      export const BANK: Bank = [ …fx, …instruments, space('hall') ];
 *   // src/audio/worker.ts    import { serve } from '../kit/game/audio/bank'; import { BANK } from './bank'; serve(BANK);
 *
 * A game with a lot of music splits it: `serve({ base: BANK, desert: […] })`. The base comes first through `audio.load`,
 * the others through `audio.pack('desert', …)` when they are needed, and `audio.drop('desert')` frees their memory.
 */
import { Rng, seedOf, type Rendered } from './dsp.ts';
import type { InstrumentDef, SpaceDef } from './instruments.ts';
import type { HitDef } from './percussion.ts';

export type SoundDef = InstrumentDef | HitDef | SpaceDef;
export type Bank = readonly SoundDef[];

/** What the worker sends for every rendered sample. */
export interface SampleMessage {
  id: string;
  kind: SoundDef['kind'];
  /** root note (pitched) or variant number (hits) */
  key: number;
  vel: number;
  release: number;
  ring: boolean;
  sample: Rendered;
}

/** Render a bank piece by piece; the caller decides how to pause between pieces. */
export function* renderBank(bank: Bank): Generator<SampleMessage> {
  for (const d of bank) {
    if (d.kind === 'pitched') {
      for (const vel of d.layers)
        for (const key of d.roots)
          yield { id: d.id, kind: d.kind, key, vel, release: d.release, ring: d.ring, sample: d.render(key, vel, new Rng(seedOf(`${d.id}:${key}:${vel}`))) };
    } else if (d.kind === 'hit') {
      for (let v = 0; v < d.variants; v++) yield { id: d.id, kind: d.kind, key: v, vel: 1, release: 0.03, ring: true, sample: d.render(v, new Rng(seedOf(`${d.id}#${v}`))) };
    } else yield { id: d.id, kind: d.kind, key: 0, vel: 1, release: 0, ring: true, sample: d.render(new Rng(seedOf(d.id))) };
  }
}

interface WorkerScope {
  postMessage(message: unknown, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<{ pack: string }>) => void) | null;
}

/** Worker side: render everything and hand the buffers over. Several banks wait to be asked for one by name. */
export function serve(banks: Bank | Record<string, Bank>): void {
  const scope = globalThis as unknown as WorkerScope;
  const run = (bank: Bank) => {
    for (const m of renderBank(bank)) scope.postMessage(m, m.sample.ch.map((c) => c.buffer as ArrayBuffer));
    scope.postMessage({ done: true }, []);
  };
  if (Array.isArray(banks)) run(banks as Bank);
  else scope.onmessage = (e) => run((banks as Record<string, Bank>)[e.data.pack] ?? []);
}
