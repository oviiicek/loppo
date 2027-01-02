/** the weapons along the top, the mark over the target, what to say to people, and the ironmonger's counter */
import type { WeaponId } from '../entities/weapons.ts';
import { SLOTS, WEAPONS } from '../game/arms.ts';
import { ASK, clean, type AskId } from '../game/dialogue.ts';
import type { Ped } from '../game/peds.ts';
import type { Game } from '../game/game.ts';
import { WARES } from '../game/goods.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const ICONS: Record<WeaponId | 'health' | 'vest', string> = {
  fists: 'M6 11V6.5a1.5 1.5 0 0 1 3 0V10h.6V5a1.5 1.5 0 0 1 3 0v5h.6V6a1.5 1.5 0 0 1 3 0v4h.6V8a1.5 1.5 0 0 1 3 0v6c0 4.400-3.100 8-7.500 8S5.600 19.500 4.500 16L3.400 12.400c-.3-1.300 1.100-2.200 2.100-1.300z',
  carp: 'M1.5 12C4.500 7 8 5.500 11.500 5.500c4.200 0 6.700 3.200 7.800 4.500L23 6.500v11L19.300 14c-1.100 1.300-3.600 4.500-7.800 4.500-3.500 0-7-1.500-10-6.500zM7 9.200a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  shovel: 'M15.500 1.500l7 7-1.600 1.600-2-2-6 6c1.100 1.700.9 4-.6 5.5L8 24 0 16l4.400-4.300c1.500-1.500 3.800-1.700 5.5-.6l6-6-2-2z',
  paint: 'M8 2.500a4.200 4.200 0 0 1 4.200 4.200H3.800A4.200 4.200 0 0 1 8 2.500zM2 8h15V7h6v4h-6v2.500h-6L9.500 21H5l1.5-7.500H2z',
  pistol: 'M2 6h19l1 2v3.500h-8L12.500 14H12l-2 8H4l2-9H3.500L2 10.500z',
  smg: 'M0 8h4V6h14v2h6v2.500h-6V12h-3v8h-4v-8H9l-1.5 6H4l1.500-7H0z',
  shotgun: 'M0 17l4-7h6V8h14v2.200H12v.8h12V13H11l-2 2H7l-2.500 3z',
  molotov: 'M10 9h4v2.500l2 2V23H8v-9.500l2-2zM12.500 0c3 2.5 3 5 1.500 7.500h-4C8.500 5.5 9.500 4 11 3c0 1.500.5 2 1.500 2 0-2-.5-3-0-5z',
  rocket: 'M14 3c4-1.500 6.500-1.500 7.500-.500s1 3.500-.500 7.500l-6 6.500-2.500-.500-3 3.500-.500-4-3-1.500-4-.500 3.500-3L5 12zm2 3.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5 16l3 3-6 3z',
  health: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  vest: 'M6 2h3.500c.3 2 1.200 3 2.500 3s2.200-1 2.500-3H18v5l2.500 2.500V22H3.500V9.500L6 7zM6.500 13v3.500h4V13zM13.500 13v3.500h4V13z',
};
const icon = (id: WeaponId | 'health' | 'vest') => `<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="${ICONS[id]}"/></svg>`;

/** acts on the first touch of any finger, also while another one holds the stick */
const press = (el: HTMLElement, fn: () => void) =>
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  });

/** acts when a finger is lifted where it was put down, so that a list can be scrolled. No click will do: with another finger on the stick there is none */
const lift = (el: HTMLElement, fn: () => void) => {
  let finger = -1;
  el.addEventListener('pointerdown', (e) => (finger = e.pointerId));
  el.addEventListener('pointercancel', () => (finger = -1));
  el.addEventListener('pointerup', (e) => {
    const same = e.pointerId === finger && el.contains(document.elementFromPoint(e.clientX, e.clientY));
    finger = -1;
    if (same) fn();
  });
};

export class Panels {
  private g: Game;
  private cache = new Map<string, string>();
  private shopSaid = '';
  private slots: HTMLButtonElement[] = [];
  /** the target's health last time, to make its mark flinch at a hit */
  private hp = 1;
  private marked: object | null = null;

  constructor(g: Game) {
    this.g = g;
    const bar = $('weapons');
    SLOTS.forEach((ids, i) => {
      const b = document.createElement('button');
      b.dataset.slot = String(i);
      b.setAttribute('aria-label', ids.map((id) => WEAPONS[id].name).join(' / '));
      press(b, () => g.arms.pickSlot(i));
      bar.appendChild(b);
      this.slots.push(b);
    });
    press($('t-close'), () => g.focus.closeTalk());
    $('shop-close').addEventListener('click', () => g.goods.close());
    const list = $('shop-list');
    for (const ware of WARES) {
      const b = document.createElement('button');
      b.className = 'ware';
      b.dataset.ware = ware.id;
      b.innerHTML = `${icon(ware.id)}<span><b></b><small></small></span><em></em>`;
      b.querySelector('b')!.textContent = ware.name;
      b.querySelector('small')!.textContent = ware.note;
      b.querySelector('em')!.textContent = `${ware.price.toLocaleString('cs-CZ')} Kč`;
      b.addEventListener('click', () => {
        this.shopSaid = clean(g.goods.buy(ware));
      });
      list.appendChild(b);
    }
  }

  reset() {
    this.cache.clear();
    this.marked = null;
  }

  private changed(key: string, value: string) {
    if (this.cache.get(key) === value) return false;
    this.cache.set(key, value);
    return true;
  }
  private show(id: string, on: boolean) {
    if (this.changed(`show:${id}`, on ? '1' : '')) $(id).hidden = !on;
  }

  update() {
    const g = this.g;
    const busy = !!g.dialog || !!g.over || g.shop;
    this.show('panels', !busy);
    this.show('shop', g.shop);
    if (g.shop) this.counter();
    else this.shopSaid = '';
    document.body.classList.toggle('locked', !busy && g.focus.active);
    document.body.classList.toggle('talking', !busy && g.focus.asking);
    const near = busy || g.player.vehicle || g.focus.asking ? null : g.focus.near;
    this.show('btn-talk', !!near);
    if (near && this.changed('near', near.name)) $('talkName').textContent = near.name;
    this.target();
    if (busy) return;
    const car = !!g.player.vehicle;
    if (this.changed('mode', car ? 'car' : 'foot')) $('panels').dataset.mode = car ? 'car' : 'foot';
    if (this.changed('verb', g.arms.active)) {
      $('shootLabel').textContent = WEAPONS[g.arms.active].verb;
      $('shootIcon').setAttribute('d', ICONS[g.arms.active]);
    }
    this.weapons(car);
    this.talk(g.focus.talker);
  }

  private weapons(car: boolean) {
    const g = this.g;
    this.slots.forEach((b, i) => {
      const id = g.arms.shown(i);
      const shown = id ?? SLOTS[i][0];
      const n = id ? g.arms.ammoOf(id) : 0;
      const on = !!id && id === g.arms.active;
      const off = !!id && car && !WEAPONS[id].car;
      const two = SLOTS[i].filter((w) => g.arms.has(w)).length > 1;
      const count = !id || !Number.isFinite(n) ? '' : String(n);
      if (!this.changed(`slot${i}`, `${shown}|${count}|${!!id}|${on}|${off}|${two}`)) return;
      b.innerHTML = `<i>${i + 1}</i>${two ? '<u></u>' : ''}${icon(shown)}<b>${count}</b>`;
      // the first two are for hand weapons
      b.className = `${i < 2 ? 'hand ' : ''}${on ? 'on' : ''}${id ? '' : ' empty'}${off ? ' off' : ''}`;
    });
  }

  /** the mark over whoever is locked on to */
  private target() {
    const g = this.g;
    const f = g.focus;
    this.show('mark', f.active);
    this.show('cross', f.active);
    if (!f.active) {
      this.marked = null;
      return;
    }
    const p = f.ped, v = f.vehicle;
    const at = f.point()!;
    const low = p?.state === 'down' || p?.state === 'dead';
    const head = g.renderer.toScreen(at.x, v ? 2.4 : low ? 1.0 : 2.55, at.z);
    const body = g.renderer.toScreen(at.x, v ? 1 : low ? 0.4 : 1.2, at.z);
    $('mark').style.transform = `translate(${head.x}px, ${head.y}px)`;
    $('cross').style.transform = `translate(${body.x}px, ${body.y}px)`;
    const hp = f.health();
    const who = p ?? v!;
    if (who === this.marked && hp < this.hp - 0.001) {
      $('mark').classList.remove('hit');
      void $('mark').offsetWidth;
      $('mark').classList.add('hit');
    }
    this.marked = who;
    this.hp = hp;
    // green while fresh, through yellow and orange to red
    const colour = hp <= 0 ? '#111' : `hsl(${Math.round(hp * 115)}, 95%, ${hp > 0.5 ? 46 : 52}%)`;
    if (this.changed('mark', colour)) $('mark').querySelector('path')!.setAttribute('fill', colour);
  }

  /** the questions for whoever the interaction button was pressed by */
  private talk(o: Ped | null) {
    this.show('talk', !!o);
    if (!o) {
      this.cache.delete('asks');
      return;
    }
    if (this.changed('who', `${o.name}|${o.bio}`)) {
      $('t-name').textContent = o.name;
      $('t-bio').textContent = o.bio;
    }
    const f = this.g.focus;
    const options = f.options();
    const box = $('t-asks');
    if (this.changed('asks', options.join())) {
      this.cache.delete('bribe');
      box.textContent = '';
      for (const id of options) {
        const b = document.createElement('button');
        b.dataset.ask = id;
        b.className = id === 'rob' || id === 'insult' || id === 'copInsult' ? 'rude' : '';
        b.textContent = clean(ASK[id as AskId]);
        lift(b, () => f.ask(id));
        box.appendChild(b);
      }
      box.querySelector('[data-ask=copDeal]')?.append(document.createElement('em'));
    }
    // what an officer wants goes up with every star, and the same button has to stay under the finger
    const deal = box.querySelector('[data-ask=copDeal]');
    const price = f.bribe, poor = this.g.player.money < price;
    if (!deal || !this.changed('bribe', `${price}|${poor}`)) return;
    deal.querySelector('em')!.textContent = price ? `${price.toLocaleString('cs-CZ')} Kč` : '';
    deal.classList.toggle('poor', poor);
  }

  private counter() {
    const g = this.g;
    const money = `${g.player.money.toLocaleString('cs-CZ')} Kč`;
    if (this.changed('shop-money', money)) $('shop-money').textContent = `V peněžence: ${money}`;
    if (this.changed('shop-line', this.shopSaid)) $('shop-line').textContent = this.shopSaid ? `„${this.shopSaid}“` : 'Co to bude?';
    for (const b of $('shop-list').children as HTMLCollectionOf<HTMLElement>) {
      const ware = WARES.find((w) => w.id === b.dataset.ware)!;
      b.classList.toggle('poor', g.player.money < ware.price);
    }
  }
}
