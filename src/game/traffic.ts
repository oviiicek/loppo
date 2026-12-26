/** drivers, traffic lights, spawning of moving and parked cars */
import { angleDiff, clamp, dist } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import { HS, VS } from '../world/layout.ts';
import type { Game } from './game.ts';
import { Vehicle, type Ai, type CarType, type Waypoint } from './vehicle.ts';

export const newAi = (kind: Ai['kind'], from: number, to: number): Ai => ({ kind, path: [], from, to, stuck: 0, reverse: 0, ignore: 0, repath: 0, wait: 0 });

/** turn the wheel and use the pedals to reach a point at a given speed */
export function steerTo(v: Vehicle, tx: number, tz: number, speed: number) {
  const err = angleDiff(v.a, Math.atan2(tz - v.z, tx - v.x));
  v.steer = clamp(err * 2.4, -1, 1);
  v.handbrake = false;
  const vf = v.forwardSpeed;
  const s = speed * (1 - Math.min(0.6, Math.abs(err) * 0.5));
  v.throttle = 0;
  v.brake = 0;
  if (speed <= 0.1) {
    if (vf > 0.8) v.brake = 1;
    else {
      v.vx *= 0.8;
      v.vz *= 0.8;
    }
  } else if (vf < s - 0.3) v.throttle = clamp((s - vf) / 3, 0.25, 1);
  else if (vf > s + 1.5 && vf > 0.8) v.brake = clamp((vf - s) / 5, 0.1, 1);
  else v.throttle = vf < s ? 0.3 : 0;
}

/** 0 green, 1 yellow, 2 red */
export function signalState(time: number, node: number, axis: 0 | 1): 0 | 1 | 2 {
  const p = (time + node * 5.3) % 24;
  const a = p < 10 ? 0 : p < 12 ? 1 : 2;
  const b = p < 12 ? 2 : p < 22 ? 0 : 1;
  return (axis === 0 ? a : b) as 0 | 1 | 2;
}

const TYPES: [CarType, number][] = [
  ['kuna', 30], ['jezevec', 30], ['mravenec', 11], ['rys', 6], ['bizon', 6], ['taxi', 7], ['popelari', 3], ['sanitka', 2], ['hasici', 2], ['traktor', 2],
];
function randomType(): CarType {
  let r = Math.random() * TYPES.reduce((s, t) => s + t[1], 0);
  for (const [t, w] of TYPES) if ((r -= w) <= 0) return t;
  return 'kuna';
}

interface Spot { car: Vehicle | null; cooldown: number }

export class Traffic {
  private g: Game;
  private spots: Spot[];
  private timer = 0;
  maxCars = 20;

  constructor(g: Game) {
    this.g = g;
    this.spots = g.city.parking.map(() => ({ car: null, cooldown: 0 }));
  }

  reset() {
    for (const s of this.spots) {
      s.car = null;
      s.cooldown = 0;
    }
  }

  update(dt: number) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.35;
      this.parked();
      this.despawn();
      const moving = this.g.vehicles.filter((v) => v.driver === 'ai' && v.ai?.kind === 'cruise').length;
      for (let i = 0; i < Math.min(2, this.maxCars - moving); i++) this.spawn(false);
    }
    for (const s of this.spots) s.cooldown -= dt;
    for (const v of this.g.vehicles) {
      if (v.driver !== 'ai' || !v.ai || v.wreck) continue;
      if (v.ai.kind === 'cruise' || v.ai.kind === 'tuner') this.cruise(v, dt);
    }
  }

  /** fill the streets around the player before the first frame */
  prewarm() {
    this.parked(true);
    for (let i = 0; i < 90 && this.g.vehicles.filter((v) => v.driver === 'ai').length < this.maxCars; i++) this.spawn(true);
  }

  private parked(initial = false) {
    const g = this.g;
    const p = g.player;
    g.city.parking.forEach((s, i) => {
      const st = this.spots[i];
      const d = dist(s.x, s.z, p.x, p.z);
      if (st.car) {
        const c = st.car;
        if (c.dead || c.driver !== 'none' || dist(c.x, c.z, s.x, s.z) > 4) {
          if (!c.dead) c.parkSpot = -1;
          st.car = null;
          st.cooldown = 80;
        } else if (d > 170 && !c.keep) {
          g.removeVehicle(c);
          st.car = null;
        }
        return;
      }
      if (st.cooldown > 0 || d > 125 || (!initial && g.visible(s.x, s.z, 6))) return;
      if (g.vehicles.some((v) => Math.abs(v.x - s.x) < 4 && Math.abs(v.z - s.z) < 4)) return;
      const h = (i * 7919) % 100;
      const type = (s.type as CarType | undefined) ?? (h < 40 ? 'kuna' : h < 75 ? 'jezevec' : h < 88 ? 'mravenec' : h < 93 ? 'rys' : h < 97 ? 'taxi' : 'bizon');
      const car = g.spawnVehicle(type === 'bizon' && !s.type ? 'kuna' : type, s.x, s.z, s.a, undefined);
      car.parkSpot = i;
      st.car = car;
    });
  }

  private despawn() {
    const g = this.g;
    for (const v of [...g.vehicles]) {
      if (v.keep || v === g.player.vehicle || v.parkSpot >= 0) continue;
      const d = dist(v.x, v.z, g.player.x, g.player.z);
      if (d > 190 || (v.wreck && v.idle > 18 && !g.visible(v.x, v.z, 8)) || (v.driver === 'none' && d > 110 && v.idle > 40)) g.removeVehicle(v);
    }
  }

  private spawn(initial: boolean) {
    const g = this.g;
    const { nodes } = g.city.roads;
    const p = g.player;
    for (let t = 0; t < 8; t++) {
      const a = nodes[Math.floor(Math.random() * nodes.length)];
      const b = nodes[pick(a.links)];
      const k = rnd(0.2, 0.8);
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
      const ux = dx / l, uz = dz / l;
      const off = g.city.roads.lane(a.id, b.id);
      const x = a.x + dx * k - uz * off, z = a.z + dz * k + ux * off;
      const d = dist(x, z, p.x, p.z);
      if (d < (initial ? 22 : 45) || d > 150) continue;
      if (!initial && g.visible(x, z, 6)) continue;
      if (g.vehicles.some((v) => dist(v.x, v.z, x, z) < 11)) continue;
      if (g.city.col.solid(x, z, 1.4)) continue;
      const v = g.spawnVehicle(randomType(), x, z, Math.atan2(uz, ux));
      v.driver = 'ai';
      v.ai = newAi('cruise', a.id, b.id);
      v.vx = ux * 8;
      v.vz = uz * 8;
      return;
    }
  }

  /** append the next stretch of road, including the turn at the next crossroads */
  private extend(v: Vehicle) {
    const ai = v.ai!;
    const roads = this.g.city.roads;
    const A = roads.nodes[ai.from], B = roads.nodes[ai.to];
    const horizontal = A.j === B.j;
    const l = Math.hypot(B.x - A.x, B.z - A.z);
    const ux = (B.x - A.x) / l, uz = (B.z - A.z) / l;
    const off = roads.lane(ai.from, ai.to);
    const clear = (horizontal ? VS[B.i] : HS[B.j]).w / 2 + 2.5;
    const cruise = ai.kind === 'tuner' ? 15 : 11 + (v.id % 4);
    const P1: Waypoint = { x: B.x - ux * clear - uz * off, z: B.z - uz * clear + ux * off, speed: cruise };
    const last = ai.path.length ? ai.path[ai.path.length - 1] : { x: v.x, z: v.z };
    const ahead = (P1.x - last.x) * ux + (P1.z - last.z) * uz;
    for (let s = 12; s < ahead - 6; s += 12) {
      const t = s / ahead;
      ai.path.push({ x: last.x + (P1.x - last.x) * t, z: last.z + (P1.z - last.z) * t, speed: cruise });
    }
    if (B.signal) P1.stop = { node: B.id, axis: horizontal ? 0 : 1 };
    if (ahead > -2) ai.path.push(P1);

    let options = B.links.filter((n) => n !== ai.from);
    if (!options.length) options = [ai.from];
    const straight = options.find((n) => {
      const N = roads.nodes[n];
      return (N.x - B.x) * ux + (N.z - B.z) * uz > 1;
    });
    const next = straight !== undefined && Math.random() < 0.55 ? straight : pick(options);
    const N = roads.nodes[next];
    const l2 = Math.hypot(N.x - B.x, N.z - B.z);
    const vx = (N.x - B.x) / l2, vz = (N.z - B.z) / l2;
    const off2 = roads.lane(ai.to, next);
    const clear2 = (Math.abs(vx) > 0.5 ? VS[B.i] : HS[B.j]).w / 2 + 2.5;
    const P2: Waypoint = { x: B.x + vx * clear2 - vz * off2, z: B.z + vz * clear2 + vx * off2, speed: cruise };
    const dot = ux * vx + uz * vz;
    if (dot > 0.5) ai.path.push(P2);
    else {
      // corner control point where the two lanes cross; for a U-turn swing out ahead
      const cx = dot < -0.5 ? B.x + ux * 3 : B.x - uz * off - vz * off2;
      const cz = dot < -0.5 ? B.z + uz * 3 : B.z + ux * off + vx * off2;
      for (const t of [0.2, 0.4, 0.6, 0.8, 1]) {
        const m = 1 - t;
        ai.path.push({ x: m * m * P1.x + 2 * m * t * cx + t * t * P2.x, z: m * m * P1.z + 2 * m * t * cz + t * t * P2.z, speed: 7.5 });
      }
    }
    ai.from = ai.to;
    ai.to = next;
  }

  /** distance to the closest thing in the lane ahead */
  private ahead(v: Vehicle, look: number): number {
    const g = this.g;
    const fx = Math.cos(v.a), fz = Math.sin(v.a);
    let best = Infinity;
    const test = (x: number, z: number, halfLen: number, halfWid: number) => {
      const dx = x - v.x, dz = z - v.z;
      const f = dx * fx + dz * fz;
      if (f <= 0 || f > look + halfLen + v.spec.len / 2) return;
      if (Math.abs(-dx * fz + dz * fx) > v.spec.wid / 2 + halfWid) return;
      best = Math.min(best, f - v.spec.len / 2 - halfLen);
    };
    for (const o of g.vehicles) if (o !== v) {
      const along = Math.abs(Math.cos(o.a - v.a));
      test(o.x, o.z, (o.spec.len / 2) * along + (o.spec.wid / 2) * (1 - along), along > 0.6 ? 0.9 : o.spec.len / 2);
    }
    for (const c of g.rail.bodies()) test(c[0], c[1], c[2], c[2]);
    for (const p of g.peds.list) if (p.state !== 'down') test(p.x, p.z, 0.4, 0.5);
    if (!g.player.vehicle && !g.attracting) test(g.player.x, g.player.z, 0.4, 0.5);
    return best;
  }

  private cruise(v: Vehicle, dt: number) {
    const ai = v.ai!;
    let guard = 0;
    while (ai.path.length < 5 && guard++ < 3) this.extend(v);
    const sp = v.speed;
    while (ai.path.length > 1) {
      const p = ai.path[0];
      const d = dist(v.x, v.z, p.x, p.z);
      const passed = (p.x - v.x) * Math.cos(v.a) + (p.z - v.z) * Math.sin(v.a) < 0 && d < 9;
      if (d < 2.6 + sp * 0.22 && !(p.stop && signalState(this.g.time, p.stop.node, p.stop.axis) === 2) || passed) ai.path.shift();
      else break;
    }
    const wp = ai.path[0];
    if (dist(v.x, v.z, wp.x, wp.z) > 45) {
      // shoved far off the route: start again from the nearest crossroads
      const roads = this.g.city.roads;
      const n = roads.nodes[roads.nearest(v.x, v.z)];
      ai.from = n.id;
      ai.to = pick(n.links);
      ai.path = [{ x: n.x, z: n.z, speed: 7 }];
    }
    let speed = wp.speed;
    let red = false;
    if (wp.stop) {
      const d = dist(v.x, v.z, wp.x, wp.z);
      const s = signalState(this.g.time, wp.stop.node, wp.stop.axis);
      if ((s === 2 || (s === 1 && d > 7)) && d < 24) {
        speed = Math.min(speed, Math.max(0, (d - 3.2) * 0.8));
        red = true;
      }
    }
    if (ai.ignore > 0) ai.ignore -= dt;
    else {
      const d = this.ahead(v, 4 + sp * 1.2);
      if (d < Infinity) speed = Math.min(speed, Math.max(0, (d - 1.6) * 1.1));
    }
    if (ai.reverse > 0) {
      ai.reverse -= dt;
      v.throttle = 0;
      v.brake = 1;
      v.steer = (v.id & 1 ? 1 : -1) * 0.8;
      return;
    }
    steerTo(v, wp.x, wp.z, speed);
    if (speed < 0.5 && !red) {
      ai.wait += dt;
      if (ai.wait > 4 && ai.wait - dt <= 4) v.horn = 0.8;
      if (ai.wait > 8) {
        ai.wait = 0;
        ai.ignore = 2.5;
      }
    } else ai.wait = Math.max(0, ai.wait - dt);
    if (v.throttle > 0.2 && sp < 0.7) {
      ai.stuck += dt;
      if (ai.stuck > 1.6) {
        ai.stuck = 0;
        ai.reverse = 1.1;
      }
    } else ai.stuck = 0;
  }
}
