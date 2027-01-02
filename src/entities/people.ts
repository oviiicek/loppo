/**
 * The people of the town: two skins, one for men and one for women, with everything anybody may have on already in them.
 * What is worn and in which colours comes with each person (outfits.ts), how the bones lie with every picture (bones.ts).
 * They stand 2.27 m tall: a fifth more than in life, or nobody would find them on a phone. Forward = +x, up = +y, right = +z.
 */
import { Mat, type P3 } from '../gfx/geometry.ts';
import { SkinBuilder, type Flesh, type Hang, type Row, type Skin, type Slice } from '../gfx/skin.ts';

export const enum Bone {
  Hips = 0,
  Chest = 1,
  Head = 2,
  ArmL = 3,
  ForeL = 4,
  ArmR = 5,
  ForeR = 6,
  ThighL = 7,
  ShinL = 8,
  FootL = 9,
  ThighR = 10,
  ShinR = 11,
  FootR = 12,
  /** a hat sits on the head until somebody knocks it off */
  Hat = 13,
  /** what is held in a hand, or sat on */
  Prop = 14,
}
export const BONES = 15;

/** the colours of a person */
export const enum Slot {
  /** the trunk, and the arms down to above the elbow */
  Shirt = 1,
  Arm = 2,
  /** the forearms: a long sleeve or bare */
  Sleeve = 3,
  /** round the hips: a shirt let out, or trousers */
  Hem = 4,
  Legs = 5,
  /** under the knee: trousers, tights or bare */
  Shin = 6,
  Shoes = 7,
  Skin = 8,
  Hair = 9,
  Hat = 10,
  /** a collar, a tie, an apron, a bag */
  Extra = 11,
}
export const SLOTS = 11;

/** what some have on and others do not, see `worn` in outfits.ts. The rarer the later: see Flesh */
export const enum Piece {
  Hair = 1,
  /** the shirt under an open jacket */
  Front = 2,
  Collar = 3,
  Belly = 4,
  /** a woolly hat, or the crown of any other */
  Dome = 5,
  Visor = 6,
  Tache = 7,
  Beard = 8,
  Glasses = 9,
  /** all that is left of the hair round a bald head */
  Rim = 10,
  Belt = 11,
  /** hair on end */
  Tufts = 12,
  /** down the back, or held together in a tail or a bun (women) */
  Long = 13,
  Tail = 14,
  Bun = 15,
  Skirt = 16,
  Bag = 17,
  Bobble = 18,
  Phone = 19,
  Apron = 20,
  Cane = 21,
  Brim = 22,
  /** tied under the chin */
  Scarf = 23,
  Coat = 24,
  Seat = 25,
  /** the uniform of an officer, and his cap */
  Kit = 26,
  Crown = 27,
  /** what is on a vest */
  Pouches = 28,
  /** only out while it rains */
  Umbrella = 29,
}

/** where the joints are on somebody who just stands: the skins are built round them */
export const REST = {
  hip: 1.06, hipZ: 0.115, knee: 0.58, ankle: 0.1,
  waist: 1.2, shoulder: 1.68, shoulderZ: 0.275, elbow: 1.33, hand: 0.95, neck: 1.86,
  /** the top of the head, and the middle of a hat */
  top: 2.27, hat: 2.12,
} as const;

const TAU = Math.PI * 2;
const STEEL = 0xd5dae2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const own = (col: number, piece?: Piece, more: Flesh = {}): Flesh => ({ col, piece, ...more });
const of = (slot: Slot, piece?: Piece, more: Flesh = {}): Flesh => ({ slot, piece, ...more });

/** the head from the chin up */
const SKULL: Omit<Slice, 'hang'>[] = [
  { y: 1.868, f: 0.115, k: 0.07, s: 0.08, lit: 0.72 },
  { y: 1.925, f: 0.172, k: 0.125, s: 0.13, lit: 0.9 },
  { y: 2.0, f: 0.197, k: 0.172, s: 0.166 },
  { y: 2.09, f: 0.207, k: 0.197, s: 0.18 },
  { y: 2.18, f: 0.183, k: 0.187, s: 0.166 },
  { y: 2.245, f: 0.115, k: 0.125, s: 0.108 },
];
/** a spot on the head `a` radians round from the face, or so many times further out */
function onHead(a: number, y: number, grow = 1): P3 {
  let i = 0;
  while (i < SKULL.length - 2 && SKULL[i + 1].y < y) i++;
  const p = SKULL[i], q = SKULL[i + 1], t = Math.min(1.25, Math.max(0, (y - p.y) / (q.y - p.y)));
  const c = Math.cos(a), depth = c > 0 ? mix(p.f, q.f, t) : mix(p.k!, q.k!, t);
  return [c * depth * grow, y, Math.sin(a) * mix(p.s!, q.s!, t) * grow];
}
/** a shell over the head: for every row how high it is and how far out, both may change on the way round (0 is the face, 1 the nape) */
function shell(m: SkinBuilder, flesh: Flesh, bone: Bone, rows: ((back: number) => [y: number, grow: number])[], { top, sides = 8, from = 0, to = 1, lit = [] as number[] }: { top?: number; sides?: number; from?: number; to?: number; lit?: number[] } = {}) {
  const open = to - from < 1;
  m.loft(rows.map((row, j): Row => ({
    hang: [bone], lit: lit[j],
    at: Array.from({ length: open ? sides + 1 : sides }, (_, i) => {
      const part = from + ((i + (open ? 0 : 0.5)) / sides) * (to - from), [y, grow] = row(1 - Math.abs((((part % 1) + 1) % 1) * 2 - 1));
      return onHead(part * TAU, y, grow);
    }),
  })), flesh, { open, ends: [null, top === undefined ? null : [-0.005, top, 0]] });
}

function head(m: SkinBuilder, female: boolean) {
  const skin = of(Slot.Skin), face = of(Slot.Skin, undefined, { small: true }), bone: Hang = [Bone.Head];
  m.tube([{ y: 1.79, f: 0.075, hang: [Bone.Chest], lit: 0.7 }, { y: 1.9, f: 0.072, hang: bone, lit: 0.62 }], 6, skin);
  m.tube(SKULL.map((s) => ({ ...s, hang: bone })), 8, skin, { bottom: 1.85, top: 2.27 });
  m.loft([{ at: [[0.182, 1.985, 0.034], [0.196, 2.065, 0], [0.182, 1.985, -0.034], [0.186, 1.975, 0]], hang: bone }], face, { ends: [null, [0.25, 2.0, 0]] });
  for (const s of [-1, 1]) {
    const ear: P3[] = [[-0.005, 2.075, s * 0.172], [0.032, 2.045, s * 0.17], [0, 1.975, s * 0.162], [-0.04, 2.03, s * 0.168]];
    m.loft([{ at: s > 0 ? ear : ear.reverse(), hang: bone }], face, { ends: [null, [-0.015, 2.04, s * 0.222]] });
    // an eye looks a little to its side
    const eye = (x: number, y: number, z: number, w: number, h: number, flesh: Flesh) => {
      const at = (side: number, up: number): P3 => [x - side * s * 0.012, y + up * h, s * z + side * w];
      m.quad(at(1, -1), at(-1, -1), at(-1, 1), at(1, 1), bone, flesh);
    };
    eye(0.2, 2.065, 0.074, 0.03, 0.021, own(0xf6f3ea, undefined, { small: true }));
    eye(0.205, 2.064, 0.07, 0.014, 0.019, own(0x1c1a1d, undefined, { small: true }));
    eye(0.205, female ? 2.108 : 2.101, 0.076, 0.038, female ? 0.006 : 0.011, of(Slot.Hair, undefined, { small: true, col: 0xb0a8a0 }));
  }
  const lips = own(female ? 0xb8383e : 0x8f4a40, undefined, { small: true });
  m.quad([0.184, 1.935, 0.034], [0.184, 1.935, -0.034], [0.188, 1.951, -0.034], [0.188, 1.951, 0.034], bone, lips);
}

/** how low the hair reaches: over the brow, behind the ears and on the nape */
const hairline = (brow: number, ear: number, nape: number) => (b: number) => (b < 0.45 ? mix(brow, ear, Math.max(0, b - 0.15) / 0.3) : mix(ear, nape, (b - 0.45) / 0.55));

function hair(m: SkinBuilder, female: boolean) {
  const line = female ? hairline(2.17, 1.98, 1.88) : hairline(2.175, 2.06, 1.92);
  const thick = female ? 1.2 : 1.13;
  shell(m, of(Slot.Hair, Piece.Hair), Bone.Head, [(b) => [line(b), 1], (b) => [line(b) + 0.03, thick], (b) => [mix(2.2, 2.11, b), thick * 1.02], () => [2.25, thick * 1.2]], { top: female ? 2.325 : 2.31, lit: [0.7, 0.88, 0.95, 1] });
  if (female) {
    const long = of(Slot.Hair, Piece.Long), behind = (w: number, y: number, x: number, hang: Hang, lit = 1): Row => ({ hang, lit, at: [[x + 0.1, y, w], [x - 0.02, y - 0.01, w * 0.95], [x - 0.065, y - 0.02, w * 0.4], [x - 0.065, y - 0.02, -w * 0.4], [x - 0.02, y - 0.01, -w * 0.95], [x + 0.1, y, -w]] });
    m.loft([behind(0.13, 1.56, -0.19, [Bone.Chest], 0.85), behind(0.2, 1.72, -0.2, [Bone.Chest, Bone.Head, 0.4]), behind(0.212, 1.92, -0.14, [Bone.Head]), behind(0.2, 2.1, -0.12, [Bone.Head])], long, { ends: [[-0.17, 1.53, 0], null] });
    m.tube([{ y: 1.7, f: 0.035, x: -0.3, hang: [Bone.Head, Bone.Chest, 0.4] }, { y: 1.86, f: 0.062, x: -0.31, hang: [Bone.Head] }, { y: 2.08, f: 0.06, x: -0.26, hang: [Bone.Head] }], 5, of(Slot.Hair, Piece.Tail), { bottom: 1.58, top: 2.17 });
    m.ball(-0.2, 2.2, 0, 0.1, 0.095, 0.1, [Bone.Head], of(Slot.Hair, Piece.Bun), 6, 4);
    return;
  }
  const tuft = (a: number, y: number, r: number, lean: number, h: number) => {
    const [x, , z] = onHead(a, y, r), at = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([p, q]): P3 => [x + p * 0.075, y, z + q * 0.075]);
    m.loft([{ at, hang: [Bone.Head], lit: 0.85 }], of(Slot.Hair, Piece.Tufts, { small: true }), { ends: [null, [x * 1.1 + Math.cos(lean) * 0.07, y + h, z * 1.1 + Math.sin(lean) * 0.07]] });
  };
  // (only on the very top: further out they look like the ears of a cat from above)
  tuft(2.9, 2.25, 0.7, 2.7, 0.055);
  tuft(4.1, 2.25, 0.7, 3.7, 0.05);
  tuft(1.3, 2.26, 0.7, 1, 0.045);
  tuft(-0.3, 2.265, 0.7, 0.5, 0.04);
  shell(m, of(Slot.Hair, Piece.Rim, { small: true }), Bone.Head, [(b) => [mix(2.02, 1.92, b), 1], () => [2.03, 1.14], (b) => [mix(2.1, 2.13, b), 1.1], (b) => [mix(2.13, 2.17, b), 1]], { from: 0.21, to: 0.79, sides: 6, lit: [0.7, 1, 1, 0.9] });
}

function hats(m: SkinBuilder, female: boolean) {
  const hat = (piece: Piece, more?: Flesh) => of(Slot.Hat, piece, more);
  // one dome is a cap, a woolly hat or the crown of a felt one
  const big = female ? 1.07 : 1, lift = female ? 0.015 : 0;
  shell(m, hat(Piece.Dome), Bone.Hat, [(b) => [mix(2.115, 2.07, b), 1.15 * big], () => [2.18, 1.28 * big], () => [2.245 + lift, 1.75 * big], () => [2.3 + lift, 1.55]], { top: 2.335 + lift, lit: [0.75, 0.95, 1, 1] });
  m.ball(0, 2.375 + lift, 0, 0.065, 0.06, 0.065, [Bone.Hat], of(Slot.Extra, Piece.Bobble, { small: true }), 5, 3);
  if (female) {
    // a scarf is tied under the chin, and its corner lies on the back
    const scarf = (more?: Flesh) => hat(Piece.Scarf, more);
    shell(m, scarf(), Bone.Head, [(b) => [mix(1.9, 1.83, b), 1.16], (b) => [mix(1.99, 1.95, b), 1.2], () => [2.11, 1.2], () => [2.22, 1.36], () => [2.29, 1.35]], { top: 2.325, from: 0.13, to: 0.87, sides: 7, lit: [0.75, 0.95, 1, 1, 1] });
    shell(m, scarf(), Bone.Head, [() => [2.13, 1.06], () => [2.15, 1.2], () => [2.22, 1.36], () => [2.29, 1.35]], { top: 2.325, from: -0.14, to: 0.14, sides: 2, lit: [0.8, 1, 1, 1] });
    m.loft([{ at: [[0.02, 1.9, 0.15], [0.14, 1.89, 0.1], [0.17, 1.86, 0], [0.14, 1.89, -0.1], [0.02, 1.9, -0.15]], hang: [Bone.Head], lit: 0.85 }, { at: [[0, 1.99, 0.19], [0.11, 1.96, 0.155], [0.15, 1.885, 0], [0.11, 1.96, -0.155], [0, 1.99, -0.19]], hang: [Bone.Head] }].reverse() as Row[], scarf({ small: true }), { open: true });
    m.block(0.165, 1.835, 0, 0.06, 0.06, 0.09, [Bone.Head, Bone.Chest, 0.4], scarf({ small: true }));
    m.quad([-0.175, 1.86, -0.12], [-0.175, 1.86, 0.12], [-0.2, 1.93, 0.1], [-0.2, 1.93, -0.1], [Bone.Head], scarf({ small: true }));
    m.quad([-0.215, 1.62, -0.012], [-0.215, 1.62, 0.012], [-0.175, 1.86, 0.12], [-0.175, 1.86, -0.12], (p) => (p[1] < 1.7 ? [Bone.Chest] : [Bone.Head]), scarf({ small: true }));
    return;
  }
  const ring = (y: number, r: number, lit = 1): Slice => ({ y, f: r * 1.04, k: r, s: r * 0.96, hang: [Bone.Hat], lit });
  m.tube([ring(2.1, 0.335, 0.9), ring(2.135, 0.215)], 10, hat(Piece.Brim));
  m.tube([ring(2.135, 0.232), ring(2.165, 0.243)], 8, own(0x2a211c, Piece.Brim, { small: true }));
  const peak = (r: number, y: number, droop: number): P3[] => Array.from({ length: 5 }, (_, i) => {
    const a = ((i - 2) / 2) * 1.05, c = Math.cos(a);
    return [c * r * 1.06, y - droop * c, Math.sin(a) * r * 0.97];
  });
  // (built from its edge up, so that it faces the sky)
  m.loft([{ at: peak(0.335, 2.125, 0.04), hang: [Bone.Hat] }, { at: peak(0.2, 2.135, 0), hang: [Bone.Hat], lit: 0.8 }], of(Slot.Hat, Piece.Visor, { col: 0xc8c8c8 }), { open: true });
  // an officer's cap is wider than he is clever
  const navy = hat(Piece.Crown);
  m.tube([ring(2.105, 0.212, 0.9), ring(2.175, 0.222), ring(2.255, 0.29, 0.85), ring(2.285, 0.285), ring(2.305, 0.18)], 10, [own(0xe9edf3, Piece.Crown), navy, navy, navy], { top: 2.3 });
  m.loft([{ at: peak(0.325, 2.12, 0.05), hang: [Bone.Hat] }, { at: peak(0.2, 2.125, 0), hang: [Bone.Hat], lit: 0.6 }], own(0x0b0c11, Piece.Crown), { open: true });
  m.quad([0.25, 2.178, 0.045], [0.25, 2.178, -0.045], [0.308, 2.262, -0.045], [0.308, 2.262, 0.045], [Bone.Hat], own(0xffe08a, Piece.Crown, { small: true }));
}

function face(m: SkinBuilder, female: boolean) {
  for (const s of [-1, 1]) m.quad([0.208, 2.035, s * 0.072 + 0.04], [0.208, 2.035, s * 0.072 - 0.04], [0.212, 2.092, s * 0.072 - 0.042], [0.212, 2.092, s * 0.072 + 0.042], [Bone.Head], own(0x1b2026, Piece.Glasses, { small: true, mat: Mat.Glass }));
  if (female) return;
  shell(m, of(Slot.Hair, Piece.Beard, { small: true }), Bone.Head, [() => [1.84, 1.45], (b) => [mix(1.89, 1.91, b), 1.35], (b) => [mix(1.965, 2.05, b * 2.2), mix(1.16, 1.08, b * 2.2)], (b) => [mix(1.975, 2.08, b * 2.2), 1]], { from: -0.21, to: 0.21, sides: 6, lit: [0.7, 0.9, 1, 1] });
  m.block(0.2, 1.967, 0, 0.055, 0.032, 0.14, [Bone.Head], of(Slot.Hair, Piece.Tache, { small: true }));
}

const CHEST: Hang = [Bone.Chest];
/** between the hips and the chest he bends */
const waist = (pull: number): Hang => [Bone.Hips, Bone.Chest, pull];

/** the trunk from the crotch to the neck, a man's and a woman's */
const TRUNKS: [Slice[], Slice[]] = [
  [
    { y: 0.985, f: 0.12, k: 0.14, s: 0.185, hang: [Bone.Hips], lit: 0.55 }, { y: 1.02, f: 0.16, k: 0.175, s: 0.23, hang: [Bone.Hips], lit: 0.85 }, { y: 1.15, f: 0.164, k: 0.162, s: 0.218, hang: waist(0.25) },
    { y: 1.28, f: 0.17, k: 0.15, s: 0.212, hang: waist(0.7) }, { y: 1.44, f: 0.185, k: 0.16, s: 0.232, hang: CHEST }, { y: 1.6, f: 0.188, k: 0.175, s: 0.268, hang: CHEST }, { y: 1.7, f: 0.155, k: 0.17, s: 0.285, hang: CHEST },
    { y: 1.785, f: 0.1, k: 0.125, s: 0.2, hang: CHEST }, { y: 1.83, f: 0.07, k: 0.085, s: 0.085, hang: CHEST, lit: 0.8 },
  ],
  [
    { y: 0.985, f: 0.12, k: 0.15, s: 0.19, hang: [Bone.Hips], lit: 0.55 }, { y: 1.02, f: 0.155, k: 0.185, s: 0.238, hang: [Bone.Hips], lit: 0.85 }, { y: 1.15, f: 0.15, k: 0.165, s: 0.222, hang: waist(0.25) },
    { y: 1.28, f: 0.132, k: 0.125, s: 0.165, hang: waist(0.7) }, { y: 1.43, f: 0.17, k: 0.135, s: 0.19, hang: CHEST }, { y: 1.55, f: 0.215, k: 0.15, s: 0.215, hang: CHEST }, { y: 1.67, f: 0.15, k: 0.155, s: 0.228, hang: CHEST },
    { y: 1.765, f: 0.09, k: 0.11, s: 0.165, hang: CHEST }, { y: 1.82, f: 0.07, k: 0.08, s: 0.08, hang: CHEST, lit: 0.8 },
  ],
];

/** how much of it goes with the right leg. (In front and behind it is held back by the other one, or a skirt would be torn in two) */
const righter = (p: P3) => Math.min(1, Math.max(0, 0.5 + p[2] / 0.5));
const BOTH_LEGS = (p: P3): Hang => [Bone.ThighL, Bone.ThighR, righter(p)];
/** cloth from the hips down: it goes with both legs, each side with its own, the more so the lower (`legs` is 0..1) */
const cloth = (m: SkinBuilder, flesh: Flesh, rows: [y: number, f: number, s: number, legs: number, lit?: number][]) =>
  m.tube(rows.map(([y, f, s, legs, lit]): Slice => ({
    y, f, k: f * 1.12, s, lit,
    hang: legs === 1 ? BOTH_LEGS : legs ? (p) => [Bone.Hips, p[2] < 0 ? Bone.ThighL : Bone.ThighR, legs * Math.abs(righter(p) * 2 - 1)] : waist(0.15),
  })), 8, flesh, { square: 0.86 });

function trunk(m: SkinBuilder, female: boolean) {
  const hem = of(Slot.Hem);
  m.tube(TRUNKS[female ? 1 : 0], 8, [hem, hem, of(Slot.Shirt)], { square: 0.78, bottom: 0.95 });
  m.tube([{ y: 1.755, f: 0.125, k: 0.15, s: 0.145, hang: CHEST, lit: 0.9 }, { y: 1.865, f: 0.12, k: 0.135, s: 0.128, hang: CHEST }, { y: 1.845, f: 0.085, k: 0.1, s: 0.095, hang: CHEST, lit: 0.6 }], 7, of(Slot.Extra, Piece.Collar, { small: true }));
}

function womens(m: SkinBuilder) {
  // (the lower half is as wide as the legs are thick, so it takes more of it to fall straight down from broad hips)
  cloth(m, of(Slot.Hem, Piece.Skirt), [[0.6, 0.345, 0.385, 1, 0.75], [0.82, 0.305, 0.352, 1, 0.9], [1, 0.226, 0.272, 0.25], [1.15, 0.168, 0.23, 0]]);
  const panel = (y: number, x: number, w: number, hang: Row['hang']): Row => ({ hang, at: [[x - w * 0.38, y, -w], [x, y, -w * 0.45], [x, y, w * 0.45], [x - w * 0.38, y, w]] });
  m.loft([panel(0.68, 0.35, 0.25, BOTH_LEGS), panel(0.84, 0.322, 0.245, BOTH_LEGS), panel(1.02, 0.242, 0.2, [Bone.Hips]), panel(1.17, 0.182, 0.17, waist(0.3)), panel(1.32, 0.172, 0.12, waist(0.8)), panel(1.52, 0.228, 0.115, CHEST)], of(Slot.Extra, Piece.Apron, { small: true }), { open: true });
}

function mens(m: SkinBuilder) {
  const small = { small: true };
  m.ball(0.075, 1.25, 0, 0.19, 0.19, 0.205, waist(0.5), of(Slot.Shirt, Piece.Belly), 8, 4);
  cloth(m, of(Slot.Shirt, Piece.Coat), [[0.82, 0.215, 0.268, 1, 0.8], [1, 0.19, 0.246, 0.25], [1.22, 0.143, 0.205, 0]]);
  // the shirt under a jacket: a point between its two sides
  const front = (y: number, x: number, w: number): Row => ({ hang: CHEST, at: [[x - w * 0.3, y, -w], [x, y, 0], [x - w * 0.3, y, w]] });
  m.loft([front(1.47, 0.194, 0.004), front(1.6, 0.2, 0.045), front(1.7, 0.169, 0.07), front(1.775, 0.126, 0.08)], of(Slot.Extra, Piece.Front, small), { open: true });
  const belt = (y: number): Slice => ({ y, f: 0.177, k: 0.182, s: 0.238, hang: waist(0.15) });
  m.tube([belt(1.085), belt(1.145)], 8, own(0x14141a, Piece.Belt, small), { square: 0.78 });
  m.quad([0.184, 1.09, 0.035], [0.184, 1.09, -0.035], [0.184, 1.14, -0.035], [0.184, 1.14, 0.035], waist(0.15), own(0xc9b36a, Piece.Belt, small));

  // an officer: marks on his shoulders, a badge, a label on the back, a holster
  for (const s of [-1, 1]) {
    const mark = (z: number, y: number): P3[] => [[-0.055, y, s * z], [0.05, y - 0.004, s * z]], [p, q] = s > 0 ? [mark(0.13, 1.818), mark(0.285, 1.785)] : [mark(0.285, 1.785), mark(0.13, 1.818)];
    m.quad(q[0], q[1], p[1], p[0], CHEST, own(STEEL, Piece.Kit, small));
  }
  m.quad([0.196, 1.54, -0.07], [0.19, 1.54, -0.15], [0.184, 1.62, -0.15], [0.19, 1.62, -0.07], CHEST, own(0xffe08a, Piece.Kit, small));
  m.quad([-0.178, 1.5, -0.15], [-0.178, 1.5, 0.15], [-0.184, 1.62, 0.15], [-0.184, 1.62, -0.15], CHEST, own(0xf0f3f7, Piece.Kit, small));
  m.block(0.03, 1.0, 0.225, 0.13, 0.19, 0.08, [Bone.Hips, Bone.ThighR, 0.4], own(0x101014, Piece.Kit, small));

  // what makes a vest a vest: pockets, straps and a white label on both sides
  for (const s of [-1, 1]) {
    m.block(0.2, 1.36, s * 0.1, 0.09, 0.15, 0.16, CHEST, own(0x34466e, Piece.Pouches, small));
    m.block(0, 1.795, s * 0.16, 0.2, 0.05, 0.09, CHEST, own(0x26365a, Piece.Pouches, small));
    const x = s > 0 ? 0.208 : -0.196;
    m.quad([x, 1.53, s * 0.13], [x, 1.53, s * -0.13], [x * 0.985, 1.61, s * -0.13], [x * 0.985, 1.61, s * 0.13], CHEST, own(0xe4e8ef, Piece.Pouches, small));
  }
}

function limbs(m: SkinBuilder) {
  for (const s of [-1, 1]) {
    const arm = s < 0 ? Bone.ArmL : Bone.ArmR, fore = arm + 1, z = s * REST.shoulderZ;
    const bare = of(Slot.Sleeve), sleeve = of(Slot.Arm), both = (pull: number): Hang => [fore, arm, pull];
    m.tube(([
      { y: 1.03, f: 0.05, hang: [fore] }, { y: 1.18, f: 0.064, hang: [fore] }, { y: 1.285, f: 0.067, hang: both(0.2) }, { y: 1.345, f: 0.07, hang: both(0.5) }, { y: 1.42, f: 0.073, hang: both(0.9) },
      { y: 1.56, f: 0.082, hang: [arm] }, { y: 1.665, f: 0.087, hang: [arm] }, { y: 1.72, f: 0.066, hang: [arm] },
    ] as Slice[]).map((q) => ({ ...q, z })), 6, [bare, bare, bare, bare, sleeve], { top: 1.745, bottom: 1.02 });
    m.ball(0.008, REST.hand, z, 0.062, 0.088, 0.048, [fore], of(Slot.Skin), 6, 3);

    const thigh = s < 0 ? Bone.ThighL : Bone.ThighR, shin = thigh + 1, foot = thigh + 2, x = s * REST.hipZ;
    const calf = of(Slot.Shin), leg = of(Slot.Legs), knee = (pull: number): Hang => [shin, thigh, pull];
    m.tube(([
      { y: 0.085, f: 0.066, hang: [shin], lit: 0.8 }, { y: 0.33, f: 0.076, hang: [shin] }, { y: 0.51, f: 0.08, hang: knee(0.2) }, { y: 0.58, f: 0.086, k: 0.082, hang: knee(0.5) }, { y: 0.66, f: 0.09, hang: knee(0.85) },
      { y: 0.86, f: 0.108, hang: [thigh] }, { y: 1.0, f: 0.112, s: 0.104, hang: [thigh], lit: 0.8 },
    ] as Slice[]).map((q) => ({ ...q, z: x })), 6, [calf, calf, calf, calf, leg], { top: 1.08 });
    // a shoe lies along +x: each row goes from its outer edge over the top to the other one
    const shoe = ([fx, h, w, up]: number[]): Row => ({ hang: [foot], at: [0, 1, 2, 3, 4].map((i) => [fx, up + Math.sin((i / 4) * Math.PI) ** 0.8 * h, x + Math.cos((i / 4) * Math.PI) * w]) });
    m.loft([[-0.1, 0.08, 0.045, 0.005], [-0.035, 0.115, 0.055, 0], [0.085, 0.092, 0.063, 0], [0.18, 0.06, 0.056, 0.004]].map(shoe), of(Slot.Shoes), { ends: [[-0.118, 0.04, x], [0.235, 0.025, x]] });
  }
}

/** things that go with a person. They are built round the hand, or the ground under somebody who sits */
function props(m: SkinBuilder, female: boolean) {
  const prop: Hang = [Bone.Prop], bag = of(Slot.Extra, Piece.Bag, { small: true });
  m.tube([{ y: 0.84, f: 0.74, hang: prop, lit: 0.85 }, { y: 0.99, f: 0.42, hang: prop }], 9, of(Slot.Hat, Piece.Umbrella), { top: 1.07 });
  m.tube([{ y: -0.06, f: 0.018, hang: prop }, { y: 1.12, f: 0.016, hang: prop }], 3, own(0x2a2a2e, Piece.Umbrella, { small: true }));
  if (female) {
    m.block(0, 0.05, 0, 0.035, 0.17, 0.085, prop, own(0x16181d, Piece.Phone, { small: true, mat: Mat.Glass }));
    m.tube([{ y: -0.43, f: 0.15, s: 0.085, hang: prop, lit: 0.75 }, { y: -0.2, f: 0.175, s: 0.095, hang: prop }], 6, bag, { bottom: -0.44, top: -0.19, square: 0.7 });
    for (const x of [-0.07, 0.07]) m.quad([x - 0.012, -0.2, 0], [x + 0.012, -0.2, 0], [x * 0.3 + 0.012, 0.02, 0], [x * 0.3 - 0.012, 0.02, 0], prop, own(0x2b211c, Piece.Bag, { small: true }));
    return;
  }
  const wood = own(0x6b4226, Piece.Cane);
  m.tube([{ y: -0.94, f: 0.022, hang: prop }, { y: 0.02, f: 0.024, hang: prop }], 4, wood);
  m.block(0.03, 0.03, 0, 0.19, 0.045, 0.045, prop, wood);
  // a flattened box to sit on, and a cup for those who pass by
  m.quad([-0.42, 0.02, 0.45], [0.55, 0.02, 0.38], [0.5, 0.02, -0.46], [-0.46, 0.02, -0.4], prop, own(0xb08a5a, Piece.Seat, { small: true }));
  m.tube([{ y: 0.02, f: 0.06, x: 0.95, z: -0.12, hang: prop }, { y: 0.2, f: 0.082, x: 0.95, z: -0.12, hang: prop }, { y: 0.17, f: 0.06, x: 0.95, z: -0.12, hang: prop, lit: 0.3 }], 6, own(0xf4f1ea, Piece.Seat, { small: true }), { top: 0.16 });
}

export function buildPerson(female: boolean): Skin {
  const m = new SkinBuilder();
  trunk(m, female);
  limbs(m);
  head(m, female);
  face(m, female);
  hair(m, female);
  hats(m, female);
  if (female) womens(m);
  else mens(m);
  props(m, female);
  return m.build();
}
