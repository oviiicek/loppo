/** arcade car physics and collisions */
import { clamp } from '../core/math.ts';
import type { VehicleType } from '../entities/models.ts';
import type { Collision } from '../world/collision.ts';
import { Surf } from '../world/layout.ts';

export interface Spec {
  name: string;
  len: number;
  wid: number;
  mass: number;
  accel: number;
  top: number;
  brake: number;
  grip: number;
  turn: number;
  colors: [number, number, number][];
}

const rgb = (h: number): [number, number, number] => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const CAR_COLORS = [0xd8362c, 0x2f6fd0, 0xeeeeea, 0x23262d, 0x9aa2ab, 0x2f9a5a, 0xe07a1f, 0x7a2f6a, 0x1f8f95, 0xc9b27a, 0x8a1f24, 0x5c87b8].map(rgb);

export const SPECS: Record<Exclude<VehicleType, 'tram' | 'tramMid' | 'loco' | 'wagon'>, Spec> = {
  kuna: { name: 'Kuna 1.2', len: 3.8, wid: 1.78, mass: 1000, accel: 9, top: 30, brake: 24, grip: 10, turn: 2.75, colors: CAR_COLORS },
  jezevec: { name: 'Jezevec sedan', len: 4.5, wid: 1.86, mass: 1300, accel: 9.5, top: 34, brake: 24, grip: 10, turn: 2.6, colors: CAR_COLORS },
  rys: { name: 'Rys GT', len: 4.4, wid: 1.98, mass: 1200, accel: 15, top: 47, brake: 30, grip: 11.5, turn: 2.75, colors: [0xd8251c, 0xf5c518, 0x1f57d0, 0x141519, 0x35b04a].map(rgb) },
  taxi: { name: 'Taxík', len: 4.5, wid: 1.86, mass: 1300, accel: 10, top: 35, brake: 24, grip: 10, turn: 2.65, colors: [rgb(0xf7c51e)] },
  policie: { name: 'Policejní Jezevec', len: 4.5, wid: 1.86, mass: 1500, accel: 12.5, top: 40, brake: 28, grip: 11.5, turn: 2.75, colors: [rgb(0xdfe3ea)] },
  mravenec: { name: 'Dodávka Mravenec', len: 5.0, wid: 2.06, mass: 1900, accel: 7.5, top: 28, brake: 20, grip: 9, turn: 2.35, colors: [0xf0f0ec, 0x2f6fd0, 0xc9342c, 0x39404a, 0xe8b22a].map(rgb) },
  sanitka: { name: 'Sanitka', len: 5.2, wid: 2.1, mass: 2100, accel: 9, top: 33, brake: 22, grip: 9.5, turn: 2.4, colors: [rgb(0xf4e04a)] },
  bizon: { name: 'Náklaďák Bizon', len: 7.8, wid: 2.5, mass: 5200, accel: 5.2, top: 24, brake: 15, grip: 9, turn: 1.75, colors: [0xc9342c, 0x2f6fd0, 0x2f9a5a, 0xe8b22a, 0x9aa2ab].map(rgb) },
  hasici: { name: 'Hasiči', len: 8.2, wid: 2.5, mass: 5600, accel: 6.5, top: 28, brake: 17, grip: 9, turn: 1.75, colors: [rgb(0xd1221a)] },
  popelari: { name: 'Popelářské auto', len: 7.8, wid: 2.5, mass: 5500, accel: 4.8, top: 22, brake: 14, grip: 9, turn: 1.75, colors: [rgb(0xf08a18)] },
  traktor: { name: 'Traktor', len: 3.4, wid: 2.3, mass: 2600, accel: 5, top: 16, brake: 14, grip: 12, turn: 2.5, colors: [0xc9342c, 0x2f8a3a, 0x2f62b8].map(rgb) },
};
export type CarType = keyof typeof SPECS;

export interface Waypoint { x: number; z: number; speed: number; stop?: { node: number; axis: 0 | 1 } }

export interface Ai {
  kind: 'cruise' | 'chase' | 'racer' | 'tuner';
  path: Waypoint[];
  from: number;
  to: number;
  stuck: number;
  reverse: number;
  ignore: number;
  repath: number;
  wait: number;
}

export type Driver = 'none' | 'ai' | 'player' | 'cop';

/** a front door: 0 shut .. 1 wide open, how far it can go before it hits something, and for how many seconds more nobody shuts it. See doors.ts */
export interface Door { open: number; room: number; stays: number }

let nextId = 1;

export class Vehicle {
  readonly id = nextId++;
  readonly type: CarType;
  readonly spec: Spec;
  x: number;
  z: number;
  a: number;
  vx = 0;
  vz = 0;
  w = 0;
  throttle = 0;
  brake = 0;
  steer = 0;
  handbrake = false;
  color: [number, number, number];
  health = 100;
  burn = -1;
  wreck = false;
  dead = false;
  driver: Driver = 'none';
  ai: Ai | null = null;
  siren = false;
  braking = 0;
  roll = 0;
  paint = 0;
  blind = 0;
  /** kept alive for a mission */
  keep = false;
  tag = '';
  parkSpot = -1;
  /** seconds since anything touched it */
  idle = 0;
  /** when the hero last sat in it, rammed it, shot at it or set it alight */
  blame = -999;
  horn = 0;
  skidL: [number, number] | null = null;
  skidR: [number, number] | null = null;
  slide = 0;
  /** the driver's and the other one */
  readonly doors: [Door, Door] = [{ open: 0, room: 1, stays: 0 }, { open: 0, room: 1, stays: 0 }];

  constructor(type: CarType, x: number, z: number, a: number, color?: [number, number, number]) {
    this.type = type;
    this.spec = SPECS[type];
    this.x = x;
    this.z = z;
    this.a = a;
    this.color = color ?? this.spec.colors[Math.floor(Math.random() * this.spec.colors.length)];
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }
  /** is any of its doors open? */
  get ajar() {
    return this.doors[0].open > 0 || this.doors[1].open > 0;
  }
  /** both doors, at once and without a sound */
  shut() {
    for (const d of this.doors) d.open = d.stays = 0;
  }
  get forwardSpeed() {
    return this.vx * Math.cos(this.a) + this.vz * Math.sin(this.a);
  }

  /** how fast it is coming at another one, in metres a second */
  towards(o: Vehicle): number {
    const dx = o.x - this.x, dz = o.z - this.z;
    return (this.vx * dx + this.vz * dz) / (Math.hypot(dx, dz) || 1);
  }

  /** collision circles along the body: [x, z, radius] */
  circles(): [number, number, number][] {
    const r = this.spec.wid / 2;
    const c = Math.cos(this.a), s = Math.sin(this.a);
    const end = this.spec.len / 2 - r;
    const offs = this.spec.len > 6 ? [-end, -end / 2.6, end / 2.6, end] : [-end, 0, end];
    return offs.map((o) => [this.x + c * o, this.z + s * o, r]);
  }

  /** distance from a point to the car body */
  distanceTo(px: number, pz: number): number {
    const c = Math.cos(this.a), s = Math.sin(this.a);
    const dx = px - this.x, dz = pz - this.z;
    const f = Math.abs(dx * c + dz * s) - this.spec.len / 2;
    const r = Math.abs(-dx * s + dz * c) - this.spec.wid / 2;
    return Math.hypot(Math.max(0, f), Math.max(0, r));
  }

  get asleep() {
    return this.driver === 'none' && !this.throttle && !this.brake && this.vx * this.vx + this.vz * this.vz < 0.01 && Math.abs(this.w) < 0.02;
  }

  integrate(dt: number, surf: Surf, wet: number) {
    const s = this.spec;
    const c = Math.cos(this.a), sn = Math.sin(this.a);
    let vf = this.vx * c + this.vz * sn;
    let vr = -this.vx * sn + this.vz * c;
    const off = surf === Surf.Grass || surf === Surf.Field || surf === Surf.Dirt;
    const top = s.top * (off && this.type !== 'traktor' ? 0.62 : 1) * (this.health < 30 ? 0.72 : 1);
    const dead = this.wreck;
    this.braking = 0;
    if (!dead && this.throttle > 0) {
      if (vf < -0.6) {
        vf += s.brake * this.throttle * dt;
        this.braking = 1;
      } else if (vf < top) vf += s.accel * this.throttle * dt * Math.max(0.12, 1 - (vf / top) ** 3);
    }
    if (!dead && this.brake > 0) {
      if (vf > 0.6) {
        vf -= s.brake * this.brake * dt;
        this.braking = 1;
      } else if (vf > -Math.min(12, s.top * 0.3)) vf -= s.accel * 0.75 * this.brake * dt;
    }
    vf -= vf * (off ? 0.55 : 0.07) * dt;
    if (vf > top) vf -= (vf - top) * 1.5 * dt;
    if (!this.throttle && !this.brake) {
      const drag = (this.driver === 'none' ? 6 : 1.8) * dt;
      vf -= Math.sign(vf) * Math.min(Math.abs(vf), drag);
    }
    let grip = s.grip * (off ? 0.72 : 1) * (1 - 0.3 * wet);
    if (this.handbrake) {
      grip *= 0.2;
      vf -= vf * 0.85 * dt;
    }
    if (this.driver === 'none') grip = Math.min(grip, 4);
    const before = Math.abs(vr);
    vr *= Math.exp(-grip * dt);
    // give back part of the sideways energy so corners do not feel like braking
    if (!this.handbrake && this.throttle > 0) vf += Math.sign(vf) * (before - Math.abs(vr)) * 0.3;
    this.slide = Math.abs(vr);

    const sp = Math.abs(vf);
    const cap = Math.min(1, sp / 6.5) * (1 - 0.3 * clamp((sp - 16) / 24, 0, 1));
    let yaw = dead ? 0 : this.steer * s.turn * cap * Math.sign(vf);
    if (this.handbrake && sp > 5) yaw *= 1.45;
    const follow = this.driver === 'none' ? 2 : this.handbrake ? 5 : 11;
    this.w += (yaw - this.w) * Math.min(1, follow * dt);
    this.a += this.w * dt;
    this.vx = c * vf - sn * vr;
    this.vz = sn * vf + c * vr;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const lean = clamp(-this.w * sp * 0.0022, -0.07, 0.07);
    this.roll += (lean - this.roll) * Math.min(1, 8 * dt);
    if (this.asleep) this.vx = this.vz = this.w = 0;
  }

  private get inertia() {
    return (this.spec.len * this.spec.len + this.spec.wid * this.spec.wid) / 11;
  }

  /** push out of buildings and props; returns the hardest impact speed */
  collideStatic(col: Collision): { impact: number; x: number; z: number } {
    let impact = 0, hx = 0, hz = 0;
    const I = this.inertia;
    for (const [cx0, cz0, r] of this.circles()) {
      let cx = cx0, cz = cz0;
      const res = col.resolve(cx, cz, r, (nx, nz, depth) => {
        cx += nx * depth;
        cz += nz * depth;
        const px = cx - nx * r - this.x, pz = cz - nz * r - this.z;
        const vpx = this.vx - this.w * pz, vpz = this.vz + this.w * px;
        const vn = vpx * nx + vpz * nz;
        if (vn >= 0) return;
        const cr = px * nz - pz * nx;
        const j = (-(1.22) * vn) / (1 + (cr * cr) / I);
        this.vx += nx * j;
        this.vz += nz * j;
        this.w += (cr * j) / I;
        // a little friction along the wall
        const tx = -nz, tz = nx;
        const vt = this.vx * tx + this.vz * tz;
        this.vx -= tx * vt * 0.012;
        this.vz -= tz * vt * 0.012;
        if (-vn > impact) {
          impact = -vn;
          hx = this.x + px;
          hz = this.z + pz;
        }
      });
      this.x += res.x - cx0;
      this.z += res.z - cz0;
    }
    return { impact, x: hx, z: hz };
  }
}

/** elastic-ish bump between two cars; returns impact speed */
export function collideCars(a: Vehicle, b: Vehicle): { impact: number; x: number; z: number } {
  let impact = 0, hx = 0, hz = 0;
  const reach = (a.spec.len + b.spec.len) / 2 + 0.6;
  if (Math.abs(a.x - b.x) > reach || Math.abs(a.z - b.z) > reach) return { impact, x: 0, z: 0 };
  const ca = a.circles(), cb = b.circles();
  const ma = a.spec.mass, mb = b.spec.mass;
  const Ia = (a.spec.len ** 2 + a.spec.wid ** 2) / 11, Ib = (b.spec.len ** 2 + b.spec.wid ** 2) / 11;
  // only the deepest contact, so long cars are not pushed several times
  let best = 0, bnx = 0, bnz = 0, bx = 0, bz = 0;
  for (const [ax, az, ar] of ca)
    for (const [ox, oz, br] of cb) {
      const dx = ax - ox, dz = az - oz;
      const d = Math.hypot(dx, dz);
      const depth = ar + br - d;
      if (depth > best && d > 0.001) {
        best = depth;
        bnx = dx / d;
        bnz = dz / d;
        bx = ox + bnx * br;
        bz = oz + bnz * br;
      }
    }
  if (best <= 0) return { impact, x: 0, z: 0 };
  const share = mb / (ma + mb);
  a.x += bnx * best * share;
  a.z += bnz * best * share;
  b.x -= bnx * best * (1 - share);
  b.z -= bnz * best * (1 - share);
  const rax = bx - a.x, raz = bz - a.z, rbx = bx - b.x, rbz = bz - b.z;
  const vx = a.vx - a.w * raz - (b.vx - b.w * rbz);
  const vz = a.vz + a.w * rax - (b.vz + b.w * rbx);
  const vn = vx * bnx + vz * bnz;
  if (vn < 0) {
    const cra = rax * bnz - raz * bnx, crb = rbx * bnz - rbz * bnx;
    const j = (-1.3 * vn) / (1 / ma + 1 / mb + (cra * cra) / (ma * Ia) + (crb * crb) / (mb * Ib));
    a.vx += (bnx * j) / ma;
    a.vz += (bnz * j) / ma;
    a.w += (cra * j) / (ma * Ia);
    b.vx -= (bnx * j) / mb;
    b.vz -= (bnz * j) / mb;
    b.w -= (crb * j) / (mb * Ib);
    impact = -vn;
    hx = bx;
    hz = bz;
  }
  return { impact, x: hx, z: hz };
}
