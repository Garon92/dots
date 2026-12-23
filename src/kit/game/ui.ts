/**
 * The frame of a full-screen game: screens, sheets, toasts, settings, focus and the ways back.
 * It has behaviour but hardly any looks (see game.css): every game dresses it in its own world.
 *
 *   const ui = new GameUi({ app: 'tanky', root, sound: (name) => audio.play(name) });
 *   ui.screen('title', { el: title, back: 'exit' });
 *   ui.screen('play', { el: hud, back: () => pause() });
 *   ui.go('title');
 *   const choice = await ui.sheet({ title: 'Pauza', actions: [{ label: 'Pokračovat', value: 'go', kind: 'main' }] }).closed;
 *
 * Esc, the B button of a gamepad and the system Back gesture all do the same thing: close the top sheet, or call `back`
 * of the current screen. Arrow keys and the d-pad walk through buttons, so every menu works without a mouse.
 */
import { h } from '../dom';
import { goToMenu, menuLinkAvailable, setLeaveGuard, isStandalone } from '../nav';
import { getSettings, prefersReducedMotion, setSettings, subscribeSettings } from '../settings';

/**
 * Scrolls the boxes around an element until it is seen. Unlike scrollIntoView it never touches the game's root, which
 * a browser is happy to push off the screen when something in it still slides in.
 */
export function reveal(el: Element, how: 'near' | 'center' = 'near', smooth = !prefersReducedMotion()): void {
  for (let box = el.parentElement; box && !box.classList.contains('gk'); box = box.parentElement) {
    const s = getComputedStyle(box);
    const wide = /auto|scroll/.test(s.overflowX) && box.scrollWidth > box.clientWidth + 1;
    const tall = /auto|scroll/.test(s.overflowY) && box.scrollHeight > box.clientHeight + 1;
    if (!wide && !tall) continue;
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const by = (lo: number, hi: number, from: number, to: number) => (how === 'center' ? (lo + hi - from - to) / 2 : lo < from + 14 ? lo - from - 14 : hi > to - 14 ? hi - to + 14 : 0);
    box.scrollBy({ left: wide ? by(a.left, a.right, b.left, b.right) : 0, top: tall ? by(a.top, a.bottom, b.top, b.bottom) : 0, behavior: smooth ? 'smooth' : 'auto' });
  }
}

export type UiSound = 'tap' | 'back' | 'open' | 'close' | 'slide' | 'move' | (string & {});

export interface GameUiOptions {
  app: string;
  root: HTMLElement;
  sound?: (name: UiSound) => void;
  /** ms a leaving screen or sheet stays in the page for its exit animation */
  outMs?: number;
}

export interface ScreenDef {
  el: HTMLElement;
  enter?: (params: unknown, from: string | null) => void;
  leave?: (to: string) => void;
  /** 'exit' = leave for garon.cz, a name = that screen, a function = your own; nothing = Back does nothing */
  back?: 'exit' | (string & {}) | (() => void);
}

export interface SheetAction<T = string> {
  label: string;
  value: T;
  kind?: 'main' | 'plain' | 'danger';
  icon?: string;
  /** focused first when the player uses keys */
  focus?: boolean;
  sound?: UiSound;
}

export interface SheetOptions<T = string> {
  title?: string;
  /** trusted HTML or a node */
  body?: string | Node;
  actions?: SheetAction<T>[];
  className?: string;
  /** what Esc, Back and a tap outside answer; leave out to make the sheet stay until an action is chosen */
  dismiss?: T;
  /** show × in the corner (needs `dismiss`) */
  close?: boolean;
  label?: string;
}

export interface Sheet<T> {
  el: HTMLElement;
  closed: Promise<T>;
  close(value: T): void;
}

export type SettingRow =
  | { kind: 'switch'; label: string; hint?: string; get: () => boolean; set: (v: boolean) => void }
  | { kind: 'choice'; label: string; hint?: string; options: { value: string; label: string }[]; get: () => string; set: (v: string) => void }
  | { kind: 'slider'; label: string; icon?: string; get: () => number; set: (v: number) => void; sound?: UiSound }
  | { kind: 'button'; label: string; hint?: string; danger?: boolean; run: () => void }
  | { kind: 'node'; el: Node };

interface OpenSheet {
  el: HTMLElement;
  dismiss?: () => void;
  before: Element | null;
}

const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), a[href], input:not([disabled]), select, [tabindex="0"]';

export class GameUi {
  readonly root: HTMLElement;
  current: string | null = null;
  /** last kind of input; also on the root as data-input, so hints can show keys or fingers */
  input: 'pointer' | 'keys' = 'pointer';
  private screens = new Map<string, ScreenDef>();
  private sheets: OpenSheet[] = [];
  private toasts: HTMLElement;
  private outMs: number;
  private trapped = false;
  /** our own history.back() is on its way, its popstate means nothing */
  private untrapping = false;
  private lock: { release(): Promise<void> } | null = null;
  private awake = false;
  private changed = new Set<() => void>();

  constructor(private o: GameUiOptions) {
    this.root = o.root;
    this.outMs = o.outMs ?? 260;
    this.root.classList.add('gk');
    this.root.dataset.input = matchMedia('(hover: hover)').matches ? 'keys' : 'pointer';
    // fingers or a mouse, for hints (.gk[data-touch]); the last thing that touched the screen decides
    this.root.toggleAttribute('data-touch', matchMedia('(pointer: coarse)').matches);
    this.toasts = h('div', { class: 'gk-toasts', role: 'status', 'aria-live': 'polite' });
    this.root.append(this.toasts);
    this.listen();
    const motion = () => this.root.toggleAttribute('data-calm', prefersReducedMotion());
    motion();
    subscribeSettings(motion);
  }

  sound(name: UiSound): void {
    this.o.sound?.(name);
  }

  // ---------------------------------------------------------------- screens

  screen(name: string, def: ScreenDef): void {
    this.screens.set(name, def);
    def.el.classList.add('gk-screen');
    def.el.dataset.screen = name;
    def.el.inert = true;
    if (!def.el.isConnected) this.root.insertBefore(def.el, this.toasts);
  }

  go(name: string, params?: unknown): void {
    const next = this.screens.get(name);
    if (!next) throw new Error(`no screen "${name}"`);
    const from = this.current;
    for (const s of [...this.sheets]) s.dismiss?.();
    if (from !== name) {
      const prev = from ? this.screens.get(from) : undefined;
      if (prev) {
        prev.leave?.(name);
        prev.el.classList.remove('is-on');
        prev.el.classList.add('is-out');
        prev.el.inert = true;
        setTimeout(() => prev.el.classList.remove('is-out'), this.outMs);
      }
      this.current = name;
      this.root.dataset.screen = name;
      next.el.classList.remove('is-out');
      next.el.inert = false;
      next.el.classList.add('is-on');
    }
    next.enter?.(params, from);
    this.trapHistory();
    if (from !== name) this.focusIn(next.el);
    for (const fn of this.changed) fn();
  }

  /** Called after every change of screen or sheet: pause the world, change the music … */
  onChange(fn: () => void): void {
    this.changed.add(fn);
  }

  /** True while a sheet covers the screen. */
  get covered(): boolean {
    return this.sheets.length > 0;
  }

  back(): boolean {
    const top = this.sheets[this.sheets.length - 1];
    if (top) {
      if (top.dismiss) {
        this.sound('back');
        top.dismiss();
      }
      return true;
    }
    const b = this.current ? this.screens.get(this.current)?.back : undefined;
    if (!b) return true;
    if (b === 'exit') return false;
    this.sound('back');
    if (typeof b === 'function') b();
    else this.go(b);
    return true;
  }

  // ---------------------------------------------------------------- sheets

  sheet<T = string>(o: SheetOptions<T>): Sheet<T> {
    const body = h('div', { class: 'gk-sheet__body' });
    if (typeof o.body === 'string') body.innerHTML = o.body;
    else if (o.body) body.append(o.body);
    const panel = h('div', { class: 'gk-sheet__panel' });
    if (o.title) panel.append(h('h2', { class: 'gk-sheet__title' }, o.title));
    if (o.body) panel.append(body);
    const el = h('div', { class: `gk-sheet ${o.className ?? ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': o.label ?? o.title ?? '' }, panel);
    let done!: (v: T) => void;
    const closed = new Promise<T>((r) => (done = r));
    const entry: OpenSheet = { el, before: document.activeElement };
    const close = (v: T) => {
      const i = this.sheets.indexOf(entry);
      if (i < 0) return;
      this.sheets.splice(i, 1);
      el.classList.remove('is-on');
      el.inert = true;
      setTimeout(() => el.remove(), prefersReducedMotion() ? 0 : this.outMs);
      this.sync();
      this.trapHistory();
      if (this.input === 'keys' && entry.before instanceof HTMLElement && entry.before.isConnected) entry.before.focus({ preventScroll: true });
      done(v);
      for (const fn of this.changed) fn();
    };
    if (o.dismiss !== undefined) {
      entry.dismiss = () => close(o.dismiss as T);
      el.addEventListener('pointerdown', (e) => {
        if (e.target !== el) return;
        e.preventDefault();
        this.sound('back');
        entry.dismiss?.();
      });
      if (o.close) panel.append(h('button', { type: 'button', class: 'gk-sheet__close', 'aria-label': 'Zavřít', 'data-sound': 'back', onclick: () => entry.dismiss?.(), html: ICON.close }));
    }
    if (o.actions?.length) {
      const row = h('div', { class: 'gk-sheet__actions' });
      for (const a of o.actions)
        row.append(
          h('button', { type: 'button', class: `gk-btn gk-btn--${a.kind ?? 'plain'}`, 'data-focus': a.focus ?? a.kind === 'main', 'data-sound': a.sound, onclick: () => close(a.value) }, a.icon ? h('span', { class: 'gk-btn__icon', html: a.icon }) : null, h('span', null, a.label)),
        );
      panel.append(row);
    }
    this.sheets.push(entry);
    this.root.insertBefore(el, this.toasts);
    void el.offsetWidth;
    el.classList.add('is-on');
    this.sync();
    this.trapHistory();
    this.focusIn(el);
    for (const fn of this.changed) fn();
    return { el, closed, close };
  }

  async confirm(o: { title: string; text?: string; yes: string; no?: string; danger?: boolean }): Promise<boolean> {
    return this.sheet<boolean>({
      title: o.title,
      body: o.text ? h('p', { class: 'gk-text' }, o.text) : undefined,
      className: 'gk-sheet--small',
      dismiss: false,
      actions: [
        { label: o.no ?? 'Zpět', value: false, kind: o.danger ? 'main' : 'plain', sound: 'back' },
        { label: o.yes, value: true, kind: o.danger ? 'danger' : 'main' },
      ],
    }).closed;
  }

  /** The top layer takes focus and touches, everything under it is out of reach. */
  private sync(): void {
    const top = this.sheets[this.sheets.length - 1];
    for (const s of this.sheets) s.el.inert = s !== top;
    for (const [name, s] of this.screens) s.el.inert = !!top || name !== this.current;
    this.root.toggleAttribute('data-covered', !!top);
  }

  // ---------------------------------------------------------------- toasts

  /** something is being announced right now */
  get toasting(): boolean {
    return this.toasts.childElementCount > 0;
  }

  toast(o: { text: string; sub?: string; icon?: string | Node; ms?: number; className?: string }): void {
    const el = h('div', { class: `gk-toast ${o.className ?? ''}` }, typeof o.icon === 'string' ? h('span', { class: 'gk-toast__icon', html: o.icon }) : o.icon ? h('span', { class: 'gk-toast__icon' }, o.icon) : null, h('span', { class: 'gk-toast__text' }, h('b', null, o.text), o.sub ? h('small', null, o.sub) : null));
    this.toasts.append(el);
    void el.offsetWidth;
    el.classList.add('is-on');
    while (this.toasts.children.length > 3) this.toasts.firstElementChild?.remove();
    setTimeout(() => {
      el.classList.remove('is-on');
      setTimeout(() => el.remove(), 320);
    }, o.ms ?? 3200);
  }

  // ---------------------------------------------------------------- settings

  /** Music, effects, motion and full screen are common; `rows` are the game's own, `about` closes the sheet. */
  openSettings(o: { rows?: SettingRow[]; about?: string | Node; reset?: { text: string; run: () => void } } = {}): Sheet<string> {
    const level = (key: 'volume' | 'musicVolume') => () => {
      const s = getSettings();
      return !s.sound || (key === 'musicVolume' && !s.music) ? 0 : s[key];
    };
    const setLevel = (key: 'volume' | 'musicVolume') => (v: number) => {
      const s = getSettings();
      // turning one slider up after "mute all" must not bring the other one back with it
      const patch: Partial<typeof s> = { [key]: v };
      if (key === 'musicVolume') patch.music = v > 0;
      if (v > 0 && !s.sound) {
        patch.sound = true;
        if (key === 'volume') patch.music = false;
        else patch.volume = 0;
      }
      setSettings(patch);
    };
    const rows: SettingRow[] = [
      { kind: 'slider', label: 'Hudba', icon: ICON.music, get: level('musicVolume'), set: setLevel('musicVolume') },
      { kind: 'slider', label: 'Zvuky', icon: ICON.sound, get: level('volume'), set: setLevel('volume'), sound: 'tap' },
      ...(o.rows ?? []),
      { kind: 'switch', label: 'Méně pohybu', hint: 'Klidnější kamera a přechody', get: () => prefersReducedMotion(), set: (v) => setSettings({ reducedMotion: v ? 'on' : 'off' }) },
    ];
    if (fullscreenAvailable()) rows.push({ kind: 'switch', label: 'Celá obrazovka', get: () => !!document.fullscreenElement, set: (v) => void toggleFullscreen(v) });
    if (o.reset) {
      const reset = o.reset;
      rows.push({
        kind: 'button', label: 'Začít úplně od začátku', danger: true,
        run: () => void this.confirm({ title: 'Smazat všechno?', text: reset.text, yes: 'Smazat', danger: true }).then((yes) => yes && reset.run()),
      });
    }
    const list = h('div', { class: 'gk-settings' }, ...rows.map((r) => this.row(r)));
    if (o.about) list.append(typeof o.about === 'string' ? h('div', { class: 'gk-about', html: o.about }) : o.about);
    return this.sheet({ title: 'Nastavení', body: list, className: 'gk-sheet--settings', dismiss: 'close', close: true });
  }

  row(r: SettingRow): Node {
    if (r.kind === 'node') return r.el;
    const text = (extra?: string) => h('span', { class: 'gk-row__text' }, r.kind === 'slider' && r.icon ? h('span', { class: 'gk-row__icon', html: r.icon }) : null, h('span', null, r.label, extra ? h('small', null, extra) : null));
    if (r.kind === 'switch') {
      const input = h('input', { type: 'checkbox', class: 'gk-switch', role: 'switch' });
      input.checked = r.get();
      input.addEventListener('change', () => r.set(input.checked));
      return h('label', { class: 'gk-row' }, text(r.hint), input);
    }
    if (r.kind === 'choice') {
      const name = `gk-${Math.random().toString(36).slice(2, 8)}`;
      const group = h('span', { class: 'gk-choice', role: 'radiogroup', 'aria-label': r.label });
      for (const opt of r.options) {
        const input = h('input', { type: 'radio', name, value: opt.value });
        input.checked = r.get() === opt.value;
        input.addEventListener('change', () => input.checked && r.set(opt.value));
        group.append(h('label', { 'data-sound': 'tap' }, input, h('span', null, opt.label)));
      }
      return h('div', { class: 'gk-row gk-row--choice' }, text(r.hint), group);
    }
    if (r.kind === 'button') return h('div', { class: 'gk-row gk-row--button' }, h('button', { type: 'button', class: `gk-btn gk-btn--${r.danger ? 'danger' : 'plain'} gk-btn--small`, onclick: r.run }, r.label), r.hint ? h('small', null, r.hint) : null);
    const input = h('input', { type: 'range', class: 'gk-range', min: 0, max: 1, step: 0.05, 'aria-label': r.label });
    const paint = () => input.style.setProperty('--v', `${Number(input.value) * 100}%`);
    input.value = String(r.get());
    paint();
    let last = 0;
    input.addEventListener('input', () => {
      paint();
      r.set(Number(input.value));
      const now = performance.now();
      if (r.sound && now - last > 110) {
        last = now;
        this.sound(r.sound);
      }
    });
    return h('label', { class: 'gk-row gk-row--slider' }, text(), input);
  }

  // ---------------------------------------------------------------- leaving

  /** Link to all games on garon.cz; null in an installed app, which has nowhere to go back to. */
  homeLink(label = 'garon.cz'): HTMLElement | null {
    if (!menuLinkAvailable()) return null;
    return h('button', { type: 'button', class: 'gk-home', 'aria-label': 'Zpět na garon.cz', 'data-sound': 'back', onclick: () => void goToMenu({ skipGuard: true }) }, h('span', { html: ICON.back }), h('span', null, label));
  }

  /** Ask before a running game is thrown away (reload, closing the tab, Back out of the page). */
  guard(active: () => boolean): void {
    setLeaveGuard(() => true);
    window.addEventListener('beforeunload', (e) => {
      if (!active()) return;
      e.preventDefault();
      e.returnValue = '';
    });
  }

  /** Keep the display from dimming while somebody plays. */
  keepAwake(on: boolean): void {
    this.awake = on;
    const w = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
    if (on && !this.lock && w && !document.hidden)
      void w.request('screen').then(
        (l) => {
          this.lock = l;
          if (!this.awake) this.keepAwake(false);
        },
        () => undefined,
      );
    else if (!on && this.lock) {
      void this.lock.release().catch(() => undefined);
      this.lock = null;
    }
  }

  /**
   * One extra history entry while there is something to go back to inside the game, so the Back gesture
   * of a phone closes a sheet or a level and does not throw the player out.
   */
  private trapHistory(): void {
    if (this.untrapping) return;
    const b = this.current ? this.screens.get(this.current)?.back : undefined;
    const need = this.covered || (!!b && b !== 'exit');
    if (need === this.trapped) return;
    this.trapped = need;
    try {
      if (need) history.pushState({ gk: true }, '');
      else {
        this.untrapping = true;
        history.back();
      }
    } catch {
      this.untrapping = false; // sandboxed page
    }
  }

  // ---------------------------------------------------------------- input

  private listen(): void {
    const kind = (k: 'pointer' | 'keys') => {
      if (this.input === k && this.root.dataset.input === k) return;
      this.input = k;
      this.root.dataset.input = k;
    };
    const touched = (e: PointerEvent) => {
      kind('pointer');
      this.root.toggleAttribute('data-touch', e.pointerType !== 'mouse');
    };
    window.addEventListener('pointerdown', touched, { capture: true, passive: true });
    window.addEventListener('popstate', () => {
      if (this.untrapping) {
        this.untrapping = false;
        this.trapHistory();
        return;
      }
      if (!this.trapped) return;
      this.trapped = false;
      if (this.back()) this.trapHistory();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.lock = null;
      else if (this.awake) this.keepAwake(true);
    });
    this.root.addEventListener('click', (e) => {
      const el = (e.target as Element).closest('button, a, label, [role="button"]');
      if (!el || (el as HTMLButtonElement).disabled) return;
      // a label with a control fires a second click for the control itself
      if (el.tagName === 'LABEL' && !(e.target as Element).matches('input')) return;
      const s = (el as HTMLElement).dataset.sound ?? el.querySelector<HTMLElement>('[data-sound]')?.dataset.sound ?? 'tap';
      if (s !== 'none' && !(e.target as Element).matches('input[type="range"]')) this.sound(s);
    });
    this.root.addEventListener('contextmenu', (e) => {
      if (!(e.target as Element).closest('a, input')) e.preventDefault();
    });
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // keys that drive the game count too: whoever plays on a keyboard gets the next sheet with a button in focus
      if (!(e.target as Element).matches('input:not([type="range"], [type="checkbox"], [type="radio"])')) kind('keys');
      if (e.key === 'Escape') {
        if (this.back()) e.preventDefault();
        return;
      }
      if (e.key === 'm' || e.key === 'M') {
        if (!(e.target as Element).matches('input:not([type="range"], [type="checkbox"], [type="radio"])')) setSettings({ sound: !getSettings().sound });
        return;
      }
      const dir = ARROWS[e.key];
      const layer = this.layer();
      if (!layer || layer.dataset.nav === 'off') return;
      if (dir && !(e.target as Element).matches('input[type="range"], input[type="radio"]')) {
        if (this.move(dir)) e.preventDefault();
      }
      // Enter with nothing in focus means the main button
      const at = document.activeElement;
      if (e.key === 'Enter' && !e.repeat && (!at || at === document.body || at === layer || !layer.contains(at))) {
        const main = layer.querySelector<HTMLElement>('[data-focus]:not([disabled])');
        if (main) {
          e.preventDefault();
          main.click();
        }
      }
    });
  }

  private layer(): HTMLElement | null {
    return this.sheets[this.sheets.length - 1]?.el ?? (this.current ? this.screens.get(this.current)!.el : null);
  }

  private candidates(layer: HTMLElement): HTMLElement[] {
    return [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
      if (el.closest('[inert], [hidden]')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    });
  }

  private focusIn(layer: HTMLElement): void {
    // a layer that drives the game itself (data-nav="off") never shows a focused button
    if (this.input !== 'keys' || layer.dataset.nav === 'off') {
      layer.tabIndex = -1;
      layer.focus({ preventScroll: true });
      return;
    }
    (layer.querySelector<HTMLElement>('[data-focus]:not([disabled])') ?? this.candidates(layer)[0] ?? layer).focus({ preventScroll: true });
  }

  /** Move focus to the nearest control in a direction. Public for gamepads. */
  move(dir: readonly [number, number]): boolean {
    const layer = this.layer();
    if (!layer) return false;
    const list = this.candidates(layer);
    if (!list.length) return false;
    const cur = document.activeElement instanceof HTMLElement && list.includes(document.activeElement) ? document.activeElement : null;
    if (!cur) {
      const first = layer.querySelector<HTMLElement>('[data-focus]:not([disabled])') ?? list[0]!;
      first.focus({ preventScroll: true });
      reveal(first);
      this.sound('move');
      return true;
    }
    const a = cur.getBoundingClientRect();
    let best: HTMLElement | null = null;
    let cost = Infinity;
    for (const el of list) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      const dx = b.left + b.width / 2 - (a.left + a.width / 2);
      const dy = b.top + b.height / 2 - (a.top + a.height / 2);
      const along = dx * dir[0] + dy * dir[1];
      if (along < 4) continue;
      // gap across the direction, zero when the two overlap on that axis
      const across = dir[0] ? Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom)) : Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
      const c = along + across * 3 + Math.abs(dir[0] ? dy : dx) * 0.3;
      if (c < cost) {
        cost = c;
        best = el;
      }
    }
    if (!best) return false;
    best.focus({ preventScroll: true });
    reveal(best);
    this.sound('move');
    return true;
  }

  /** Press the focused control (gamepad A). */
  press(): void {
    const el = document.activeElement;
    if (el instanceof HTMLElement && this.layer()?.contains(el) && el !== this.layer()) el.click();
    else this.move([0, 1]);
  }
}

const ARROWS: Record<string, readonly [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

// ---------------------------------------------------------------- full screen

export const fullscreenAvailable = (): boolean => !isStandalone() && !!document.fullscreenEnabled;

export async function toggleFullscreen(on = !document.fullscreenElement): Promise<void> {
  try {
    if (on) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    else if (document.fullscreenElement) await document.exitFullscreen();
  } catch {
    /* not allowed here */
  }
}

// ---------------------------------------------------------------- icons

const line = (body: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const solid = (body: string) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${body}</svg>`;

export const ICON = {
  back: line('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
  close: line('<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>'),
  play: solid('<path d="M7 4.6v14.8c0 .9 1 1.4 1.7 1l11.2-7.4c.7-.5.7-1.5 0-2L8.700 3.600C8 3.200 7 3.700 7 4.600Z"/>'),
  pause: solid('<rect x="5.500" y="4.500" width="4.600" height="15" rx="1.600"/><rect x="13.900" y="4.500" width="4.600" height="15" rx="1.600"/>'),
  again: line('<path d="M19.500 12a7.500 7.500 0 1 1-2.400-5.500"/><path d="M19.800 3.500v4.300h-4.300"/>'),
  next: line('<path d="M5 12h13M12.500 6l6 6-6 6"/>'),
  home: solid('<path d="M11 3.700 3.600 10c-.7.600-.3 1.800.7 1.800H5.500V19c0 .800.700 1.500 1.500 1.500h2.800v-5h4.400v5H17c.800 0 1.500-.7 1.500-1.500v-7.200h1.200c1 0 1.400-1.200.7-1.800L13 3.700c-.6-.5-1.400-.5-2 0Z"/>'),
  music: solid('<path d="M9 5.600v9.200a3.400 3.400 0 1 0 2 3.100V9.300l7-1.600v5.100a3.400 3.400 0 1 0 2 3.100V4.200c0-.8-.7-1.300-1.400-1.200l-8.500 1.500C9.400 4.600 9 5 9 5.600Z"/>'),
  sound: solid('<path d="M11.300 4.300 7 8H4.200C3.500 8 3 8.500 3 9.200v5.600c0 .7.500 1.200 1.200 1.200H7l4.300 3.700c.6.500 1.500.1 1.500-.7V5c0-.8-.9-1.200-1.500-.7Z"/><path d="M15.700 8.800a4.500 4.500 0 0 1 0 6.400M18.300 6.200a8.200 8.200 0 0 1 0 11.600" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>'),
  mute: solid('<path d="M11.300 4.300 7 8H4.200C3.500 8 3 8.500 3 9.200v5.600c0 .7.500 1.200 1.200 1.200H7l4.300 3.700c.6.500 1.500.1 1.500-.7V5c0-.8-.9-1.200-1.500-.7Z"/><path d="m16 9.500 5 5M21 9.500l-5 5" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>'),
  gear: solid('<path d="M10.300 2.900h3.400l.5 2.500 1.500.7 2.200-1.300 2.300 2.300-1.300 2.200.7 1.500 2.500.5v3.400l-2.500.5-.7 1.500 1.300 2.200-2.300 2.300-2.200-1.300-1.500.7-.5 2.500h-3.400l-.5-2.500-1.500-.7-2.200 1.300-2.300-2.300 1.300-2.200-.7-1.500-2.500-.5v-3.400l2.500-.5.7-1.500-1.300-2.200 2.300-2.300 2.200 1.300 1.500-.7Zm1.700 6a3.100 3.100 0 1 0 0 6.200 3.100 3.100 0 0 0 0-6.200Z"/>'),
  star: solid('<path d="M12 2.500c.5 0 .9.300 1.100.7l2.300 4.800 5.300.7c1 .1 1.400 1.400.6 2.100l-3.800 3.700.9 5.300c.2 1-.9 1.800-1.700 1.300L12 18.600l-4.700 2.500c-.9.5-1.900-.3-1.700-1.300l.9-5.300L2.700 10.800c-.7-.7-.3-2 .7-2.100L8.600 8l2.300-4.800c.2-.4.600-.7 1.100-.7Z"/>'),
  lock: solid('<path d="M7.500 10V7.500a4.500 4.500 0 0 1 9 0V10h.7c1 0 1.800.8 1.800 1.800v7c0 1-.8 1.800-1.800 1.800H6.800c-1 0-1.800-.8-1.800-1.800v-7c0-1 .8-1.800 1.800-1.800h.7Zm2.400 0h4.200V7.500a2.100 2.100 0 0 0-4.200 0V10Z"/>'),
  check: line('<path d="m5 12.800 4.600 4.600L19 7.500"/>'),
  trophy: solid('<path d="M7 3h10v2h3.200c.5 0 .8.400.8.800 0 3-1.600 5.200-4.300 5.800A5 5 0 0 1 13.200 14v2.700H16c.6 0 1 .4 1 1V21H7v-3.300c0-.6.400-1 1-1h2.800V14a5 5 0 0 1-3.500-2.400C4.600 11 3 8.800 3 5.800c0-.4.300-.8.800-.8H7V3Zm0 4H5.200c.2 1 .8 1.900 1.800 2.300V7Zm10 2.300c1-.4 1.600-1.300 1.800-2.300H17v2.300Z"/>'),
  info: solid('<path d="M12 2.500a9.500 9.500 0 1 0 0 19 9.500 9.500 0 0 0 0-19Zm0 4.300a1.400 1.400 0 1 1 0 2.800 1.400 1.400 0 0 1 0-2.800Zm-1.600 4.300h3.100v6.100h-3.100v-6.100Z"/>'),
  help: line('<path d="M8.700 8.900a3.400 3.400 0 0 1 6.700.8c0 2.300-3.300 2.700-3.300 5"/><path d="M12.100 18.600v.1" stroke-width="3.200"/>'),
} as const;
