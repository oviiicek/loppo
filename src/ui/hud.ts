/** everything drawn in HTML over the town */
import type { Speech } from '../audio/voice.ts';
import { clamp } from '../core/math.ts';
import { clean, ME } from '../game/dialogue.ts';
import type { Bubble } from '../game/fx.ts';
import type { Game } from '../game/game.ts';
import type { Who } from './cast.ts';
import type { Input } from './input.ts';
import type { TownMap } from './map.ts';
import { Stage } from './stage.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** something on the screen: its bottom middle and its size */
interface Spot { x: number; y: number; w: number; h: number }
/** a bubble: its speaker's head (ax, ay), where it would hang alone (hx, hy), and how far from there it is now (dx, dy) on its way to (x, y) */
interface Words extends Spot { b: Bubble; el: HTMLElement; ax: number; ay: number; hx: number; hy: number; dx: number; dy: number }

/** what words must not end up under: the bars along the top, and what lies over the middle of the town for a while */
const BARS = ['stats', 'pause', 'radar', 'top'];
const SHEETS = ['banner', 'toasts', 'talk', 'btn-talk'];
/** on a phone on its side the radio talks out of its corner; in a car the words had better not hang over what is around the wheel either */
const ASIDE = ['ticker', 'lyric'], WHEEL = ['weapons', 'btn-radio', 'btn-horn', 'btn-hand', 'btn-fart'];
/** pixels between two bubbles, and between a bubble and the edge of the screen */
const GAP = 4, EDGE = 6;
/** nobody can read more people than this at once */
const READABLE = 3;
/** words make way by no more pixels than this: they would only fly over somebody else's */
const HOP = 250;
/** how bad it is to hang over the road ahead of his car, or over a button: he would rather have the words so many pixels away */
const POOR = 300;

const spots = (ids: string[]): Spot[] =>
  ids.map((id) => $(id).getBoundingClientRect()).filter((r) => r.height > 0).map((r) => ({ x: r.x + r.width / 2, y: r.bottom, w: r.width, h: r.height }));
const clash = (a: Spot, b: Spot) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + GAP - 0.1 && a.y > b.y - b.h - GAP + 0.1 && a.y - a.h < b.y + GAP - 0.1;

export class Hud {
  private g: Game;
  private input: Input;
  private map: TownMap;
  private cache = new Map<string, string>();
  private radar = $<HTMLCanvasElement>('radar');
  private radarCtx: CanvasRenderingContext2D;
  private radarTimer = 0;
  private bubbles = new Map<number, Words>();
  private bars: Spot[] = [];
  private sheets: Spot[] = [];
  private wheel: Spot[] = [];
  private glance = 0;
  /** the window and the seat the bubbles were measured in */
  private fit = '';
  private toastKey = '';
  private typed = 0;
  private lineKey = '';
  private said: Speech | null = null;
  private lingered = 0;
  private stage = new Stage();
  private chatter = 0;

  constructor(g: Game, input: Input, map: TownMap) {
    this.g = g;
    this.input = input;
    this.map = map;
    this.radar.width = this.radar.height = 220;
    this.radarCtx = this.radar.getContext('2d')!;
    // with a picture behind the words, a tap anywhere moves them on
    for (const id of ['dialog', 'scene'])
      $(id).addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.tapDialog();
      });
  }

  /** the town is hidden behind a story picture */
  get covered() {
    return this.stage.covering;
  }

  /** first tap finishes the line, the next one moves on */
  tapDialog() {
    const d = this.g.dialog;
    if (!d) return;
    const text = clean(d.lines[d.i].text);
    if (this.typed < text.length) this.typed = text.length;
    else this.g.advanceDialog();
  }

  private set(id: string, value: string, apply: (el: HTMLElement, v: string) => void = (el, v) => (el.textContent = v)) {
    if (this.cache.get(id) === value) return;
    this.cache.set(id, value);
    apply($(id), value);
  }
  private show(id: string, on: boolean) {
    const key = `show:${id}`, value = on ? '1' : '';
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    $(id).hidden = !on;
  }

  reset() {
    this.cache.clear();
    for (const { el } of this.bubbles.values()) el.remove();
    this.bubbles.clear();
    this.lineKey = '';
    this.toastKey = '-';
    this.stage.show(null);
  }

  update(dt: number) {
    const g = this.g;
    const p = g.player;
    this.set('money', `${p.money.toLocaleString('cs-CZ')} Kč`);
    this.set('hpbar', String(Math.round(p.health)), (el, v) => {
      el.style.width = `${v}%`;
      el.classList.toggle('low', Number(v) < 30);
    });
    this.set('vestbar', String(Math.ceil(p.armor)), (el, v) => {
      el.style.width = `${v}%`;
      $('vest').hidden = v === '0';
    });
    this.set('breathbar', `${Math.round(p.stamina * 100)}${p.winded ? 'w' : ''}`, (el) => {
      el.style.width = `${Math.round(p.stamina * 100)}%`;
      $('breath').hidden = p.stamina > 0.999;
      $('breath').classList.toggle('out', p.winded);
      $('btn-run').classList.toggle('dim', p.winded);
    });
    const stars = g.wanted.stars;
    this.set('stars', `${stars}${g.wanted.evading ? 'e' : ''}`, (el) => {
      el.querySelectorAll('i').forEach((s, i) => s.classList.toggle('lit', i < stars));
      el.classList.toggle('evading', g.wanted.evading);
      el.hidden = stars === 0;
    });
    const h = Math.floor(g.clock / 60), m = Math.floor(g.clock % 60);
    this.set('clock', `${h}:${String(m).padStart(2, '0')}`);

    const car = p.vehicle;
    this.set('mode', car ? 'car' : 'foot', (_el, v) => {
      $('controls').dataset.mode = v;
      $('hud').classList.toggle('driving', v === 'car');
    });
    const near = !car && p.nearCar();
    this.set('enterLabel', car ? 'VEN' : 'NASTOUPIT');
    this.set('enterReady', car || near ? '1' : '', () => $('btn-enter').classList.toggle('dim', !car && !near));
    const siren = car && (car.type === 'policie' || car.type === 'sanitka' || car.type === 'hasici');
    this.set('hornLabel', siren ? 'MAJÁK' : 'KLAKSON', (el, v) => {
      el.textContent = v;
      $('btn-horn').classList.toggle('siren', !!siren);
    });
    this.set('enterOut', car ? '1' : '', () => $('btn-enter').classList.toggle('out', !!car));
    this.show('btn-fart', g.gas.charges > 0);
    this.set('fartCount', String(g.gas.charges));

    // objective, distance, timer
    const ms = g.missions;
    let objective = ms.objective;
    let target = ms.target;
    let offer = false;
    if (!ms.active && !objective && ms.next) {
      objective = `${ms.next.who} má práci`;
      target = g.city.places[ms.next.giver];
      offer = true;
    }
    // a round at the mole patch is the only thing that counts while it lasts
    const round = g.moles.caption;
    if (round) {
      objective = round;
      target = null;
      offer = false;
    }
    this.set('moles', g.moles.busy ? '1' : '', () => $('hud').classList.toggle('moles', g.moles.busy));
    this.set('offer', offer ? '1' : '', () => {
      $('objective').classList.toggle('offer', offer);
      $('arrow').classList.toggle('offer', offer);
    });
    this.show('objective', !!objective && !g.dialog);
    this.set('obj-text', objective);
    this.set('obj-dist', target ? `${Math.max(0, Math.round(Math.hypot(target.x - p.x, target.z - p.z)))} m` : '');
    const t = ms.timer;
    const status = [t !== null ? `⏱ ${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}` : '', ms.status?.() ?? ''].filter(Boolean).join('   ');
    this.show('status', !!status && !g.dialog);
    this.set('timed', status ? '1' : '', () => $('hud').classList.toggle('timed', !!status));
    this.set('status', status, (el, v) => {
      el.textContent = v;
      el.classList.toggle('hurry', t !== null && t < 15);
    });

    // arrow around the player pointing at the target
    this.pointer(target);

    this.show('ticker', !!g.ticker && !g.dialog && !g.moles.busy);
    if (g.ticker) this.set('ticker-text', g.ticker.text);

    const lyric = g.audio.radio.caption();
    this.show('lyric', !!lyric && !g.dialog && !g.over);
    if (lyric) this.set('lyric-text', lyric);

    this.show('toasts', !g.dialog);
    const key = g.toasts.map((x) => x.text).join('|');
    if (key !== this.toastKey) {
      this.toastKey = key;
      const box = $('toasts');
      box.textContent = '';
      for (const toast of g.toasts) {
        const el = document.createElement('div');
        el.className = `toast ${toast.kind}`;
        el.textContent = toast.text;
        box.appendChild(el);
      }
    }

    const b = g.banner;
    this.set('banner', b ? `${b.kind}|${b.title}|${b.sub}` : '', (el, v) => {
      el.hidden = !v;
      $('hud').classList.toggle('titled', !!v);
      if (!b) return;
      el.className = b.kind;
      $('banner-title').textContent = b.title;
      $('banner-sub').textContent = b.sub;
    });

    const o = g.over;
    this.set('over', o ? o.kind : '', (el, v) => {
      el.hidden = !v;
      if (!o) return;
      el.className = o.kind;
      $('over-title').textContent = o.kind === 'police' ? 'SEBRALI TĚ' : 'SKONČIL JSI V ŠPITÁLE';
      $('over-line').textContent = o.line;
    });

    this.dialogue(dt);
    this.show('bubbles', !g.dialog && !g.over);
    $('controls').classList.toggle('quiet', !!g.dialog || !!g.over);
    this.speech(dt);

    this.radarTimer -= dt;
    if (this.radarTimer <= 0) {
      this.radarTimer = 0.066;
      this.map.radar(this.radarCtx, this.radar.width);
    }
  }

  private pointer(target: { x: number; z: number } | null) {
    const g = this.g;
    const el = $('arrow');
    if (!target || g.dialog || g.over) {
      el.style.opacity = '0';
      return;
    }
    const d = Math.hypot(target.x - g.player.x, target.z - g.player.z);
    if (d < 9) {
      el.style.opacity = '0';
      return;
    }
    const at = g.renderer.toScreen(g.player.x, 1, g.player.z);
    const a = Math.atan2(target.z - g.player.z, target.x - g.player.x);
    const r = Math.min(innerWidth, innerHeight) * 0.17 + 16;
    el.style.opacity = '1';
    el.style.transform = `translate(${at.x + Math.cos(a) * r}px, ${at.y + Math.sin(a) * r}px) rotate(${a}rad)`;
  }

  private dialogue(dt: number) {
    const d = this.g.dialog;
    this.show('dialog', !!d);
    this.stage.show(d?.scene ?? null);
    if (!d) {
      this.lineKey = '';
      return;
    }
    const line = d.lines[d.i];
    const text = clean(line.text);
    const key = `${d.i}|${line.who}|${line.text}`;
    // let the announcer finish the title before anybody answers
    const waiting = !!this.g.narration && !this.g.narration.done;
    if (key !== this.lineKey) {
      this.lineKey = key;
      this.typed = 0;
      this.lingered = 0;
      this.said = this.g.voices.say(line.voice, line.text, { ch: 'talk', rate: line.rate, fx: line.voice === 'priest' ? 'church' : 'street', after: waiting ? this.g.narration : undefined, patience: Infinity });
      $('who').textContent = line.who;
      $('dialog').classList.toggle('me', line.who === ME);
      $('dialog').dataset.who = line.voice;
      this.set('line', '');
    }
    // the recording did not come: go on as if there was none
    if (this.said?.done && !this.said.heard) this.said = null;
    if (d.scene) {
      // the mouth follows the voice; without one, or while it is still on its way, it flaps as the words are typed
      this.chatter += dt;
      const voiced = !!this.said && (this.said.heard || this.typed < 6);
      const level = voiced ? this.said!.level() : this.typed < text.length ? 0.15 + 0.6 * Math.abs(Math.sin(this.chatter * 11)) : 0;
      this.stage.update(dt, line.voice as Who, level, $('dialog'));
    }
    if (this.said && waiting) return;
    if (this.typed < text.length) {
      const before = Math.floor(this.typed);
      // with a voice the letters keep pace with it
      const speed = this.said ? Math.max(16, text.length / Math.max(0.6, this.said.duration - 0.2)) : 55;
      this.typed = Math.min(text.length, this.typed + dt * speed);
      if (!this.said && Math.floor(this.typed / 3) !== Math.floor(before / 3)) this.g.audio.talk();
    } else if (this.said?.done && (this.lingered += dt) > 0.7) this.g.advanceDialog();
    this.set('line', text.slice(0, Math.floor(this.typed)));
  }

  /**
   * Words over people's heads: the last to speak has them right there, older ones make way.
   * Everything is looked at before anything is written, or the page would be laid out over and over.
   */
  private speech(dt: number) {
    const g = this.g, patch = this.patch();
    // (hidden just now, and what is hidden has no size to measure)
    if (g.dialog || g.over) return;
    const talk: Words[] = [], fresh = new Set<Words>(), flat: Spot[] = [];
    for (const b of g.fx.bubbles) {
      const at = b.follow();
      const s = at && b.life > 0 && g.renderer.toScreen(at.x, at.y, at.z);
      if (!s || !s.visible) continue;
      let words = this.bubbles.get(b.id);
      if (!words) {
        const el = document.createElement('div');
        el.className = `bubble ${b.kind}`;
        el.textContent = b.text;
        words = { b, el, x: 0, y: 0, w: 0, h: 0, ax: 0, ay: 0, hx: 0, hy: 0, dx: 0, dy: 0 };
        this.bubbles.set(b.id, words);
        fresh.add(words);
      }
      words.ax = s.x;
      words.ay = s.y;
      talk.push(words);
      // (a mouth this low is that of somebody on the ground)
      if (at.y < 1.5) flat.push(this.lying(at));
    }
    if (!talk.length && !this.bubbles.size) return;
    for (const { el } of fresh) $('bubbles').appendChild(el);
    const wide = innerWidth > innerHeight, wheel = wide && !!g.player.vehicle;
    // getting in or out, turning the phone or a round at the moles changes how wide words may be: all that hang are as good as new
    const fit = `${innerWidth} ${innerHeight} ${wheel} ${g.moles.busy}`;
    if (fit !== this.fit) {
      this.fit = fit;
      for (const words of talk) {
        words.el.style.width = '';
        words.dx = words.dy = 0;
        fresh.add(words);
      }
    }
    // to a driver every bit of the road counts: no wider than the longest line (and the padding and the border)
    const narrow = [...fresh].filter((words) => wheel && words.b.spoken).map((words) => {
      const line = document.createRange();
      line.selectNodeContents(words.el);
      return [words.el, Math.ceil(line.getBoundingClientRect().width) + 21] as const;
    });
    for (const [el, width] of narrow) el.style.width = `${width}px`;
    for (const words of fresh) {
      words.w = words.el.offsetWidth;
      words.h = words.el.offsetHeight;
    }
    if (fresh.size || (this.glance -= dt) <= 0) {
      this.glance = 0.2;
      this.bars = spots(wheel ? BARS : [...BARS, 'weapons']);
      this.sheets = spots(wide ? [...SHEETS, ...ASIDE] : SHEETS);
      this.wheel = spots(wheel ? WHEEL : []);
    }

    // the newest looks for a place first; money and knocks take what is left
    talk.sort((p, q) => Number(q.b.spoken) - Number(p.b.spoken) || q.b.id - p.b.id);
    const feet = g.renderer.toScreen(g.player.x, 0, g.player.z);
    const hero = { x: feet.x, y: feet.y, w: 24, h: 30 };
    // in a car words end up under it as well, and there lies the one he has just thrown out
    const [car, road] = this.ride(), fixed = [...car, ...(car[0] ? flat : []), ...this.sheets], poor = [...road, ...this.wheel];
    const live = new Set<Words>();
    for (const words of talk) {
      const toll = this.settle(words, [...fixed, ...(words.b.spoken ? patch : []), ...live], poor, car[0] ? null : hero);
      // the newest always stays; the others go for good when they are too many, have no place, or are too nearly over to be worth a move
      const stays = !live.size || (toll < Infinity && words.b.life > Math.min(1, toll / 250) && (!words.b.spoken || live.size < READABLE));
      if (stays) live.add(words);
      else words.b.life = 0;
    }
    // a column too tall for the room above comes down as a whole, so it still reads from the top, but never off the screen
    const hung = [...fixed], bottom = innerHeight - EDGE, [newest] = live;
    const drop = (words: Words) => {
      words.b.life = 0;
      live.delete(words);
    };
    for (const words of [...live].sort((p, q) => p.y - q.y)) {
      const own = Math.max(words.y, this.ceiling(words.x, words.w) + words.h);
      words.y = own;
      for (let o; (o = [...(words.b.spoken ? patch : []), ...hung].find((s) => clash(words, s))); ) words.y = o.y + GAP + words.h;
      if (words.y > bottom) {
        if (words !== newest) {
          drop(words);
          continue;
        }
        // the newest stays where it hung, partly under a sheet if need be, and older words there go
        words.y = Math.min(own, bottom);
        for (let i = hung.length - 1; i >= fixed.length; i--) if (clash(words, hung[i])) drop(hung.splice(i, 1)[0] as Words);
      }
      hung.push(words);
    }

    for (const [id, words] of this.bubbles) {
      const { el, x, y, w, h, hx, hy, dx, dy } = words;
      if (!live.has(words)) {
        el.remove();
        this.bubbles.delete(id);
        continue;
      }
      // out of the way at once, back again without a hurry
      const tx = x - hx, ty = y - hy;
      const back = tx * dx >= 0 && ty * dy >= 0 && Math.abs(tx) <= Math.abs(dx) && Math.abs(ty) <= Math.abs(dy);
      const k = fresh.has(words) ? 1 : 1 - Math.exp(-(back ? 5 : 25) * dt);
      words.dx += (tx - dx) * k;
      words.dy += (ty - dy) * k;
      // (not even on the way may they sweep over his car)
      if (car.some((o) => clash({ x: hx + words.dx, y: hy + words.dy, w, h }, o))) [words.dx, words.dy] = [tx, ty];
      const mid = hx + words.dx;
      el.style.transform = `translate(${mid - w / 2}px, ${Math.max(hy + words.dy - h, this.ceiling(mid, w))}px)`;
    }
  }

  /** the holes the moles look out of: nobody's words may hang over them (crowns may, they float up from there) */
  private patch(): Spot[] {
    const { moles, city, renderer: r } = this.g;
    if (!moles.busy) return [];
    const { x0, z0, x1, z1 } = city.moles.bed;
    const a = r.toScreen(x0, 0, z1), b = r.toScreen(x1, 0, z1), top = r.toScreen(x0, 1.5, z0).y;
    return [{ x: (a.x + b.x) / 2, y: a.y, w: b.x - a.x, h: a.y - top }];
  }

  /** on a phone on its side: his car as it is seen, and the lane ahead of it up to the edge. Nobody's words ever hang over the one, and seldom over the other */
  private ride(): [Spot[], Spot[]] {
    const { player: { vehicle: v }, renderer } = this.g;
    if (!v || innerWidth <= innerHeight) return [[], []];
    // (vans and lorries are twice as tall)
    const c = Math.cos(v.a), s = Math.sin(v.a), l = v.spec.len / 2, w = v.spec.wid / 2 + 0.2, top = v.spec.wid > 2 ? 3 : 1.6;
    const at = [-l, l].flatMap((i) => [-w, w].flatMap((j) => [0, top].map((y) => renderer.toScreen(v.x + c * i - s * j, y, v.z + s * i + c * j))));
    const xs = at.map((q) => q.x), ys = at.map((q) => q.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const car = { x: (x0 + x1) / 2, y: y1, w: x1 - x0, h: y1 - y0 };
    if (v.speed < 3) return [[car], []];
    const far = innerWidth, [i, j] = Math.abs(v.vx) > Math.abs(v.vz) ? [Math.sign(v.vx), 0] : [0, Math.sign(v.vz)];
    return [[car], [{ x: car.x + (i * far) / 2, y: car.y + Math.max(0, j) * far, w: car.w + Math.abs(i) * far, h: car.h + Math.abs(j) * far }]];
  }

  /** somebody lying there, from head to toe */
  private lying(at: { x: number; z: number }): Spot {
    const r = this.g.renderer, a = r.toScreen(at.x - 1.3, 0, at.z + 1.1), b = r.toScreen(at.x + 1.3, 0, at.z - 1.1);
    return { x: (a.x + b.x) / 2, y: a.y, w: b.x - a.x, h: a.y - b.y };
  }

  /** how high words this wide may go. It slopes up past the end of a bar, so that nothing jumps when somebody walks by */
  private ceiling(x: number, w: number) {
    return Math.max(EDGE, ...this.bars.map((b) => b.y + GAP - Math.max(0, Math.abs(x - b.x) - (b.w + w) / 2)));
  }

  /**
   * The best free place for words: over the head, else above whoever is there, so that it all reads from the top.
   * With no room above: beside them on a wide screen, through the ceiling on a tall one. What is taken stays free, a poor
   * place will do when there is no better one. Returns how bad a place it is, Infinity when there is none.
   */
  private settle(words: Words, taken: Spot[], poor: Spot[], hero: Spot | null): number {
    const { w, h, ax, ay, dx, dy } = words;
    const left = EDGE + w / 2, right = innerWidth - left, bottom = innerHeight - EDGE, tall = innerHeight > innerWidth;
    const hang = (top: number) => Math.min(Math.max(ay, top + h), bottom);
    const hx = (words.x = words.hx = clamp(ax, left, right));
    const hy = (words.y = words.hy = hang(this.ceiling(hx, w)));
    const all = [...taken, ...poor];
    if (!all.some((o) => clash(words, o))) return 0;
    let least = Infinity, toll = Infinity;
    const ys = all.flatMap((o) => [o.y - o.h - GAP, o.y + GAP + h]);
    for (const x of [hx, ...all.flatMap((o) => [o.x - (o.w + w) / 2 - GAP, o.x + (o.w + w) / 2 + GAP])]) {
      if (x < left || x > right) continue;
      const top = this.ceiling(x, w);
      for (const y of [hang(top), ...ys]) {
        const over = Math.max(0, top + h - y), hop = Math.abs(x - hx - dx) + Math.abs(y - hy - dy);
        if ((over && !tall) || y > bottom || hop > HOP) continue;
        const at = { x, y, w, h };
        // up is good, aside is worse, down is bad: that is where the people are, and the hero (unless he sits in a car, that one is taken)
        const down = !hero ? 3 : !tall && clash(at, hero) ? 50 : 20;
        let bad = Math.abs(x - hx) * 1.5 + (y < hy ? hy - y : (y - hy) * down) + Math.min(over * 5, 200);
        if (bad + hop >= least || taken.some((o) => clash(at, o))) continue;
        for (const o of poor) if (clash(at, o)) bad += POOR;
        // the way there counts as well, or two places nearly as good would take turns
        if (bad + hop < least) [least, toll, words.x, words.y] = [bad + hop, bad, x, y];
      }
    }
    return toll;
  }
}
