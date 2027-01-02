/** the hero: walking, getting in and out of cars */
import { angleDiff } from '../core/math.ts';
import { tonda, vest } from '../entities/outfits.ts';
import { Surf } from '../world/layout.ts';
import { Act, Body } from './body.ts';
import { CARJACK, COP_CARJACK, TIRED, VEST_GONE } from './dialogue.ts';
import { ALARM, YOU } from './street.ts';
import type { Game } from './game.ts';
import { newAi } from './traffic.ts';
import type { Vehicle } from './vehicle.ts';

/** an officer thrown out of his car: metres a second, and how far that takes him before the ground stops him */
const THROWN = 6, FLIGHT = 1.25;

export class Player {
  x = 0;
  z = 0;
  a = 0;
  vx = 0;
  vz = 0;
  health = 100;
  money = 0;
  vehicle: Vehicle | null = null;
  readonly look = tonda();
  /** (tired, so he stoops a little) */
  readonly body = new Body(0.16, 0.4);
  /** he has just had somebody in his sights */
  private aimed = false;
  /** seconds for which he has to stand like that to let one go */
  relief = 0;
  down = 0;
  sinceHurt = 99;
  /** what is left of the vest, 0..100 */
  armor = 0;
  /** breath for running, 0..1 */
  stamina = 1;
  winded = false;
  running = false;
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
    this.running = false;
    this.body.place(x, z, a);
  }

  update(dt: number) {
    this.move(dt);
    if (!this.vehicle) this.embody(dt);
  }

  /** what his body makes of it */
  private embody(dt: number) {
    const g = this.g, b = this.body, still = Math.hypot(this.vx, this.vz) < 0.5;
    this.relief -= dt;
    b.down = 0;
    b.eyes = NaN;
    if (g.over || this.down > 0) {
      b.aim = NaN;
      b.blow = -1;
      // (the police want him on his knees, the hospital takes him lying down)
      if (g.over?.kind === 'police' && this.down <= 0) b.act = Act.Kneel;
      else b.down = g.over ? Infinity : this.down;
    } else {
      g.arms.handle(b);
      const t = g.focus.talker;
      if (t) b.eyes = Math.atan2(t.z - this.z, t.x - this.x);
      else if (Number.isNaN(b.aim) && this.relief > 0) b.act = Act.Relief;
      else if (Number.isNaN(b.aim) && this.winded && still) b.act = Act.Puff;
    }
    // when he lets go of a target he stays turned the way he stood
    const aims = !Number.isNaN(b.aim);
    if (this.aimed && !aims && still) this.a = b.chest;
    this.aimed = aims;
    vest(this.look, this.armor > 0);
    b.step(dt, this.x, this.z, this.a);
  }

  private move(dt: number) {
    const g = this.g;
    const input = g.input;
    this.sinceHurt += dt;
    if (this.sinceHurt > 7 && this.health > 0 && this.health < 100) this.health = Math.min(100, this.health + 3 * dt);
    const v = this.vehicle;
    if (v || this.down > 0) this.running = false;
    if (v) {
      this.breathe(dt, false);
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
    const stands = g.focus.stands(Math.hypot(mx, mz) > 0.12);
    if (stands) mx = mz = 0;
    if (Math.hypot(mx, mz) <= 0.12) {
      const at = g.focus.approach();
      if (at) {
        mx = at.x;
        mz = at.z;
      }
    }
    let m = Math.hypot(mx, mz);
    // the run button on its own carries him on the way he is facing
    if (input.run && !this.winded && m <= 0.12 && !stands) {
      mx = Math.cos(this.a);
      mz = Math.sin(this.a);
      m = 1;
    }
    let speed = 0;
    this.running = input.run && !this.winded && m > 0.12;
    this.breathe(dt, m > 0.12);
    if (m > 0.12) {
      mx /= m;
      mz /= m;
      speed = this.running ? 9.4 : m > 0.62 ? 6.3 : 2.8;
      this.a += angleDiff(this.a, Math.atan2(mz, mx)) * Math.min(1, 14 * dt);
    } else mx = mz = 0;
    const k = Math.min(1, 12 * dt);
    this.vx += (mx * speed - this.vx) * k;
    this.vz += (mz * speed - this.vz) * k;
    const ox = this.x, oz = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.collide();
    if (this.surfaceAt(this.x, this.z) === Surf.Water) {
      this.x = ox;
      this.z = oz;
    }
    if (this.running && Math.random() < dt * 14) g.fx.dust(this.x - this.vx * 0.08, this.z - this.vz * 0.08, 0.6, 0.55, 0.48);
  }

  private breathe(dt: number, moving: boolean) {
    if (this.running) {
      this.stamina -= dt / 11;
      if (this.stamina > 0) return;
      this.stamina = 0;
      this.winded = true;
      this.running = false;
      this.g.tonda(this.g.street.fresh(TIRED));
    } else {
      this.stamina = Math.min(1, this.stamina + dt / (moving ? 9 : 5));
      if (this.stamina > 0.3) this.winded = false;
    }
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

  /** `soak` is the part of it a vest takes */
  hurt(amount: number, vx = 0, vz = 0, soak = 0.65) {
    const g = this.g;
    if (g.over || g.attracting || amount <= 0) return;
    if (this.armor > 0) {
      const taken = Math.min(this.armor, amount * soak);
      this.armor -= taken;
      amount -= taken;
      if (this.armor < 1) {
        this.armor = 0;
        g.tonda(VEST_GONE, ALARM);
      }
    }
    this.health -= amount;
    this.body.kick = Math.max(this.body.kick, 0.8);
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
      const way = this.wayOut(v);
      const out = g.peds.make(way.x, way.z, cop);
      if (!cop) {
        g.peds.scare(out, v.x, v.z, 6);
        g.peds.speak(out, CARJACK, YOU);
      } else {
        // he stays on the ground beside the car for a while: he gets to finish his say, and the thumb gets to the gas
        out.state = 'down';
        out.timer = 3;
        // (thrown well clear, or a car across the screen would hide him)
        out.kx = Math.cos(way.to) * THROWN;
        out.kz = Math.sin(way.to) * THROWN;
        out.a = way.a;
        g.peds.speak(out, COP_CARJACK, YOU);
      }
      g.wanted.crime(cop ? 70 : 28, v.x, v.z, cop);
    } else if (v.type === 'policie') g.wanted.crime(55, v.x, v.z, false);
    else if (!v.keep && v.parkSpot >= 0 && Math.random() < 0.6) {
      // (the alarm makes somebody ring the police)
      const alarm = Math.random() < 0.5;
      g.wanted.crime(alarm ? 20 : 12, v.x, v.z, false);
      if (alarm) g.audio.alarm();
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

  /**
   * Where somebody thrown out of a car has room to fly and to lie: by the driver's door, the other one, over the boot or
   * over the bonnet, whichever comes first with no wall, no water and no other car there, or else with the least of them.
   */
  private wayOut(v: Vehicle) {
    const g = this.g;
    const side = v.spec.wid / 2 + 0.7, end = v.spec.len / 2 + 0.7;
    const ways = [[-Math.PI / 2, side], [Math.PI / 2, side], [Math.PI, end], [0, end]].map(([turn, off]) => {
      const to = v.a + turn, c = Math.cos(to), s = Math.sin(to);
      // (aslant, or from above he would look to be standing; his feet stay clear of the car)
      const a = to + (turn > 0 ? -0.77 : 0.77);
      const x = v.x + c * off, z = v.z + s * off, lx = x + c * FLIGHT, lz = z + s * FLIGHT;
      const spots = [
        ...[0, 0.5, 1].map((k) => [x + (lx - x) * k, z + (lz - z) * k, 0.4]),
        // his feet, his chest and his head
        ...[[-0.9, 0.3], [0.7, 0.4], [1.35, 0.3]].map(([l, r]) => [lx + Math.cos(a) * l, lz + Math.sin(a) * l, r]),
      ];
      const taken = spots.filter(([px, pz, r]) =>
        g.city.col.solid(px, pz, r) || this.surfaceAt(px, pz) === Surf.Water || g.vehicles.some((o) => o !== v && o.distanceTo(px, pz) < r)).length;
      return { x, z, to, a, taken };
    });
    return ways.reduce((best, w) => (w.taken < best.taken ? w : best));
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
    this.body.place(x, z, v.a);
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
}
