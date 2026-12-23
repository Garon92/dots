/** Puzzles: a drop with a wish. Cards say who likes whom, some of them have to be turned. */
import type { Goal } from './goals';
import { fixRecipe, type Recipe } from './recipe';

/** square reaches of every puzzle, the same on every screen */
export const PUZZLE_AREA = 110;
/** how much a card is worth */
const LIKE = 0.7;

export type Sign = '0' | '+' | '-';
/** the order in which a card turns */
const NEXT: Record<Sign, Sign> = { '0': '+', '+': '-', '-': '0' };
export const turned = (s: Sign): Sign => NEXT[s];

export interface Puzzle {
  id: string;
  name: string;
  /** what should be in the drop */
  ask: string;
  /** what is said when it is there */
  done: string;
  colors: readonly string[];
  /** row = who, column = whom: + likes, - runs away, 0 does not care */
  start: string;
  /** x = this card cannot be turned */
  fixed?: string;
  goal: Goal;
  /** the fewest cards that have to be turned, found by trying all of them */
  par: number;
  /** what works, the nearest ways first */
  ways: readonly string[];
}

export const speciesOf = (cards: string): number => Math.round(Math.sqrt(cards.length));
export const likesOf = (cards: string): number[] => [...cards].map((c) => (c === '+' ? LIKE : c === '-' ? -LIKE : 0));
export function recipeOf(cards: string, seed = 7919): Recipe {
  const species = speciesOf(cards);
  return fixRecipe({ species, matrix: likesOf(cards), weights: new Array<number>(species).fill(1), seed });
}
/** How many cards are different. */
export const distance = (a: string, b: string): number => [...a].reduce((n, c, i) => n + (c === b[i] ? 0 : 1), 0);
/** The way that is the closest one from here. */
export const nearestWay = (p: Puzzle, cards: string): string => p.ways.reduce((best, w) => (distance(w, cards) < distance(best, cards) ? w : best));

const RED = '#ff6a52';
const BLUE = '#46b9f0';
const YELLOW = '#ffd04f';
const GREEN = '#7fdc5c';
const ORANGE = '#ff8f45';
const WHITE = '#f4efe0';
const PINK = '#ff86b4';
const TEAL = '#3fd0c2';
const VIOLET = '#ab8bff';

/** id, name, wish, what is said at the end, colours, cards at the start, which of them are fixed (x), goal, par, ways */
type Row = readonly [string, string, string, string, readonly string[], string, string, Goal, number, string];
const kind = (many: number, build?: number, nature?: number): Goal => ({ want: 'kind', many, ...(build === undefined ? {} : { build }), ...(nature === undefined ? {} : { nature }) });
const ROWS: readonly Row[] = [
  // two colours
  ['samotarky', 'Samotářky', 'Červené plavou každá sama. Ať se taky mají ke komu přitulit.', 'Nikdo už není sám', [RED, BLUE], '000+', '....', { want: 'held' }, 1, '+00+ 0000'],
  ['vajicka', 'Vajíčka', 'Aspoň 6 vajíček: uvnitř červená, kolem ní modrá.', 'Vajíčka jsou na světě', [RED, BLUE], '+0--', '....', { want: 'cell', core: 0, coat: 1, many: 6 }, 1, '+0+-'],
  ['zvlast', 'Každá zvlášť', 'Slepily se k sobě. Ať je každá barva jenom se svými.', 'A je klid', [GREEN, ORANGE], '+00+', '....', { want: 'apart' }, 1, '+0-+ +-0+'],
  ['lina', 'Líná kapka', 'Nikomu se nechce. Rozhýbej to, ať tu skáče aspoň 10 blech.', 'Hop, hop, hop', [YELLOW, PINK], '000-', '....', kind(10, 0, 1), 1, '0-0- 00--'],
  ['housenky', 'Housenky', 'Ať tu leze aspoň 5 pruhovaných housenek.', 'Lezou jedna přes druhou', [GREEN, YELLOW], '+-0+', '....', kind(5, 3), 2, '--0- 0-0-'],
  ['kobliha', 'Kobliha', 'Upeč koblihu. Díra uprostřed je povinná.', 'Dobrou chuť', [ORANGE, WHITE], '+00+', '....', kind(1, 6), 2, '-00-'],
  ['velryba', 'Velryba', 'Vypusť velrybu. Je obrovská a nikdy nestojí na místě.', 'Uhněte, plave', [TEAL, BLUE], '+0--', '....', kind(1, 7, 1), 2, '+0++'],
  ['naruby', 'Naruby', 'Obrať vajíčka naruby: modrá patří dovnitř a červená ven. Stačí 5.', 'Úplně naopak', [RED, BLUE], '+0+-', '....', { want: 'cell', core: 1, coat: 0, many: 5 }, 2, '-0++'],
  // three colours, some cards are fixed
  ['party', 'Tři party', 'Tři barvy, tři party. Nikdo se s nikým nemíchá.', 'Každý má svoje kamarády', [RED, BLUE, YELLOW], '0--0-00-0', 'xxx..x.x.', { want: 'apart' }, 2, '0--0+0--0'],
  ['vrtule', 'Vrtule', 'Ať se tu točí aspoň 2 vrtule. To jsou housenky, které se motají dokola.', 'Připravit ke startu', [ORANGE, WHITE, TEAL], '---00+00-', 'x.x..x..x', kind(2, 3, 2), 2, '-----+00-'],
  ['papinaky', 'Papiňáky', 'Aspoň 4 buňky, ve kterých to vře.', 'Hlavně nezvedat pokličku', [YELLOW, RED, WHITE], '0-+--0000', 'xxx.x..x.', kind(4, 2, 3), 2, '0-++-000+'],
  ['vylet', 'Na výletě', 'Žlutá ať se toulá sama po celé kapce. Ostatní zůstanou doma, pěkně pohromadě.', 'Žlutá posílá pozdrav', [VIOLET, GREEN, YELLOW], '--00-0000', '..x..xxxx', { want: 'loose', color: 2 }, 2, '+-00+0000 -+00+0000'],
  ['strasidla', 'Strašidlo', 'Přivolej strašidlo. Nemá pořádný tvar a potichu plave kapkou.', 'Bú', [WHITE, TEAL, VIOLET], '-00000--0', 'x.x..x..x', kind(1, 5, 1), 2, '-00-+0--0 -00-00+-0'],
  ['rychliky', 'Rychlíky', 'Aspoň 3 rychlíky. Pruhovaný vlak, který někam opravdu jede.', 'Příští zastávka: kraj kapky', [RED, WHITE, BLUE], '00---+00-', '..x.xx..x', kind(3, 3, 1), 2, '-----+00-'],
  ['nudle', 'Polívka', 'Uvař nudlovou polívku. Osm dlouhých nudlí bude stačit.', 'Nudle jsou měkké', [YELLOW, ORANGE, RED], '000----00', '..xx..xx.', kind(8, 4), 2, '0-0-0--00'],
  ['krouzky', 'Dva kroužky', 'Ať jsou tu najednou aspoň 2 kroužky s dírou uprostřed.', 'Trefa', [PINK, TEAL, WHITE], '--0---++0', 'xx..x.x..', kind(2, 6), 2, '--0--+++- --0--0++-'],
  ['planety', 'Planety', 'Ať se tu točí aspoň 2 planety. Mají jádro a kolem něj kůru.', 'Vesmír na sklíčku', [ORANGE, BLUE, YELLOW], '++000-+0-', '.x.x..xx.', kind(2, 2, 2), 2, '++000++0+'],
  // only a few cards are fixed
  ['uhori', 'Úhoři', 'Aspoň 3 úhoři. Dlouzí, hladcí a pořád na cestách.', 'Zkus je chytit', [TEAL, VIOLET, GREEN], '0-0000---', 'xx..x....', kind(3, 4, 1), 2, '0-000---+'],
  ['zloutky', 'Dvojí žloutky', 'Vajíčka v modré skořápce: aspoň 3 s červeným žloutkem a 3 se žlutým.', 'Slepice kroutí hlavou', [RED, BLUE, YELLOW], '-00000-0-', '..x..x.x.', { want: 'both', a: { want: 'cell', core: 0, coat: 1, many: 3 }, b: { want: 'cell', core: 2, coat: 1, many: 3 } }, 3, '+000-0-0+'],
  ['pulci', 'Pulci', 'Aspoň 3 pulci: kulatí a plavou si, kam chtějí.', 'Jednou z nich budou žáby', [GREEN, YELLOW, BLUE], '+-----0+-', 'x.x..x...', kind(3, 1, 1), 2, '+-----+-- +---+-++- +--+--0--'],
  ['vetrniky', 'Větrníky', 'Osmnáct větrníků. Jsou to ty drobné, co se točí na místě.', 'Fouká, a pořádně', [PINK, YELLOW, TEAL], '-00--+-0-', 'x...x.x..', kind(18, 0, 2), 2, '--0----0- --0--0-0- -0---0-0-'],
  ['palacinka', 'Palačinka', 'Palačinka je beztvará placka, která se sama otáčí. Stačí jedna.', 'Ani se nepřipálila', [YELLOW, ORANGE, WHITE], '-00000---', 'x.x...x.x', kind(1, 5, 2), 2, '-000+0-0-'],
  ['ponorky', 'Ponorky', 'Aspoň 2 ponorky: posádka uvnitř, plášť kolem a plnou parou vpřed.', 'Periskop nahoru', [ORANGE, TEAL, BLUE], '--0+-0+0+', '..xx..x.x', kind(2, 2, 1), 2, '+00+-0+0+ -+0++0+0+ ++0+-0+0+'],
  // everything can be turned
  ['cirkus', 'Bleší cirkus', 'Cirkus potřebuje aspoň 35 skákajících blech.', 'Představení začíná', [VIOLET, YELLOW, RED], '000---00-', '.........', kind(35, 0, 1), 2, '000------'],
  ['smes', 'Od každé něco', 'Ať je tu aspoň 14 tvorů a každý má v sobě všechny tři barvy.', 'Spravedlivě rozděleno', [RED, GREEN, WHITE], '00---000-', '.........', { want: 'together', many: 14 }, 2, '-----000- -0----00- -0---0-0-'],
  ['laso', 'Laso', 'Dlouhé, hladké a točí se dokola. Jedno stačí.', 'Jihá', [ORANGE, BLUE, WHITE], '---0000-0', '.........', kind(1, 4, 2), 2, '----00--0'],
  ['snidane', 'Snídaně', 'Tři vajíčka a k tomu čtyři pruhované housenky. Najednou.', 'Kdo by to jedl', [WHITE, YELLOW, GREEN], '--+--+--+', '.........', { want: 'both', a: kind(3, 2), b: kind(4, 3) }, 3, '--+-++-0- +-+--+0-- 0-+--+0-0 --+-0+-0- 0-+--+0-- --0+----+'],
  ['sopka', 'Sopka', 'Probuď sopku. Je to obr a všechno v něm vře.', 'Nepřibližovat se', [RED, ORANGE, YELLOW], '0--0-0-++', '.........', kind(1, 7, 3), 3, '--00-0-+- --00-0-+0 0-+0+0-0+'],
  ['galaxie', 'Galaxie', 'Roztoč galaxii: stovky teček, které krouží kolem jednoho středu.', 'A pak že je to jen kapka vody', [VIOLET, PINK, WHITE], '00+-0000-', '.........', kind(1, 7, 2), 3, '00++000++'],
  ['archa', 'Noemova archa', 'Ať je tu od všeho něco: aspoň 6 z osmi tvarů, které zná atlas.', 'Všichni na palubě', [BLUE, WHITE, TEAL], '+--0--0--', '.........', { want: 'ark', many: 6 }, 3, '+--00+00- +--0-00+0'],
];
export const PUZZLES: readonly Puzzle[] = ROWS.map(([id, name, ask, done, colors, start, fixed, goal, par, ways]) => ({ id, name, ask, done, colors, start, ...(fixed.includes('x') ? { fixed } : {}), goal, par, ways: ways ? ways.split(' ') : [] }));
