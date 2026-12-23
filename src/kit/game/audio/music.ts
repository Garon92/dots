/**
 * Plays songs from score.ts through the engine and lets the game steer them:
 *
 *   const music = new MusicPlayer(audio);
 *   music.play(MARCH);                 // cross-fades from whatever is playing
 *   music.intensity = 0.7;             // layers with `from` ≤ 0.7 fade in
 *   music.tempo = 1.15;                // speeds up without changing the pitch
 *   music.goTo('chorus');              // jumps at the next bar line
 *   music.sting(['d5', 'f#5', 'a5']);  // short phrase over the current chord, on the beat
 *   const { beat, phase } = music.now();   // for things that dance
 */
import type { AudioEngine } from './engine';
import { midiOf, type Chord, type Note, type Section, type Song } from './score';

interface Channel {
  input: GainNode;
  free(): void;
  open: boolean;
  gain: number;
  /** context time until which a closing layer still sounds */
  closing: number;
}

interface Playing {
  song: Song;
  channels: Map<string, Channel>;
  gain: number;
  /** index in song.form */
  at: number;
  pass: number;
  /** beat inside the current section up to which notes are scheduled */
  done: number;
  /** context time of beat 0 of the current section (at the present tempo) */
  zero: number;
  jump: string | null;
  fadeOut: number;
}

export interface Moment {
  /** beats since the section started */
  beat: number;
  /** 0 … 1 inside the current beat */
  phase: number;
  bar: number;
  section: string;
  chord: Chord | null;
}

const LOOKAHEAD = 0.18;

export class MusicPlayer {
  private cur: Playing | null = null;
  private old: Playing[] = [];
  private level = 1;
  private speed = 1;
  private timer = 0;
  private wanted: { song: Song; fade: number } | null = null;

  constructor(private engine: AudioEngine) {
    engine.harmony = () => this.now()?.chord?.tones ?? [0, 2, 4, 7, 9];
  }

  get song(): Song | null {
    return this.cur?.song ?? this.wanted?.song ?? null;
  }

  /** Start a song; the one playing fades out. The same song just keeps going. */
  play(song: Song, fade = 1.2): void {
    if (this.song === song) return;
    if (!this.engine.running) {
      const first = !this.wanted;
      this.wanted = { song, fade };
      if (first) this.engine.onUnlock(() => {
        const w = this.wanted;
        this.wanted = null;
        if (w) this.play(w.song, w.fade);
      });
      return;
    }
    if (this.cur) this.retire(this.cur, fade);
    this.begin(song, this.engine.ctx!.currentTime + (this.cur ? Math.min(0.5, fade * 0.4) : 0.12));
    if (!this.timer && typeof setInterval === 'function') this.timer = setInterval(() => this.tick(), 30) as unknown as number;
  }

  stop(fade = 1): void {
    this.wanted = null;
    if (this.cur) this.retire(this.cur, fade);
    this.cur = null;
  }

  /** 0 … 1; opens and closes the layers of the song. */
  set intensity(v: number) {
    this.level = Math.max(0, Math.min(1, v));
    if (this.cur) this.openLayers(this.cur);
  }
  get intensity(): number {
    return this.level;
  }

  /** Speed factor, 1 = as written. */
  set tempo(v: number) {
    const f = Math.max(0.5, Math.min(2, v));
    const p = this.cur;
    if (p && f !== this.speed) {
      // keep everything already scheduled in place: turn around the point reached so far
      const pivot = p.zero + p.done * this.beatLength(p.song);
      this.speed = f;
      p.zero = pivot - p.done * this.beatLength(p.song);
    } else this.speed = f;
  }
  get tempo(): number {
    return this.speed;
  }

  /** Jump to another section at the next bar line. */
  goTo(section: string): void {
    if (this.cur?.song.sections[section]) this.cur.jump = section;
  }

  now(): Moment | null {
    const p = this.cur;
    const ctx = this.engine.ctx;
    if (!p || !ctx) return null;
    const s = this.sectionOf(p);
    let beat = (ctx.currentTime - p.zero) / this.beatLength(p.song);
    // the scheduler may already be in the next section while the ear is still in the last bar of this one
    if (beat < 0) beat = Math.max(0, beat + s.beats);
    const chord = s.chords.find((c) => beat >= c.t && beat < c.t + c.d) ?? s.chords[0] ?? null;
    return { beat, phase: beat - Math.floor(beat), bar: Math.floor(beat / s.meter), section: p.song.form[p.at]!, chord };
  }

  /**
   * A short phrase on top of the music. Names are notes; `chord` tones can be written as numbers
   * (0 = root near C5, 1 = the next chord tone up, …). Starts on the next half beat unless `now`.
   */
  sting(notes: readonly (string | number)[], o: { inst?: string; step?: number; vel?: number; now?: boolean; dur?: number; send?: number } = {}): void {
    const ctx = this.engine.ctx;
    if (!ctx || !this.engine.running) return;
    const p = this.cur;
    const beat = p ? this.beatLength(p.song) : 0.5;
    let at = ctx.currentTime + 0.02;
    if (p && !o.now) {
      const half = beat / 2;
      at = p.zero + Math.ceil((ctx.currentTime + 0.02 - p.zero) / half) * half;
    }
    const tones = this.now()?.chord?.tones ?? [0, 4, 7];
    const up = tones.map((t) => 72 + ((((t - 72) % 12) + 12) % 12)).sort((a, b) => a - b);
    const ch = this.engine.channel(o.vel ?? 0.9, 0, o.send ?? 0.3, this.engine.answerBus('music'));
    const step = (o.step ?? 0.25) * beat;
    notes.forEach((n, i) => {
      const midi = typeof n === 'string' ? midiOf(n) : up[((n % up.length) + up.length) % up.length]! + 12 * Math.floor(n / up.length);
      this.engine.voice(o.inst ?? 'glock', ch.input, at + i * step, { midi, dur: o.dur ?? step * 2.2, vel: 0.85 });
    });
    if (typeof setTimeout === 'function') setTimeout(() => ch.free(), (at - ctx.currentTime + notes.length * step + 5) * 1000);
  }

  // ---------------------------------------------------------------- transport

  private beatLength(song: Song): number {
    return 60 / (song.bpm * this.speed);
  }

  private sectionOf(p: Playing): Section {
    return p.song.sections[p.song.form[p.at]!]!;
  }

  private begin(song: Song, at: number): void {
    const p: Playing = { song, channels: new Map(), gain: song.gain ?? 1, at: 0, pass: 0, done: 0, zero: at, jump: null, fadeOut: 0 };
    for (const [id, c] of Object.entries(song.channels)) {
      const gain = c.gain * p.gain;
      const node = this.engine.channel(0, c.pan ?? 0, c.send ?? 0.2);
      p.channels.set(id, { ...node, open: false, gain, closing: 0 });
    }
    this.cur = p;
    this.openLayers(p, true);
  }

  private openLayers(p: Playing, atOnce = false): void {
    const t = this.engine.ctx!.currentTime;
    for (const [id, c] of p.channels) {
      const d = p.song.channels[id]!;
      const open = this.level + 1e-6 >= (d.from ?? 0) && this.level <= (d.until ?? 1) + 1e-6;
      if (open === c.open && !atOnce) continue;
      c.open = open;
      if (atOnce) c.input.gain.setValueAtTime(open ? c.gain : 0, t);
      else {
        c.input.gain.cancelScheduledValues(t);
        c.input.gain.setTargetAtTime(open ? c.gain : 0, t, open ? 0.25 : 0.5);
        c.closing = open ? 0 : t + 2;
      }
    }
  }

  private retire(p: Playing, fade: number): void {
    const t = this.engine.ctx!.currentTime;
    p.fadeOut = t + fade;
    for (const c of p.channels.values()) {
      c.input.gain.cancelScheduledValues(t);
      c.input.gain.setTargetAtTime(0, t, fade / 4);
    }
    this.old.push(p);
    if (this.cur === p) this.cur = null;
  }

  private tick(): void {
    const ctx = this.engine.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.advance(ctx.currentTime + LOOKAHEAD);
  }

  /** Schedule everything up to a context time (called by the timer, or once with the full length offline). */
  advance(until: number): void {
    const ctx = this.engine.ctx!;
    const p = this.cur;
    if (p) {
      // a stalled page (long frame, slept laptop) must not fire a burst of late notes
      const late = ctx.currentTime - (p.zero + p.done * this.beatLength(p.song));
      if (late > 0.25) p.zero += late + 0.05;
      for (let guard = 0; guard < 4000; guard++) {
        const s = this.sectionOf(p);
        const len = this.beatLength(p.song);
        const barEnd = Math.min(s.beats, (Math.floor(p.done / s.meter + 1e-6) + 1) * s.meter);
        const stop = Math.min(barEnd, (until - p.zero) / len);
        if (stop <= p.done + 1e-9) break;
        this.scheduleRange(p, s, p.done, stop);
        p.done = stop;
        if (p.done < barEnd - 1e-6) break;
        const target = p.jump;
        if (target !== null || p.done >= s.beats - 1e-6) {
          p.zero += p.done * len;
          p.done = 0;
          if (target !== null) {
            p.jump = null;
            const i = p.song.form.indexOf(target);
            p.at = i >= 0 ? i : p.at;
          } else if (p.at + 1 < p.song.form.length) p.at++;
          else {
            p.at = p.song.loop ?? 0;
            p.pass++;
          }
        }
      }
    }
    this.old = this.old.filter((q) => {
      if (ctx.currentTime < q.fadeOut + 0.4) return true;
      for (const c of q.channels.values()) c.free();
      return false;
    });
  }

  private scheduleRange(p: Playing, s: Section, from: number, to: number): void {
    const len = this.beatLength(p.song);
    const swing = p.song.swing ?? 0.5;
    const t0 = this.engine.ctx!.currentTime;
    for (const part of s.parts) {
      const c = p.channels.get(part.ch);
      const d = p.song.channels[part.ch];
      if (!c || !d || (!c.open && t0 > c.closing)) continue;
      if (part.when && !part.when(p.pass)) continue;
      for (const n of part.notes) {
        if (n.t < from - 1e-9) continue;
        if (n.t >= to - 1e-9) break;
        this.note(p, d, c, n, len, swing);
      }
    }
  }

  private note(p: Playing, d: Song['channels'][string], c: Channel, n: Note, len: number, swing: number): void {
    const f = n.t - Math.floor(n.t);
    const warped = Math.floor(n.t) + (f < 0.5 ? f * 2 * swing : swing + (f - 0.5) * 2 * (1 - swing));
    const loose = (d.loose ?? 5) / 1000;
    const at = p.zero + warped * len + (n.ms ?? 0) / 1000 + (Math.random() + Math.random() - 1) * loose;
    this.engine.voice(d.inst, c.input, Math.max(this.engine.ctx!.currentTime, at), { midi: n.n, dur: n.d * len, vel: Math.min(1, n.v * (0.94 + Math.random() * 0.12)) });
  }
}
