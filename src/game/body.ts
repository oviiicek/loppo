/**
 * How somebody stands, walks, aims, falls and gets up again: every step of the game moves the few numbers in his Body.
 * A picture only reads them, and bones.ts works out from them how each of his bones lies.
 */
import { angleDiff, clamp, lerp, smoothstep } from '../core/math.ts';
import { REST } from '../entities/people.ts';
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
  HandsUp, Panic, Talk, Hail, Grab,
  /** ways to stand about */
  Pockets, Akimbo, Crossed, Behind, Phone, Cane, Umbrella,
  Sit, Kneel, Puff, Relief,
  /** folded up behind a wheel. Only for those who are just getting in or out, see doors.ts */
  Drive,
  /** on the way down, on the ground, and laid out by the undertaker */
  Fall, Lie, Corpse,
}
export const ACTS = 31;

/** a blow or a throw, over in a quarter of a second. Or a car door pulled shut */
export const enum Move { None, Jab, Slap, Sweep, Throw, Smash, Shut }

export interface Stance {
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
const WIDE: Stance['feet'] = [0.19, -0.02, -0.18, 0.05];

const ALL: Record<Act, Stance> = {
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
  [Act.Talk]: { r: [0.35, -0.26, 0.15], er: [-0.4, -0.7, 0.6] },
  [Act.Hail]: { r: [0.1, 0.62, 0.24], er: [0.2, -0.3, 1], lean: -0.04, nod: -0.08 },
  [Act.Grab]: { r: [0.62, -0.06, 0.2], l: [0.62, -0.06, -0.2], er: [-0.2, -0.8, 0.7], el: [-0.2, -0.8, -0.7], lean: 0.2 },
  [Act.Pockets]: { r: [0.1, -0.6, 0.2], l: [0.1, -0.6, -0.2], er: [-0.6, 0, 0.9], el: [-0.6, 0, -0.9], lean: 0.03 },
  [Act.Akimbo]: { r: [0.05, -0.49, 0.22], l: [0.05, -0.49, -0.22], er: [-0.35, 0.1, 1], el: [-0.35, 0.1, -1], lean: -0.03, feet: [0.02, -0.04, 0, 0.04] },
  [Act.Crossed]: { r: [0.27, -0.25, -0.1], l: [0.245, -0.3, 0.11], er: [0.05, -0.6, 0.8], el: [0.05, -0.6, -0.8], lean: -0.03 },
  [Act.Behind]: { r: [-0.21, -0.56, 0.05], l: [-0.22, -0.59, -0.04], er: [-0.5, 0, 1], el: [-0.5, 0, -1], lean: 0.05 },
  [Act.Phone]: { r: [0.11, 0.25, 0.2], er: [0.3, -1, 0.5], nod: 0.06 },
  [Act.Cane]: { r: [0.27, -0.66, 0.29], er: [-0.9, 0, 0.5] },
  [Act.Umbrella]: { r: [0.2, -0.14, 0.14], er: [-0.3, -1, 0.5] },
  [Act.Sit]: { r: [0.37, -0.33, 0.22], l: [0.5, -0.2, -0.17], er: [-0.3, -0.7, 0.7], el: [-0.2, -0.8, -0.6], drop: 0.89, lean: 0.1, feet: [0.6, -0.06, 0.66, 0.07] },
  [Act.Kneel]: { r: [-0.07, 0.29, 0.13], l: [-0.07, 0.29, -0.13], er: [0.2, 0.15, 1], el: [0.2, 0.15, -1], drop: 0.5, lean: 0.05, nod: 0.35, feet: [-0.44, 0, -0.44, 0] },
  [Act.Puff]: { r: [0.05, -0.71, 0.15], l: [0.05, -0.71, -0.15], er: [-0.6, 0, 0.8], el: [-0.6, 0, -0.8], aside: -1.45, drop: 0.13, lean: 0.8, nod: -0.25 },
  [Act.Relief]: { r: [0.16, -0.62, 0.22], l: [0.16, -0.62, -0.22], er: [-0.5, 0, 1], el: [-0.5, 0, -1], aside: -1.45, drop: 0.2, lean: 0.55, nod: -0.35, feet: [0.05, -0.1, 0.05, 0.1] },
  [Act.Drive]: { r: [0.44, -0.26, 0.15], l: [0.44, -0.26, -0.15], er: [-0.2, -0.9, 0.5], el: [-0.2, -0.9, -0.5], drop: 0.8, lean: 0.1, feet: [0.5, -0.03, 0.5, 0.03] },
  [Act.Fall]: { r: [0.3, 0.38, 0.42], l: [0.2, 0.45, -0.4], er: [-0.3, -0.2, 1], el: [-0.3, -0.2, -1] },
  [Act.Lie]: { r: [0, 0.3, 0.6], l: [0, -0.15, -0.66], er: [0, -1, 0.4], el: [0, 1, -0.4] },
  [Act.Corpse]: { r: [0.21, -0.3, -0.07], l: [0.23, -0.35, 0.09], er: [-0.2, -0.5, 1], el: [-0.2, -0.5, -1] },
};
export const STANCES = Object.values(ALL);

/** the ones with something or somebody in their sights: the trunk holds still for them */
export const AIMS = new Set<Act>([Act.Pistol, Act.Rifle, Act.Rocket, Act.Bottle, Act.Club, Act.Bat, Act.Guard]);

export const fract = (v: number) => v - Math.floor(v);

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
  /** on his way into a car or out of it: so far from where he really is he can be seen, so much folded up, or not at all */
  dx = 0;
  dy = 0;
  dz = 0;
  inside = 0;
  hidden = false;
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

  /** somebody who will not move again: on his back, with his head that way */
  laid(a: number) {
    this.act = Act.Corpse;
    this.place(0, 0, a + Math.PI);
    this.fell = a;
    this.flat = 1;
    return this;
  }

  /** put there, not walked there */
  place(x: number, z: number, a: number) {
    this.x = x;
    this.z = z;
    this.hips = this.chest = this.face = a;
    this.vx = this.vz = this.leadX = this.leadZ = this.go = this.run = this.flat = this.flip = this.rise = this.kick = this.swing = this.stir = 0;
    this.dx = this.dy = this.dz = this.inside = 0;
    this.hidden = false;
    this.down = 0;
    this.since = 99;
    this.mix.fill(0);
    this.mix[this.act] = 1;
  }

  /** something hits him and throws him that way, but not off his feet */
  jolt(vx: number, vz: number) {
    this.leadX -= vx;
    this.leadZ -= vz;
  }

  /** a blow, and how far it has got by now (0..1); the fists take turns */
  strike(move: Move, s: number) {
    if (this.blow < 0 || s < this.blow) this.fist = -this.fist;
    this.move = move;
    this.blow = s;
  }

  /** he is somewhere nobody is looking */
  follow(x: number, z: number, a: number) {
    this.x = x;
    this.z = z;
    if (!this.flat) this.hips = this.chest = this.face = a;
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
    x += this.dx;
    z += this.dz;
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
    const lying = this.flat > 0.02, act = lying ? (this.rise > 0 ? Act.Rest : this.since < 0.35 ? Act.Fall : Act.Lie) : this.act;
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
    this.tall = lerp(REST.top - 0.95 * m[Act.Sit] - 0.5 * m[Act.Kneel] - 0.45 * m[Act.Puff] - 0.9 * this.inside, 0.5, this.flat);
  }

  private fall(dt: number, a: number, fast: number) {
    if (this.down > 0) {
      if (this.since > 90 || (this.rise > 0.3 && this.down > 1)) {
        // knocked down: which way is known by now, and he lands on whichever side is nearer. Half way up he only goes back to where he was
        this.since = 0.34 * this.flat ** 0.625;
        if (this.flat < 0.3) {
          this.fell = a;
          this.prone = Math.cos(angleDiff(this.hips, a)) > 0;
          this.flip = fast > 5.5 ? 1 : 0;
        }
      }
      this.since += dt;
      this.down -= dt;
      const up = clamp(1 - this.down / 0.95, 0, 1);
      this.rise = Math.max(up, this.rise - dt * 5);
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
    // (who turns back in the middle of a step brings his feet round, they do not change places)
    if (moves) this.way += clamp(angleDiff(this.way, angleDiff(this.hips, course)), -20 * dt, 20 * dt);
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
