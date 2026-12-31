/**
 * Where the recordings lie, and in what shape. Nobody else has to know: whoever wants one gets the mp3, or null.
 *
 * In the Android app each is a file of its own, and the app hands it over at the address the page carries. It is read
 * when it is to be heard, and nothing is fetched ahead.
 *
 * On the web they are little scripts next to the page with the mp3 inside as text. A script tag loads from anywhere the
 * page can sit, a plain folder on disk too, where fetch() may not. And as some hosts take few files, many lines share one.
 */
type Folder = 'voice' | 'radio';
/** what one script of lines brings: mp3 in base64 by the name of the clip */
type Clips = Record<string, string>;

/** where on the window the scripts put what they bring */
const BROUGHT = { voice: 'kseftVoices', radio: 'kseftSongs' } as const;
/** seconds. A phone reads a whole song in a small part of that, so what is not here by then is not coming */
const LOST = 5;

/** takes what the little script <folder>/<name>.js brings; null when it did not come */
function script<T>(folder: Folder, name: string): Promise<T | null> {
  return new Promise((resolve) => {
    const tag = document.createElement('script');
    tag.src = `${folder}/${name}.js`;
    tag.onload = tag.onerror = () => {
      tag.remove();
      const all = (window as unknown as Record<string, Record<string, T> | undefined>)[BROUGHT[folder]];
      const data = all?.[name] ?? null;
      if (all) delete all[name];
      resolve(data);
    };
    document.head.appendChild(tag);
  });
}

function toBytes(base64: string): ArrayBuffer {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function read(url: string): Promise<ArrayBuffer | null> {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), LOST * 1000);
  try {
    const answer = await fetch(url, { signal: late.signal });
    return answer.ok ? await answer.arrayBuffer() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

class Shelf {
  /** where the app has its files; undefined on the web */
  private app: string | undefined;
  /** every recorded line and its size in bytes, by the script it is in; the scripts in the order the player will want them */
  private lines: Record<string, Record<string, number>>;
  private fetched = new Map<string, Promise<Clips | null>>();
  private warming = false;

  constructor() {
    const list = document.getElementById('voices');
    this.app = list?.dataset.files;
    this.lines = JSON.parse(list?.textContent || '{}');
  }

  /**
   * How many lines and songs to hold on to, and how many seconds of a song to decode at a time. Decoded sound is big, a
   * second of speech 190 KB and a song 38 MB, and in the app it can be read again in a few milliseconds.
   */
  get keep() {
    return this.app ? { lines: 8, songs: 1, seconds: 10 } : { lines: 80, songs: 2, seconds: Infinity };
  }

  private scriptOf(line: string) {
    return Object.keys(this.lines).find((name) => line in this.lines[name]);
  }

  /** bytes of a recorded line, which tells how long it is; 0 when there is no recording */
  size(line: string): number {
    const name = this.scriptOf(line);
    return name ? this.lines[name][line] : 0;
  }

  /** the mp3 of a line or a song; null when it did not come, and then it may come next time */
  async take(folder: Folder, id: string): Promise<ArrayBuffer | null> {
    if (this.app) return read(`${this.app}${folder}/${id}.mp3`);
    const name = this.scriptOf(id);
    const text = folder === 'radio' ? await script<string>(folder, id) : name && (await this.clips(name))?.[id];
    return text ? toBytes(text) : null;
  }

  private clips(name: string): Promise<Clips | null> {
    let p = this.fetched.get(name);
    if (p) return p;
    p = script<Clips>('voice', name);
    this.fetched.set(name, p);
    // one that did not arrive may arrive next time
    void p.then((clips) => clips || this.fetched.delete(name));
    return p;
  }

  /** on the web the lines are fetched ahead, quietly, one script after another and only while somebody `wants` to hear them */
  async warm(wants: () => boolean) {
    if (this.app || this.warming) return;
    this.warming = true;
    for (const name of Object.keys(this.lines)) {
      if (!wants()) break;
      await this.clips(name);
      // somebody is waiting for theirs: that one goes first
      await Promise.all(this.fetched.values());
    }
    this.warming = false;
  }
}

export const shelf = new Shelf();

/** an mp3 made ready to be played, null when it is broken */
export function decode(ctx: BaseAudioContext, mp3: ArrayBuffer): Promise<AudioBuffer | null> {
  return new Promise((resolve) => {
    // the callback form is the one every browser has
    void ctx.decodeAudioData(mp3, resolve, () => resolve(null))?.catch?.(() => {});
  });
}
