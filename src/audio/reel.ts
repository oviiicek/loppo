/**
 * A song ready to sound. Decoded whole it takes 38 MB, and the game stands still for a few frames while the browser puts
 * them in place. So it can also be done in pieces, each made ready while the one before it plays.
 *
 * The cuts lie between the frames of the mp3, so far apart that a piece is a whole number of samples at the rate of the
 * phone. A frame leans on those before it, so every piece begins with a run-up that is not heard. Played one right after
 * another they give what the whole would, to the last sample.
 */
import { decode } from './shelf.ts';

/** samples in a frame of mp3 */
const FRAME = 1152;
/** frames after which the decoder is sure to have got going */
const RUN_UP = 8;
/** seconds from saying when a sound begins to its beginning, enough for any phone to do it exactly then */
const LEAD = 0.1;
/** what the header of a frame says: thousands of bits per second, and samples per second */
const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const HZ = [44100, 48000, 32000, 0];

/** a stretch of the song: how many samples of the buffer to skip and how many to play */
interface Piece { buffer: AudioBuffer; skip: number; length: number }

/** a song being played, much like the source node of a single buffer */
export interface Playing {
  /** called when it is over, whether it was heard to the end or stopped */
  onended: (() => void) | null;
  /** says at what time of the audio context the very beginning of the song is, or would have been */
  start(out: AudioNode): number;
  stop(): void;
}

/**
 * Gives back the memory of a piece that has been heard. The browser would too, but it sees only a small object and is in
 * no hurry: after ten minutes on the road 200 MB lay about. So the sound is sent off to nowhere, and that is gone at once.
 */
function discard(source: AudioBufferSourceNode) {
  const buffer = source.buffer!;
  source.buffer = null;
  const { port1, port2 } = new MessageChannel();
  port2.close();
  port1.postMessage(null, Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).buffer as ArrayBuffer));
  port1.close();
}

export class Reel {
  private ctx: BaseAudioContext;
  private mp3: ArrayBuffer;
  /** where in the mp3 each frame begins, and then where the last one ends */
  private frames: number[] = [];
  private hz = 0;
  /** frames in a piece and in the run-up to it */
  private size = 0;
  private runUp = RUN_UP;
  private count = 1;
  /** samples in a piece, as the phone plays them */
  private long = 1e9;
  private whole: Promise<AudioBuffer | null> | null = null;

  /** `seconds`: how much to decode at a time, roughly */
  constructor(ctx: BaseAudioContext, mp3: ArrayBuffer, seconds: number) {
    this.ctx = ctx;
    this.mp3 = mp3;
    if (seconds === Infinity) return;
    this.findFrames();
    // (anything but the usual kind of mp3 is left in one piece)
    if (!this.hz || this.frames[this.frames.length - 1] < mp3.byteLength * 0.99) return;
    while ((this.runUp * FRAME * ctx.sampleRate) % this.hz && this.runUp < 200) this.runUp++;
    this.size = Math.ceil((seconds * this.hz) / FRAME / this.runUp) * this.runUp;
    this.long = this.samples(this.size);
    this.count = Math.ceil((this.frames.length - 1) / this.size);
  }

  /** steps from one frame of MPEG 1, layer III to the next */
  private findFrames() {
    const b = new Uint8Array(this.mp3);
    // the title and such come first
    let i = b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33 ? 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) : 0;
    while (b[i] === 0xff && (b[i + 1] & 0xfe) === 0xfa) {
      const kbps = KBPS[b[i + 2] >> 4], hz = HZ[(b[i + 2] >> 2) & 3];
      if (!kbps || !hz) break;
      this.hz = hz;
      this.frames.push(i);
      i += Math.floor((kbps * 125 * FRAME) / hz) + ((b[i + 2] >> 1) & 1);
    }
    this.frames.push(i);
    // the encoder's own frame has no sound in it, but the decoder would cut the beginning by what it says
    if (/Info|Xing/.test(String.fromCharCode(...b.subarray(this.frames[0], this.frames[0] + 64)))) this.frames.shift();
  }

  private samples(frames: number) {
    return Math.round((frames * FRAME * this.ctx.sampleRate) / this.hz);
  }

  private async piece(k: number): Promise<Piece | null> {
    if (this.count === 1) {
      const buffer = await (this.whole ??= decode(this.ctx, this.mp3));
      return buffer && { buffer, skip: 0, length: buffer.length };
    }
    const last = this.frames.length - 1;
    const from = k * this.size, to = Math.min(last, from + this.size);
    // (and a little more at the end, where the change to the rate of the phone would fade it out)
    const a = Math.max(0, from - this.runUp), b = Math.min(last, to + 2);
    const buffer = await decode(this.ctx, this.mp3.slice(this.frames[a], this.frames[b]));
    return buffer && { buffer, skip: this.samples(from - a), length: this.samples(to - from) };
  }

  /** ready to sound from `at` seconds on; null when it cannot be decoded */
  async from(at: number): Promise<Playing | null> {
    const { ctx, long, count } = this;
    const begin = Math.round(at * ctx.sampleRate), k0 = Math.floor(begin / long);
    let first = await this.piece(k0);
    if (!first) return null;
    const live = new Set<AudioBufferSourceNode>();
    let zero = 0, stopped = false;
    let out: AudioNode;

    const lay = (k: number, { buffer, skip, length }: Piece) => {
      // one that comes too late carries on where it should be by now
      const place = zero + k * long, soon = Math.ceil((ctx.currentTime + LEAD / 2) * ctx.sampleRate);
      const cut = Math.min(length, Math.max(0, begin - k * long, soon - place));
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      source.onended = () => {
        live.delete(source);
        if (stopped ? !live.size : k === count - 1) playing.onended?.();
        else if (!stopped) void follow(k + 2);
        if (count > 1) discard(source);
      };
      live.add(source);
      source.start((place + cut) / ctx.sampleRate, (skip + cut) / ctx.sampleRate, (length - cut) / ctx.sampleRate);
    };
    const follow = async (k: number) => {
      if (k >= count) return;
      const piece = await this.piece(k);
      if (stopped) return;
      if (piece) lay(k, piece);
      else playing.stop();
    };

    const playing: Playing = {
      onended: null,
      start: (to) => {
        out = to;
        zero = Math.ceil((ctx.currentTime + LEAD) * ctx.sampleRate) - begin;
        lay(k0, first!);
        first = null;
        void follow(k0 + 1);
        return zero / ctx.sampleRate;
      },
      stop: () => {
        stopped = true;
        for (const source of live) source.stop();
        if (!live.size) playing.onended?.();
      },
    };
    return playing;
  }
}
