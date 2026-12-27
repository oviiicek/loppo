/** recorded voices: mp3 clips lying in a few files next to the page, fetched ahead or when somebody is to speak, decoded when first needed */
import { voiceKey, type VoiceId } from '../game/dialogue.ts';
import type { Audio } from './audio.ts';
import { fromShelf } from './shelf.ts';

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

/** what one file brings: mp3 in base64 by the name of the clip */
type Clips = Record<string, string>;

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
  /** every recording there is and its size in bytes, by the file it is in; the files in the order the player will want them */
  private files: Record<string, Record<string, number>> = JSON.parse(document.getElementById('voices')?.textContent || '{}');
  private fetched = new Map<string, Promise<Clips | null>>();
  private warming = false;
  private cache = new Map<string, Promise<AudioBuffer | null>>();
  private live = new Map<Speech, Channel>();
  private inputs = new Map<VoiceFx, AudioNode>();

  constructor(audio: Audio) {
    this.audio = audio;
  }

  private fileOf(key: string) {
    return Object.keys(this.files).find((file) => key in this.files[file]);
  }

  private fetch(file: string): Promise<Clips | null> {
    let p = this.fetched.get(file);
    if (p) return p;
    p = fromShelf<Clips>('voice', file);
    this.fetched.set(file, p);
    // one that did not arrive may arrive next time
    void p.then((clips) => clips || this.fetched.delete(file));
    return p;
  }

  /** fetch everything ahead, quietly, one file after another; nothing while nobody wants to hear it */
  async warm() {
    if (this.warming) return;
    this.warming = true;
    for (const file of Object.keys(this.files)) {
      if (!this.enabled || this.audio.muted) break;
      await this.fetch(file);
      // somebody is waiting for theirs: that one goes first
      await Promise.all(this.fetched.values());
    }
    this.warming = false;
  }

  has(v: VoiceId, t: string) {
    return this.enabled && !!this.fileOf(voiceKey(v, t));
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
    const file = this.fileOf(key);
    if (!file) return null;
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

    // (asked for now, even if somebody else has to finish first)
    const clips = this.fetch(file);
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
      duration: this.files[file][key] / BITRATE / (o.rate ?? 1),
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
      const data = (await clips)?.[key];
      if (speech.done) return;
      if (!data) return finish();
      void this.decode(key, data).then((buf) => {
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
      });
    };
    if (o.after) o.after.then(start);
    else void start();
    return speech;
  }

  stop(ch?: Channel) {
    for (const [s, c] of [...this.live]) if (!ch || c === ch) s.stop();
  }

  private decode(key: string, data: string): Promise<AudioBuffer | null> {
    let p = this.cache.get(key);
    if (p) return p;
    const bin = atob(data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ctx = this.audio.context!;
    p = new Promise<AudioBuffer | null>((resolve) => {
      // the callback form is the one every browser has
      void ctx.decodeAudioData(bytes.buffer, resolve, () => resolve(null))?.catch?.(() => {});
    });
    this.cache.set(key, p);
    if (this.cache.size > 80) this.cache.delete(this.cache.keys().next().value!);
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
