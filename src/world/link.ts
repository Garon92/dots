/**
 * Worlds as links. Version 1 of the code is as old as the first Dots and stays readable for ever:
 * version, colours S, S² × int8 likes (×100), S × uint16 shares, reach, friction×100, dt×100, force, beta×100,
 * layout, uint32 seed → base64url. New links add the colours (`c`), old ones had a density (`d`) instead of a crowd.
 */
import { MAX_SPECIES } from '../sim/law';
import { clamp, fixRecipe, LAYOUTS, round2, type Recipe } from './recipe';
import { OLD } from './old';
import { PALETTES, worldOf } from './worlds';

/** A drop that somebody can keep, send or open. */
export interface Slide {
  name: string;
  recipe: Recipe;
  colors: readonly string[];
}

const VERSION = 1;
export const NAME_MAX = 32;

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromBase64(text: string): Uint8Array | null {
  if (!/^[\w-]*$/.test(text)) return null;
  try {
    const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

export function encode(r: Recipe): string {
  const S = r.species;
  const bytes = new Uint8Array(2 + S * S + S * 2 + 10);
  const view = new DataView(bytes.buffer);
  let o = 0;
  bytes[o++] = VERSION;
  bytes[o++] = S;
  for (const v of r.matrix) view.setInt8(o++, Math.round(v * 100));
  for (const w of r.weights) {
    view.setUint16(o, clamp(Math.round(w * 500), 0, 65535), true);
    o += 2;
  }
  const p = r.physics;
  for (const v of [p.rMax, p.friction * 100, p.dt * 100, p.force, p.beta * 100, LAYOUTS.indexOf(r.layout)]) bytes[o++] = clamp(Math.round(v), 0, 255);
  view.setUint32(o, r.seed, true);
  return toBase64(bytes);
}

export function decode(code: string): Recipe | null {
  const bytes = fromBase64(code.trim());
  if (!bytes || bytes.length < 2 || bytes[0] !== VERSION) return null;
  const S = bytes[1]!;
  if (S < 1 || S > MAX_SPECIES || bytes.length < 2 + S * S + S * 2 + 10) return null;
  const view = new DataView(bytes.buffer);
  let o = 2;
  const matrix = Array.from({ length: S * S }, () => view.getInt8(o++) / 100);
  const counts = Array.from({ length: S }, () => {
    o += 2;
    return view.getUint16(o - 2, true);
  });
  const mean = counts.reduce((a, b) => a + b, 0) / S || 1;
  const byte = (): number => bytes[o++]!;
  const physics = { rMax: byte(), friction: byte() / 100, dt: byte() / 100, force: byte(), beta: byte() / 100 };
  const layout = LAYOUTS[byte()] ?? 'random';
  return fixRecipe({ species: S, matrix, weights: counts.map((c) => round2(c / mean)), physics, crowd: 1, layout, seed: view.getUint32(o, true) });
}

const HEX = /^([0-9a-f]{6}){1,8}$/i;
export const packColors = (c: readonly string[]): string => c.map((x) => x.slice(1)).join('');
export const unpackColors = (s: string | null | undefined): string[] | null => (s && HEX.test(s) ? s.match(/.{6}/g)!.map((x) => `#${x.toLowerCase()}`) : null);

export function toHash(s: Slide): string {
  const q = new URLSearchParams({ w: encode(s.recipe), c: packColors(s.colors.slice(0, s.recipe.species)) });
  if (s.recipe.crowd !== 1) q.set('d', String(round2(s.recipe.crowd)));
  if (s.name) q.set('n', s.name.slice(0, NAME_MAX));
  return `#${q}`;
}

export type Landing = { slide: Slide } | { world: string } | { broken: true } | null;

export function fromHash(hash: string): Landing {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const w = q.get('w');
  const p = q.get('p');
  if (w !== null) {
    const recipe = w.length < 400 ? decode(w) : null;
    if (!recipe) return { broken: true };
    const d = Number(q.get('d'));
    if (d > 0) recipe.crowd = clamp(d, 0.1, 3);
    const colors = unpackColors(q.get('c'));
    return { slide: { name: (q.get('n') ?? '').slice(0, NAME_MAX) || 'Kapka z odkazu', recipe, colors: colors && colors.length >= recipe.species ? colors : PALETTES[recipe.seed % PALETTES.length]! } };
  }
  if (p !== null) {
    if (worldOf(p)) return { world: p };
    const old = OLD[p];
    const recipe = old && decode(old[1]);
    return recipe ? { slide: { name: old[0], recipe, colors: PALETTES[p.length % PALETTES.length]! } } : { broken: true };
  }
  return null;
}
