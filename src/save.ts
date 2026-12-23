/** Everything the microscope remembers (`g92:dots:*`). A broken piece is replaced by its default, it never hurts. */
import { createStore, type Store } from './kit/store';
import type { LookId } from './render/looks';
import type { Snapshot } from './sim/sim';
import type { Body } from './world/bodies';
import type { Crowd } from './world/drop';
import { decode, encode, fromBase64, NAME_MAX, packColors, toBase64, unpackColors, type Slide } from './world/link';
import { fixRecipe, round2 } from './world/recipe';
import { PALETTES } from './world/worlds';

/** A creature in the atlas: its dots exactly as they were, and the likes they live by. */
export interface Specimen {
  /** three bytes for every dot */
  dots: string;
  n: number;
  /** the furthest dot, reaches */
  far: number;
  /** how it moved: reaches a second to the right and up, turns in radians a second */
  move?: readonly [number, number, number];
  code: string;
  colors: string;
  /** name of the drop it was caught in */
  from: string;
  day: string;
}
export interface Kept {
  id: string;
  name: string;
  code: string;
  crowd: number;
  colors: string;
  day: string;
}
export interface Solved {
  by: string;
  cards: number;
  star: boolean;
}
export interface SaveData {
  /** by the number of the kind */
  atlas: Record<string, Specimen>;
  mine: Kept[];
  /** worlds somebody has opened */
  been: string[];
  /** puzzle → the cards it was solved with, how many of them were turned and whether it was worth a star */
  solved: Record<string, Solved>;
  light: LookId;
  eyes: boolean;
  /** the last six drops that were bred */
  brood: { code: string; colors: string }[];
  /** hints that were shown */
  seen: string[];
  /** what the machine can take (see stage.ts) and the day it was found out */
  level: number;
  tuned: string;
}
const defaults = (): SaveData => ({ atlas: {}, mine: [], been: [], solved: {}, light: 'temne', eyes: true, brood: [], seen: [], level: 0, tuned: '' });

/** as many slides fit into the own box */
export const MINE_MAX = 36;
/** the biggest creature that fits into the atlas */
const DOTS_MAX = 1400;

export const today = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// ---------------------------------------------------------------- creatures as text

/** Dots of a body → text. Places are kept in 1/2047 of the furthest one. */
export function pressed(b: Body, s: Snapshot): Pick<Specimen, 'dots' | 'n' | 'far' | 'move'> {
  // of a giant only an even sample is kept, and it is made smaller, so that its skin does not get thin
  const step = Math.max(1, b.dots.length / DOTS_MAX);
  const n = Math.min(b.dots.length, Math.floor(b.dots.length / step));
  const far = Math.max(0.1, b.far) * 1.001;
  const bytes = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const d = b.dots[Math.floor(i * step)]!;
    const q = (v: number): number => Math.max(0, Math.min(1023, Math.round((v / far) * 511.5 + 511.5)));
    const word = q(s.state[d * 4]! - b.x) | (q(s.state[d * 4 + 1]! - b.y) << 10) | (s.kind[d * 4]! << 20);
    bytes.set([word & 255, (word >> 8) & 255, (word >> 16) & 255], i * 3);
  }
  return { dots: toBase64(bytes), n, far: Math.round((far / Math.sqrt(step)) * 1000) / 1000, move: [round2(b.vx), round2(b.vy), round2(b.spin)] };
}
export function revived(o: Pick<Specimen, 'dots' | 'far'>): Crowd {
  const bytes = fromBase64(o.dots) ?? new Uint8Array(0);
  const n = Math.floor(bytes.length / 3);
  const state = new Float32Array(n * 4);
  const kind = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const word = bytes[i * 3]! | (bytes[i * 3 + 1]! << 8) | (bytes[i * 3 + 2]! << 16);
    state[i * 4] = (((word & 1023) - 511.5) / 511.5) * o.far;
    state[i * 4 + 1] = ((((word >> 10) & 1023) - 511.5) / 511.5) * o.far;
    kind.set([(word >> 20) & 7, 0, (i * 97) & 255, 200], i * 4);
  }
  return { state, kind, n };
}

export function slideOf(k: Pick<Kept, 'name' | 'code' | 'colors'> & { crowd?: number }): Slide | null {
  const recipe = decode(k.code);
  if (!recipe) return null;
  recipe.crowd = k.crowd ?? 1;
  const colors = unpackColors(k.colors);
  return { name: k.name, recipe, colors: colors && colors.length >= recipe.species ? colors : PALETTES[0]! };
}

// ---------------------------------------------------------------- the store

const LOOK_IDS: readonly LookId[] = ['temne', 'svetle', 'fluo', 'polar', 'rytina'];

/** Lays what was found over the defaults and leaves out what makes no sense. */
export function mend(raw: Partial<Record<keyof SaveData, unknown>>): SaveData {
  const d = defaults();
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  if (isObj(raw.atlas)) for (const [k, v] of Object.entries(raw.atlas)) if (/^\d+$/.test(k) && Number(k) < 32 && isObj(v) && typeof v.dots === 'string' && typeof v.code === 'string' && decode(v.code) && Number(v.far) > 0) d.atlas[k] = { ...(v as unknown as Specimen), from: String(v.from ?? ''), day: String(v.day ?? '') };
  if (Array.isArray(raw.mine)) d.mine = raw.mine.filter((v): v is Kept => isObj(v) && typeof v.code === 'string' && !!decode(v.code) && typeof v.id === 'string').map((v) => ({ ...v, name: String(v.name || 'Kapka').slice(0, NAME_MAX), crowd: Number(v.crowd) || 1 })).slice(0, MINE_MAX);
  d.been = strings(raw.been);
  d.seen = strings(raw.seen);
  if (isObj(raw.solved)) for (const [k, v] of Object.entries(raw.solved)) if (isObj(v) && typeof v.by === 'string' && /^[0+-]{4,9}$/.test(v.by)) d.solved[k] = { by: v.by, cards: Math.max(1, Number(v.cards) || 1), star: v.star === true };
  if (LOOK_IDS.includes(raw.light as LookId)) d.light = raw.light as LookId;
  if (typeof raw.eyes === 'boolean') d.eyes = raw.eyes;
  if (Number.isInteger(raw.level)) d.level = Math.max(0, raw.level as number);
  if (typeof raw.tuned === 'string') d.tuned = raw.tuned;
  if (Array.isArray(raw.brood)) d.brood = raw.brood.filter((v): v is SaveData['brood'][number] => isObj(v) && typeof v.code === 'string' && !!decode(v.code) && typeof v.colors === 'string').slice(0, 6);
  return d;
}

/** Saved worlds of the previous Dots. */
export function fromOld(old: unknown): Kept[] {
  if (!isObj(old) || !Array.isArray(old.items)) return [];
  return old.items.flatMap((f, i): Kept[] => {
    if (!isObj(f) || !isObj(f.recipe)) return [];
    const r = f.recipe as { species?: number; matrix?: number[]; counts?: number[]; physics?: never; layout?: never; seed?: number };
    if (!Array.isArray(r.matrix) || !Array.isArray(r.counts)) return [];
    const mean = r.counts.reduce((a, b) => a + (Number(b) || 0), 0) / Math.max(1, r.counts.length) || 1;
    const recipe = fixRecipe({ ...r, weights: r.counts.map((c) => c / mean), crowd: Number(f.density) || 1 });
    return [{ id: `stare${i}`, name: String(f.name || 'Kapka').slice(0, NAME_MAX), code: encode(recipe), crowd: recipe.crowd, colors: packColors(PALETTES[i % PALETTES.length]!), day: today(new Date(Number(f.created) || Date.now())) }];
  });
}

type Keys = keyof SaveData;

export class Save {
  data: SaveData;
  private readonly store: Store<SaveData & Record<string, unknown>>;

  constructor() {
    this.store = createStore<SaveData & Record<string, unknown>>('dots', {
      version: 3,
      defaults: defaults() as SaveData & Record<string, unknown>,
      migrate: (from, api) => {
        if (from >= 3) return;
        const mine = fromOld(api.legacyJSON('g92:dots:favorites'));
        if (mine.length) api.set('mine', mine.slice(0, MINE_MAX) as never);
        for (const k of ['settings', 'favorites', 'session', 'thumbs', 'visited']) api.removeLegacy(`g92:dots:${k}`);
      },
    });
    this.data = mend(this.store.all());
  }

  update<K extends Keys>(key: K, fn: (v: SaveData[K]) => SaveData[K] | void): void {
    const v = fn(this.data[key]);
    if (v !== undefined) this.data[key] = v as SaveData[K];
    this.store.set(key, this.data[key] as never);
  }

  /** The number of kinds in the atlas. */
  get found(): number {
    return Object.keys(this.data.atlas).length;
  }
  has(kind: number): boolean {
    return !!this.data.atlas[kind];
  }
  /** Something is shown for the first time and never again. */
  first(what: string): boolean {
    if (this.data.seen.includes(what)) return false;
    this.update('seen', (v) => void v.push(what));
    return true;
  }

  keep(s: Slide): Kept | null {
    if (this.data.mine.length >= MINE_MAX) return null;
    let at = Date.now();
    while (this.data.mine.some((o) => o.id === at.toString(36))) at++;
    const k: Kept = { id: at.toString(36), name: s.name.slice(0, NAME_MAX), code: encode(s.recipe), crowd: s.recipe.crowd, colors: packColors(s.colors.slice(0, 8)), day: today() };
    this.update('mine', (v) => void v.unshift(k));
    return k;
  }

  clear(): void {
    this.store.reset();
    this.data = defaults();
  }
}
