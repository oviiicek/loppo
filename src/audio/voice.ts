/** recorded voices: mp3 clips, decoded as soon as somebody is to speak */
import { voiceKey, type VoiceId } from '../game/dialogue.ts';
import type { Audio } from './audio.ts';
import { decode, shelf } from './shelf.ts';

export type VoiceFx = 'none' | 'street' | 'radio' | 'mega' | 'church';
/** talk and narr replace what they were saying; the street has one voice at a time */
export type Channel = 'talk' | 'narr' | 'radio' | 'street';

export interface VoiceOpts {
  ch?: Channel;
  fx?: VoiceFx;
  vol?: number;
  rate?: number;
  /** -1 left .. 1 right */
  pan?: number;
  /** let it cut off an older street voice */
  urgent?: boolean;
  /** muffle above this many Hz: somebody further off */
  cut?: number;
  /** play after this one has finished */
  after?: Speech | null;
  /** how many seconds late it may still start when its recording is on the way; then only the words are left */
  patience?: number;
}

export interface Speech {
  done: boolean;
  /** it has begun to sound. Done without it: the recording did not come and there are only the words */
  heard: boolean;
  /** seconds, known before the clip is decoded */
  readonly duration: number;
  stop(): void;
  then(fn: () => void): void;
  /** how loud it is right now, 0..1: for a mouth to move to */
  level(): number;
}

const BITRATE = 4000; // bytes per second of the clips (32 kbit/s)
const SLICE = 0.03;
const PATIENCE = 2;

/** how loud a clip is, every 30 ms, against its own peak */
function envelope(buf: AudioBuffer): Float32Array {
  const d = buf.getChannelData(0);
  const step = Math.max(1, Math.round(buf.sampleRate * SLICE));
  const env = new Float32Array(Math.ceil(d.length / step));
  let top = 1e-4;
  for (let i = 0; i < env.length; i++) {
    const from = i * step, to = Math.min(d.length, from + step);
    let sum = 0;
    for (let j = from; j < to; j++) sum += d[j] * d[j];
    env[i] = Math.sqrt(sum / Math.max(1, to - from));
    top = Math.max(top, env[i]);
  }
  for (let i = 0; i < env.length; i++) env[i] = Math.min(1, env[i] / (top * 0.7));
  return env;
}

export class Voices {
  enabled = true;
  private audio: Audio;
  /** (here for the tests to look into) */
  private shelf = shelf;
  /** decoded clips, the one asked for last at the end */
  private cache = new Map<string, Promise<AudioBuffer | null>>();
  private live = new Map<Speech, Channel>();
  private inputs = new Map<VoiceFx, AudioNode>();

  constructor(audio: Audio) {
    this.audio = audio;
  }

  /** the web fetches the voices ahead, quietly, unless nobody wants to hear them; in the app there is nothing to do */
  warm() {
    return this.shelf.warm(() => this.enabled && !this.audio.muted);
  }

  has(v: VoiceId, t: string) {
    return this.enabled && !!this.shelf.size(voiceKey(v, t));
  }

  /** somebody can be heard who is not just a passer-by */
  get talking() {
    for (const [s, ch] of this.live) if (s.heard && ch !== 'street') return true;
    return false;
  }

  /** somebody is speaking on this channel right now, or is just about to */
  speaking(ch: Channel) {
    return this.busy(ch).length > 0;
  }

  private busy(ch: Channel): Speech[] {
    return [...this.live].filter(([s, c]) => c === ch && !s.done).map(([s]) => s);
  }

  say(v: VoiceId, t: string, o: VoiceOpts = {}): Speech | null {
    const ctx = this.audio.context;
    if (!ctx || !this.enabled || this.audio.muted || this.audio.quiet) return null;
    const key = voiceKey(v, t);
    const size = this.shelf.size(key);
    if (!size) return null;
    const ch = o.ch ?? 'street';
    const same = this.busy(ch);
    if (ch === 'street') {
      // (a line waiting for the one before it is not somebody else butting in)
      if (same.length && !o.after) {
        if (!o.urgent) return null;
        for (const s of same) s.stop();
      }
    } else if (ch === 'radio') {
      if (same.length) return null;
    } else if (!o.after) for (const s of same) s.stop();

    // (made ready now even if somebody else has to finish first, so that a talk has no gaps)
    const clip = this.clip(key);
    let source: AudioBufferSourceNode | null = null;
    let buffer: AudioBuffer | null = null, env: Float32Array | null = null, startedAt = 0;
    const waiting: (() => void)[] = [];
    const finish = () => {
      if (speech.done) return;
      speech.done = true;
      this.live.delete(speech);
      this.audio.duck(this.talking ? 0.4 : 1);
      for (const fn of waiting) fn();
    };
    const speech: Speech = {
      done: false,
      heard: false,
      duration: size / BITRATE / (o.rate ?? 1),
      stop: () => {
        try {
          source?.stop();
        } catch {
          /* never started */
        }
        finish();
      },
      then: (fn) => {
        if (speech.done) fn();
        else waiting.push(fn);
      },
      level: () => {
        if (speech.done || !buffer) return 0;
        env ??= envelope(buffer);
        return env[Math.floor(((ctx.currentTime - startedAt) * (o.rate ?? 1)) / SLICE)] ?? 0;
      },
    };
    this.live.set(speech, ch);

    const start = async () => {
      if (speech.done) return;
      const patience = o.patience ?? PATIENCE;
      if (patience < Infinity) setTimeout(() => speech.heard || finish(), patience * 1000);
      const buf = await clip;
      if (speech.done) return;
      if (!buf) return finish();
      source = ctx.createBufferSource();
      source.buffer = buf;
      source.playbackRate.value = o.rate ?? 1;
      const gain = ctx.createGain();
      gain.gain.value = o.vol ?? 1;
      let node: AudioNode = source.connect(gain);
      if (o.cut) {
        const far = ctx.createBiquadFilter();
        far.type = 'lowpass';
        far.frequency.value = o.cut;
        far.Q.value = 0.5;
        node = node.connect(far);
      }
      if (o.pan && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = o.pan;
        node = node.connect(p);
      }
      node.connect(this.input(o.fx ?? 'none'));
      source.onended = finish;
      source.start();
      speech.heard = true;
      if (ch !== 'street') this.audio.duck(0.4);
      buffer = buf;
      startedAt = ctx.currentTime;
    };
    if (o.after) o.after.then(start);
    else void start();
    return speech;
  }

  stop(ch?: Channel) {
    for (const [s, c] of [...this.live]) if (!ch || c === ch) s.stop();
  }

  /** the clip ready to be played; null when it did not come, and then it may come next time */
  private clip(key: string): Promise<AudioBuffer | null> {
    const kept = this.cache.get(key);
    const p = kept ?? this.shelf.take('voice', key).then((mp3) => mp3 && decode(this.audio.context!, mp3));
    if (!kept) void p.then((buf) => {
      if (!buf && this.cache.get(key) === p) this.cache.delete(key);
    });
    // to the end of the row, and whoever has not been heard for the longest makes way
    this.cache.delete(key);
    this.cache.set(key, p);
    if (this.cache.size > this.shelf.keep.lines) this.cache.delete(this.cache.keys().next().value!);
    return p;
  }

  /** where a voice goes in, by the way it should sound */
  private input(fx: VoiceFx): AudioNode {
    let node = this.inputs.get(fx);
    if (node) return node;
    const ctx = this.audio.context!;
    const out = this.audio.voiceOut!;
    const filter = (type: BiquadFilterType, f: number, q = 0.7) => {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      return b;
    };
    const drive = (k: number) => {
      const s = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = i / 512 - 1;
        curve[i] = Math.tanh(x * k) / Math.tanh(k);
      }
      s.curve = curve;
      return s;
    };
    if (fx === 'radio') {
      const a = filter('highpass', 420), b = filter('lowpass', 3400), g = ctx.createGain();
      g.gain.value = 0.85;
      a.connect(b).connect(drive(2.2)).connect(g).connect(out);
      node = a;
    } else if (fx === 'mega') {
      const a = filter('highpass', 600), b = filter('peaking', 1600, 1.2), c = filter('lowpass', 4000), g = ctx.createGain();
      b.gain.value = 9;
      g.gain.value = 0.7;
      a.connect(b).connect(drive(4)).connect(c).connect(g).connect(out);
      node = a;
    } else if (fx === 'street') {
      // walls and pavement throw a voice back: a few early echoes and a short tail
      const dry = ctx.createGain();
      dry.connect(out);
      const rev = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 0.32);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (const at of c ? [0.013, 0.031, 0.058] : [0.017, 0.039, 0.071]) d[Math.floor(at * ctx.sampleRate)] = 0.6 - at * 4;
        for (let i = Math.floor(0.02 * ctx.sampleRate); i < len; i++) d[i] += (Math.random() * 2 - 1) * 0.05 * Math.pow(1 - i / len, 2.5);
      }
      rev.buffer = ir;
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      dry.connect(rev).connect(wet).connect(out);
      node = dry;
    } else if (fx === 'church') {
      const dry = ctx.createGain();
      dry.connect(out);
      const rev = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 1.8);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      }
      rev.buffer = ir;
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      dry.connect(rev).connect(wet).connect(out);
      node = dry;
    } else {
      node = out;
    }
    this.inputs.set(fx, node);
    return node;
  }
}
