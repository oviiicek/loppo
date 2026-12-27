/** what a frame needs of the town: it is cut into small pieces, and a piece is drawn only where it can be seen or can throw a shadow */
import type { Mat4 } from '../core/math.ts';
import { Mat, STRIDE, type Vertices } from './geometry.ts';

/** how wide a piece may grow (m); whatever is longer than that by itself is a piece of its own */
const WIDE = 16;
/** ground this low and this big (m, m²) stays out of the shadows: nothing is under it, and it would only speckle the feet of sunlit walls */
const LOW = 0.05, BIG = 30;
/** the roof opens over the hero only above this height */
export const HEAD = 2.4;
/** how far the wind moves a leaf, see worldVS */
const SWAY_X = 0.22, SWAY_Z = 0.16;

/** what a piece can do besides being seen: throw a shadow, stand between the camera and the hero */
export const SHADES = 1, HIDES = 2;

export interface Pieces {
  /** vertices of piece i are from[i] .. from[i + 1] */
  from: Uint32Array;
  /** x0 y0 z0 x1 y1 z1 of the space each one really fills */
  box: Float32Array;
  can: Uint8Array;
}

/** (the order of the triangles must stay: where two surfaces touch, the one built later is on top) */
export function cutUp(u: Vertices): Pieces {
  const f = new Float32Array(u.buffer, u.byteOffset, u.length / 4);
  // next to the river even flat ground stands above something
  let dry = true;
  for (let o = 1; o < f.length; o += STRIDE / 4) if (f[o] < -0.1) { dry = false; break; }
  const from: number[] = [], box: number[] = [], can: number[] = [];
  // the piece being put together (in an array, because numbers shared with a closure are slow)
  const p = new Float64Array(6);
  let does = -1;
  const close = () => {
    if (does < 0) return;
    box.push(...p);
    can.push(does);
  };
  for (let t = 0; t < u.length; t += STRIDE * 3) {
    let o = t / 4;
    let ax = f[o], ay = f[o + 1], az = f[o + 2], bx = ax, by = ay, bz = az;
    for (let k = 0; k < 2; k++) {
      o += STRIDE / 4;
      const x = f[o], y = f[o + 1], z = f[o + 2];
      if (x < ax) ax = x;
      if (x > bx) bx = x;
      if (y < ay) ay = y;
      if (y > by) by = y;
      if (z < az) az = z;
      if (z > bz) bz = z;
    }
    const mat = u[t + 29];
    if (mat === Mat.Foliage) {
      ax -= SWAY_X; bx += SWAY_X;
      az -= SWAY_Z; bz += SWAY_Z;
    }
    const flat = dry && u[t + 13] === 127 && by <= LOW && (bx - ax) * (bz - az) >= BIG;
    const it = (flat ? 0 : SHADES) | (by > HEAD && mat !== Mat.Thin ? HIDES : 0);
    if (does >= 0 && (does & SHADES) === (it & SHADES)) {
      // both together, unless they would be too wide
      const x0 = Math.min(p[0], ax), x1 = Math.max(p[3], bx), z0 = Math.min(p[2], az), z1 = Math.max(p[5], bz);
      if ((x1 - x0 <= WIDE && z1 - z0 <= WIDE) || (x0 === p[0] && x1 === p[3] && z0 === p[2] && z1 === p[5])) {
        p[0] = x0; p[1] = Math.min(p[1], ay); p[2] = z0;
        p[3] = x1; p[4] = Math.max(p[4], by); p[5] = z1;
        does |= it;
        continue;
      }
    }
    close();
    from.push(t / STRIDE);
    p[0] = ax; p[1] = ay; p[2] = az; p[3] = bx; p[4] = by; p[5] = bz;
    does = it;
  }
  close();
  from.push(u.length / STRIDE);
  return { from: new Uint32Array(from), box: new Float32Array(box), can: new Uint8Array(can) };
}

/** half-spaces nx ny nz w, a point is inside when n·p + w >= 0 */
export type Planes = number[];

/** the sides of the pyramid the camera sees through a window on the display (-1..1), with a bit to spare */
export function pyramid(m: Mat4, x0 = -1, x1 = 1, y0 = -1, y1 = 1): Planes {
  const p: Planes = [];
  for (const [row, at, side] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) {
    const [x, y, z, w] = [0, 4, 8, 12].map((c) => side * (m[c + row] - at * m[c + 3]));
    const l = Math.hypot(x, y, z);
    p.push(x / l, y / l, z / l, w / l + 0.15);
  }
  return p;
}

/** the same pyramid stretched towards the sun: what reaches into this one can throw a shadow into the other, down to the floor */
export function sunward(p: Planes, sun: number[], floor: number, spare: number): Planes {
  const out: Planes = [];
  for (let i = 0; i < p.length; i += 4) {
    const slip = Math.max(0, -(p[i] * sun[0] + p[i + 1] * sun[1] + p[i + 2] * sun[2])) / sun[1];
    out.push(p[i], p[i + 1] + slip, p[i + 2], p[i + 3] - slip * floor + spare);
  }
  return out;
}

/** false only for a box that is all behind one of the planes */
export function reaches(p: Planes, b: Float32Array, o: number) {
  for (let i = 0; i < p.length; i += 4) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x * b[x > 0 ? o + 3 : o] + y * b[y > 0 ? o + 4 : o + 1] + z * b[z > 0 ? o + 5 : o + 2] + p[i + 3] < 0) return false;
  }
  return true;
}
