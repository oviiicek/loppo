/** engine and effects are synthesised; the radio plays its recorded songs (or the old synth band if there are none) */
import { Radio } from './radio.ts';

export const STATIONS = ['Dechovka Brod', 'Sídliště FM', 'Noční jízda', 'Rádio vypnuto'];
export interface EngineState {
  /** null when on foot */
  speed: number | null;
  throttle: number;
  heavy: boolean;
  slide: number;
  /** distance to the closest siren, Infinity if none */
  siren: number;
}

const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const _ = -1; // hold

/* polka, original tune: four eighth notes per bar */
const POLKA_MELODY = [
  69, 72, 77, 72, 81, _, 77, 72, 70, 72, 76, 79, 79, 77, 76, _,
  67, 70, 72, 76, 79, _, 76, 72, 77, 76, 77, 79, 81, _, 0, 0,
  74, 74, 77, 74, 82, _, 81, 79, 81, 77, 72, 69, 72, _, _, 0,
  76, 79, 82, 79, 76, 72, 67, 70, 69, 72, 77, 81, 77, _, 77, 0,
];
const POLKA_CHORDS = 'FFCC CCFF BBFF CCFF'.replace(/ /g, '');
const CHORD: Record<string, { notes: number[]; bass: [number, number] }> = {
  F: { notes: [57, 60, 65], bass: [41, 36] },
  C: { notes: [58, 60, 64], bass: [36, 43] },
  B: { notes: [58, 62, 65], bass: [34, 41] },
};

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  /** everything but the voices, turned down while somebody talks */
  private bed!: GainNode;
  voiceOut: GainNode | null = null;
  readonly radio = new Radio(this);
  private soloed = false;
  private noiseBuf!: AudioBuffer;
  private engine!: { a: OscillatorNode; b: OscillatorNode; gain: GainNode; filter: BiquadFilterNode };
  private skid!: GainNode;
  private sirenG!: GainNode;
  private sirenO!: OscillatorNode;
  private rumble!: GainNode;
  private rumbleTarget = 0;
  private nextNote = 0;
  private step = 0;
  private last: Record<string, number> = {};
  station = 0;
  muted = false;
  private radioAudible = false;
  /** the menu is up: no town noises */
  quiet = false;

  /** must be called from a tap */
  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.bed = ctx.createGain();
    this.bed.connect(this.master);
    this.voiceOut = ctx.createGain();
    this.voiceOut.gain.value = 1.15;
    this.voiceOut.connect(this.master);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.bed);
    this.music = ctx.createGain();
    this.music.gain.value = 0;
    this.music.connect(this.bed);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // engine
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    const a = ctx.createOscillator();
    a.type = 'sawtooth';
    const b = ctx.createOscillator();
    b.type = 'square';
    a.connect(filter);
    b.connect(filter);
    filter.connect(gain).connect(this.sfx);
    a.start();
    b.start();
    this.engine = { a, b, gain, filter };

    // tyre squeal and train rumble from looping noise
    const loop = (type: BiquadFilterType, f: number, q: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const flt = ctx.createBiquadFilter();
      flt.type = type;
      flt.frequency.value = f;
      flt.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(flt).connect(g).connect(this.sfx);
      src.start();
      return g;
    };
    this.skid = loop('bandpass', 1100, 3);
    this.rumble = loop('lowpass', 140, 0.7);

    // siren
    this.sirenO = ctx.createOscillator();
    this.sirenO.type = 'triangle';
    this.sirenO.frequency.value = 850;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.75;
    const depth = ctx.createGain();
    depth.gain.value = 280;
    lfo.connect(depth).connect(this.sirenO.frequency);
    this.sirenG = ctx.createGain();
    this.sirenG.gain.value = 0;
    this.sirenO.connect(this.sirenG).connect(this.sfx);
    this.sirenO.start();
    lfo.start();
    this.nextNote = ctx.currentTime + 0.1;
  }

  get context() {
    return this.ctx;
  }

  blipUi() {
    if (!this.gate('ui', 0.08)) return;
    this.blip(84, 0.07, 'square', 0.05);
    this.blip(91, 0.07, 'square', 0.05, 0.05);
  }

  duck(level: number) {
    if (this.ctx && !this.soloed) this.bed.gain.setTargetAtTime(level, this.ctx.currentTime, level < 1 ? 0.06 : 0.35);
  }

  /** where the radio plays in the game, under everything that ducks */
  get bedIn() {
    return this.ctx ? this.bed : null;
  }
  get masterIn() {
    return this.ctx ? this.master : null;
  }

  /** the song list in the menu: nothing but the song */
  solo(on: boolean) {
    this.soloed = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bed.gain.cancelScheduledValues(t);
    this.bed.gain.setValueAtTime(on ? 0 : 1, t);
    this.voiceOut!.gain.setValueAtTime(on ? 0 : 1.15, t);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  silence() {
    this.quiet = true;
    this.rumbleTarget = 0;
    this.update({ speed: null, throttle: 0, heavy: false, slide: 0, siren: Infinity });
  }

  suspend() {
    void this.ctx?.suspend();
  }
  resume() {
    void this.ctx?.resume();
  }

  cycleStation() {
    this.station = (this.station + 1) % STATIONS.length;
    this.step = 0;
    if (this.ctx) this.nextNote = this.ctx.currentTime + 0.25;
    this.noise(0.25, 2400, 'bandpass', 0.18, 0);
    return STATIONS[this.station];
  }

  update(s: EngineState) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const set = (p: AudioParam, v: number, k = 0.05) => p.setTargetAtTime(v, t, k);
    if (s.speed !== null) {
      const v = Math.abs(s.speed);
      const gear = Math.min(4, Math.floor(v / 8.5));
      const frac = gear === 4 ? Math.min(1, (v - 34) / 16) : (v % 8.5) / 8.5;
      const rpm = v < 0.5 ? 0.16 : 0.3 + frac * 0.6 + gear * 0.04;
      const base = (s.heavy ? 28 : 40) + rpm * (s.heavy ? 70 : 105);
      set(this.engine.a.frequency, base);
      set(this.engine.b.frequency, base * 0.502);
      set(this.engine.filter.frequency, 240 + rpm * 700 + s.throttle * 420);
      set(this.engine.gain.gain, 0.035 + s.throttle * 0.04 + rpm * 0.018, 0.08);
    } else set(this.engine.gain.gain, 0, 0.1);
    set(this.skid.gain, s.speed !== null && s.slide > 3.2 ? Math.min(0.13, (s.slide - 3.2) * 0.02) : 0, 0.04);
    set(this.sirenG.gain, s.siren < 90 ? 0.055 * (1 - s.siren / 90) : 0, 0.15);
    set(this.rumble.gain, this.rumbleTarget, 0.2);
    this.rumbleTarget *= 0.9;

    const inCar = s.speed !== null && this.station < 3 && !this.quiet;
    const songs = this.radio.has(this.station);
    this.radio.update(this.station, inCar && songs);
    const synth = inCar && !songs;
    if (synth !== this.radioAudible) {
      this.radioAudible = synth;
      set(this.music.gain, synth ? 0.55 : 0, 0.15);
      if (synth) this.nextNote = t + 0.1;
    }
    if (synth) this.schedule();
  }

  // ---------- radio ----------
  private tone(at: number, midi: number, dur: number, type: OscillatorType, vol: number, out: AudioNode = this.music, attack = 0.008, cutoff = 0, vibrato = 0) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.setTargetAtTime(0.0001, at + dur * 0.7, dur * 0.18);
    let node: AudioNode = o;
    if (cutoff) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cutoff;
      o.connect(f);
      node = f;
    }
    if (vibrato) {
      const l = ctx.createOscillator();
      l.frequency.value = 5.5;
      const d = ctx.createGain();
      d.gain.value = vibrato;
      l.connect(d).connect(o.frequency);
      l.start(at);
      l.stop(at + dur + 0.1);
    }
    node.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.15);
  }

  private hit(at: number, dur: number, f: number, type: BiquadFilterType, vol: number, out: AudioNode = this.music) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(flt).connect(g).connect(out);
    src.start(at, Math.random() * 0.5);
    src.stop(at + dur + 0.02);
  }

  private kick(at: number, vol: number, out: AudioNode = this.music) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(140, at);
    o.frequency.exponentialRampToValueAtTime(40, at + 0.14);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + 0.22);
  }

  private schedule() {
    const ctx = this.ctx!;
    if (this.nextNote < ctx.currentTime) this.nextNote = ctx.currentTime + 0.05;
    while (this.nextNote < ctx.currentTime + 0.25) {
      const at = this.nextNote;
      const i = this.step++;
      if (this.station === 0) {
        const eighth = 60 / 118 / 2;
        const n = i % POLKA_MELODY.length;
        const chord = CHORD[POLKA_CHORDS[Math.floor(n / 4)]];
        if (n % 2 === 0) {
          this.tone(at, chord.bass[(n % 4) / 2], eighth * 1.3, 'triangle', 0.32, this.music, 0.015);
          this.kick(at, 0.16);
        } else {
          for (const note of chord.notes) this.tone(at, note, eighth * 0.55, 'sawtooth', 0.04, this.music, 0.012, 1700);
          this.hit(at, 0.05, 3000, 'highpass', 0.07);
        }
        const m = POLKA_MELODY[n];
        if (m > 0) {
          let len = 1;
          while (POLKA_MELODY[n + len] === _) len++;
          this.tone(at, m, eighth * len * 0.95, 'square', 0.055, this.music, 0.02, 2600, 5);
        }
        this.nextNote += eighth;
      } else if (this.station === 1) {
        const six = 60 / 84 / 4;
        const n = i % 16, bar = Math.floor(i / 16) % 4;
        const roots = [45, 41, 38, 40];
        const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [50, 53, 57, 60], [52, 56, 59, 62]];
        if (n === 0 || n === 7 || n === 10) this.kick(at, 0.42);
        if (n === 4 || n === 12) this.hit(at, 0.16, 1700, 'bandpass', 0.32);
        if (n % 2 === 0) this.hit(at + (n % 4 === 2 ? six * 0.25 : 0), 0.035, 7000, 'highpass', 0.09);
        if (n === 0 || n === 6 || n === 10 || n === 13) this.tone(at, roots[bar] + (n === 13 ? 7 : 0), six * 2.2, 'sine', 0.34, this.music, 0.02);
        if (n === 0 || n === 9) for (const note of chords[bar]) this.tone(at, note, six * 6, 'triangle', 0.05, this.music, 0.06, 1500, 2);
        const lead = [76, 0, 0, 74, 0, 72, 0, 0, 69, 0, 0, 0, 72, 0, 0, 0];
        if (bar % 2 === 1 && lead[n]) this.tone(at, lead[n], six * 3, 'sine', 0.08, this.music, 0.03, 0, 4);
        this.nextNote += six;
      } else {
        const six = 60 / 108 / 4;
        const n = i % 16, bar = Math.floor(i / 16) % 4;
        const roots = [33, 29, 36, 31];
        const arps = [[69, 72, 76, 81], [65, 69, 72, 77], [67, 72, 76, 79], [67, 71, 74, 79]];
        if (n % 4 === 0) this.kick(at, 0.4);
        if (n === 4 || n === 12) this.hit(at, 0.2, 1500, 'bandpass', 0.3);
        if (n % 4 === 2) this.hit(at, 0.05, 8000, 'highpass', 0.1);
        if (n % 2 === 0) this.tone(at, roots[bar] + (n % 4 === 2 ? 12 : 0), six * 1.6, 'sawtooth', 0.13, this.music, 0.005, 520);
        this.tone(at, arps[bar][[0, 1, 2, 3, 2, 1][i % 6]], six * 0.9, 'square', 0.022, this.music, 0.005, 2400);
        if (n === 0) for (const note of arps[bar].slice(0, 3)) this.tone(at, note - 12, six * 15, 'sawtooth', 0.022, this.music, 0.4, 900);
        this.nextNote += six;
      }
    }
  }

  // ---------- effects ----------
  /** true when the sound may play again */
  private gate(key: string, gap: number) {
    if (!this.ctx || this.muted || this.quiet) return false;
    const t = this.ctx.currentTime;
    if (t - (this.last[key] ?? -9) < gap) return false;
    this.last[key] = t;
    return true;
  }

  private noise(dur: number, f: number, type: BiquadFilterType, vol: number, delay = 0) {
    if (!this.ctx) return;
    this.hit(this.ctx.currentTime + delay, dur, f, type, vol, this.sfx);
  }

  private blip(midi: number, dur: number, type: OscillatorType, vol: number, delay = 0, cutoff = 0) {
    if (!this.ctx) return;
    this.tone(this.ctx.currentTime + delay, midi, dur, type, vol, this.sfx, 0.006, cutoff);
  }

  crash(impact: number, dist = 0) {
    if (dist > 70 || !this.gate('crash', 0.09)) return;
    const v = Math.min(0.55, impact * 0.028) * (1 - dist / 80);
    this.noise(0.12 + impact * 0.012, 900, 'lowpass', v);
    this.noise(0.08, 3200, 'bandpass', v * 0.4);
  }
  thud() {
    if (!this.gate('thud', 0.08)) return;
    this.kick(this.ctx!.currentTime, 0.5, this.sfx);
    this.noise(0.1, 500, 'lowpass', 0.25);
  }
  /** a car door bangs shut */
  door(dist = 0) {
    if (dist > 40 || !this.gate('door', 0.08)) return;
    const v = 1 - dist / 45;
    this.noise(0.07, 600, 'lowpass', 0.4 * v);
    this.noise(0.04, 2200, 'bandpass', 0.15 * v, 0.02);
  }
  /** and the click when somebody opens it */
  latch(dist = 0) {
    if (dist > 25 || !this.gate('latch', 0.08)) return;
    const v = 1 - dist / 30;
    this.noise(0.02, 2600, 'bandpass', 0.16 * v);
    this.noise(0.05, 900, 'lowpass', 0.1 * v, 0.03);
  }
  horn(heavy = false) {
    if (!this.gate('horn', 0.3)) return;
    const base = heavy ? 50 : 65;
    this.blip(base, 0.38, 'square', 0.09, 0, 1800);
    this.blip(base + 4, 0.38, 'square', 0.08, 0, 1800);
  }
  /** the player's own horn plays a tiny tune */
  fanfare(heavy = false) {
    if (!this.gate('horn', 0.9)) return;
    const base = heavy ? 55 : 67;
    [0, 0, 7, 5, 4, 0].forEach((n, i) => this.blip(base + n, i === 5 ? 0.3 : 0.12, 'square', 0.075, i * 0.11, 2200));
  }
  shoot() {
    if (!this.gate('shoot', 0.1)) return;
    this.noise(0.07, 1300, 'bandpass', 0.32);
    this.kick(this.ctx!.currentTime, 0.2, this.sfx);
  }
  splat(dist = 0) {
    if (dist > 45 || !this.gate('splat', 0.05)) return;
    this.noise(0.09, 700, 'lowpass', 0.35 * (1 - dist / 50));
  }
  pickup() {
    if (!this.gate('pickup', 0.1)) return;
    [76, 83, 88].forEach((n, i) => this.blip(n, 0.14, 'triangle', 0.16, i * 0.07));
  }
  coin() {
    if (!this.gate('coin', 0.1)) return;
    this.blip(88, 0.08, 'square', 0.07);
    this.blip(93, 0.22, 'square', 0.07, 0.07);
  }
  success() {
    if (!this.gate('success', 1)) return;
    [65, 69, 72, 77, 72, 77].forEach((n, i) => this.blip(n, i === 5 ? 0.6 : 0.16, 'square', 0.085, i * 0.14, 2400));
    [41, 36, 41].forEach((n, i) => this.blip(n, 0.3, 'triangle', 0.25, i * 0.28));
  }
  fail() {
    if (!this.gate('fail', 1)) return;
    [58, 57, 56, 55].forEach((n, i) => this.blip(n, i === 3 ? 0.8 : 0.28, 'sawtooth', 0.09, i * 0.3, 900));
  }
  wanted() {
    if (!this.gate('wanted', 0.6)) return;
    this.blip(70, 0.14, 'sawtooth', 0.09, 0, 1600);
    this.blip(76, 0.3, 'sawtooth', 0.09, 0.14, 1600);
  }
  alarm() {
    if (!this.gate('alarm', 3)) return;
    for (let i = 0; i < 8; i++) this.blip(i % 2 ? 84 : 79, 0.11, 'square', 0.05, i * 0.13, 2600);
  }
  bell(dist: number) {
    if (dist > 70 || !this.gate('bell', 0.8)) return;
    const v = 0.14 * (1 - dist / 80);
    for (const d of [0, 0.22]) {
      this.blip(84, 0.5, 'sine', v, d);
      this.blip(96, 0.3, 'sine', v * 0.4, d);
    }
  }
  crossing() {
    if (!this.gate('crossing', 0.45)) return;
    this.blip(89, 0.22, 'sine', 0.09);
  }
  train(dist: number) {
    this.rumbleTarget = Math.max(this.rumbleTarget, 0.5 * Math.max(0, 1 - dist / 60));
  }
  hurt() {
    if (!this.gate('hurt', 0.25)) return;
    this.blip(48, 0.12, 'sawtooth', 0.14, 0, 700);
  }
  /** long, wet and unmistakable */
  fart() {
    if (!this.gate('fart', 0.5)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const dur = 0.75 + Math.random() * 0.4;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(90 + Math.random() * 30, t);
    o.frequency.exponentialRampToValueAtTime(46 + Math.random() * 14, t + dur);
    // the flutter of it
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.setValueAtTime(24 + Math.random() * 10, t);
    lfo.frequency.linearRampToValueAtTime(12 + Math.random() * 7, t + dur);
    const bend = ctx.createGain();
    bend.gain.value = 26;
    lfo.connect(bend).connect(o.frequency);
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 620;
    low.Q.value = 5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.03);
    g.gain.setValueAtTime(0.5, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(low).connect(g).connect(this.sfx);
    o.start(t);
    lfo.start(t);
    o.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
    this.noise(dur * 0.7, 340, 'lowpass', 0.22);
  }
  explosion(dist: number) {
    if (dist > 120 || !this.gate('explosion', 0.2)) return;
    const v = 1 - dist / 140;
    this.noise(1.1, 420, 'lowpass', 0.9 * v);
    this.noise(0.3, 2000, 'bandpass', 0.3 * v);
    this.kick(this.ctx!.currentTime, 0.8 * v, this.sfx);
  }
  count(go: boolean) {
    this.blip(go ? 84 : 72, go ? 0.5 : 0.18, 'square', 0.1, 0, 2400);
  }
  /** one shot, by the kind of weapon */
  gun(kind: 'pistol' | 'smg' | 'shotgun' | 'rocket', dist = 0) {
    if (dist > 75 || !this.gate(`gun-${kind}`, kind === 'smg' ? 0.06 : 0.1)) return;
    const v = 1 - dist / 85;
    const t = this.ctx!.currentTime;
    if (kind === 'pistol') {
      this.noise(0.09, 1500, 'bandpass', 0.55 * v);
      this.noise(0.22, 500, 'lowpass', 0.3 * v);
      this.kick(t, 0.45 * v, this.sfx);
    } else if (kind === 'smg') {
      this.noise(0.05, 2100, 'bandpass', 0.42 * v);
      this.kick(t, 0.22 * v, this.sfx);
    } else if (kind === 'shotgun') {
      this.noise(0.28, 900, 'lowpass', 0.8 * v);
      this.noise(0.1, 2600, 'bandpass', 0.35 * v);
      this.kick(t, 0.7 * v, this.sfx);
    } else {
      // a rocket whooshes off with a whistle
      this.noise(0.5, 700, 'bandpass', 0.35 * v);
      const o = this.ctx!.createOscillator(), g = this.ctx!.createGain();
      o.frequency.setValueAtTime(420, t);
      o.frequency.exponentialRampToValueAtTime(1500, t + 0.6);
      g.gain.setValueAtTime(0.08 * v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      o.connect(g).connect(this.sfx);
      o.start(t);
      o.stop(t + 0.7);
    }
  }
  /** fireworks crackle after the bang */
  crackle(dist: number) {
    if (dist > 90 || !this.gate('crackle', 0.3)) return;
    for (let i = 0; i < 14; i++) this.noise(0.03, 3000 + Math.random() * 3000, 'bandpass', 0.22 * (1 - dist / 100), 0.15 + Math.random() * 0.7);
  }
  /** a New Year's rocket climbs: a thin short whistle, now and then, or it would get on the nerves */
  whizz(dist: number) {
    if (dist > 70 || !this.gate('whizz', 2)) return;
    const ctx = this.ctx!, t = ctx.currentTime;
    const dur = 0.4 + Math.random() * 0.25, from = 1000 + Math.random() * 700;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(from * 1.8, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime((0.012 + Math.random() * 0.014) * (1 - dist / 80), t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  /**
   * and opens: a soft thump from up there and a little crackle after it, no crack of a gun at the start.
   * It goes on for minutes and a phone has to bear it, so three a second at most and seven nodes each.
   */
  pop(dist: number, loud = 1) {
    if (dist > 90 || !this.gate('pop', 0.35)) return;
    const ctx = this.ctx!, t = ctx.currentTime;
    const v = loud * (1 - dist / 110), deep = 0.85 + Math.random() * 0.4;
    const swell = (vol: number, attack: number, dur: number) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      return g;
    };
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(180 * deep, t);
    o.frequency.exponentialRampToValueAtTime(55 * deep, t + 0.3);
    o.connect(swell(0.2 * v, 0.02, 0.45)).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.5);
    // one hiss makes both the puff and the crackle
    const hiss = ctx.createBufferSource(), puff = ctx.createBiquadFilter(), spit = ctx.createBiquadFilter(), sparks = ctx.createGain();
    hiss.buffer = this.noiseBuf;
    hiss.loop = true;
    puff.type = 'lowpass';
    puff.frequency.setValueAtTime(850 * deep, t);
    puff.frequency.exponentialRampToValueAtTime(140, t + 0.4);
    hiss.connect(puff).connect(swell(0.34 * v, 0.03, 0.55)).connect(this.sfx);
    spit.type = 'highpass';
    spit.frequency.value = 3800;
    sparks.gain.setValueAtTime(0, t);
    let at = 0.2;
    for (let n = 4 + Math.random() * 9; n > 0; n--) {
      at += 0.015 + Math.random() * 0.1;
      sparks.gain.setValueAtTime((0.01 + Math.random() * 0.03) * v, t + at);
      sparks.gain.setTargetAtTime(0, t + at, 0.006);
    }
    hiss.connect(spit).connect(sparks).connect(this.sfx);
    hiss.start(t, Math.random() * 0.9);
    hiss.stop(t + Math.max(0.6, at + 0.06));
  }
  swing() {
    if (!this.gate('swing', 0.1)) return;
    this.noise(0.12, 900, 'bandpass', 0.12);
  }
  /** what a melee hit sounds like depends on what you hit with */
  hitSound(with_: 'fists' | 'shovel' | 'carp') {
    if (!this.gate('hit', 0.1)) return;
    const t = this.ctx!.currentTime;
    if (with_ === 'shovel') {
      this.blip(67, 0.3, 'triangle', 0.22);
      this.blip(79.3, 0.22, 'sine', 0.12);
      this.noise(0.08, 800, 'lowpass', 0.35);
    } else if (with_ === 'carp') {
      this.noise(0.09, 1200, 'lowpass', 0.6);
      this.noise(0.14, 450, 'lowpass', 0.45, 0.03);
      this.blip(40, 0.08, 'sine', 0.2, 0.02);
    } else {
      this.kick(t, 0.35, this.sfx);
      this.noise(0.05, 900, 'lowpass', 0.3);
    }
  }
  glass(dist: number) {
    if (dist > 60 || !this.gate('glass', 0.1)) return;
    for (let i = 0; i < 6; i++) this.blip(96 + Math.random() * 14, 0.08, 'triangle', 0.08, i * 0.025);
    this.noise(0.5, 600, 'lowpass', 0.4, 0.05);
  }
  empty() {
    if (!this.gate('empty', 0.3)) return;
    this.noise(0.02, 2500, 'bandpass', 0.2);
  }
  reload() {
    if (!this.gate('reload', 0.3)) return;
    this.noise(0.05, 1800, 'bandpass', 0.25);
    this.noise(0.06, 1100, 'bandpass', 0.3, 0.11);
  }
  /** somebody's soul leaving */
  soul(dist: number) {
    if (dist > 45 || !this.gate('soul', 0.4)) return;
    [79, 83, 86, 91].forEach((n, i) => this.blip(n, 0.35, 'sine', 0.05 * (1 - dist / 50), i * 0.09));
  }
  heal() {
    if (!this.gate('heal', 0.4)) return;
    [72, 76, 79].forEach((n, i) => this.blip(n, 0.2, 'sine', 0.12, i * 0.08));
  }

  /** a tone that slides by way of the given pitches (Hz) */
  private slide(pitches: number[], dur: number, type: OscillatorType, vol: number, delay = 0) {
    const ctx = this.ctx!, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(pitches[0], t);
    pitches.slice(1).forEach((f, i) => o.frequency.exponentialRampToValueAtTime(f, t + (dur * (i + 1)) / (pitches.length - 1)));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.setValueAtTime(vol, t + dur * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  /** a mole looks out: a cork leaves a bottle */
  peek(dist: number) {
    if (dist > 28 || !this.gate('peek', 0.06)) return;
    this.slide([210, 640], 0.09, 'sine', 0.16 * (1 - dist / 32));
  }
  /** he got it over the head */
  squeak() {
    if (!this.gate('squeak', 0.05)) return;
    const up = 0.9 + Math.random() * 0.25;
    this.slide([1250 * up, 2100 * up, 820 * up], 0.2, 'triangle', 0.13, 0.03);
  }
  /** only the helmet got it, and off it goes */
  helmet() {
    if (!this.gate('helmet', 0.05)) return;
    this.blip(76, 0.06, 'square', 0.07, 0, 1900);
    this.blip(69, 0.09, 'triangle', 0.16, 0.07);
  }
  /** the end of a shift at the works */
  hooter() {
    if (!this.gate('hooter', 2)) return;
    this.slide([150, 233, 233, 233, 190], 1.3, 'sawtooth', 0.1);
    this.slide([190, 294, 294, 294, 240], 1.3, 'square', 0.05);
    this.noise(1.1, 1500, 'bandpass', 0.05);
  }
  /** a flock goes up: wings clapping, thick and loud at first, then fewer of them and further off. One hiss makes all of it (and a short one is a single bird in a hurry) */
  flutter(dist: number, dur = 1.8) {
    if (dist > 50 || !this.gate(dur > 1 ? 'flutter' : 'flap', dur > 1 ? 0.6 : 0.15)) return;
    const ctx = this.ctx!, t = ctx.currentTime, v = (dur > 1 ? 0.5 : 0.25) * (1 - dist / 56);
    const hiss = ctx.createBufferSource(), band = ctx.createBiquadFilter(), claps = ctx.createGain();
    hiss.buffer = this.noiseBuf;
    hiss.loop = true;
    band.type = 'bandpass';
    band.Q.value = 0.9;
    band.frequency.setValueAtTime(1500, t);
    band.frequency.exponentialRampToValueAtTime(620, t + dur);
    claps.gain.setValueAtTime(0, t);
    for (let at = 0.01; at < dur; at += (0.02 + Math.random() * 0.03) * (1 + at)) {
      claps.gain.setValueAtTime(v * (1 - at / dur) * (0.45 + Math.random() * 0.55), t + at);
      claps.gain.setTargetAtTime(0, t + at, 0.011);
    }
    hiss.connect(band).connect(claps).connect(this.sfx);
    hiss.start(t, Math.random() * 0.9);
    hiss.stop(t + dur + 0.1);
  }
  /** left in peace they mutter: a rolled r, and then the coo */
  coo(dist: number) {
    if (dist > 14 || !this.gate('coo', 1.4)) return;
    const v = 0.045 * (1 - dist / 16), up = 0.9 + Math.random() * 0.2;
    for (let i = 0; i < 5; i++) this.slide([300 * up, 380 * up], 0.045, 'triangle', v * 0.8, i * 0.05);
    this.slide([360 * up, 470 * up, 430 * up, 350 * up], 0.42, 'triangle', v, 0.27);
  }
  /** one of them was too slow: a cushion bursts */
  poof(dist: number) {
    if (dist > 40 || !this.gate('poof', 0.07)) return;
    const v = 1 - dist / 46;
    this.noise(0.22, 900, 'lowpass', 0.9 * v);
    this.noise(0.35, 2600, 'bandpass', 0.16 * v, 0.04);
  }

  /** a slide whistle, for things that fall off */
  fall() {
    if (!this.ctx || !this.gate('fall', 0.5)) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(1300, t);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.7);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.8);
  }
  talk() {
    if (!this.gate('talk', 0.05)) return;
    this.blip(62 + Math.floor(Math.random() * 7), 0.05, 'square', 0.035, 0, 1300);
  }
}
