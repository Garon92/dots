/** Small pieces of the microscope: brass, dark glass and paper labels. */
import { h } from '../kit/dom';
import { SIGN, type SignId } from './icons';

export type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | boolean | number | null | undefined | ((e: Event) => void)>;

export const sign = (id: SignId, cls = ''): HTMLElement => h('span', { class: `sign ${cls}`, html: SIGN[id] });

/** Round button of dark glass in a brass ring. */
export const knob = (id: SignId, label: string, run: () => void, o: { cls?: string; sound?: string; attrs?: Attrs } = {}): HTMLButtonElement =>
  h('button', { type: 'button', class: `knob ${o.cls ?? ''}`, 'aria-label': label, title: label, 'data-sound': o.sound ?? 'tap', onclick: run, html: SIGN[id], ...o.attrs }) as HTMLButtonElement;

/** Brass plate with engraved letters: the main thing to do on a page. */
export const plate = (label: Child | Child[], run: () => void, o: { cls?: string; sound?: string; attrs?: Attrs } = {}): HTMLButtonElement =>
  h('button', { type: 'button', class: `plate ${o.cls ?? ''}`, 'data-sound': o.sound ?? 'go', 'data-focus': true, onclick: run, ...o.attrs }, h('i'), h('span', null, ...[label].flat()), h('i')) as HTMLButtonElement;

/** Flat button of dark glass with a picture and a word. */
export const glass = (id: SignId | null, label: Child | Child[], run: () => void, o: { cls?: string; sound?: string; attrs?: Attrs } = {}): HTMLButtonElement =>
  h('button', { type: 'button', class: `glass ${o.cls ?? ''}`, 'data-sound': o.sound ?? 'tap', onclick: run, ...o.attrs }, id ? sign(id) : null, ...[label].flat()) as HTMLButtonElement;

export const bead = (color: string, cls = ''): HTMLElement => h('i', { class: `bead ${cls}`, style: `--c:${color}` });

export const num = (n: number): string => Math.round(n).toLocaleString('cs-CZ');

/** Runs an animation from its start again. */
export function replay(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

/** Czech name of a colour, for sentences and for people who cannot see it. All of them are feminine: "barva". */
export interface ColorName {
  /** žlutá */
  nom: string;
  /** má ráda žlutou, prchá před žlutou */
  acc: string;
  /** nevšímá si žluté, vyhýbá se žluté */
  gen: string;
}
function stemOf(hex: string): { stem: string; light: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  const l = (hi + lo) / 2;
  const s = hi === lo ? 0 : (hi - lo) / (1 - Math.abs(2 * l - 1));
  const c = hi - lo;
  const light = r * 0.3 + g * 0.59 + b * 0.11;
  if (c < 0.17 || (l > 0.88 && s < 0.9)) return { stem: l > 0.8 ? 'bíl' : l < 0.25 ? 'čern' : 'šed', light };
  let a = hi === r ? ((g - b) / c) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4;
  a = (a * 60 + 360) % 360;
  const names: readonly (readonly [number, string])[] = [[14, l > 0.72 ? 'růžov' : 'červen'], [40, 'oranžov'], [66, 'žlut'], [160, 'zelen'], [190, 'tyrkysov'], [246, 'modr'], [290, 'fialov'], [346, 'růžov'], [361, l > 0.72 ? 'růžov' : 'červen']];
  return { stem: names.find(([to]) => a < to)![1], light };
}
const named = (stem: string, before = ''): ColorName => ({ nom: `${before}${stem}á`, acc: `${before}${stem}ou`, gen: `${before}${stem}é` });
export const colorName = (hex: string): ColorName => named(stemOf(hex).stem);
/** Names of colours that stand together: two blue ones are told apart as light and dark. */
export function colorNames(list: readonly string[]): ColorName[] {
  const all = list.map(stemOf);
  return all.map((c, i) => {
    const same = all.map((x, k) => ({ ...x, k })).filter((x) => x.stem === c.stem).sort((p, q) => q.light - p.light);
    if (same.length < 2) return named(c.stem);
    const at = same.findIndex((x) => x.k === i);
    return named(c.stem, at === 0 ? 'světle ' : at === same.length - 1 ? 'tmavě ' : `${at + 1}. `);
  });
}
