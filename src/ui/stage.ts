/**
 * The picture behind a story conversation: the place, drawn small and blown up, swaying a little,
 * and in front of it the head of whoever is talking, rocking on a loud band of colour.
 */
import { BODY_H, BODY_W, drawFace, FACE_H, FACE_W, type Mouth, type Who } from './cast.ts';
import { PLACES, type PlaceId, type Room } from './places.ts';
import { Pix } from './pix.ts';

const BAND: Record<Who, [string, string]> = {
  tonda: ['#1f4fd8', '#22b8f0'],
  babka: ['#d81f78', '#ff6ab0'],
  franta: ['#d85a12', '#ffb422'],
  ruda: ['#08856a', '#27d8a0'],
  boss: ['#5a1f9e', '#a83ad8'],
  shop: ['#2c7a34', '#8ac832'],
  priest: ['#38288a', '#7a5ae0'],
  kroupa: ['#8a4a14', '#e0a030'],
};

export class Stage {
  private root = document.getElementById('scene')!;
  private canvas = document.getElementById('s-bg') as HTMLCanvasElement;
  private band = document.getElementById('s-band')!;
  private portrait = document.getElementById('s-face') as HTMLCanvasElement;
  private face = new Pix(FACE_W, FACE_H, this.portrait);
  private view = new Pix(1, 1, this.canvas);
  private back = new Pix(1, 1);
  private fore = new Pix(1, 1);
  private body = new Pix(BODY_W, BODY_H);
  private id: PlaceId | null = null;
  private room: Room = { w: 0, h: 0, base: 0, cx: 0 };
  private built = '';
  private drawn = '';
  private speaker: Who | null = null;
  private t = 0;
  private open: Mouth = 0;
  private hold = 0;
  private blinkAt = 1.5;
  private headW = 0;

  /** the whole screen is ours: no need to draw the town behind */
  get covering() {
    return this.id !== null;
  }

  show(id: PlaceId | null) {
    if (id === this.id) return;
    this.id = id;
    this.root.hidden = !id;
    document.body.classList.toggle('staged', !!id);
    this.built = this.drawn = '';
    this.speaker = null;
    this.open = 0;
    this.t = 0;
    this.blinkAt = 1.5;
  }

  private build() {
    const w = innerWidth, h = innerHeight;
    const key = `${this.id}|${w}x${h}`;
    if (key === this.built) return;
    this.built = key;
    this.drawn = '';
    const s = Math.max(2, Math.round(Math.min(w, h) / 130));
    const wide = Math.ceil(w / s), tall = Math.ceil(h / s);
    this.room = { w: wide, h: tall, base: Math.round(tall * (h > w ? 0.47 : 0.62)), cx: Math.round(wide / 2) };
    for (const p of [this.view, this.back, this.fore]) p.resize(wide, tall);
    const place = PLACES[this.id!];
    this.back.clear();
    place.back(this.back, this.room);
    this.fore.clear();
    place.fore(this.fore, this.room);
    this.canvas.style.width = `${wide * s}px`;
    this.canvas.style.height = `${tall * s}px`;
    // upright the head sits on top of the words; lying down, beside them, so the place stays in view
    const size = h > w ? 0.92 : 0.76;
    this.headW = FACE_W * Math.max(2, Math.min(6, Math.round((Math.min(w, h) * size) / FACE_W) / 2));
    document.body.style.setProperty('--head', `${this.headW}px`);
    this.portrait.style.width = `${this.headW}px`;
    this.portrait.style.height = `${(this.headW * FACE_H) / FACE_W}px`;
  }

  /** level: how loud the voice is right now, 0..1; box: the words under the head */
  update(dt: number, speaker: Who | null, level: number, box: HTMLElement) {
    if (!this.id) return;
    this.build();
    this.t += dt;
    const t = this.t;
    if ((this.hold -= dt) <= 0) {
      const want: Mouth = level > 0.42 ? 2 : level > 0.1 ? 1 : 0;
      if (want !== this.open) {
        this.open = want;
        this.hold = 0.07;
      }
    }

    const place = PLACES[this.id];
    this.view.copy(this.back);
    place.folk(this.view, this.room, t, speaker, this.open, this.body);
    this.view.blit(this.fore, 0, 0);
    place.over(this.view, this.room, t);
    this.view.flush();
    this.canvas.style.transform = `translate(-50%, -50%) rotate(${(Math.sin(t * 0.6) * 0.7).toFixed(2)}deg) scale(${(1.05 + Math.sin(t * 0.37) * 0.012).toFixed(3)})`;

    const head = this.portrait;
    head.hidden = this.band.hidden = !speaker;
    if (!speaker) return;
    const flip = speaker === 'tonda';
    if (speaker !== this.speaker) {
      this.speaker = speaker;
      this.drawn = '';
      this.band.style.setProperty('--a', BAND[speaker][0]);
      this.band.style.setProperty('--b', BAND[speaker][1]);
      // in from their own side
      head.animate?.([{ translate: `${flip ? 60 : -60}px 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 160, easing: 'ease-out' });
    }
    if (t > this.blinkAt + 0.13) this.blinkAt = t + 1.8 + Math.random() * 2.6;
    const blink = t > this.blinkAt;
    const key = `${speaker}${this.open}${blink ? 1 : 0}`;
    if (key !== this.drawn) {
      this.drawn = key;
      drawFace(this.face, speaker, this.open, blink);
    }
    const r = box.getBoundingClientRect();
    const tall = (this.headW * FACE_H) / FACE_W;
    const beside = innerWidth > innerHeight;
    const left = beside
      ? flip ? Math.min(innerWidth - this.headW, r.right + 6) : Math.max(0, r.left - this.headW - 6)
      : flip ? Math.min(innerWidth - this.headW, r.right - this.headW - 2) : Math.max(0, r.left + 2);
    const top = beside ? innerHeight - tall : r.top - tall + 3;
    head.style.left = `${Math.round(left)}px`;
    head.style.top = `${Math.round(top)}px`;
    // the head rocks while the mouth is going
    const talking = level > 0.03;
    const tilt = talking ? Math.sin(t * 7.2) * 4.5 : Math.sin(t * 1.5) * 1.2;
    const lift = talking ? -Math.abs(Math.sin(t * 7.2)) * 4 : 0;
    head.style.transform = `translateY(${lift.toFixed(1)}px) rotate(${tilt.toFixed(2)}deg)${flip ? ' scaleX(-1)' : ''}`;
    // the band runs right across an upright screen, and only behind the head on a wide one
    this.band.style.left = beside ? `${Math.round(left - this.headW * 0.2)}px` : '';
    this.band.style.width = beside ? `${Math.round(this.headW * 1.4)}px` : '';
    this.band.style.top = `${Math.round(top + tall * (beside ? 0.16 : 0.2))}px`;
    this.band.style.height = `${Math.round(tall * (beside ? 0.7 : 0.68))}px`;
  }
}
