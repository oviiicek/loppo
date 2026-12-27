/** the radio's songs, for playing from the menu with the words to read along */
import type { Audio } from '../audio/audio.ts';
import { STATIONS } from '../audio/audio.ts';
import { Radio, type Song } from '../audio/radio.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class Jukebox {
  shown = false;
  private audio: Audio;
  private closed: () => void;
  private built = false;
  private words: Song | null = null;
  private line = -2;
  private lit = '';

  constructor(audio: Audio, closed: () => void) {
    this.audio = audio;
    this.closed = closed;
    $('songs-close').addEventListener('click', () => this.close());
  }

  open() {
    this.build();
    this.audio.start();
    this.audio.resume();
    this.audio.solo(true);
    this.shown = true;
    $('songs').hidden = false;
    $('song-mute').hidden = !this.audio.muted;
    this.show(this.words ?? this.audio.radio.songs[0] ?? null);
  }

  close() {
    if (!this.shown) return;
    this.shown = false;
    this.audio.radio.stop();
    this.audio.solo(false);
    $('songs').hidden = true;
    this.update();
    this.closed();
  }

  private build() {
    if (this.built) return;
    this.built = true;
    const list = $('song-list');
    let station = -1;
    for (const song of [...this.audio.radio.songs].sort((a, c) => a.station - c.station)) {
      if (song.station !== station) {
        station = song.station;
        list.appendChild(Object.assign(document.createElement('h3'), { textContent: STATIONS[station] }));
      }
      const b = document.createElement('button');
      b.className = 'song';
      b.dataset.song = song.id;
      b.innerHTML = '<i>▶</i><span><b></b></span>';
      b.querySelector('b')!.textContent = song.title;
      b.addEventListener('click', () => {
        if (this.audio.radio.playing?.song === song) this.audio.radio.stop();
        else {
          this.audio.resume();
          this.audio.radio.play(song);
          this.show(song);
        }
      });
      list.appendChild(b);
    }
  }

  private show(song: Song | null) {
    this.words = song;
    this.line = -2;
    const box = $('song-lyrics');
    box.replaceChildren(...(song?.lines ?? []).map((l) => Object.assign(document.createElement('p'), { textContent: l[2] })));
    box.scrollTop = 0;
  }

  /** every frame: mark what is playing and the line being sung */
  update() {
    const playing = this.audio.radio.playing;
    const id = playing?.song.id ?? '';
    if (id !== this.lit) {
      this.lit = id;
      for (const b of $('song-list').querySelectorAll<HTMLElement>('.song')) {
        const on = b.dataset.song === id;
        b.classList.toggle('on', on);
        b.querySelector('i')!.textContent = on ? '■' : '▶';
      }
    }
    if (!this.shown) return;
    const i = playing && playing.song === this.words ? Radio.lineAt(playing.song, playing.t) : -1;
    if (i === this.line) return;
    this.line = i;
    const box = $('song-lyrics');
    Array.from(box.children).forEach((p, k) => p.classList.toggle('now', k === i));
    const now = box.children[i] as HTMLElement | undefined;
    if (now) box.scrollTo({ top: now.offsetTop - box.offsetTop - box.clientHeight / 3, behavior: 'smooth' });
  }
}
