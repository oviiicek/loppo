/** odds and ends of the side jobs. Drawn like the cars: forward = +x, up = +y, right = +z. */
import { MeshBuilder, Mat, type Look } from '../gfx/geometry.ts';
import { L, signCell, signUv } from '../gfx/textures.ts';

/** sticker: what fits a car roof or somebody's back; seal: the same for a town hall */
export type PropId = 'pig' | 'knife' | 'sticker' | 'seal' | 'charred' | 'plot' | 'grave';
export const PROPS: PropId[] = ['pig', 'knife', 'sticker', 'seal', 'charred', 'plot', 'grave'];

/** one of them standing, riding or lying somewhere */
export interface Prop { id: PropId; x: number; y: number; z: number; a: number; roll?: number }

/** the barn in Dolní Prdelice (see village.ts): its middle, half its length and depth, walls and roof */
export const BARN = { x: 600.5, z: 69, hx: 11, hz: 7, wall: 4.4, roof: 4.2 };

const plain = (col: number, layer: number = L.WHITE): Look => ({ col, layer });

/** a board leaning back so that it reads from above */
function board(m: MeshBuilder, text: string, x: number, y: number, z: number, w: number, h: number, bg: string, fg: string) {
  const [u0, v0, u1, v1] = signUv(signCell(text, bg, fg));
  m.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h * 0.72, z - h * 0.7], [x - w / 2, y + h * 0.72, z - h * 0.7], { mat: Mat.Sign }, u0, v0, u1, v1);
}

function pig(m: MeshBuilder) {
  const pink = plain(0xf4a79c), dark = plain(0xd97f78), eye = plain(0x17131a);
  m.ball(0, 0.68, 0, 0.8, 0.5, 0.55, pink, 10, 7);
  m.ball(0.8, 0.84, 0, 0.36, 0.34, 0.34, pink, 8, 6);
  m.box(1.16, 0.78, 0, 0.18, 0.24, 0.28, 0, dark);
  for (const s of [-1, 1]) {
    m.box(1.255, 0.79, s * 0.06, 0.02, 0.08, 0.05, 0, plain(0x8a4a48));
    m.box(1.03, 0.98, s * 0.2, 0.08, 0.09, 0.08, 0, eye);
    m.tri([0.62, 1.1, s * 0.12], [0.72, 1.06, s * 0.34], [0.98, 1.24, s * 0.3], dark);
    m.tri([0.72, 1.06, s * 0.34], [0.62, 1.1, s * 0.12], [0.98, 1.24, s * 0.3], dark);
    for (const f of [-1, 1]) m.box(0.45 * f, 0.18, 0.3 * s, 0.19, 0.38, 0.19, 0, dark);
  }
  // the curl of the tail
  m.box(-0.84, 0.88, 0, 0.16, 0.06, 0.06, 0, dark);
  m.box(-0.92, 0.97, 0, 0.06, 0.16, 0.06, 0, dark);
  m.box(-0.86, 1.04, 0.05, 0.14, 0.06, 0.06, 0.6, dark);
}

/** grip at the origin, the blade along +x: big enough to be seen from a helicopter */
function knife(m: MeshBuilder) {
  m.box(0.05, 0, 0, 0.36, 0.12, 0.1, 0, plain(0x5a3a24, L.WOOD), true);
  m.box(0.52, 0.03, 0, 0.62, 0.22, 0.04, 0, plain(0xdfe5ec, L.METAL), true);
  m.box(0.86, -0.01, 0, 0.12, 0.12, 0.04, 0, plain(0xf4f7fb, L.METAL), true);
}

/** the barn after the fire: a shell of soot over the real one, with holes in the roof */
function charred(m: MeshBuilder) {
  const { hx, hz, wall, roof } = BARN;
  const soot = plain(0x1d1916, L.WOOD), ash = plain(0x2e2925, L.WOOD), hole = plain(0x050404), beam = plain(0x141110, L.WOOD);
  const o = 0.16, over = 0.5, base = wall + 0.12, rise = roof + 0.1;
  m.walls(-hx - o, -hz - o, hx + o, hz + o, 0, base, soot, 3, 3);
  m.gable(-hx - o, -hz - o, hx + o, hz + o, base, rise, 'x', over, ash, soot);
  const up = (z: number) => base + rise * (1 - Math.abs(z) / (hz + o + over)) + 0.06;
  for (const [x0, x1, z0, z1] of [[-8.4, -4.6, 1.2, 5.6], [-1.2, 1.6, 0.6, 3.4], [4.2, 8.8, 2.2, 6.2], [-6.4, -2.4, -5.2, -1.4], [2.8, 7.2, -4.4, -0.8], [-10.4, -9, -6.4, -3.6]]) {
    m.quad([x0, up(z1), z1], [x1, up(z1), z1], [x1, up(z0), z0], [x0, up(z0), z0], hole);
    // what is left of the rafters
    for (let x = x0 + 0.7; x < x1; x += 1.3) m.quad([x, up(z1) + 0.03, z1], [x + 0.2, up(z1) + 0.03, z1], [x + 0.2, up(z0) + 0.03, z0], [x, up(z0) + 0.03, z0], beam);
  }
  for (const [x, z, h] of [[-8, 0.2, 1.7], [-3.4, -0.2, 1.1], [0.8, 0.1, 2], [5.6, 0, 1.4], [9.6, 0.2, 0.9]]) m.box(x, up(z) + h / 2 - 0.2, z, 0.24, h, 0.24, x, beam);
}

/** a grave somebody could still have */
function plot(m: MeshBuilder) {
  const stone = plain(0xc9c6be, L.CONCRETE);
  m.box(0, 0.05, 0.2, 1.25, 0.1, 2.3, 0, plain(0x120d0a));
  m.box(0, 0.12, -1.05, 1.75, 0.24, 0.24, 0, stone);
  m.box(0, 0.12, 1.45, 1.75, 0.24, 0.24, 0, stone);
  for (const s of [-1, 1]) m.box(s * 0.76, 0.12, 0.2, 0.24, 0.24, 2.3, 0, stone);
  // the soil it came out of, and the shovel
  m.ball(-1.75, 0.25, 0.4, 0.75, 0.5, 1.0, plain(0x6a4c30, L.DIRT), 8, 5, 0.2);
  m.cylinder(-1.6, 0.1, 0.5, 2.0, 0.05, 0.05, 5, plain(0x9a6b3c, L.WOOD));
  m.box(-1.6, 2.05, 0.1, 0.34, 0.09, 0.09, 0, plain(0x7a4f2a, L.WOOD));
  for (const s of [-1, 1]) m.box(s * 1.35, 0.65, -1.5, 0.12, 1.3, 0.12, 0, plain(0x8a5a30, L.WOOD));
  board(m, 'NA PRODEJ\nS VÝHLEDEM', 0, 1.05, -1.35, 3.6, 1.4, '#f4e7b0', '#7a1f1f');
}

/** the same grave with somebody living in it */
function grave(m: MeshBuilder) {
  const stone = plain(0xb9b6b0, L.CONCRETE), wood = plain(0x9a6236, L.WOOD), iron = plain(0x3a3d42, L.METAL);
  m.box(0, 0.16, 0.2, 1.9, 0.32, 2.7, 0, stone);
  // the hatch, its handle and the mat in front of it
  m.box(0, 0.37, 0.45, 1.2, 0.1, 1.7, 0, wood);
  for (const z of [-0.1, 0.45, 1.0]) m.box(0, 0.43, z, 1.2, 0.03, 0.1, 0, plain(0x6a4224, L.WOOD));
  m.box(0.4, 0.47, 0.45, 0.1, 0.08, 0.34, 0, plain(0xe8c24a));
  m.box(0, 0.03, 2.0, 1.1, 0.06, 0.7, 0, plain(0x7a3a2c));
  // a stove pipe and an aerial: he pays for the television after all
  m.cylinder(-0.72, -0.65, 0.3, 1.6, 0.13, 0.13, 7, iron);
  m.cylinder(-0.72, -0.65, 1.66, 1.86, 0.24, 0.02, 7, iron);
  m.cylinder(0.78, -0.75, 0.3, 2.7, 0.045, 0.045, 5, iron);
  for (const [y, w] of [[2.62, 1.1], [2.4, 0.85], [2.18, 0.6]]) m.box(0.78, y, -0.75, 0.06, 0.06, w, 0.5, iron);
  // geraniums
  m.box(-1.25, 0.2, 1.1, 0.42, 0.4, 0.42, 0, plain(0xb8552f));
  m.ball(-1.25, 0.58, 1.1, 0.32, 0.26, 0.32, plain(0x3f7a3c), 6, 4, 0.2);
  for (const [dx, dz] of [[0.14, 0.1], [-0.16, 0.05], [0, -0.16]]) m.ball(-1.25 + dx, 0.8, 1.1 + dz, 0.1, 0.1, 0.1, plain(0xe23a4a), 5, 4);
  for (const s of [-1, 1]) m.box(s * 1.05, 0.55, -1.5, 0.2, 1.1, 0.24, 0, stone);
  board(m, 'TONDA\nZATÍM ŽIVÝ', 0, 0.8, -1.35, 3.0, 1.3, '#3a3b40', '#ffd23a');
}

export function buildProp(id: PropId): ArrayBuffer {
  const m = new MeshBuilder();
  switch (id) {
    case 'pig': pig(m); break;
    case 'knife': knife(m); break;
    case 'sticker': board(m, 'ZABAVENO\nEXEKUCE', 0, 0, 0, 2.2, 0.9, '#c4201a', '#fff8e4'); break;
    case 'seal': board(m, 'ZABAVENO\nEXEKUCE', 0, 0, 0, 4.6, 1.8, '#c4201a', '#fff8e4'); break;
    case 'charred': charred(m); break;
    case 'plot': plot(m); break;
    case 'grave': grave(m); break;
  }
  return m.data();
}
