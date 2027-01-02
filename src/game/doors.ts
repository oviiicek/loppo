/**
 * The doors of the cars, and whoever is just on his way through one. Nothing in the game waits for them: as soon as the
 * button is pressed he is in the car or out of it, and what is here is only to be seen and heard.
 */
import { clamp, dist, smoothstep } from '../core/math.ts';
import { buildOpen, WIDE } from '../entities/doors.ts';
import { DOORS } from '../entities/models.ts';
import type { Outfit } from '../entities/outfits.ts';
import type { Instanced } from '../gfx/renderer.ts';
import { Surf } from '../world/layout.ts';
import { Act, type Body } from './body.ts';
import type { Game } from './game.ts';
import type { Ped } from './peds.ts';
import { SPECS, type CarType, type Vehicle } from './vehicle.ts';

/** the driver's door, and the one on the right */
export type Side = 0 | 1;
const SIDES: Side[] = [0, 1];
interface Someone { x: number; z: number; readonly body: Body; readonly look: Outfit }

/** seconds to climb out, and how long after that he pulls the door shut if nobody is after him */
const OUT = 0.4, LINGERS = 0.2;
/** seconds a man thrown out is in the door. And metres a second: faster than that nobody drives about with a door open */
const THROWN = 0.24, SLAMS = 2.2;
/** how fast they run round a car to get in, in metres a second. And how many cars of a kind with a door open fit into a picture */
const DASH = 9, CROWD = 24;

interface Way {
  who: Someone;
  v: Vehicle;
  side: Side;
  /** seconds gone, and how many it takes him */
  t: number;
  long: number;
  /** getting out over the boot or the bonnet: there is no door for him to be seen in */
  over: boolean;
  /** getting in: the corners of his way, metres ahead and to the right of the middle of the car, and how far along it each is. Whoever gets out is already where he goes */
  path?: [f: number, r: number, far: number][];
  /** and whether he shuts the door behind him */
  shuts?: boolean;
  x: number;
  z: number;
}

/** of a car: how far ahead of its middle and to the side one sits, how far ahead one stands by the open door, where its middle is, and how high the seat is (with a head under the roof) */
function cabin(v: Vehicle) {
  const d = DOORS[v.type];
  return d ? { sits: d.back + 0.22, aside: d.pane * 0.5, stands: d.back - 0.22, hole: d.back + 0.4, high: Math.min(d.low - 0.28, d.top - 1.4) } : { sits: -0.7, aside: 0, stands: 0.25, hole: 0.1, high: 0.75 };
}
const sign = (side: Side) => (side ? 1 : -1);

/** a place ahead of the middle of a car and to its right, in the town */
function place(v: Vehicle, f: number, r: number): [x: number, z: number] {
  const c = Math.cos(v.a), s = Math.sin(v.a);
  return [v.x + c * f - s * r, v.z + s * f + c * r];
}
/** and the other way round */
function seen(v: Vehicle, x: number, z: number): [f: number, r: number] {
  const c = Math.cos(v.a), s = Math.sin(v.a), dx = x - v.x, dz = z - v.z;
  return [dx * c + dz * s, dz * c - dx * s];
}

export class Doors {
  private g: Game;
  /** the cars with their doors cut out */
  readonly meshes: Partial<Record<CarType, Instanced>> = {};
  private ways: Way[] = [];
  /** the door the hero has got out by, as long as it is not known whether he shuts it */
  private his: { v: Vehicle; side: Side } | null = null;
  private count = 0;
  /** whoever is waiting for a taxi, and who sits in it */
  private fare: Ped | null = null;
  private rider: Ped | null = null;
  private last: Ped | undefined;

  constructor(g: Game) {
    this.g = g;
    for (const type of Object.keys(SPECS) as CarType[]) if (DOORS[type]) this.meshes[type] = g.renderer.addInstanced(buildOpen(type), 'vehicle', CROWD);
  }

  /** what a car is drawn with, as long as it has a door open (and there are not too many of them) */
  mesh(v: Vehicle) {
    const it = v.ajar ? this.meshes[v.type] : undefined;
    return it && it.n < CROWD ? it : undefined;
  }

  reset() {
    this.ways = [];
    this.his = this.fare = this.rider = null;
  }

  /** where somebody stands who has got out on that side */
  beside(v: Vehicle, side: Side) {
    return place(v, cabin(v).stands, sign(side) * (v.spec.wid / 2 + 0.65));
  }

  /** the middle of a door */
  sill(v: Vehicle, side: Side) {
    return place(v, cabin(v).hole, sign(side) * v.spec.wid * 0.4);
  }

  /** is there room for him to stand: no wall, no water, and no other car (unless that is all the same)? */
  clear(v: Vehicle, [x, z]: [number, number], cars = true) {
    const { city, player, vehicles } = this.g;
    return !city.col.solid(x, z, 0.35) && player.surfaceAt(x, z) !== Surf.Water && !(cars && vehicles.some((o) => o !== v && o.distanceTo(x, z) < 0.35));
  }

  /** for so many seconds after everybody is through */
  open(v: Vehicle, side: Side, stays = Infinity) {
    if (DOORS[v.type]) v.doors[side].stays = stays;
    else this.g.audio.door(this.far(v));
  }

  private far(v: Vehicle) {
    return dist(v.x, v.z, this.g.player.x, this.g.player.z);
  }

  /**
   * Where somebody thrown out of a car has room to fly and to lie: by the driver's door, the other one, over the boot or
   * over the bonnet, whichever comes first with no wall, no water and no other car there, or else with the least of them.
   */
  wayOut(v: Vehicle, flight: number) {
    const g = this.g, { hole } = cabin(v);
    const side = v.spec.wid / 2 + 0.7, end = v.spec.len / 2 + 0.7;
    const ways = ([[-Math.PI / 2, side, 0], [Math.PI / 2, side, 1], [Math.PI, end, 0], [0, end, 0]] as [number, number, Side][]).map(([turn, off, door], i) => {
      const to = v.a + turn, c = Math.cos(to), s = Math.sin(to), along = i < 2 ? hole - 0.15 : 0;
      // (aslant, or from above he would look to be standing; his feet stay clear of the car)
      const a = to + (turn > 0 ? -0.77 : 0.77);
      const x = v.x + c * off + Math.cos(v.a) * along, z = v.z + s * off + Math.sin(v.a) * along, lx = x + c * flight, lz = z + s * flight;
      const spots = [
        ...[0, 0.5, 1].map((k) => [x + (lx - x) * k, z + (lz - z) * k, 0.4]),
        // his feet, his chest and his head
        ...[[-0.9, 0.3], [0.7, 0.4], [1.35, 0.3]].map(([l, r]) => [lx + Math.cos(a) * l, lz + Math.sin(a) * l, r]),
      ];
      const taken = spots.filter(([px, pz, r]) =>
        g.city.col.solid(px, pz, r) || g.player.surfaceAt(px, pz) === Surf.Water || g.vehicles.some((o) => o !== v && o.distanceTo(px, pz) < r)).length;
      return { x, z, to, a, taken, door };
    });
    return ways.reduce((best, w) => (w.taken < best.taken ? w : best));
  }

  /** he has got out by that door (or flown), and is already where he wants to be */
  leave(who: Someone, v: Vehicle, side: Side, { stays = Infinity, flies = false, long = OUT } = {}) {
    // (by the very door he was getting in by: getting out decides about that one)
    this.forget(who, v, side);
    this.open(v, side, stays);
    const way: Way = { who, v, side, t: 0, long: flies ? THROWN : long, over: false, x: 0, z: 0 };
    way.over = Math.abs(seen(v, who.x, who.z)[1]) < v.spec.wid / 2;
    this.ways.push(way);
    this.walk(way, 0);
  }

  /** the hero gets out. Whoever is in a hurry does not stop to shut a door */
  hop(v: Vehicle, side: Side, hurries: boolean) {
    this.leave(this.g.player, v, side, { stays: hurries ? Infinity : LINGERS });
    this.his = hurries || !DOORS[v.type] ? null : { v, side };
  }

  /** he is getting in by the nearer door, or by that one; it shuts behind him unless it `gapes` for somebody he has thrown out */
  board(who: Someone, v: Vehicle, by?: Side, gapes?: Side) {
    this.forget(who);
    const { sits, aside, hole } = cabin(v), [f, r] = seen(v, who.x, who.z), side = by ?? (r > 0.3 ? 1 : 0), s = sign(side);
    const end = (Math.sign(f) || 1) * (v.spec.len / 2 + 0.3), off = v.spec.wid / 2 + 0.3;
    const path: Way['path'] = [[f, r, 0]];
    const to = (f: number, r: number) => {
      const [pf, pr, far] = path[path.length - 1];
      path.push([f, r, far + Math.hypot(f - pf, r - pr)]);
    };
    // (round the nearer end of the car, when he is not on that side of it)
    if (r * s < -v.spec.wid / 2) to(end, -off * s);
    if (r * s < v.spec.wid / 2 - 0.1) to(end, off * s);
    to(hole, off * s);
    // (whichever door he takes, he wants to be behind the wheel)
    const drives = who === this.g.player;
    to(sits, drives ? -aside : aside * s);
    this.open(v, side);
    if (drives) this.his = null;
    this.ways.push({ who, v, side, t: 0, long: clamp(path[path.length - 1][2] / DASH, 0.28, 0.6), over: false, path, shuts: side !== gapes, x: who.x, z: who.z });
  }

  /** whatever he was up to with a door, he is somewhere else now; one he was going to shut behind him shuts, unless it is the one kept */
  forget(who: Someone, kept?: Vehicle, side?: Side) {
    for (const w of this.ways) if (w.who === who && w.shuts && !(w.v === kept && w.side === side)) w.v.doors[w.side].stays = 0;
    this.ways = this.ways.filter((w) => w.who !== who);
    Object.assign(who.body, { dx: 0, dy: 0, dz: 0, inside: 0, hidden: false });
  }

  /** those getting in, or sitting there with a door open: the game has them in the car already, or nowhere at all */
  get boarding() {
    return this.ways.filter((w) => w.path);
  }

  /** the hero is just pulling a door shut behind him: how far that is, 0..1, and with which hand */
  get pulls(): { far: number; fist: 1 | -1 } | null {
    const { his, g: { player: p } } = this, d = his?.v.doors[his.side];
    if (!his || !d || d.stays > 0 || d.open <= 0 || p.speed > 1.5) return null;
    const [x, z] = this.beside(his.v, his.side);
    return dist(x, z, p.x, p.z) > 0.6 ? null : { far: 1 - d.open, fist: his.side ? -1 : 1 };
  }

  update(dt: number) {
    const g = this.g, p = g.player;
    this.count++;
    this.taxi();
    const pv = p.vehicle;
    for (const w of [...this.ways]) {
      this.walk(w, dt);
      const there = w.t >= w.long, d = w.v.doors[w.side];
      if (there && w.shuts) {
        d.stays = 0;
        w.shuts = false;
      }
      // (who has got in can be seen sitting there as long as a door is open. And the hero may be somewhere else by now)
      const stays = !there || (w.path && (w.who === p ? w.v.ajar : d.open > 0));
      if (!stays || w.v.dead || (w.who === p && (w.path ? w.v : null) !== pv)) this.forget(w.who);
    }
    if (pv?.ajar && !this.ways.some((w) => w.who === p)) {
      const { sits, aside } = cabin(pv);
      this.ways.push({ who: p, v: pv, side: 0, t: 1, long: 1, over: false, path: [[sits, -aside, 0], [sits, -aside, 0]], x: p.x, z: p.z });
    }
    const { his } = this;
    if (his) {
      const d = his.v.doors[his.side];
      // (one that is nearly shut by now shuts)
      if ((p.running || g.input.run || g.wanted.stars > 0) && (d.stays > 0 || d.open > 0.6)) d.stays = Infinity;
      if (d.stays === Infinity || p.vehicle || his.v.dead || (d.stays <= 0 && d.open <= 0)) this.his = null;
    }
    for (const v of g.vehicles) for (const side of SIDES) if (v.doors[side].stays > 0 || v.doors[side].open > 0) this.swing(v, side, dt);
  }

  private swing(v: Vehicle, side: Side, dt: number) {
    const { audio } = this.g, d = v.doors[side], was = d.open;
    if (d.stays > 0 && !this.ways.some((w) => w.v === v && w.side === side && w.t < w.long)) {
      d.stays -= dt;
      if (v.driver !== 'none' && v.speed > SLAMS) d.stays = 0;
    }
    if (!was || !v.asleep || this.count % 6 === 0) d.room = this.room(v, side);
    // (it swings out slower and slower, and shuts faster and faster)
    d.open = Math.max(0, Math.min(d.room, was + dt * (d.stays > 0 ? 9 - 6 * was : 7 * was - 9.2)));
    if (!was && d.open) audio.latch(this.far(v));
    if (was && !d.open) audio.door(this.far(v));
  }

  /** how far it can go before it hits a wall or another car */
  private room(v: Vehicle, side: Side) {
    const { back, front, outer } = DOORS[v.type]!, long = front - back, { vehicles, city } = this.g;
    const others = vehicles.filter((o) => o !== v && Math.abs(o.x - v.x) < 9 && Math.abs(o.z - v.z) < 9);
    const steps = 9;
    for (let i = 1; i <= steps; i++) {
      const a = (i / steps) * WIDE;
      for (const k of [0.55, 0.8, 1]) {
        const [x, z] = place(v, front - Math.cos(a) * long * k, sign(side) * (outer + Math.sin(a) * long * k));
        if (city.col.solid(x, z, 0.04) || others.some((o) => o.distanceTo(x, z) < 0.05)) return (i - 1) / steps;
      }
    }
    return 1;
  }

  /** one step further on his way */
  private walk(w: Way, dt: number) {
    const { who, v } = w, b = who.body, { sits, aside, high } = cabin(v);
    w.t += dt;
    const u = Math.min(1, w.t / w.long);
    // how much of him is in the seat, and where he is to be seen
    let k: number, x = who.x, z = who.z;
    if (!w.path) {
      k = 1 - smoothstep(0.08, 1, u);
      const [sx, sz] = place(v, sits, sign(w.side) * aside);
      x += b.dx = (sx - x) * k;
      z += b.dz = (sz - z) * k;
    } else {
      const { path } = w, all = path[path.length - 1][2], far = u * all;
      let i = 1;
      while (i < path.length - 1 && path[i][2] < far) i++;
      const [f0, r0, from] = path[i - 1], [f1, r1, to] = path[i], t = to > from ? clamp((far - from) / (to - from), 0, 1) : 1;
      k = i === path.length - 1 ? t : 0;
      [x, z] = [w.x, w.z] = place(v, f0 + (f1 - f0) * t, r0 + (r1 - r0) * t);
      b.act = Act.Rest;
      b.aim = b.eyes = NaN;
      b.blow = -1;
      b.down = 0;
      // (against the car: who sits in it does not run)
      b.step(dt, x - v.x, z - v.z, v.a + Math.atan2(r1 - r0, f1 - f0) * (1 - k));
    }
    b.dy = high * smoothstep(0, 0.9, k);
    // folded up as long as any of him is in the car
    const [f, r] = seen(v, x, z), out = Math.max(Math.abs(f) - v.spec.len / 2, Math.abs(r) - v.spec.wid / 2);
    b.inside = 1 - smoothstep(0, 0.45, out);
    b.hidden = w.over && out < 0;
  }

  /** the customer of a taxi. missions.ts only takes him off the street when he gets in, and puts another one there when he gets out */
  private taxi() {
    const g = this.g, { list } = g.peds, v = g.player.vehicle, last = list.at(-1), { fare } = this;
    if (v?.type !== 'taxi') this.rider = null;
    else if (fare?.gone && dist(v.x, v.z, fare.x, fare.z) < 7 && v.speed < 3) {
      this.rider = fare;
      this.board(fare, v, 1);
    } else if (this.rider && last && last !== this.last && last.gender === this.rider.gender && last.persona === this.rider.persona && v.distanceTo(last.x, last.z) < 2.5 && v.speed < 3) {
      // (and it ought to be the same one)
      const { look, name, bio, body, habit } = this.rider, [x, z] = this.beside(v, 1);
      Object.assign(last, { look, name, bio, body, habit });
      if (!g.city.col.solid(x, z, 0.35)) Object.assign(last, { x, z });
      last.body.place(last.x, last.z, v.a);
      this.leave(last, v, 1, { stays: 0.25 });
      this.rider = null;
    }
    this.fare = list.find((q) => q.busy) ?? null;
    this.last = last;
  }
}
