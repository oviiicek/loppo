/** wanted level and police chases */
import { angleDiff, clamp, dist } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import { WEAPONS } from './arms.ts';
import { COP_CARP, COP_GUN, COP_SHOUTS, NARR, type VoiceId } from './dialogue.ts';
import { voiceOf } from './peds.ts';
import { ALARM } from './street.ts';
import type { Game } from './game.ts';
import { Hunt } from './hunt.ts';
import { newAi, steerTo } from './traffic.ts';
import type { Vehicle } from './vehicle.ts';

const LEVELS = [20, 60, 125, 220, 350];
/** on the square so many at once go after him, the others wait at its corners: all of them in there would be too much */
const HEELS = 2;
/** metres a second: how fast they dare to go between the stalls */
const CAREFUL = 12;

interface Chase { nodes: { x: number; z: number }[]; repath: number; stuck: number; reverse: number; deployed: boolean; shot: number; waits: boolean }

export class Wanted {
  heat = 0;
  unseen = 0;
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
  get evading() {
    return this.stars > 0 && this.unseen > 2;
  }
  get pressure() {
    return this.bustTimer / 2.2;
  }

  /** something illegal happened; it only counts if somebody saw it */
  crime(amount: number, x: number, z: number, witnessed = false) {
    const g = this.g;
    const cop = this.cops().some((v) => dist(v.x, v.z, x, z) < 50);
    const seen = witnessed || cop || g.peds.list.some((p) => p.state !== 'down' && dist(p.x, p.z, x, z) < 30) || g.vehicles.some((v) => v.driver === 'ai' && dist(v.x, v.z, x, z) < 30);
    if (!seen) return;
    const before = this.stars;
    this.heat = Math.min(420, this.heat + amount * (cop ? 1.5 : 1));
    this.unseen = 0;
    if (this.stars > before) g.audio.wanted();
  }

  setStars(n: number) {
    if (n <= this.stars) return;
    this.heat = LEVELS[n - 1] + 8;
    this.unseen = 0;
    this.g.audio.wanted();
  }

  clear() {
    this.heat = 0;
    this.unseen = 0;
    this.bustTimer = 0;
    this.hunting = false;
    for (const v of this.cops()) this.standDown(v);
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
  private hinted = false;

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

  /** a patrol car turns up just out of sight, somewhere along a nearby street */
  private spawn() {
    const g = this.g;
    const p = g.player;
    const roads = g.city.roads;
    for (let t = 0; t < 40; t++) {
      const a = pick(roads.nodes), b = roads.nodes[pick(a.links)];
      const k = Math.random();
      const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
      const d = dist(x, z, p.x, p.z);
      if (d < 50 || d > 100 || g.visible(x, z, 5) || g.city.col.solid(x, z, 1.4)) continue;
      if (g.vehicles.some((v) => dist(v.x, v.z, x, z) < 8)) continue;
      // facing whichever way along the street leads towards the culprit
      const towards = (b.x - a.x) * (p.x - x) + (b.z - a.z) * (p.z - z) > 0 ? 1 : -1;
      const v = g.spawnVehicle('policie', x, z, Math.atan2((b.z - a.z) * towards, (b.x - a.x) * towards));
      v.vx = Math.cos(v.a) * 10;
      v.vz = Math.sin(v.a) * 10;
      this.enlist(v);
      return;
    }
  }

  private enlist(v: Vehicle) {
    v.driver = 'cop';
    v.siren = true;
    v.ai = newAi('chase', 0, 0);
    this.chases.set(v, { nodes: [], repath: 0, stuck: 0, reverse: 0, deployed: false, shot: 2.5, waits: false });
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
    // a man on foot can slip round a corner; a car is heard a street away
    const afoot = !p.vehicle;
    if (afoot && !this.hinted && !g.dialog) {
      this.hinted = true;
      g.message('Drž BĚH a zmiz jim z očí!', 'info');
    }
    let seen = false;
    for (const v of cops) {
      if (v.blind > 0) continue;
      const d = dist(v.x, v.z, p.x, p.z);
      if (d < (afoot ? 14 : 26) || (d < 60 && g.city.col.clear(v.x, v.z, p.x, p.z, 0.2))) seen = true;
    }
    const spots = (o: { x: number; z: number }) => {
      const d = dist(o.x, o.z, p.x, p.z);
      return d < 24 && (!afoot || d < 10 || g.city.col.clear(o.x, o.z, p.x, p.z, 0.15));
    };
    if (g.peds.list.some((o) => o.cop && o.state !== 'down' && o.state !== 'dead' && spots(o))) seen = true;
    this.unseen = seen ? 0 : this.unseen + dt;
    if (this.unseen > (afoot ? 7 + stars * 2.5 : 10 + stars * 3.5)) {
      this.clear();
      g.message('Setřásl jsi je!', 'good');
      g.narrate(NARR.escaped);
      g.missions.onEscaped();
      return;
    }

    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 2.2 - stars * 0.22;
      // patrol cars in traffic join in, others arrive from further away
      for (const v of g.vehicles) if (v.type === 'policie' && v.driver === 'ai' && !v.wreck && dist(v.x, v.z, p.x, p.z) < 60 && this.cops().length < stars) this.enlist(v);
      if (this.cops().length < stars && this.unseen < 6) this.spawn();
      // drop cars that were left hopelessly behind
      for (const v of cops) if (dist(v.x, v.z, p.x, p.z) > 170 && !g.visible(v.x, v.z, 10)) g.removeVehicle(v);
    }

    this.look -= dt;
    if (!Hunt.open(p.x, p.z)) this.hunting = false;
    else if (!this.hunting || this.look <= 0) this.search();

    let nearest = Infinity;
    for (const v of this.cops()) {
      nearest = Math.min(nearest, v.distanceTo(p.x, p.z));
      this.drive(v, dt, stars);
    }
    if (p.vehicle && p.vehicle.speed < 2 && nearest < 3.6) this.bustTimer += dt;
    else this.bustTimer = Math.max(0, this.bustTimer - dt * 1.5);
    if (this.bustTimer > 2.2) this.bust();
  }

  /** he is on the square: which way is it to him, and who goes in? */
  private search() {
    const p = this.g.player, pv = p.vehicle;
    this.look = 0.5;
    this.hunting = this.hunt.seek(p.x + (pv ? pv.vx * 0.4 : 0), p.z + (pv ? pv.vz * 0.4 : 0));
    if (!this.hunting) return;
    const far = (v: Vehicle) => (Hunt.outside(v.x, v.z) ? this.hunt.far(v) : 0);
    let sent = 0;
    for (const v of this.cops().sort((a, b) => far(a) - far(b))) {
      const ch = this.chases.get(v);
      // (after a man on foot one that has let its officer out does not count any more)
      if (ch) ch.waits = (!!pv || !ch.deployed) && sent++ >= HEELS && far(v) > 0;
    }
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
    const pv = p.vehicle;
    const d = dist(v.x, v.z, p.x, p.z);
    const lead = clamp(d / 35, 0, 0.7);
    let tx = p.x + (pv ? pv.vx * lead : 0), tz = p.z + (pv ? pv.vz * lead : 0);
    let speed: number;
    const direct = d < 55 && g.city.col.clear(v.x, v.z, p.x, p.z, 1.1);
    const top = v.spec.top * (0.72 + stars * 0.055);
    // on the square there is always something in between: a car goes round it, and is there as soon as its officer can walk the rest
    const map = this.hunting && !direct ? this.hunt : null;
    const there = !!map && !pv && d < 14 && g.city.col.clear(v.x, v.z, p.x, p.z, 0.45);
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
      if (!pv) {
        speed = d < 9 || there ? 0 : Math.min(16, (d - 7) * 0.9 + 3);
        if (d < 14 && v.speed < 3 && !ch.deployed) {
          ch.deployed = true;
          const c = Math.cos(v.a), s = Math.sin(v.a);
          const cop = g.peds.make(v.x + s * 1.8, v.z - c * 1.8, true);
          cop.state = 'walk';
          this.holler(this.shout(), () => (cop.gone ? null : { x: cop.x, y: 2.6, z: cop.z }), false, voiceOf(cop));
        }
      } else {
        const ps = pv.speed;
        if (d < 8 && ps < 3) speed = 0;
        else speed = stars >= 2 ? top : Math.min(top, ps + 4 + Math.max(0, d - 9) * 0.6);
      }
    } else {
      ch.repath -= dt;
      const roads = g.city.roads;
      if (ch.repath <= 0 || !ch.nodes.length) {
        ch.repath = 1.4;
        const from = roads.nearest(v.x, v.z), to = map ? map.gate(v).id : roads.nearest(p.x, p.z);
        ch.nodes = roads.path(from, to).map((id) => roads.nodes[id]);
        // do not turn back to a crossroads we have already passed
        if (ch.nodes.length > 1) {
          const a = ch.nodes[0], b = ch.nodes[1];
          if ((v.x - a.x) * (b.x - a.x) + (v.z - a.z) * (b.z - a.z) > 0) ch.nodes.shift();
        }
      }
      while (ch.nodes.length && dist(v.x, v.z, ch.nodes[0].x, ch.nodes[0].z) < 9) ch.nodes.shift();
      const wp = ch.nodes[0] ?? { x: p.x, z: p.z };
      tx = wp.x;
      tz = wp.z;
      const turning = Math.abs(angleDiff(v.a, Math.atan2(tz - v.z, tx - v.x)));
      const near = dist(v.x, v.z, tx, tz);
      speed = turning > 0.5 ? 9 : near < 22 && ch.nodes.length > 1 ? 13 : top * 0.85;
    }

    // the loudspeaker, and from four stars up a sidearm out of the window
    if (d < 24 && Math.random() < dt * 0.09) this.holler(this.shout(), () => (v.dead ? null : { x: v.x, y: 3.2, z: v.z }), true);
    ch.shot -= dt;
    if (stars >= 4 && ch.shot <= 0 && d < 20 && !g.over && g.city.col.clear(v.x, v.z, p.x, p.z, 0.15)) {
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
