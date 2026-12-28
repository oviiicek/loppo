/** the mole of the allotments: small ones in the holes, a giant on the roof of the man who buys them. Forward = +x, up = +y, right = +z */
import { MeshBuilder, Mat, type Look, type P3, type Vertices } from '../gfx/geometry.ts';
import { L } from '../gfx/textures.ts';

const c = (col: number, mat: Mat = Mat.Plain): Look => ({ col, layer: L.WHITE, mat });
// (painted, so that a gassed one can turn green)
const FUR = c(0x75655a, Mat.Paint), MUZZLE = c(0x9c887a, Mat.Paint), PAW = c(0xd9a48c), CLAW = c(0xfff3d6), TOOTH = c(0xfff6d2);

/** `a` may only be a right angle: the round parts are not turned, only swapped */
export function addMole(m: MeshBuilder, x: number, y: number, z: number, a: number, s: number) {
  const cos = Math.cos(a), sin = Math.sin(a);
  const at = (f: number, h: number, r: number): P3 => [x + (cos * f - sin * r) * s, y + h * s, z + (sin * f + cos * r) * s];
  const ball = (f: number, h: number, r: number, rf: number, rh: number, rr: number, look: Look, seg: number, rings: number) =>
    m.ball(...at(f, h, r), Math.hypot(rf * cos, rr * sin) * s, rh * s, Math.hypot(rf * sin, rr * cos) * s, look, seg, rings);
  const box = (f: number, h: number, r: number, sf: number, sh: number, sr: number, look: Look, turn = 0) => m.box(...at(f, h, r), sf * s, sh * s, sr * s, a + turn, look);

  ball(0, 0.62, 0, 0.6, 0.8, 0.62, FUR, 9, 5);
  // the long snout, dark at the end, and the teeth sticking out from under it
  ball(0.62, 0.86, 0, 0.6, 0.2, 0.24, MUZZLE, 7, 4);
  box(1.2, 0.9, 0, 0.12, 0.1, 0.14, c(0x3a2a28));
  box(1.12, 0.7, 0, 0.16, 0.26, 0.24, TOOTH);
  for (const side of [-1, 1]) {
    // eyes no bigger than they have to be
    const eye = (f0: number, f1: number, r: number, w: number, up: number, look: Look) =>
      m.quad(at(f1, 1.04 + up, side * r + w), at(f1, 1.04 + up, side * r - w), at(f0, 1.2 + up, side * r - w), at(f0, 1.2 + up, side * r + w), look);
    eye(0.46, 0.61, 0.19, 0.07, 0, c(0xf4f0e2));
    eye(0.5, 0.6, 0.17, 0.045, 0.012, c(0x141010));
    // hands made for digging: a spade of a palm and claws
    ball(0.46, 0.44, side * 0.74, 0.3, 0.12, 0.27, PAW, 7, 3);
    for (let i = -1.5; i <= 1.5; i++) {
      const r = side * 0.74 + i * 0.14, tip = side * 0.76 + i * 0.2;
      m.tri(at(0.66, 0.5, r + 0.06), at(1.0 - Math.abs(i) * 0.07, 0.42, tip), at(0.66, 0.5, r - 0.06), CLAW);
    }
  }
  // the smoke of the working classes
  box(1.16, 0.74, 0.27, 0.42, 0.08, 0.08, c(0xffffff), 0.45);
  box(1.38, 0.74, 0.375, 0.08, 0.1, 0.1, c(0xff7a20, Mat.Lamp), 0.45);
}

/** a miner's helmet; y is where it sits on the head */
export function addHelmet(m: MeshBuilder, x: number, y: number, z: number, a: number, s: number, shell: Look) {
  m.cylinder(x, z, y, y + 0.06 * s, 0.55 * s, 0.53 * s, 10, shell);
  m.cylinder(x, z, y + 0.06 * s, y + 0.27 * s, 0.45 * s, 0.37 * s, 9, shell, false);
  m.cylinder(x, z, y + 0.27 * s, y + 0.39 * s, 0.37 * s, 0.13 * s, 9, shell);
  m.box(x, y + 0.36 * s, z, 0.74 * s, 0.13 * s, 0.12 * s, a, shell);
  m.box(x + Math.cos(a) * 0.43 * s, y + 0.18 * s, z + Math.sin(a) * 0.43 * s, 0.13 * s, 0.18 * s, 0.21 * s, a, c(0xfff6c8, Mat.Lamp));
}

/** the ones in the holes, and how high on such a head a helmet sits */
const SMALL = 1.15;
export const HAT_ON = 1.16 * SMALL;

export function buildMole(): Vertices {
  const m = new MeshBuilder();
  addMole(m, 0, 0, 0, 0, SMALL);
  return m.data();
}

/** white: its colour comes with every single one */
export function buildHelmet(): Vertices {
  const m = new MeshBuilder();
  addHelmet(m, 0, 0, 0, 0, SMALL, c(0xffffff, Mat.Paint));
  return m.data();
}
