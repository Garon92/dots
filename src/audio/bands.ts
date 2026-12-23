/** Who plays: one band for every box of slides. Loudness of each player was measured alone, see lab/hudba. */
import type { ChannelDef } from '../kit/game/audio/score.ts';

export type BandId = 'louze' | 'rybnik' | 'drez' | 'more' | 'puda' | 'odjinud';

export interface Band {
  channels: Record<string, ChannelDef>;
  /** the lowest first step for the melodies, the middle of the hand for chords */
  lead: number;
  second: number;
  tops: number;
  pad: number;
  arp: number;
  /** players of the loops, MIDI in the middle of each */
  cells: readonly { center: number }[];
}

type Player = [inst: string, gain: number, pan?: number, send?: number];
interface Line {
  pad: Player;
  arp: Player;
  lead: Player;
  second: Player;
  tops: Player;
  bass: Player;
  /** low, high, shaker, drops */
  beat: readonly [Player, Player, Player, Player];
  cells: readonly [Player, number][];
}
function band(l: Line, homes: Pick<Band, 'lead' | 'second' | 'tops' | 'pad' | 'arp'>): Band {
  const ch = ([inst, gain, pan = 0, send = 0.3]: Player, from = 0, more: Partial<ChannelDef> = {}): ChannelDef => ({ inst, gain, pan, send, from, ...more });
  const drum = { drum: true, loose: 7 };
  return {
    ...homes,
    cells: l.cells.map(([, center]) => ({ center })),
    channels: {
      pad: ch(l.pad),
      arp: ch(l.arp),
      lead: ch(l.lead, 0.1, { loose: 9 }),
      second: ch(l.second, 0.1, { loose: 9 }),
      bass: ch(l.bass, 0.2),
      tops: ch(l.tops, 0.3),
      p4: ch(l.beat[3], 0.42, drum),
      p3: ch(l.beat[2], 0.6, drum),
      p2: ch(l.beat[1], 0.66, drum),
      p1: ch(l.beat[0], 0.72, drum),
      // the more goes on, the more colours are heard
      ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`c${i}`, ch(l.cells[i % l.cells.length]![0], Math.max(0, i - 1) * 0.12, { loose: 10 })])),
    },
  };
}

export const BANDS: Record<BandId, Band> = {
  louze: band(
    {
      pad: ['glass', 0.145, 0, 0.5], arp: ['kalimba', 0.568, -0.25, 0.35], lead: ['ocarina', 0.441, 0.1, 0.4], second: ['celesta', 0.706, 0.2, 0.45], tops: ['glock', 0.378, 0.4, 0.5], bass: ['bass', 0.69, 0, 0.1],
      beat: [['conga', 0.303, -0.1, 0.2], ['woodblock', 0.227, 0.35, 0.3], ['shaker', 0.458, -0.4, 0.2], ['kapka', 0.344, 0.2, 0.5]],
      cells: [[['kalimba', 0.594, -0.4, 0.4], 70], [['celesta', 0.505, 0.4, 0.5], 82], [['harp', 0.435, -0.1, 0.45], 62], [['glock', 0.311, 0.6, 0.5], 90]],
    },
    { lead: 65, second: 72, tops: 84, pad: 64, arp: 67 },
  ),
  rybnik: band(
    {
      pad: ['pad', 0.211, 0, 0.4], arp: ['harp', 0.421, -0.2, 0.4], lead: ['flute', 0.472, 0.12, 0.4], second: ['clarinet', 0.362, 0.2, 0.35], tops: ['celesta', 0.382, 0.4, 0.5], bass: ['bass', 0.698, 0, 0.1],
      beat: [['conga', 0.23, -0.1, 0.2], ['woodblock', 0.191, 0.35, 0.3], ['shaker', 0.423, -0.4, 0.2], ['kapka', 0.341, 0.2, 0.5]],
      cells: [[['harp', 0.461, -0.3, 0.4], 62], [['celesta', 0.471, 0.4, 0.5], 82], [['kalimba', 0.472, 0.1, 0.4], 70], [['glock', 0.325, 0.6, 0.5], 90]],
    },
    { lead: 65, second: 60, tops: 72, pad: 60, arp: 62 },
  ),
  drez: band(
    {
      pad: ['glass', 0.152, 0, 0.5], arp: ['pizz', 0.446, -0.25, 0.3], lead: ['musicbox', 0.931, 0.1, 0.4], second: ['clarinet', 0.384, 0.2, 0.35], tops: ['glock', 0.382, 0.4, 0.5], bass: ['bass', 0.682, 0, 0.1],
      beat: [['conga', 0.223, -0.1, 0.2], ['woodblock', 0.185, 0.35, 0.3], ['triangle', 0.258, -0.4, 0.3], ['kapka', 0.323, 0.2, 0.5]],
      cells: [[['musicbox', 0.499, 0.35, 0.5], 82], [['pizz', 0.375, -0.35, 0.3], 62], [['kalimba', 0.608, 0.1, 0.4], 70], [['glock', 0.311, 0.6, 0.5], 90]],
    },
    { lead: 74, second: 62, tops: 84, pad: 64, arp: 62 },
  ),
  more: band(
    {
      pad: ['strings', 0.149, 0, 0.5], arp: ['harp', 0.426, -0.2, 0.45], lead: ['hum', 0.748, 0, 0.5], second: ['flute', 0.308, 0.2, 0.45], tops: ['vibes', 0.228, 0.35, 0.5], bass: ['bass', 0.757, 0, 0.15],
      beat: [['bassdrum', 0.128, 0, 0.4], ['triangle', 0.364, 0.4, 0.4], ['shaker', 0.437, -0.4, 0.3], ['kapka', 0.311, 0.2, 0.6]],
      cells: [[['harp', 0.524, -0.3, 0.45], 62], [['vibes', 0.425, 0.35, 0.5], 72], [['celesta', 0.419, 0.1, 0.5], 84], [['kalimba', 0.322, -0.1, 0.4], 67]],
    },
    { lead: 57, second: 67, tops: 65, pad: 57, arp: 62 },
  ),
  puda: band(
    {
      pad: ['pad', 0.199, 0, 0.35], arp: ['marimba', 0.757, -0.25, 0.3], lead: ['bassoon', 0.555, 0.05, 0.3], second: ['ocarina', 0.358, 0.2, 0.35], tops: ['kalimba', 0.337, 0.35, 0.4], bass: ['pizz', 0.879, 0, 0.15],
      beat: [['conga', 0.209, -0.1, 0.2], ['bongohi', 0.142, 0.3, 0.2], ['guiro', 0.212, -0.4, 0.2], ['kapka', 0.392, 0.2, 0.4]],
      cells: [[['marimba', 0.456, -0.3, 0.3], 62], [['kalimba', 0.629, 0.3, 0.4], 70], [['pizz', 0.362, 0, 0.3], 56], [['celesta', 0.373, 0.5, 0.45], 82]],
    },
    { lead: 45, second: 65, tops: 60, pad: 60, arp: 60 },
  ),
  odjinud: band(
    {
      pad: ['glass', 0.132, 0, 0.6], arp: ['vibes', 0.298, -0.2, 0.5], lead: ['theremin', 0.434, 0.05, 0.5], second: ['epiano', 0.334, 0.2, 0.45], tops: ['celesta', 0.382, 0.4, 0.6], bass: ['bass', 0.859, 0, 0.2],
      beat: [['kick', 0.165, 0, 0.2], ['snap', 0.269, 0.35, 0.4], ['cvak', 0.364, -0.4, 0.4], ['kapka', 0.348, 0.2, 0.6]],
      cells: [[['vibes', 0.269, -0.3, 0.5], 67], [['celesta', 0.517, 0.4, 0.6], 84], [['epiano', 0.192, 0, 0.5], 60], [['glock', 0.434, 0.6, 0.6], 92]],
    },
    { lead: 60, second: 60, tops: 72, pad: 64, arp: 64 },
  ),
};
