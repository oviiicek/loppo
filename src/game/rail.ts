/** trams on their loop and the train with its level crossing */
import { clamp, dist } from '../core/math.ts';
import { RAIL_Z } from '../world/layout.ts';
import type { Game } from './game.ts';
import type { Vehicle } from './vehicle.ts';

interface Pt { x: number; z: number; s: number }

/** rounded rectangle the trams run around */
function buildLoop(): { pts: Pt[]; length: number } {
  const corners: [number, number][] = [[80, 320], [680, 320], [680, 560], [80, 560]];
  const R = 9;
  const raw: [number, number][] = [];
  for (let i = 0; i < 4; i++) {
    const prev = corners[(i + 3) % 4], c = corners[i], next = corners[(i + 1) % 4];
    const inx = Math.sign(c[0] - prev[0]), inz = Math.sign(c[1] - prev[1]);
    const outx = Math.sign(next[0] - c[0]), outz = Math.sign(next[1] - c[1]);
    const a: [number, number] = [c[0] - inx * R, c[1] - inz * R];
    const b: [number, number] = [c[0] + outx * R, c[1] + outz * R];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8, m = 1 - t;
      raw.push([m * m * a[0] + 2 * m * t * c[0] + t * t * b[0], m * m * a[1] + 2 * m * t * c[1] + t * t * b[1]]);
    }
  }
  const pts: Pt[] = [];
  let s = 0;
  raw.forEach((p, i) => {
    if (i) s += dist(raw[i - 1][0], raw[i - 1][1], p[0], p[1]);
    pts.push({ x: p[0], z: p[1], s });
  });
  const length = s + dist(raw[raw.length - 1][0], raw[raw.length - 1][1], raw[0][0], raw[0][1]);
  return { pts, length };
}

interface Tram { s: number; speed: number; wait: number; lastStop: number; bell: number }
export interface Body { x: number; z: number; a: number; type: 'tram' | 'tramMid' | 'loco' | 'wagon'; speed: number; flip?: boolean; color?: [number, number, number] }

export class Rail {
  private g: Game;
  private loop = buildLoop();
  private trams: Tram[];
  private stops: number[];
  cars: Body[] = [];
  private trainX: number | null = null;
  private trainDir: 1 | -1 = 1;
  private trainTimer = 22;
  private wagonColors: [number, number, number][] = [];
  crossingDown = 0;

  constructor(g: Game) {
    this.g = g;
    const L = this.loop.length;
    this.trams = [
      { s: 150, speed: 8, wait: 0, lastStop: -1, bell: 0 },
      { s: 150 + L / 2, speed: 8, wait: 0, lastStop: -1, bell: 0 },
    ];
    // stop positions measured along the loop
    this.stops = [[254, 320], [628, 320], [470, 560], [368, 560]].map(([x, z]) => this.nearestS(x, z));
  }

  private nearestS(x: number, z: number) {
    const { pts, length } = this.loop;
    let best = 0, bd = Infinity;
    for (let s = 0; s < length; s += 2) {
      const p = this.at(s);
      const d = dist(p.x, p.z, x, z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return pts.length ? best : 0;
  }

  private at(s: number): { x: number; z: number } {
    const { pts, length } = this.loop;
    s = ((s % length) + length) % length;
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pts[mid].s <= s) lo = mid;
      else hi = mid - 1;
    }
    const a = pts[lo], b = pts[(lo + 1) % pts.length];
    const span = (lo + 1 < pts.length ? b.s : length) - a.s || 1;
    const t = (s - a.s) / span;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }

  /** obstacles for drivers: [x, z, radius] */
  bodies(): [number, number, number][] {
    return this.cars.map((c) => [c.x, c.z, c.type === 'loco' || c.type === 'wagon' ? 4.5 : 3.2]);
  }

  private tramStep(t: Tram, dt: number) {
    const g = this.g;
    const L = this.loop.length;
    let target = 9.5;
    for (let i = 0; i < this.stops.length; i++) {
      const ahead = (this.stops[i] - t.s + L) % L;
      if (ahead < 26 && t.lastStop !== i) {
        target = Math.min(target, Math.max(1.2, ahead * 0.45));
        if (ahead < 1.2) {
          t.wait = 4.5;
          t.lastStop = i;
        }
      }
    }
    // brake for whatever stands on the track
    const front = this.at(t.s + 4), far = this.at(t.s + 16);
    const fx = far.x - front.x, fz = far.z - front.z, fl = Math.hypot(fx, fz) || 1;
    let blocked = Infinity;
    const test = (x: number, z: number, r: number) => {
      const dx = x - front.x, dz = z - front.z;
      const f = (dx * fx + dz * fz) / fl, s = Math.abs(-dx * fz + dz * fx) / fl;
      if (f > 0 && f < 17 && s < 1.5 + r * 0.6) blocked = Math.min(blocked, f);
    };
    for (const v of g.vehicles) test(v.x, v.z, v.spec.wid / 2);
    if (!g.player.vehicle && !g.attracting) test(g.player.x, g.player.z, 0.4);
    t.bell -= dt;
    if (blocked < Infinity) {
      // trams stop late and only slow down, they cannot swerve
      target = Math.min(target, Math.max(0, (blocked - 4) * 0.7));
      if (t.bell <= 0) {
        t.bell = 3;
        const p = this.at(t.s);
        g.audio.bell(dist(p.x, p.z, g.player.x, g.player.z));
      }
    }
    if (t.wait > 0) {
      t.wait -= dt;
      target = 0;
    }
    t.speed += clamp(target - t.speed, -7 * dt, 2.5 * dt);
    t.s = (t.s + t.speed * dt) % L;
    for (let k = 0; k < 3; k++) {
      const s = t.s - k * 8.8;
      const p = this.at(s), a = this.at(s - 2.8), b = this.at(s + 2.8);
      this.cars.push({ x: p.x, z: p.z, a: Math.atan2(b.z - a.z, b.x - a.x), type: k === 1 ? 'tramMid' : 'tram', speed: t.speed, flip: k === 2 });
    }
  }

  private trainStep(dt: number) {
    const g = this.g;
    if (this.trainX === null) {
      this.trainTimer -= dt;
      if (this.trainTimer <= 0) {
        this.trainDir = Math.random() < 0.5 ? 1 : -1;
        this.trainX = this.trainDir === 1 ? -40 : 840;
        const palette: [number, number, number][] = [[0.75, 0.3, 0.22], [0.24, 0.42, 0.62], [0.3, 0.5, 0.32], [0.62, 0.5, 0.3], [0.55, 0.57, 0.6]];
        this.wagonColors = Array.from({ length: 6 }, () => palette[Math.floor(Math.random() * palette.length)]);
      }
      this.crossingDown = Math.max(0, this.crossingDown - dt);
      return;
    }
    this.trainX += this.trainDir * 22 * dt;
    const a = this.trainDir === 1 ? 0 : Math.PI;
    for (let i = 0; i < 7; i++) {
      const x = this.trainX - this.trainDir * (i === 0 ? 0 : 12.2 * i + 0.6);
      if (x > -30 && x < 830) this.cars.push({ x, z: RAIL_Z, a, type: i === 0 ? 'loco' : 'wagon', speed: 22, color: this.wagonColors[i - 1] });
    }
    const head = this.trainX, tail = this.trainX - this.trainDir * 80;
    const lo = Math.min(head, tail), hi = Math.max(head, tail);
    const approaching = this.trainDir === 1 ? head < 312 && head > 160 : head > 312 && head < 470;
    this.crossingDown = approaching || (lo < 320 && hi > 304) ? 1 : Math.max(0, this.crossingDown - dt);
    if (this.crossingDown > 0 && dist(g.player.x, g.player.z, 312, RAIL_Z) < 60) g.audio.crossing();
    if (dist(clamp(g.player.x, lo, hi), RAIL_Z, g.player.x, g.player.z) < 60) g.audio.train(dist(clamp(g.player.x, lo, hi), RAIL_Z, g.player.x, g.player.z));
    if ((this.trainDir === 1 && this.trainX > 930) || (this.trainDir === -1 && this.trainX < -130)) {
      this.trainX = null;
      this.trainTimer = 35 + Math.random() * 40;
    }
  }

  update(dt: number) {
    this.cars = [];
    for (const t of this.trams) this.tramStep(t, dt);
    this.trainStep(dt);
    this.collide();
  }

  /** rail vehicles are unstoppable: they shove everything else away */
  private collide() {
    const g = this.g;
    for (const b of this.cars) {
      const heavy = b.type === 'loco' || b.type === 'wagon';
      const hl = heavy ? 5.6 : 4.2, hw = heavy ? 1.45 : 1.25;
      const fx = Math.cos(b.a), fz = Math.sin(b.a);
      const local = (x: number, z: number) => [(x - b.x) * fx + (z - b.z) * fz, -(x - b.x) * fz + (z - b.z) * fx] as const;
      for (const v of g.vehicles) {
        if (Math.abs(v.x - b.x) > 10 || Math.abs(v.z - b.z) > 10) continue;
        for (const [cx, cz, r] of v.circles()) {
          const [f, s] = local(cx, cz);
          if (Math.abs(f) > hl + r * 0.5 || Math.abs(s) > hw + r) continue;
          const side = s >= 0 ? 1 : -1;
          const push = hw + r - Math.abs(s);
          v.x += -fz * side * push;
          v.z += fx * side * push;
          const rel = b.speed - (v.vx * fx + v.vz * fz);
          if (b.speed > 1) {
            v.vx += fx * Math.max(0, rel) * 0.55 - fz * side * 2;
            v.vz += fz * Math.max(0, rel) * 0.55 + fx * side * 2;
            v.w += side * (heavy ? 3 : 1.2) * (f > 0 ? 1 : -1) * 0.5;
          } else {
            // parked tram: just a wall
            const vn = v.vx * -fz * side + v.vz * fx * side;
            if (vn < 0) {
              v.vx -= -fz * side * vn * 1.2;
              v.vz -= fx * side * vn * 1.2;
            }
          }
          if (rel > 5) g.damageVehicle(v, heavy ? 120 : (rel - 4) * 4, (cx + b.x) / 2, (cz + b.z) / 2, rel);
          break;
        }
      }
      for (const p of g.peds.list) {
        if (Math.abs(p.x - b.x) > 8 || Math.abs(p.z - b.z) > 8 || p.state === 'down') continue;
        const [f, s] = local(p.x, p.z);
        if (Math.abs(f) < hl && Math.abs(s) < hw + 0.4) {
          const side = s >= 0 ? 1 : -1;
          p.x += -fz * side * (hw + 0.5 - Math.abs(s));
          p.z += fx * side * (hw + 0.5 - Math.abs(s));
          if (b.speed > 3) g.peds.knock(p, fx * b.speed, fz * b.speed);
        }
      }
      const pl = g.player;
      if (!pl.vehicle) {
        const [f, s] = local(pl.x, pl.z);
        if (Math.abs(f) < hl && Math.abs(s) < hw + 0.45) {
          const side = s >= 0 ? 1 : -1;
          pl.x += -fz * side * (hw + 0.5 - Math.abs(s));
          pl.z += fx * side * (hw + 0.5 - Math.abs(s));
          if (b.speed > 3) pl.hurt(heavy ? 100 : b.speed * 4, fx * b.speed, fz * b.speed);
        }
      }
    }
    // barriers at the level crossing
    if (this.crossingDown > 0) {
      const stop = (v: Vehicle) => {
        for (const zb of [RAIL_Z - 5.2, RAIL_Z + 5.2]) {
          for (const [cx, cz, r] of v.circles()) {
            if (Math.abs(cx - 312) > 6.5 || Math.abs(cz - zb) > r) continue;
            const side = cz < zb ? -1 : 1;
            v.z += side * (r - Math.abs(cz - zb));
            if (v.vz * side < 0) v.vz *= -0.2;
            break;
          }
        }
      };
      for (const v of g.vehicles) stop(v);
    }
  }
}
