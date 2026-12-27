/** everything drawn in HTML over the town */
import type { Speech } from '../audio/voice.ts';
import { clean, ME } from '../game/dialogue.ts';
import type { Game } from '../game/game.ts';
import type { Who } from './cast.ts';
import type { Input } from './input.ts';
import type { TownMap } from './map.ts';
import { Stage } from './stage.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  private g: Game;
  private input: Input;
  private map: TownMap;
  private cache = new Map<string, string>();
  private radar = $<HTMLCanvasElement>('radar');
  private radarCtx: CanvasRenderingContext2D;
  private radarTimer = 0;
  private bubbles = new Map<number, HTMLElement>();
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
    for (const el of this.bubbles.values()) el.remove();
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

    this.show('ticker', !!g.ticker && !g.dialog);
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
    this.speech();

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
      this.said = this.g.voices.say(line.voice, line.text, { ch: 'talk', rate: line.rate, fx: line.voice === 'priest' ? 'church' : 'street', after: waiting ? this.g.narration : undefined });
      $('who').textContent = line.who;
      $('dialog').classList.toggle('me', line.who === ME);
      $('dialog').dataset.who = line.voice;
      this.set('line', '');
    }
    if (d.scene) {
      // the mouth follows the voice; without one it flaps while the words are typed
      this.chatter += dt;
      const level = this.said ? this.said.level() : this.typed < text.length ? 0.15 + 0.6 * Math.abs(Math.sin(this.chatter * 11)) : 0;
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

  private speech() {
    const g = this.g;
    const seen = new Set<number>();
    for (const b of g.fx.bubbles) {
      const at = b.follow();
      if (!at) continue;
      const s = g.renderer.toScreen(at.x, at.y, at.z);
      if (!s.visible) continue;
      let el = this.bubbles.get(b.id);
      if (!el) {
        el = document.createElement('div');
        el.className = `bubble ${b.kind}`;
        el.textContent = b.text;
        $('bubbles').appendChild(el);
        this.bubbles.set(b.id, el);
      }
      seen.add(b.id);
      const w = el.offsetWidth / 2;
      const x = Math.max(w + 6, Math.min(innerWidth - w - 6, s.x));
      el.style.transform = `translate(${x}px, ${s.y}px) translate(-50%, -100%)`;
    }
    for (const [id, el] of this.bubbles)
      if (!seen.has(id)) {
        el.remove();
        this.bubbles.delete(id);
      }
  }
}
