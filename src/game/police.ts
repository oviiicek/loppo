/** wanted level and police chases */
import { angleDiff, clamp, dist } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import { WEAPONS } from './arms.ts';
import { COP_CARP, COP_GUN, COP_SHOUTS, NARR, type VoiceId } from './dialogue.ts';
import { voiceOf, type Ped } from './peds.ts';
import { ALARM } from './street.ts';
import { HS, laneOffset, VS } from '../world/layout.ts';
import type { Game, Toast } from './game.ts';
import { Hunt } from './hunt.ts';
import { newAi, steerTo } from './traffic.ts';
import type { Vehicle } from './vehicle.ts';

/** the heat each star takes. The first comes soon, or nobody would drive out for a stolen car */
const LEVELS = [20, 100, 230, 420, 680];
const HOTTEST = 820;
/** one act brings one star at most, and the next star has to wait so many seconds */
const PAUSE = 5;
/** for less heat than this nobody rings them up: a dent makes them angrier, but it does not tell them where he is */
const WORTH = 12;
/** metres round the place where he was last seen that they search, for each star */
const CIRCLE = [70, 90, 110, 140, 190];
/** how often the next car may come from where he is heading and cut him off, and not only from behind */
const AHEAD = [0, 0.15, 0.5, 1, 1];
/** seconds: from the call until the first car sets out (the way takes it about as long again), until they have lost him once nobody sees him, and out of the circle until they give up */
const CALL = 4.5, MEMORY = 1, GONE = 2.5;
/** on the square so many at once go after him, the others wait at its corners: all of them in there would be too much */
const HEELS = 2;
/** metres a second: how fast they dare to go between the stalls */
const CAREFUL = 12;

interface Place { x: number; z: number }
interface Chase {
  nodes: Place[];
  repath: number;
  stuck: number;
  reverse: number;
  deployed: boolean;
  shot: number;
  waits: boolean;
  /** while they have to look for him: where this one looks, and the clue that sent it out; on its way to the place itself it hurries */
  goal: Place;
  clue: number;
  hurry: boolean;
  /** seconds until it gives that up, and how long it stands there and looks round */
  patience: number;
  stands: number;
}

export class Wanted {
  heat = 0;
  /** seconds since an officer saw him. While they only know that something has happened, it starts once somebody has come there */
  unseen = 0;
  /** an officer has seen him; before that it was only a passer-by who rang them up */
  known = false;
  /** the middle of the circle: where he was last seen, by an officer or by whoever rang */
  private spot: Place = { x: 0, z: 0 };
  /** goes up whenever that changes, so that everybody notices */
  clue = 0;
  /** seconds since the call, whether anybody has come and has really had him before his eyes, and how long he has been out of the circle */
  private called = 0;
  private arrived = false;
  private met = false;
  private away = 0;
  /** when the last star came */
  private rose = -999;
  private g: Game;
  private timer = 0;
  private bustTimer = 0;
  private chases = new WeakMap<Vehicle, Chase>();
  /** the way across the square, one for all of them, and only while he is out there */
  private hunt: Hunt;
  private hunting = false;
  private look = 0;

  constructor(g: Game) {
    this.g = g;
    this.hunt = new Hunt(g.city);
  }

  get stars(): number {
    let s = 0;
    for (const l of LEVELS) if (this.heat >= l) s++;
    return s;
  }
  /** nobody has him in sight, so they have to look for him: the stars blink */
  get lost() {
    return this.stars > 0 && !this.after;
  }
  /** they are at his heels (and for a moment longer they know which way he went) */
  private get after() {
    return this.known && this.unseen <= MEMORY;
  }
  /** where they look for him, null when nobody does */
  get ring(): (Place & { r: number }) | null {
    const stars = this.stars;
    return stars ? { x: this.spot.x, z: this.spot.z, r: CIRCLE[stars - 1] } : null;
  }
  get pressure() {
    return this.bustTimer / 2.2;
  }

  /** does an officer on his ordinary walk leave it for this? Not for something that happened streets away */
  calls(o: Place): boolean {
    const ring = this.ring;
    return !!ring && dist(o.x, o.z, ring.x, ring.z) < ring.r;
  }

  /** something illegal happened; it only counts if somebody saw it. `witnessed`: it was done to an officer, and he knows by whom */
  crime(amount: number, x: number, z: number, witnessed = false) {
    const g = this.g;
    const cop = this.cops().some((v) => dist(v.x, v.z, x, z) < 50);
    const seen = witnessed || cop || g.peds.list.some((p) => p.state !== 'down' && p.state !== 'dead' && dist(p.x, p.z, x, z) < 30) || g.vehicles.some((v) => v.driver === 'ai' && dist(v.x, v.z, x, z) < 30);
    // (and what burns down or blows up when he is streets away by then is no longer put down to him)
    if (!seen || (!witnessed && !this.known && dist(g.player.x, g.player.z, x, z) > CIRCLE[0])) return;
    const before = this.stars, most = g.time - this.rose < PAUSE ? before : before + 1;
    const cap = most < LEVELS.length ? LEVELS[most] - 1 : HOTTEST;
    this.heat = Math.max(this.heat, Math.min(cap, this.heat + amount * (cop ? 1.5 : 1)));
    const stars = this.stars, more = stars > before;
    if (!stars) return;
    if (more) this.star();
    if (witnessed || this.sees()) this.sighted();
    else if (more || amount >= WORTH) {
      // a passer-by has rung them up: this is where they will go and look, all over again
      if (!before) this.called = this.timer = 0;
      this.arrived = false;
      this.unseen = Math.min(this.unseen, MEMORY + 0.01);
      this.place(x, z);
    }
  }

  private star() {
    this.rose = this.g.time;
    this.g.audio.wanted();
  }

  /** they know about him at once, whoever saw it */
  setStars(n: number) {
    if (n > this.stars) {
      this.heat = LEVELS[n - 1] + 8;
      this.star();
    }
    if (this.stars) this.sighted();
  }

  private place(x: number, z: number) {
    this.spot.x = x;
    this.spot.z = z;
    this.clue++;
    this.away = 0;
  }

  /** an officer has him in sight, and the radio tells the others */
  private sighted() {
    const { x, z } = this.g.player;
    this.known = true;
    this.unseen = 0;
    this.place(x, z);
  }

  clear() {
    this.heat = 0;
    this.unseen = 0;
    this.bustTimer = 0;
    this.hunting = false;
    this.known = this.arrived = this.met = false;
    this.called = this.away = 0;
    this.rose = -999;
    for (const v of this.cops()) this.standDown(v);
  }

  /** he is out of the circle, or they have looked for him long enough */
  private shake() {
    const g = this.g, known = this.known;
    this.clear();
    if (g.missions.hunted) return;
    g.message(known ? 'Setřásl jsi je!' : 'Nikdo tě neviděl. Klid.', 'good');
    if (known) g.narrate(NARR.escaped);
    g.missions.onEscaped();
  }

  private standDown(v: Vehicle) {
    const roads = this.g.city.roads;
    v.siren = false;
    v.driver = 'ai';
    const n = roads.nodes[roads.nearest(v.x, v.z)];
    v.ai = newAi('cruise', n.id, n.links[0]);
    v.ai.path = [{ x: n.x, z: n.z, speed: 9 }];
    v.keep = false;
  }

  cops() {
    return this.g.vehicles.filter((v) => v.driver === 'cop' && !v.wreck);
  }

  /** what an officer shouts depends on what you are holding */
  shout(): string {
    const g = this.g;
    const id = g.arms.active;
    if (g.player.vehicle || id === 'fists' || id === 'paint') return g.street.fresh(COP_SHOUTS);
    // (a chase can last minutes and there is little to say about a carp: every other shout is a common one)
    if (id === 'carp') return g.street.fresh(Math.random() < 0.5 ? COP_CARP : COP_SHOUTS);
    return g.street.fresh(WEAPONS[id].kind === 'melee' ? COP_SHOUTS : COP_GUN);
  }

  private shoutAgain = 0;
  /** how it works he is told only once */
  private told = new Set<string>();
  private hint(text: string, kind: Toast['kind']) {
    if (this.told.has(text)) return;
    this.told.add(text);
    this.g.message(text, kind);
  }

  /** one officer at a time, and not all the time */
  holler(text: string, follow: () => { x: number; y: number; z: number } | null, megaphone = false, voice: VoiceId = pick<VoiceId>(['cop', 'cop2'])) {
    const g = this.g;
    if (g.time < this.shoutAgain) return;
    if (g.bark(voice, text, follow, { bad: true, prio: ALARM, fx: megaphone ? 'mega' : 'street' }) !== false) this.shoutAgain = g.time + rnd(6, 10);
  }

  bust() {
    this.bustTimer = 0;
    this.g.arrest();
  }

  /**
   * A patrol car turns up just out of sight, somewhere along a street near the place. While they only go by what somebody told
   * them, it is a little further off and on the side where he is not.
   */
  private spawn() {
    const g = this.g;
    const p = g.player;
    const { x: sx, z: sz } = this.spot, from = this.known ? 50 : 65, ahead = Math.random() < AHEAD[this.stars - 1];
    const free: (Place & { a: number })[] = [];
    for (const [a, b] of this.pieces())
      for (let k = 0.05; k < 1; k += 0.1) {
        const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, d = dist(x, z, sx, sz);
        if (d < from || d > 100 || dist(x, z, p.x, p.z) < (this.known ? from : d) || g.visible(x, z, 5) || g.city.col.solid(x, z, 1.4)) continue;
        if ((!ahead && (x - p.x) * p.vx + (z - p.z) * p.vz > 0) || g.vehicles.some((v) => dist(v.x, v.z, x, z) < 8)) continue;
        // facing whichever way along the street leads there
        const towards = (b.x - a.x) * (sx - x) + (b.z - a.z) * (sz - z) > 0 ? 1 : -1;
        free.push({ x, z, a: Math.atan2((b.z - a.z) * towards, (b.x - a.x) * towards) });
      }
    if (!free.length) return;
    const { x, z, a } = pick(free), v = g.spawnVehicle('policie', x, z, a);
    v.vx = Math.cos(a) * 10;
    v.vz = Math.sin(a) * 10;
    this.enlist(v);
  }

  private enlist(v: Vehicle) {
    v.driver = 'cop';
    v.siren = true;
    v.ai = newAi('chase', 0, 0);
    this.chases.set(v, { nodes: [], repath: 0, stuck: 0, reverse: 0, deployed: false, shot: 2.5, waits: false, goal: this.spot, clue: -1, hurry: true, patience: 0, stands: 0 });
  }

  /**
   * Does any officer see him? As long as they are at his heels his steps give him away round a corner, and his engine a
   * street further. Once they have to look for him a wall is a wall, unless he drives by right behind it.
   */
  private sees(): boolean {
    const g = this.g, p = g.player, pv = p.vehicle, { col } = g.city, after = this.after;
    const near = after ? (pv ? 26 : 14) : pv && pv.speed > 4 ? 16 : 4, far = after ? 60 : 45;
    for (const v of g.vehicles) {
      if (v.type !== 'policie' || (v.driver !== 'cop' && v.driver !== 'ai') || v.wreck || v.blind > 0) continue;
      const d = dist(v.x, v.z, p.x, p.z);
      if (d < near || (d < far && col.clear(v.x, v.z, p.x, p.z, 0.2))) return true;
    }
    return g.peds.list.some((o) => {
      if (!o.cop || o.state === 'down' || o.state === 'dead') return false;
      const d = dist(o.x, o.z, p.x, p.z);
      return d < 24 && (d < (after ? (pv ? 24 : 10) : 3) || col.clear(o.x, o.z, p.x, p.z, 0.15));
    });
  }

  update(dt: number) {
    const g = this.g;
    const p = g.player;
    const stars = this.stars;
    if (!stars) {
      this.heat = Math.max(0, this.heat - 1.2 * dt);
      this.bustTimer = 0;
      for (const v of this.cops()) this.standDown(v);
      return;
    }
    const cops = this.cops();
    const afoot = !p.vehicle;
    if (this.sees()) {
      this.met = true;
      this.sighted();
    } else {
      this.called += dt;
      // (should nobody get there, they give it up as well)
      if (this.known || this.arrived || this.called > 20) this.unseen += dt;
      if (this.after) this.place(p.x, p.z);
      const { x, z, r } = this.ring!;
      this.away = dist(p.x, p.z, x, z) > r ? this.away + dt : 0;
      if (this.away > GONE || this.unseen > (afoot ? 7 + stars * 2.5 : 10 + stars * 3.5)) return this.shake();
    }
    if (this.lost && this.met) this.hint('Ztratili tě! Ven z kruhu, nebo se schovej.', 'good');
    else if (this.known && afoot) this.hint('Drž BĚH a zmiz jim z očí!', 'info');
    // (a moment later: a car he gets into has a notice of its own, and on the road only the latest one is shown)
    else if (!this.known && this.called > 0.7) this.hint('Někdo to práskl. Zmiz z kruhu, než přijedou!', 'bad');

    if ((this.known || this.called > CALL) && (this.timer -= dt) <= 0) {
      this.timer = 3 - stars * 0.3;
      // (one that waits for its officer somewhere behind a man on foot does not count any more)
      const behind = (v: Vehicle) => (afoot && this.chases.get(v)?.deployed ? dist(v.x, v.z, this.spot.x, this.spot.z) : 0);
      const short = () => this.cops().filter((v) => behind(v) < 65).length < stars;
      // patrol cars in traffic join in, others arrive from further away
      for (const v of g.vehicles) if (v.type === 'policie' && v.driver === 'ai' && !v.wreck && dist(v.x, v.z, this.spot.x, this.spot.z) < 60 && short()) this.enlist(v);
      if (this.unseen < 6 && short()) this.spawn();
      // drop cars that were left hopelessly behind
      for (const v of cops) if ((behind(v) > 90 || dist(v.x, v.z, p.x, p.z) > 170) && !g.visible(v.x, v.z, 10)) g.removeVehicle(v);
    }

    this.look -= dt;
    if (!Hunt.open(this.spot.x, this.spot.z)) this.hunting = false;
    else if (!this.hunting || this.look <= 0) this.search();

    let nearest = Infinity;
    for (const v of this.cops()) {
      nearest = Math.min(nearest, v.distanceTo(p.x, p.z));
      this.drive(v, dt, stars);
    }
    if (p.vehicle && p.vehicle.speed < 2 && nearest < 3.6 && this.after) this.bustTimer += dt;
    else this.bustTimer = Math.max(0, this.bustTimer - dt * 1.5);
    if (this.bustTimer > 2.2) this.bust();
  }

  /** he is on the square: which way is it to him, and who goes in? */
  private search() {
    const pv = this.g.player.vehicle, { x, z } = this.spot, lead = pv && this.after ? 0.4 : 0;
    this.look = 0.5;
    this.hunting = this.hunt.seek(x + (pv?.vx ?? 0) * lead, z + (pv?.vz ?? 0) * lead);
    if (!this.hunting) return;
    const far = (v: Vehicle) => (Hunt.outside(v.x, v.z) ? this.hunt.far(v) : 0);
    let sent = 0;
    for (const v of this.cops().sort((a, b) => far(a) - far(b))) {
      const ch = this.chases.get(v);
      // (after a man on foot one that has let its officer out does not count any more)
      if (ch) ch.waits = (!!pv || !ch.deployed) && sent++ >= HEELS && far(v) > 0;
    }
  }

  /** nobody sees him: where does this one look? At the place itself first, then in one street of the circle after another */
  private lookout(v: Vehicle, ch: Chase, dt: number): Place {
    const send = (goal: Place, hurry: boolean) => Object.assign(ch, { goal, hurry, nodes: [], patience: hurry ? 14 : 10 });
    if (ch.clue !== this.clue) {
      ch.clue = this.clue;
      ch.stands = 0;
      send(this.hunting ? { ...this.spot } : this.kerb(), true);
    }
    ch.patience -= dt;
    const { x, z } = ch.goal, waits = ch.waits && this.hunting;
    const here = dist(v.x, v.z, x, z) < 12 && this.g.city.col.clear(v.x, v.z, x, z, 0.45);
    if (!here && ch.patience > 0 && !(ch.hurry && waits)) return ch.goal;
    if (ch.hurry && !waits) {
      // this is it, or as near to it as a car gets. On the square it stays: there is enough to be seen from there
      this.arrived = true;
      ch.stands = Hunt.outside(v.x, v.z) ? rnd(1.5, 2.5) : 99;
    }
    send(this.anywhere(v), false);
    return ch.goal;
  }

  /** the streets, a piece at a time */
  private *pieces(): Generator<[a: Place, b: Place]> {
    const { nodes } = this.g.city.roads;
    for (const a of nodes) for (const id of a.links) if (id > a.id) yield [a, nodes[id]];
  }

  /** the place in a street that is nearest to where he was seen: no car gets any nearer */
  private kerb(): Place {
    const { x, z } = this.spot;
    let best = Infinity, at = { x, z };
    for (const [a, b] of this.pieces()) {
      const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = dist(x, z, a.x + dx * t, a.z + dz * t);
      if (d >= best) continue;
      best = d;
      at = { x: a.x + dx * t, z: a.z + dz * t };
    }
    return at;
  }

  /** some place in the streets of the circle, not right here, and not where somebody else is going */
  private anywhere(v: Vehicle): Place {
    const { x, z, r } = this.ring!;
    const others = this.cops().filter((o) => o !== v).map((o) => this.chases.get(o)?.goal);
    const free: Place[] = [];
    for (const [a, b] of this.pieces())
      for (const k of [0, 0.25, 0.5, 0.75, 1]) {
        const q = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
        if (dist(q.x, q.z, x, z) < r * 0.9 && dist(q.x, q.z, v.x, v.z) > 25 && !others.some((o) => o && dist(o.x, o.z, q.x, q.z) < 30)) free.push(q);
      }
    return free.length ? pick(free) : this.kerb();
  }

  /** the way to a place in the street he is in: on the right when he looks round, in the middle when he hurries, but never on the rails */
  private lane(v: Vehicle, to: Place, hurry: boolean): Place {
    const dx = to.x - v.x, dz = to.z - v.z, across = Math.abs(dx) > Math.abs(dz);
    const street = (across ? HS : VS).find((s) => Math.abs(s.c - (across ? to.z : to.x)) < 1);
    if (!street) return to;
    const off = !hurry ? laneOffset(street) : street.tram ? 2.8 : 0;
    return across ? { x: v.x + clamp(dx, -14, 14), z: street.c + Math.sign(dx) * off } : { x: street.c - Math.sign(dz) * off, z: v.z + clamp(dz, -14, 14) };
  }

  /** one of the two gets out and goes on by foot */
  private letOut(v: Vehicle, ch: Chase): Ped | null {
    if (ch.deployed) return null;
    ch.deployed = true;
    // (his mate stays behind the wheel)
    const { doors, peds } = this.g, side = doors.clear(v, doors.beside(v, 1)) ? 1 : 0;
    const cop = peds.make(...doors.beside(v, side), true);
    cop.state = 'walk';
    doors.leave(cop, v, side);
    return cop;
  }

  private drive(v: Vehicle, dt: number, stars: number) {
    const g = this.g;
    const p = g.player;
    let ch = this.chases.get(v);
    if (!ch) {
      this.enlist(v);
      ch = this.chases.get(v)!;
    }
    if (v.blind > 0) {
      v.throttle = 0;
      v.brake = v.forwardSpeed > 1 ? 0.6 : 0;
      v.steer = Math.sin(g.time * 3 + v.id);
      return;
    }
    // to the man himself while anybody sees him, else to wherever this one looks for him
    const lost = this.lost, at = lost ? this.lookout(v, ch, dt) : p;
    if (lost && ch.stands > 0) {
      ch.stands -= dt;
      steerTo(v, at.x, at.z, 0);
      if (!p.vehicle && v.speed < 3) this.letOut(v, ch);
      return;
    }
    const pv = lost ? null : p.vehicle;
    const d = dist(v.x, v.z, at.x, at.z);
    const lead = clamp(d / 35, 0, 0.7);
    let tx = at.x + (pv ? pv.vx * lead : 0), tz = at.z + (pv ? pv.vz * lead : 0);
    let speed: number;
    const direct = d < 55 && g.city.col.clear(v.x, v.z, at.x, at.z, 1.1);
    // (well below what the car can do: with five stars a little faster than an ordinary one, with one a little slower)
    const top = v.spec.top * (0.62 + stars * 0.045);
    // on the square there is always something in between: a car goes round it, and is there as soon as its officer can walk the rest
    const map = this.hunting && !direct && (!lost || ch.hurry) ? this.hunt : null;
    const there = !!map && !pv && d < 14 && g.city.col.clear(v.x, v.z, at.x, at.z, 0.45);
    const on = there ? null : map?.ahead(v.x, v.z);
    if (on) {
      ch.nodes = [];
      ch.repath = 0;
      tx = on.x;
      tz = on.z;
      const out = Hunt.outside(v.x, v.z);
      speed = clamp(3 + dist(v.x, v.z, tx, tz) * 0.8, 6, out ? top * 0.85 : CAREFUL);
      if (ch.waits) speed = Math.min(speed, Math.max(0, out - 2));
    } else if (direct || there) {
      ch.nodes = [];
      ch.repath = 0;
      if (lost) {
        speed = clamp((d - 4) * 1.2, 4, top);
        ({ x: tx, z: tz } = this.lane(v, at, ch.hurry));
      } else if (!pv) {
        // (it pulls up as soon as it is near: behind a man who runs it would roll for ever)
        speed = d < (ch.deployed ? 9 : 16) || there ? 0 : 14;
        const cop = d < 20 && v.speed < 3 ? this.letOut(v, ch) : null;
        if (cop) this.holler(this.shout(), () => (cop.gone ? null : { x: cop.x, y: 2.6, z: cop.z }), false, voiceOf(cop));
      } else {
        // right up to him once he has stopped; for one star or two they only keep behind him, from three up they ram him
        const ps = pv.speed;
        speed = ps < 3 ? clamp((d - 5.3) * 1.2, 0, top) : stars > 2 ? top : clamp(ps + (d - 16 + stars * 3) * 0.5, 6, top);
      }
    } else {
      ch.repath -= dt;
      const roads = g.city.roads;
      if (ch.repath <= 0 || !ch.nodes.length) {
        ch.repath = 1.4;
        const from = roads.nearest(v.x, v.z), to = map ? map.gate(v).id : roads.nearest(at.x, at.z);
        ch.nodes = roads.path(from, to).map((id) => roads.nodes[id]);
        // do not turn back to a crossroads we have already passed on the way to the next one, or from the last one to him
        // (only in the street that leads on from there: in any other one it is still ahead)
        const a = ch.nodes[0], b = ch.nodes[1] ?? at, l = dist(a.x, a.z, b.x, b.z) || 1, ux = (b.x - a.x) / l, uz = (b.z - a.z) / l;
        if ((v.x - a.x) * ux + (v.z - a.z) * uz > 0 && Math.abs((v.x - a.x) * uz - (v.z - a.z) * ux) < 12) ch.nodes.shift();
      }
      while (ch.nodes.length && dist(v.x, v.z, ch.nodes[0].x, ch.nodes[0].z) < 9) ch.nodes.shift();
      const wp = ch.nodes[0] ?? at;
      ({ x: tx, z: tz } = lost ? this.lane(v, wp, ch.hurry) : wp);
      const turning = Math.abs(angleDiff(v.a, Math.atan2(tz - v.z, tx - v.x)));
      const near = dist(v.x, v.z, wp.x, wp.z);
      speed = turning > 0.5 ? 9 : near < 22 && ch.nodes.length > 1 ? 13 : top * 0.85;
    }

    // whoever looks for somebody does not race; and while his mate runs after a man on foot, the driver keeps to their pace
    if (!p.vehicle && ch.deployed) speed = Math.min(speed, 6);
    else if (lost && !ch.hurry) speed = Math.min(speed, 12);

    // the loudspeaker, and from four stars up a sidearm out of the window
    if (!lost && d < 24 && Math.random() < dt * 0.09) this.holler(this.shout(), () => (v.dead ? null : { x: v.x, y: 3.2, z: v.z }), true);
    ch.shot -= dt;
    if (!lost && stars >= 4 && ch.shot <= 0 && d < 20 && !g.over && g.city.col.clear(v.x, v.z, p.x, p.z, 0.15)) {
      ch.shot = 2 + Math.random() * 2;
      g.copShot(v.x, v.z, stars - 3);
    }

    if (ch.reverse > 0) {
      ch.reverse -= dt;
      v.throttle = 0;
      v.brake = 1;
      v.steer = -Math.sign(angleDiff(v.a, Math.atan2(tz - v.z, tx - v.x)) || 1);
      return;
    }
    steerTo(v, tx, tz, speed);
    // and the fewer stars, the lighter their foot
    v.throttle *= 0.8 + stars * 0.04;
    // feel for walls ahead (the way across the square keeps clear of them)
    const look = 4 + v.speed * 0.32;
    const probe = (off: number) => !on && g.city.col.solid(v.x + Math.cos(v.a + off) * look, v.z + Math.sin(v.a + off) * look, 0.9);
    const L = probe(-0.45), R = probe(0.45);
    if (L && !R) v.steer = clamp(v.steer + 0.8, -1, 1);
    else if (R && !L) v.steer = clamp(v.steer - 0.8, -1, 1);
    if (v.throttle > 0.3 && v.speed < 1.2) {
      ch.stuck += dt;
      if (ch.stuck > 1.2) {
        ch.stuck = 0;
        ch.reverse = 1.2;
      }
    } else ch.stuck = Math.max(0, ch.stuck - dt);
  }
}
