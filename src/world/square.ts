/**
 * What lies and stands on the square: granite laid into the cobbles, flower beds, the market, a place for the guarded
 * cars, and the monument to the unknown driver. (The houses round it, the fountain and the plague column are in city.ts.)
 */
import { clamp, smoothstep, TAU } from '../core/math.ts';
import { Rng } from '../core/rng.ts';
import { buildVehicle, type VehicleType } from '../entities/models.ts';
import { Mat, STRIDE, type Look, type MeshBuilder, type P3 } from '../gfx/geometry.ts';
import { L, signCell, signUv } from '../gfx/textures.ts';
import type { Collision } from './collision.ts';
import type { Lamp, ParkSpot, Walk } from './city.ts';

/** what the square needs of the town's builder */
export interface SquareKit {
  /** built at the very end with everything that grows, neighbours one after another: that way a frame gets them in a few calls */
  late: (x: number, z: number, build: (m: MeshBuilder) => void) => void;
  tree: (x: number, z: number, s?: number, solid?: boolean) => void;
  bench: (x: number, z: number, yaw?: number) => void;
  lamp: (x: number, z: number, dx: number, dz: number, old?: boolean) => void;
  board: (x: number, y: number, z: number, w: number, h: number, text: string, bg: string, fg?: string) => void;
  containers: (x: number, z: number) => void;
  foot: (x0: number, z0: number, x1: number, z1: number, c: string) => void;
  col: Collision;
  parking: ParkSpot[];
  walks: Walk[];
  lamps: Lamp[];
  smoke: [number, number, number][];
}

type Pt = [x: number, z: number];

/** the fountain is the middle of it all, and the axis of the town hall runs through it */
const CX = 368, CZ = 387;
/** the beds round the fountain, and the drive round the beds */
const BED0 = 7.2, BED1 = 9.5, DRIVE0 = 10.2, DRIVE1 = 16.6;
/** the tree that comes for Christmas, the plague column, the pub's corner and the monument */
const TREE: Pt = [346, 403], COLUMN: Pt = [390, 405], PUB: Pt = [343.5, 379.2], DRIVER: Pt = [392.2, 379.2];
/** how far down the two rows of stalls are */
const STALLS = 367.1;
/** the tent of the one who sees into the future, somebody's living room, and two cabins nobody wants to be found in */
const TENT: Pt = [356.2, 409.4], HOME: Pt = [328, 339.4], LOO: Pt = [406.6, 421.9];
/** where the guarded cars begin and how wide a place each has: any closer than four metres and every other one stays empty, see parked() in traffic.ts */
const BAY = 388.3, BAYS = 4.02;

const plain = (col: number, mat: Mat = Mat.Plain): Look => ({ col, layer: L.WHITE, mat });
const wood = (col = 0xa8743f): Look => ({ col, layer: L.WOOD });
const stone = (col: number): Look => ({ col, layer: L.CONCRETE });
const leafy = (col: number): Look => ({ col, layer: L.LEAVES, mat: Mat.Foliage });
/** n places on a circle */
const round = (x: number, z: number, r: number, n: number, turn = 0): Pt[] =>
  Array.from({ length: n }, (_, i) => [x + Math.cos(turn + (i / n) * TAU) * r, z + Math.sin(turn + (i / n) * TAU) * r]);
const css = (c: number) => '#' + c.toString(16).padStart(6, '0');

// ---------- shapes, only as much of them as can be seen from above ----------
/** anything flat and convex, whichever way round its corners come */
const face = (m: MeshBuilder, pts: P3[], look: Look) => {
  const [a, b, c] = pts, p = (b[2] - a[2]) * (c[0] - a[0]) < (b[0] - a[0]) * (c[2] - a[2]) ? [...pts].reverse() : pts;
  for (let i = 1; i < p.length - 1; i++) m.tri(p[0], p[i], p[i + 1], look);
};
const tile = (m: MeshBuilder, x: number, y: number, z: number, w: number, d: number, look: Look) =>
  m.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], look);
/** a cone: an apple, a blossom, a flame. With no height a disc */
const nub = (m: MeshBuilder, x: number, y: number, z: number, r: number, h: number, look: Look, seg = 6) => {
  const at = (i: number): P3 => [x + Math.cos((i / seg) * TAU) * r, y, z + Math.sin((i / seg) * TAU) * r];
  for (let i = 0; i < seg; i++) m.tri([x, y + h, z], at(i + 1), at(i), look);
};
/** a head, a bauble: as round as it has to be for so small a thing */
const bead = (m: MeshBuilder, x: number, y: number, z: number, r: number, look: Look, h = r) => {
  m.cylinder(x, z, y - h * 0.45, y + h * 0.45, r * 0.88, r * 0.88, 6, look, false);
  nub(m, x, y + h * 0.45, z, r * 0.88, h * 0.5, look);
};
/** fir and flowers; `at` turns an angle and a distance from its middle (0..1) into a place */
const wreath = (m: MeshBuilder, at: (a: number, r: number) => P3, bloom: number) => {
  const n = 8, up = (p: P3, y: number): P3 => [p[0], p[1] + y, p[2]], fir = leafy(0x35602f);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 1) / n) * TAU;
    m.quad(at(b, 1), at(a, 1), up(at(a, 0.74), 0.12), up(at(b, 0.74), 0.12), fir);
    m.quad(up(at(b, 0.74), 0.12), up(at(a, 0.74), 0.12), at(a, 0.48), at(b, 0.48), fir);
    if (i % 2) continue;
    const p = (t: number): P3 => up(at(a + Math.cos(t) * 0.26, 0.74 + Math.sin(t) * 0.2), 0.16);
    for (let j = 0; j < 5; j++) m.tri(up(at(a, 0.74), 0.24), p((j / 5) * TAU), p(((j + 1) / 5) * TAU), plain(bloom));
  }
};
/** `at` turns a place in it into a place on something; it is two wide and two long, its tip towards the viewer */
const heart = (m: MeshBuilder, at: (right: number, down: number) => P3, c: number) => {
  const half = [[0, -0.45], [0.42, -0.9], [0.92, -0.62], [0.84, 0], [0, 1]];
  for (const s of [-1, 1]) for (let i = 1; i < half.length - 1; i++) face(m, [half[0], half[i], half[i + 1]].map(([a, b]) => at(a * s, b)), plain(c));
};
const carp = (m: MeshBuilder, x: number, y: number, z: number, s: number, c: number, turn: number) => {
  const a = Math.cos(turn), b = Math.sin(turn), at = (f: number, r: number, h: number): P3 => [x + (f * a - r * b) * s, y + h * s, z + (f * b + r * a) * s];
  const look = plain(c, Mat.Paint), ribs = [[-0.75, 0.1], [-0.35, 0.3], [0.2, 0.36], [0.7, 0.24], [0.95, 0.06]];
  for (let i = 0; i < 4; i++) for (const d of [-1, 1]) face(m, [at(ribs[i][0], 0, 0.28), at(ribs[i + 1][0], 0, 0.28 - i * 0.05), at(ribs[i + 1][0], ribs[i + 1][1] * d, 0), at(ribs[i][0], ribs[i][1] * d, 0)], look);
  for (const d of [-1, 1]) face(m, [at(-0.7, 0, 0.1), at(-1.15, 0.38 * d, 0.12), at(-0.95, 0, 0.1)], look);
  nub(m, ...at(0.68, 0.12, 0.2), 0.06 * s, 0.03, plain(0x14140f), 4);
};
/** a car from the street that will not drive any more: `at` puts a corner of it where it belongs, or nowhere at all, and `paint` may be another one for every panel */
const wreck = (m: MeshBuilder, type: VehicleType, paint: (x: number, y: number, z: number) => number, at: (x: number, y: number, z: number, wheel: boolean) => P3 | null, eye?: Look) => {
  const car = buildVehicle(type), f = new Float32Array(car.buffer, car.byteOffset, car.length / 4), n = STRIDE / 4;
  for (let v = 0; v < f.length; v += n * 3) {
    const [r, g, b, , layer, mat] = car.subarray(v * 4 + 24, v * 4 + 30), col = (r << 16) | (g << 8) | b, wheel = col === 0x17171b || col === 0xb9bec6;
    const [p, q, s] = [0, n, n * 2].map((o) => at(f[v + o], f[v + o + 1], f[v + o + 2], wheel));
    if (!p || !q || !s) continue;
    const mid = (i: number) => (f[v + i] + f[v + n + i] + f[v + n * 2 + i]) / 3;
    m.tri(p, q, s, mat === Mat.Paint ? { col: paint(mid(0), mid(1), mid(2)), layer, mat } : eye && mat === Mat.Headlight && f[v + 2] < 0 ? eye : { col, layer, mat });
  }
};

// ---------- hedges, and the flowers in them ----------
const HEDGE = 0.45, THICK = 0.42, TOP = leafy(0x6f9c4c), SIDE = leafy(0x426b30);
/** in winter the heather has to do */
const blooms = (christmas: boolean) => (christmas ? [0xa04a84, 0xe4e0ec, 0x7a4a9a] : [0xf0483a, 0xf8cc48, 0xf484b4]).map(leafy);
/** the heads of the flowers over the leaves: two or three to a metre */
const sprig = (m: MeshBuilder, x: number, y: number, z: number, look: Look) => nub(m, x, y, z, 0.27, 0.2, look, 5);

// ---------- paving ----------
/**
 * Flat stones laid over the cobbles: every layer has a height of its own, so that nothing ever lies in anything else.
 * The beds and the duck are here as well, because whoever sees them sees the stones round them: one call for all of it.
 */
export function paveSquare({ mb, col, foot }: Pick<SquareKit, 'col' | 'foot'> & { mb: (x: number, z: number) => MeshBuilder }, christmas: boolean) {
  const rng = new Rng(1715), BLOOM = blooms(christmas);
  const paint = (c: number): Look => ({ col: c, layer: L.PLASTER, mat: Mat.Ground });
  const granite: Look = { col: 0xfffaf0, layer: L.SIDEWALK, mat: Mat.Ground };
  const pale = paint(0xd9d4ca), dark = paint(0x4f4a48);

  /** any convex shape; `turn` is which way its stones lie */
  const slab = (pts: Pt[], y: number, look: Look, turn = 0) => {
    const n = pts.length, c = Math.cos(turn) / 2.4, s = Math.sin(turn) / 2.4;
    let area = 0, x = 0, z = 0;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % n];
      area += p[0] * q[1] - q[0] * p[1];
      x += p[0] / n;
      z += p[1] / n;
    });
    const p = area > 0 ? [...pts].reverse() : pts, m = mb(x, z);
    const at = (i: number): P3 => [p[i][0], y, p[i][1]], uv = (i: number): Pt => [p[i][0] * c + p[i][1] * s, p[i][0] * s - p[i][1] * c];
    for (let i = 1; i < n - 1; i++) m.tri(at(0), at(i), at(i + 1), look, [...uv(0), ...uv(i), ...uv(i + 1)]);
  };
  /** (cut like a cake: big triangles among small ones would tear the shadows of this into a dozen calls, see cutUp) */
  const disc = (x: number, z: number, r: number, y: number, look: Look, seg: number) => {
    const at = round(x, z, r, seg);
    at.forEach((p, i) => slab([[x, z], p, at[(i + 1) % seg]], y, look));
  };
  const band = (ax: number, az: number, bx: number, bz: number, w: number, y: number, look: Look) => {
    const a = Math.atan2(bz - az, bx - ax), nx = (-Math.sin(a) * w) / 2, nz = (Math.cos(a) * w) / 2;
    slab([[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]], y, look, a);
  };
  /** the stones of a ring follow it round */
  const ring = (x: number, z: number, r0: number, r1: number, y: number, look: Look, seg: number) => {
    const at = (r: number, i: number): P3 => [x + Math.cos((i / seg) * TAU) * r, y, z + Math.sin((i / seg) * TAU) * r], turns = Math.round((TAU * r1) / 2.4);
    for (let i = 0; i < seg; i++) {
      const mid = at(r1, i + 0.5);
      mb(mid[0], mid[2]).quad(at(r1, i + 1), at(r1, i), at(r0, i), at(r0, i + 1), look, ((i + 1) / seg) * turns, 0, (i / seg) * turns, (r1 - r0) / 2.4);
    }
  };
  // (light stones on a wider dark strip, so that they can be told from any cobbles)
  const EDGE = 0.23;
  const path = (ax: number, az: number, bx: number, bz: number, w: number, lift = 0) => {
    band(ax, az, bx, bz, w + EDGE * 2, 0.012 + lift, dark);
    band(ax, az, bx, bz, w, 0.018 + lift, granite);
  };
  const hoop = (x: number, z: number, r0: number, r1: number, seg: number) => {
    ring(x, z, r0 - EDGE, r1 + EDGE, 0.015, dark, seg);
    ring(x, z, r0, r1, 0.021, granite, seg);
  };

  // along the arcades, and under the trees by the street
  for (const x of [336.4, 399.6]) path(x, 348.5, x, 426.9, 2.8);
  path(335, 428, 401, 428, 2.8, 0.001);
  // from the fountain straight to the town hall, the street, the pub, the monument, the tree and the column
  const ray = (to: Pt, short: number, w: number) => {
    const d = Math.hypot(to[0] - CX, to[1] - CZ), x = (to[0] - CX) / d, z = (to[1] - CZ) / d, r = DRIVE1 + 0.5;
    path(CX + x * r, CZ + z * r, CX + x * (d - short), CZ + z * (d - short), w);
  };
  ray([CX, 347], 0, 3.2);
  ray([CX, 426.9], 0, 3.2);
  for (const to of [PUB, DRIVER]) ray(to, 4.6, 2.2);
  for (const to of [TREE, COLUMN]) ray(to, 4.6, 1.6);
  for (const at of [PUB, DRIVER, TREE, COLUMN]) hoop(...at, 4.4, 5, 20);
  // round the fountain
  ring(CX, CZ, 5.1, BED0 + 0.2, 0.021, granite, 28);
  hoop(CX, CZ, BED1 - 0.1, DRIVE0, 28);
  hoop(CX, CZ, DRIVE1, DRIVE1 + 1, 40);
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * TAU, c = Math.cos(a), s = Math.sin(a);
    band(CX + c * DRIVE0, CZ + s * DRIVE0, CX + c * DRIVE1, CZ + s * DRIVE1, 0.34, 0.009, pale);
  }

  // four beds round the fountain, and a gap as wide as a man towards every side
  for (let q = 0; q < 4; q++) {
    const n = 6, gap = (r: number) => Math.asin(0.8 / r);
    const at = (r: number, t: number, y = 0): P3 => {
      const a = (q * Math.PI) / 2 + gap(r) + t * (Math.PI / 2 - 2 * gap(r));
      return [CX + Math.cos(a) * r, y, CZ + Math.sin(a) * r];
    };
    const mid = at(8.35, 0.5), m = mb(mid[0], mid[2]);
    const a = BED0 + THICK, b = BED1 - THICK, h = HEDGE;
    for (let i = 0; i < n; i++) {
      const t = i / n, u = (i + 1) / n;
      m.quad(at(BED0, t), at(BED0, u), at(BED0, u, h), at(BED0, t, h), SIDE, 0, 0, 0.8, 0.3);
      m.quad(at(BED1, u), at(BED1, t), at(BED1, t, h), at(BED1, u, h), SIDE, 0, 0, 0.8, 0.3);
      for (const [r0, r1] of [[BED0, a], [b, BED1]]) m.quad(at(r1, u, h), at(r1, t, h), at(r0, t, h), at(r0, u, h), TOP, 0, 0, 0.8, 0.25);
      m.quad(at(b, u, 0.3), at(b, t, 0.3), at(a, t, 0.3), at(a, u, 0.3), SIDE, i, 0, i + 0.8, 0.6);
      [7.92, 8.78].forEach((r, j) => m.quad(at(r + 0.26, u, 0.38), at(r + 0.26, t, 0.38), at(r - 0.26, t, 0.38), at(r - 0.26, u, 0.38), BLOOM[j], i, j, i + 0.8, j + 0.25));
      for (const s of [0.25, 0.75]) {
        const [x, y, z] = at(8.35, (i + s) / n, 0.34);
        sprig(m, x, y, z, BLOOM[2]);
      }
    }
    // (its two ends, a touch higher)
    for (const t of [0, 1]) {
      const e = t ? 0.95 : 0.05, [r0, r1] = t ? [BED1, BED0] : [BED0, BED1];
      m.quad(at(r0, t), at(r1, t), at(r1, t, h), at(r0, t, h), SIDE, 0, 0, 1, 0.3);
      face(m, [at(BED0, t, h + 0.01), at(BED1, t, h + 0.01), at(BED1, e, h + 0.01), at(BED0, e, h + 0.01)], TOP);
    }
    foot(mid[0] - 2, mid[2] - 2, mid[0] + 2, mid[2] + 2, '#4f7a3a');
  }

  // what swims in the fountain
  {
    const x = CX + 2.7, z = CZ + 1.9, y = 0.95, yellow = plain(0xffd21c), m = mb(x, z);
    m.ball(x, y, z, 0.95, 0.5, 0.72, yellow, 9, 4);
    m.ball(x - 0.5, y + 0.72, z + 0.06, 0.46, 0.44, 0.44, yellow, 7, 4);
    m.box(x - 1.02, y + 0.6, z + 0.08, 0.42, 0.14, 0.5, 0.15, plain(0xf0641e));
    face(m, [[x + 0.7, y + 0.1, z + 0.35], [x + 1.35, y + 0.5, z], [x + 0.7, y + 0.1, z - 0.35]], yellow);
    // it does not want to be recognised
    m.box(x - 0.82, y + 0.86, z + 0.08, 0.16, 0.16, 0.78, 0.1, plain(0x15151a));
  }

  // frames for the guarded cars, for the taxis, and for the mayor
  const frame = (x0: number, z0: number, x1: number, z1: number, look: Look) => {
    for (const z of [z0, z1]) band(x0 - 0.07, z, x1 + 0.07, z, 0.14, 0.024, look);
    for (const x of [x0, x1]) band(x, z0, x, z1, 0.14, 0.025, look);
  };
  for (let i = 0; i <= 3; i++) band(BAY + i * BAYS, 356.4, BAY + i * BAYS, 361.4, 0.14, 0.025, paint(0xf0ede4));
  for (const z of [351.4, 357.2]) frame(338.9, z - 2.7, 341.3, z + 2.7, paint(0xf2c21a));
  frame(376.3, 355.6, 381.7, 358.4, paint(0xf2c21a));
  // the mayor has a place of his own, painted by himself
  const [u0, v0, u1, v1] = signUv(signCell('STAROSTA\nOSTATNÍ ODTAH', '#d9a90f', '#1d180c'));
  mb(379, 357).quad([376.9, 0.02, 357.95], [381.1, 0.02, 357.95], [381.1, 0.02, 356.05], [376.9, 0.02, 356.05], { mat: Mat.Sign }, u0, v0, u1, v1);

  const from = ([x, z]: Pt) => (...q: Pt[]): Pt[] => q.map(([a, b]) => [x + a, z + b]);

  // the raven out of the town's coat of arms, right at the mayor's door
  {
    const [x, z]: Pt = [CX, 355.6], p = from([x, z]), black = paint(0x232129), blue = paint(0x3f6f96), gold = paint(0xe0a92c);
    disc(x, z, 5.7, 0.024, dark, 26);
    disc(x, z, 5.45, 0.028, pale, 26);
    slab(p([-2.3, -1.6], [-0.9, -2.2], [0.9, -1.1], [2.1, 0.3], [1.1, 1.5], [-0.6, 1.5], [-1.9, 0.6], [-2.5, -0.5]), 0.033, black);
    slab(p([0.9, -1.1], [4.3, 1.5], [4, 2.2], [1.1, 1.5]), 0.034, black);
    slab(round(x - 2.1, z - 2, 1.05, 12), 0.035, black);
    slab(p([-3, -2.5], [-3, -1.5], [-4.6, -1.6]), 0.037, gold);
    slab(round(x - 2.35, z - 2.2, 0.2, 6), 0.037, pale);
    for (const [i, w] of [[0, 2.6], [1, 2], [2, 1.3]]) slab(p([-0.9 + i * 0.5, -0.6 + i * 0.75], [-0.9 + i * 0.5 + w, -0.1 + i * 0.75], [-0.8 + i * 0.5 + w, 0.1 + i * 0.75], [-0.9 + i * 0.5, -0.35 + i * 0.75]), 0.037, paint(0x5c5f78));
    for (const a of [-0.4, 0.7]) {
      band(x + a, z + 1.5, x + a - 0.2, z + 2.7, 0.2, 0.031, gold);
      band(x + a - 0.8, z + 2.75, x + a + 0.4, z + 2.75, 0.2, a < 0 ? 0.032 : 0.033, gold);
    }
    // the ford the town is called after
    for (const [dz, w] of [[3.4, 1.7], [4.2, 1.25]])
      for (let i = -2; i < 2; i++) band(x + i * w, z + dz + (i % 2 ? 0.16 : -0.16), x + (i + 1) * w, z + dz + (i % 2 ? -0.16 : 0.16), 0.3, i % 2 ? 0.031 : 0.032, blue);
  }
  // a beer mat in front of the pub
  {
    const p = from(PUB), [x, z] = PUB;
    disc(x, z, 4.17, 0.024, paint(0xa33024), 20);
    disc(x, z, 3.75, 0.028, paint(0xe6dcc4), 20);
    ring(x + 1.35, z + 0.8, 0.72, 1.12, 0.031, paint(0xb98a34), 12);
    slab(p([-1.6, -1.1], [1.1, -1.1], [0.9, 2.7], [-1.4, 2.7]), 0.033, paint(0xe59a18));
    for (const a of [-1.05, -0.25, 0.55]) band(x + a, z - 0.7, x + a * 0.88, z + 2.3, 0.2, 0.035, paint(0xffcf62));
    [[-1.3, -1.2, 0.7], [-0.25, -1.5, 0.9], [0.8, -1.2, 0.75], [-1.45, -0.5, 0.42]].forEach(([a, b, r], i) => slab(round(x + a, z + b, r, 10), 0.037 + i * 0.001, paint(0xfffdf4)));
  }
  // a star where the tree comes, and another one round the column
  for (const [x, z] of [TREE, COLUMN])
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU, at = (r: number, t: number): Pt => [x + Math.cos(t) * r, z + Math.sin(t) * r];
      slab([at(4, a), at(1.5, a + TAU / 16), [x, z]], 0.012, pale);
      slab([at(4, a), at(1.5, a - TAU / 16), [x, z]], 0.012, dark);
    }
  // what has fallen off the vegetable stall, and the wheels that have been over it since
  {
    const x = 353.3, z = STALLS + 3.5;
    [[-1.7, 0.4, 0.55, 0xc8321f], [-0.1, 0, 0.8, 0xe07a1e], [1.7, -0.5, 0.5, 0x6f9c3c], [0.9, 0.5, 0.3, 0xc8321f], [-0.9, -0.5, 0.28, 0x6a2f7a]].forEach(([dx, dz, r, c], i) =>
      slab(round(x + dx, z + dz, r, 9).map(([a, b]): Pt => [x + dx + (a - x - dx) * rng.range(0.75, 1.3), z + dz + (b - z - dz) * rng.range(0.6, 1)]), 0.026 + i * 0.001, paint(c)));
    for (const d of [-0.5, 0.95])
      for (let i = 0; i < 15; i++) band(x - 3.4 + i * 0.46, z + 0.75 + d - i * 0.11, x - 3.1 + i * 0.46, z + 0.68 + d - i * 0.11, 0.26, 0.033, paint(0x3a3431));
  }
  // somebody lay here in front of the tent. It was unexpected
  {
    const chalk = paint(0xf4f1ea), [x, z] = [TENT[0] - 5, TENT[1] + 2.6], c = Math.cos(0.6), s = Math.sin(0.6), at = ([a, b]: number[]): Pt => [x + a * c - b * s, z + a * s + b * c];
    const body = [
      [-0.12, -0.72], [-0.3, -0.7], [-0.62, -1.12], [-0.8, -1.02], [-0.44, -0.42], [-0.32, 0.05], [-0.62, 0.62], [-0.5, 1.2], [-0.28, 1.18], [-0.34, 0.62], [-0.05, 0.22], [0.22, 0.7],
      [0.5, 1.25], [0.72, 1.16], [0.48, 0.6], [0.34, 0.05], [0.4, -0.35], [0.78, 0.02], [1, 0.42], [1.15, 0.3], [0.92, -0.12], [0.46, -0.66], [0.12, -0.72],
    ].map(at);
    for (let i = 1; i < body.length; i++) band(...body[i - 1], ...body[i], 0.1, 0.026, chalk);
    ring(...at([0, -0.98]), 0.24, 0.34, 0.026, chalk, 10);
  }
  // what has run out of a cabin that did not stand firm
  slab(round(LOO[0] + 3.3, LOO[1] + 2.9, 1, 11).map(([x, z], i): Pt => [x + (i % 3) * 0.2, z - (i % 2) * 0.16]), 0.012, paint(0x6a4a22));
  // a carpet, and what has run out of a car that stands on bricks
  band(HOME[0] - 2.3, HOME[1], HOME[0] + 2.3, HOME[1], 2.9, 0.012, paint(0xd8b25a));
  band(HOME[0] - 2.1, HOME[1], HOME[0] + 2.1, HOME[1], 2.5, 0.016, paint(0x9a2f2c));
  slab(round(HOME[0], HOME[1], 0.8, 8), 0.02, paint(0xd8b25a));
  slab(round(407.6, 337.9, 0.8, 11).map(([x, z], i): Pt => [x + (i % 3) * 0.16, z - (i % 2) * 0.12]), 0.012, paint(0x2f2a28));
}

// ---------- and everything that stands on it ----------
export function furnishSquare(k: SquareKit, christmas: boolean) {
  const { late, col } = k, BLOOM = blooms(christmas);

  // ---------- green things ----------
  /** a clipped hedge round a rectangle, and the flowers in it in rows */
  const parterre = (x0: number, z0: number, x1: number, z1: number) => {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    late(cx, cz, (m) => {
      for (const z of [z0 + THICK / 2, z1 - THICK / 2]) m.box(cx, HEDGE / 2, z, x1 - x0, HEDGE, THICK, 0, TOP);
      for (const x of [x0 + THICK / 2, x1 - THICK / 2]) m.box(x, HEDGE / 2, cz, THICK, HEDGE, z1 - z0 - THICK * 2, 0, TOP);
      const a = x0 + THICK, b = x1 - THICK, n = 9, w = (b - a) / n;
      m.flat(a, z0 + THICK, b, z1 - THICK, 0.3, SIDE, 2.2);
      // three rows, the middle one in heaps
      [-0.78, 0.78].forEach((d, j) => m.flat(a + 0.15, cz + d - 0.28, b - 0.15, cz + d + 0.28, 0.38, BLOOM[j], 2));
      for (let i = 0; i < n; i++) {
        const x = a + w * (i + 0.5), at = (dx: number, dz: number): P3 => [x + dx, 0.4, cz + dz];
        face(m, [at(-w * 0.42, 0), at(0, 0.36), at(w * 0.42, 0), at(0, -0.36)], BLOOM[2]);
        sprig(m, x, 0.4, cz, BLOOM[2]);
        for (const [j, d] of [-0.78, 0.78].entries()) sprig(m, x + (j ? w / 4 : -w / 4), 0.37, cz + d, BLOOM[j]);
      }
    });
    k.foot(x0, z0, x1, z1, '#4f7a3a');
  };

  /** a kerb round the foot of a tree, no higher than a wheel can take */
  const rim = (x: number, z: number) => late(x, z, (m) => {
    const s = stone(0xd6cfc2), n = 10, at = (r: number, i: number, y = 0.14): P3 => [x + Math.cos((i / n) * TAU) * r, y, z + Math.sin((i / n) * TAU) * r];
    for (let i = 0; i < n; i++) {
      m.quad(at(1.3, i + 1, 0), at(1.3, i, 0), at(1.25, i), at(1.25, i + 1), s);
      m.quad(at(1.25, i + 1), at(1.25, i), at(0.95, i), at(0.95, i + 1), s);
    }
    nub(m, x, 0.1, z, 0.97, 0.1, SIDE, n);
  });

  // (the trees along the street stand where they always did, see square() in city.ts)
  for (const x of [342, 355, 381, 394, 407]) rim(x, 428);
  for (const x of [361.2, 374.8])
    for (const z of [406.9, 412.9]) {
      rim(x, z);
      k.tree(x, z, 0.78);
    }
  k.tree(327, 425.6, 0.9);
  // (a gap is either for people or for cars. One as wide as a car would let it in and not out again)
  for (const [x0, x1] of [[375.4, 386.8], [388, 399.4], ...(christmas ? [] : [[336.6, 348], [349.2, 360.6]])]) parterre(x0, 422.2, x1, 425.3);

  // somewhere to sit, somewhere to throw it, and some light on both
  const bin = (x: number, z: number) => late(x, z, (m) => {
    m.cylinder(x, z, 0, 0.9, 0.28, 0.33, 6, plain(0x2f5c3c), false);
    nub(m, x, 0.9, z, 0.33, -0.1, plain(0x1a1d1c));
  });
  const seat = (x: number, z: number, yaw: number) => late(x, z, () => k.bench(x, z, yaw));
  const light = (x: number, z: number) => late(x, z, () => k.lamp(x, z, 0, 1, true));
  for (const s of [-1, 1]) {
    seat(CX + s * 6.6, 409.9, (s * Math.PI) / 2);
    bin(CX + s * 5.5, 411.6);
    // (close to the arcades: between them and what stands further in there is always room for a car)
    for (const z of [389, 400]) seat(CX + s * 32.5, z, (s * Math.PI) / 2);
    bin(CX + s * 32.5, 390.7);
    for (const z of [391.7, 412]) light(CX + s * 32.5, z);
    light(CX + s * 6.1, 364.4);
    light(CX + s * 21.2, 347.2);
    light(CX + s * 6.8, 415.8);
  }

  /** a short post with a golden knob */
  const bollard = (x: number, z: number) => late(x, z, (m) => {
    m.cylinder(x, z, 0, 0.85, 0.16, 0.13, 4, { col: 0x3a3a40, layer: L.METAL }, false);
    nub(m, x, 0.85, z, 0.18, 0.15, plain(0xd9a93a), 4);
  });
  for (const s of [-1, 1]) {
    bollard(CX + s * 4.8, 363.4);
    // one between every two pillars of the arcades, or a small car would get in under them and never out again
    const x = CX + s * 33.6;
    for (let z = 348, free = z; z < 421; z += 0.05) {
      if (!col.solid(x, z, 0)) continue;
      // (the kebab is handed out through the second one on the right)
      const at = (free + z) / 2 - (s > 0 && free > 352 && free < 353 ? 0.5 : 0);
      if (z - free > 1.7) {
        bollard(x, at);
        col.circle(x, at, 0.16);
      }
      while (col.solid(x, z, 0)) z += 0.05;
      free = z;
    }
  }

  // two ravens keep the gate, as lions do elsewhere. One has been to a party, the other one has a visitor
  for (const s of [-1, 1]) {
    const x = CX + s * 10.2, z = 429.8;
    late(x, z, (m) => {
      const block = stone(0xd6cfc2), black = plain(0x2c2a33), wing = plain(0x45434f), gold = plain(0xe0a92c);
      m.box(x, 0.6, z, 2.1, 1.2, 2.3, 0, block);
      m.box(x, 1.27, z, 1.7, 0.14, 1.9, 0, block);
      m.ball(x, 2, z - 0.1, 0.68, 0.66, 1, black, 8, 4);
      bead(m, x, 2.75, z + 0.72, 0.56, black);
      face(m, [[x - 0.22, 2.8, z + 1.1], [x + 0.22, 2.8, z + 1.1], [x, 2.6, z + 1.95]], gold);
      for (const d of [-1, 1]) {
        face(m, [[x + d * 0.14, 2.68, z + 0.3], [x + d * 0.78, 2.12, z + 0.2], [x + d * 0.5, 1.9, z - 1.5], [x + d * 0.08, 2.1, z - 1.3]], wing);
        tile(m, x + d * 0.24, 3.04, z + 1, 0.13, 0.13, plain(0xfffaf0));
      }
      if (s < 0) {
        m.box(x, 3.1, z + 0.62, 0.86, 0.1, 0.86, 0.3, plain(0xe0561a));
        m.cylinder(x, z + 0.62, 3.12, 3.56, 0.34, 0.22, 7, plain(0xf0641e), false);
        m.cylinder(x, z + 0.62, 3.56, 3.86, 0.22, 0.14, 7, plain(0xfffaf0), false);
        nub(m, x, 3.86, z + 0.62, 0.14, 0.34, plain(0xf0641e), 7);
      } else {
        m.ball(x, 3.24, z + 0.6, 0.42, 0.26, 0.26, plain(0xa4afc0), 7, 4);
        bead(m, x + 0.36, 3.5, z + 0.66, 0.18, plain(0x56688a));
        face(m, [[x - 0.3, 3.3, z + 0.48], [x - 0.3, 3.3, z + 0.72], [x - 0.74, 3.22, z + 0.6]], plain(0x6c7890));
        for (const [dx, dz, r] of [[-0.2, 0.16, 0.2], [-0.06, -0.36, 0.26], [0.26, -0.66, 0.17]]) nub(m, x + dx, 2.72 - Math.abs(dz) * 0.3, z + dz, r, 0.04, plain(0xfffdf6), 7);
      }
    });
    col.circle(x, z, 1.35);
    k.foot(x - 1, z - 1, x + 1, z + 1, '#45434f');
  }

  // ---------- the market ----------
  /** how high a counter is, and how wide a stall */
  const DESK = 1.14, WIDE = 4.3;
  const bulb = (m: MeshBuilder, x: number, y: number, z: number) => tile(m, x, y, z, 0.17, 0.17, plain(0xffcf8a, Mat.Lamp));

  /** whoever sells it: cap, head, and two arms with their hands on the counter */
  const seller = (m: MeshBuilder, x: number, z: number, coat: number, cap: number) => {
    const skin = plain(0xe6ab8a);
    m.box(x, 1.5, z, 0.62, 0.66, 0.4, 0, plain(coat));
    for (const s of [-1, 1]) {
      m.box(x + s * 0.36, 1.32, z + 0.34, 0.17, 0.17, 0.62, s * 0.25, plain(coat));
      m.box(x + s * 0.26, 1.27, z + 0.72, 0.16, 0.13, 0.2, s * 0.25, skin);
    }
    bead(m, x, 2.02, z + 0.06, 0.24, skin);
    m.cylinder(x, z + 0.02, 2.1, 2.3, 0.26, 0.19, 6, plain(cap));
  };

  interface Stall {
    /** colours of the canvas; who has none brings a roof of his own */
    canvas?: [number, number];
    coat: number;
    cap: number;
    sign?: [text: string, bg: string, fg: string];
    /** how high it hangs */
    y?: number;
    /** what lies on the counter; x and z are its middle */
    goods: (m: MeshBuilder, x: number, z: number) => void;
    /** something big on the canvas: `at` takes metres to the right, 0 (the front edge) to 1 (the back one), and metres over it */
    crest?: (m: MeshBuilder, at: (right: number, up: number, lift?: number) => P3) => void;
  }
  /** open to the south, and the canvas covers only the back half: whoever looks down from above can see what is for sale */
  const stall = (x: number, z: number, o: Stall) => {
    const w = WIDE / 2, [a, b] = o.canvas ?? [0xb07a45, 0xb07a45];
    late(x, z, (m) => {
      m.box(x, DESK / 2, z + 0.95, WIDE - 0.1, DESK, 1.1, 0, wood());
      m.quad([x - w + 0.1, 0.25, z + 1.52], [x + w - 0.1, 0.25, z + 1.52], [x + w - 0.1, DESK, z + 1.52], [x - w + 0.1, DESK, z + 1.52], plain(a));
      const at = (right: number, up: number, lift = 0): P3 => [x + right, 2.72 + up * 0.62 + lift, z + 0.3 - up * 1.95 + lift * 0.3];
      if (o.canvas) {
        for (const s of [-1, 1]) m.box(x + s * (w - 0.08), 1.36, z + 0.24, 0.1, 2.72, 0.1, 0, wood(0x7a5232));
        for (let i = 0; i < 7; i++) {
          const l = -w + (i * WIDE) / 7, r = l + WIDE / 7, c = plain(i % 2 ? b : a), [x0, y, z0] = at(l, 0);
          m.quad(at(l, 0), at(r, 0), at(r, 1), at(l, 1), c);
          m.quad([x0, y - 0.3, z0], [x0 + WIDE / 7, y - 0.3, z0], [x0 + WIDE / 7, y, z0], [x0, y, z0], c);
        }
        for (let i = 0; i < 5; i++) bulb(m, x - 1.8 + i * 0.9, 2.38, z + 0.4);
      }
      o.crest?.(m, at);
      o.goods(m, x, z + 0.95);
      seller(m, x + 0.5, z + 0.12, o.coat, o.cap);
      if (o.sign) k.board(x, o.y ?? 3.45, z - 1.45, 5, 1.35, ...o.sign);
    });
    col.box(x - w, z - 1.7, x + w, z + 1.5);
    k.lamps.push({ x, z: z + 1.9, r: 5.6, c: [1, 0.74, 0.4], i: 1 });
    k.foot(x - 2, z - 1.7, x + 2, z + 1.3, css(a));
  };
  /** a flat disc on the canvas */
  const badge = (m: MeshBuilder, at: (right: number, up: number, lift?: number) => P3, dx: number, r: number, lift: number, c: number, seg: number) =>
    face(m, Array.from({ length: seg }, (_, i) => at(dx + Math.cos((i / seg) * TAU) * r, 0.5 - (Math.sin((i / seg) * TAU) * r) / 2.05, lift)), plain(c));

  stall(347.5, STALLS, {
    canvas: [0xc8342a, 0xf4f0e6], coat: 0xf2efe6, cap: 0xf7f5ee, sign: ['LANGOŠE\nOLEJ PO DĚDOVI', '#7a1f1f', '#ffe9b0'],
    goods: (m, x, z) => {
      // the pan, and what has come out of it so far
      m.cylinder(x - 1.35, z, DESK, DESK + 0.34, 0.5, 0.56, 9, plain(0x2b2c30), false);
      nub(m, x - 1.35, DESK + 0.3, z, 0.54, 0, plain(0x8a4f14), 9);
      nub(m, x - 1.45, DESK + 0.32, z + 0.1, 0.3, 0.04, plain(0xe0a040), 8);
      for (const [dx, dz] of [[-0.35, 0.2], [0.35, -0.12], [1.05, 0.2], [1.7, -0.15]]) {
        nub(m, x + dx, DESK + 0.03, z + dz, 0.36, 0.08, plain(0xdf9a3c), 8);
        nub(m, x + dx, DESK + 0.11, z + dz, 0.23, 0, plain(0xfffaf0), 7);
        m.box(x + dx, DESK + 0.11, z + dz, 0.34, 0.04, 0.07, dx * 3, plain(0xd8281c));
      }
    },
    crest: (m, at) => {
      badge(m, at, 0, 0.94, 0.05, 0xdf9a3c, 12);
      badge(m, at, 0, 0.68, 0.08, 0xfffaf0, 9);
      for (const d of [-0.36, 0.05, 0.42]) badge(m, at, d, 0.14, 0.11, 0xd8281c, 6);
    },
  });
  k.smoke.push([346.15, 1.7, STALLS + 0.95], [346.3, 1.8, STALLS + 0.8], [346.1, 1.6, STALLS + 1]);

  stall(353.1, STALLS, {
    canvas: [0x3f8a44, 0xf4f0e6], coat: 0x3d5f94, cap: 0x6b5138, sign: ['ZELENINA\nTROCHU PŘEJETÁ', '#23603a', '#fff4d6'],
    goods: (m, x, z) => [0xd8321f, 0x86b84a, 0xf07a1a, 0x6a2f7a].forEach((c, i) => {
      const cx = x - 1.53 + i * 1.02;
      m.box(cx, DESK + 0.1, z, 0.94, 0.2, 0.96, 0, wood(0xc99a5c));
      for (let j = 0; j < 6; j++) nub(m, cx - 0.28 + (j % 3) * 0.28, DESK + 0.18, z - 0.22 + Math.floor(j / 3) * 0.44, i === 1 ? 0.24 : 0.19, 0.24, plain(c));
    }),
    crest: (m, at) => {
      // a carrot nobody has run over yet
      face(m, [at(-1.5, 0.3, 0.06), at(0.75, 0.3, 0.06), at(0.75, 0.72, 0.06)], plain(0xf07a1a));
      for (const [a, b] of [[0.95, 1.5], [0.45, 1.6], [0.1, 1.45]]) face(m, [at(0.7, 0.45, 0.07), at(b, a - 0.1, 0.07), at(b - 0.1, a + 0.12, 0.07)], plain(0x8fd04e));
    },
  });
  stall(358.7, STALLS, {
    canvas: [0xe08a14, 0xfff0c8], coat: 0xf4f1e6, cap: 0xe8dcb0, sign: ['MED\nVČELY NIC NEVÍ', '#d99a12', '#20180a'],
    goods: (m, x, z) => {
      m.box(x, DESK + 0.1, z - 0.24, 4, 0.2, 0.46, 0, wood(0x8a5a2c));
      for (let i = 0; i < 12; i++) {
        const jx = x - 1.7 + (i % 6) * 0.68, jz = z + (i < 6 ? -0.24 : 0.26), y = DESK + (i < 6 ? 0.2 : 0);
        m.box(jx, y + 0.17, jz, 0.34, 0.34, 0.34, 0, plain(i % 4 === 3 ? 0xa85a14 : 0xffae1c, Mat.Paint));
        tile(m, jx, y + 0.36, jz, 0.27, 0.27, plain(0xf6f0dc));
      }
    },
    crest: (m, at) => {
      // one of those who know nothing
      const [x, y, z] = at(-0.05, 0.45, 0.4), black = plain(0x1c1814), glass = plain(0xe6f2f8);
      m.ball(x, y, z, 0.95, 0.44, 0.52, plain(0xffcc1e), 8, 4);
      for (const d of [-0.2, 0.3]) m.cylinder(x + d, z, y - 0.3, y + 0.43 - d * 0.1, 0.5, 0.12, 6, black, false);
      bead(m, x - 0.98, y + 0.04, z, 0.34, black);
      for (const s of [-1, 1]) for (const [f, r, l] of [[-0.3, 0.55, 0.2], [0.2, 0.4, 0.5]])
        face(m, [[0, 0.3], [-0.16, 0.6], [0, 1], [0.2, 1.05], [0.3, 0.7], [0.14, 0.35]].map(([a, b]): P3 => [x + f + a + b * l, y + 0.35, z + s * (b * (r + 0.45))]), glass);
    },
  });

  stall(377.3, STALLS, {
    coat: 0x5a6a3a, cap: 0x3f4a2a, sign: ['HUBY\nNĚKTERÉ JEDLÉ', '#8a1f16', '#fff4d6'], y: 3.95,
    goods: (m, x, z) => {
      const red = plain(0xd8281c), white = plain(0xfffaf0);
      for (let i = 0; i < 8; i++) {
        const mx = x - 1.65 + (i % 4) * 1.1 + (i > 3 ? 0.2 : -0.1), mz = z + (i > 3 ? 0.28 : -0.24), c = i % 4 === 2 ? plain(0x9a6234) : red;
        nub(m, mx, DESK + 0.12, mz, 0.27 + (i % 3) * 0.04, 0.26, c, 7);
        if (c === red) for (const [dx, dz] of [[0.1, 0.05], [-0.1, 0.1], [0, -0.13]]) tile(m, mx + dx, DESK + 0.31, mz + dz, 0.09, 0.09, white);
      }
    },
    // its parasol has grown by itself
    crest: (m) => {
      const x = 377.3, z = STALLS - 0.5, red = plain(0xd8281c), white = plain(0xfffaf0), seg = 12;
      m.cylinder(x, z, 0, 2.6, 0.5, 0.34, 7, plain(0xf3ead2), false);
      const at = (i: number, r: number, y: number): P3 => [x + Math.cos((i / seg) * TAU) * r, y, z + Math.sin((i / seg) * TAU) * r];
      const steps = [[2.05, 2.45], [1.65, 3.05], [0.9, 3.5], [0, 3.65]];
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < seg; i++) {
          const [[r0, y0], [r1, y1]] = [steps[j], steps[j + 1]];
          if (r1) m.quad(at(i + 1, r0, y0), at(i, r0, y0), at(i, r1, y1), at(i + 1, r1, y1), red);
          else m.tri(at(i, 0, y1), at(i + 1, r0, y0), at(i, r0, y0), red);
        }
      // (every spot lies on the slope it grew on)
      const high = (r: number) => {
        const j = r > 1.65 ? 0 : r > 0.9 ? 1 : 2, [[r0, y0], [r1, y1]] = [steps[j], steps[j + 1]];
        return y0 + ((y1 - y0) * (r0 - r)) / (r0 - r1);
      };
      for (const [a, r, big] of [[0, 0.1, 0.3], [1.3, 1, 0.24], [2.5, 0.85, 0.2], [3.6, 1.05, 0.26], [4.9, 0.95, 0.22], [0.5, 1.6, 0.2], [1.9, 1.62, 0.22], [3, 1.6, 0.2], [5.6, 1.6, 0.24]])
        face(m, Array.from({ length: 6 }, (_, i) => {
          const px = Math.cos(a) * r + Math.cos((i / 6) * TAU) * big, pz = Math.sin(a) * r + Math.sin((i / 6) * TAU) * big;
          return [x + px, high(Math.hypot(px, pz)) + 0.05, z + pz] as P3;
        }), white);
      for (let i = 0; i < 6; i++) bulb(m, ...at(1 + i * 0.8, 2.12, 2.35));
    },
  });

  /** a sock lying on something; `at` turns metres to the right of its heel and down from it into a place */
  const sock = (m: MeshBuilder, at: (right: number, down: number, lift: number) => P3, c: number, c2: number) => {
    const part = (x0: number, z0: number, x1: number, z1: number, lift: number, look: Look) => face(m, [at(x0, z0, lift), at(x1, z0, lift), at(x1, z1, lift), at(x0, z1, lift)], look);
    part(-0.2, -1, 0.2, 0.2, 0, plain(c));
    part(-0.2, 0.2, 0.75, 0.6, 0, plain(c));
    for (const [x0, z0, x1, z1] of [[-0.2, -1, 0.2, -0.78], [-0.2, -0.5, 0.2, -0.3], [0.5, 0.2, 0.75, 0.6]]) part(x0, z0, x1, z1, 0.015, plain(c2));
  };
  stall(382.9, STALLS, {
    canvas: [0x3f78b8, 0xf4f0e6], coat: 0xb0508c, cap: 0xd8d8d8, sign: ['PONOŽKY\nDRUHÁ SE NAJDE', '#1f4d7a', '#ffffff'],
    goods: (m, x, z) => {
      const cols = [0xd8321f, 0x2f9a5a, 0xf2bc1e, 0x6a7ac8, 0xf07a1a, 0xe86a9a, 0x1f8f95];
      cols.forEach((c, i) => {
        const sx = x - 1.8 + i * 0.58, turn = i % 2 ? 1 : -1;
        sock(m, (r, d, lift) => [sx + r * 0.52 * turn, DESK + 0.02 + (i % 2) * 0.03 + lift, z + d * 0.52 + 0.08], c, cols[(i + 3) % 7]);
      });
    },
    crest: (m, at) => sock(m, (r, d, lift) => at(r * 1.25 - 0.3, 0.42 - d * 0.55, 0.05 + lift), 0xd8321f, 0xfffaf0),
  });

  stall(388.5, STALLS, {
    canvas: [0x2b2d36, 0x4a4d5a], coat: 0x1d1d22, cap: 0x111114, sign: ['AUTORÁDIA\nMOŽNÁ I VAŠE', '#15161a', '#7dff6a'],
    goods: (m, x, z) => {
      for (let i = 0; i < 6; i++) {
        const rx = x - 1.6 + (i % 3) * 0.72, rz = z + (i > 2 ? 0.27 : -0.25);
        m.box(rx, DESK + 0.11, rz, 0.58, 0.22, 0.38, 0, plain(i % 2 ? 0x34363e : 0x1f2026));
        tile(m, rx, DESK + 0.23, rz, 0.34, 0.15, plain(i % 3 ? 0x3c9a34 : 0xc0601c, Mat.Bulb));
      }
      for (const [dx, dz] of [[0.75, 0.2], [1.3, -0.16], [1.8, 0.25]]) {
        nub(m, x + dx, DESK + 0.02, z + dz, 0.3, 0.07, plain(0xd3d8de, Mat.Glass), 9);
        nub(m, x + dx, DESK + 0.1, z + dz, 0.1, 0, plain(0x3a3d44));
      }
    },
    crest: (m, at) => {
      // the biggest one he has
      const [x, y, z] = at(0, 0.5, 0.32);
      m.box(x, y, z, 2.3, 0.62, 0.9, 0, plain(0x8d939c));
      for (const s of [-1, 1]) {
        nub(m, x + s * 0.72, y + 0.33, z, 0.36, 0, plain(0x1b1c20), 10);
        nub(m, x + s * 0.72, y + 0.34, z, 0.15, 0.05, plain(0xc9ced6), 7);
      }
      tile(m, x, y + 0.33, z - 0.11, 0.54, 0.26, plain(0x3c9a34, Mat.Bulb));
      for (const d of [-0.18, 0, 0.18]) tile(m, x + d, y + 0.33, z + 0.23, 0.12, 0.14, plain(0xf4f0e6));
      m.box(x + 0.9, y + 0.5, z - 0.5, 0.05, 1.5, 0.05, 0, plain(0xc9ced6));
    },
  });

  stall(379.4, 409.6, {
    canvas: [0xe86a9a, 0xf4f0e6], coat: 0x2f6a4a, cap: 0xe0c070, sign: ['KVĚTINY\nMRTVÝM NECHYBÍ', '#3a3b40', '#f6d7e4'],
    goods: (m, x, z) => [0xf0382a, 0xffd02c, 0xe8559a, 0xfffaf0, 0x9a5ad0, 0xff8c2a].forEach((c, i) => {
      const bx = x - 1.7 + i * 0.68, bz = z + (i % 2 ? 0.22 : -0.2);
      m.cylinder(bx, bz, DESK, DESK + 0.3, 0.17, 0.24, 6, plain(0x8a949c), false);
      nub(m, bx, DESK + 0.3, bz, 0.4, 0.22, plain(0x3f7a34));
      for (let j = 0; j < 5; j++) nub(m, bx + Math.cos(j * 1.257 + i) * 0.22, DESK + 0.4, bz + Math.sin(j * 1.257 + i) * 0.22, 0.14, 0.12, plain(c), 5);
    }),
    crest: (m, at) => wreath(m, (a, r) => at(Math.cos(a) * r * 0.86, 0.5 - (Math.sin(a) * r * 0.86) / 2.05, 0.08), 0xfffaf0),
  });

  // four more for Christmas, in place of two beds
  if (christmas) {
    const canvas: [number, number] = [0xb5281f, 0xf4f0e6], z = 422.1;
    stall(339.3, z, {
      canvas, coat: 0x7a1f1f, cap: 0xd8281c, sign: ['SVAŘÁK\nŘÍDÍ TCHYNĚ', '#5a1020', '#ffe9b0'],
      goods: (m, x, z) => {
        m.cylinder(x - 1.2, z, DESK, DESK + 0.6, 0.55, 0.6, 9, plain(0xc8783c, Mat.Paint), false);
        nub(m, x - 1.2, DESK + 0.52, z, 0.57, 0, plain(0x6a0f20), 9);
        for (let i = 0; i < 8; i++) {
          const cx = x - 0.25 + (i % 4) * 0.56, cz = z + (i < 4 ? -0.24 : 0.24);
          m.box(cx, DESK + 0.14, cz, 0.26, 0.28, 0.26, 0, plain(i % 3 ? 0xf4f0e6 : 0xd8281c));
          tile(m, cx, DESK + 0.29, cz, 0.19, 0.19, plain(0x6a0f20));
        }
      },
      crest: (m, at) => {
        // a mug, and what comes out of it
        face(m, [at(-0.6, 0.72, 0.06), at(0.5, 0.72, 0.06), at(0.42, 0.14, 0.06), at(-0.52, 0.14, 0.06)], plain(0xffd36a));
        face(m, [at(-0.5, 0.68, 0.08), at(0.4, 0.68, 0.08), at(0.39, 0.58, 0.08), at(-0.49, 0.58, 0.08)], plain(0x6a0f20));
        for (const [d, u] of [[0.5, 0.56], [0.72, 0.42], [0.5, 0.28]]) badge(m, (r, v, l) => at(r, v + u - 0.5, l), d, 0.13, 0.05, 0xffd36a, 6);
      },
    });
    k.smoke.push([338.1, 2, z + 0.95], [338.2, 2.1, z + 0.9]);
    stall(344.9, z, {
      canvas, coat: 0xf2efe6, cap: 0xf4f0e6,
      goods: (m, x, z) => {
        // gingerbread hearts
        for (let i = 0; i < 8; i++) {
          const hx = x - 1.65 + (i % 4) * 1.1, hz = z + (i < 4 ? -0.26 : 0.26);
          heart(m, (a, b) => [hx + a * 0.3, DESK + 0.03, hz + b * 0.3], 0x9a5a2a);
          heart(m, (a, b) => [hx + a * 0.2, DESK + 0.05, hz + b * 0.2], i % 3 ? 0xfffaf0 : 0xe8559a);
        }
      },
      crest: (m, at) => {
        heart(m, (a, b) => at(a * 0.95, 0.5 - b * 0.46, 0.06), 0x9a5a2a);
        heart(m, (a, b) => at(a * 0.74, 0.5 - b * 0.36, 0.08), 0xfffaf0);
        heart(m, (a, b) => at(a * 0.62, 0.5 - b * 0.3, 0.1), 0x9a5a2a);
      },
    });
    stall(350.5, z, {
      canvas, coat: 0x2f5a78, cap: 0x35455f,
      goods: (m, x, z) => {
        // carps: the one on the left is still alive
        m.box(x, DESK + 0.16, z, 3.9, 0.32, 1, 0, plain(0x3a78b8));
        tile(m, x, DESK + 0.34, z, 3.7, 0.84, { col: 0x7fd4ee, layer: L.WATER, mat: Mat.Water });
        [0xa88a3a, 0x8b9460, 0xa88a3a, 0x8b9460].forEach((c, i) => carp(m, x - 1.35 + i * 0.9, DESK + 0.36, z, 0.42, c, i ? 0.25 - i * 0.2 : -0.7));
      },
      crest: (m, at) => {
        const [x, y, z] = at(0, 0.5, 0.25);
        carp(m, x, y, z, 1.05, 0xc89a3a, 0.12);
      },
    });
    stall(356.1, z, {
      canvas, coat: 0x23603a, cap: 0x8a5a2c,
      goods: (m, x, z) => {
        // what hangs on a tree
        for (let i = 0; i < 12; i++) {
          const c = [0xd8281c, 0xf2bc1e, 0x2f78c8, 0x2f9a5a, 0xb0508c, 0xd3d8de][(i * 5) % 6];
          bead(m, x - 1.7 + (i % 6) * 0.68, DESK + 0.2, z + (i < 6 ? -0.26 : 0.26), 0.22, plain(c, Mat.Paint));
        }
      },
      crest: (m, at) => {
        const [x, y, z] = at(0, 0.5, 0.45);
        m.ball(x, y, z, 0.62, 0.62, 0.62, plain(0xd8281c, Mat.Paint), 8, 5);
        m.cylinder(x, z, y + 0.55, y + 0.76, 0.16, 0.14, 6, plain(0xf2bc1e));
      },
    });
  }

  // the one who sees into the future, in a tent of her own
  {
    const [x, z] = TENT, n = 12;
    late(x, z, (m) => {
      const at = (i: number, r: number, y: number): P3 => [x + Math.cos((i / n) * TAU) * r, y, z + Math.sin((i / n) * TAU) * r];
      for (let i = 0; i < n; i++) {
        const c = plain(i % 2 ? 0x6a3a9a : 0x46246e);
        m.quad(at(i + 1, 2.4, 0), at(i, 2.4, 0), at(i, 2.5, 2), at(i + 1, 2.5, 2), c);
        m.quad(at(i + 1, 2.75, 1.85), at(i, 2.75, 1.85), at(i, 0.9, 3.7), at(i + 1, 0.9, 3.7), c);
        m.tri([x, 5.2, z], at(i + 1, 0.9, 3.7), at(i, 0.9, 3.7), c);
      }
      const gold = plain(0xb0842a, Mat.Bulb);
      for (const [i, r, s] of [[1.5, 2.2, 1], [3.5, 1.5, 0.8], [5.5, 2.2, 0.9], [7.5, 1.6, 0.9], [9.5, 2.1, 0.8], [11.5, 1.5, 1], [0.5, 1.4, 0.6], [4.5, 2.3, 0.6]]) {
        const a = (i / n) * TAU, c = Math.cos(a), q = Math.sin(a);
        const p = (along: number, up: number, lift: number): P3 => [x + c * (r - up * 0.72) - q * along, 4.6 - r + up * 0.72 + lift, z + q * (r - up * 0.72) + c * along];
        for (const t of [1, -1]) face(m, [p(-0.3 * s, -0.17 * s * t, 0.05 + t * 0.01), p(0, 0.35 * s * t, 0.05 + t * 0.01), p(0.3 * s, -0.17 * s * t, 0.05 + t * 0.01)], gold);
      }
      bead(m, x, 5.3, z, 0.22, plain(0xffd84a));
      // the crystal ball has stayed outside. She has known for a week that nobody would steal it
      m.box(x + 1.7, 0.5, z + 3.1, 0.9, 1, 0.9, 0.4, plain(0x7a2f4a));
      m.ball(x + 1.7, 1.32, z + 3.1, 0.36, 0.36, 0.36, plain(0x5a3ab0, Mat.Bulb), 8, 4);
      k.board(x - 0.6, 0.55, z + 4.1, 4, 1.4, 'JASNOVIDKA\nZAVŘENO NEČEKANĚ', '#2b1646', '#ffe27a');
    });
    col.circle(x, z, 2.5);
    col.box(x - 2.6, z + 2.6, x + 2.2, z + 4.2);
    k.lamps.push({ x: x + 1.7, z: z + 3.5, r: 5, c: [0.72, 0.5, 1], i: 1.1 }, { x: x - 1, z: z + 4.4, r: 5, c: [1, 0.78, 0.45], i: 0.8 });
    k.foot(x - 2.2, z - 2.2, x + 2.2, z + 2.2, '#6a3a9a');
  }

  // ---------- to the unknown driver ----------
  {
    const [x, z] = DRIVER, top = 1.8;
    late(x, z, (m) => {
      m.box(x, 0.14, z + 0.3, 5.8, 0.28, 5.6, 0, stone(0xbdb6ae));
      m.box(x, 0.4, z - 0.6, 4.6, 0.26, 3.4, 0, stone(0xcfc8c0));
      m.box(x - 0.2, 1.1, z - 0.9, 3, 1.4, 2, 0, stone(0x9a928e));

      // it stands on its tail. The front of it has met something, and the roof what fell off that
      const pitch = 0.88, yaw = 0.45, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
      const stand = (a: number, y: number, b: number): P3 => {
        const f = (a + 1.5) * cp - y * sp;
        return [x - 0.75 + f * cy - b * sy, Math.max(top - 0.35, top + 0.12 + (a + 1.5) * sp + y * cp), z - 0.95 + f * sy + b * cy];
      };
      wreck(m, 'kuna', () => 0xd0402a, (a, y, b, wheel) => {
        // (one wheel has rolled away, see below)
        if (wheel && a > 0 && b > 0) return null;
        const nose = smoothstep(0.4, 1.9, a), lid = y > 1.3 ? 1 : 0;
        return stand(a - nose * (0.66 + 0.24 * Math.sin(b * 5 + y * 3)), y + nose * (0.28 * Math.sin(b * 3.7 + 0.6) + 0.06) - lid * 0.17 * (1 + Math.sin(a * 4 + b * 5)), b + nose * 0.17 * Math.sin(y * 9 + a * 4));
      }, plain(0xffe9b0, Mat.Lamp));
      // the bonnet is up, and under it burns the eternal flame
      const hood = [stand(0.72, 1, -0.74), stand(0.72, 1, 0.74), stand(0.5, 1.95, 0.66), stand(0.42, 1.9, -0.7)];
      m.quad(hood[0], hood[1], hood[2], hood[3], plain(0xb0321f, Mat.Paint));
      m.quad(hood[1], hood[0], hood[3], hood[2], plain(0x1d1b1c));
      const [ex, ey, ez] = stand(1.05, 0.85, 0);
      for (const [dx, dz, r, h, c] of [[0, 0, 0.5, 1.25, 0xb03a08], [0.22, 0.2, 0.3, 0.95, 0xc87a10], [-0.2, 0.12, 0.26, 0.75, 0xc87a10], [0.03, 0.12, 0.18, 0.6, 0xc8b45a]]) nub(m, ex + dx, ey, ez + dz, r, h, plain(c, Mat.Bulb), 5);

      // he was on the main road, as anybody can see
      const px = x + 2.45, pz = z - 2;
      m.box(px, 1.1, pz, 0.1, 2.2, 0.1, 0.3, plain(0x8d939c));
      for (const [r, lift, c] of [[0.7, 0, 0xfffaf0], [0.5, 0.03, 0xffc21a]]) m.quad([px, 2.1 + lift - r * 0.5, pz + r * 0.86], [px + r, 2.1 + lift, pz], [px, 2.1 + lift + r * 0.5, pz - r * 0.86], [px - r, 2.1 + lift, pz], plain(c));

      // wreaths, and the wheel for want of another one
      for (const [dx, dz, r, c] of [[-2.15, 2.35, 0.6, 0xf0382a], [0.6, 2.45, 0.55, 0xffd02c], [-2.35, 0, 0.5, 0xfffaf0]]) wreath(m, (a, d) => [x + dx + Math.cos(a) * d * r, 0.34, z + dz + Math.sin(a) * d * r], c);
      m.cylinder(x + 2.1, z + 2.35, 0.28, 0.54, 0.5, 0.48, 10, plain(0x1b1b1f));
      nub(m, x + 2.1, 0.56, z + 2.35, 0.28, 0, plain(0xb9bec6), 9);
      // candles in red glass
      for (const [dx, dz] of [[-1.25, 2.2], [-0.95, 2.7], [-2.6, 1.4], [-0.3, 2.3], [1.4, 2.7], [1.35, 2.15], [2.6, 1.3], [2.5, 0.2]]) {
        m.box(x + dx, 0.45, z + dz, 0.24, 0.36, 0.24, dx, plain(0xc8201a));
        tile(m, x + dx, 0.66, z + dz, 0.17, 0.17, plain(0xffb24a, Mat.Lamp));
      }
      // the guard of honour
      for (const s of [-1, 1]) {
        const cx = x + s * 3.35, cz = z + 2.8;
        m.box(cx, 0.04, cz, 0.62, 0.08, 0.62, 0, plain(0xe0561a));
        m.cylinder(cx, cz, 0.06, 0.4, 0.25, 0.16, 7, plain(0xf0641e), false);
        m.cylinder(cx, cz, 0.4, 0.62, 0.16, 0.1, 7, plain(0xfffaf0), false);
        nub(m, cx, 0.62, cz, 0.1, 0.26, plain(0xf0641e), 7);
      }
      // (the spaces make the letters smaller, otherwise what is over them gets lost in the frame)
      k.board(x - 0.1, 0.55, z + 1.85, 5, 1.5, '  NEZNÁMÉMU ŘIDIČI  \nMĚL PŘEDNOST', '#1b1b1f', '#ffd36a');
      const [sx, sy2, sz] = stand(1.2, 1, 0);
      k.smoke.push([sx, sy2 + 1, sz], [sx + 0.2, sy2 + 1.2, sz - 0.1]);
    });
    col.box(x - 2.9, z - 2.5, x + 2.9, z + 3.1);
    // (behind the sign, or nobody could read it)
    k.lamps.push({ x, z: z + 0.4, r: 8, c: [1, 0.62, 0.3], i: 1.25 }, { x: x + 1.5, z: z - 0.5, r: 6, c: [1, 0.42, 0.15], i: 0.9 });
    k.foot(x - 2.6, z - 2.2, x + 2.6, z + 2.6, '#5a5558');
  }

  // (the water is lit from below, and the raven from the door of the town hall)
  k.lamps.push({ x: CX, z: CZ, r: 10, c: [0.66, 0.9, 1], i: 0.9 }, { x: CX, z: 352.5, r: 9, c: [1, 0.82, 0.55], i: 0.8 });

  // ---------- the column and the place of the tree ----------
  {
    const [x, z] = COLUMN;
    late(x, z + 3, () => k.board(x, 0.7, z + 3.1, 4.2, 1.35, 'MOROVÝ SLOUP\nNA RÝMU NEPLATÍ', '#3f3226', '#ffe9b0'));
    col.box(x - 2.1, z + 2.5, x + 2.1, z + 3.2);
    k.lamps.push({ x, z: z - 0.5, r: 8, c: [1, 0.78, 0.48], i: 0.9 });
    k.foot(x - 2, z - 2, x + 2, z + 2, '#d8d0c2');
  }
  {
    const [x, z] = TREE;
    if (christmas) {
      k.foot(x - 3.5, z - 3.5, x + 3.5, z + 3.5, '#2f6a3a');
      // presents. Somebody has already looked into one of them
      [[-1.5, 4.4, 1, 0xd8281c, 0xf2bc1e], [-2.6, 3.8, 0.7, 0x2f78c8, 0xfffaf0], [1.7, 4.3, 1.1, 0x2f9a5a, 0xd8281c], [2.8, 3.6, 0.65, 0xf2bc1e, 0xb0508c], [0.1, 4.9, 0.8, 0xb0508c, 0xfffaf0]].forEach(([dx, dz, s, c, tape], i) => {
        const gx = x + dx, gz = z + dz, turn = i * 0.7;
        late(gx, gz, (m) => {
          m.box(gx, s * 0.4, gz, s, s * 0.8, s, turn, plain(c));
          if (i === 4) return nub(m, gx, s * 0.81, gz, s * 0.55, 0, plain(0x1b1614), 4);
          for (const t of [0, Math.PI / 2]) m.box(gx, s * 0.4, gz, s * 1.03, s * 0.83, s * 0.2, turn + t, plain(tape));
          for (const d of [-1, 1]) nub(m, gx + d * s * 0.16, s * 0.82, gz, s * 0.18, s * 0.16, plain(tape), 5);
        });
        col.circle(gx, gz, s * 0.55);
      });
    } else {
      late(x, z, (m) => {
        const clay: Look = { col: 0xc8643c, layer: L.PLASTER }, green = plain(0x5f9a48), rib = plain(0x4a8038);
        m.cylinder(x, z, 0, 0.95, 0.85, 1.1, 10, clay, false);
        m.cylinder(x, z, 0.95, 1.15, 1.22, 1.22, 10, clay);
        nub(m, x, 1.17, z, 1.05, 0, { col: 0x6a4a30, layer: L.DIRT }, 10);
        /** ribbed all the way up, and round at the top */
        const limb = (lx: number, lz: number, y0: number, y1: number, r: number) => {
          for (let i = 0; i < 8; i++) {
            const at = (j: number, y: number, k2 = 1): P3 => [lx + Math.cos((j / 8) * TAU) * r * k2, y, lz + Math.sin((j / 8) * TAU) * r * k2], look = i % 2 ? green : rib;
            m.quad(at(i + 1, y0), at(i, y0), at(i, y1), at(i + 1, y1), look);
            m.quad(at(i + 1, y1), at(i, y1), at(i, y1 + r * 0.6, 0.6), at(i + 1, y1 + r * 0.6, 0.6), look);
            m.tri([lx, y1 + r * 0.85, lz], at(i + 1, y1 + r * 0.6, 0.6), at(i, y1 + r * 0.6, 0.6), look);
          }
        };
        limb(x, z, 1.15, 3.3, 0.52);
        for (const [s, h] of [[-1, 1.9], [1, 2.4]]) {
          m.box(x + s * 0.8, h, z, 1, 0.42, 0.42, 0, green);
          limb(x + s * 1.25, z, h - 0.2, h + 0.8, 0.3);
        }
        // he got what was left of the decorations
        m.cylinder(x, z, 3.55, 3.75, 0.5, 0.46, 9, plain(0xfffaf0), false);
        m.cylinder(x, z, 3.7, 4.7, 0.42, 0.05, 9, plain(0xd8281c), false);
        bead(m, x, 4.75, z, 0.19, plain(0xfffaf0));
        for (const [dx, y, dz, c] of [[1.25, 3.5, 0, 0xffd23a], [-1.25, 2.98, 0, 0x3a8ad8], [0.36, 2.5, 0.5, 0xd8281c], [-0.4, 1.9, 0.48, 0xffd23a]]) bead(m, x + dx, y, z + dz, 0.19, plain(c, Mat.Paint));
        k.board(x, 0.5, z + 2.7, 5.4, 1.5, '  STROM MÁ DOVOLENOU  \nZASKAKUJE KAKTUS', '#1f5a32', '#ffffff');
      });
      col.circle(x, z, 1.25);
      col.box(x - 2.7, z + 1.9, x + 2.7, z + 2.8);
      k.lamps.push({ x, z: z + 1, r: 6, c: [1, 0.8, 0.5], i: 0.8 });
      k.foot(x - 1.2, z - 1.2, x + 1.2, z + 1.2, '#5f9a48');
    }
  }

  // ---------- cars: guarded ones on one side of the town hall, hired ones on the other ----------
  {
    (['jezevec', 'mravenec', 'traktor'] as const).forEach((type, i) => k.parking.push({ x: BAY + BAYS * (i + 0.5), z: 358.9, a: -Math.PI / 2, type }));
    late(395.4, 363, () => k.board(395.4, 0.55, 363.5, 6, 1.55, 'HLÍDANÉ PARKOVIŠTĚ\nHLÍDAČ NA OBĚDĚ', '#14468a', '#ffffff'));
    col.box(392.4, 362.5, 398.4, 363.6);
    for (const z of [351.4, 357.2]) k.parking.push({ x: 340.1, z, a: -Math.PI / 2, type: 'taxi' });
    late(337.2, 361, () => k.board(337.2, 0.55, 361.2, 3.8, 1.25, 'TAXI\nOKLIKA V CENĚ', '#ffd21f', '#111111'));
    col.box(335.3, 360.3, 339.1, 361.3);
  }

  // ---------- the two corners behind the houses ----------
  // this is where the car radios come from
  {
    const x = 408.4, z = 336.4, turn = 0.2, c = Math.cos(turn), s = Math.sin(turn);
    late(x, z, (m) => {
      // (no two panels of it have ever been on the same car)
      const panel = (a: number, y: number, b: number) => (y < 0.7 ? 0x6f9aa6 : a > 1.05 ? 0xa8602c : a < -1.45 ? 0xe4dfd2 : b > 0.5 ? 0x93a04a : 0x6f9aa6);
      wreck(m, 'jezevec', panel, (a, y, b, wheel) => (wheel ? null : [x + a * c - b * s, y + 0.36 - a * 0.05, z + a * s + b * c]));
      for (const a of [-1.45, 1.4]) for (const b of [-0.95, 0.95]) m.box(x + a * c - b * s, 0.33 - a * 0.05, z + a * s + b * c, 0.62, 0.66 - a * 0.1, 0.5, turn + a * b * 0.2, { col: 0xe0a68c, layer: L.BRICK });
    });
    col.box(x - 2.35, z - 1.3, x + 2.35, z + 1.3);
    k.foot(x - 2.2, z - 1, x + 2.2, z + 1, '#6f9aa6');
  }
  // and here somebody lives: the carpet is down already, see above
  {
    const [x, z] = HOME;
    late(x, z, (m) => {
      const plush = plain(0x3f7a6a), dark = plain(0x2f5c50);
      m.box(x, 0.3, z + 1.5, 2.5, 0.6, 1, 0, plush);
      m.box(x, 0.65, z + 1.88, 2.5, 1.1, 0.26, 0, dark);
      for (const s of [-1, 1]) m.box(x + s * 1.18, 0.5, z + 1.42, 0.26, 0.85, 1.05, 0, dark);
      m.box(x + 0.5, 0.68, z + 1.45, 0.62, 0.16, 0.5, 0.5, plain(0xe0a92c));
      // the news are on
      m.box(x, 0.3, z - 1.5, 1, 0.6, 0.6, 0, wood());
      m.box(x, 1, z - 1.5, 1.3, 0.85, 0.6, 0, plain(0x4a3a30));
      m.quad([x - 0.52, 0.68, z - 1.18], [x + 0.3, 0.68, z - 1.18], [x + 0.3, 1.32, z - 1.18], [x - 0.52, 1.32, z - 1.18], plain(0x3a6a9a, Mat.Bulb));
      for (const s of [-1, 1]) m.box(x + s * 0.3, 1.75, z - 1.5, 0.05, 0.8, 0.05, 0, plain(0xc9ced6, Mat.Thin));
      m.cylinder(x + 1.75, z - 1.3, 0, 1.75, 0.05, 0.05, 4, plain(0x3a3a40, Mat.Thin), false);
      m.cylinder(x + 1.75, z - 1.3, 1.65, 2.15, 0.46, 0.26, 8, plain(0xf0c890, Mat.Lamp));
    });
    late(x - 2, z - 4.6, () => k.containers(x - 3.4, z - 4.6));
    col.box(x - 1.3, z + 1, x + 1.3, z + 2.05);
    col.box(x - 0.65, z - 1.8, x + 0.65, z - 1.2);
    k.lamps.push({ x: x + 1.6, z: z - 1, r: 6, c: [1, 0.74, 0.42], i: 1 }, { x: x - 0.2, z: z - 0.4, r: 3, c: [0.5, 0.75, 1], i: 0.9 });
  }

  // (not here)
  {
    const [x, z] = LOO, blue = plain(0x2a66a8), door = plain(0x4a8ad0), roof = plain(0xe6eef2);
    late(x, z, (m) => {
      m.box(x, 1.2, z, 1.3, 2.4, 1.3, 0, blue);
      m.quad([x - 0.48, 0.1, z + 0.67], [x + 0.48, 0.1, z + 0.67], [x + 0.48, 2.15, z + 0.67], [x - 0.48, 2.15, z + 0.67], door);
      m.box(x, 2.45, z, 1.4, 0.14, 1.4, 0, roof);
      m.cylinder(x - 0.4, z - 0.4, 2.5, 3, 0.09, 0.09, 5, plain(0x8d98a0));
      // the other one lies on its back
      const turn = 1.15, c = Math.cos(turn), s = Math.sin(turn), lx = x + 2.9, lz = z + 1.1, at = (a: number, b: number): P3 => [lx + a * c - b * s, 1.32, lz + a * s + b * c];
      m.box(lx, 0.65, lz, 2.4, 1.3, 1.3, turn, blue);
      face(m, [at(-1.05, -0.48), at(1, -0.48), at(1, 0.48), at(-1.05, 0.48)], door);
      face(m, [at(0.3, -0.22), at(0.62, -0.22), at(0.62, 0.22), at(0.3, 0.22)].map(([a, b, d]): P3 => [a, b + 0.01, d]), plain(0xf4f1ea));
      m.box(lx - c * 1.26, 0.65, lz - s * 1.26, 0.14, 1.4, 1.4, turn, roof);
    });
    col.box(x - 0.7, z - 0.7, x + 0.7, z + 0.7);
    for (const d of [-0.65, 0, 0.65]) col.circle(x + 2.9 + Math.cos(1.15) * d, z + 1.1 + Math.sin(1.15) * d, 0.68);
    k.foot(x - 0.7, z - 0.7, x + 3.6, z + 2, '#2a66a8');
  }

  // ---------- where people walk ----------
  // round the fountain, round the left row of stalls, round the right one and the monument, and past everything in the south
  k.walks.push({ pts: round(CX, CZ, 6.35, 12, TAU / 24) });
  k.walks.push({ pts: [[343.4, 370.6], [362.65, 370.6], [362.65, 362], [343.4, 363.4]] });
  k.walks.push({ pts: [[373.35, 370.8], [386.4, 371], [387.6, 385.8], [397.2, 385.8], [397.2, 371.6], [391.5, 370.8], [391.5, 363.8], [373.35, 362.6]] });
  k.walks.push({ pts: [[363.8, 404.3], [372.2, 404.3], [384, 404.2], [386, 400.4], [396.6, 399.4], [395.6, 417.6], [350.5, 417.6], [339.4, 413.6], [339.4, 396.8], [352, 396.8], [353, 404]] });
  if (christmas) k.walks.push({ pts: [[336.3, 425], [359.6, 425], [359.6, 418.4], [336.3, 418.4]] });
}
