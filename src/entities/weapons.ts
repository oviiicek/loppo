/** things to hold, lying grip at the origin and pointing along +x */
import { MeshBuilder, type Look, type P3, type Vertices } from '../gfx/geometry.ts';
import { L } from '../gfx/textures.ts';

export type WeaponId = 'fists' | 'carp' | 'shovel' | 'paint' | 'pistol' | 'smg' | 'shotgun' | 'molotov' | 'rocket';

export const HELD: WeaponId[] = ['carp', 'shovel', 'paint', 'pistol', 'smg', 'shotgun', 'molotov', 'rocket'];

/** in the hand the small ones are drawn oversized, or nobody can tell what he is holding */
const OVERSIZED: Partial<Record<WeaponId, number>> = { carp: 1.5, pistol: 1.3, paint: 1.1, smg: 1.1, molotov: 1.2, rocket: 0.95 };
export const inHand = (id: WeaponId) => 1.45 * (OVERSIZED[id] ?? 1);
/** how far in front of the palm the barrel ends, as long as it is in the hand */
export const muzzle = (id: WeaponId) => inHand(id) * ({ pistol: 0.37, paint: 0.63, smg: 0.62, shotgun: 0.94, rocket: 0.9 } as Partial<Record<WeaponId, number>>)[id]! || 0;

const c = (col: number): Look => ({ col, layer: L.WHITE });

/**
 * Something round that the light runs smoothly over, laid along +x or standing up. Every row is a slice through it:
 * where, how far it reaches up (or forward), how far to the sides and how much higher its middle is. `col` colours it
 * by the slice and by how far round it is, from 0 on top to 1 underneath
 */
function spindle(m: MeshBuilder, [ox, oy, oz]: P3, s: number, rows: [at: number, up: number, side: number, lift?: number][], col: (row: number, round: number) => number, { sides = 8, upright = false } = {}) {
  const at = (j: number, i: number): P3 => {
    const [x, up, side, lift = 0] = rows[j], a = (i / sides) * Math.PI * 2, h = Math.cos(a) * up + lift, r = Math.sin(a) * side;
    return upright ? [ox + h * s, oy + x * s, oz + r * s] : [ox + x * s, oy + h * s, oz + r * s];
  };
  const normal = (j: number, i: number): P3 => {
    const p = at(Math.min(rows.length - 1, j + 1), i), q = at(Math.max(0, j - 1), i), u = at(j, i + 0.5), v = at(j, i - 0.5);
    const a = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], b = [u[0] - v[0], u[1] - v[1], u[2] - v[2]], f = upright ? 1 : -1;
    const n: P3 = [(a[1] * b[2] - a[2] * b[1]) * f, (a[2] * b[0] - a[0] * b[2]) * f, (a[0] * b[1] - a[1] * b[0]) * f], l = Math.hypot(...n) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  for (let j = 0; j + 1 < rows.length; j++)
    for (let i = 0; i < sides; i++) {
      const look = c(col(j, Math.abs(((i + 0.5) / sides) * 2 - 1))), quad: [number, number][] = [[j, i], [j + 1, i], [j + 1, i + 1], [j, i], [j + 1, i + 1], [j, i + 1]];
      for (const [q, k] of upright ? quad : quad.reverse()) m.vertex(...at(q, k), ...normal(q, k), 0, 0, look);
    }
}

export function addWeapon(m: MeshBuilder, id: WeaponId, ox: number, oy: number, oz: number, s: number) {
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, col: number) =>
    m.box(ox + x * s, oy + y * s, oz + z * s, sx * s, sy * s, sz * s, 0, c(col), true);
  const round = (rows: [number, number, number, number?][], col: number | ((row: number, round: number) => number), o = {}, z = 0) => spindle(m, [ox, oy, oz + z * s], s, rows, typeof col === 'number' ? () => col : col, o);
  const WOOD = 0x8a5428, STEEL = 0x565963, DARK = 0x26272d;
  switch (id) {
    case 'pistol':
      box(0.14, 0.095, 0, 0.42, 0.07, 0.07, STEEL);
      box(0.11, 0.035, 0, 0.34, 0.055, 0.06, DARK);
      box(-0.005, -0.06, 0, 0.1, 0.17, 0.065, 0x6b4128);
      box(0.115, -0.015, 0, 0.1, 0.02, 0.03, DARK);
      box(0.325, 0.14, 0, 0.03, 0.025, 0.02, DARK);
      break;
    case 'smg':
      box(0.16, 0.065, 0, 0.46, 0.11, 0.085, 0x34363d);
      box(0.2, 0.13, 0, 0.3, 0.025, 0.05, STEEL);
      round([[0.38, 0.03, 0.03, 0.065], [0.6, 0.03, 0.03, 0.065], [0.6, 0.001, 0.001, 0.065]], 0x1a1b20, { sides: 6 });
      box(0.24, -0.1, 0, 0.085, 0.24, 0.055, STEEL);
      box(-0.01, -0.06, 0, 0.08, 0.16, 0.06, DARK);
      box(-0.17, 0.085, 0, 0.22, 0.03, 0.03, STEEL);
      box(-0.28, 0.045, 0, 0.03, 0.15, 0.05, STEEL);
      break;
    case 'shotgun':
      for (const z of [-0.034, 0.034]) round([[0.14, 0.033, 0.033, 0.09], [0.93, 0.031, 0.031, 0.09], [0.94, 0.02, 0.02, 0.09], [0.9, 0.001, 0.001, 0.09]], (j) => (j > 1 ? 0x0c0c0f : z < 0 ? 0x4a4c54 : 0x555862), { sides: 6 }, z);
      box(0.4, 0.035, 0, 0.3, 0.06, 0.13, WOOD);
      box(0.06, 0.06, 0, 0.22, 0.12, 0.09, 0x6b6d75);
      round([[-0.36, 0.085, 0.04, -0.045], [-0.33, 0.088, 0.045, -0.04], [-0.12, 0.05, 0.04, 0.03], [0, 0.045, 0.035, 0.045]], 0x7a4822, { sides: 6 });
      break;
    case 'rocket':
      // a launcher stuffed with a New Year's rocket
      round([[-0.24, 0.13, 0.13, 0.12], [-0.13, 0.13, 0.13, 0.12], [-0.12, 0.105, 0.105, 0.12], [0.6, 0.105, 0.105, 0.12], [0.61, 0.135, 0.135, 0.12], [0.71, 0.135, 0.135, 0.12], [0.71, 0.08, 0.08, 0.12]], (j) => (j === 2 ? 0x3f7a3c : j === 5 ? 0x101410 : 0x2a5228));
      round([[-0.24, 0.001, 0.001, 0.12], [-0.24, 0.13, 0.13, 0.12]], 0x141a14);
      round([[0.66, 0.072, 0.072, 0.12], [0.84, 0.072, 0.072, 0.12], [0.84, 0.1, 0.1, 0.12], [0.99, 0.001, 0.001, 0.12]], (j) => (j ? 0xffd23a : 0xd8322a));
      box(0.0, -0.06, 0, 0.08, 0.17, 0.06, DARK);
      box(0.3, -0.03, 0, 0.07, 0.12, 0.06, DARK);
      break;
    case 'molotov':
      round([[-0.09, 0.001, 0.001], [-0.09, 0.08, 0.08], [0.15, 0.085, 0.085], [0.21, 0.05, 0.05], [0.24, 0.03, 0.03], [0.33, 0.032, 0.032]], (j) => (j === 1 ? 0x7a8f2c : 0x94aa3c), { upright: true });
      round([[-0.03, 0.088, 0.088], [0.11, 0.09, 0.09]], 0xf3ead0, { upright: true });
      box(0.01, 0.37, 0.01, 0.05, 0.1, 0.05, 0xf4f4ee);
      break;
    case 'shovel':
      round([[-0.15, 0.03, 0.03], [0.92, 0.032, 0.032]], 0xa87544, { sides: 6 });
      box(-0.17, 0, 0, 0.05, 0.05, 0.2, 0x7a4f2a);
      box(1.06, 0.01, 0, 0.32, 0.03, 0.3, 0x9aa0aa);
      box(1.25, 0.01, 0, 0.1, 0.025, 0.2, 0xb4bac4);
      box(0.94, 0.02, 0, 0.14, 0.06, 0.07, 0x6f757f);
      break;
    case 'carp':
      // held by the tail
      round([[-0.02, 0.05, 0.02], [0.05, 0.055, 0.03], [0.2, 0.125, 0.075], [0.36, 0.14, 0.088], [0.48, 0.105, 0.078], [0.56, 0.05, 0.05, -0.012], [0.585, 0.02, 0.025, -0.015]], (j, d) => (j > 4 ? 0xc98a76 : d < 0.34 ? 0x56602f : d < 0.7 ? 0x9c8f45 : 0xe4dab0), { sides: 10 });
      for (const up of [1, -1]) box(-0.09, up * 0.065, 0, 0.13, 0.085, 0.022, 0x7c5533);
      box(0.27, 0.155, 0, 0.2, 0.075, 0.02, 0x5c4f2b);
      box(0.2, -0.13, 0, 0.09, 0.05, 0.02, 0xb06a3a);
      for (const z of [-1, 1]) {
        box(0.485, 0.03, z * 0.072, 0.05, 0.05, 0.016, 0xf6f2e2);
        box(0.49, 0.03, z * 0.081, 0.026, 0.026, 0.012, 0x14140f);
      }
      break;
    case 'paint':
      box(0.18, 0.05, 0, 0.4, 0.09, 0.08, 0x3b3c48);
      round([[0.36, 0.028, 0.028, 0.06], [0.63, 0.028, 0.028, 0.06], [0.63, 0.001, 0.001, 0.06]], 0x24242c, { sides: 6 });
      round([[0.02, 0.001, 0.001, 0.19], [0.06, 0.075, 0.08, 0.19], [0.14, 0.095, 0.1, 0.19], [0.22, 0.075, 0.08, 0.19], [0.26, 0.001, 0.001, 0.19]], 0xff8c1e);
      box(0.0, -0.06, 0, 0.08, 0.16, 0.06, 0x202028);
      box(-0.12, 0.05, 0, 0.18, 0.05, 0.05, 0x9aa0ac);
      break;
    case 'fists':
      break;
  }
}

/** things that lie about but are never held: a kebab and a vest */
export function buildLoot(id: 'vest' | 'kebab', s: number): Vertices {
  const m = new MeshBuilder();
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, col: number) => m.box(x * s, y * s, z * s, sx * s, sy * s, sz * s, 0, c(col), true);
  const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number, col: number) => m.ball(x * s, y * s, z * s, rx * s, ry * s, rz * s, c(col), 8, 6);
  if (id === 'vest') {
    box(0, -0.04, 0, 0.2, 0.42, 0.5, 0x1f2c48);
    for (const z of [-0.17, 0.17]) box(0, 0.25, z, 0.2, 0.17, 0.14, 0x1f2c48);
    for (const z of [-0.12, 0.12]) box(0.11, -0.13, z, 0.04, 0.13, 0.17, 0x34466e);
    box(0.11, 0.09, 0, 0.03, 0.07, 0.34, 0xd9dde6);
  } else {
    // a kebab in its paper, standing up
    m.cylinder(0, 0, -0.3 * s, 0.08 * s, 0.07 * s, 0.17 * s, 9, c(0xf1ece0));
    m.cylinder(0, 0, 0.06 * s, 0.22 * s, 0.17 * s, 0.19 * s, 9, c(0xd9a55a));
    ball(0.02, 0.27, -0.07, 0.11, 0.08, 0.1, 0x8a4a22);
    ball(-0.04, 0.3, 0.06, 0.11, 0.07, 0.1, 0x6fb03a);
    ball(0.07, 0.28, 0.07, 0.07, 0.07, 0.07, 0xd23a2a);
    ball(-0.06, 0.29, -0.04, 0.07, 0.06, 0.07, 0xf4f0e0);
  }
  return m.data();
}

export function buildWeapon(id: WeaponId, scale: number): Vertices {
  const m = new MeshBuilder();
  addWeapon(m, id, 0, 0, 0, scale);
  return m.data();
}
