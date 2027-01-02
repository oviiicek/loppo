/** the mole patch on the allotments: they look out of nine holes, the hero whacks them against the clock and the old man in the window pays */
import { angleDiff, clamp, dist, lerp, smoothstep } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import { HAT_ON } from '../entities/mole.ts';
import type { WeaponId } from '../entities/weapons.ts';
import type { Instanced } from '../gfx/renderer.ts';
import { neighbour } from '../entities/outfits.ts';
import { Act, Body, Move } from './body.ts';
import { crown } from './bones.ts';
import { MOLE_BAD, MOLE_CALL, MOLE_GOOD, MOLE_KEBAB, MOLE_NEIGHBOUR, MOLE_TONDA, NEWS_MOLES } from './dialogue.ts';
import type { DrawPerson, Game, Instances } from './game.ts';
import { ALARM, REACT, YOU } from './street.ts';
import type { Vehicle } from './vehicle.ts';

/** seconds of a round, and of the break after it */
const ROUND = 45, BREAK = 12;
/** how long one stays up and how soon the next one follows, as the round begins and as it ends; and how long he stays when nobody plays */
const STAY = [1.5, 0.9], GAP = [1.2, 0.9], IDLE = 2.8;
/** so many of them at once, and one more for the last so many seconds */
const CROWD = 2, RUSH = 18;
/** metres: how far a blow reaches, how near he must be for them to look out, and how far he may go before the round is off */
const REACH = 2.2, NEAR = 45, GONE = 30;
/** crowns for a mole and for one in a helmet, and what the neighbour wants for his pain */
const PAY = 20, PAY_HAT = 40, PAIN = 100;
/** the kebab: how near a hole, how long before they get wind of it, how long they reel, and when it works again */
const SNIFF = 2.6, WIND = 0.7, REEL = 3.5, AIRED = 8;
/** after a shot nobody looks out for so many seconds */
const FRIGHT = 3;
/** a blow that comes only so much too late is still a blow, and not a shot */
const LATE = 0.5;

const YELLOW = [1, 0.79, 0.1], RED = [0.95, 0.12, 0.08], WHITE = [1, 1, 1], GREEN = [1, 1.6, 0.6];
/** towards the camera */
const SOUTH = Math.PI / 2;

/** what so many moles in one round earn, each only once in a life */
const PRIZES: { at: number; give: (g: Game) => string }[] = [
  {
    at: 10,
    give: (g) => {
      if (g.arms.has('shovel')) {
        g.player.money += 200;
        return '10 krtků: lopatu už máš, tak +200 Kč.';
      }
      g.arms.give('shovel');
      return '10 krtků: lopata za věrnost. Za 20 je tisícovka.';
    },
  },
  {
    at: 20,
    give: (g) => {
      g.player.money += 1000;
      return '20 krtků: +1 000 Kč bez papírů. Za 30 jsou rachejtle.';
    },
  },
  {
    at: 30,
    give: (g) => {
      // (not into his hand: the first miss of the next round would blow him up)
      const held = g.arms.current;
      g.arms.give('rocket');
      g.arms.select(held);
      return '30 krtků: 3 rachejtle. Soused se radši stěhuje.';
    },
  },
];

/** a car nobody sits in, or his own, closes the whole patch. A wreck, or somebody driving about, only keeps down whoever is right under it */
const shuts = (v: Vehicle) => !v.wreck && (v.driver === 'none' || v.driver === 'player');

type Who = 'mole' | 'miner' | 'neighbour';

interface Hole {
  x: number;
  z: number;
  /** a miner has a helmet and takes two blows, the neighbour is no mole at all */
  who: Who;
  /** the helmet is still on */
  hat: boolean;
  /** how far out he is, 0..1, and how many seconds he stays; with none left he is on his way down */
  h: number;
  stay: number;
  /** seconds before anybody comes out of here again, and when the last one went down */
  wait: number;
  down: number;
  /** seconds of reeling left, also for one who cannot get out yet */
  sick: number;
}

/** a helmet knocked off, or a mole blown out of his hole */
interface Flung { hat: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; tip: number; spin: number; life: number }

export class Moles {
  /** seconds left of the round, 0 while there is none */
  left = 0;
  score = 0;
  /** the most in one round so far, and how many of the prizes are his already: both saved */
  best = 0;
  got = 0;
  /** they may look out right now, and he is standing among them: nothing may hang over the holes */
  awake = false;
  busy = false;
  readonly holes: Hole[];
  private g: Game;
  /** the middle of the patch */
  private mid: { x: number; z: number };
  private earned = 0;
  /** death or the police came in the middle of a round: it is settled outside the hospital or the station, or they would take his prizes as well */
  private owed = false;
  /** before a new round may start */
  private rest = 0;
  private next = 0;
  private fright = 0;
  /** the gas on its way down the holes, and when they have been aired */
  private wind = 0;
  private aired = 0;
  private flung: Flung[] = [];
  /** he has been told what to do, and which job or car it is that keeps them all down */
  private told = false;
  private why: object | null = null;
  private callAt = 0;
  /** what the old man thinks of the round, once the headline has been read */
  private verdict: { list: string[]; from: number } | null = null;
  /** what else there is to say about it, one thing after another */
  private notes: string[] = [];
  private noteWait = 0;
  /** the man next door, digging away */
  private digger = new Body(0.3, 0.3);
  private vest = neighbour();

  constructor(g: Game) {
    this.g = g;
    const { bed, holes } = g.city.moles;
    this.mid = { x: (bed.x0 + bed.x1) / 2, z: (bed.z0 + bed.z1) / 2 };
    this.holes = holes.map(({ x, z }) => ({ x, z, who: 'mole', hat: false, h: 0, stay: 0, wait: 0, down: -9, sick: 0 }));
    const d = this.digger;
    d.act = Act.Bat;
    d.place(0, 0, SOUTH);
    d.move = Move.Smash;
    d.swing = 1;
  }

  reset() {
    this.left = this.score = this.earned = this.best = this.got = 0;
    this.rest = this.next = this.fright = this.wind = this.aired = this.callAt = this.noteWait = 0;
    this.awake = this.busy = this.told = this.owed = false;
    this.flung = [];
    this.verdict = this.why = null;
    this.notes = [];
    for (const q of this.holes) q.h = q.stay = q.wait = q.sick = 0;
  }

  save() {
    return { best: this.best, got: this.got };
  }

  /** (an old save has nothing here, a damaged one may have anything) */
  load(data: { best?: unknown; got?: unknown } | null | undefined) {
    const whole = (v: unknown, max: number) => clamp(Math.floor(Number(v)) || 0, 0, max);
    this.best = whole(data?.best, 999);
    this.got = whole(data?.got, PRIZES.length);
  }

  /** what stands at the top of the display instead of the goal, '' for nothing */
  get caption() {
    return this.left > 0 ? `Krtci: ${this.score} · ${Math.ceil(this.left)} s` : '';
  }

  /** while there is something to whack the camera holds on to the patch: all nine holes in view and none of them under the bars along the top */
  look(x: number, z: number): [number, number] {
    const on = this.left > 0 || this.holes.some((q) => q.sick > 0);
    const hold = on && !this.g.player.vehicle ? 0.75 * (1 - smoothstep(8, 14, this.far)) : 0;
    return [lerp(x, this.mid.x, hold), lerp(z, this.mid.z - 2.8, hold)];
  }

  // ---------- what the hero does to them ----------

  /** a blow with whatever he holds. False: nobody within reach, or it is meant for somebody else */
  strike(id: WeaponId): boolean {
    const g = this.g, { x, z, a } = g.player;
    if (g.focus.ped && !g.focus.dead) return false;
    let best: Hole | null = null, least = Infinity, late = false;
    for (const q of this.holes) {
      const d = dist(x, z, q.x, q.z);
      if (d > REACH) continue;
      late ||= g.time - q.down < LATE;
      if (q.stay <= 0 || q.h < 0.35) continue;
      // of two he means the one in front of him
      const score = d + Math.abs(angleDiff(a, Math.atan2(q.z - z, q.x - x))) * 0.4;
      if (score < least) {
        least = score;
        best = q;
      }
    }
    if (best) {
      g.player.a = Math.atan2(best.z - z, best.x - x);
      g.audio.hitSound(id === 'shovel' || id === 'carp' ? id : 'fists');
      this.whack(best);
    } else if (late) g.audio.swing();
    return !!best || late;
  }

  /** he let one go. True by a hole: then he keeps quiet about it, his words would only hide them */
  smoke(x: number, z: number): boolean {
    const g = this.g;
    if (!this.awake || !this.holes.some((q) => dist(x, z, q.x, q.z) < SNIFF)) return false;
    if (g.time >= this.aired) {
      this.aired = g.time + AIRED;
      this.wind = WIND;
    }
    return true;
  }

  /** he fired a shot: all of them down. (The police fire all the time, they would never come up again) */
  scare(x: number, z: number) {
    if (dist(x, z, this.mid.x, this.mid.z) > NEAR) return;
    this.fright = FRIGHT;
    this.hide();
  }

  /** a bang throws them out, helmets and all, and every one counts */
  blast(x: number, z: number, radius: number) {
    if (!this.open || this.far > GONE) return;
    for (const q of this.holes) {
      if (dist(q.x, q.z, x, z) > radius) continue;
      if (q.stay <= 0) q.who = 'mole';
      if (q.hat && q.stay > 0) this.fling(q, true, 9);
      q.hat = false;
      if (q.who !== 'neighbour') this.fling(q, false, 12);
      this.whack(q);
    }
  }

  /** a kebab went over a counter: at this one the old man has something to say about it */
  sold(at: { x: number; z: number }): boolean {
    const { man } = this.g.city.moles;
    return dist(at.x, at.z, man.x, man.z) < 8 && this.say(MOLE_KEBAB, ALARM);
  }

  private whack(q: Hole) {
    const g = this.g, { fx, audio, player: p } = g;
    if (this.left <= 0) this.start();
    fx.shake = Math.min(1, fx.shake + 0.12);
    fx.bits(q.x, 1, q.z, 8, 0.35, 0.24, 0.15, 4);
    if (navigator.vibrate) navigator.vibrate(25);
    if (q.who === 'neighbour') {
      const pain = Math.min(p.money, PAIN);
      if (pain) this.pay(q, -pain);
      g.stats.fines += pain;
      audio.hurt();
      g.message(pain ? `To byl soused! Bolestné −${pain} Kč` : 'To byl soused! Stovku mu visíš.', 'bad');
      g.bark('brnak2', g.street.fresh(MOLE_NEIGHBOUR), () => ({ x: q.x, y: 1.8, z: q.z }), { prio: YOU });
      this.duck(q);
      return;
    }
    if (q.hat) {
      q.hat = false;
      q.stay += 0.7;
      this.fling(q, true, 7);
      audio.helmet();
      return;
    }
    this.score++;
    this.pay(q, q.who === 'miner' ? PAY_HAT : PAY);
    audio.squeak();
    fx.sparks(q.x, 0.9, q.z, 10);
    q.sick = 0;
    this.duck(q);
  }

  private pay(q: Hole, amount: number) {
    const g = this.g;
    g.player.money += amount;
    this.earned += amount;
    g.fx.money(q.x, q.z, amount);
    if (amount > 0) g.audio.coin();
  }

  // ---------- the round ----------

  private start() {
    const g = this.g;
    this.left = ROUND;
    this.score = this.earned = 0;
    g.audio.count(true);
    if (!this.holes.some((q) => q.sick > 0)) g.tonda(g.street.fresh(MOLE_TONDA));
  }

  /** cut short: somebody has a job for him, or he is dead or under arrest, and then the round is owed to him */
  private stop(owed: boolean) {
    this.left = 0;
    this.owed = owed;
    this.hide();
  }

  /** time is up, he has walked away or he is on his feet again: what he has got so far counts */
  private finish() {
    const g = this.g, { score, earned, best } = this;
    this.left = 0;
    this.owed = false;
    this.rest = BREAK;
    this.hide();
    const sum = `Krtků: ${score} · ${earned < 0 ? '−' : '+'}${Math.abs(earned).toLocaleString('cs-CZ')} Kč`;
    const record = best > 0 && score > best;
    if (!score) g.showBanner('PADLA!', 'Ani jeden. Krtci tě zvolili předsedou SVJ.', 'bad');
    else if (record) g.showBanner('NOVÝ REKORD!', `${sum} · dosud ${best}`, 'good');
    else g.showBanner('PADLA!', `${sum} · rekord ${Math.max(best, score)}`, 'info');
    // (time enough to read it, whatever its colour)
    if (g.banner) g.banner.t = 4;
    if (record) g.audio.success();
    else g.audio.hooter();
    this.verdict = { list: record || score >= PRIZES[0].at ? MOLE_GOOD : MOLE_BAD, from: g.time + 1.8 };
    // the first round that went well gets into the news (after the headline, they would lie one over the other)
    if (score >= PRIZES[0].at && best < PRIZES[0].at) g.news(NEWS_MOLES, 4.2);
    this.best = Math.max(best, score);
    // all of it is his at once and saved; it only waits to be announced
    for (; this.got < PRIZES.length && score >= PRIZES[this.got].at; this.got++) this.notes.push(PRIZES[this.got].give(g));
    this.noteWait = 0.3;
    g.save();
  }

  /** first the headline, soon after it a word from the window, and once the headline is gone the prizes, one after another */
  private announce(dt: number) {
    const g = this.g;
    if (g.over) return;
    // (nobody shouts after somebody who has gone)
    if (this.far > GONE) this.verdict = null;
    const v = this.verdict;
    if (v && g.time >= v.from && (this.say(v.list, REACT) || g.time > v.from + 5)) {
      this.verdict = null;
      this.callAt = g.time + 25;
    }
    if (!this.notes.length || g.banner || (this.noteWait -= dt) > 0) return;
    g.message(this.notes.shift()!, 'good');
    g.audio.pickup();
    this.noteWait = 3.4;
  }

  // ---------- the holes ----------

  /** from the hero to the middle of the patch */
  private get far() {
    const { x, z } = this.g.player;
    return dist(x, z, this.mid.x, this.mid.z);
  }

  /** he is about, alive, with nothing better to do, and they are not having their break */
  private get open() {
    return !this.g.over && !this.g.missions.active && this.rest <= 0 && this.far < NEAR;
  }

  /** the car that closes the patch */
  private get parked(): Vehicle | undefined {
    const { x0, z0, x1, z1 } = this.g.city.moles.bed;
    return this.g.vehicles.find((v) => shuts(v) && Math.abs(v.x - this.mid.x) < 12 && Math.abs(v.z - this.mid.z) < 12
      && v.circles().some(([x, z, r]) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r));
  }

  /** there is a wreck on it, or somebody drives over it or has stopped there */
  private covered(q: Hole) {
    return this.g.vehicles.some((v) => !shuts(v) && Math.abs(v.x - q.x) < 6 && Math.abs(v.z - q.z) < 6 && v.distanceTo(q.x, q.z) < 0.8);
  }

  /** nobody can get out: he stands on it, it burns or something covers it */
  private stuck(q: Hole) {
    const { player: p, arms } = this.g;
    return dist(p.x, p.z, q.x, q.z) < 1.1 || arms.fires.some((f) => dist(f.x, f.z, q.x, q.z) < 3) || this.covered(q);
  }

  /** he is right among them */
  private get beside() {
    const { x, z } = this.g.player;
    return this.holes.some((q) => dist(x, z, q.x, q.z) < 4);
  }

  private pop(q: Hole, stay: number, who: Who = 'mole') {
    const { fx, audio, camX, camZ } = this.g;
    q.who = who;
    q.hat = who === 'miner';
    q.stay = stay;
    for (let i = 0; i < 3; i++) fx.dust(q.x, q.z, 0.4, 0.28, 0.18);
    audio.peek(dist(q.x, q.z, camX, camZ));
  }

  private duck(q: Hole) {
    if (q.stay > 0) q.down = this.g.time;
    q.stay = 0;
    q.wait = rnd(0.5, 1.4);
  }

  private hide() {
    this.wind = 0;
    for (const q of this.holes) {
      this.duck(q);
      q.sick = 0;
    }
  }

  /** the gas has got down to them: all nine come up for air */
  private rout() {
    const g = this.g;
    g.message('Únik plynu! Celé SVJ vybíhá z děr.', 'good');
    for (const q of this.holes) {
      q.sick = REEL;
      if (q.stay > 0 && q.who !== 'neighbour') {
        if (q.hat) this.fling(q, true, 7);
        q.who = 'mole';
        q.hat = false;
        q.stay = REEL;
      } else this.duck(q);
      for (let i = 0; i < 5; i++)
        g.fx.add({ x: q.x + rnd(-0.6, 0.6), y: 0.5, z: q.z + rnd(-0.6, 0.6), vy: rnd(1, 2.2), life: rnd(0.8, 1.6), size: 0.7, grow: 0.8, r: 0.48, g: 0.68, b: 0.1, a: 0.5, drag: 0.4 });
    }
  }

  private fling(q: Hole, hat: boolean, up: number) {
    this.flung.push({ hat, x: q.x, y: hat ? 1.4 : 0.4, z: q.z, vx: rnd(-4, 4), vy: up * rnd(0.9, 1.15), vz: rnd(-4, 4), a: rnd(0, 6), tip: 0, spin: rnd(7, 11), life: hat ? 2.2 : 1.7 });
  }

  update(dt: number) {
    const g = this.g, { x, z } = g.player, { bed } = g.city.moles;
    this.rest -= dt;
    this.fright -= dt;
    if (this.left > 0 && (g.over || g.missions.active)) this.stop(!!g.over);
    if (!g.over && (this.owed || (this.left > 0 && this.far > GONE))) this.finish();
    const open = this.open, car = open ? this.parked : undefined, awake = open && !car;
    if (this.awake && !awake) this.hide();
    this.awake = awake;
    this.busy = awake && (this.left > 0 || (x > bed.x0 - 1.5 && x < bed.x1 + 1.5 && z > bed.z0 - 1.5 && z < bed.z1 + 1.5));
    for (const q of this.holes) this.move(q, dt);
    this.digger.blown = 0.5 + 0.5 * Math.sin(g.time * 9);
    this.fly(dt);
    this.announce(dt);
    this.explain(car);
    if (this.left > 0) this.clock(dt);
    // (the round may have ended just now)
    if (!awake || this.rest > 0) return;
    if (this.wind > 0 && (this.wind -= dt) <= 0) this.rout();
    this.advise();
    if (this.fright <= 0 && (this.next -= dt) <= 0) this.lure();
  }

  private move(q: Hole, dt: number) {
    q.wait -= dt;
    if (q.stay > 0 && this.covered(q)) this.duck(q);
    if (q.sick > 0) {
      q.sick -= dt;
      // (whoever stands on the hole has to step aside first)
      if (q.stay <= 0 && q.h <= 0 && !this.stuck(q)) this.pop(q, q.sick);
    }
    if (q.stay <= 0) q.h = Math.max(0, q.h - dt * 8);
    else {
      q.h = Math.min(1, q.h + dt * 7);
      if (q.stay <= dt) this.duck(q);
      else q.stay -= dt;
    }
  }

  private clock(dt: number) {
    const before = Math.ceil(this.left);
    this.left -= dt;
    if (this.left <= 0) return this.finish();
    // the last three seconds are counted aloud
    const now = Math.ceil(this.left);
    if (now < before && now <= 3) this.g.audio.count(false);
  }

  /** somebody looks out */
  private lure() {
    const on = this.left > 0, end = on ? 1 - this.left / ROUND : 0;
    this.next = on ? lerp(GAP[0], GAP[1], end) * rnd(0.7, 1.3) : rnd(0.7, 1.6);
    const up = this.holes.filter((q) => q.stay > 0);
    if (up.length >= CROWD + (on && this.left < RUSH ? 1 : 0)) return;
    const free = this.holes.filter((q) => q.stay <= 0 && q.h <= 0 && q.wait <= 0 && !this.stuck(q));
    if (!free.length) return;
    const r = Math.random();
    const who = on && r < 0.1 && !up.some((q) => q.who === 'neighbour') ? 'neighbour' : r < 0.32 ? 'miner' : 'mole';
    this.pop(pick(free), on ? lerp(STAY[0], STAY[1], end) : IDLE, who);
  }

  /** why nobody looks out, for whoever waits among the holes: once for every job and every car, and again only when he has been away */
  private explain(car: Vehicle | undefined) {
    const g = this.g, v = g.player.vehicle, why = g.missions.active ?? car ?? null;
    if (this.far > GONE) this.why = null;
    // (whoever only drives across is not waiting for anybody)
    if (!why || why === this.why || g.over || (v && v.speed > 2) || !this.beside) return;
    this.why = why;
    g.message(why === car ? 'Auto na záhonu? Krtci nejsou blbí.' : 'Krtci mají zavřeno. Nejdřív dodělej úkol.', 'info');
  }

  /** what a newcomer hears from the window, and what he should know once he stands by a hole */
  private advise() {
    const g = this.g, p = g.player, { man } = g.city.moles;
    if (p.vehicle || this.left > 0) return;
    if (!this.told && !this.best && this.beside) {
      this.told = true;
      g.message('Mlať krtky po hlavě! Červenou helmu ne.', 'info');
    }
    if (!this.busy && g.time >= this.callAt && dist(p.x, p.z, man.x, man.z) < 14 && this.say(MOLE_CALL, REACT)) this.callAt = g.time + rnd(20, 30);
  }

  /** the old man in the window; on a narrow display he may be past the edge, and then his words wait there */
  private say(list: string[], prio: number): boolean {
    const g = this.g, { man } = g.city.moles;
    const mouth = () => {
      // (a third of the town in view to each side of the middle is safely on the display, however it is held)
      const { minX, maxX } = g.renderer.view;
      return { x: Math.min(man.x, g.camX + (maxX - minX) * 0.34), y: 2.1, z: man.z };
    };
    return g.bark('strejc3', g.street.fresh(list), mouth, { prio }) !== false;
  }

  /** what flies through the air comes down again; a mole digs himself in where he lands */
  private fly(dt: number) {
    let n = 0;
    for (const f of this.flung) {
      f.life -= dt;
      f.vy -= 16 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      f.tip += f.spin * dt;
      if (f.y < 0.1) {
        f.y = 0.1;
        f.vy *= -0.4;
        f.vx *= 0.6;
        f.vz *= 0.6;
        f.spin *= 0.5;
      }
      if (f.life > 0) this.flung[n++] = f;
      else for (let i = 0; i < 3; i++) this.g.fx.dust(f.x, f.z, 0.4, 0.28, 0.18);
    }
    this.flung.length = n;
  }

  // ---------- drawing ----------

  draw(inst: Instances, put: (it: Instanced, ...f: number[]) => void, person: DrawPerson) {
    const { time } = this.g;
    // x y z angle, colour, damage, and then as for something held in a hand: tipped by so much and leaning to the side
    const one = (it: Instanced, x: number, y: number, z: number, a: number, c: number[], tip = 0, lean = 0) => put(it, x, y, z, a, c[0], c[1], c[2], 0, -1, tip, 0, lean);
    for (const q of this.holes) {
      if (q.h <= 0) continue;
      if (q.who === 'neighbour') {
        // down to his waist in the hole, in his vest, digging away
        person(this.digger, this.vest, q.x, -2.5 + q.h * 1.75, q.z, 'shovel');
        one(inst.helmet, crown.x, crown.y, crown.z, SOUTH, RED);
        continue;
      }
      const sick = q.sick > 0, y = -1.75 + q.h * 1.85;
      const a = sick ? time * 5 + q.x : SOUTH + 0.5 * Math.sin(q.x * 7 + time * 2);
      const lean = sick ? 0.3 * Math.sin(time * 7 + q.z) : 0;
      one(inst.mole, q.x, y, q.z, a, sick ? GREEN : WHITE, 0, lean);
      if (q.hat) one(inst.helmet, q.x, y + HAT_ON, q.z, a, YELLOW);
    }
    for (const f of this.flung) one(f.hat ? inst.helmet : inst.mole, f.x, f.y, f.z, f.a, f.hat ? YELLOW : WHITE, f.tip);
  }
}
