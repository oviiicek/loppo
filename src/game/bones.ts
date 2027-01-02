/**
 * From the few numbers in a Body to every single bone. Nothing here changes them, so a picture may be drawn twice or not
 * at all. The feet are put down where they really are, the hands where what they hold has to be, and the legs and the
 * arms follow: that is why nobody slides and no gun floats beside its owner.
 */
import { clamp, lerp, smoothstep, TAU } from '../core/math.ts';
import type { Outfit } from '../entities/outfits.ts';
import { Bone, BONES, REST, Slot, SLOTS } from '../entities/people.ts';
import type { WeaponId } from '../entities/weapons.ts';
import type { P3 } from '../gfx/geometry.ts';
import { Act, ACTS, AIMS, fract, Move, STANCES, type Body } from './body.ts';

/** how much wider than life they all are: from so high up a slim man is but a head */
const TRUNK = 1.27, ARMS = 1.32, LEGS = 1.2, HEAD = 1.16;
const THIGH = REST.hip - REST.knee, SHIN = REST.knee - REST.ankle, UPPER = REST.shoulder - REST.elbow, FORE = REST.elbow - REST.hand;
/** from the waist up to the shoulders and to the neck */
const SPINE = REST.shoulder - REST.waist, NECK = REST.neck - REST.waist;
/** how what hangs from a straight arm is tipped */
const HANGS: Partial<Record<WeaponId, number>> = { carp: -1.4, pistol: -1.15, paint: -1.1, smg: -1, shotgun: -1, shovel: -0.5 };
/** how far apart two hands hold a shovel */
const SPAN = 0.24;

/** where the right palm of the last one is, and how what it holds is turned (an angle in the world) and tipped up */
export const hand = { x: 0, y: 0, z: 0, a: 0, tip: 0 };
/** and where a hat sits on him */
export const crown = { x: 0, y: 0, z: 0 };

/** how many times bigger than the skin the last one is. (Everybody is too tall for a car: in a seat he is only as tall as in life) */
let size = 1;
/** the last one worked out. Of every bone: which way its front, its top and its right side point, and where it begins; he himself stands at 0, 0, 0 */
const B = new Float64Array(BONES * 12);
/** how much of every act there is in him. Somebody half in a car is that much in its seat */
let mix = new Float32Array(ACTS);
const seated = new Float32Array(ACTS);
/** what everything he is busy with comes to */
const sum = { lean: 0, blade: 0, drop: 0, nod: 0, aside: 0, tip: 0, aims: 0, right: 0, left: 0, lies: 0, tuck: 0 };
/** forward, up and right of the point between the shoulders: the right hand, the left hand, where the right elbow points, where the left one does */
const hands = new Float64Array(12);
/** the left foot and the right one, forward and aside of where they usually stand */
const feet = new Float64Array(4);
/** the way of a blow: the right hand, how what it holds is turned and tipped, how the chest goes with it */
const path = new Float64Array(6);

/** turn a bone: to an angle in the world, bent forward and over to its right */
function turn(bone: Bone, yaw: number, pitch: number, roll: number) {
  const o = bone * 12, ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  B[o] = ca * cp; B[o + 1] = -sp; B[o + 2] = sa * cp;
  B[o + 3] = ca * sp * cr - sa * sr; B[o + 4] = cp * cr; B[o + 5] = sa * sp * cr + ca * sr;
  B[o + 6] = -ca * sp * sr - sa * cr; B[o + 7] = -cp * sr; B[o + 8] = -sa * sp * sr + ca * cr;
}
/** a bone begins that far forward, up and right of where another one does */
function join(bone: Bone, from: Bone, f: number, u: number, r: number) {
  const o = from * 12, p = bone * 12 + 9;
  for (let i = 0; i < 3; i++) B[p + i] = B[o + 9 + i] + B[o + i] * f + B[o + 3 + i] * u + B[o + 6 + i] * r;
}
function like(bone: Bone, other: Bone) {
  for (let i = 0; i < 9; i++) B[bone * 12 + i] = B[other * 12 + i];
}
function axes(o: number, ux: number, uy: number, uz: number, hx: number, hy: number, hz: number) {
  B[o + 3] = ux; B[o + 4] = uy; B[o + 5] = uz;
  B[o + 6] = hx; B[o + 7] = hy; B[o + 8] = hz;
  B[o] = uy * hz - uz * hy; B[o + 1] = uz * hx - ux * hz; B[o + 2] = ux * hy - uy * hx;
}

/** an arm or a leg: two bones, from where the first one begins to (tx, ty, tz) or as near to it as they get. The joint between them points to (px, py, pz) */
function bend(first: Bone, l0: number, l1: number, tx: number, ty: number, tz: number, px: number, py: number, pz: number) {
  const o = first * 12, q = o + 12, leg = first >= Bone.ThighL, ox = B[o + 9], oy = B[o + 10], oz = B[o + 11];
  let dx = tx - ox, dy = ty - oy, dz = tz - oz;
  const far = Math.hypot(dx, dy, dz) || 1e-4, d = clamp(far, Math.abs(l0 - l1) + 0.02, l0 + l1 - 0.004);
  dx /= far; dy /= far; dz /= far;
  const along = px * dx + py * dy + pz * dz;
  px -= along * dx; py -= along * dy; pz -= along * dz;
  const l = Math.hypot(px, py, pz) || 1e-4;
  px /= l; py /= l; pz /= l;
  const c = (l0 * l0 + d * d - l1 * l1) / (2 * l0 * d), s = Math.sqrt(Math.max(0, 1 - c * c));
  const jx = ox + (dx * c + px * s) * l0, jy = oy + (dy * c + py * s) * l0, jz = oz + (dz * c + pz * s) * l0;
  const ex = ox + dx * d, ey = oy + dy * d, ez = oz + dz * d;
  // the hinge: a knee points ahead where an elbow points back
  const t = leg ? -1 : 1, hx = (py * dz - pz * dy) * t, hy = (pz * dx - px * dz) * t, hz = (px * dy - py * dx) * t;
  axes(o, (ox - jx) / l0, (oy - jy) / l0, (oz - jz) / l0, hx, hy, hz);
  axes(q, (jx - ex) / l1, (jy - ey) / l1, (jz - ez) / l1, hx, hy, hz);
  B[q + 9] = jx; B[q + 10] = jy; B[q + 11] = jz;
  // (where a leg ends the foot begins)
  if (leg) {
    B[q + 21] = ex; B[q + 22] = ey; B[q + 23] = ez;
  }
}

/** a bit of this and a bit of that: everything he is busy with just now, added up */
function busy({ age, run }: Body) {
  hands.fill(0);
  feet.fill(0);
  // (the old ones stoop, and hold their heads up all the same)
  Object.assign(sum, { lean: age * 0.3 * (1 - run), blade: 0, drop: age * 0.05, nod: -age * 0.2, aside: 0, tip: 0, aims: 0, right: 0, left: 0 });
  for (let i = 1; i < ACTS; i++) {
    const w = mix[i];
    if (w < 0.004) continue;
    const s = STANCES[i];
    sum.lean += (s.lean ?? 0) * w;
    sum.blade += (s.blade ?? 0) * w;
    sum.drop += (s.drop ?? 0) * w;
    sum.nod += (s.nod ?? 0) * w;
    sum.aside += (s.aside ?? 0) * w;
    sum.tip += (s.tip ?? 0) * w;
    if (AIMS.has(i)) sum.aims += w;
    if (s.r) sum.right += w;
    if (s.l) sum.left += w;
    for (let k = 0; k < 3; k++) {
      if (s.r) hands[k] += s.r[k] * w;
      if (s.l) hands[3 + k] += s.l[k] * w;
      if (s.er) hands[6 + k] += s.er[k] * w;
      if (s.el) hands[9 + k] += s.el[k] * w;
    }
    if (s.feet) for (let k = 0; k < 4; k++) feet[k] += s.feet[k] * w;
  }
}

/** what moves while he is at it */
function fidget({ t, seed, go, prone, fell }: Body) {
  const panic = mix[Act.Panic], talk = mix[Act.Talk], hail = mix[Act.Hail], sit = mix[Act.Sit], guard = mix[Act.Guard], lies = (sum.lies = mix[Act.Lie] + mix[Act.Fall] * 0.5);
  if (panic > 0.01) {
    const wave = Math.sin(t * 13 + seed * 9) * panic;
    hands[1] += wave * 0.11; hands[4] -= wave * 0.11;
    hands[2] += wave * 0.08; hands[5] += wave * 0.08;
  }
  if (hail > 0.01) hands[2] += Math.sin(t * 9) * 0.16 * hail;
  if (talk > 0.01) {
    // a hand that says more than its owner
    const beat = Math.sin(t * 5.3 + seed * 8) * 0.6 + Math.sin(t * 8.9 + seed * 3) * 0.4;
    hands[0] += beat * 0.06 * talk; hands[1] += (0.05 + beat * 0.1) * talk; hands[2] += Math.sin(t * 3.1 + seed) * 0.1 * talk;
    sum.nod += Math.sin(t * 6.1 + seed * 4) * 0.07 * talk;
  }
  if (sit > 0.01) {
    // every now and then he drinks to the health of whoever passes by
    const cheers = smoothstep(0.75, 0.9, Math.sin(t * 0.7 + seed * 9)) * sit;
    hands[0] += 0.08 * cheers; hands[1] += 0.55 * cheers;
    sum.tip -= (0.35 + 0.12 * Math.sin(t * 9)) * cheers;
    sum.nod -= 0.25 * cheers;
  }
  if (guard > 0.01) {
    const bob = Math.sin(t * 11) * 0.018 * guard;
    hands[1] += bob; hands[4] -= bob;
    sum.drop += (1 - go) * Math.abs(Math.sin(t * 5.5)) * 0.045 * guard;
  }
  if (lies > 0.01) {
    // no two lie the same way, and nobody lies above the ground
    const low = prone ? 0.1 : -0.1, any = (n: number) => fract(seed * 37.7 + n * 0.37 + Math.floor(fell * 3) * 0.17) * 2 - 1, some = (n: number) => Math.abs(any(n));
    const more = [low, any(1) * 0.3, some(3) * -0.16, low, any(2) * 0.36, some(4) * 0.18], spread = [any(5) * 0.12, -0.1 - 0.18 * some(7), any(6) * 0.12, 0.1 + 0.18 * some(8)];
    for (let k = 0; k < 6; k++) hands[k] += more[k] * lies;
    for (let k = 0; k < 4; k++) feet[k] += spread[k] * lies;
  }
}

/** getting up: knees to the belly, hands on the ground, over onto the feet, and up */
function gather({ rise, prone }: Body) {
  const tuck = (sum.tuck = rise > 0 ? smoothstep(0, 0.35, rise) * (1 - smoothstep(0.62, 1, rise)) : 0);
  if (!tuck) return;
  sum.drop += 0.56 * tuck;
  sum.lean += 0.5 * tuck;
  const f = prone ? 0.34 : lerp(-0.24, 0.3, smoothstep(0.35, 0.75, rise));
  for (const k of [0, 3]) {
    const side = k ? -1 : 1, w = tuck * (1 - (k ? sum.left : sum.right));
    hands[k] += f * w; hands[k + 1] -= 0.5 * w; hands[k + 2] += side * 0.27 * w;
    hands[k + 6] -= 0.6 * w; hands[k + 8] += side * 0.7 * w;
    if (k) sum.left += w;
    else sum.right += w;
  }
}

/** how hard he runs, over the first half of it: arms and heels fly only when he means it */
const sprint = (run: number) => smoothstep(0.55, 1, run);

/** a foot on the ground stays where it is while he passes over it; the other one swings to the front */
function legs(b: Body, look: Outfit) {
  const { go, run, duty, reach, flat } = b, { drop, aims, lies, tuck, blade } = sum;
  const phase = fract(b.phase), ahead = Math.cos(phase * TAU) * go, over = Math.cos(TAU * (phase - duty / 2)), fast = sprint(run);
  const cw = Math.cos(b.way), sw = Math.sin(b.way), ch = Math.cos(b.hips), sh = Math.sin(b.hips), puff = mix[Act.Puff] + mix[Act.Relief], sit = mix[Act.Sit] + mix[Act.Drive];
  // the hips: lowest over both feet when he walks and over one when he runs, and always over the foot that carries him
  const bob = lerp(0.02, -0.05, run) * (2 * over * over - 1) * go, idle = Math.sin(b.t * 1.7 + b.seed * 20);
  const shift = -over * (1 - run) * (look.female ? 0.035 : 0.024) * go + clamp(idle * 2.5, -1, 1) * 0.03 * (1 - go) * (1 - drop) * (1 - aims);
  const height = REST.hip - Math.min(0.9, drop) - lerp(0.055, 0.095, run) * go - 0.012 + bob;
  turn(Bone.Hips, b.hips + blade * 0.55 + ahead * (look.female ? 0.16 : 0.11), 0.12 * run * (1 - 0.6 * aims) + 0.3 * puff - 0.2 * sit + 0.3 * tuck, ahead * -0.03);
  B[9] = -sh * shift - ch * 0.16 * puff; B[10] = height; B[11] = ch * shift - sh * 0.16 * puff;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1, thigh = i ? Bone.ThighR : Bone.ThighL, p = fract(phase + i * 0.5), front = lerp(0.45, 0.36, run), off = lerp(0.65, 0.85, run), land = -0.24 * (1 - run);
    // how far ahead of him the foot is, how high, and how far its toes point down
    let s: number, lift: number, toe: number;
    if (p < duty) {
      const u = p / duty;
      s = (front - u) * reach;
      toe = off * smoothstep(0.62, 1, u) + land * (1 - smoothstep(0, 0.16, u));
      lift = Math.max(0, Math.sin(toe)) * 0.15;
    } else {
      const u = (p - duty) / (1 - duty), u2 = u * u, u3 = u2 * u, from = (front - 1) * reach, speed = -lerp(0.35, 0.75, run) * reach;
      s = (2 * u3 - 3 * u2 + 1) * from + (u3 - 2 * u2 + u) * speed + (3 * u2 - 2 * u3) * (from + reach) + (u3 - u2) * speed;
      lift = Math.sin(Math.PI * u ** 0.8) * (0.11 + 0.2 * run + 0.13 * fast) + 0.09 * (1 - u) ** 2;
      toe = lerp(off, land, smoothstep(0.1, 0.85, u)) + Math.sin(Math.PI * u) * 0.35 * run;
    }
    // (who turns on the spot picks up his feet as well)
    const shuffle = Math.max(0, Math.sin((phase + i * 0.5) * TAU)) * b.stir * (1 - go) * 0.13;
    const f = feet[i * 2] * (1 - go) + cw * s * go, r = side * REST.hipZ * lerp(TRUNK, 0.8 - 0.2 * run, go) + feet[i * 2 + 1] * (1 - go) + sw * s * go;
    // off the ground they only trail along
    const y = lerp(REST.ankle + lift * go + shuffle, height - 0.93 + Math.abs(feet[i * 2]) * 0.7, flat * (1 - tuck));
    join(thigh, Bone.Hips, 0, 0, side * REST.hipZ * TRUNK);
    // the knees point ahead; up when he sits, and apart when he lies
    const kf = 1 - 0.7 * sit, kr = lies * 0.5 * side;
    bend(thigh, THIGH, SHIN, ch * f - sh * r, y, sh * f + ch * r, ch * kf - sh * kr, sit, sh * kf + ch * kr);
    turn(thigh + 2, b.hips + side * (lerp(0.17, 0.05, go) + lies * 0.5), toe * go + 0.95 * flat * (1 - tuck) + 1.35 * mix[Act.Kneel] - 0.1 * sit, 0);
  }
}

/** where a fist, or whatever is in it, is after the share t of a blow */
function blow(move: Move, t: number) {
  const s = smoothstep(0, 1, t);
  if (move === Move.Shut) {
    // the edge of the door is ahead of him, and off it goes past him to the car on his right (or on his left, see `fist`)
    path[0] = lerp(0.66, 0.3, s);
    path[1] = -0.42;
    path[2] = lerp(-0.2, 0.66, s);
    path[3] = 0;
    path[4] = -0.6;
    path[5] = lerp(-0.3, 0.45, s);
  } else if (move === Move.Sweep || move === Move.Slap) {
    // round from behind on the right to the front on the left
    const fish = move === Move.Slap, a = lerp(1.9, fish ? -0.5 : -0.9, s), far = fish ? 0.58 : 0.5;
    path[0] = Math.cos(a) * far;
    path[1] = fish ? lerp(0.24, -0.12, s) : lerp(0.06, -0.22, s);
    path[2] = Math.sin(a) * far + 0.06;
    path[3] = lerp(2.2, fish ? -0.75 : -1.25, s);
    path[4] = lerp(fish ? 0.7 : 0.35, -0.15, s);
    path[5] = lerp(0.55, -0.45, s);
  } else {
    // over the head and down in front
    const a = move === Move.Throw ? lerp(3.5, 1, s) : lerp(3.1, 0.7, s);
    path[0] = Math.sin(a) * 0.62;
    path[1] = -Math.cos(a) * 0.62 - 0.03;
    path[2] = lerp(0.36, 0.06, s);
    path[3] = 0;
    path[4] = a - Math.PI / 2 + (1 - s) * 0.5;
    path[5] = lerp(0.5, -0.3, s);
  }
}

/** the trunk leans into a run, and into every change of it. Returns the way it is turned */
function trunk(b: Body) {
  const { go, run, swing, move } = b, { aims } = sum, ahead = Math.cos(b.phase * TAU) * go, speed = Math.hypot(b.vx, b.vz) || 1;
  const into = (go * (1 - 0.55 * aims) * (b.backs ? -0.06 : 0.05 + 0.2 * run + 0.13 * sprint(run))) / speed, change = 0.034 * (1 - 0.6 * aims);
  const x = (b.vx - b.leadX) * change + b.vx * into, z = (b.vz - b.leadZ) * change + b.vz * into;
  let yaw = b.chest + sum.blade - ahead * lerp(0.13, 0.22, run) * (1 - aims);
  if (swing > 0.01) {
    if (move === Move.Jab) yaw -= b.fist * 0.5 * jab(b) * swing;
    else {
      blow(move, b.blown);
      yaw += (path[5] * (move === Move.Shut ? b.fist : 1) - sum.blade) * swing;
      sum.aside = lerp(sum.aside, path[3], swing);
      sum.tip = lerp(sum.tip, path[4], swing);
    }
  }
  const c = Math.cos(yaw), s = Math.sin(yaw), pitch = sum.lean + x * c + z * s + Math.sin(b.t * (2 + run * 4)) * 0.006 - b.kick * 0.09, roll = z * c - x * s;
  join(Bone.Chest, Bone.Hips, 0, REST.waist - REST.hip, 0);
  turn(Bone.Chest, yaw, pitch, roll);
  join(Bone.Head, Bone.Chest, 0, NECK, 0);
  // (whoever lies on his face lies on one cheek)
  turn(Bone.Head, b.face, sum.nod + pitch * 0.35 + (b.prone ? -0.2 : 0.1) * b.flat, roll * 0.3 + (b.prone ? 0.5 * Math.sign(b.seed - 0.5) * b.flat : 0));
  return yaw;
}
/** how far out the fist is */
const jab = (b: Body) => Math.sin(Math.PI * Math.min(1, b.blown * 1.15)) ** 0.8;

/** hands that hold or do something are where they have to be, the others swing */
function arms(b: Body, look: Outfit, yaw: number, held: WeaponId | null) {
  const { go, run, age, swing, move, kick } = b, fast = sprint(run), ahead = Math.cos(b.phase * TAU) * go, runs = run * (1 - 0.6 * sum.aims);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cf = Math.cos(b.chest), sf = Math.sin(b.chest), c = Bone.Chest * 12, breath = Math.sin(b.t * (2 + run * 4)) * 0.012;
  const mx = B[c + 9] + B[c + 3] * SPINE, my = B[c + 10] + B[c + 4] * SPINE, mz = B[c + 11] + B[c + 5] * SPINE;
  const bent = (0.28 + 0.9 * smoothstep(0.1, 0.6, run) + 0.45 * fast) * go + 0.16, far = (0.42 + 0.1 * run + 0.22 * fast) * (1 - 0.55 * age * (1 - run)), two = held === 'shovel';
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1, arm = i ? Bone.ArmR : Bone.ArmL, k = i ? 0 : 3, w = Math.min(1, i ? sum.right : sum.left);
    join(arm, Bone.Chest, 0, SPINE + breath, side * REST.shoulderZ * look.shoulders * TRUNK);
    // hanging from the shoulder: it goes ahead with the other leg
    const a = side * ahead * far - 0.18 * runs * go + 0.05, e = bent + Math.max(0, a) * 0.35, o = arm * 12;
    const f = UPPER * Math.sin(a) + FORE * Math.sin(a + e), r = side * (0.05 - 0.11 * runs);
    let tx = B[o + 9] + cy * f - sy * r, ty = B[o + 10] - UPPER * Math.cos(a) - FORE * Math.cos(a + e), tz = B[o + 11] + sy * f + cy * r;
    let px = -cy - sy * 0.3 * side, py = -0.1, pz = -sy + cy * 0.3 * side;
    /** instead of that, so much of it is at that place forward, up and right of the point between the shoulders */
    const put = (f: number, u: number, r: number, much: number) => {
      tx = lerp(tx, mx + cf * f - sf * r, much); ty = lerp(ty, my + u, much); tz = lerp(tz, mz + sf * f + cf * r, much);
    };
    if (i) hand.tip = (held ? HANGS[held] ?? 0 : 0) + a + e * 0.6;
    if (w > 0.004) {
      const n = i ? sum.right : sum.left, f = hands[k] / n, back = i || sum.aims > 0.5 ? kick * 0.1 : 0, ef = hands[k + 6], er = hands[k + 8];
      // (broad shoulders have their hips further out as well)
      put(f - back, hands[k + 1] / n + kick * 0.03, (hands[k + 2] / n) * (f < 0.15 ? look.shoulders : 1), w);
      px = px * (1 - w) + cf * ef - sf * er; py = py * (1 - w) + hands[k + 7]; pz = pz * (1 - w) + sf * ef + cf * er;
    }
    if (swing > 0.01) {
      const out = jab(b), ct = Math.cos(path[4]);
      if (move === Move.Jab) {
        if (side === b.fist) put(lerp(0.27, 0.78, out), 0.06, side * lerp(0.12, 0.02, out), swing);
      } else if (move === Move.Shut) {
        if (side === b.fist) put(path[0], path[1], path[2] * side, swing);
      } else if (i) put(path[0], path[1], path[2], swing);
      // (a shovel takes both hands)
      else if (two) put(path[0] - ct * Math.cos(path[3]) * SPAN, path[1] - Math.sin(path[4]) * SPAN, path[2] - ct * Math.sin(path[3]) * SPAN, swing);
    }
    const cane = i ? mix[Act.Cane] : 0;
    if (cane > 0.01) {
      // the stick goes with the left leg, and its end stands on the ground
      ty = lerp(ty, 0.95 + Math.max(0, -Math.sin(b.phase * TAU)) * 0.07 * go, cane);
      tx += cf * ahead * 0.2 * cane; tz += sf * ahead * 0.2 * cane;
    }
    bend(arm, UPPER, FORE, tx, ty, tz, px, py, pz);
  }
}

/** all that has been said of somebody upright, turned over towards where he falls; with a somersault if a car was in a hurry */
function topple({ flat, flip, since, fell, prone }: Body) {
  if (flat < 0.001) return;
  const a = (flat * Math.PI) / 2 + flip * TAU * smoothstep(0.03, 0.5, since), c = Math.cos(a), s = Math.sin(a), dx = Math.cos(fell), dz = Math.sin(fell);
  const px = B[9], py = B[10], pz = B[11], air = flip * Math.sin(Math.PI * Math.min(1, since / 0.5)) * 0.95;
  // (his heels stay on the ground for as long as they can, and no part of him goes under it)
  const y = Math.max((0.165 + (prone ? sum.tuck * 0.2 : 0)) * Math.min(1, flat * 2), py * Math.cos((flat * Math.PI) / 2)) + air;
  for (let o = 0; o < B.length; o += 3) {
    const from = o % 12 === 9 ? 1 : 0, vx = B[o] - px * from, vy = B[o + 1] - py * from, vz = B[o + 2] - pz * from, h = vx * dx + vz * dz, n = h * c + vy * s - h;
    B[o] = vx + dx * n + px * from;
    B[o + 1] = vy * c - h * s + y * from;
    B[o + 2] = vz + dz * n + pz * from;
  }
}

/** the middle of a palm */
function palm(fore: Bone, out: Float64Array | number[], at: number) {
  const o = fore * 12;
  for (let i = 0; i < 3; i++) out[at + i] = B[o + 9 + i] - B[o + 3 + i] * FORE;
}
const right = [0, 0, 0];

/** the hat on his head, the stick, the bag, and what he sits on */
function things(b: Body, look: Outfit) {
  const hat = Bone.Hat * 12 + 9, prop = Bone.Prop * 12 + 9;
  join(Bone.Hat, Bone.Head, 0, (REST.hat - REST.neck) * HEAD, 0);
  like(Bone.Hat, Bone.Head);
  crown.x = B[hat]; crown.y = B[hat + 1]; crown.z = B[hat + 2];
  if (b.flat > 0.3 && look.loose) {
    // (no hat stays on a head that hits the ground)
    const off = smoothstep(0.3, 1, b.flat), a = b.fell + (b.seed - 0.5) * 1.6, far = 1.65 + b.seed * 0.3, at = [Math.cos(a) * far, 0.03, Math.sin(a) * far];
    turn(Bone.Hat, b.fell + b.seed * 6, 0, 0);
    for (let i = 0; i < 3; i++) B[hat + i] = lerp(B[hat + i], at[i], off);
  }
  if (!look.prop) return;
  if (look.prop === 'seat') B[prop] = B[prop + 1] = B[prop + 2] = 0;
  else palm(look.prop === 'bag' ? Bone.ForeL : Bone.ForeR, B, prop);
  if (look.prop === 'phone') like(Bone.Prop, Bone.Head);
  // (an umbrella is held against the rain, and what hangs down lies down with him)
  else if (look.prop === 'umbrella') turn(Bone.Prop, b.chest, 0.06 + 0.16 * b.go, -0.08);
  else turn(Bone.Prop, b.hips, look.prop === 'seat' ? 0 : (b.flat * Math.PI) / 2, 0);
}

/** work out how all the bones lie of somebody who stands at (x, y, z) dressed like this, with that in his right hand. See `hand` and `crown`, and bones() for the rest */
export function pose(b: Body, look: Outfit, x: number, y: number, z: number, held: WeaponId | null = null) {
  mix = b.mix;
  if (b.inside) {
    mix = seated;
    for (let i = 0; i < ACTS; i++) mix[i] = b.mix[i] * (1 - b.inside) + (i === Act.Drive ? b.inside : 0);
  }
  busy(b);
  fidget(b);
  gather(b);
  legs(b, look);
  arms(b, look, trunk(b), held);
  topple(b);
  things(b, look);
  palm(Bone.ForeR, right, 0);
  const still = Math.min(1, sum.right);
  size = look.tall * (1 - 0.16 * b.inside);
  hand.x = x + right[0] * size; hand.y = y + right[1] * size; hand.z = z + right[2] * size;
  crown.x = x + crown.x * size; crown.y = y + crown.y * size; crown.z = z + crown.z * size;
  hand.a = b.chest + sum.aside;
  hand.tip = hand.tip * (1 - Math.max(still, b.swing)) + sum.tip + b.kick * (mix[Act.Rifle] > 0.5 ? 0.12 : 0.3) * sum.aims;
}

/** where each bone begins on the skin, see REST */
const JOINTS: P3[] = [];
JOINTS[Bone.Hips] = [0, REST.hip, 0];
JOINTS[Bone.Chest] = [0, REST.waist, 0];
JOINTS[Bone.Head] = [0, REST.neck, 0];
JOINTS[Bone.Hat] = [0, REST.hat, 0];
JOINTS[Bone.Prop] = [0, 0, 0];
for (const [arm, leg, side] of [[Bone.ArmL, Bone.ThighL, -1], [Bone.ArmR, Bone.ThighR, 1]]) {
  [REST.shoulder, REST.elbow].forEach((y, i) => (JOINTS[arm + i] = [0, y, side * REST.shoulderZ]));
  [REST.hip, REST.knee, REST.ankle].forEach((y, i) => (JOINTS[leg + i] = [0, y, side * REST.hipZ]));
}

/** so many numbers the shader needs for one person: three rows of a matrix for each bone, and after them the colours. See PERSON in worldVS */
export const ROW = (BONES * 3 + SLOTS) * 4;

/** the last one worked out, as the shader wants him. `glow`: his clothes are so many times lighter than they really are */
export function bones(look: Outfit, x: number, y: number, z: number, out: Float32Array, o: number, glow = 1) {
  const at = [x, y, z];
  for (let i = 0; i < BONES; i++) {
    const q = i * 12, [jx, jy, jz] = JOINTS[i], skull = i === Bone.Head || i === Bone.Hat;
    const wide = size * (i <= Bone.Chest ? look.wide * TRUNK : skull ? HEAD : i === Bone.Prop ? 1 : look.limbs * (i < Bone.ThighL ? ARMS : LEGS)), long = skull ? size * HEAD : size;
    for (let r = 0; r < 3; r++) {
      const f = B[q + r] * wide, u = B[q + 3 + r] * long, s = B[q + 6 + r] * wide;
      out[o++] = f;
      out[o++] = u;
      out[o++] = s;
      out[o++] = at[r] + B[q + 9 + r] * size - f * jx - u * jy - s * jz;
    }
  }
  out.set(look.colours, o);
  if (glow !== 1) for (let i = 0; i < Slot.Shin * 4; i++) out[o + i] *= glow;
}
