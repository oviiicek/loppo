/** tap somebody: aim at them, have a go at them, or have a word */
import { dist } from '../core/math.ts';
import { pick } from '../core/rng.ts';
import { WEAPONS } from './arms.ts';
import {
  ASK, ASK_ALT, BUM_GNOME, BUM_NOGNOME, BUM_POOR, BUM_REPLY, COP_CLEAN, COP_DEAL, COP_HELLO, COP_POOR, COP_TIME, GIVE, GNOMEDIR, GUNS, HOW, JOKES, L, LAUGH, ME, NOGNOME, NOWORK,
  part, RAGE, REFUSE, ROBBED, sideOf, WORK, type AskId, type Pair,
} from './dialogue.ts';
import { voiceOf } from './peds.ts';
import type { Game, Spoken } from './game.ts';
import type { Ped } from './peds.ts';
import type { Vehicle } from './vehicle.ts';

export const TALK_RANGE = 10;

export class Focus {
  ped: Ped | null = null;
  vehicle: Vehicle | null = null;
  /** keep attacking until told to stop */
  auto = false;
  /** the list of questions is open */
  asking = false;
  private aimed = false;
  private g: Game;

  constructor(g: Game) {
    this.g = g;
  }

  get active() {
    return !!(this.ped || this.vehicle);
  }

  clear() {
    this.ped = null;
    this.vehicle = null;
    this.auto = this.asking = this.aimed = false;
  }

  /** where the target is and how fast it moves */
  point(): { x: number; z: number; vx: number; vz: number } | null {
    const p = this.ped;
    if (p) {
      const run = p.state === 'flee' ? 5.2 : p.state === 'walk' ? p.pace : 0;
      return { x: p.x, z: p.z, vx: Math.cos(p.a) * run, vz: Math.sin(p.a) * run };
    }
    const v = this.vehicle;
    return v ? { x: v.x, z: v.z, vx: v.vx, vz: v.vz } : null;
  }

  /** distance from the hero to the outside of the target */
  private gap(): number {
    const { x, z } = this.g.player;
    if (this.vehicle) return this.vehicle.distanceTo(x, z);
    return this.ped ? dist(x, z, this.ped.x, this.ped.z) - 0.3 : Infinity;
  }

  /** a finger on the town; (sx, sy) in page pixels */
  tapAt(sx: number, sy: number) {
    const g = this.g;
    if (g.dialog || g.over || g.shop || g.attracting) return;
    const pl = g.player;
    let ped: Ped | null = null, car: Vehicle | null = null, best = 46;
    for (const p of g.peds.list) {
      if (p.state === 'dead' || dist(p.x, p.z, pl.x, pl.z) > 40) continue;
      const s = g.renderer.toScreen(p.x, p.state === 'down' ? 0.4 : 1.3, p.z);
      const d = Math.hypot(s.x - sx, s.y - sy);
      if (s.visible && d < best) {
        best = d;
        ped = p;
      }
    }
    if (!ped) {
      best = 52;
      for (const v of g.vehicles) {
        if (v === pl.vehicle || v.wreck || dist(v.x, v.z, pl.x, pl.z) > 42) continue;
        const s = g.renderer.toScreen(v.x, 1, v.z);
        const d = Math.hypot(s.x - sx, s.y - sy);
        if (s.visible && d < best) {
          best = d;
          car = v;
        }
      }
    }
    if (!ped && !car) return this.clear();
    // a second tap on the same one means business
    if ((ped && ped === this.ped) || (car && car === this.vehicle)) {
      this.toggle();
      return;
    }
    this.clear();
    this.ped = ped;
    this.vehicle = car;
    g.audio.blipUi();
  }

  toggle() {
    if (!this.active) return;
    this.auto = !this.auto;
    this.asking = false;
  }

  update() {
    const g = this.g;
    if (!this.active) return;
    const pl = g.player;
    const p = this.ped, v = this.vehicle;
    const lost = g.over || (p && (p.gone || p.state === 'dead' || dist(p.x, p.z, pl.x, pl.z) > 44)) ||
      (v && (v.dead || v.wreck || v === pl.vehicle || dist(v.x, v.z, pl.x, pl.z) > 46));
    if (lost) return this.clear();
    const id = g.arms.active;
    const def = WEAPONS[id];
    // a barrel in the face gets hands in the air
    if (p && !this.aimed && !this.asking && (def.kind === 'gun' || def.kind === 'rocket') && dist(p.x, p.z, pl.x, pl.z) < 13) {
      this.aimed = true;
      g.peds.aimedAt(p);
    }
    if (!this.auto) return;
    if (def.kind === 'melee') {
      if (!pl.vehicle && this.gap() <= def.range - 0.2) g.arms.fire();
    } else {
      const t = this.point()!;
      if (dist(pl.x, pl.z, t.x, t.z) <= def.range && g.city.col.clear(pl.x, pl.z, t.x, t.z, 0.15)) g.arms.fire();
    }
  }

  /** with something blunt in hand the hero walks up by himself */
  approach(): { x: number; z: number } | null {
    const g = this.g;
    if (!this.auto || !this.active || g.player.vehicle || WEAPONS[g.arms.current].kind !== 'melee') return null;
    if (this.gap() <= WEAPONS[g.arms.current].range - 0.5) return null;
    const t = this.point()!;
    const dx = t.x - g.player.x, dz = t.z - g.player.z, d = Math.hypot(dx, dz) || 1;
    return { x: dx / d, z: dz / d };
  }

  get armed() {
    const c = this.g.arms.current;
    return c !== 'fists' && c !== 'paint';
  }

  /** what can be asked of this one */
  options(): AskId[] {
    if (!this.ped) return [];
    if (this.ped.cop) return ['copHello', 'copDeal', 'copTime'];
    if (this.ped.bum) return ['bumCigo', 'bumRohlik', 'bumStovka', 'bumNo', 'bumWork'];
    const list: AskId[] = ['how', 'work', 'gnome', 'gun', 'money', 'joke'];
    if (this.armed) list.push('rob');
    return list;
  }

  ask(id: AskId) {
    const g = this.g;
    const pl = g.player;
    const o = this.ped;
    if (!o || o.state === 'dead' || g.dialog) return;
    if (pl.vehicle) return g.message('Nejdřív vystup z auta.', 'info');
    if (dist(o.x, o.z, pl.x, pl.z) > TALK_RANGE) return g.message('Nehulákej přes půl ulice – dojdi blíž.', 'info');
    if (o.state === 'down') return g.message('Počkej, až se to sebere ze země.', 'info');
    this.asking = this.auto = false;
    o.state = id === 'rob' ? 'hands' : 'talk';
    o.timer = 3.5;
    o.a = Math.atan2(pl.z - o.z, pl.x - o.x);
    pl.a = o.a + Math.PI;

    const persona = o.persona ?? 'brnak';
    const voice = voiceOf(o);
    o.spoke = true;
    const reply = (text: string): Spoken => ({ who: o.name, text, voice, rate: o.rate });
    const pair = (list: Pair[]) => pick(part(list, persona, o.actor))[sideOf(persona)];
    const one = (p: Pair) => p[sideOf(persona)];
    /** which of the eight directions the nearest gnome still hiding lies in */
    const gnomeWay = () => {
      let near: { x: number; z: number } | null = null, best = Infinity;
      g.city.gnomes.forEach((q, i) => {
        const d = dist(q.x, q.z, o.x, o.z);
        if (!g.missions.gnomes.has(i) && d < best) {
          best = d;
          near = q;
        }
      });
      if (!near) return null;
      const n = near as { x: number; z: number };
      return { at: n, way: (Math.round(Math.atan2(n.z - o.z, n.x - o.x) / (Math.PI / 4)) + 8) % 8 };
    };
    if (o.bum) {
      o.bum.waiting = false;
      o.bum.next = g.time + 25;
    }
    const coins = (min: number, max: number) => min + Math.floor((Math.random() * (max - min)) / 10) * 10;
    const cash = (amount: number) => {
      pl.money += amount;
      g.fx.money(pl.x, pl.z, amount);
      g.audio.coin();
    };
    const me: Spoken[] = L(ME, g.street.fresh([ASK[id], ...ASK_ALT[id]]));
    let lines: Spoken[];
    let after: (() => void) | undefined;

    switch (id) {
      case 'how':
        lines = [reply(pair(HOW))];
        break;
      case 'work':
        lines = [reply(g.missions.next && !g.missions.active ? pair(WORK) : one(NOWORK))];
        break;
      case 'gnome': {
        const hint = gnomeWay();
        lines = [reply(one(hint ? GNOMEDIR[hint.way] : NOGNOME))];
        break;
      }
      case 'bumCigo':
      case 'bumNo':
      case 'bumWork':
        lines = [reply(g.street.fresh(BUM_REPLY[id]))];
        break;
      case 'bumRohlik':
        if (pl.money < 5) lines = [reply(BUM_POOR)];
        else {
          lines = [reply(g.street.fresh(BUM_REPLY.bumRohlik))];
          after = () => cash(-5);
        }
        break;
      case 'bumStovka':
        if (pl.money < 100) lines = [reply(BUM_POOR)];
        else {
          // a generous sir gets a secret for it
          const hint = gnomeWay();
          lines = [reply(g.street.fresh(BUM_REPLY.bumStovka)), reply(hint ? BUM_GNOME[hint.way] : BUM_NOGNOME)];
          after = () => {
            cash(-100);
            if (hint) g.setWaypoint(hint.at, 'Trpaslík (prý)');
          };
        }
        break;
      case 'gun':
        lines = [reply(pair(GUNS))];
        after = () => g.setWaypoint(g.city.places.zbrane, 'Železářství U Reza');
        break;
      case 'money': {
        const r = Math.random();
        if (r < 0.45) {
          lines = [reply(pair(GIVE))];
          after = () => cash(coins(20, 120));
        } else if (r < 0.78) lines = [reply(pair(REFUSE))];
        else {
          lines = [reply(pair(RAGE))];
          after = () => {
            o.state = 'attack';
            o.timer = 9;
            o.cooldown = 0.6;
          };
        }
        break;
      }
      case 'joke':
        me.push(...L(ME, g.street.next(JOKES)));
        lines = [reply(pair(LAUGH))];
        break;
      case 'rob':
        lines = [reply(pair(ROBBED))];
        after = () => {
          cash(coins(50, 320));
          o.state = 'flee';
          o.fx = pl.x;
          o.fz = pl.z;
          o.timer = 9;
          g.wanted.crime(30, o.x, o.z);
          this.clear();
        };
        break;
      case 'copHello':
        lines = [reply(pick(COP_HELLO))];
        break;
      case 'copDeal': {
        const stars = g.wanted.stars;
        const price = stars * 1000;
        if (!stars) lines = [reply(COP_CLEAN)];
        else if (pl.money >= price) {
          lines = [reply(COP_DEAL)];
          after = () => {
            pl.money -= price;
            g.stats.fines += price;
            g.fx.money(pl.x, pl.z, -price);
            g.audio.coin();
            g.wanted.clear();
            g.message('Domluveno. Žádný hvězdičky, žádná paměť.', 'good');
          };
        } else {
          lines = [reply(COP_POOR)];
          after = () => g.wanted.setStars(Math.min(5, stars + 1));
        }
        break;
      }
      default:
        lines = [reply(COP_TIME)];
        after = () => {
          const fee = Math.min(pl.money, 200);
          pl.money -= fee;
          g.stats.fines += fee;
          if (fee) {
            g.fx.money(pl.x, pl.z, -fee);
            g.message(`Pokuta za otravování úřední osoby: −${fee} Kč`, 'bad');
          }
        };
    }
    g.talk([...me, ...lines], after);
  }
}
