import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BASE, PACKS } from '../src/audio/bank';
import type { BandId } from '../src/audio/bands';
import type { Piece } from '../src/audio/compose';
import { DROPS, PAGES, scoreOf, songOf } from '../src/audio/songs';
import { SAID, Sound, WORK, type Mood, type Scene, type Voice } from '../src/audio/sound';
import { chordsOf, SCALES, sing, TUNES } from '../src/audio/tunes';
import { peakOf, Rng } from '../src/kit/game/audio/dsp';
import { proofread } from '../src/kit/game/audio/score';
import { BUILDS } from '../src/world/kinds';
import { fixRecipe, randomMatrix } from '../src/world/recipe';
import { dice } from '../src/world/rng';
import { WORLDS, worldOf } from '../src/world/worlds';

const bankOf = (band: BandId) => [...BASE, ...PACKS[band]];
const ids = (band: BandId = 'louze') => new Set(bankOf(band).map((d) => d.id));

/** every name of a sound that pages ask for, read from the code */
const SOURCES = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.startsWith('kit') && !f.startsWith('audio')).map((f) => readFileSync(`src/${f}`, 'utf8')).join('\n');
const said = (re: RegExp) => [...SOURCES.matchAll(re)].flatMap((m) => m.slice(1).filter(Boolean) as string[]);
const NAMES = [...new Set([...said(/\.sound\('([a-z]+)'/g), ...said(/\.sound\([^')]*\? '([a-z]+)' : '([a-z]+)'/g), ...said(/'data-sound': '([a-z]+)'/g), ...said(/sound: '([a-z]+)'/g), ...'tap back open close slide move go page'.split(' ')])];

/** strange drops nobody has made */
const WILD = Array.from({ length: 160 }, (_, i) => {
  const rng = dice(i * 7919 + 3);
  const species = 1 + Math.floor(rng() * 8);
  return fixRecipe({ species, matrix: randomMatrix(species, rng), weights: Array.from({ length: species }, () => 0.3 + rng() * 2), seed: i * 31 });
});

const MOOD: Mood = { tool: null, push: 0, x: 0, speed: 1, near: 0, close: 0, watching: false };
const GUEST: Voice = { x: 0.4, n: 80, k: 3, who: [1, 0] };
function listen(have: () => Set<string> = () => ids()) {
  const s = new Sound(() => GUEST);
  const heard = new Set<string>();
  const loop = { gain() {}, rate() {}, pan() {}, cutoff() {}, stop: () => void heard.add('stop'), playing: true };
  vi.spyOn(s.engine, 'play').mockImplementation((id) => void heard.add(id));
  vi.spyOn(s.engine, 'loop').mockImplementation((id) => (heard.add(id), loop));
  vi.spyOn(s.engine, 'pack').mockResolvedValue();
  vi.spyOn(s.engine, 'load').mockResolvedValue();
  vi.spyOn(s.engine, 'has').mockImplementation((id) => have().has(id));
  const played: string[] = [];
  vi.spyOn(s.player, 'play').mockImplementation((song) => void played.push(song.id));
  return { s, heard, played };
}
const scene = (o: Partial<Scene> = {}): Scene => ({ page: 'kapka', drop: null, covered: false, ...o });

describe('zvuky', () => {
  it('všechno, o co si stránky řeknou, je slyšet', async () => {
    // nobody has made a sound that no page asks for
    expect(Object.keys(SAID).filter((n) => !NAMES.includes(n))).toEqual([]);
    expect(NAMES.length).toBeGreaterThanOrEqual(30);
    for (const world of ['mikrobi', 'rybicky', 'oka', 'krabi', 'krajka', 'talire']) {
      const drop = { recipe: worldOf(world)!.recipe, world };
      const have = ids(DROPS[world]![0]);
      const { s, heard, played } = listen(() => have);
      s.load();
      s.scene(scene({ drop }));
      await vi.waitFor(() => expect(played).toEqual([world]), 4000);
      for (const name of NAMES) {
        for (const o of [{}, { k: 1, n: 1 }, { k: -1, n: 2, x: 1 }, { ...GUEST, n: 32 }, { ...GUEST, n: 8, k: 7 }]) {
          heard.clear();
          s.say(name, o);
          if (name === 'none') expect(heard.size).toBe(0);
          else expect(heard.size, name).toBeGreaterThan(0);
          expect([...heard].filter((id) => !have.has(id)), `${name} · ${world}`).toEqual([]);
        }
      }
      // whoever is tapped has a voice, and so do those who speak up on their own
      for (let k = 0; k < BUILDS.length; k++) {
        heard.clear();
        s.say('poke', { ...GUEST, k });
        expect([...heard].filter((id) => id.startsWith('h-') && have.has(id)), BUILDS[k]!.name).toHaveLength(1);
      }
      heard.clear();
      for (let i = 0; i < 400; i++) s.tick(0.05, MOOD);
      expect([...heard].filter((id) => id.startsWith('h-'))).toHaveLength(1);
    }
  });

  it('každý nástroj má ve vodě svůj zvuk, a když ruka zmizí, utichne', () => {
    const { s, heard } = listen();
    s.load();
    s.scene(scene({ drop: { recipe: WORLDS[0]!.recipe } }));
    for (const [tool, [id]] of Object.entries(WORK)) {
      expect(ids().has(id), id).toBe(true);
      heard.clear();
      s.tick(0.02, { ...MOOD, tool: tool as Mood['tool'], push: 0.5 });
      expect(heard.has(id), tool).toBe(true);
      heard.clear();
      s.tick(0.02, MOOD);
      expect(heard.has('stop'), tool).toBe(true);
    }
  });

  it('žádný zvuk není němý, přebuzený ani dvakrát', () => {
    for (const bank of [BASE, ...Object.values(PACKS)]) expect(new Set(bank.map((d) => d.id)).size).toBe(bank.length);
    for (const list of Object.values(SAID)) for (const [id] of list) expect(ids().has(id), id).toBe(true);
    const seen = new Set<string>();
    for (const d of [...BASE, ...Object.values(PACKS).flat()]) {
      if (d.kind !== 'hit' || seen.has(d.id)) continue;
      seen.add(d.id);
      for (let v = 0; v < d.variants; v++) {
        const { ch } = d.render(v, new Rng(7 + v));
        for (const c of ch) expect(c.every(Number.isFinite), d.id).toBe(true);
        expect(peakOf(ch), d.id).toBeGreaterThan(0.03);
        expect(peakOf(ch), d.id).toBeLessThan(1);
      }
    }
  }, 60_000);
});

describe('hudba', () => {
  afterEach(() => void vi.useRealTimers());

  it('jde za tím, co leží pod čočkou', async () => {
    vi.useFakeTimers();
    let have = ids();
    const { s, played } = listen(() => have);
    const [a, b] = [worldOf('slunicka')!, worldOf('kosti')!];
    const show = async (o: Partial<Scene>) => {
      s.scene(scene(o));
      await vi.advanceTimersByTimeAsync(300);
    };
    s.load();
    await vi.waitFor(() => expect(played).toEqual(['titul']));
    await show({ page: 'krabicky' });
    await show({ drop: { recipe: a.recipe, world: a.id } });
    expect(played).toEqual(['titul', 'slunicka']);
    // a sheet over the drop, the atlas and back
    await show({ drop: { recipe: a.recipe, world: a.id }, covered: true });
    expect(played).toHaveLength(2);
    have = ids('drez');
    await show({ page: 'atlas' });
    have = ids('more');
    await show({ drop: { recipe: b.recipe, world: b.id } });
    expect(played).toEqual(['titul', 'slunicka', 'atlas', 'kosti']);
    // the same own drop always sounds the same
    have = new Set([...ids(), ...Object.values(PACKS).flat().map((d) => d.id)]);
    await show({ drop: { recipe: WILD[3]! } });
    const own = played.at(-1);
    await show({ page: 'titul' });
    await show({ drop: { recipe: fixRecipe({ ...WILD[3]! }) } });
    expect(played.at(-1)).toBe(own);
  });

  it('v zastaveném čase zbydou jen akordy, práce ve vodě kapelu probudí', () => {
    const { s } = listen();
    s.scene(scene({ drop: { recipe: WORLDS[0]!.recipe } }));
    const live = (seconds: number, m: Partial<Mood>) => {
      for (let i = 0; i < seconds * 20; i++) s.tick(0.05, { ...MOOD, ...m });
      return s.player.intensity;
    };
    const calm = live(1, {});
    expect(live(4, { tool: 'hand', push: 1 })).toBeGreaterThan(calm + 0.25);
    expect(live(20, {})).toBeCloseTo(calm, 2);
    expect(live(1, { speed: 0 })).toBe(0);
    expect(s.player.tempo).toBe(0.5);
    live(1, { speed: 2 });
    expect(s.player.tempo).toBeGreaterThan(1.1);
    expect(live(1, { near: 1 })).toBeLessThan(calm);
  });

  const all: Piece[] = [...Object.values(PAGES), ...WORLDS.map((w) => songOf(w.recipe, w.id)), ...WILD.map((r) => songOf(r))];

  it('každá kapka má vlastní skladbu a hrají ji jen ti, kdo ji umí', () => {
    expect(Object.keys(DROPS).sort()).toEqual(WORLDS.map((w) => w.id).sort());
    expect(new Set(WORLDS.map((w) => JSON.stringify(DROPS[w.id]!.slice(1, 5)))).size).toBe(36);
    for (const song of all) {
      const bank = bankOf(song.band);
      const have = new Set(bank.map((d) => d.id));
      expect(Object.values(song.channels).map((c) => c.inst).filter((i) => !have.has(i)), song.id).toEqual([]);
      const ranges: Record<string, [number, number]> = {};
      for (const d of bank) if (d.kind === 'pitched') ranges[d.id] = [Math.min(...d.roots) - 2, Math.max(...d.roots) + 2];
      expect(proofread(song, ranges).filter((i) => i.text.includes('outside') || i.text.includes('not defined')).slice(0, 3), `${song.id} · ${song.band}`).toEqual([]);
    }
  });

  it('nikdo nečeká na začátek dlouho a konec nepřijde hned', () => {
    for (const song of all) {
      const long = (list: readonly string[]) => (list.reduce((n, f) => n + song.sections[f]!.beats, 0) / song.bpm) * 60;
      expect(long(['I']), song.id).toBeLessThan(9);
      const loop = long(song.form.slice(song.loop));
      expect(loop, song.id).toBeGreaterThan(44);
      expect(loop, song.id).toBeLessThan(160);
    }
  });

  it('na těžkých dobách zní jen tóny, které k sobě patří', () => {
    const used = new Set([...Object.values(DROPS), ...WILD.map((r) => scoreOf(r)).map((s) => ['', s.tune, s.mode] as const)].map((d) => `${d[1]} ${d[2]}`));
    for (const u of used) {
      const [tune, mode] = u.split(' ') as [keyof typeof TUNES, keyof typeof SCALES];
      const { meter, a, b } = TUNES[tune];
      for (const [chords, melody] of [a, b]) {
        const list = chordsOf(chords, meter, 0, SCALES[mode]);
        for (const n of sing(melody, meter, 60, SCALES[mode])) {
          if (n.t % meter || n.d < 1) continue;
          const c = list.find((x) => n.t >= x.t - 1e-6 && n.t < x.t + x.d - 1e-6)!;
          // a half step above a note of the chord bites
          expect(c.tones.some((t) => (((n.n - t) % 12) + 12) % 12 === 1) && !c.tones.includes(n.n % 12), `${u}, beat ${n.t}: ${c.name}`).toBe(false);
        }
      }
    }
  });
});
