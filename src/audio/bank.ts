/** Everything that is heard. BASE is made behind the cover, a band when somebody opens a drop it plays for. */
import type { Bank } from '../kit/game/audio/bank.ts';
import { paper, sparkle, tick } from '../kit/game/audio/fx.ts';
import { bassoon, celesta, choir, clarinet, electricPiano, flute, glassPad, glockenspiel, harp, kalimba, marimba, musicBox, ocarina, pizzicato, space, strings, theremin, uprightBass, vibraphone, warmPad } from '../kit/game/audio/instruments.ts';
import { bassDrum, bongoHi, conga, fingerSnap, guiro, kick, shaker, triangle, woodblock } from '../kit/game/audio/percussion.ts';
import type { BandId } from './bands.ts';
import * as fx from './fx.ts';

/** one recording per note is enough for players who only keep the others company */
const ONE = [0.6];

export const BASE: Bank = [
  // the desk: heard first
  fx.glass(), fx.slideIn(), fx.slideIn('vysunout', true), fx.turret(), fx.ring(), fx.notch(), fx.lamp(), paper('papir', { dur: 0.32 }), fx.card(),
  // the band of the cover and of the puddle; a bead in a tube says that everybody is here
  space('hall'), kalimba({ from: 53, to: 89, layers: ONE }), glassPad({ from: 50, to: 77 }), ocarina({ from: 58, to: 93 }), uprightBass({ from: 31, to: 47, layers: [0.7] }), celesta({ from: 65, to: 102, layers: ONE }), glockenspiel({ from: 77, to: 109, layers: ONE }), harp({ from: 47, to: 81, layers: ONE }),
  fx.drip(), shaker(), woodblock(), conga(), fx.beads(),
  // water and hands in it
  fx.dip(), fx.pipette(), fx.fizz(), fx.slosh(), fx.depth(), fx.stir(), fx.magnet(), fx.whirl(), fx.slurp(), fx.brush(), fx.drips(),
  // who lives there
  ...fx.VOICES(), fx.shutter(), fx.stamp(), fx.dawn(), sparkle('trpyt', { dur: 0.9, count: 14, target: 0.07 }),
];

export const PACKS: Record<BandId, Bank> = {
  louze: [],
  rybnik: [warmPad({ from: 46, to: 73 }), flute({ from: 58, to: 88 }), clarinet({ from: 55, to: 85 })],
  drez: [pizzicato({ from: 46, to: 81, layers: ONE }), musicBox({ from: 66, to: 101, layers: ONE }), clarinet({ from: 57, to: 89 }), triangle()],
  more: [strings({ from: 46, to: 69 }), choir({ from: 49, to: 81 }), flute({ from: 64, to: 93 }), vibraphone({ from: 58, to: 90, layers: ONE }), bassDrum(), triangle()],
  puda: [warmPad({ from: 48, to: 72 }), marimba({ from: 47, to: 80, layers: ONE }), bassoon({ from: 39, to: 65 }), pizzicato({ from: 31, to: 70, layers: ONE }), bongoHi(), guiro()],
  odjinud: [space('cosmos'), vibraphone({ from: 50, to: 86, layers: ONE }), theremin({ from: 53, to: 85 }), electricPiano({ from: 49, to: 87, layers: ONE }), kick(), fingerSnap(), tick('cvak', { hz: 2600, t60: 0.02, variants: 4 })],
};
