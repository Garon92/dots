/** The collection: six boxes of slides, six drops in each. */
import { PHYSICS } from '../sim/law';
import type { Recipe } from './recipe';

export interface World {
  id: string;
  name: string;
  /** one sentence on the label */
  say: string;
  box: number;
  colors: readonly string[];
  recipe: Recipe;
}
export interface Box {
  id: string;
  name: string;
  /** where the drops come from */
  from: string;
  worlds: readonly World[];
}

/** id, name, sentence, colours, shares, seed, likes in hundredths (row = who, column = whom) */
type Slide = readonly [string, string, string, string, readonly number[], number, readonly number[]];
const SLIDES: readonly (readonly [string, string, string, readonly Slide[]])[] = [
  ['louze', 'Louže', 'Stačí zaprší a hned je tu plno.', [
    ['mikrobi', 'Mikrobi', 'Jsou kulatí nebo trojnozí a někteří nosí modrou čepici.', '58e6bf fff2d6 ff84a6 45a9ff', [0.57, 0.91, 0.99, 1.27], 1,
      [15, 57, 72, -78,  57, 24, 24, 76,  72, 24, -64, -47,  -78, 76, -47, 7]],
    ['hvezdice', 'Hvězdice', 'Pět cípů má jen ta, která si najde pět zlatých.', 'ff6b5e ffc36b 35c4c0 fff0d8', [1.14, 0.55, 1.18, 0.92], 0,
      [-28, -86, -90, -93,  -99, -82, -29, 12,  74, 31, 52, -42,  -67, 12, -27, 15]],
    ['slunicka', 'Sluníčka', 'Paprsky jim drží, dokud do nich nikdo nestrčí.', '8fd86a ffc857 46c9b2 ff7e5c', [0.57, 0.91, 0.99, 1.27], 1,
      [15, 57, 72, -78,  61, 24, 24, 76,  -95, 76, -64, -47,  -89, -81, -35, 7]],
    ['panacci', 'Panáčci', 'Mají hlavu a břicho. Na nohy se nedostalo.', 'ffd43b ff7a3c 8fdc4a ff5377 fff3cf 38c9c4', [0.91, 0.8, 0.54, 1.44, 0.77, 1], 12,
      [82, 17, -98, 4, 30, -74,  17, 34, -15, -64, -58, -55,  -98, -15, 3, 78, 34, 13,  4, -64, 78, -1, -41, -15,  30, -58, 34, -41, 40, -58,  -74, -55, 13, -15, -58, -88]],
    ['ouska', 'Ouška', 'Kolik má kdo uší, to je tady jen otázka štěstí.', 'ff8a4c ffd76a ff5f7e 5ad6c8', [0.65, 0.56, 1.12, 1.48], 50,
      [66, -97, 83, -33,  -19, -97, 68, 18,  5, 9, -29, 40,  -32, 92, 69, 45]],
    ['stuzky', 'Stužky', 'Nejdřív jich je plno krátkých. Pak se začnou navazovat.', 'ff8f57 6fdcd6', [1.07, 0.6], 8,
      [-35, 52,  52, -35]],
  ]],
  ['rybnik', 'Rybník', 'Z mělčiny hned vedle rákosí.', [
    ['rybicky', 'Rybičky', 'Kdo má ocásek, je rybička. Kdo nemá, je bublina.', 'ff7a5c ffc36b 35c4c0 fff0d8', [1, 1, 1, 1], 7,
      [-15, 97, -69, -19,  35, -16, -60, -58,  -2, -8, -91, -28,  -5, -99, -96, 30]],
    ['ameby', 'Améby', 'Pokaždé vypadají jinak a pořád si něco dávají k večeři.', '8fd86a ffc857 46c9b2 ff7e5c', [0.62, 1.34, 0.56, 0.61], 36,
      [-24, -34, -45, 14,  -91, 12, -33, -13,  79, -37, -2, 59,  -16, 30, -17, 37]],
    ['vazky', 'Vážky', 'Mají velké barevné oko a za ním dlouhý ocas.', '58e6bf fff2d6 ff84a6 45a9ff ffd25e b79dff', [0.93, 0.9, 0.58, 1.27, 1.43, 1.23], 9,
      [-74, -62, -77, 50, 25, 89,  -62, -87, 67, 24, 51, -48,  -77, 67, 70, -95, 38, -97,  50, 24, -95, 47, 55, 92,  25, 51, 38, 55, -92, 97,  89, -48, -97, 92, 97, -10]],
    ['zelvicky', 'Želvičky', 'Zelený krunýř, nožičky kolem a pořád se otáčejí.', '8fd86a ffc857 46c9b2 ff7e5c efe6c0', [1.1, 0.42, 0.74, 1.35, 1.18], 355945509,
      [33, -48, 2, -9, 15,  -64, 49, 57, -39, -81,  -60, 90, -85, 72, -84,  -20, 11, -91, -67, 66,  17, -84, 37, -16, -90]],
    ['zizaly', 'Duhové žížaly', 'Čím je která delší, tím hůř se otáčí.', '58e6bf fff2d6 ff84a6 45a9ff ffd25e b79dff', [0.94, 0.81, 0.93, 1.11, 0.83, 0.64], 22,
      [22, 69, -50, -2, -52, 74,  70, 28, 88, -47, 19, -41,  -51, 80, 22, 89, -58, 2,  -4, -38, 74, 21, 81, -38,  -45, 13, -36, 85, 26, 83,  76, -57, 16, -59, 67, 26]],
    ['brouci', 'Brouci', 'Lezou mezi kytičkami a drží se jeden druhého.', 'ff9a5e ea5f93 8b7bff 3fcdf0 ffe08c 97e57d', [0.86, 1.51, 0.57, 1.49, 1.15, 1.13], 15,
      [21, 8, -62, -6, 97, 54,  8, -56, -39, -12, -59, 17,  -62, -39, 60, 17, 15, 80,  -6, -12, 17, -49, 20, 84,  97, -59, 15, 20, -75, -36,  54, 17, 80, 84, -36, 83]],
  ]],
  ['drez', 'Dřez', 'Nádobí počká, tohle ne.', [
    ['bonbony', 'Bonbony', 'Každá barva si drží svůj bonbon a s ostatními se nemíchá.', 'ff5c8a ffe07a 62d9ff c79bff', [1.19, 0.81, 0.52, 1.3], 0,
      [4, -50, -78, -38,  -30, 21, -33, -79,  -83, -38, 13, -37,  -37, -84, -36, 15]],
    ['melouny', 'Melouny', 'Červené, zelené i s pecičkami. Některé už někdo nakrojil.', 'ff5a6e 2fd07c ffe9a8 ff9a5a', [1.35, 0.96, 0.7, 1.32], 49,
      [97, 13, -51, -94,  9, 37, -21, -83,  41, -57, -73, 67,  39, -89, 4, 5]],
    ['oka', 'Volská oka', 'Bílek se vždycky postaví kolem žloutku. Úplně sám.', 'fff1d8 ffb32e', [0.84, 0.84], 60,
      [-29, 15,  87, 50]],
    ['precliky', 'Preclíky', 'Z pruhovaných válečků se časem uplete jeden obrovský.', 'ff5c8a ffe07a', [1.12, 1.17], 16,
      [-37, 42,  42, -37]],
    ['cukrkandl', 'Cukrkandl', 'Nikdo ho nenavlékal. Korálky samy vědí, kam patří.', 'ff6f91 ffc75f f9f1dc 5cc8ff 67dba0', [1.06, 0.8, 0.79, 0.58, 0.38], 2698589074,
      [-95, -52, -29, -100, 45,  -38, -100, -100, 100, -21,  -100, -100, -26, -89, -7,  -94, 8, -42, -100, -43,  100, 73, -37, -100, -13]],
    ['vcely', 'Včely', 'Přilétly na sladké. Mají zadeček, bříško i křidélka.', 'ffd43b ff7a3c 8fdc4a ff5377 fff3cf 38c9c4', [1, 1.51, 1.39, 1.24, 1.17, 0.83], 11,
      [53, 15, -44, -98, -11, 1,  15, 47, 38, 71, 90, -53,  -44, 38, 48, -92, 38, 23,  -98, 71, -92, -5, -45, -70,  -11, 90, 38, -45, -69, -66,  1, -53, 23, -70, -66, 20]],
  ]],
  ['more', 'Moře', 'Slané, hluboké a pořád v pohybu.', [
    ['utes', 'Korálový útes', 'Roste pomalu, zato nikdy nepřestane.', 'ff9a5e ea5f93 8b7bff 3fcdf0 ffe08c', [0.59, 0.95, 0.74, 0.4, 1.17], 17,
      [-17, -3, -31, -37, -2,  1, -5, 3, -45, -46,  -29, 15, -14, 12, -28,  -47, -46, 4, -4, 19,  10, -41, -41, 5, -13]],
    ['hejna', 'Hejna', 'Každá barva honí jinou. Nikdo ještě nevyhrál.', 'c4ecff 4fb4ff ff7389 ffd27a', [0.41, 0.51, 0.83, 1.07], 0,
      [10, 35, -57, -72,  -72, 10, 35, -57,  -57, -72, 10, 35,  35, -57, -72, 10]],
    ['krabi', 'Krabi', 'Chodí bokem, protože dopředu nevidí.', 'ff6b5e ffc36b 35c4c0 fff0d8', [1.05, 0.64, 1.18, 0.54], 25,
      [-79, 92, 83, -65,  -72, 79, 92, -88,  86, -14, -18, 3,  69, -59, -32, -50]],
    ['kosti', 'Kosti a perly', 'Rybí kostry a perly. Kdo tady asi obědval?', 'ffb3c7 8fd3ff e9dcff a8f0cf ffe3a6 b7a4ff', [1, 1, 1, 1, 1, 1], 7,
      [-58, 31, -76, 59, -51, 14,  59, 60, -95, -77, 19, 97,  -68, -9, -66, 29, -9, 41,  94, 21, -76, 15, -44, -60,  -71, -34, -48, 82, 15, -54,  -31, -11, 78, 5, -20, -48]],
    ['hlavouni', 'Hlavouni', 'Tělo z proužků a na konci velká hlava.', 'b6d94c 3fbf8f f5e9c8 ff8c5a 5fc6e8 e58bd0', [1.4, 0.41, 0.58, 1.38, 0.94, 0.81], 22,
      [-26, 68, -45, 63, 31, -61,  68, -81, -41, -13, -46, 80,  -45, -41, 91, 47, -32, 31,  63, -13, 47, -43, -92, 71,  31, -46, -32, -92, 12, 40,  -61, 80, 31, 71, 40, -78]],
    ['perlorodky', 'Perlorodky', 'Pod bílou skořápkou mají schovanou celou paletu.', 'ff7da0 57c7ff ffe9c9 ffb35c a99bff', [0.85, 0.94, 0.68, 1.94, 0.95], 2191953526,
      [-24, 100, -84, -14, -100,  29, 100, 13, -21, -90,  -84, 100, -60, 72, -100,  66, 88, -22, 68, -100,  100, -75, 88, 68, -39]],
  ]],
  ['puda', 'Půda', 'Kape tam střechou do starého hrnce.', [
    ['blechy', 'Blechy', 'Nikdo jich nechytí víc než dvě najednou.', 'b6e04c 35c79a', [1.07, 0.6], 8,
      [-93, -36,  -66, -57]],
    ['koralky', 'Korálky', 'Osm barev pořád dokola. Někdy se šňůrka chytí za konec.', 'ff9a5e ea5f93 8b7bff 3fcdf0 ffe08c 97e57d ffffff ff6e6e', [1.02, 1.6, 0.72, 0.64, 0.92, 1.39, 1.6, 0.91], 3,
      [56, 73, -16, -63, -63, -63, -16, 59,  59, 56, 73, -16, -63, -63, -63, -16,  -16, 59, 56, 73, -16, -63, -63, -63,  -63, -16, 59, 56, 73, -16, -63, -63,  -63, -63, -16, 59, 56, 73, -16, -63,  -63, -63, -63, -16, 59, 56, 73, -16,  -16, -63, -63, -63, -16, 59, 56, 73,  73, -16, -63, -63, -63, -16, 59, 56]],
    ['prstynky', 'Prstýnky', 'Když se housenka chytí za ocas, vznikne prstýnek.', 'ff6d5a ffcf57 59d8b8 7fa4ff d9a5ff', [0.77, 2.67, 0.42, 0.47, 0.64], 3538340380,
      [-26, -100, 48, 46, -85,  -69, -51, 78, -50, -93,  -99, -62, 86, 28, -65,  -67, 29, 100, 82, 73,  -33, -33, 68, 50, 51]],
    ['cvrnkacky', 'Cvrnkačky', 'Pět barev v jedné kuličce. Šťouchni si.', 'ff5c8a ffe07a 62d9ff c79bff fff4e4', [1.18, 0.55, 1.31, 1.2, 0.91], 12,
      [59, 96, -1, -1, 54,  54, 59, 96, -1, -1,  -1, 54, 59, 96, -1,  -1, -1, 54, 59, 96,  96, -1, -1, 54, 59]],
    ['klobouky', 'Klobouky', 'Kdo má klobouk, ten zdraví. Kdo nemá, ten závidí.', 'ff9a5e ffd76a 5ad6c8 7fb2ff c59bff', [1.11, 1.05, 1.3, 1.3, 0.7], 259119582,
      [-20, -41, 100, 9, -17,  -20, 87, 33, -81, -30,  8, 55, -100, -38, 10,  -48, 42, -60, 71, -38,  44, 35, -79, 40, -84]],
    ['krajka', 'Krajka', 'Tu by nikdo rukama neuháčkoval.', 'f6ecd2 ff7f9c 4fc9b0 ffc76b 8f9dff', [1.29, 1.27, 2.21, 0.75, 1.2], 1580504831,
      [-19, -70, -100, 16, -2,  -73, -45, -25, 23, -66,  -51, -12, -28, 13, -90,  -100, -70, 28, 85, -63,  -5, -100, -35, 46, -66]],
  ]],
  ['odjinud', 'Odjinud', 'Štítek se odlepil, nikdo neví odkud.', [
    ['planety', 'Planety', 'Točí se dokola a nikdy se jim z toho nezamotá hlava.', 'e8f4ff 4fb4ff ff6f86', [1.54, 1.31, 0.69], 19,
      [68, 88, 20,  20, 68, 88,  88, 20, 68]],
    ['molekuly', 'Molekuly', 'Dvě malé kuličky a jedna velká. Skoro jako voda.', 'ffffff ff6b72 ffd55e 4fcf9b 6db8ff', [1.39, 1.05, 1.3, 1.3, 0.7], 1997155029,
      [-75, -41, 100, 13, -76,  5, 100, -31, -81, 14,  33, 49, -100, -25, -83,  -48, 42, -60, 71, 100,  44, 90, -76, 27, -13]],
    ['talire', 'Létající talíře', 'Přiletěly dva druhy a zatím si nerozumějí.', 'ff5c8a ffe07a 62d9ff c79bff fff4e4', [0.83, 0.82, 0.88, 0.98, 0.59], 17,
      [-74, -23, -30, 68, -34,  -23, 56, 6, -77, -56,  -30, 6, -56, -64, 71,  68, -77, -64, 80, -74,  -34, -56, 71, -74, 20]],
    ['mapa', 'Mapa', 'Dvě říše se tu hádají o hranice.', 'c5e052 3fbf8f', [1.05, 1.39], 62,
      [-13, -88,  -82, -6]],
    ['otisk', 'Otisk prstu', 'Kdo se té kapky dotkl? Podle otisku nikdo od nás.', 'ffb98a 8fd3ff', [0.66, 0.68], 8,
      [-24, -10,  0, -20]],
    ['mlynek', 'Mlýnek', 'Tady se nikdo nezastaví ani na chvilku.', 'ff7a5c ffe2b0 57c9d6', [0.65, 0.48, 0.47], 1421614084,
      [-54, -46, 100,  -100, -92, 88,  -55, 43, -98]],
  ]],
];

export const BOXES: readonly Box[] = SLIDES.map(([id, name, from, list], box) => ({
  id, name, from,
  worlds: list.map(([wid, wname, say, colors, weights, seed, likes]) => ({
    id: wid, name: wname, say, box, colors: colors.split(' ').map((c) => `#${c}`),
    recipe: { species: weights.length, matrix: likes.map((v) => v / 100), weights: [...weights], physics: { ...PHYSICS }, crowd: 1, layout: 'random', seed },
  })),
}));
export const WORLDS: readonly World[] = BOXES.flatMap((b) => b.worlds);
export const worldOf = (id: string): World | undefined => WORLDS.find((w) => w.id === id);

/** Sets of eight colours that go well together, for new worlds. */
export const PALETTES: readonly (readonly string[])[] = [
  '8fd86a ffc857 46c9b2 ff7e5c efe6c0 6fa8ff cf93ea ff7fa0',
  'ff6b5e ffc36b 35c4c0 fff0d8 b884e0 6fb0ff 9ddc74 ff9ebd',
  '58e6bf fff2d6 ff84a6 45a9ff ffd25e b79dff ff9a5a c8f27a',
  'ff9a5e ea5f93 8b7bff 3fcdf0 ffe08c 97e57d ffffff ff6e6e',
  'ffd43b ff7a3c 8fdc4a ff5377 fff3cf 38c9c4 a98bff 5fb0ff',
  'c4ecff 4fb4ff ff7389 ffd27a 7df2cf a9a4ff ffffff ff9f6b',
  'ff5c8a ffe07a 62d9ff c79bff fff4e4 6fe3a5 ff9558 7f9bff',
  'b6d94c 3fbf8f f5e9c8 ff8c5a 5fc6e8 e58bd0 ffcf4a 8f9dff',
  'ff8f57 6fdcd6 ffd76a ff5f7e fff1da 8f8bff a6e06a 62b8ff',
  'ffb3c7 8fd3ff e9dcff a8f0cf ffe3a6 b7a4ff ff9f8c ffffff',
].map((s) => s.split(' ').map((c) => `#${c}`));
