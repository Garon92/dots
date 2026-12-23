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
  /** "Chytni si …" */
  whom: string;
  /** what the naturalist wrote next to the picture */
  note: string;
  build: Build;
  nature: Nature;
  latin: string;
}
const NAMES: readonly (readonly [string, string, string])[] = [
  ['Zrnko', 'zrnko', 'Pár teček, které se potkaly a zůstaly. Víc od života nechtějí.'],
  ['Blecha', 'blechu', 'Malá, rychlá a nikdy doma. Chytit ji chce cvik.'],
  ['Větrník', 'větrník', 'Točí se i bez větru. Nikdo mu to neřekl.'],
  ['Jiskra', 'jiskru', 'Chvíli svítí, chvíli se rozpadá. Dlouho na jednom místě nevydrží.'],
  ['Knedlík', 'knedlík', 'Kulatý, měkký a stejný, ať se díváš odkudkoli. Omáčka chybí.'],
  ['Pulec', 'pulce', 'Kulička, která dostala nápad. Kam plave, se dozví, až tam bude.'],
  ['Káča', 'káču', 'Roztočila se sama a neumí přestat.'],
  ['Třasořitka', 'třasořitku', 'Třese se, i když jí není zima. Nejspíš povaha.'],
  ['Vajíčko', 'vajíčko', 'Uvnitř má jinou barvu než venku. Co se z něj vylíhne, se zatím neví.'],
  ['Ponorka', 'ponorku', 'Posádka sedí uprostřed a plášť ji veze.'],
  ['Planeta', 'planetu', 'Má jádro, kůru a den dlouhý asi vteřinu.'],
  ['Papiňák', 'papiňák', 'Uvnitř to vře a poklička drží jen tak tak.'],
  ['Housenka', 'housenku', 'Pruhovaná od hlavy k ocasu. Který konec je hlava, poznáš podle očí.'],
  ['Rychlík', 'rychlík', 'Vagony drží pohromadě, strojvedoucí neznámý.'],
  ['Vrtule', 'vrtuli', 'Housenka, která si spletla směr a už u toho zůstala.'],
  ['Harmonika', 'harmoniku', 'Natahuje se a smršťuje, jen nehraje.'],
  ['Žížala', 'žížalu', 'Dlouhá a jednobarevná. Čeká na déšť, i když bydlí ve vodě.'],
  ['Úhoř', 'úhoře', 'Proklouzne skoro všude. Fotit se nerad nechá.'],
  ['Laso', 'laso', 'Točí se dokola a chytá, co jde kolem. Většinou nic.'],
  ['Vzteklá nudle', 'vzteklou nudli', 'Kroutí se vzteky. Důvod nikdy neřekla.'],
  ['Kaluž', 'kaluž', 'Nemá tvar a nemrzí ji to.'],
  ['Strašidlo', 'strašidlo', 'Plave pomalu a potichu. Bú.'],
  ['Palačinka', 'palačinku', 'Obrací se sama, pánev nepotřebuje.'],
  ['Kaše', 'kaši', 'Bublá, kypí a utíká z hrnce.'],
  ['Kobliha', 'koblihu', 'Díra uprostřed je schválně. Marmeláda se nenašla.'],
  ['Plavací kruh', 'plavací kruh', 'Plave sám a nikoho neveze.'],
  ['Kolotoč', 'kolotoč', 'Nejvzácnější ze všech. Sám se roztočí jen málokdy.'],
  ['Ohnivý kruh', 'ohnivý kruh', 'Proskočit jím se nedoporučuje.'],
  ['Ostrov', 'ostrov', 'Stovky teček na jednom místě. Palmy zatím žádné.'],
  ['Velryba', 'velrybu', 'Největší plavec v kapce. Ostatní uhýbají.'],
  ['Galaxie', 'galaxii', 'Stovky teček krouží kolem středu. Jako ta nad námi, jen o dost menší.'],
  ['Sopka', 'sopku', 'Obr, kterého něco rozčílilo. Radši se dívej z dálky.'],
];
export const KINDS: readonly Kind[] = NAMES.map(([name, whom, note], id) => {
  const build = BUILDS[id >> 2]!;
  const nature = NATURES[id & 3]!;
  return { id, name, whom, note, build, nature, latin: `${build.latin} ${nature.latin}` };
});

const GIANT = 560;
/** from when one colour is inside and another one outside */
export const LAYERED = 0.42;
export function buildOf(b: Body): number {
  if (b.n < 26) return 0;
  // a maze with a few gaps is not a doughnut, no matter how big it is
  if (b.hole > (b.n >= GIANT ? 0.17 : 0.055)) return 6;
  const long = b.long > 2.1 || (b.long > 1.7 && b.round < 0.55);
  if (long) return b.stripes >= 3 ? 3 : 4;
  if (b.n >= GIANT) return 7;
  if (b.round < 0.62) return 5;
  return b.layers > LAYERED ? 2 : 1;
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
