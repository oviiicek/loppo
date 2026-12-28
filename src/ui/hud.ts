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
const BARS = ['stats', 'weapons', 'pause', 'radar', 'top'];
const SHEETS = ['banner', 'toasts', 'talk', 'btn-talk'];
/** pixels between two bubbles, and between a bubble and the edge of the screen */
const GAP = 4, EDGE = 6;
/** nobody can read more people than this at once */
const READABLE = 3;
/** words make way by no more pixels than this: they would only fly over somebody else's */
const HOP = 250;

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
  private glance = 0;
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
    const talk: Words[] = [], fresh = new Set<Words>();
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
    }
    if (!talk.length && !this.bubbles.size) return;
    for (const { el } of fresh) $('bubbles').appendChild(el);
    for (const words of fresh) {
      words.w = words.el.offsetWidth;
      words.h = words.el.offsetHeight;
    }
    if (fresh.size || (this.glance -= dt) <= 0) {
      this.glance = 0.2;
      this.bars = spots(BARS);
      this.sheets = spots(SHEETS);
    }

    // the newest looks for a place first; money and knocks take what is left
    talk.sort((p, q) => Number(q.b.spoken) - Number(p.b.spoken) || q.b.id - p.b.id);
    const feet = g.renderer.toScreen(g.player.x, 0, g.player.z);
    const hero = { x: feet.x, y: feet.y, w: 24, h: 30 };
    const live = new Set<Words>();
    for (const words of talk) {
      const toll = this.settle(words, [...this.sheets, ...(words.b.spoken ? patch : []), ...live], hero);
      // the newest always stays; the others go for good when they are too many, have no place, or are too nearly over to be worth a move
      const stays = !live.size || (toll < Infinity && words.b.life > Math.min(1, toll / 250) && (!words.b.spoken || live.size < READABLE));
      if (stays) live.add(words);
      else words.b.life = 0;
    }
    // a column too tall for the room above comes down as a whole, so it still reads from the top, but never off the screen
    const hung = [...this.sheets], bottom = innerHeight - EDGE, [newest] = live;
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
        for (let i = hung.length - 1; i >= this.sheets.length; i--) if (clash(words, hung[i])) drop(hung.splice(i, 1)[0] as Words);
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

  /** how high words this wide may go. It slopes up past the end of a bar, so that nothing jumps when somebody walks by */
  private ceiling(x: number, w: number) {
    return Math.max(EDGE, ...this.bars.map((b) => b.y + GAP - Math.max(0, Math.abs(x - b.x) - (b.w + w) / 2)));
  }

  /**
   * The best free place for words: over the head, else above whoever is there, so that it all reads from the top.
   * With no room above: beside them on a wide screen, through the ceiling on a tall one. Returns how bad a place it is,
   * Infinity when there is none.
   */
  private settle(words: Words, taken: Spot[], hero: Spot): number {
    const { w, h, ax, ay, dx, dy } = words;
    const left = EDGE + w / 2, right = innerWidth - left, bottom = innerHeight - EDGE, tall = innerHeight > innerWidth;
    const hang = (x: number) => Math.min(Math.max(ay, this.ceiling(x, w) + h), bottom);
    const hx = (words.x = words.hx = clamp(ax, left, right));
    const hy = (words.y = words.hy = hang(hx));
    if (!taken.some((o) => clash(words, o))) return 0;
    let least = Infinity, toll = Infinity;
    for (const x of [hx, ...taken.flatMap((o) => [o.x - (o.w + w) / 2 - GAP, o.x + (o.w + w) / 2 + GAP])]) {
      if (x < left || x > right) continue;
      for (const y of [hang(x), ...taken.flatMap((o) => [o.y - o.h - GAP, o.y + GAP + h])]) {
        const over = Math.max(0, this.ceiling(x, w) + h - y), hop = Math.abs(x - hx - dx) + Math.abs(y - hy - dy);
        if ((over && !tall) || y > bottom || hop > HOP || taken.some((o) => clash({ x, y, w, h }, o))) continue;
        // up is good, aside is worse, down is bad: that is where the people are, and the hero
        const down = !tall && clash({ x, y, w, h }, hero) ? 50 : 20;
        const bad = Math.abs(x - hx) * 1.5 + (y < hy ? hy - y : (y - hy) * down) + Math.min(over * 5, 200);
        // the way there counts as well, or two places nearly as good would take turns
        if (bad + hop < least) [least, toll, words.x, words.y] = [bad + hop, bad, x, y];
      }
    }
    return toll;
  }
}
