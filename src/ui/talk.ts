/** What a naturalist whispers while he looks. One sentence for every nature, a few of them only for somebody. */
import type { Kind } from '../world/kinds';

const NATURE: Record<string, readonly string[]> = {
  spi: ['spí a nic neřeší', 'odpočívá po náročném nicnedělání', 'čeká, až se něco stane', 'předstírá, že tu není', 'přemýšlí o večeři', 'má dnes volno'],
  plave: ['někam moc spěchá', 'ví přesně, kam chce. Aspoň to tak vypadá', 'je na lovu', 'jde se podívat, co je za rohem', 'zapomněl, kam vlastně plave', 'zkouší nový rekord'],
  toci: ['se točí a točí a točí', 'hledá svůj vlastní konec', 'tancuje, i když nehraje hudba', 'zítra bude mít závrať'],
  vari: ['má dnes špatnou náladu', 'se nemůže rozhodnout, jak vypadat', 'by potřeboval uklidnit', 'kypí nadšením', 'se hádá sám se sebou'],
};
const OWN: Record<string, readonly string[]> = {
  Planeta: ['má oběžnou dráhu nakrátko', 'obydlená, soudě podle očí'],
  Galaxie: ['celé stovky teček, a všechny dokola'],
  Velryba: ['největší zvíře v okolí dvou milimetrů'],
  Ponorka: ['periskop zatím nevysunula'],
  Vajíčko: ['co se z něj vylíhne, se neví'],
  Housenka: ['motýl z ní nebude, ale snaží se'],
  Rychlík: ['jede bez zastávky'],
  Knedlík: ['bez omáčky'],
  Kaše: ['klidně i bez kakaa'],
  Kobliha: ['díra je tam schválně'],
  Žížala: ['čeká na déšť. Marně, už je pod vodou'],
  Strašidlo: ['bú'],
  Papiňák: ['poklička drží jen tak tak'],
  Ostrov: ['zatím neobydlený'],
};
let last = '';
export function talk(k: Kind): string {
  const own = OWN[k.name] ?? [];
  const all = [...own, ...own, ...NATURE[k.nature.id]!].filter((t) => t !== last);
  return (last = all[Math.floor(Math.random() * all.length)]!);
}
