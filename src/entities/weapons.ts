/** things to hold, lying grip at the origin and pointing along +x */
import { MeshBuilder, type Look, type Vertices } from '../gfx/geometry.ts';
import { L } from '../gfx/textures.ts';

export type WeaponId = 'fists' | 'carp' | 'shovel' | 'paint' | 'pistol' | 'smg' | 'shotgun' | 'molotov' | 'rocket';

export const HELD: WeaponId[] = ['carp', 'shovel', 'paint', 'pistol', 'smg', 'shotgun', 'molotov', 'rocket'];

/** in the hand the small ones are drawn oversized, or nobody can tell what he is holding */
const OVERSIZED: Partial<Record<WeaponId, number>> = { carp: 1.5, pistol: 1.3, paint: 1.1, smg: 1.1, molotov: 1.2, rocket: 0.95 };
export const inHand = (id: WeaponId) => 1.45 * (OVERSIZED[id] ?? 1);
/** how far in front of the palm the barrel ends, as long as it is in the hand */
export const muzzle = (id: WeaponId) => inHand(id) * ({ pistol: 0.37, paint: 0.63, smg: 0.62, shotgun: 0.94, rocket: 0.9 } as Partial<Record<WeaponId, number>>)[id]! || 0;

const c = (col: number): Look => ({ col, layer: L.WHITE });

export function addWeapon(m: MeshBuilder, id: WeaponId, ox: number, oy: number, oz: number, s: number) {
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, col: number) =>
    m.box(ox + x * s, oy + y * s, oz + z * s, sx * s, sy * s, sz * s, 0, c(col), true);
  const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number, col: number) =>
    m.ball(ox + x * s, oy + y * s, oz + z * s, rx * s, ry * s, rz * s, c(col), 8, 6);
  switch (id) {
    case 'pistol':
      box(0.16, 0.06, 0, 0.4, 0.11, 0.09, 0x34343a);
      box(0.34, 0.06, 0, 0.06, 0.07, 0.06, 0x15151a);
      box(0.02, -0.06, 0, 0.1, 0.17, 0.085, 0x6b4128);
      break;
    case 'smg':
      box(0.18, 0.05, 0, 0.52, 0.14, 0.11, 0x2a2b30);
      box(0.52, 0.06, 0, 0.2, 0.065, 0.065, 0x1a1a1f);
      box(0.24, -0.12, 0, 0.09, 0.22, 0.075, 0x45464e);
      box(-0.01, -0.08, 0, 0.09, 0.16, 0.08, 0x1f2024);
      box(-0.18, 0.08, 0, 0.22, 0.04, 0.04, 0x50525a);
      break;
    case 'shotgun':
      box(0.55, 0.09, -0.038, 0.78, 0.065, 0.065, 0x3c3e44);
      box(0.55, 0.09, 0.038, 0.78, 0.065, 0.065, 0x44464c);
      box(0.4, 0.035, 0, 0.3, 0.07, 0.14, 0x8a5428);
      box(0.06, 0.06, 0, 0.24, 0.13, 0.1, 0x55575e);
      box(-0.18, 0.0, 0, 0.3, 0.14, 0.09, 0x7a4822);
      break;
    case 'rocket':
      // a launcher stuffed with a New Year's rocket
      box(0.24, 0.12, 0, 0.92, 0.22, 0.22, 0x3f7a3c);
      box(-0.18, 0.12, 0, 0.1, 0.26, 0.26, 0x2a5228);
      box(0.66, 0.12, 0, 0.1, 0.26, 0.26, 0x2a5228);
      box(0.78, 0.12, 0, 0.16, 0.15, 0.15, 0xd8322a);
      ball(0.9, 0.12, 0, 0.08, 0.08, 0.08, 0xffd23a);
      box(0.16, -0.06, 0, 0.09, 0.16, 0.08, 0x202024);
      break;
    case 'molotov':
      m.cylinder(ox + 0.08 * s, oz, oy - 0.08 * s, oy + 0.2 * s, 0.085 * s, 0.085 * s, 8, c(0x7a8f2c));
      m.cylinder(ox + 0.08 * s, oz, oy + 0.2 * s, oy + 0.31 * s, 0.035 * s, 0.035 * s, 6, c(0x8fa33a));
      box(0.08, 0.06, 0.0, 0.175, 0.12, 0.175, 0xf3ead0);
      box(0.1, 0.35, 0, 0.08, 0.09, 0.05, 0xf4f4ee);
      break;
    case 'shovel':
      box(0.38, 0, 0, 1.05, 0.065, 0.065, 0x9a6b3c);
      box(-0.16, 0, 0, 0.07, 0.07, 0.22, 0x7a4f2a);
      box(1.04, -0.005, 0, 0.34, 0.055, 0.32, 0x8c929c);
      box(1.23, -0.005, 0, 0.1, 0.05, 0.22, 0x9ca3ad);
      break;
    case 'carp':
      ball(0.26, 0, 0, 0.31, 0.14, 0.085, 0x8b9460);
      ball(0.27, -0.045, 0, 0.27, 0.1, 0.082, 0xdcd4a8);
      box(-0.09, 0, 0, 0.1, 0.22, 0.03, 0x6b7444);
      box(-0.02, 0, 0, 0.1, 0.09, 0.05, 0x7b8450);
      box(0.22, 0.14, 0, 0.18, 0.08, 0.025, 0x6b7444);
      box(0.44, 0.035, 0.07, 0.05, 0.05, 0.02, 0x14140f);
      box(0.44, 0.035, -0.07, 0.05, 0.05, 0.02, 0x14140f);
      box(0.56, -0.02, 0, 0.045, 0.05, 0.09, 0xc47a6a);
      break;
    case 'paint':
      box(0.2, 0.04, 0, 0.44, 0.11, 0.1, 0x3b3c48);
      box(0.52, 0.05, 0, 0.22, 0.055, 0.055, 0x24242c);
      ball(0.14, 0.18, 0, 0.12, 0.1, 0.1, 0xff8c1e);
      box(0.02, -0.08, 0, 0.09, 0.16, 0.08, 0x202028);
      box(-0.14, 0.02, 0, 0.16, 0.08, 0.08, 0x9aa0ac);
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
