/** The system of creatures: eight builds times four natures. */
import type { Body } from './bodies';

export type BuildId = 'zrnko' | 'kulicka' | 'bunka' | 'housenka' | 'had' | 'ameba' | 'kruh' | 'obr';
export type NatureId = 'spi' | 'plave' | 'toci' | 'vari';

export interface Build {
  id: BuildId;
  name: string;
  latin: string;
  /** how to know it, for the atlas */
  how: string;
}
export interface Nature {
  id: NatureId;
  name: string;
  latin: string;
}
export const BUILDS: readonly Build[] = [
  { id: 'zrnko', name: 'Zrnka', latin: 'Granum', how: 'Pár teček, které se našly.' },
  { id: 'kulicka', name: 'Kuličky', latin: 'Globulus', how: 'Kulaté, uvnitř všude stejné.' },
  { id: 'bunka', name: 'Buňky', latin: 'Cellula', how: 'Kulaté, uprostřed jiná barva než na kraji.' },
  { id: 'housenka', name: 'Housenky', latin: 'Eruca', how: 'Dlouhé a pruhované.' },
  { id: 'had', name: 'Hadi', latin: 'Anguis', how: 'Dlouzí a bez pruhů.' },
  { id: 'ameba', name: 'Améby', latin: 'Amoeba', how: 'Pokaždé jiný tvar, žádný pořádný.' },
  { id: 'kruh', name: 'Kruhy', latin: 'Anulus', how: 'Uprostřed mají díru.' },
  { id: 'obr', name: 'Obři', latin: 'Gigas', how: 'Několik set teček pohromadě.' },
];
export const NATURES: readonly Nature[] = [
  { id: 'spi', name: 'spí', latin: 'dormiens' },
  { id: 'plave', name: 'plave', latin: 'natans' },
  { id: 'toci', name: 'točí se', latin: 'rotans' },
  { id: 'vari', name: 'vře', latin: 'fervens' },
];

export interface Kind {
  /** build × 4 + nature */
  id: number;
  name: string;
  /** "Vyfotil jsi …" */
  whom: string;
  build: Build;
  nature: Nature;
  latin: string;
}
const NAMES: readonly (readonly [string, string])[] = [
  ['Zrnko', 'zrnko'], ['Blecha', 'blechu'], ['Větrník', 'větrník'], ['Jiskra', 'jiskru'],
  ['Knedlík', 'knedlík'], ['Pulec', 'pulce'], ['Káča', 'káču'], ['Třasořitka', 'třasořitku'],
  ['Vajíčko', 'vajíčko'], ['Ponorka', 'ponorku'], ['Planeta', 'planetu'], ['Papiňák', 'papiňák'],
  ['Housenka', 'housenku'], ['Rychlík', 'rychlík'], ['Vrtule', 'vrtuli'], ['Harmonika', 'harmoniku'],
  ['Žížala', 'žížalu'], ['Úhoř', 'úhoře'], ['Laso', 'laso'], ['Vzteklá nudle', 'vzteklou nudli'],
  ['Kaluž', 'kaluž'], ['Strašidlo', 'strašidlo'], ['Palačinka', 'palačinku'], ['Kaše', 'kaši'],
  ['Kobliha', 'koblihu'], ['Plavací kruh', 'plavací kruh'], ['Kolotoč', 'kolotoč'], ['Ohnivý kruh', 'ohnivý kruh'],
  ['Ostrov', 'ostrov'], ['Velryba', 'velrybu'], ['Galaxie', 'galaxii'], ['Sopka', 'sopku'],
];
export const KINDS: readonly Kind[] = NAMES.map(([name, whom], id) => {
  const build = BUILDS[id >> 2]!;
  const nature = NATURES[id & 3]!;
  return { id, name, whom, build, nature, latin: `${build.latin} ${nature.latin}` };
});

const GIANT = 560;
export function buildOf(b: Body): number {
  if (b.n < 26) return 0;
  if (b.hole > 0.055) return 6;
  const long = b.long > 2.1 || (b.long > 1.7 && b.round < 0.55);
  if (long) return b.stripes >= 3 ? 3 : 4;
  if (b.n >= GIANT) return 7;
  if (b.round < 0.62) return 5;
  return b.layers > 0.42 ? 2 : 1;
}
/** From when it swims, turns and boils. What is long or torn does everything slower, but it shows more. */
const FROM: readonly (readonly [number, number, number])[] = [[0.62, 0.8, 2.8], [0.62, 0.75, 2.2], [0.62, 0.75, 2.2], [0.5, 0.3, 2.2], [0.5, 0.35, 2.2], [0.42, 0.35, 2], [0.4, 0.35, 1.4], [0.55, 0.35, 2.4]];
export function natureOf(b: Body, build = buildOf(b)): number {
  const [swim, turn, boil] = FROM[build]!;
  if (b.boil > boil) return 3;
  const speed = Math.hypot(b.vx, b.vy);
  const spin = Math.abs(b.spin);
  // a wheel that also travels: what is seen more?
  if (spin > turn && spin * Math.max(0.35, b.r) * 1.6 > speed) return 2;
  return speed > swim ? 1 : 0;
}
/** How close a body is to a nature, 1 = just there. Breeding needs to know that it is getting warmer. */
export function towards(b: Body, build: number, nature: number): number {
  const [swim, turn, boil] = FROM[build]!;
  const speed = Math.hypot(b.vx, b.vy);
  if (nature === 1) return (speed / swim) * (b.boil > boil ? 0.5 : 1);
  if (nature === 2) return (Math.abs(b.spin) / turn) * Math.min(1, (Math.abs(b.spin) * Math.max(0.35, b.r) * 1.6) / Math.max(0.05, speed)) * (b.boil > boil ? 0.5 : 1);
  return nature === 3 ? b.boil / boil : 1 - Math.min(1, Math.max(speed / swim, Math.abs(b.spin) / turn));
}
export function kindOf(b: Body): Kind {
  const build = buildOf(b);
  return KINDS[build * 4 + natureOf(b, build)]!;
}
