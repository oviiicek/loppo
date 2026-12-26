/** the hero: walking, getting in and out of cars, the paintball marker */
import { angleDiff, clamp, dist } from '../core/math.ts';
import { Surf } from '../world/layout.ts';
import type { Game } from './game.ts';
import { newAi } from './traffic.ts';
import type { Vehicle } from './vehicle.ts';

export class Player {
  x = 0;
  z = 0;
  a = 0;
  vx = 0;
  vz = 0;
  health = 100;
  money = 0;
  vehicle: Vehicle | null = null;
  phase = 0;
  swing = 0;
  down = 0;
  cooldown = 0;
  sinceHurt = 99;
  private g: Game;

  constructor(g: Game) {
    this.g = g;
  }

  get speed() {
    return this.vehicle ? this.vehicle.speed : Math.hypot(this.vx, this.vz);
  }

  place(x: number, z: number, a = Math.PI / 2) {
    this.vehicle = null;
    this.x = x;
    this.z = z;
    this.a = a;
    this.vx = this.vz = 0;
    this.health = 100;
    this.down = 0;
    this.sinceHurt = 99;
  }

  update(dt: number) {
    const g = this.g;
    const input = g.input;
    this.cooldown -= dt;
    this.sinceHurt += dt;
    if (this.sinceHurt > 7 && this.health > 0 && this.health < 100) this.health = Math.min(100, this.health + 3 * dt);
    const v = this.vehicle;
    if (v) {
      v.throttle = input.gas;
      v.brake = input.brake;
      v.steer = input.steer;
      v.handbrake = input.handbrake;
      this.x = v.x;
      this.z = v.z;
      this.a = v.a;
      this.vx = v.vx;
      this.vz = v.vz;
      return;
    }
    if (this.down > 0) {
      this.down -= dt;
      this.x += this.vx * dt;
      this.z += this.vz * dt;
      this.vx *= Math.exp(-5 * dt);
      this.vz *= Math.exp(-5 * dt);
      this.collide();
      return;
    }
    let mx = input.moveX, mz = input.moveZ;
    const m = Math.hypot(mx, mz);
    let speed = 0;
    if (m > 0.12) {
      mx /= m;
      mz /= m;
      speed = m > 0.62 ? 6.3 : 2.8;
      this.a += angleDiff(this.a, Math.atan2(mz, mx)) * Math.min(1, 14 * dt);
    } else mx = mz = 0;
    const k = Math.min(1, 12 * dt);
    this.vx += (mx * speed - this.vx) * k;
    this.vz += (mz * speed - this.vz) * k;
    const sp = Math.hypot(this.vx, this.vz);
    const ox = this.x, oz = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.collide();
    if (this.surfaceAt(this.x, this.z) === Surf.Water) {
      this.x = ox;
      this.z = oz;
    }
    this.phase += sp * dt * 3.2;
    this.swing += ((sp > 0.3 ? clamp(0.2 + sp * 0.11, 0, 0.95) : 0) - this.swing) * Math.min(1, 12 * dt);
  }

  surfaceAt(x: number, z: number): Surf {
    const s = this.g.city.surf;
    const ix = Math.max(0, Math.min(799, Math.floor(x))), iz = Math.max(0, Math.min(799, Math.floor(z)));
    return s[iz * 800 + ix] as Surf;
  }

  /** stay out of walls and parked cars */
  private collide() {
    const r = this.g.city.col.resolve(this.x, this.z, 0.42, () => {});
    this.x = r.x;
    this.z = r.z;
    for (const v of this.g.vehicles) {
      if (Math.abs(v.x - this.x) > 6 || Math.abs(v.z - this.z) > 6) continue;
      for (const [cx, cz, cr] of v.circles()) {
        const dx = this.x - cx, dz = this.z - cz;
        const d = Math.hypot(dx, dz);
        const min = cr + 0.42;
        if (d >= min || d < 0.001) continue;
        const nx = dx / d, nz = dz / d;
        const closing = v.vx * nx + v.vz * nz;
        this.x = cx + nx * min;
        this.z = cz + nz * min;
        if (closing > 4.5 && this.down <= 0) {
          this.hurt((closing - 4) * 3, v.vx, v.vz);
          if (v.driver === 'ai') v.horn = 0.7;
        }
      }
    }
  }

  hurt(amount: number, vx = 0, vz = 0) {
    const g = this.g;
    if (g.over || g.attracting || amount <= 0) return;
    this.health -= amount;
    this.sinceHurt = 0;
    g.damageFlash = Math.min(1, g.damageFlash + amount / 40);
    if (!this.vehicle && Math.hypot(vx, vz) > 3) {
      this.down = 1.4;
      this.vx = vx * 0.5;
      this.vz = vz * 0.5;
    }
    g.audio.hurt();
    if (this.health <= 0) {
      this.health = 0;
      g.die();
    }
  }

  /** the car that the enter button would take */
  nearCar(): Vehicle | null {
    if (this.vehicle || this.down > 0) return null;
    let best: Vehicle | null = null, bd = 2.4;
    for (const v of this.g.vehicles) {
      if (v.wreck || v.burn >= 0) continue;
      const d = v.distanceTo(this.x, this.z);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  toggleCar() {
    if (this.vehicle) this.exit();
    else this.enter();
  }

  private enter() {
    const g = this.g;
    const v = this.nearCar();
    if (!v) return;
    if (v.driver !== 'none' && v.speed > 7) return;
    if (v.driver === 'ai' || v.driver === 'cop') {
      const cop = v.driver === 'cop' || v.type === 'policie';
      const c = Math.cos(v.a), s = Math.sin(v.a);
      const out = g.peds.make(v.x + s * (v.spec.wid / 2 + 0.7), v.z - c * (v.spec.wid / 2 + 0.7), cop);
      if (!cop) {
        g.peds.scare(out, v.x, v.z, 6);
        g.peds.speak(out, ['Moje auto!', 'Zloděj!', 'Vrať mi to!', 'Volám policajty!', 'Ještě mám leasing!']);
      }
      g.wanted.crime(cop ? 70 : 28, v.x, v.z, cop);
    } else if (v.type === 'policie') g.wanted.crime(55, v.x, v.z, false);
    else if (!v.keep && v.parkSpot >= 0 && Math.random() < 0.6) {
      g.wanted.crime(12, v.x, v.z, false);
      if (Math.random() < 0.5) g.audio.alarm();
    }
    if (v.driver !== 'none' || (!v.keep && v.parkSpot >= 0)) g.stats.stolen++;
    v.driver = 'player';
    v.ai = null;
    v.siren = false;
    v.handbrake = false;
    v.parkSpot = -1;
    this.vehicle = v;
    this.x = v.x;
    this.z = v.z;
    g.audio.door();
    g.carEntered(v);
    g.missions.onEnter(v);
  }

  exit(force = false) {
    const g = this.g;
    const v = this.vehicle;
    if (!v) return;
    const c = Math.cos(v.a), s = Math.sin(v.a);
    const side = v.spec.wid / 2 + 0.65;
    // driver sits on the left
    const options: [number, number][] = [
      [v.x + s * side, v.z - c * side],
      [v.x - s * side, v.z + c * side],
      [v.x - c * (v.spec.len / 2 + 0.8), v.z - s * (v.spec.len / 2 + 0.8)],
      [v.x + c * (v.spec.len / 2 + 0.8), v.z + s * (v.spec.len / 2 + 0.8)],
    ];
    const free = options.find(([x, z]) => !g.city.col.solid(x, z, 0.35) && this.surfaceAt(x, z) !== Surf.Water);
    if (!free && !force) return;
    const [x, z] = free ?? options[0];
    const speed = v.speed;
    this.vehicle = null;
    this.x = x;
    this.z = z;
    this.a = v.a;
    this.vx = 0;
    this.vz = 0;
    v.driver = 'none';
    v.throttle = v.brake = v.steer = 0;
    v.handbrake = false;
    v.idle = 0;
    g.audio.door();
    if (speed > 8) this.hurt((speed - 7) * 1.6, v.vx, v.vz);
  }

  /** abandon the car to traffic (used when a mission takes it away) */
  release(v: Vehicle) {
    const roads = this.g.city.roads;
    const n = roads.nodes[roads.nearest(v.x, v.z)];
    v.driver = 'ai';
    v.ai = newAi('cruise', n.id, n.links[0]);
    v.ai.path = [{ x: n.x, z: n.z, speed: 9 }];
  }

  shoot() {
    const g = this.g;
    if (this.cooldown > 0 || this.down > 0) return;
    this.cooldown = 0.24;
    const v = this.vehicle;
    const ox = v ? v.x : this.x, oz = v ? v.z : this.z;
    const heading = v ? v.a : this.a;
    const cone = v ? 2.2 : 0.95;
    let best = 30, aim = heading;
    const consider = (x: number, z: number, weight: number) => {
      const d = dist(ox, oz, x, z);
      if (d > 30 || d < 0.5) return;
      const off = Math.abs(angleDiff(heading, Math.atan2(z - oz, x - ox)));
      if (off > cone) return;
      const score = d * (1 + off) * weight;
      if (score < best && g.city.col.clear(ox, oz, x, z, 0.15)) {
        best = score;
        aim = Math.atan2(z - oz, x - ox);
      }
    };
    for (const t of g.vehicles) {
      if (t === v || t.wreck) continue;
      const lead = dist(ox, oz, t.x, t.z) / 46;
      consider(t.x + t.vx * lead, t.z + t.vz * lead, t.tag === 'target' ? 0.3 : t.driver === 'cop' ? 0.7 : t.driver === 'none' ? 1.8 : 1.2);
    }
    for (const p of g.peds.list) if (p.state !== 'down') consider(p.x, p.z, p.cop ? 0.7 : 1.6);
    if (!v) this.a = aim;
    const off = v ? v.spec.len / 2 : 0.6;
    g.shoot(ox + Math.cos(aim) * off, oz + Math.sin(aim) * off, aim, v);
  }
}
