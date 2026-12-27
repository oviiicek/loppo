/** the car radio: sung songs lying next to the page, fetched and decoded when their turn comes */
import type { Audio } from './audio.ts';

export interface Song {
  id: string;
  station: number;
  title: string;
  duration: number;
  /** [from, to, words] in seconds */
  lines: [number, number, string][];
}

const LEVEL = 0.55;
/** how far the song steps back: nobody talking, somebody talking, the announcer talking */
const STEP_BACK = [1, 0.5, 0.3];
/** seconds of quiet between two songs, long enough for the news to cut in */
const GAP = 1.6;
/** back in the car this soon, the song carries on where you left it */
const RESUME = 25;

export class Radio {
  private audio: Audio;
  private list: Song[] | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private gain: GainNode | null = null;
  private now: { song: Song; source: AudioBufferSourceNode; since: number } | null = null;
  private loading: Song | null = null;
  private left: { id: string; at: number; when: number } | null = null;
  private turn = [0, 0, 0];
  private next = 0;
  private sample: { song: Song; source: AudioBufferSourceNode | null; since: number } | null = null;
  /** 0 nobody is talking, 1 people are, 2 the radio's own announcer is */
  hush: () => number = () => 0;

  constructor(audio: Audio) {
    this.audio = audio;
  }

  get songs(): Song[] {
    if (this.list) return this.list;
    // the blocks sit at the end of the page and may still be arriving
    const el = document.readyState !== 'loading' ? document.getElementById('radio') : null;
    if (!el) return [];
    try {
      this.list = JSON.parse(el.textContent || '[]');
    } catch {
      this.list = [];
    }
    return this.list!;
  }

  private of(station: number) {
    return this.songs.filter((s) => s.station === station);
  }

  has(station: number) {
    return this.songs.some((s) => s.station === station);
  }

  /** a song is on, or about to be */
  get busy() {
    return !!this.now || !!this.loading;
  }

  /** radio/<id>.js puts the song's audio, in base64, into a shelf on the window */
  private fetch(id: string): Promise<string | null> {
    const take = () => {
      const shelf = (window as { kseftSongs?: Record<string, string> }).kseftSongs;
      const data = shelf?.[id] ?? null;
      if (shelf) delete shelf[id];
      return data;
    };
    return new Promise((resolve) => {
      const tag = document.createElement('script');
      tag.src = `radio/${id}.js`;
      tag.onload = tag.onerror = () => {
        tag.remove();
        resolve(take());
      };
      document.head.appendChild(tag);
    });
  }

  private load(song: Song): Promise<AudioBuffer | null> {
    let p = this.buffers.get(song.id);
    if (p) return p;
    const ctx = this.audio.context!;
    p = this.fetch(song.id).then(
      (data) =>
        new Promise<AudioBuffer | null>((resolve) => {
          if (!data) return resolve(null);
          const bin = atob(data);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          void ctx.decodeAudioData(bytes.buffer, resolve, () => resolve(null))?.catch?.(() => {});
        }),
    );
    this.buffers.set(song.id, p);
    // one that did not arrive may arrive next time
    void p.then((buffer) => {
      if (!buffer && this.buffers.get(song.id) === p) this.buffers.delete(song.id);
    });
    // a decoded song is tens of megabytes: keep two
    if (this.buffers.size > 2) this.buffers.delete(this.buffers.keys().next().value!);
    return p;
  }

  private source(buffer: AudioBuffer, out: AudioNode) {
    const src = this.audio.context!.createBufferSource();
    src.buffer = buffer;
    src.connect(out);
    return src;
  }

  /** every frame of the game: `on` while somebody sits in a car with this station tuned */
  update(station: number, on: boolean) {
    const ctx = this.audio.context;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (this.now && (!on || this.now.song.station !== station)) this.halt();
    if (!on || (this.loading && this.loading.station !== station)) this.loading = null;
    if (!on) return;
    if (!this.gain) {
      this.gain = ctx.createGain();
      this.gain.gain.value = LEVEL;
      this.gain.connect(this.audio.bedIn!);
    }
    const hush = this.hush();
    this.gain.gain.setTargetAtTime(LEVEL * STEP_BACK[hush], t, 0.15);
    if (this.busy || t < this.next || hush === 2) return;
    const songs = this.of(station);
    if (!songs.length) return;
    const song = songs[this.turn[station] % songs.length];
    const at = this.left && this.left.id === song.id && t - this.left.when < RESUME ? this.left.at : 0;
    this.left = null;
    this.start(song, at);
  }

  private start(song: Song, at: number) {
    this.loading = song;
    void this.load(song).then((buffer) => {
      if (this.loading !== song) return;
      this.loading = null;
      if (!buffer) {
        this.turn[song.station]++;
        this.next = this.audio.context!.currentTime + 5;
        return;
      }
      const source = this.source(buffer, this.gain!);
      source.onended = () => {
        if (this.now?.source !== source) return;
        this.now = null;
        this.turn[song.station]++;
        this.next = this.audio.context!.currentTime + GAP;
      };
      source.start(0, at);
      this.now = { song, source, since: this.audio.context!.currentTime - at };
    });
  }

  /** off the air: heard nearly to the end counts as heard */
  private halt() {
    const { song, source, since } = this.now!;
    const t = this.audio.context!.currentTime;
    this.now = null;
    source.onended = null;
    source.stop();
    if (t - since > song.duration * 0.75) this.turn[song.station]++;
    else this.left = { id: song.id, at: Math.max(0, t - since), when: t };
  }

  /** forget what was on: a new game starts every station from its first song */
  rewind() {
    if (this.now) this.halt();
    this.loading = null;
    this.left = null;
    // each station comes on somewhere in its own list, so no two evenings start alike
    this.turn = this.turn.map(() => Math.floor(Math.random() * 60));
    this.next = 0;
  }

  /** what to print under the objective while the song plays */
  caption(): string {
    if (!this.now) return '';
    const { song, since } = this.now;
    const t = this.audio.context!.currentTime - since;
    const i = Radio.lineAt(song, t);
    if (i >= 0) return song.lines[i][2];
    return t < 9 ? song.title : '';
  }

  /** the line being sung at `t`, a moment early so it can be read along; -1 between lines */
  static lineAt(song: Song, t: number) {
    let i = -1;
    for (let k = 0; k < song.lines.length && song.lines[k][0] - 0.3 <= t; k++) i = k;
    return i >= 0 && t < song.lines[i][1] + 1.5 ? i : -1;
  }

  // ---------- the song list in the menu ----------
  play(song: Song) {
    this.stop();
    const sample: Radio['sample'] = (this.sample = { song, source: null, since: 0 });
    void this.load(song).then((buffer) => {
      if (this.sample !== sample) return;
      if (!buffer) return void (this.sample = null);
      const source = this.source(buffer, this.audio.masterIn!);
      source.onended = () => {
        if (this.sample === sample) this.sample = null;
      };
      source.start();
      sample!.source = source;
      sample!.since = this.audio.context!.currentTime;
    });
  }

  stop() {
    const s = this.sample;
    this.sample = null;
    s?.source?.stop();
  }

  /** what the song list is playing, and how far in */
  get playing(): { song: Song; t: number } | null {
    const s = this.sample;
    if (!s) return null;
    return { song: s.song, t: s.source ? this.audio.context!.currentTime - s.since : 0 };
  }
}
