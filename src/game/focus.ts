/** tap somebody to lock on to them; walk up to somebody to have a word */
import { angleDiff, dist } from '../core/math.ts';
import { WEAPONS } from './arms.ts';
import {
  ASK, ASK_ALT, BUM_CALL, BUM_GNOME, BUM_NOGNOME, BUM_POOR, BUM_REPLY, COP_CLEAN, COP_DEAL, COP_HELLO, COP_INSULTS, COP_POOR, COP_TIME, GIVE, GNOME, GREET, GUNS,
  HOW, INSULTED, JOKES, L, LAUGH, ME, MUTE_ASKS, NOGNOME, NOWORK, part, RAGE, REFUSE, ROBBED, share, WORK, type AskId, type Reaction,
} from './dialogue.ts';
import { voiceOf } from './peds.ts';
import { mouth, YOU } from './street.ts';
import type { Game, Spoken } from './game.ts';
import type { Ped } from './peds.ts';
import type { Vehicle } from './vehicle.ts';

/** how close a word can be had */
export const TALK_RANGE = 3.4;
/** walking away further than this ends it */
const TALK_LEASH = 6;

export class Focus {
  /** who the hero is locked on to */
  ped: Ped | null = null;
  vehicle: Vehicle | null = null;
  /** somebody close enough to talk to */
  near: Ped | null = null;
  /** who the open list of questions is about */
  talker: Ped | null = null;
  private aimed = false;
  private diedAt = 0;
  private g: Game;

  constructor(g: Game) {
    this.g = g;
  }

  get active() {
    return !!(this.ped || this.vehicle);
  }

  get asking() {
    return !!this.talker;
  }

  /** the target has just died: its mark stays for a moment, black, but nothing aims at it */
  get dead() {
    return this.ped?.state === 'dead';
  }

  /** let go of the target */
  clear() {
    this.ped = null;
    this.vehicle = null;
    this.aimed = false;
    this.diedAt = 0;
  }

  reset() {
    this.clear();
    this.near = this.talker = null;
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

  /** health of the target, 0 to 1 */
  health(): number {
    const p = this.ped;
    if (p) return Math.max(0, p.hp / p.maxHp);
    return this.vehicle ? Math.max(0, this.vehicle.health / 100) : 0;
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
    if (this.talker) return this.closeTalk();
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
    // the ground, or a second tap on the same one, lets go
    if ((!ped && !car) || (ped && ped === this.ped) || (car && car === this.vehicle)) return this.clear();
    this.clear();
    this.ped = ped;
    this.vehicle = car;
    g.audio.blipUi();
  }

  update() {
    const g = this.g;
    const pl = g.player;
    const t = this.talker;
    if (t) {
      const busy = g.over || pl.vehicle || t.gone || (t.state !== 'talk' && t.state !== 'hands') || dist(t.x, t.z, pl.x, pl.z) > TALK_LEASH;
      if (busy) this.closeTalk();
      else t.timer = Math.max(t.timer, 2);
    }
    this.near = this.closest();
    if (!this.active) return;
    const p = this.ped, v = this.vehicle;
    if (this.dead) this.diedAt ||= g.time;
    const lost = g.over || (p && (p.gone || (this.diedAt && g.time - this.diedAt > 0.9) || dist(p.x, p.z, pl.x, pl.z) > 44)) ||
      (v && (v.dead || v.wreck || v === pl.vehicle || dist(v.x, v.z, pl.x, pl.z) > 46));
    if (lost) return this.clear();
    const def = WEAPONS[g.arms.active];
    // a barrel in the face gets hands in the air
    if (p && !this.aimed && !this.talker && (def.kind === 'gun' || def.kind === 'rocket') && dist(p.x, p.z, pl.x, pl.z) < 13) {
      this.aimed = true;
      g.peds.aimedAt(p);
    }
  }

  /** whoever is near enough for a word: the target first, else the one in front */
  private closest(): Ped | null {
    const g = this.g;
    const pl = g.player;
    if (pl.vehicle || g.over || g.shop || pl.down > 0) return null;
    let best: Ped | null = null, score = Infinity;
    for (const p of g.peds.list) {
      if (p.gone || p.state === 'dead' || p.state === 'down' || p.state === 'attack' || p.state === 'flee') continue;
      const d = dist(p.x, p.z, pl.x, pl.z);
      if (d > TALK_RANGE) continue;
      const s = d + Math.abs(angleDiff(pl.a, Math.atan2(p.z - pl.z, p.x - pl.x))) * 0.6 - (p === this.ped ? 2 : 0);
      if (s < score) {
        score = s;
        best = p;
      }
    }
    return best;
  }

  /** with something blunt in hand and the button down, the hero walks up by himself */
  approach(): { x: number; z: number } | null {
    const g = this.g;
    if (!this.active || this.dead || !g.input.shoot || g.player.vehicle || WEAPONS[g.arms.current].kind !== 'melee') return null;
    if (this.gap() <= WEAPONS[g.arms.current].range - 0.5) return null;
    const t = this.point()!;
    const dx = t.x - g.player.x, dz = t.z - g.player.z, d = Math.hypot(dx, dz) || 1;
    return { x: dx / d, z: dz / d };
  }

  get armed() {
    const c = this.g.arms.current;
    return c !== 'fists' && c !== 'paint';
  }

  /** the interaction button: a greeting, and the list of what can be said */
  openTalk() {
    const g = this.g;
    const o = this.near;
    if (!o || g.dialog || g.over || g.player.vehicle) return;
    if (this.talker === o) return this.closeTalk();
    this.closeTalk();
    this.talker = o;
    const pl = g.player;
    pl.a = Math.atan2(o.z - pl.z, o.x - pl.x);
    if (o.state !== 'hands') o.state = 'talk';
    o.timer = 4;
    o.a = pl.a + Math.PI;
    if (o.bum) {
      o.bum.waiting = false;
      o.bum.next = g.time + 25;
    }
    const festive = o.cop || o.bum ? null : g.street.festive(o.persona!);
    const hello = g.street.fresh(o.cop ? COP_HELLO : o.bum ? BUM_CALL : festive ? share(festive, o.actor) : part(GREET, o.persona!, o.actor));
    o.spoke = true;
    g.bark(voiceOf(o), hello, mouth(o), { rate: o.rate, prio: YOU });
    g.audio.blipUi();
  }

  /** never mind */
  closeTalk() {
    const t = this.talker;
    if (!t) return;
    this.talker = null;
    if (t.state === 'talk') t.timer = 1.2;
  }

  /** what can be said to this one */
  options(): AskId[] {
    const o = this.talker;
    if (!o) return [];
    if (o.cop) return ['copHello', 'copDeal', 'copTime', 'copInsult'];
    if (o.bum) return ['bumCigo', 'bumRohlik', 'bumStovka', 'bumNo', 'bumWork'];
    const list: AskId[] = ['how', 'work', 'gnome', 'gun', 'money', 'joke', 'insult'];
    if (this.armed) list.push('rob');
    return list;
  }

  ask(id: AskId) {
    const g = this.g;
    const pl = g.player;
    const o = this.talker;
    if (!o || o.state === 'dead' || g.dialog) return;
    this.talker = null;
    // the greeting gets cut off by the answer
    g.voices.stop('street');
    g.fx.hush(o);
    o.state = id === 'rob' ? 'hands' : 'talk';
    o.timer = 3.5;
    o.a = Math.atan2(pl.z - o.z, pl.x - o.x);
    pl.a = o.a + Math.PI;

    const persona = o.persona ?? 'brnak';
    const voice = voiceOf(o);
    o.spoke = true;
    const reply = (text: string): Spoken => ({ who: o.name, text, voice, rate: o.rate });
    const mine = (list: Reaction) => reply(g.street.next(part(list, persona, o.actor)));
    /** the nearest gnome still hiding */
    const gnomeSpot = () => {
      let near: { x: number; z: number } | null = null, best = Infinity;
      g.city.gnomes.forEach((q, i) => {
        const d = dist(q.x, q.z, o.x, o.z);
        if (!g.missions.gnomes.has(i) && d < best) {
          best = d;
          near = q;
        }
      });
      return near as { x: number; z: number } | null;
    };
    const coins = (min: number, max: number) => min + Math.floor((Math.random() * (max - min)) / 10) * 10;
    const cash = (amount: number) => {
      pl.money += amount;
      g.fx.money(pl.x, pl.z, amount);
      g.audio.coin();
    };
    const fight = () => {
      o.state = 'attack';
      o.timer = 9;
      o.cooldown = 0.6;
    };
    const me: Spoken[] = L(ME, g.street.next(MUTE_ASKS.includes(id) ? ASK_ALT[id] : [ASK[id], ...ASK_ALT[id]]));
    let lines: Spoken[];
    let after: (() => void) | undefined;

    switch (id) {
      case 'how':
        lines = [mine(HOW)];
        break;
      case 'work':
        lines = [mine(g.missions.next && !g.missions.active ? WORK : NOWORK)];
        break;
      case 'gnome': {
        const at = gnomeSpot();
        lines = [mine(at ? GNOME : NOGNOME)];
        if (at) after = () => g.setWaypoint(at, 'Trpaslík (prý)');
        break;
      }
      case 'insult':
        lines = [mine(INSULTED)];
        // some take it, some don't
        if (Math.random() < 0.45) after = fight;
        break;
      case 'bumCigo':
      case 'bumNo':
      case 'bumWork':
        lines = [reply(g.street.next(BUM_REPLY[id]))];
        break;
      case 'bumRohlik':
        if (pl.money < 5) lines = [reply(BUM_POOR)];
        else {
          lines = [reply(g.street.next(BUM_REPLY.bumRohlik))];
          after = () => cash(-5);
        }
        break;
      case 'bumStovka':
        if (pl.money < 100) lines = [reply(BUM_POOR)];
        else {
          // a generous sir gets a secret for it
          const at = gnomeSpot();
          lines = [reply(g.street.next(BUM_REPLY.bumStovka)), reply(at ? g.street.next(BUM_GNOME) : BUM_NOGNOME)];
          after = () => {
            cash(-100);
            if (at) g.setWaypoint(at, 'Trpaslík (prý)');
          };
        }
        break;
      case 'gun':
        lines = [mine(GUNS)];
        after = () => g.setWaypoint(g.city.places.zbrane, 'Železářství U Reza');
        break;
      case 'money': {
        const r = Math.random();
        if (r < 0.45) {
          lines = [mine(GIVE)];
          after = () => cash(coins(20, 120));
        } else if (r < 0.78) lines = [mine(REFUSE)];
        else {
          lines = [mine(RAGE)];
          after = fight;
        }
        break;
      }
      case 'joke':
        me.push(...L(ME, g.street.next(JOKES)));
        lines = [mine(LAUGH)];
        break;
      case 'rob':
        lines = [mine(ROBBED)];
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
        lines = [reply(g.street.next(COP_HELLO))];
        break;
      case 'copInsult':
        lines = [reply(g.street.next(COP_INSULTS))];
        after = () => g.wanted.setStars(Math.min(5, g.wanted.stars + 1));
        break;
      case 'copDeal': {
        const stars = g.wanted.stars;
        const price = stars * 1000;
        if (!stars) lines = [reply(g.street.next(COP_CLEAN))];
        else if (pl.money >= price) {
          lines = [reply(g.street.next(COP_DEAL))];
          after = () => {
            pl.money -= price;
            g.stats.fines += price;
            g.fx.money(pl.x, pl.z, -price);
            g.audio.coin();
            g.wanted.clear();
            g.message('Domluveno. Žádný hvězdičky, žádná paměť.', 'good');
          };
        } else {
          lines = [reply(g.street.next(COP_POOR))];
          after = () => g.wanted.setStars(Math.min(5, stars + 1));
        }
        break;
      }
      default:
        lines = [reply(g.street.next(COP_TIME))];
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
