/** weapons lying around town, and Reza's ironmongery where they are sold */
import { dist } from '../core/math.ts';
import { pick } from '../core/rng.ts';
import type { WeaponId } from '../entities/weapons.ts';
import { Surf } from '../world/layout.ts';
import { WEAPONS } from './arms.ts';
import { KEBAB_EAT, KEBAB_POOR, PICKUP, REZA_HELLO, REZA_POOR, REZA_SOLD } from './dialogue.ts';
import { MAX_GAS } from './gas.ts';
import { ALARM } from './street.ts';
import type { Game } from './game.ts';

export type PickupId = WeaponId | 'vest' | 'kebab';
export interface Pickup { id: PickupId; x: number; z: number; wait: number }
export interface Ware { id: WeaponId | 'health' | 'vest'; name: string; note: string; price: number }
export const KEBAB_PRICE = 80;

export const WARES: Ware[] = [
  { id: 'carp', name: 'Vánoční kapr', note: 'čerstvý, ještě se mrská', price: WEAPONS.carp.price },
  { id: 'shovel', name: 'Lopata', note: 'po hrobníkovi, málo jetá', price: WEAPONS.shovel.price },
  { id: 'molotov', name: 'Slivovice (4×)', note: 'pít nedoporučujeme', price: WEAPONS.molotov.price },
  { id: 'pistol', name: 'Pistole (24 ran)', note: 'po něčím dědovi', price: WEAPONS.pistol.price },
  { id: 'shotgun', name: 'Dvojka (14 ran)', note: 'na zajíce a sousedy', price: WEAPONS.shotgun.price },
  { id: 'smg', name: 'Samopal (90 ran)', note: 'zánovní, bez papírů', price: WEAPONS.smg.price },
  { id: 'rocket', name: 'Rachejtle (3×)', note: 'silvestr přijde dřív', price: WEAPONS.rocket.price },
  { id: 'vest', name: 'Neprůstřelná vesta', note: 'slepená izolepou, ale drží', price: 1500 },
  { id: 'health', name: 'Babčina mastička', note: 'vyléčí všechno kromě dluhů', price: 500 },
];

/** where things lie, as offsets from known places */
const SPOTS: [PickupId, string, number, number][] = [
  ['pistol', 'trafika', -9, 1.8],
  ['carp', 'vecerka', 5, 2.5],
  ['shovel', 'hrbitov', -4, 5],
  ['smg', 'kocourek', 5, 4],
  ['shotgun', 'ruda', -7, 3],
  ['molotov', 'pivovar', 6, 5],
  ['molotov', 'hospoda', 7, 1.5],
  ['rocket', 'lakovna', -7, 4],
  ['pistol', 'policie', 8, 5],
  ['carp', 'kostel', -8, 3],
  ['vest', 'policie', -8, 4],
];

export class Goods {
  list: Pickup[] = [];
  /** must walk away before the counter opens again */
  private ready = true;
  /** the first kebab is on the house */
  private treated = false;
  private g: Game;

  constructor(g: Game) {
    this.g = g;
    for (const [id, place, dx, dz] of SPOTS) {
      const at = g.city.places[place];
      if (at) this.list.push({ id, ...this.freeSpot(at.x + dx, at.z + dz), wait: 0 });
    }
    // every kebab shop in town serves over the pavement
    for (const at of Object.values(g.city.places)) if (at.id.startsWith('kebab')) this.list.push({ id: 'kebab', ...this.freeSpot(at.x, at.z), wait: 0 });
  }

  private freeSpot(x: number, z: number): { x: number; z: number } {
    const { col, surf } = this.g.city;
    for (let r = 0; r <= 9; r++)
      for (let k = 0; k < (r ? 12 : 1); k++) {
        const px = x + Math.cos((k * Math.PI) / 6) * r, pz = z + Math.sin((k * Math.PI) / 6) * r;
        if (!col.solid(px, pz, 0.9) && surf[Math.floor(pz) * 800 + Math.floor(px)] !== Surf.Water) return { x: px, z: pz };
      }
    return { x, z };
  }

  reset() {
    for (const p of this.list) p.wait = 0;
    this.ready = true;
    this.treated = false;
  }

  update(dt: number) {
    const g = this.g;
    const pl = g.player;
    const onFoot = !pl.vehicle && pl.down <= 0 && !g.over;
    for (const s of this.list) {
      if (s.wait > 0) {
        s.wait -= dt;
        continue;
      }
      if (!onFoot || dist(pl.x, pl.z, s.x, s.z) > 1.25) continue;
      if (s.id === 'kebab') {
        this.kebab(s);
        continue;
      }
      if (s.id === 'vest') {
        this.vest(s);
        continue;
      }
      const def = WEAPONS[s.id];
      if (!def.ammo && g.arms.has(s.id)) continue;
      const fresh = !g.arms.has(s.id);
      g.arms.give(s.id);
      s.wait = 75;
      g.audio.coin();
      g.audio.reload();
      g.message(def.ammo ? `${def.name} +${def.ammo}` : def.name, 'good');
      if (fresh) g.tonda(PICKUP[s.id], ALARM);
      g.save();
    }
    const shop = g.city.places.zbrane;
    const near = !pl.vehicle && dist(pl.x, pl.z, shop.x, shop.z) < 2.2;
    if (!near) this.ready = true;
    else if (this.ready && onFoot && !g.dialog) {
      this.ready = false;
      this.open();
    }
  }

  private kebab(s: Pickup) {
    const g = this.g;
    const pl = g.player;
    // walking past costs nothing while there is still wind in him and he is in one piece
    if (g.gas.charges >= MAX_GAS || (g.gas.charges > 0 && pl.health >= 60)) return;
    const price = this.treated ? KEBAB_PRICE : 0;
    if (pl.money < price) {
      s.wait = 8;
      g.message(`Kebab stojí ${price} Kč`, 'info');
      g.tonda(KEBAB_POOR, ALARM);
      return;
    }
    pl.money -= price;
    this.treated = true;
    g.gas.eat();
    pl.health = Math.min(100, pl.health + 30);
    s.wait = 40;
    g.audio.coin();
    g.audio.heal();
    g.message(`${price ? `Kebab −${price} Kč` : 'První kebab zdarma'} · tlačítko PRD`, 'good');
    if (!g.moles.sold(s)) g.tonda(g.street.fresh(KEBAB_EAT), ALARM);
    g.save();
  }

  private vest(s: Pickup) {
    const g = this.g;
    if (g.player.armor >= 100) return;
    g.player.armor = 100;
    s.wait = 90;
    g.audio.reload();
    g.message('Neprůstřelná vesta', 'good');
    g.tonda(PICKUP.vest, ALARM);
    // it is the constables' own, and they are fond of it
    g.wanted.crime(30, s.x, s.z);
    g.save();
  }

  open() {
    const g = this.g;
    g.shop = true;
    g.focus.clear();
    g.voices.say('reza', g.street.next(REZA_HELLO), { ch: 'talk' });
  }

  close() {
    this.g.shop = false;
    this.g.save();
  }

  /** returns what Reza has to say about it */
  buy(ware: Ware): string {
    const g = this.g;
    const pl = g.player;
    let said: string;
    if (pl.money < ware.price) {
      said = REZA_POOR;
      g.audio.empty();
    } else if (ware.id === 'health' && pl.health >= 100) return 'Vždyť vám nic není.';
    else if (ware.id === 'vest' && pl.armor >= 100) return 'Dvě vesty na sebe nenavlečete.';
    else {
      pl.money -= ware.price;
      if (ware.id === 'health') {
        pl.health = 100;
        g.audio.heal();
      } else if (ware.id === 'vest') {
        pl.armor = 100;
        g.audio.reload();
      } else {
        g.arms.give(ware.id);
        g.audio.reload();
      }
      g.audio.coin();
      said = g.street.next(REZA_SOLD);
    }
    g.voices.say('reza', said, { ch: 'talk' });
    return said;
  }
}
