/** the weapon slot, the panel for whoever you tapped, and the ironmonger's counter */
import type { WeaponId } from '../entities/weapons.ts';
import { WEAPONS } from '../game/arms.ts';
import { ASK, clean, type AskId } from '../game/dialogue.ts';
import type { Game } from '../game/game.ts';
import { WARES } from '../game/goods.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const ICONS: Record<WeaponId | 'health', string> = {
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
};
const icon = (id: WeaponId | 'health') => `<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="${ICONS[id]}"/></svg>`;

/** acts on the first touch of any finger, also while another one holds the stick */
const press = (el: HTMLElement, fn: () => void) =>
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  });

export class Panels {
  private g: Game;
  private cache = new Map<string, string>();
  private open = false;
  private shopSaid = '';

  constructor(g: Game) {
    this.g = g;
    press($('weapon'), () => {
      this.open = !this.open;
      g.audio.blipUi();
    });
    press($('t-close'), () => g.focus.clear());
    press($('t-act'), () => g.focus.toggle());
    press($('t-ask'), () => {
      g.focus.asking = !g.focus.asking;
      g.focus.auto = false;
    });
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
    this.open = false;
  }

  /** a touch on the town closes the weapon list first; true if it did */
  dismiss(): boolean {
    if (!this.open) return false;
    this.open = false;
    return true;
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
    if (busy) {
      this.open = false;
      return;
    }
    const car = !!g.player.vehicle;
    if (this.changed('mode', car ? 'car' : 'foot')) $('panels').dataset.mode = car ? 'car' : 'foot';

    const id = g.arms.active;
    const ammo = g.arms.ammoOf(id);
    const count = Number.isFinite(ammo) ? String(ammo) : '∞';
    if (this.changed('weapon', `${id}|${count}`)) {
      $('weapon').innerHTML = `${icon(id)}<b>${count}</b>`;
      $('shootLabel').textContent = WEAPONS[id].verb;
    }

    this.show('arsenal', this.open);
    if (this.open) this.arsenal(car);
    this.target();
  }

  private arsenal(car: boolean) {
    const g = this.g;
    const list = g.arms.list.filter((w) => !car || WEAPONS[w].car);
    const key = list.map((w) => `${w}:${g.arms.ammoOf(w)}`).join() + g.arms.active;
    if (!this.changed('arsenal', key)) return;
    const box = $('arsenal');
    box.textContent = '';
    for (const id of list) {
      const b = document.createElement('button');
      const n = g.arms.ammoOf(id);
      b.className = id === g.arms.active ? 'on' : '';
      b.innerHTML = `${icon(id)}<span></span><b>${Number.isFinite(n) ? n : ''}</b>`;
      b.querySelector('span')!.textContent = WEAPONS[id].name;
      press(b, () => {
        g.arms.select(id);
        this.open = false;
      });
      box.appendChild(b);
    }
  }

  private target() {
    const g = this.g;
    const f = g.focus;
    const p = f.ped, v = f.vehicle;
    this.show('target', f.active);
    this.show('reticle', f.active);
    document.body.classList.toggle('aiming', f.active);
    if (!f.active) {
      this.cache.delete('asks');
      return;
    }
    const at = f.point()!;
    const s = g.renderer.toScreen(at.x, v ? 1 : p!.state === 'down' ? 0.4 : 1.25, at.z);
    $('reticle').style.transform = `translate(${s.x}px, ${s.y}px)`;
    const name = p ? p.name : v!.spec.name;
    const bio = p ? p.bio : v!.driver === 'cop' ? 'uvnitř sedí zákon' : v!.driver === 'ai' ? 'uvnitř někdo sedí' : 'nikdo uvnitř';
    if (this.changed('who', `${name}|${bio}`)) {
      $('t-name').textContent = name;
      $('t-bio').textContent = bio;
    }
    const hp = Math.max(0, Math.round(p ? (p.hp / p.maxHp) * 100 : v!.health));
    if (this.changed('thp', String(hp))) $('t-hp').style.width = `${hp}%`;
    const def = WEAPONS[g.arms.active];
    const act = f.auto ? 'DOST!' : def.act.toUpperCase();
    if (this.changed('act', act + (f.auto ? '1' : ''))) {
      $('t-act').textContent = act;
      $('t-act').classList.toggle('on', f.auto);
    }
    this.show('t-ask', !!p);
    this.show('t-asks', !!p && f.asking);
    if (!p || !f.asking) {
      this.cache.delete('asks');
      return;
    }
    const options = f.options();
    if (!this.changed('asks', options.join())) return;
    const box = $('t-asks');
    box.textContent = '';
    for (const id of options) {
      const b = document.createElement('button');
      b.className = id === 'rob' ? 'rob' : '';
      b.textContent = clean(ASK[id as AskId]);
      press(b, () => f.ask(id));
      box.appendChild(b);
    }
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
