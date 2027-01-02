/**
 * How somebody stands, walks, aims, falls and gets up again. Every step of the game moves the few numbers in a Body;
 * a picture only reads them and works out from them how each bone lies (pose() and its bones), so it may be drawn twice
 * or not at all. The feet are put down where they really are and the legs follow, that is why nobody slides.
 */
import { angleDiff, clamp, lerp, smoothstep, TAU } from '../core/math.ts';
import { Bone, BONES, REST, SLOTS } from '../entities/people.ts';
import type { Outfit } from '../entities/outfits.ts';
import type { WeaponId } from '../entities/weapons.ts';
import type { P3 } from '../gfx/geometry.ts';

/** what the arms and the trunk are busy with. The legs look after themselves */
export const enum Act {
  Rest,
  /** aiming: in both hands, at the shoulder, on it, and a bottle ready to fly */
  Pistol, Rifle, Rocket, Bottle,
  /** ready to hit with one hand, with both, and with bare fists */
  Club, Bat, Guard,
  /** a long gun carried, a shovel over the shoulder, a bottle in the hand */
  Carry, Shoulder, Hold,
  HandsUp, Panic, Talk, Hail,
  /** ways to stand about */
  Pockets, Akimbo, Crossed, Behind, Phone, Cane,
  Sit, Kneel, Puff,
  /** on the way down, on the ground, and laid out by the undertaker */
  Fall, Lie, Corpse,
}
const ACTS = 27;

/** a blow or a throw, over in a quarter of a second */
export const enum Move { None, Jab, Slap, Sweep, Throw, Smash }

interface Stance {
  /** the hands: so far forward, up and to the right of the point between the shoulders. Without one the arm hangs down and swings */
  r?: P3; l?: P3;
  /** which way the elbows point */
  er?: P3; el?: P3;
  /** what is in the right hand: how far it is turned aside and tipped up */
  aside?: number; tip?: number;
  /** bent forward; the left shoulder ahead; the knees give; the head down */
  lean?: number; blade?: number; drop?: number; nod?: number;
  /** the left foot and the right one: forward and aside of where they usually stand */
  feet?: [number, number, number, number];
}
const OUT_R: P3 = [-0.4, -0.7, 0.6], OUT_L: P3 = [-0.4, -0.7, -0.6];
const WIDE: Stance['feet'] = [0.19, -0.02, -0.18, 0.05];

const STANCES: Record<Act, Stance> = {
  [Act.Rest]: {},
  [Act.Pistol]: { r: [0.6, -0.03, 0.05], l: [0.57, -0.075, -0.01], er: [-0.1, -0.9, 0.5], el: [-0.1, -0.9, -0.5], blade: 0.1, drop: 0.05, lean: 0.06, nod: 0.06, feet: [0.11, -0.05, -0.1, 0.05] },
  [Act.Rifle]: { r: [0.25, -0.1, 0.17], l: [0.59, -0.09, 0.14], er: [-0.3, -0.5, 0.8], el: [0, -1, -0.35], blade: 0.5, drop: 0.07, lean: 0.1, nod: 0.08, feet: WIDE },
  [Act.Rocket]: { r: [0.26, 0, 0.26], l: [0.5, 0.01, 0.17], er: [-0.1, -1, 0.5], el: [0.1, -1, -0.3], blade: 0.4, drop: 0.09, lean: 0.05, nod: 0.04, feet: WIDE },
  [Act.Bottle]: { r: [-0.17, 0.3, 0.38], l: [0.56, 0.04, -0.2], er: [-0.5, -0.2, 1], el: [0, -1, -0.5], tip: 0.5, blade: 0.6, drop: 0.07, lean: -0.1, feet: WIDE },
  [Act.Club]: { r: [-0.02, 0.27, 0.38], l: [0.4, -0.06, -0.17], er: [-0.3, -0.3, 1], el: [0, -1, -0.5], tip: 1.9, blade: 0.35, drop: 0.08, lean: 0.06, feet: WIDE },
  [Act.Bat]: { r: [0.05, 0.13, 0.33], l: [0.16, -0.06, 0.27], er: [-0.2, -0.2, 1], el: [0.3, -1, 0], tip: 2.05, blade: 0.5, drop: 0.09, lean: 0.08, feet: WIDE },
  [Act.Guard]: { r: [0.27, 0.08, 0.12], l: [0.43, 0.06, -0.1], er: [-0.1, -1, 0.3], el: [-0.1, -1, -0.3], blade: 0.4, drop: 0.11, lean: 0.12, nod: 0.1, feet: WIDE },
  [Act.Carry]: { r: [0.12, -0.45, 0.2], l: [0.41, -0.52, 0.03], er: [-0.7, -0.3, 0.7], el: [-0.5, -0.6, -0.6], aside: -0.55, tip: -0.24 },
  [Act.Shoulder]: { r: [0.25, -0.05, 0.19], er: [0, -1, 0.4], tip: 2.62 },
  [Act.Hold]: { r: [0.27, -0.38, 0.26], er: [-0.8, -0.6, 0.2] },
  [Act.HandsUp]: { r: [0.05, 0.6, 0.45], l: [0.05, 0.6, -0.45], er: [-0.1, -0.3, 1], el: [-0.1, -0.3, -1], lean: -0.05 },
  [Act.Panic]: { r: [0.16, 0.53, 0.42], l: [0.16, 0.53, -0.42], er: [-0.1, -0.4, 1], el: [-0.1, -0.4, -1], lean: 0.04, nod: -0.1 },
  [Act.Talk]: { r: [0.35, -0.26, 0.15], er: OUT_R },
  [Act.Hail]: { r: [0.1, 0.62, 0.24], er: [0.2, -0.3, 1], lean: -0.04, nod: -0.08 },
  [Act.Pockets]: { r: [0.1, -0.6, 0.2], l: [0.1, -0.6, -0.2], er: [-0.6, 0, 0.9], el: [-0.6, 0, -0.9], lean: 0.03 },
  [Act.Akimbo]: { r: [0.05, -0.49, 0.22], l: [0.05, -0.49, -0.22], er: [-0.35, 0.1, 1], el: [-0.35, 0.1, -1], lean: -0.03, feet: [0.02, -0.04, 0, 0.04] },
  [Act.Crossed]: { r: [0.27, -0.25, -0.1], l: [0.245, -0.3, 0.11], er: [0.05, -0.6, 0.8], el: [0.05, -0.6, -0.8], lean: -0.03 },
  [Act.Behind]: { r: [-0.21, -0.56, 0.05], l: [-0.22, -0.59, -0.04], er: [-0.5, 0, 1], el: [-0.5, 0, -1], lean: 0.05 },
  [Act.Phone]: { r: [0.11, 0.25, 0.2], er: [0.3, -1, 0.5], nod: 0.06 },
  [Act.Cane]: { r: [0.27, -0.66, 0.29], er: [-0.9, 0, 0.5] },
  [Act.Sit]: { r: [0.37, -0.33, 0.22], l: [0.5, -0.2, -0.17], er: [-0.3, -0.7, 0.7], el: [-0.2, -0.8, -0.6], drop: 0.89, lean: 0.1, feet: [0.6, -0.06, 0.66, 0.07] },
  [Act.Kneel]: { r: [-0.07, 0.29, 0.13], l: [-0.07, 0.29, -0.13], er: [0.2, 0.15, 1], el: [0.2, 0.15, -1], drop: 0.5, lean: 0.05, nod: 0.35, feet: [-0.44, 0, -0.44, 0] },
  [Act.Puff]: { r: [0.05, -0.71, 0.15], l: [0.05, -0.71, -0.15], er: [-0.6, 0, 0.8], el: [-0.6, 0, -0.8], drop: 0.13, lean: 0.8, nod: -0.25 },
  [Act.Fall]: { r: [0.3, 0.38, 0.42], l: [0.2, 0.45, -0.4], er: [-0.3, -0.2, 1], el: [-0.3, -0.2, -1] },
  [Act.Lie]: { r: [0, 0.3, 0.6], l: [0, -0.15, -0.66], er: [0, -1, 0.4], el: [0, 1, -0.4] },
  [Act.Corpse]: { r: [0.21, -0.3, -0.07], l: [0.23, -0.35, 0.09], er: [-0.2, -0.5, 1], el: [-0.2, -0.5, -1] },
};
const TABLE = Object.values(STANCES);

/** the ones with something or somebody in their sights: the trunk holds still for them */
const AIMS = new Set<Act>([Act.Pistol, Act.Rifle, Act.Rocket, Act.Bottle, Act.Club, Act.Bat, Act.Guard]);
/** how what hangs from a straight arm is tipped */
const HANGS: Partial<Record<WeaponId, number>> = { carp: -1.4, pistol: -1.15, paint: -1.1, smg: -1, shotgun: -1, shovel: -0.5, rocket: 0, molotov: 0 };

const THIGH = REST.hip - REST.knee, SHIN = REST.knee - REST.ankle, UPPER = REST.shoulder - REST.elbow, FORE = REST.elbow - REST.hand;
/** from the waist up to the shoulders and to the neck */
const SPINE = REST.shoulder - REST.waist, NECK = REST.neck - REST.waist;

const fract = (v: number) => v - Math.floor(v);
/** the curve something takes back to the front of its next step, quick in the middle */
const back = (t: number, from: number, to: number, speed: number) => {
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * from + (t3 - 2 * t2 + t) * speed + (-2 * t3 + 3 * t2) * to + (t3 - t2) * speed;
};

export class Body {
  /** where the hips, the chest and the face are turned (angles in the world, like everybody's `a`) */
  hips = 0;
  chest = 0;
  face = 0;
  /** what to do, where to aim and what to look at (NaN: nothing); set before every step */
  act = Act.Rest;
  aim = NaN;
  eyes = NaN;
  /** off his feet, and for how many seconds more: he starts getting up before they are over. Infinity for good */
  down = 0;
  /** how far the blow has got, 0..1, or below zero */
  blow = -1;
  /** how much of each act there is in the way he stands just now */
  readonly mix = new Float32Array(ACTS);
  move = Move.None;
  /** how much of a blow there is in it, and which fist is next */
  swing = 0;
  fist = 1;
  blown = 1;
  /** a shot pushes back */
  kick = 0;
  /** how much he walks, and how much of that is a run */
  go = 0;
  run = 0;
  /** steps taken: a whole one is both legs. And how far and for what share of it a foot stays on the ground */
  phase: number;
  reach = 0.8;
  duty = 0.62;
  /** which way he goes, against the hips */
  way = 0;
  /** he walks backwards */
  backs = false;
  /** feet that shuffle because the rest of him turns */
  stir = 0;
  /** 0 upright .. 1 flat; which way his head went, on his face or on his back, how far on with getting up */
  flat = 0;
  fell = 0;
  prone = false;
  rise = 0;
  /** somebody hit by a car goes over his own head */
  flip = 0;
  /** seconds since he went down, and how high the top of him is */
  since = 99;
  tall: number = REST.top;
  /** everybody breathes, shifts about and looks round in his own time */
  t: number;
  readonly seed: number;
  /** how old he walks, 0..1 */
  readonly age: number;
  private x = NaN;
  private z = 0;
  vx = 0;
  vz = 0;
  /** the speed a moment ago: who starts off leans into it, who stops leans back */
  leadX = 0;
  leadZ = 0;
  private glance = 0;
  private bored = 0;

  constructor(age = 0, seed = Math.random()) {
    this.seed = seed;
    this.age = age;
    this.phase = seed * 7;
    this.t = seed * 100;
    this.mix[Act.Rest] = 1;
  }

  /** somebody who will not move again, on his back */
  static laid(act: Act): Body {
    const b = new Body(0, 0.5);
    b.act = act;
    b.place(0, 0, 0);
    b.flat = 1;
    return b;
  }

  /** put there, not walked there */
  place(x: number, z: number, a: number) {
    this.x = x;
    this.z = z;
    this.hips = this.chest = this.face = a;
    this.vx = this.vz = this.leadX = this.leadZ = this.go = this.run = this.flat = this.flip = this.rise = this.kick = this.swing = this.stir = 0;
    this.down = 0;
    this.since = 99;
    this.mix.fill(0);
    this.mix[this.act] = 1;
  }

  /** a blow, and how far it has got by now (0..1); the fists take turns */
  strike(move: Move, s: number) {
    if (this.blow < 0 || s < this.blow) this.fist = -this.fist;
    this.move = move;
    this.blow = s;
  }

  /** at once, with no time to bring it up: he shoots from the hip */
  snap(act: Act, aim: number) {
    this.act = act;
    this.chest = this.face = this.aim = aim;
    this.mix.fill(0);
    this.mix[act] = 1;
  }

  /** one step of the game: he is at (x, z) now and means to go towards a */
  step(dt: number, x: number, z: number, a: number) {
    if (Number.isNaN(this.x)) this.place(x, z, a);
    // how he has really moved, whoever moved him. (A tow truck does not count)
    let vx = (x - this.x) / dt, vz = (z - this.z) / dt;
    if (vx * vx + vz * vz > 900) vx = vz = 0;
    this.x = x;
    this.z = z;
    this.t += dt;
    const soft = (rate: number) => 1 - Math.exp(-rate * dt);
    const k = soft(16), slow = soft(5);
    this.vx += (vx - this.vx) * k;
    this.vz += (vz - this.vz) * k;
    this.leadX += (this.vx - this.leadX) * slow;
    this.leadZ += (this.vz - this.leadZ) * slow;

    this.fall(dt, a, Math.hypot(vx, vz));
    const lying = this.flat > 0.02, act = lying ? (this.rise > 0 ? Act.Rest : this.since < 0.35 ? Act.Fall : this.act === Act.Corpse ? Act.Corpse : Act.Lie) : this.act;
    const aims = !lying && !Number.isNaN(this.aim);
    const change = soft(lying ? 16 : aims ? 20 : 11);
    for (let i = 0; i < ACTS; i++) this.mix[i] += ((i === act ? 1 : 0) - this.mix[i]) * change;
    if (this.blow >= 0) {
      this.blown = this.blow;
      this.swing += (1 - this.swing) * soft(45);
    } else this.swing *= 1 - soft(13);
    this.kick *= 1 - soft(13);

    this.walk(dt, lying);
    this.turn(dt, a, aims, lying);
    const m = this.mix;
    this.tall = lerp(REST.top - 0.95 * m[Act.Sit] - 0.5 * m[Act.Kneel] - 0.45 * m[Act.Puff], 0.5, this.flat);
  }

  private fall(dt: number, a: number, fast: number) {
    if (this.down > 0) {
      if (this.since > 90 || (this.rise > 0.3 && this.down > 1)) {
        // knocked down: which way is known by now, and he lands on whichever side is nearer
        this.since = 0;
        this.fell = a;
        this.prone = Math.cos(angleDiff(this.hips, a)) > 0;
        this.flip = fast > 5.5 ? 1 : 0;
      }
      this.since += dt;
      this.down -= dt;
      const up = clamp(1 - this.down / 0.95, 0, 1);
      this.rise = up;
      // he falls faster and faster
      this.flat = up > 0 ? 1 - smoothstep(0.25, 0.8, up) : Math.min(1, (this.since / 0.34) ** 1.6);
      const land = this.prone ? this.fell : this.fell + Math.PI;
      this.hips += angleDiff(this.hips, land) * Math.min(1, 12 * dt);
      if (this.since > 0.5) this.flip = 0;
    } else {
      this.flat = Math.max(0, this.flat - dt * 5);
      this.rise = this.flat > 0 ? this.rise : 0;
      this.since = 99;
      this.flip = 0;
    }
  }

  private walk(dt: number, lying: boolean) {
    const speed = lying ? 0 : Math.hypot(this.vx, this.vz);
    const soft = 1 - Math.exp(-11 * dt);
    this.go += ((speed > 0.3 ? 1 : 0) - this.go) * soft;
    this.run += (clamp((speed - 2) / 6.2, 0, 1) - this.run) * soft;
    const r = this.run ** 0.75;
    this.duty = lerp(lerp(0.62, 0.68, this.age), 0.3, r);
    this.reach = Math.min(lerp(0.9, 0.98, r), 0.42 + 0.3 * speed) * lerp(1, 0.62, this.age * (1 - r)) * (this.backs ? 0.85 : 1);
    this.phase += (speed * dt * this.duty) / this.reach;
    if (this.stir > 0.02) this.phase += dt * 1.9 * this.stir * (1 - this.go);
  }

  private turn(dt: number, a: number, aims: boolean, lying: boolean) {
    if (lying) {
      this.chest = this.hips;
      this.face += angleDiff(this.face, this.hips) * Math.min(1, 10 * dt);
      return;
    }
    const was = this.hips, speed = Math.hypot(this.vx, this.vz), moves = speed > 0.6;
    const to = (from: number, at: number, rate: number, most: number) => from + clamp(angleDiff(from, at) * Math.min(1, rate * dt), -most * dt, most * dt);
    const course = Math.atan2(this.vz, this.vx);
    let want = a;
    this.backs &&= aims && moves;
    if (aims) {
      this.chest = to(this.chest, this.aim, 19, 14);
      want = this.aim;
      if (moves) {
        // the legs go where they are going and the trunk stays on the target: what it cannot twist, they walk aslant or backwards
        const off = angleDiff(this.aim, course), far = Math.abs(off);
        this.backs = far > (this.backs ? 1.65 : 2);
        want += clamp((this.backs ? angleDiff(Math.PI, off) : off) * 0.72, -1, 1);
      }
      this.hips = to(this.hips, want, 13, 13);
    } else {
      this.hips = to(this.hips, want, 30, 25);
      this.chest = to(this.chest, this.hips, 16, 20);
    }
    // nobody is made of rubber: when the chest cannot turn any further, it drags the hips along
    const twist = angleDiff(this.hips, this.chest), most = 1.15;
    if (Math.abs(twist) > most) this.hips = this.chest - Math.sign(twist) * most;
    this.way = moves ? angleDiff(this.hips, course) : this.way;
    const spun = Math.abs(angleDiff(was, this.hips)) / dt;
    this.stir += (clamp(spun / 3, 0, 1) - this.stir) * Math.min(1, 9 * dt);
    // somebody with nothing to look at looks about
    if ((this.bored -= dt) < 0) {
      this.bored = 1.2 + 3.5 * fract(this.t * 7.13 + this.seed);
      const r = fract(this.t * 3.77 + this.seed * 5);
      this.glance = r < 0.45 ? 0 : (r - 0.725) * 4.2;
    }
    const seen = !Number.isNaN(this.eyes) ? this.eyes : aims ? this.aim : this.chest + this.glance * (this.go > 0.5 ? 0.5 : 1);
    const head = this.chest + clamp(angleDiff(this.chest, seen), -1.25, 1.25);
    this.face = to(this.face, head, 11, 12);
  }
}

// ---------- the bones ----------

/** of the last pose worked out: for every bone which way its front, its top and its right side point, and where it begins */
const B = new Float64Array(BONES * 12);
/** the right hand of it, in the world, and what it holds: turned to this angle and tipped up by so much */
export const hand = { x: 0, y: 0, z: 0, a: 0, tip: 0 };
/** and where a hat sits on him */
export const crown = { x: 0, y: 0, z: 0 };
const add = new Float64Array(24);

/** bone `to` is turned against `from` (or against the world) */
function turned(to: number, yaw: number, pitch: number, roll: number) {
  const o = to * 12, ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  B[o] = ca * cp; B[o + 1] = -sp; B[o + 2] = sa * cp;
  B[o + 3] = ca * sp * cr - sa * sr; B[o + 4] = cp * cr; B[o + 5] = sa * sp * cr + ca * sr;
  B[o + 6] = -ca * sp * sr - sa * cr; B[o + 7] = -cp * sr; B[o + 8] = -sa * sp * sr + ca * cr;
}
/** where a point of a bone is, forward, up and right of its beginning */
function at(to: number, from: number, f: number, u: number, r: number) {
  const o = from * 12, p = to * 12 + 9;
  for (let i = 0; i < 3; i++) B[p + i] = B[o + 9 + i] + B[o + i] * f + B[o + 3 + i] * u + B[o + 6 + i] * r;
}

/** an arm or a leg: two bones from where the first one begins to a point, or as near to it as they get. What is between them points towards `pole` */
function bend(first: number, l0: number, l1: number, tx: number, ty: number, tz: number, px: number, py: number, pz: number, leg: boolean) {
  const o = first * 12, q = o + 12, ox = B[o + 9], oy = B[o + 10], oz = B[o + 11];
  let dx = tx - ox, dy = ty - oy, dz = tz - oz;
  const far = Math.hypot(dx, dy, dz) || 1e-4, d = clamp(far, Math.abs(l0 - l1) + 0.02, l0 + l1 - 0.004);
  dx /= far; dy /= far; dz /= far;
  const along = px * dx + py * dy + pz * dz;
  px -= along * dx; py -= along * dy; pz -= along * dz;
  const l = Math.hypot(px, py, pz) || 1e-4;
  px /= l; py /= l; pz /= l;
  const c = (l0 * l0 + d * d - l1 * l1) / (2 * l0 * d), s = Math.sqrt(Math.max(0, 1 - c * c));
  // the joint, and from there on
  const jx = ox + (dx * c + px * s) * l0, jy = oy + (dy * c + py * s) * l0, jz = oz + (dz * c + pz * s) * l0;
  const ex = ox + dx * d, ey = oy + dy * d, ez = oz + dz * d;
  // the hinge: an elbow points back where a knee points ahead
  const t = leg ? -1 : 1, hx = (py * dz - pz * dy) * t, hy = (pz * dx - px * dz) * t, hz = (px * dy - py * dx) * t;
  const set = (i: number, ux: number, uy: number, uz: number) => {
    B[i + 3] = ux; B[i + 4] = uy; B[i + 5] = uz;
    B[i + 6] = hx; B[i + 7] = hy; B[i + 8] = hz;
    B[i] = uy * hz - uz * hy; B[i + 1] = uz * hx - ux * hz; B[i + 2] = ux * hy - uy * hx;
  };
  set(o, (ox - jx) / l0, (oy - jy) / l0, (oz - jz) / l0);
  set(q, (jx - ex) / l1, (jy - ey) / l1, (jz - ez) / l1);
  B[q + 9] = jx; B[q + 10] = jy; B[q + 11] = jz;
  // where a leg ends the foot begins
  if (leg) {
    B[q + 21] = ex; B[q + 22] = ey; B[q + 23] = ez;
  }
}

/** the way of a fist or of whatever is in it, over the time of a blow: where the right hand is, how what it holds is turned and tipped, and how the chest goes with it */
function blow(move: Move, t: number, out: Float64Array) {
  const s = smoothstep(0, 1, t);
  if (move === Move.Sweep || move === Move.Slap) {
    // round from behind on the right to the front on the left
    const one = move === Move.Slap, a = lerp(1.9, one ? -0.5 : -0.9, s), far = one ? 0.58 : 0.5;
    out.set([Math.cos(a) * far, lerp(one ? 0.24 : 0.06, one ? -0.12 : -0.22, s), Math.sin(a) * far + 0.06, lerp(2.2, one ? -0.75 : -1.25, s), lerp(one ? 0.7 : 0.35, -0.15, s), lerp(0.55, -0.45, s)]);
  } else {
    // over the head and down in front
    const throws = move === Move.Throw, a = lerp(throws ? 3.5 : 3.1, throws ? 1 : 0.7, s);
    out.set([Math.sin(a) * 0.62, -Math.cos(a) * 0.62 - (throws ? 0 : 0.05), lerp(0.36, 0.06, s), 0, a - Math.PI / 2 + (1 - s) * 0.5, lerp(0.5, -0.3, s)]);
  }
}
const path = new Float64Array(6);

/** the man Body describes, standing at (x, y, z) and dressed like this: how all his bones lie. What he holds ends up in `hand` */
export function pose(b: Body, look: Outfit, x: number, y: number, z: number, held: WeaponId | null = null) {
  const { mix, go, run, t, seed, age } = b;
  // ---- what he is busy with, a bit of this and a bit of that
  add.fill(0);
  let lean = age * 0.3 * (1 - run), blade = 0, drop = age * 0.05, nod = -age * 0.2, aside = 0, tip = 0;
  let fl = 0, flz = 0, fr = 0, frz = 0, wr = 0, wl = 0, aims = 0;
  for (let i = 1; i < ACTS; i++) {
    const w = mix[i];
    if (w < 0.004) continue;
    const s = TABLE[i];
    lean += (s.lean ?? 0) * w;
    blade += (s.blade ?? 0) * w;
    drop += (s.drop ?? 0) * w;
    nod += (s.nod ?? 0) * w;
    aside += (s.aside ?? 0) * w;
    if (s.feet) {
      fl += s.feet[0] * w; flz += s.feet[1] * w; fr += s.feet[2] * w; frz += s.feet[3] * w;
    }
    if (AIMS.has(i)) aims += w;
    if (s.r) {
      const p = s.r, e = s.er ?? OUT_R;
      wr += w;
      tip += (s.tip ?? 0) * w;
      for (let k = 0; k < 3; k++) {
        add[k] += p[k] * w;
        add[6 + k] += e[k] * w;
      }
    }
    if (s.l) {
      const p = s.l, e = s.el ?? OUT_L;
      wl += w;
      for (let k = 0; k < 3; k++) {
        add[3 + k] += p[k] * w;
        add[9 + k] += e[k] * w;
      }
    }
  }
  // ---- what moves while he does it
  const wave = Math.sin(t * 13 + seed * 9), slow = Math.sin(t * 1.7 + seed * 20);
  const panic = mix[Act.Panic], talk = mix[Act.Talk], hail = mix[Act.Hail], guard = mix[Act.Guard], lie = mix[Act.Lie] + mix[Act.Fall] * 0.5;
  if (panic > 0.01) {
    add[1] += wave * 0.11 * panic; add[4] -= wave * 0.11 * panic;
    add[2] += wave * 0.08 * panic; add[5] += wave * 0.08 * panic;
  }
  if (hail > 0.01) add[2] += Math.sin(t * 9) * 0.16 * hail;
  if (talk > 0.01) {
    // a hand that says more than its owner
    const beat = Math.sin(t * 5.3 + seed * 8) * 0.6 + Math.sin(t * 8.9 + seed * 3) * 0.4;
    add[0] += beat * 0.06 * talk; add[1] += (0.05 + beat * 0.1) * talk; add[2] += Math.sin(t * 3.1 + seed) * 0.1 * talk;
    nod += Math.sin(t * 6.1 + seed * 4) * 0.07 * talk;
  }
  if (guard > 0.01) {
    const bob = Math.sin(t * 11);
    add[1] += bob * 0.018 * guard; add[4] -= bob * 0.018 * guard;
    drop += (1 - go) * Math.abs(Math.sin(t * 5.5)) * 0.045 * guard;
  }
  if (lie > 0.01) {
    // no two lie the same way
    const at = b.prone ? 0.1 : -0.1, q = (n: number) => fract(seed * 37.7 + n * 0.37 + Math.floor(b.fell * 3) * 0.17) * 2 - 1;
    add[0] += at * lie; add[3] += at * lie;
    add[1] += q(1) * 0.3 * lie; add[4] += q(2) * 0.36 * lie;
    add[2] -= Math.abs(q(3)) * 0.16 * lie; add[5] += Math.abs(q(4)) * 0.18 * lie;
    fl += q(5) * 0.12 * lie; fr += q(6) * 0.12 * lie;
    flz -= (0.1 + 0.18 * Math.abs(q(7))) * lie; frz += (0.1 + 0.18 * Math.abs(q(8))) * lie;
  }
  // getting up: knees to the belly, over onto the feet, and up
  const up = b.rise, tuck = up > 0 ? smoothstep(0, 0.35, up) * (1 - smoothstep(0.62, 1, up)) : 0;
  if (tuck > 0) {
    drop += 0.56 * tuck;
    lean += 0.5 * tuck;
    const push = 1 - smoothstep(0.35, 0.75, up), hold = tuck * (1 - wr);
    wr += hold; wl += tuck * (1 - wl);
    for (const s of [0, 3]) {
      add[s] += (b.prone ? 0.34 : lerp(0.3, -0.24, push)) * hold; add[s + 1] += -0.5 * hold; add[s + 2] += (s ? -0.27 : 0.27) * hold;
      add[s + 6] += -0.6 * hold; add[s + 8] += (s ? -0.7 : 0.7) * hold;
    }
  }

  // ---- the legs: a foot on the ground stays where it is while he passes over it
  const phase = fract(b.phase), turnL = Math.cos(phase * TAU) * go, step = b.stir * (1 - go);
  const cw = Math.cos(b.way), sw = Math.sin(b.way), ch = Math.cos(b.hips), sh = Math.sin(b.hips);
  const grip = b.duty, half = b.reach, low = lerp(0.055, 0.095, run);
  const bob = lerp(0.02, -0.05, run) * Math.cos(2 * TAU * (phase - grip / 2)) * go;
  const sway = (1 - run) * (look.female ? 0.035 : 0.024);
  const shift = -Math.cos(TAU * (phase - grip / 2)) * sway * go + (1 - go) * (1 - drop) * 0.03 * Math.sign(slow) * Math.min(1, Math.abs(slow) * 2.5) * (1 - aims);
  const height = REST.hip - Math.min(0.9, drop) - low * go - 0.012 + bob;
  const runs = run * (1 - 0.6 * aims);
  turned(Bone.Hips, b.hips + blade * 0.55 + turnL * (look.female ? 0.16 : 0.11), 0.12 * runs + 0.3 * mix[Act.Puff] - 0.2 * mix[Act.Sit] + 0.3 * tuck, turnL * -0.03);
  B[9] = -sh * shift - ch * 0.16 * mix[Act.Puff]; B[10] = height; B[11] = ch * shift - sh * 0.16 * mix[Act.Puff];
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1, first = i ? Bone.ThighR : Bone.ThighL, p = fract(phase + i * 0.5);
    let s: number, lift: number, toe: number;
    if (p < grip) {
      const u = p / grip, off = smoothstep(0.62, 1, u);
      s = (lerp(0.45, 0.36, run) - u) * half;
      toe = off * lerp(0.65, 0.85, run) - (1 - smoothstep(0, 0.16, u)) * 0.24 * (1 - run);
      lift = Math.max(0, Math.sin(toe)) * 0.15;
    } else {
      const u = (p - grip) / (1 - grip), from = (lerp(0.45, 0.36, run) - 1) * half;
      s = back(u, from, from + half, -lerp(0.35, 0.75, run) * half);
      lift = Math.sin(Math.PI * u ** 0.8) * lerp(0.11, 0.42, run) + 0.09 * (1 - u) ** 2;
      toe = lerp(lerp(0.65, 0.85, run), -0.24 * (1 - run), smoothstep(0.1, 0.85, u)) + Math.sin(Math.PI * u) * 0.35 * run;
    }
    // (who turns on the spot, or moves his weight, picks up his feet as well)
    const idle = Math.max(0, Math.sin((phase + i * 0.5) * TAU)) * step * 0.13;
    lift = lift * go + idle;
    toe *= go;
    const f = (i ? fr : fl) * (1 - go) + cw * s * go, r = side * (REST.hipZ * lerp(TRUNK, 0.8, go)) * (1 - 0.25 * run) + (i ? frz : flz) * (1 - go) + sw * s * go;
    at(first, Bone.Hips, 0, 0, side * REST.hipZ * TRUNK);
    let fy = REST.ankle + lift;
    // off the ground they only follow
    if (b.flat > 0.01 && tuck < 0.99) fy = lerp(fy, height - 0.93 + Math.abs(i ? fr : fl) * 0.7, b.flat * (1 - tuck));
    const sit = mix[Act.Sit], out = lie * 0.5 * side;
    bend(first, THIGH, SHIN, ch * f - sh * r, fy, sh * f + ch * r, ch * (1 - sit * 0.7) - sh * out, sit, sh * (1 - sit * 0.7) + ch * out, true);
    const kneel = mix[Act.Kneel];
    turned(first + 2, b.hips + side * lerp(0.17, 0.05, go) + side * lie * 0.5, toe + 0.95 * b.flat * (1 - tuck) + 1.35 * kneel - 0.1 * sit, 0);
  }

  // ---- the trunk leans into the run, and into every change of it
  const push = 0.034 * (1 - 0.6 * aims), lx = (b.vx - b.leadX) * push, lz = (b.vz - b.leadZ) * push, fast = Math.hypot(b.vx, b.vz) || 1;
  const into = go * (1 - 0.55 * aims) * (b.backs ? -0.06 : lerp(0.05, 0.34, run)), breath = Math.sin(t * (2 + run * 4)) * 0.012;
  const ax = lx + (b.vx / fast) * into, az = lz + (b.vz / fast) * into;
  const chest = b.chest + blade - turnL * lerp(0.13, 0.22, run) * (1 - aims);
  let twist = chest, hx = 0, hy = 0, hz = 0, hit = b.swing;
  if (hit > 0.01) {
    if (b.move === Move.Jab) {
      const s = Math.sin(Math.PI * Math.min(1, b.blown * 1.15)) ** 0.8;
      twist -= b.fist * 0.5 * s * hit;
      hx = s;
    } else {
      blow(b.move, b.blown, path);
      twist += (path[5] - blade) * hit;
      [hx, hy, hz] = path;
      aside = lerp(aside, path[3], hit);
      tip = lerp(tip, path[4], hit);
    }
  }
  const cc = Math.cos(twist), sc = Math.sin(twist);
  const pitch = lean + ax * cc + az * sc + breath * 0.5 - b.kick * 0.09, roll = -ax * sc + az * cc;
  at(Bone.Chest, Bone.Hips, 0, REST.waist - REST.hip, 0);
  turned(Bone.Chest, twist, pitch, roll);
  at(Bone.Head, Bone.Chest, 0, NECK, 0);
  turned(Bone.Head, b.face, nod + pitch * 0.35 + (b.prone ? -0.2 : 0.1) * b.flat, roll * 0.3 + (b.prone ? 0.5 * Math.sign(seed - 0.5) * b.flat : 0));

  // ---- the arms. Hands that hold or do something are where they have to be, the others swing
  const cf = Math.cos(b.chest), sf = Math.sin(b.chest), c9 = Bone.Chest * 12;
  const mx = B[c9 + 9] + B[c9 + 3] * SPINE, my = B[c9 + 10] + B[c9 + 4] * SPINE, mz = B[c9 + 11] + B[c9 + 5] * SPINE;
  const bentBy = lerp(0.28, 1.62, smoothstep(0.1, 0.75, run)), swings = lerp(0.42, 0.72, run) * (1 - 0.55 * age * (1 - run)) * go;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1, first = i ? Bone.ArmR : Bone.ArmL, k = i ? 0 : 3, w = i ? wr : wl;
    at(first, Bone.Chest, 0, SPINE + breath, side * REST.shoulderZ * look.shoulders * TRUNK);
    const o = first * 12;
    // it goes ahead with the other leg
    const a = turnL * (i ? 1 : -1) * swings - 0.18 * runs * go + 0.05, e = bentBy * go + 0.16 + Math.max(0, a) * 0.35;
    const sf0 = UPPER * Math.sin(a) + FORE * Math.sin(a + e), su = -UPPER * Math.cos(a) - FORE * Math.cos(a + e), sr = side * (0.05 - 0.11 * runs);
    let tx = B[o + 9] + cc * sf0 - sc * sr, ty = B[o + 10] + su, tz = B[o + 11] + sc * sf0 + cc * sr;
    let px = -cc - sc * 0.3 * side, py = -0.1, pz = -sc + cc * 0.3 * side;
    if (i) hand.tip = (held ? HANGS[held] ?? 0 : 0) + a + e * 0.6;
    if (w > 0.004) {
      const f = add[k] / w - b.kick * (i || aims > 0.5 ? 0.1 : 0), u = add[k + 1] / w + b.kick * 0.03, r = add[k + 2] / w, [ef, eu, er] = [add[k + 6], add[k + 7], add[k + 8]];
      const m = Math.min(1, w), wide = f < 0.15 ? look.shoulders : 1;
      tx = lerp(tx, mx + cf * f - sf * r * wide, m); ty = lerp(ty, my + u, m); tz = lerp(tz, mz + sf * f + cf * r * wide, m);
      px = px * (1 - m) + cf * ef - sf * er; py = py * (1 - m) + eu; pz = pz * (1 - m) + sf * ef + cf * er;
    }
    if (hit > 0.01) {
      let f = 0, u = 0, r = 0, much = hit;
      if (b.move === Move.Jab) {
        if (side === b.fist) [f, u, r] = [lerp(0.27, 0.78, hx), 0.06, side * lerp(0.12, 0.02, hx)];
        else much = 0;
      } else if (i) [f, u, r] = [hx, hy, hz];
      // (a shovel takes both hands)
      else if (held === 'shovel') [f, u, r] = [hx - Math.cos(path[4]) * Math.cos(path[3]) * 0.24, hy - Math.sin(path[4]) * 0.24, hz - Math.cos(path[4]) * Math.sin(path[3]) * 0.24];
      else much = 0;
      if (much) {
        tx = lerp(tx, mx + cf * f - sf * r, much); ty = lerp(ty, my + u, much); tz = lerp(tz, mz + sf * f + cf * r, much);
      }
    }
    if (i && mix[Act.Cane] > 0.01) {
      // the stick goes with the left leg and stands on the ground
      const c = mix[Act.Cane], on = 0.95 + Math.max(0, -Math.sin(phase * TAU)) * 0.07 * go;
      ty = lerp(ty, on, c);
      tx += cf * turnL * 0.2 * c; tz += sf * turnL * 0.2 * c;
    }
    bend(first, UPPER, FORE, tx, ty, tz, px, py, pz, false);
  }

  // ---- over he goes
  const flat = b.flat, kneesY = tuck * 0.2;
  let oy = B[10];
  if (flat > 0.001) {
    const a = (flat * Math.PI) / 2 + b.flip * TAU * smoothstep(0.03, 0.5, b.since), c = Math.cos(a), s = Math.sin(a), dx = Math.cos(b.fell), dz = Math.sin(b.fell);
    const px = B[9], py = B[10], pz = B[11], air = b.flip * Math.sin(Math.PI * Math.min(1, b.since / 0.5)) * 0.95;
    oy = Math.max(lerp(0, 0.165 + (b.prone ? kneesY : 0), Math.min(1, flat * 2)), py * Math.cos((flat * Math.PI) / 2)) + air;
    for (let i = 0; i < BONES; i++) {
      const o = i * 12;
      for (let j = 0; j < 12; j += 3) {
        const org = j === 9, vx = B[o + j] - (org ? px : 0), vy = B[o + j + 1] - (org ? py : 0), vz = B[o + j + 2] - (org ? pz : 0);
        // (what points up goes over towards `fell`)
        const h = vx * dx + vz * dz, n = h * c + vy * s - h;
        B[o + j] = vx + dx * n + (org ? px : 0);
        B[o + j + 1] = vy * c - h * s + (org ? oy : 0);
        B[o + j + 2] = vz + dz * n + (org ? pz : 0);
      }
    }
  }

  // ---- what sits on him and what he holds
  const size = look.tall, hd = Bone.Head * 12;
  at(Bone.Hat, Bone.Head, 0, (REST.hat - REST.neck) * HEAD, 0);
  for (let i = 0; i < 9; i++) B[Bone.Hat * 12 + i] = B[hd + i];
  const ho = Bone.Hat * 12;
  crown.x = x + B[ho + 9] * size; crown.y = y + B[ho + 10] * size; crown.z = z + B[ho + 11] * size;
  if (flat > 0.3 && look.loose) {
    // (a hat does not stay on a head that hits the ground)
    const off = smoothstep(0.3, 1, flat), o = Bone.Hat * 12, a = b.fell + (seed - 0.5) * 1.6, far = 1.65 + seed * 0.3;
    turned(Bone.Hat, b.fell + seed * 6, 0, 0);
    B[o + 9] = lerp(B[o + 9], Math.cos(a) * far, off); B[o + 10] = lerp(B[o + 10], 0.03, off); B[o + 11] = lerp(B[o + 11], Math.sin(a) * far, off);
  }
  const pr = Bone.Prop * 12;
  if (look.prop === 'seat') {
    turned(Bone.Prop, b.hips, 0, 0);
    B[pr + 9] = B[pr + 10] = B[pr + 11] = 0;
  } else if (look.prop) {
    const left = look.prop === 'bag';
    palm(left ? Bone.ForeL : Bone.ForeR, pr + 9);
    if (look.prop === 'phone') for (let i = 0; i < 9; i++) B[pr + i] = B[hd + i];
    else turned(Bone.Prop, b.hips, 0, 0);
  }
  palm(Bone.ForeR, 0, true);
  hand.x = x + hand.x * size; hand.y = y + hand.y * size; hand.z = z + hand.z * size;
  hand.a = b.chest + aside;
  hand.tip = hand.tip * (1 - Math.max(Math.min(1, wr), hit)) + tip + b.kick * (mix[Act.Rifle] > 0.5 ? 0.12 : 0.3) * aims;
}

/** the middle of a palm, into the bones or into `hand` */
function palm(fore: Bone, to: number, out = false) {
  const o = fore * 12, l = REST.elbow - REST.hand;
  const x = B[o + 9] - B[o + 3] * l, y = B[o + 10] - B[o + 4] * l, z = B[o + 11] - B[o + 5] * l;
  if (out) {
    hand.x = x; hand.y = y; hand.z = z;
  } else {
    B[to] = x; B[to + 1] = y; B[to + 2] = z;
  }
}

/** where each bone begins on the skin, see REST */
const JOINTS: P3[] = [];
JOINTS[Bone.Hips] = [0, REST.hip, 0];
JOINTS[Bone.Chest] = [0, REST.waist, 0];
JOINTS[Bone.Head] = [0, REST.neck, 0];
JOINTS[Bone.Hat] = [0, REST.hat, 0];
JOINTS[Bone.Prop] = [0, 0, 0];
for (const s of [-1, 1]) {
  const arm = s < 0 ? Bone.ArmL : Bone.ArmR, leg = s < 0 ? Bone.ThighL : Bone.ThighR;
  JOINTS[arm] = [0, REST.shoulder, s * REST.shoulderZ];
  JOINTS[arm + 1] = [0, REST.elbow, s * REST.shoulderZ];
  JOINTS[leg] = [0, REST.hip, s * REST.hipZ];
  JOINTS[leg + 1] = [0, REST.knee, s * REST.hipZ];
  JOINTS[leg + 2] = [0, REST.ankle, s * REST.hipZ];
}

/** how much wider than life they all are: from so high up a slim man is but a head */
const TRUNK = 1.27, ARMS = 1.32, LEGS = 1.2, HEAD = 1.16;

/** numbers for one person in the texture the shader reads: three rows of a matrix for each bone, and after them the colours */
export const ROW = (BONES * 3 + SLOTS) * 4;

/** the last pose worked out, as the shader wants it */
export function bones(look: Outfit, x: number, y: number, z: number, out: Float32Array, o: number) {
  const size = look.tall;
  for (let i = 0; i < BONES; i++) {
    const q = i * 12, [jx, jy, jz] = JOINTS[i];
    const skull = i === Bone.Head || i === Bone.Hat;
    const wide = size * (i <= Bone.Chest ? look.wide * TRUNK : skull ? HEAD : i === Bone.Prop ? 1 : look.limbs * (i < Bone.ThighL ? ARMS : LEGS)), long = skull ? size * HEAD : size;
    for (let r = 0; r < 3; r++) {
      const a = B[q + r] * wide, b = B[q + 3 + r] * long, c = B[q + 6 + r] * wide, root = r === 0 ? x : r === 1 ? y : z;
      out[o++] = a;
      out[o++] = b;
      out[o++] = c;
      out[o++] = root + B[q + 9 + r] * size - a * jx - b * jy - c * jz;
    }
  }
  out.set(look.colours, o);
}
