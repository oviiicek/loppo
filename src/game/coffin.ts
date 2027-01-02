/** uncle Lojza, strapped to the roof of a small car */
import { pick, rnd } from '../core/rng.ts';
import { uncle } from '../entities/outfits.ts';
import { Act, Body as Bones } from './body.ts';
import { UNCLE } from './dialogue.ts';
import type { Game } from './game.ts';
import type { Vehicle } from './vehicle.ts';

const ON_FALL = [
  'Lojza takhle rychle zaživa nikdy nechodil!',
  'I po smrti zdrhá před prací!',
  'Babka volá: „Byla to rána! To byl Lojza?!“',
  'Vrať ho! Má na sobě babčin prsten!',
  'Farář si účtuje čekání!',
  'Strejdo, sem jsme nejeli!',
  'To už je druhá smrtelná nehoda jednoho člověka.',
];

interface Body { x: number; z: number; a: number; vx: number; vz: number; w: number; y: number; vy: number }

const body = (): Body => ({ x: 0, z: 0, a: 0, vx: 0, vz: 0, w: 0, y: 0, vy: 0 });

export class Coffin {
  readonly car: Vehicle;
  loaded = true;
  /** 0 tight .. 1 gone */
  strain = 0;
  falls = 0;
  loading = 0;
  box = body();
  uncle = body();
  readonly suit = uncle();
  readonly corpse = Bones.laid(Act.Corpse);
  private lastVx = 0;
  private lastVz = 0;
  private grace = 1.5;

  constructor(car: Vehicle) {
    this.car = car;
    this.ride();
  }

  private ride() {
    const v = this.car;
    const c = Math.cos(v.a), s = Math.sin(v.a);
    const b = this.box;
    b.x = v.x - c * 0.6;
    b.z = v.z - s * 0.6;
    b.a = v.a;
    b.y = 1.6;
  }

  update(dt: number, g: Game) {
    const v = this.car;
    if (this.loaded) {
      this.ride();
      const acc = Math.hypot(v.vx - this.lastVx, v.vz - this.lastVz) / Math.max(dt, 0.001);
      this.lastVx = v.vx;
      this.lastVz = v.vz;
      if (this.grace > 0) {
        this.grace -= dt;
        return;
      }
      if (acc > 16) this.strain += (Math.min(acc, 420) - 16) * dt * 0.072;
      else this.strain = Math.max(0, this.strain - dt * 0.14);
      if (this.strain >= 1 || v.wreck) this.fall(g);
      return;
    }
    this.slide(this.box, dt, g, 0.62, 7.5);
    this.slide(this.uncle, dt, g, 0.45, 9);
    this.corpse.fell = this.uncle.a;
    const near = v.distanceTo(this.box.x, this.box.z) < 3.4 && v.speed < 1.2 && g.player.vehicle === v && !v.wreck;
    this.loading = near ? this.loading + dt : 0;
    if (this.loading > 1.6) {
      this.loaded = true;
      this.strain = 0;
      this.grace = 1.5;
      this.lastVx = v.vx;
      this.lastVz = v.vz;
      g.audio.door();
      g.message(pick(['Strejda zase sedí. Teda leží.', 'Naloženo. Tentokrát víc pásky.', 'Lojza je zpátky na palubě.']), 'good');
    }
  }

  private slide(b: Body, dt: number, g: Game, r: number, friction: number) {
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 0) {
      const k = Math.max(0, sp - friction * dt * (b.y > 0.02 ? 0.2 : 1)) / sp;
      b.vx *= k;
      b.vz *= k;
    }
    b.vy -= 18 * dt;
    b.y += b.vy * dt;
    if (b.y <= 0) {
      if (b.vy < -4) {
        g.audio.thud();
        g.fx.dust(b.x, b.z, 0.55, 0.5, 0.45);
        b.vy *= -0.32;
      } else b.vy = 0;
      b.y = 0;
    }
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.a += b.w * dt;
    b.w *= Math.exp(-2.2 * dt);
    const res = g.city.col.resolve(b.x, b.z, r, (nx, nz) => {
      const vn = b.vx * nx + b.vz * nz;
      if (vn < 0) {
        b.vx -= nx * vn * 1.6;
        b.vz -= nz * vn * 1.6;
        b.w += rnd(-4, 4);
      }
    });
    b.x = res.x;
    b.z = res.z;
    // passing traffic does not stop for the dead
    for (const o of g.vehicles) {
      if (o === this.car && o.speed < 3) continue;
      if (o.speed < 1.5 || Math.abs(o.x - b.x) > 7 || Math.abs(o.z - b.z) > 7) continue;
      if (o.distanceTo(b.x, b.z) > r * 0.8 || b.y > 0.8) continue;
      b.vx = o.vx * 1.15 + rnd(-2, 2);
      b.vz = o.vz * 1.15 + rnd(-2, 2);
      b.vy = rnd(3, 6);
      b.w = rnd(-7, 7);
      g.audio.thud();
      if (b === this.box && Math.random() < 0.5) g.fx.say('Ťuk!', () => ({ x: b.x, y: 2, z: b.z }), 1, 'bad');
    }
  }

  private fall(g: Game) {
    const v = this.car;
    this.loaded = false;
    this.falls++;
    this.loading = 0;
    const b = this.box, u = this.uncle;
    b.vx = v.vx * 0.85 + rnd(-3, 3);
    b.vz = v.vz * 0.85 + rnd(-3, 3);
    b.vy = 4;
    b.w = rnd(-5, 5);
    u.x = b.x;
    u.z = b.z;
    u.y = b.y + 0.3;
    u.a = b.a + rnd(-0.5, 0.5);
    u.vx = v.vx * 1.05 + rnd(-4, 4);
    u.vz = v.vz * 1.05 + rnd(-4, 4);
    u.vy = 5.5;
    u.w = rnd(-6, 6);
    this.strain = 0;
    g.audio.thud();
    g.audio.fall();
    g.message(this.falls === 1 ? 'Strejda vystoupil za jízdy!' : pick(ON_FALL), 'bad');
    g.fx.shake = Math.min(1, g.fx.shake + 0.5);
    for (const p of g.peds.list) if (Math.hypot(p.x - b.x, p.z - b.z) < 18) {
      g.peds.scare(p, b.x, b.z, 3);
      if (Math.random() < 0.3) g.peds.speak(p, UNCLE);
    }
  }
}
