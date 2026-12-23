import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fromOld, mend, MINE_MAX, Save, slideOf, today, type Specimen } from '../src/save';
import { encode, packColors } from '../src/world/link';
import { PALETTES, worldOf } from '../src/world/worlds';

const RYBICKY = worldOf('rybicky')!;
const slide = (name: string) => ({ name, recipe: RYBICKY.recipe, colors: RYBICKY.colors });
const code = encode(RYBICKY.recipe);
const specimen = (o: Partial<Specimen> = {}): Specimen => ({ dots: 'AAAA', n: 1, far: 0.5, code, colors: 'ffffff', from: 'Rybičky', day: '2026-12-23', ...o });

describe('co si mikroskop pamatuje', () => {
  const box = new Map<string, string>();
  beforeEach(() => {
    box.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => box.get(k) ?? null,
      setItem: (k: string, v: string) => void box.set(k, String(v)),
      removeItem: (k: string) => void box.delete(k),
      key: (i: number) => [...box.keys()][i] ?? null,
      get length() {
        return box.size;
      },
    });
  });

  it('sklíčko, atlas i světlo přežijí zavření', () => {
    const a = new Save();
    a.update('atlas', (v) => void (v[7] = specimen()));
    a.update('light', () => 'fluo');
    expect(a.keep(slide('Moje rybičky'))?.name).toBe('Moje rybičky');
    expect(a.first('hand')).toBe(true);
    expect(a.first('hand')).toBe(false);
    const b = new Save();
    expect(b.found).toBe(1);
    expect(b.has(7)).toBe(true);
    expect(b.data.light).toBe('fluo');
    expect(b.first('hand')).toBe(false);
    const back = slideOf(b.data.mine[0]!)!;
    expect(back.recipe.matrix).toEqual(RYBICKY.recipe.matrix);
    expect(back.colors).toEqual(RYBICKY.colors.slice(0, back.colors.length));
    b.clear();
    expect(new Save().data).toEqual(mend({}));
  });

  it('do vlastní krabičky se vejde jen tolik sklíček', () => {
    const s = new Save();
    for (let i = 0; i < MINE_MAX; i++) expect(s.keep(slide(`${i}`))).not.toBeNull();
    expect(s.keep(slide('navíc'))).toBeNull();
    expect(new Set(s.data.mine.map((k) => k.id)).size).toBe(MINE_MAX);
    expect(s.data.mine[0]!.name).toBe(`${MINE_MAX - 1}`);
  });

  it('převezme oblíbené světy z minulých Dots a uklidí po nich', () => {
    box.set('g92:dots:favorites', JSON.stringify({ items: [{ name: 'Můj svět', density: 1.2, created: Date.UTC(2026, 5, 1, 12), recipe: { species: 2, matrix: [0.5, -0.5, 0.25, 1], counts: [100, 300], seed: 5, layout: 'disc' } }, { name: 'bez receptu' }, null] }));
    box.set('g92:dots:session', '{"x":1}');
    const s = new Save();
    expect(s.data.mine).toHaveLength(1);
    expect(s.data.mine[0]).toMatchObject({ name: 'Můj svět', crowd: 1.2, day: '2026-06-01' });
    expect(slideOf(s.data.mine[0]!)!.recipe).toMatchObject({ species: 2, matrix: [0.5, -0.5, 0.25, 1], weights: [0.5, 1.5], layout: 'disc', seed: 5 });
    expect([...box.keys()].filter((k) => /favorites|session/.test(k))).toEqual([]);
    expect(new Save().data.mine).toHaveLength(1);
  });

  it('rozbité kousky nahradí a zbytek nechá být', () => {
    const d = mend({
      atlas: { 3: specimen(), 40: specimen(), x: specimen(), 5: { dots: 'AAAA' }, 6: specimen({ code: '???' }), 8: specimen({ far: Number.NaN }) },
      mine: [{ id: 'a', name: '', code, crowd: 'x', colors: packColors(PALETTES[0]!), day: '' }, { id: 'b', code: 'nic' }, 5],
      solved: { lina: { by: '0-0-', cards: 1, star: true }, zla: { by: 'abc', cards: 1 }, party: { by: '0--0+0--0', cards: -4 } },
      light: 'ultrafialova', eyes: 'ano', level: 1.5, brood: [{ code }, { code, colors: 'ffffff' }], been: ['rybicky', 5], seen: 'hand',
    });
    expect(Object.keys(d.atlas)).toEqual(['3']);
    expect(d.mine).toMatchObject([{ id: 'a', name: 'Kapka', crowd: 1 }]);
    expect(d.solved).toEqual({ lina: { by: '0-0-', cards: 1, star: true }, party: { by: '0--0+0--0', cards: 1, star: false } });
    expect(d).toMatchObject({ light: 'temne', eyes: true, level: 0, brood: [{ code }], been: ['rybicky'], seen: [] });
    expect(fromOld('nesmysl')).toEqual([]);
    expect(today(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
