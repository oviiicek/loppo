/**
 * Soft shapes that hang on a skeleton. Unlike in MeshBuilder the corners are shared, so the light runs smoothly over
 * them and the phone works out each of them only once. A corner follows one bone, or two and bends between them.
 * Forward = +x, up = +y, right = +z.
 */
import { STRIDE, type Mat, type P3, type Vertices } from './geometry.ts';

export interface Skin {
  data: Vertices;
  /** three to a triangle, one piece after another: all of them, and behind them once more those that a shadow needs */
  index: Uint16Array<ArrayBuffer>;
  picture: Stretch;
  shadow: Stretch;
}
/** a part of the index: where it begins, how long it is up to the end of each piece, and how many different corners that makes */
export interface Stretch { from: number; until: number[]; corners: number[] }

/** what a shape is made of */
export interface Flesh {
  /** which of the person's own colours it takes (from 1 up), 0 for none; `col` goes over it */
  slot?: number;
  col?: number;
  mat?: Mat;
  /** something only some people have on (from 1 up), 0 for everybody. Nobody draws the ones behind the last one that somebody in the picture has on, so the rare ones come last */
  piece?: number;
  /** too small for anybody to miss it in a shadow */
  small?: boolean;
}

/** which bone a corner hangs on, which other one pulls at it, and how much (0..1) */
export type Hang = [bone: number, other?: number, pull?: number];

/** a row of corners across a shape. All rows of one shape have the same number of them */
export interface Row {
  at: P3[];
  hang: Hang | ((p: P3) => Hang);
  /** how light it is, 1 unless something keeps the sky off it */
  lit?: number;
}

/** a slice through something round and upright: its middle, how far it reaches forward, back and to the sides */
export interface Slice {
  y: number;
  f: number;
  k?: number;
  s?: number;
  x?: number;
  z?: number;
  hang: Hang | ((p: P3) => Hang);
  lit?: number;
}

const TAU = Math.PI * 2;

export class SkinBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private of: { flesh: Flesh; hang: Hang; lit: number }[] = [];
  private faces: [number, number, number][] = [];
  /** corners on one spot, each in another colour: the light must not see the seam */
  private twins: [number, number][] = [];

  private corner(p: P3, flesh: Flesh, hang: Row['hang'], lit = 1): number {
    this.pos.push(...p);
    this.nor.push(0, 0, 0);
    return this.of.push({ flesh, hang: typeof hang === 'function' ? hang(p) : hang, lit }) - 1;
  }

  /** counter-clockwise seen from outside */
  private tri(a: number, b: number, c: number) {
    const p = this.pos, n = this.nor, [i, j, k] = [a * 3, b * 3, c * 3];
    const ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2];
    const vx = p[k] - p[i], vy = p[k + 1] - p[i + 1], vz = p[k + 2] - p[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.hypot(nx, ny, nz) < 1e-9) return;
    for (const o of [i, j, k]) {
      n[o] += nx;
      n[o + 1] += ny;
      n[o + 2] += nz;
    }
    this.faces.push([a, b, c]);
  }

  /**
   * A skin over rows of corners. Seen along the way from the first row to the last one each row runs clockwise, and it
   * closes on itself unless it is `open`. `flesh` may be another one between every two rows. `ends` are the tips that
   * close it at the first and at the last row.
   */
  loft(rows: Row[], flesh: Flesh | Flesh[], { open = false, ends = [null, null] as [P3 | null, P3 | null] } = {}) {
    const of = (j: number) => (Array.isArray(flesh) ? flesh[Math.max(0, Math.min(flesh.length - 1, j))] : flesh);
    const row = (j: number, f: Flesh) => rows[j].at.map((p) => this.corner(p, f, rows[j].hang, rows[j].lit));
    const n = rows[0].at.length, last = rows.length - 1;
    let low = row(0, of(0));
    const tip = (j: number, ids: number[], p: P3, up: boolean) => {
      const t = this.corner(p, of(j), rows[j].hang, rows[j].lit);
      for (let i = 0; i < (open ? n - 1 : n); i++) {
        const a = ids[i], b = ids[(i + 1) % n];
        if (up) this.tri(b, a, t);
        else this.tri(a, b, t);
      }
    };
    if (ends[0]) tip(0, low, ends[0], false);
    for (let j = 0; j < last; j++) {
      const f = of(j), high = row(j + 1, f);
      for (let i = 0; i < (open ? n - 1 : n); i++) {
        const k = (i + 1) % n;
        this.tri(low[k], low[i], high[i]);
        this.tri(low[k], high[i], high[k]);
      }
      low = high;
      if (j + 1 < last && of(j + 1) !== f) {
        low = row(j + 1, of(j + 1));
        high.forEach((h, i) => this.twins.push([h, low[i]]));
      }
    }
    if (ends[1]) tip(last, low, ends[1], true);
  }

  /** something round and upright out of slices from the lowest to the highest one. `square`: 1 is round, less has corners; `turn` in parts of a side */
  tube(slices: Slice[], sides: number, flesh: Flesh | Flesh[], { bottom, top, square = 1, turn = 0.5, from = 0, to = 1 }: { bottom?: number; top?: number; square?: number; turn?: number; from?: number; to?: number } = {}) {
    const open = to - from < 1;
    const rows = slices.map(({ y, f, k = f, s = f, x = 0, z = 0, hang, lit }): Row => ({
      hang, lit,
      at: Array.from({ length: open ? sides + 1 : sides }, (_, i) => {
        const a = (from + ((i + (open ? 0 : turn)) / sides) * (to - from)) * TAU, c = Math.cos(a), q = Math.sin(a);
        const bend = (v: number) => Math.sign(v) * Math.abs(v) ** square;
        return [x + bend(c) * (c > 0 ? f : k), y, z + bend(q) * s];
      }),
    }));
    const [a, b] = [slices[0], slices[slices.length - 1]];
    this.loft(rows, flesh, { open, ends: [bottom === undefined ? null : [a.x ?? 0, bottom, a.z ?? 0], top === undefined ? null : [b.x ?? 0, top, b.z ?? 0]] });
  }

  ball(x: number, y: number, z: number, f: number, h: number, s: number, hang: Hang, flesh: Flesh, sides = 6, rings = 4) {
    const slices = Array.from({ length: rings - 1 }, (_, j): Slice => {
      const a = ((j + 1) / rings) * Math.PI;
      return { x, z, y: y - Math.cos(a) * h, f: Math.sin(a) * f, s: Math.sin(a) * s, hang };
    });
    this.tube(slices, sides, flesh, { bottom: y - h, top: y + h });
  }

  /** flat, a bottom-left, b bottom-right, c top-right and d top-left as seen from the front */
  quad(a: P3, b: P3, c: P3, d: P3, hang: Row['hang'], flesh: Flesh, lit = 1) {
    const [i, j, k, l] = [a, b, c, d].map((p) => this.corner(p, flesh, hang, lit));
    this.tri(i, j, k);
    this.tri(i, k, l);
  }

  /** a box with its edges rubbed off */
  block(x: number, y: number, z: number, f: number, h: number, s: number, hang: Hang, flesh: Flesh) {
    const at = (v: number): P3[] => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([p, q]) => [x + (p * f) / 2, v, z + (q * s) / 2]);
    this.loft([{ at: at(y - h / 2), hang }, { at: at(y + h / 2), hang }], flesh, { ends: [[x, y - h / 2, z], [x, y + h / 2, z]] });
  }

  build(): Skin {
    const n = this.nor;
    for (const [a, b] of this.twins) for (let i = 0; i < 3; i++) n[a * 3 + i] = n[b * 3 + i] = n[a * 3 + i] + n[b * 3 + i];
    const count = this.of.length, buf = new ArrayBuffer(count * STRIDE);
    const f = new Float32Array(buf), u = new Uint8Array(buf), s = new Int8Array(buf);
    this.of.forEach(({ flesh, hang: [bone, other = bone, pull = 0], lit }, i) => {
      const o = i * STRIDE, col = flesh.col ?? 0xffffff, l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) {
        f[(o >> 2) + k] = this.pos[i * 3 + k];
        s[o + 12 + k] = Math.round((n[i * 3 + k] / l) * 127);
        u[o + 24 + k] = Math.round(((col >> (16 - k * 8)) & 255) * lit);
      }
      // (see PERSON in worldVS)
      s[o + 15] = Math.round(pull * 127);
      f[(o >> 2) + 4] = flesh.piece ?? 0;
      f[(o >> 2) + 5] = flesh.slot ?? 0;
      u[o + 27] = 255;
      u[o + 29] = flesh.mat ?? 0;
      u[o + 30] = bone;
      u[o + 31] = other;
    });
    const index: number[] = [], last = Math.max(...this.of.map(({ flesh }) => flesh.piece ?? 0));
    const stretch = (small: boolean): Stretch => {
      const from = index.length, until: number[] = [], corners: number[] = [], seen = new Set<number>();
      for (let piece = 0; piece <= last; piece++) {
        for (const face of this.faces) {
          const { flesh } = this.of[face[0]];
          if ((flesh.piece ?? 0) !== piece || (flesh.small && !small)) continue;
          index.push(...face);
          face.forEach((c) => seen.add(c));
        }
        until.push(index.length - from);
        corners.push(seen.size);
      }
      return { from, until, corners };
    };
    const picture = stretch(true), shadow = stretch(false);
    return { data: new Uint8Array(buf), index: new Uint16Array(index), picture, shadow };
  }
}
