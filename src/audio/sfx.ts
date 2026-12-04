/**
 * Sound effects, synthesized at runtime with WebAudio (no audio files, so the game stays one HTML file).
 * Every sound is a few oscillators and filtered noise bursts with short envelopes.
 *
 * Use: `sfx.play('buy')`, `sfx.cast('lyra', 0)`, `sfx.ult('pebble')`.
 * Settings (volume 0..1, muted) persist in localStorage.
 */

import { VOICE_CLIPS } from '../data/voiceClips';

const KEY = 'backpack-battler:audio';

type Wave = OscillatorType;

interface ToneOpts {
  type?: Wave;
  /** Seconds from now. */
  at?: number;
  dur: number;
  freq: number;
  /** Glide to this frequency over the duration (exponential). */
  to?: number;
  gain?: number;
  attack?: number;
  /** Lowpass cutoff on this voice. */
  lp?: number;
  /** Vibrato: [rate Hz, depth Hz]. */
  vib?: [number, number];
  detune?: number;
}

interface NoiseOpts {
  at?: number;
  dur: number;
  /** Filter type and centre/cutoff frequency, optionally sweeping to `to`. */
  filter?: BiquadFilterType;
  freq?: number;
  to?: number;
  q?: number;
  gain?: number;
  attack?: number;
}

export type Sfx =
  // UI and shop
  | 'click' | 'buy' | 'sell' | 'pickup' | 'place' | 'rotate' | 'combine' | 'reroll' | 'lock' | 'unlock' | 'deny' | 'fightStart'
  // battle
  | 'hit' | 'hitRanged' | 'hitMagic' | 'crit' | 'critMagic' | 'shield' | 'stun' | 'slow' | 'knock' | 'block' | 'thorns'
  | 'grow' | 'revive' | 'stasis' | 'veil' | 'fatigue' | 'wall' | 'clash' | 'rockDrop' | 'rockBlock' | 'rockBreak' | 'rockBump' | 'mineSet' | 'mineBoom' | 'minePop' | 'beam' | 'orbital' | 'swing' | 'death' | 'win' | 'lose' | 'runWon' | 'runLost';

/** Minimum gap between two plays of the same sound, so 4x speed fights don't turn into noise. */
const GAP: Partial<Record<Sfx, number>> = {
  hit: 0.05, hitRanged: 0.05, hitMagic: 0.05, crit: 0.06, critMagic: 0.06, thorns: 0.12, wall: 0.07, clash: 0.1, rockBlock: 0.06, rockBump: 0.08, rockBreak: 0.12, mineBoom: 0.06, mineSet: 0.1, minePop: 0.1, beam: 0.08,
  shield: 0.15, stun: 0.15, slow: 0.2, click: 0.03, rotate: 0.04,
};

class SfxEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private last = new Map<string, number>();
  private live = 0;
  volume = 0.7;
  muted = false;

  constructor() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (s && typeof s.volume === 'number') this.volume = Math.min(1, Math.max(0, s.volume));
      if (s && typeof s.muted === 'boolean') this.muted = s.muted;
    } catch { /* storage blocked: defaults */ }
    if (typeof document !== 'undefined') {
      // Browsers only allow audio after a user gesture: create / resume the context on the first one.
      const unlock = () => this.unlock();
      for (const ev of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(ev, unlock, { capture: true, passive: true });
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) void this.ctx.suspend();
        else void this.ctx.resume();
      });
    }
  }

  /** Effective output level (0 when muted). */
  get level() {
    return this.muted ? 0 : this.volume;
  }

  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.volume > 0) this.muted = false;
    this.apply();
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.apply();
    if (m) voice.stop();
  }

  private apply() {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.level * 0.5, this.ctx.currentTime, 0.02);
    try { localStorage.setItem(KEY, JSON.stringify({ volume: this.volume, muted: this.muted })); } catch { /* ignore */ }
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch { return; }
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = this.level * 0.5;
      this.master.connect(comp);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private ready(): AudioContext | null {
    if (!this.ctx || this.level <= 0 || this.ctx.state !== 'running') return null;
    // Cap simultaneous voices; drop new sounds rather than clip.
    if (this.live > 48) return null;
    return this.ctx;
  }

  private throttled(key: string, gap: number) {
    const now = performance.now() / 1000;
    const prev = this.last.get(key) ?? -1;
    if (now - prev < gap) return true;
    this.last.set(key, now);
    return false;
  }

  private env(ctx: AudioContext, t0: number, dur: number, peak: number, attack = 0.004) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(attack + 0.005, dur));
    return g;
  }

  private track(node: AudioScheduledSourceNode) {
    this.live++;
    node.onended = () => { this.live--; };
  }

  tone(o: ToneOpts) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (o.at ?? 0);
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + o.dur);
    if (o.detune) osc.detune.value = o.detune;
    if (o.vib) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = o.vib[0];
      lg.gain.value = o.vib[1];
      lfo.connect(lg).connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + o.dur + 0.05);
    }
    const g = this.env(ctx, t0, o.dur, o.gain ?? 0.3, o.attack);
    let out: AudioNode = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lp;
      out = out.connect(f);
    }
    out.connect(g).connect(this.master);
    this.track(osc);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.05);
  }

  noise(o: NoiseOpts) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t0 = ctx.currentTime + (o.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.filter ?? 'lowpass';
    f.frequency.setValueAtTime(o.freq ?? 2000, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + o.dur);
    f.Q.value = o.q ?? 1;
    const g = this.env(ctx, t0, o.dur, o.gain ?? 0.3, o.attack);
    src.connect(f).connect(g).connect(this.master);
    this.track(src);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + o.dur + 0.05);
  }

  private clips = new Map<string, AudioBuffer | 'loading' | 'bad'>();

  /** Decode an embedded clip (data: URI) ahead of time so the first play has no delay. */
  loadClip(uri: string): AudioBuffer | null {
    const have = this.clips.get(uri);
    if (have instanceof AudioBuffer) return have;
    if (have || !this.ctx) return null;
    this.clips.set(uri, 'loading');
    try {
      const b64 = uri.slice(uri.indexOf(',') + 1);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      this.ctx.decodeAudioData(bytes.buffer).then(
        (buf) => this.clips.set(uri, buf),
        () => this.clips.set(uri, 'bad'),
      );
    } catch { this.clips.set(uri, 'bad'); }
    return null;
  }

  /** True once a clip failed to decode (callers fall back to speech). */
  clipBroken(uri: string) {
    return this.clips.get(uri) === 'bad';
  }

  /**
   * Play an embedded clip through the master volume. Returns its length in seconds, or null if it
   * isn't decoded yet (it starts decoding, and plays as soon as it is ready if that's within 0.4 s).
   */
  playClip(uri: string, gain = 1): number | null {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.level <= 0) return null;
    const start = (buf: AudioBuffer) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(g).connect(this.master!);
      this.track(src);
      src.start();
      return buf.duration;
    };
    const buf = this.loadClip(uri);
    if (buf) return start(buf);
    if (this.clipBroken(uri)) return null;
    // Still decoding: play it if it lands quickly, otherwise skip (a late voice line reads as a glitch).
    const t0 = performance.now();
    const wait = () => {
      const b = this.clips.get(uri);
      if (b instanceof AudioBuffer) start(b);
      else if (b === 'loading' && performance.now() - t0 < 400) setTimeout(wait, 30);
    };
    setTimeout(wait, 30);
    return 1.5;
  }

  /** Play a named sound. `pitch` scales every frequency (1 = normal). */
  play(name: Sfx, pitch = 1) {
    if (!this.ready()) return;
    if (this.throttled(name, GAP[name] ?? 0.02)) return;
    SOUNDS[name](this, pitch);
  }

  /** A champion's skill (slot 0 = A1, 1 = A2). Unknown champions fall back to a generic cast. */
  cast(champ: string, slot: 0 | 1) {
    if (!this.ready() || this.throttled(`cast:${champ}:${slot}`, 0.1)) return;
    (SKILLS[champ]?.[slot] ?? genericCast)(this, 1);
  }

  /** A champion's ultimate. */
  ult(champ: string) {
    if (!this.ready() || this.throttled(`ult:${champ}`, 0.3)) return;
    (ULTS[champ] ?? genericUlt)(this, 1);
  }
}

type Synth = (a: SfxEngine, p: number) => void;
const jit = (p: number, amt = 0.08) => p * (1 + (Math.random() - 0.5) * amt);
const notes = (a: SfxEngine, freqs: number[], step: number, o: Omit<ToneOpts, 'freq' | 'at'>, at = 0) =>
  freqs.forEach((f, i) => a.tone({ ...o, freq: f, at: at + i * step }));

// Note frequencies used by the stingers.
const N = { C4: 261.6, D4: 293.7, E4: 329.6, F4: 349.2, G4: 392, A4: 440, Bb4: 466.2, C5: 523.3, D5: 587.3, Eb5: 622.3, E5: 659.3, G5: 784, A5: 880, C6: 1046.5, Eb4: 311.1, G3: 196, C3: 130.8 };

const SOUNDS: Record<Sfx, Synth> = {
  // ---------- UI / shop ----------
  click: (a, p) => a.tone({ type: 'triangle', freq: 1100 * p, to: 900 * p, dur: 0.035, gain: 0.12 }),
  buy: (a, p) => {
    // coin: two bright pings and a little shimmer
    a.tone({ type: 'square', freq: 1320 * p, dur: 0.07, gain: 0.08, lp: 5000 });
    a.tone({ type: 'sine', freq: 1975 * p, dur: 0.28, gain: 0.22, at: 0.06 });
    a.tone({ type: 'sine', freq: 2637 * p, dur: 0.2, gain: 0.08, at: 0.06 });
    a.noise({ filter: 'highpass', freq: 6000, dur: 0.12, gain: 0.04, at: 0.05 });
  },
  sell: (a, p) => {
    // coins tumbling into a pouch
    [0, 0.06, 0.11, 0.17].forEach((at, i) => a.tone({ type: 'sine', freq: jit((2200 - i * 220) * p, 0.1), dur: 0.12, gain: 0.13, at }));
    a.noise({ filter: 'bandpass', freq: 3500, q: 2, dur: 0.2, gain: 0.05 });
  },
  pickup: (a, p) => {
    a.tone({ type: 'triangle', freq: 300 * p, to: 520 * p, dur: 0.07, gain: 0.12 });
    a.noise({ filter: 'bandpass', freq: 1500, q: 1.5, dur: 0.05, gain: 0.05 });
  },
  place: (a, p) => {
    // leather and wood thunk
    a.tone({ type: 'sine', freq: 170 * p, to: 80 * p, dur: 0.1, gain: 0.35 });
    a.noise({ filter: 'lowpass', freq: 1400, to: 300, dur: 0.07, gain: 0.18 });
    a.tone({ type: 'triangle', freq: 700 * p, dur: 0.025, gain: 0.06 });
  },
  rotate: (a, p) => {
    a.noise({ filter: 'bandpass', freq: 900, to: 3200, q: 3, dur: 0.08, gain: 0.12 });
    a.tone({ type: 'triangle', freq: 820 * p, dur: 0.03, gain: 0.08, at: 0.06 });
  },
  combine: (a, p) => {
    // forge whoomp + rising arcane arpeggio + sparkle
    a.tone({ type: 'sine', freq: 90 * p, to: 180 * p, dur: 0.35, gain: 0.3, attack: 0.03 });
    a.noise({ filter: 'bandpass', freq: 400, to: 4000, q: 2, dur: 0.35, gain: 0.08, attack: 0.1 });
    notes(a, [N.C5, N.E5, N.G5, N.C6].map((f) => f * p), 0.07, { type: 'triangle', dur: 0.35, gain: 0.14 }, 0.12);
    notes(a, [2093, 2637, 3136, 4186].map((f) => f * p), 0.05, { type: 'sine', dur: 0.25, gain: 0.05 }, 0.38);
  },
  reroll: (a, p) => {
    // cards shuffling, then a hop up
    [0, 0.045, 0.09, 0.135].forEach((at) => a.noise({ filter: 'bandpass', freq: jit(2600, 0.3), q: 2, dur: 0.035, gain: 0.12, at }));
    a.tone({ type: 'triangle', freq: 420 * p, to: 880 * p, dur: 0.12, gain: 0.1, at: 0.17 });
  },
  lock: (a, p) => {
    a.tone({ type: 'square', freq: 2400 * p, dur: 0.015, gain: 0.08, lp: 6000 });
    a.tone({ type: 'square', freq: 1200 * p, dur: 0.04, gain: 0.08, lp: 4000, at: 0.05 });
    a.tone({ type: 'sine', freq: 300 * p, to: 200 * p, dur: 0.06, gain: 0.15, at: 0.05 });
  },
  unlock: (a, p) => {
    a.tone({ type: 'square', freq: 1200 * p, dur: 0.03, gain: 0.08, lp: 4000 });
    a.tone({ type: 'square', freq: 2200 * p, dur: 0.02, gain: 0.07, lp: 6000, at: 0.05 });
  },
  deny: (a, p) => {
    a.tone({ type: 'square', freq: 150 * p, dur: 0.07, gain: 0.1, lp: 900 });
    a.tone({ type: 'square', freq: 120 * p, dur: 0.1, gain: 0.1, lp: 900, at: 0.09 });
  },
  fightStart: (a, p) => {
    // war horn: low fifth swelling up
    a.tone({ type: 'sawtooth', freq: N.G3 * p, to: N.C4 * p, dur: 0.7, gain: 0.16, attack: 0.08, lp: 1100, vib: [5, 3] });
    a.tone({ type: 'sawtooth', freq: N.C3 * p, to: N.G3 * p, dur: 0.7, gain: 0.12, attack: 0.08, lp: 800 });
    a.noise({ filter: 'lowpass', freq: 300, dur: 0.5, gain: 0.08, attack: 0.1 });
  },

  // ---------- battle ----------
  hit: (a, p) => {
    // melee thud
    a.tone({ type: 'sine', freq: jit(150 * p), to: 55 * p, dur: 0.12, gain: 0.4 });
    a.noise({ filter: 'lowpass', freq: 1800, to: 400, dur: 0.06, gain: 0.2 });
  },
  hitRanged: (a, p) => {
    // arrow / bolt thunk
    a.noise({ filter: 'bandpass', freq: 2400, q: 3, dur: 0.04, gain: 0.12 });
    a.tone({ type: 'triangle', freq: jit(320 * p), to: 120 * p, dur: 0.08, gain: 0.25 });
  },
  hitMagic: (a, p) => {
    // arcane zap
    a.tone({ type: 'triangle', freq: jit(1100 * p), to: 280 * p, dur: 0.14, gain: 0.2 });
    a.tone({ type: 'sine', freq: jit(1650 * p), to: 500 * p, dur: 0.1, gain: 0.08 });
    a.noise({ filter: 'bandpass', freq: 3500, q: 4, dur: 0.08, gain: 0.08 });
  },
  crit: (a, p) => {
    SOUNDS.hit(a, p * 0.9);
    // steel "shing" on top
    a.tone({ type: 'square', freq: 2600 * p, dur: 0.18, gain: 0.05, lp: 7000 });
    a.tone({ type: 'sine', freq: 3900 * p, dur: 0.25, gain: 0.07 });
    a.noise({ filter: 'highpass', freq: 5000, dur: 0.12, gain: 0.08 });
  },
  critMagic: (a, p) => {
    SOUNDS.hitMagic(a, p * 0.85);
    a.tone({ type: 'sine', freq: 2093 * p, dur: 0.3, gain: 0.1 });
    a.tone({ type: 'sine', freq: 3136 * p, dur: 0.25, gain: 0.06, at: 0.03 });
  },
  shield: (a, p) => {
    // glassy shimmer up
    a.tone({ type: 'sine', freq: 600 * p, to: 1250 * p, dur: 0.25, gain: 0.14, attack: 0.03 });
    a.tone({ type: 'sine', freq: 1800 * p, to: 2500 * p, dur: 0.25, gain: 0.05, attack: 0.03 });
  },
  stun: (a, p) => {
    // bonk + dizzy chirps
    a.tone({ type: 'sine', freq: 500 * p, to: 180 * p, dur: 0.1, gain: 0.25 });
    notes(a, [1700, 2000, 1700].map((f) => f * p), 0.08, { type: 'triangle', dur: 0.06, gain: 0.06 }, 0.1);
  },
  slow: (a, p) => a.tone({ type: 'sine', freq: 420 * p, to: 180 * p, dur: 0.35, gain: 0.12, vib: [9, 20] }),
  knock: (a, p) => {
    a.tone({ type: 'sine', freq: 120 * p, to: 50 * p, dur: 0.18, gain: 0.35 });
    a.noise({ filter: 'bandpass', freq: 1800, to: 400, q: 1.5, dur: 0.25, gain: 0.12 });
  },
  block: (a, p) => {
    a.tone({ type: 'sine', freq: 1500 * p, dur: 0.35, gain: 0.15 });
    a.tone({ type: 'sine', freq: 2260 * p, dur: 0.25, gain: 0.07 });
    a.noise({ filter: 'highpass', freq: 4000, dur: 0.05, gain: 0.06 });
  },
  thorns: (a, p) => {
    a.noise({ filter: 'highpass', freq: 3000, dur: 0.03, gain: 0.08 });
    a.tone({ type: 'square', freq: 1800 * p, dur: 0.02, gain: 0.04, lp: 5000 });
  },
  grow: (a, p) => {
    a.tone({ type: 'sine', freq: 70 * p, to: 150 * p, dur: 0.35, gain: 0.35, attack: 0.02 });
    a.noise({ filter: 'lowpass', freq: 500, dur: 0.25, gain: 0.12 });
  },
  revive: (a, p) => {
    notes(a, [N.C5, N.E5, N.G5, N.C6].map((f) => f * p), 0.09, { type: 'sine', dur: 0.8, gain: 0.12, attack: 0.04 });
    a.noise({ filter: 'highpass', freq: 5000, dur: 0.6, gain: 0.04, attack: 0.2 });
  },
  stasis: (a, p) => {
    // frozen bell
    a.tone({ type: 'sine', freq: 880 * p, dur: 1.2, gain: 0.15 });
    a.tone({ type: 'sine', freq: 2430 * p, dur: 0.8, gain: 0.06 });
    a.tone({ type: 'sine', freq: 1320 * p, dur: 0.9, gain: 0.05 });
  },
  veil: (a, p) => {
    a.noise({ filter: 'bandpass', freq: 300, to: 1200, q: 2, dur: 0.35, gain: 0.12, attack: 0.25 });
    a.tone({ type: 'sine', freq: 110 * p, to: 70 * p, dur: 0.4, gain: 0.15, attack: 0.2 });
  },
  fatigue: (a, p) => {
    a.tone({ type: 'sawtooth', freq: 55 * p, dur: 0.6, gain: 0.1, attack: 0.1, lp: 300 });
    a.tone({ type: 'sawtooth', freq: 58 * p, dur: 0.6, gain: 0.1, attack: 0.1, lp: 300 });
  },
  wall: (a, p) => {
    // soft wooden tok off the arena wall
    a.tone({ type: 'sine', freq: jit(320 * p, 0.12), to: 200 * p, dur: 0.05, gain: 0.16 });
    a.noise({ filter: 'bandpass', freq: 1800, q: 3, dur: 0.02, gain: 0.05 });
  },
  clash: (a, p) => {
    // two balls knocking together
    a.tone({ type: 'triangle', freq: jit(520 * p, 0.1), to: 380 * p, dur: 0.06, gain: 0.2 });
    a.tone({ type: 'sine', freq: 160 * p, to: 90 * p, dur: 0.08, gain: 0.2 });
    a.noise({ filter: 'bandpass', freq: 2500, q: 2, dur: 0.03, gain: 0.07 });
  },
  // Stonewall: a boulder thuds into the arena floor
  rockDrop: (a, p) => {
    a.noise({ filter: 'bandpass', freq: 900, to: 300, q: 1, dur: 0.12, gain: 0.08, attack: 0.08 });
    a.tone({ type: 'sine', freq: 75 * p, to: 32 * p, dur: 0.45, gain: 0.55, at: 0.13 });
    a.noise({ filter: 'lowpass', freq: 700, to: 120, dur: 0.4, gain: 0.3, at: 0.13 });
    [0.15, 0.19, 0.24].forEach((at) => a.noise({ filter: 'bandpass', freq: jit(1100, 0.4), q: 2, dur: 0.04, gain: 0.12, at }));
  },
  // A shot smacks into the boulder: stony clack
  rockBlock: (a, p) => {
    a.tone({ type: 'triangle', freq: jit(260 * p, 0.15), to: 140 * p, dur: 0.07, gain: 0.22 });
    a.noise({ filter: 'bandpass', freq: jit(1600, 0.3), q: 2.5, dur: 0.05, gain: 0.16 });
  },
  // The boulder crumbles: gravelly collapse
  rockBreak: (a, p) => {
    a.tone({ type: 'sine', freq: 110 * p, to: 40 * p, dur: 0.3, gain: 0.35 });
    for (let i = 0; i < 6; i++) a.noise({ filter: 'bandpass', freq: jit(900, 0.5), q: 1.5, dur: 0.06, gain: 0.14, at: i * 0.045 });
    a.noise({ filter: 'lowpass', freq: 1200, to: 200, dur: 0.45, gain: 0.15 });
  },
  // A ball bounces off a boulder: dull stone knock
  rockBump: (a, p) => {
    a.tone({ type: 'sine', freq: jit(150 * p, 0.1), to: 80 * p, dur: 0.08, gain: 0.25 });
    a.noise({ filter: 'bandpass', freq: 800, q: 2, dur: 0.03, gain: 0.08 });
  },
  // Fizzwick's traps: a soft metallic click as one is set down
  // Doom Laser firing: a sharp rising zap with a buzzing tail
  beam: (a, p) => {
    a.tone({ type: 'sawtooth', freq: 600 * p, to: 1800 * p, dur: 0.12, gain: 0.1, lp: 4000 });
    a.tone({ type: 'square', freq: 220 * p, to: 200 * p, dur: 0.22, gain: 0.05, at: 0.05, lp: 1500 });
    a.noise({ filter: 'highpass', freq: 4000, dur: 0.1, gain: 0.06 });
  },
  // Orbital Laser strike: a falling whine, then a heavy blast
  orbital: (a, p) => {
    a.tone({ type: 'sawtooth', freq: 2400 * p, to: 300 * p, dur: 0.25, gain: 0.08, lp: 5000 });
    a.noise({ filter: 'lowpass', freq: 2600, to: 120, dur: 0.5, gain: 0.35, at: 0.18 });
    a.tone({ type: 'sine', freq: 80 * p, to: 30 * p, dur: 0.5, gain: 0.4, at: 0.18 });
  },
  mineSet: (a, p) => {
    a.tone({ type: 'square', freq: 1800 * p, dur: 0.03, gain: 0.05, lp: 4000 });
    a.tone({ type: 'square', freq: 1300 * p, dur: 0.03, gain: 0.05, lp: 4000, at: 0.05 });
  },
  // A mine goes off: sharp crack and a low boom
  mineBoom: (a, p) => {
    a.noise({ filter: 'lowpass', freq: 2400, to: 200, dur: 0.35, gain: 0.4 });
    a.tone({ type: 'sine', freq: jit(110 * p, 0.15), to: 35 * p, dur: 0.4, gain: 0.5 });
  },
  // My Best Weapon: a heavy whoosh around Varrie
  swing: (a, p) => {
    a.noise({ filter: 'bandpass', freq: 500, to: 2600, q: 1.5, dur: 0.3, gain: 0.22, attack: 0.08 });
    a.tone({ type: 'sine', freq: 160 * p, to: 90 * p, dur: 0.25, gain: 0.12, attack: 0.05 });
  },
  // An old trap pops: a small fizzle
  minePop: (a, p) => {
    a.noise({ filter: 'highpass', freq: 3000 * p, dur: 0.15, gain: 0.08 });
  },
  death: (a, p) => {
    a.tone({ type: 'sawtooth', freq: 380 * p, to: 50 * p, dur: 0.9, gain: 0.14, lp: 1400 });
    a.noise({ filter: 'lowpass', freq: 2500, to: 150, dur: 0.8, gain: 0.18 });
    a.tone({ type: 'sine', freq: 90 * p, to: 35 * p, dur: 0.6, gain: 0.3 });
  },
  win: (a, p) => {
    notes(a, [N.C5, N.E5, N.G5].map((f) => f * p), 0.11, { type: 'triangle', dur: 0.2, gain: 0.15 });
    [N.C5, N.E5, N.G5, N.C6].forEach((f) => a.tone({ type: 'triangle', freq: f * p, dur: 0.9, gain: 0.09, at: 0.36 }));
    a.tone({ type: 'square', freq: N.C4 * p, dur: 0.9, gain: 0.04, lp: 1500, at: 0.36 });
  },
  lose: (a, p) => {
    notes(a, [N.G4, N.Eb4, N.C4].map((f) => f * p), 0.22, { type: 'triangle', dur: 0.4, gain: 0.15 });
    a.tone({ type: 'sine', freq: N.C3 * p, dur: 1.1, gain: 0.15, at: 0.44 });
  },
  runWon: (a, p) => {
    notes(a, [N.G4, N.C5, N.E5, N.G5, N.C6].map((f) => f * p), 0.12, { type: 'triangle', dur: 0.22, gain: 0.14 });
    [N.C5, N.E5, N.G5, N.C6].forEach((f) => a.tone({ type: 'sawtooth', freq: f * p, dur: 1.6, gain: 0.05, lp: 2500, at: 0.6, vib: [5, 3] }));
    a.tone({ type: 'sine', freq: N.C3 * p, dur: 1.6, gain: 0.2, at: 0.6 });
    a.noise({ filter: 'highpass', freq: 6000, dur: 1.2, gain: 0.04, at: 0.6, attack: 0.3 });
  },
  runLost: (a, p) => {
    notes(a, [N.G4, N.F4, N.Eb4, N.D4].map((f) => f * p), 0.3, { type: 'triangle', dur: 0.45, gain: 0.13 });
    a.tone({ type: 'sawtooth', freq: N.C3 * p, dur: 1.8, gain: 0.08, lp: 600, at: 1.2 });
  },
};

// ---------- champion skills ----------
const genericCast: Synth = (a, p) => a.tone({ type: 'triangle', freq: 500 * p, to: 1000 * p, dur: 0.15, gain: 0.15 });
const genericUlt: Synth = (a, p) => {
  a.tone({ type: 'sawtooth', freq: 200 * p, to: 800 * p, dur: 0.5, gain: 0.1, lp: 2000 });
  a.noise({ filter: 'bandpass', freq: 500, to: 3000, dur: 0.5, gain: 0.1 });
};

const SKILLS: Record<string, [Synth, Synth]> = {
  brakka: [
    // Shield Bash: iron clang
    (a, p) => {
      a.tone({ type: 'square', freq: 230 * p, dur: 0.25, gain: 0.08, lp: 3000 });
      a.tone({ type: 'square', freq: 347 * p, dur: 0.2, gain: 0.06, lp: 3000 });
      a.tone({ type: 'sine', freq: 140 * p, to: 60 * p, dur: 0.15, gain: 0.35 });
      a.noise({ filter: 'bandpass', freq: 3000, q: 1, dur: 0.08, gain: 0.12 });
    },
    // Seismic Slam: deep rumble
    (a, p) => {
      a.tone({ type: 'sine', freq: 80 * p, to: 35 * p, dur: 0.55, gain: 0.45 });
      a.noise({ filter: 'lowpass', freq: 600, to: 120, dur: 0.6, gain: 0.3 });
    },
  ],
  lyra: [
    // Arcane Lance: rising beam
    (a, p) => {
      a.tone({ type: 'sawtooth', freq: 400 * p, to: 1700 * p, dur: 0.22, gain: 0.08, lp: 3500 });
      a.tone({ type: 'sine', freq: 800 * p, to: 2400 * p, dur: 0.22, gain: 0.1 });
      a.noise({ filter: 'bandpass', freq: 2000, to: 6000, q: 3, dur: 0.2, gain: 0.06 });
    },
    // Repulse: air blast
    (a, p) => {
      a.noise({ filter: 'bandpass', freq: 2200, to: 250, q: 1, dur: 0.35, gain: 0.25 });
      a.tone({ type: 'sine', freq: 220 * p, to: 70 * p, dur: 0.3, gain: 0.3 });
      a.tone({ type: 'triangle', freq: 1300 * p, to: 600 * p, dur: 0.2, gain: 0.06 });
    },
  ],
  pebble: [
    // Rockfist: stone crunch
    (a, p) => {
      a.tone({ type: 'sine', freq: 110 * p, to: 45 * p, dur: 0.15, gain: 0.45 });
      [0, 0.02, 0.05].forEach((at) => a.noise({ filter: 'bandpass', freq: jit(900, 0.4), q: 1.5, dur: 0.05, gain: 0.18, at }));
    },
    // Stonewall: a grunt-heave whoosh as the boulder is thrown up (the 'rockDrop' thud follows on landing)
    (a, p) => {
      a.tone({ type: 'sine', freq: 90 * p, to: 140 * p, dur: 0.12, gain: 0.25 });
      a.noise({ filter: 'bandpass', freq: 400, to: 1400, q: 1.5, dur: 0.14, gain: 0.12 });
    },
  ],
  wren: [
    // Piercing Arrow: heavy twang + whoosh
    (a, p) => {
      a.tone({ type: 'triangle', freq: 220 * p, to: 150 * p, dur: 0.18, gain: 0.25 });
      a.tone({ type: 'sawtooth', freq: 440 * p, to: 300 * p, dur: 0.1, gain: 0.05, lp: 2500 });
      a.noise({ filter: 'bandpass', freq: 1500, to: 5000, q: 2, dur: 0.18, gain: 0.12, at: 0.03 });
    },
    // Quickdraw: two quick light twangs
    (a, p) => {
      [0, 0.08].forEach((at) => a.tone({ type: 'triangle', freq: 330 * p, to: 240 * p, dur: 0.1, gain: 0.2, at }));
      a.tone({ type: 'sine', freq: 900 * p, to: 1500 * p, dur: 0.15, gain: 0.06, at: 0.12 });
    },
  ],
  kesh: [
    // Shadowstep: dark swoosh
    (a, p) => {
      a.noise({ filter: 'bandpass', freq: 700, to: 180, q: 2, dur: 0.25, gain: 0.25, attack: 0.08 });
      a.tone({ type: 'sine', freq: 180 * p, to: 60 * p, dur: 0.25, gain: 0.2, attack: 0.06 });
    },
    // Twin Fangs: two blade slashes
    (a, p) => {
      [0, 0.09].forEach((at, i) => {
        a.noise({ filter: 'highpass', freq: 3500 + i * 800, dur: 0.06, gain: 0.18, at });
        a.tone({ type: 'sine', freq: (3000 + i * 400) * p, dur: 0.12, gain: 0.04, at });
      });
    },
  ],
  varro: [
    // My Best Weapon: a grunt-like low thump as he winds up (the whoosh plays with the swing itself)
    (a, p) => {
      a.tone({ type: 'triangle', freq: 140 * p, to: 100 * p, dur: 0.1, gain: 0.15 });
    },
    // Blade Step: steel sliding as he dashes
    (a, p) => {
      a.noise({ filter: 'bandpass', freq: 3000 * p, to: 5500 * p, q: 4, dur: 0.18, gain: 0.12 });
    },
  ],
  hektor: [
    // Doom Laser: a charging hum while the warning line glows
    (a, p) => {
      a.tone({ type: 'sine', freq: 300 * p, to: 900 * p, dur: 0.3, gain: 0.1, attack: 0.05 });
      a.tone({ type: 'square', freq: 150 * p, to: 450 * p, dur: 0.3, gain: 0.03, lp: 1200 });
    },
    // Slow Field: a deep warping wobble
    (a, p) => {
      a.tone({ type: 'sine', freq: 200 * p, to: 90 * p, dur: 0.5, gain: 0.2, vib: [6, 25] });
      a.noise({ filter: 'bandpass', freq: 500, to: 200, q: 3, dur: 0.4, gain: 0.08 });
    },
  ],
  fizzwick: [
    // Blast Mine: a fuse hiss and a clunk as the mine drops
    (a, p) => {
      a.noise({ filter: 'highpass', freq: 4500, dur: 0.18, gain: 0.08 });
      a.tone({ type: 'triangle', freq: 300 * p, to: 180 * p, dur: 0.08, gain: 0.2, at: 0.1 });
    },
    // Tar Pot: a glugging splat
    (a, p) => {
      [0, 0.07, 0.14].forEach((at, i) => a.tone({ type: 'sine', freq: (220 - i * 40) * p, to: 120 * p, dur: 0.08, gain: 0.2, at }));
      a.noise({ filter: 'lowpass', freq: 600, dur: 0.15, gain: 0.15, at: 0.18 });
    },
  ],
};

const ULTS: Record<string, Synth> = {
  // Ironclad Challenge: chain rattle and a war-horn challenge over the gate slam
  brakka: (a, p) => {
    SKILLS.brakka[0](a, p * 0.8);
    [0, 0.05, 0.1, 0.16, 0.22].forEach((at, i) => a.noise({ filter: 'bandpass', freq: jit(3200 + i * 300, 0.2), q: 6, dur: 0.05, gain: 0.12, at }));
    a.tone({ type: 'sawtooth', freq: N.G3 * p, to: N.C4 * p, dur: 0.5, gain: 0.08, attack: 0.04, lp: 1100, at: 0.02 });
    [N.C3, N.G3, N.C4, N.E4].forEach((f) => a.tone({ type: 'sawtooth', freq: f * p, dur: 0.9, gain: 0.06, attack: 0.05, lp: 1400, at: 0.05 }));
  },
  // Starfall: shimmering descending chimes
  lyra: (a, p) => {
    a.noise({ filter: 'highpass', freq: 5000, dur: 0.9, gain: 0.05, attack: 0.3 });
    notes(a, [2093, 1760, 1568, 1319, 1175, 1047].map((f) => f * p), 0.07, { type: 'sine', dur: 0.5, gain: 0.1 });
    a.tone({ type: 'triangle', freq: 260 * p, to: 520 * p, dur: 0.5, gain: 0.1, attack: 0.1 });
  },
  // Landslide: huge rumble and rock crash
  pebble: (a, p) => {
    a.tone({ type: 'sine', freq: 55 * p, to: 28 * p, dur: 1.0, gain: 0.5 });
    a.noise({ filter: 'lowpass', freq: 900, to: 100, dur: 1.0, gain: 0.35 });
    [0.05, 0.12, 0.2, 0.3].forEach((at) => a.noise({ filter: 'bandpass', freq: jit(700, 0.5), q: 1.5, dur: 0.08, gain: 0.15, at }));
  },
  // Volley: bow draw, then a rain of twangs
  wren: (a, p) => {
    a.noise({ filter: 'bandpass', freq: 400, to: 1600, q: 3, dur: 0.25, gain: 0.08, attack: 0.15 });
    for (let i = 0; i < 6; i++) a.tone({ type: 'triangle', freq: jit(300 * p, 0.15), to: 200 * p, dur: 0.1, gain: 0.14, at: 0.25 + i * 0.15 });
  },
  // Veil Flurry: dark swell and rapid slashes
  kesh: (a, p) => {
    a.tone({ type: 'sine', freq: 90 * p, to: 55 * p, dur: 0.6, gain: 0.2, attack: 0.2 });
    a.noise({ filter: 'bandpass', freq: 250, to: 900, q: 2, dur: 0.4, gain: 0.12, attack: 0.3 });
    for (let i = 0; i < 4; i++) a.noise({ filter: 'highpass', freq: 3200 + i * 500, dur: 0.05, gain: 0.16, at: 0.35 + i * 0.15 });
  },
  // Blade Recall: a rising metallic whistle, then a rattle of blades slapping home
  varro: (a, p) => {
    a.noise({ filter: 'bandpass', freq: 1500, to: 6000, q: 3, dur: 0.45, gain: 0.12, attack: 0.3 });
    for (let i = 0; i < 6; i++) a.tone({ type: 'triangle', freq: jit(2600 * p, 0.2), dur: 0.12, gain: 0.07, at: 0.35 + i * 0.05 });
    a.noise({ filter: 'highpass', freq: 2500, dur: 0.15, gain: 0.25, at: 0.7 });
  },
  // Orbital Laser: a satellite lock-on beeping (the strike has its own sound)
  hektor: (a, p) => {
    [0, 0.18, 0.32, 0.42].forEach((at) => a.tone({ type: 'square', freq: 1400 * p, dur: 0.06, gain: 0.06, at, lp: 3000 }));
    a.tone({ type: 'sine', freq: 120 * p, to: 240 * p, dur: 0.6, gain: 0.12, attack: 0.2 });
  },
  // Big Boom: a rising fuse hiss, then a rolling chain of blasts
  fizzwick: (a, p) => {
    a.noise({ filter: 'highpass', freq: 3000, to: 7000, dur: 0.3, gain: 0.08, attack: 0.25 });
    for (let i = 0; i < 4; i++) {
      a.noise({ filter: 'lowpass', freq: jit(2200, 0.3), to: 150, dur: 0.35, gain: 0.3, at: 0.3 + i * 0.09 });
      a.tone({ type: 'sine', freq: jit(90 * p, 0.2), to: 30 * p, dur: 0.4, gain: 0.35, at: 0.3 + i * 0.09 });
    }
  },
};

export const sfx = new SfxEngine();

// ---------- voice lines (browser speech synthesis) ----------

/**
 * Speaks lines. Uses a pre-rendered clip from data/voiceClips.ts when one exists for the exact line
 * (rendered offline with Kokoro / Pocket TTS), otherwise the browser's built-in speech voice.
 * Silent when muted.
 */
// Browsers don't say which voices are female or male, so go by the well-known voice names on each platform.
const FEMALE_VOICES = /female|samantha|victoria|karen|moira|tessa|fiona|serena|veena|zira|hazel|susan|heera|aria|jenny|libby|sonia|natasha|clara|emma|ava|allison|nicky|kathy|princess|google us english/i;
const MALE_VOICES = /\bmale|daniel|alex\b|fred|tom\b|oliver|arthur|aaron|rishi|gordon|david|mark\b|george|james|guy\b|ryan|christopher|eric|thomas|lee\b|ralph|bruce|junior|albert/i;

/** An English voice of the wanted kind if the device has one, otherwise any English voice. */
function pickVoice(kind?: 'female' | 'male'): SpeechSynthesisVoice | undefined {
  const en = speechSynthesis.getVoices().filter((v) => v.lang?.startsWith('en'));
  if (kind) {
    const want = kind === 'female' ? FEMALE_VOICES : MALE_VOICES;
    const not = kind === 'female' ? MALE_VOICES : FEMALE_VOICES;
    const hit = en.find((v) => want.test(v.name) && !(kind === 'female' && /\bmale/i.test(v.name) && !/female/i.test(v.name)) && !(kind === 'male' && not.test(v.name)));
    if (hit) return hit;
  }
  return en[0];
}

class Voice {
  private busyUntil = 0;

  /** Start decoding the clips for these lines (call when a fight starts). */
  preload(lines: string[]) {
    sfx.unlock();
    for (const l of lines) if (VOICE_CLIPS[l]) sfx.loadClip(VOICE_CLIPS[l]);
  }

  get supported() {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  say(line: string, opts: { pitch?: number; rate?: number; voice?: 'female' | 'male' } = {}) {
    if (sfx.level <= 0) return;
    const now = performance.now();
    if (now < this.busyUntil) return; // don't talk over a line that is still playing
    const clip = VOICE_CLIPS[line];
    if (clip && !sfx.clipBroken(clip)) {
      const dur = sfx.playClip(clip, 1.4);
      if (dur !== null) { this.busyUntil = now + dur * 1000 + 200; return; }
    }
    if (!this.supported) return;
    try {
      const u = new SpeechSynthesisUtterance(line);
      u.pitch = opts.pitch ?? 1;
      u.rate = opts.rate ?? 1;
      u.volume = Math.min(1, sfx.level * 1.2);
      const pick = pickVoice(opts.voice);
      if (pick) u.voice = pick;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
      this.busyUntil = now + 300 + line.length * 70 / (opts.rate ?? 1);
    } catch { /* ignore */ }
  }

  stop() {
    this.busyUntil = 0;
    try { if (this.supported) speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}

export const voice = new Voice();
