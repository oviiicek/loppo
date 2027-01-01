/** Dolní Prdelice: the village north of town, where people talk Moravian */
import { Rng } from '../core/rng.ts';
import { L } from '../gfx/textures.ts';
import { Mat, type MeshBuilder, type Look } from '../gfx/geometry.ts';
import type { Collision } from './collision.ts';
import { Surf, VILLAGE } from './layout.ts';
import type { Face, ParkSpot, Rect, Walk, Lamp } from './city.ts';

/** what the village needs of the town's builder */
export interface Kit {
  mb: (x: number, z: number) => MeshBuilder;
  ground: (x0: number, z0: number, x1: number, z1: number, s: Surf, y?: number, look?: Look, tile?: number, paintSurf?: boolean) => void;
  house: (b: Rect, o: {
    h: number; color: number; roof: 'gable' | 'flat' | 'hip'; roofColor?: number; layer?: number; axis?: 'x' | 'z';
    shop?: Face; shopName?: string; bay?: number; doorFace?: Face; chimneys?: number;
  }) => void;
  tree: (x: number, z: number, s?: number, solid?: boolean) => void;
  bush: (x: number, z: number, s?: number) => void;
  crop: (x: number, z: number, h: number, deep: number, tip: number) => void;
  bench: (x: number, z: number, yaw?: number) => void;
  fence: (x0: number, z0: number, x1: number, z1: number, c?: number, h?: number) => void;
  board: (x: number, y: number, z: number, w: number, h: number, text: string, bg: string, fg?: string) => void;
  foot: (x0: number, z0: number, x1: number, z1: number, c: string) => void;
  col: Collision;
  parking: ParkSpot[];
  walks: Walk[];
  lamps: Lamp[];
}

const WALLS = [0xfaf5ea, 0xfff1c8, 0xf3d9b1, 0xe6efd8, 0xf7cfae, 0xffffff];
const ROOF = [0xb5432c, 0x9e3b27, 0xc0582f, 0x8a3324];

export function village(k: Kit, west: Rect, east: Rect) {
  const rng = new Rng(1812);
  const { mb, ground, col } = k;
  const look = (c: number, layer: number = L.PLASTER, mat: Mat = Mat.Plain): Look => ({ col: c, layer, mat });

  const cottage = (x0: number, z0: number, x1: number, z1: number, door: Face, o: { shop?: string; h?: number; color?: number } = {}) => {
    k.house({ x0, z0, x1, z1 }, {
      h: o.h ?? 3.3, color: o.color ?? rng.pick(WALLS), roof: 'gable', layer: L.HOUSE, roofColor: rng.pick(ROOF),
      doorFace: door, shop: o.shop ? door : undefined, shopName: o.shop, bay: 3, chimneys: 1, axis: x1 - x0 >= z1 - z0 ? 'x' : 'z',
    });
  };

  /** a heap of the finest, with straw on top */
  const manure = (x: number, z: number) => {
    const m = mb(x, z);
    m.box(x, 0.25, z, 3.2, 0.5, 2.4, 0, look(0x5a4024, L.DIRT));
    m.ball(x, 0.55, z, 1.4, 0.55, 1.0, look(0x4c3520, L.DIRT), 7, 4, 0.35);
    for (let i = 0; i < 14; i++) m.box(x + rng.range(-1.2, 1.2), 0.95 + rng.range(-0.15, 0.1), z + rng.range(-0.8, 0.8), 0.55, 0.05, 0.07, rng.range(0, 3.14), look(0xd8b14a, L.WOOD));
    // the pitchfork left standing in it
    m.cylinder(x + 1.1, z - 0.3, 0.5, 2.2, 0.05, 0.05, 5, look(0x8a5a2c, L.WOOD), false);
    for (const dx of [-0.18, 0, 0.18]) m.box(x + 1.1 + dx, 2.3, z - 0.3, 0.05, 0.35, 0.05, 0, look(0x8a9096, L.METAL));
    m.box(x + 1.1, 2.14, z - 0.3, 0.42, 0.06, 0.06, 0, look(0x8a9096, L.METAL));
    col.circle(x, z, 1.4);
  };

  /** a round bale */
  const bale = (x: number, z: number, yaw = 0) => {
    const m = mb(x, z);
    m.box(x, 0.7, z, 1.3, 1.4, 1.4, yaw, look(0xd8b14a, L.WHEAT));
    m.box(x, 0.7, z, 1.34, 1.1, 1.1, yaw, look(0xc99a3a, L.WHEAT));
    col.circle(x, z, 0.75);
  };

  const hen = (x: number, z: number) => {
    const m = mb(x, z);
    const a = rng.range(0, 6.28), cos = Math.cos(a), sin = Math.sin(a);
    const white = look(rng.chance(0.3) ? 0x9a5a2a : 0xf7f3ea);
    m.ball(x, 0.3, z, 0.24, 0.2, 0.2, white, 6, 4, 0.1);
    m.ball(x + cos * 0.22, 0.52, z + sin * 0.22, 0.11, 0.11, 0.11, white, 6, 4, 0);
    m.box(x + cos * 0.22, 0.66, z + sin * 0.22, 0.11, 0.08, 0.04, a, look(0xd8362c));
    m.box(x + cos * 0.36, 0.5, z + sin * 0.36, 0.1, 0.05, 0.06, a, look(0xf0a020));
  };

  const pig = (x: number, z: number, a: number) => {
    const m = mb(x, z);
    const pink = look(0xeaa59a);
    const cos = Math.cos(a), sin = Math.sin(a);
    m.ball(x, 0.55, z, 0.62, 0.42, 0.5, pink, 8, 5, 0.05);
    m.ball(x + cos * 0.66, 0.66, z + sin * 0.66, 0.3, 0.28, 0.28, pink, 7, 4, 0);
    m.box(x + cos * 0.95, 0.62, z + sin * 0.95, 0.14, 0.18, 0.2, a, look(0xd9857c));
    for (const f of [-1, 1]) for (const s of [-1, 1]) m.box(x + cos * 0.32 * f - sin * 0.22 * s, 0.14, z + sin * 0.32 * f + cos * 0.22 * s, 0.14, 0.3, 0.14, a, look(0xd9857c));
    col.circle(x, z, 0.6);
  };

  const goat = (x: number, z: number, a: number) => {
    const m = mb(x, z);
    const fur = look(0xe9e4d8), dark = look(0x6a6258);
    const cos = Math.cos(a), sin = Math.sin(a);
    m.box(x, 0.78, z, 1.1, 0.55, 0.45, a, fur);
    m.box(x + cos * 0.66, 1.2, z + sin * 0.66, 0.34, 0.36, 0.28, a, fur);
    m.box(x + cos * 0.86, 1.08, z + sin * 0.86, 0.2, 0.2, 0.18, a, dark);
    for (const s of [-1, 1]) m.box(x + cos * 0.6 - sin * 0.11 * s, 1.5, z + sin * 0.6 + cos * 0.11 * s, 0.06, 0.3, 0.06, a, dark);
    m.box(x + cos * 0.84, 0.88, z + sin * 0.84, 0.06, 0.2, 0.1, a, dark);
    for (const f of [-1, 1]) for (const s of [-1, 1]) m.box(x + cos * 0.42 * f - sin * 0.15 * s, 0.26, z + sin * 0.42 * f + cos * 0.15 * s, 0.11, 0.55, 0.11, a, dark);
    col.circle(x, z, 0.55);
  };

  // ---------- the western half: the green, the pond and the pub ----------
  const { x0: W } = west;
  ground(west.x0, 11, west.x1, west.z1, Surf.Grass);
  const gravel = look(0xf2e2c4, L.BALLAST, Mat.Soft);
  // narrow gravel paths round the green, to the road and past the gardens
  ground(W + 31, 33, W + 72, 36.5, Surf.Dirt, 0.021, gravel, 5);
  ground(W + 31, 56.5, W + 72, 60, Surf.Dirt, 0.021, gravel, 5);
  ground(W + 31, 36.5, W + 34.5, 56.5, Surf.Dirt, 0.021, gravel, 5);
  ground(W + 68.5, 36.5, W + 72, 56.5, Surf.Dirt, 0.021, gravel, 5);
  ground(W + 72, 45, west.x1, 49.5, Surf.Dirt, 0.022, gravel, 5);
  ground(W + 4, 27.5, west.x1 - 4, 30.5, Surf.Dirt, 0.022, gravel, 5);
  ground(W + 4, 62.5, west.x1 - 4, 65, Surf.Dirt, 0.022, gravel, 5);

  // the pond, with a stone rim and three ducks
  const px0 = W + 44, px1 = W + 58, pz0 = 41, pz1 = 52;
  ground(px0, pz0, px1, pz1, Surf.Water, 0.05);
  {
    const stone = look(0x9a928a, L.CONCRETE);
    const cx = (px0 + px1) / 2, cz = (pz0 + pz1) / 2;
    mb(cx, pz0).box(cx, 0.18, pz0, px1 - px0 + 0.8, 0.36, 0.6, 0, stone);
    mb(cx, pz1).box(cx, 0.18, pz1, px1 - px0 + 0.8, 0.36, 0.6, 0, stone);
    mb(px0, cz).box(px0, 0.18, cz, 0.6, 0.36, pz1 - pz0, 0, stone);
    mb(px1, cz).box(px1, 0.18, cz, 0.6, 0.36, pz1 - pz0, 0, stone);
    col.box(px0 - 0.3, pz0 - 0.3, px1 + 0.3, pz1 + 0.3);
    k.foot(px0, pz0, px1, pz1, '#4a8ab5');
    for (const [dx, dz, a] of [[3, 3, 0.4], [6, 7, 2.6], [10, 4, 4.1]] as const) {
      const x = px0 + dx, z = pz0 + dz, m = mb(x, z), c = Math.cos(a), s = Math.sin(a);
      m.ball(x, 0.3, z, 0.38, 0.22, 0.26, look(0xf7f3ea), 7, 4, 0.05);
      m.ball(x + c * 0.34, 0.6, z + s * 0.34, 0.15, 0.15, 0.15, look(0x3f6a4a), 6, 4, 0);
      m.box(x + c * 0.52, 0.56, z + s * 0.52, 0.14, 0.05, 0.1, a, look(0xf0a020));
    }
  }

  // the bell tower
  {
    const x = W + 74, z = 40, m = mb(x, z);
    m.box(x, 2.7, z, 3.4, 5.4, 3.4, 0, look(0xfaf5ea));
    m.box(x, 4.3, z + 1.72, 0.9, 1.2, 0.08, 0, look(0x2a2420, L.WOOD));
    m.box(x, 4.2, z + 1.8, 0.5, 0.55, 0.12, 0, look(0xd8a526, L.METAL));
    m.box(x, 1.2, z + 1.72, 1.2, 2.4, 0.08, 0, look(0x6a4630, L.WOOD));
    m.pyramid(x - 2.1, z - 2.1, x + 2.1, z + 2.1, 5.4, 2.6, look(0x8a3324, L.TILES));
    m.box(x, 8.6, z, 0.12, 1.2, 0.12, 0, look(0x2a2a2e, L.METAL));
    m.box(x, 8.8, z, 0.6, 0.12, 0.12, 0, look(0x2a2a2e, L.METAL));
    col.box(x - 1.7, z - 1.7, x + 1.7, z + 1.7);
    k.foot(x - 2, z - 2, x + 2, z + 2, '#8a3324');
  }

  // the old lime with its benches
  k.tree(W + 76, 56, 1.9);
  k.bench(W + 76, 59.2);
  k.bench(W + 36, 46, Math.PI / 2);
  k.bench(W + 68, 46.5, Math.PI / 2);

  // cottages along the northern side
  cottage(W + 3, 15, W + 17, 25, 's');
  cottage(W + 22, 15, W + 34, 25, 's', { h: 3.6 });
  cottage(W + 40, 14, W + 59, 25, 's', { shop: 'HOSPODA U KOZY', h: 4.2, color: 0xf3d9b1 });
  cottage(W + 65, 15, W + 78, 25, 's');
  cottage(W + 84, 15, W + 97, 25, 's');
  cottage(W + 102, 15, W + 113, 25, 's', { shop: 'SMÍŠENKA U VĚRY' });
  k.board(W + 66, 2.2, 29.2, 5.5, 1.7, 'SLIVOVICA\nZ PRVNÍ RUKY', '#3a2410', '#ffd36a');
  k.lamps.push({ x: W + 49.5, z: 28, r: 8, c: [1, 0.78, 0.5], i: 1 });

  // cottages along the southern side, gardens behind their fences
  cottage(W + 4, 67, W + 16, 76, 'n');
  cottage(W + 22, 67, W + 36, 76, 'n', { h: 3.6 });
  cottage(W + 70, 67, W + 82, 76, 'n');
  cottage(W + 88, 67, W + 101, 76, 'n');
  cottage(W + 105, 67, W + 114, 76, 'n');
  for (const [a, b] of [[3, 17], [21, 37], [69, 83], [87, 102]] as const) {
    k.fence(W + a, 66, W + a + (b - a) / 2 - 1.4, 66, 0x8d6b45, 0.85);
    k.fence(W + a + (b - a) / 2 + 1.4, 66, W + b, 66, 0x8d6b45, 0.85);
  }

  // the farmyard things
  manure(W + 20, 35);
  manure(W + 41, 71);
  bale(W + 8, 40, 0.3);
  bale(W + 9.6, 41.4, -0.2);
  bale(W + 8.8, 40.7, 0.1);
  for (let i = 0; i < 9; i++) hen(W + rng.range(10, 27), rng.range(36, 56));
  // the pig pen
  k.fence(W + 5, 48, W + 17, 48, 0x6a4a2a, 0.8);
  k.fence(W + 5, 58, W + 17, 58, 0x6a4a2a, 0.8);
  k.fence(W + 5, 48, W + 5, 58, 0x6a4a2a, 0.8);
  k.fence(W + 17, 48, W + 17, 58, 0x6a4a2a, 0.8);
  ground(W + 5, 48, W + 17, 58, Surf.Dirt, 0.026, look(0x6a4a2a, L.DIRT, Mat.Soft), 4);
  pig(W + 8, 51, 0.4);
  pig(W + 13, 55, 3.6);
  pig(W + 14, 50.5, 2.1);
  goat(W + 36, 30, 0.8);
  k.parking.push({ x: W + 96, z: 38, a: 0.2, type: 'traktor' });
  k.parking.push({ x: W + 105, z: 55, a: Math.PI, type: 'jezevec' });
  for (const [x, z, s] of [[4, 33, 0.8], [30, 64, 0.7], [62, 63, 0.75], [110, 35, 0.85], [112, 60, 0.7]] as const) k.tree(W + x, z, s);
  for (const [x, z] of [[19, 26], [38, 26], [61, 26], [99, 26], [18, 66], [86, 66]] as const) k.bush(W + x, z, 0.9);

  // ---------- the eastern half: a chapel, the orchard and the fields ----------
  const { x0: E } = east;
  ground(east.x0, 11, east.x1, east.z1, Surf.Grass);
  ground(E, 45, E + 56, 49.5, Surf.Dirt, 0.022, gravel, 5);
  cottage(E + 3, 15, E + 15, 25, 's');
  cottage(E + 3, 30, E + 14, 40, 'w');
  cottage(E + 3, 55, E + 15, 65, 'w', { h: 3.6 });
  // the little chapel
  {
    const x = E + 26, z = 36, m = mb(x, z);
    m.box(x, 1.7, z, 3.2, 3.4, 3.6, 0, look(0xffffff));
    m.pyramid(x - 1.9, z - 2.1, x + 1.9, z + 2.1, 3.4, 1.8, look(0x8a3324, L.TILES));
    m.box(x, 1.05, z + 1.82, 1.1, 2.1, 0.08, 0, look(0x35455f, L.WOOD));
    m.box(x, 5.6, z, 0.1, 0.9, 0.1, 0, look(0x2a2a2e, L.METAL));
    m.box(x, 5.75, z, 0.46, 0.1, 0.1, 0, look(0x2a2a2e, L.METAL));
    col.box(x - 1.6, z - 1.8, x + 1.6, z + 1.8);
    k.foot(x - 1.6, z - 1.8, x + 1.6, z + 1.8, '#8a3324');
  }
  // plum trees in rows, for next year's bottle
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 3; j++) k.tree(E + 40 + i * 12 + rng.range(-1, 1), 17 + j * 9 + rng.range(-1, 1), 0.62);
  // the barn
  k.house({ x0: E + 20, z0: 62, x1: E + 42, z1: 76 }, { h: 4.4, color: 0x9a6a3c, roof: 'gable', layer: L.WOOD, roofColor: 0x5a3d30, doorFace: 'n', axis: 'x', chimneys: 0, bay: 5 });
  // wheat with a scarecrow in it
  ground(E + 50, 54, east.x1 - 3, 77, Surf.Field, 0.03, { layer: L.WHEAT, mat: Mat.Soft }, 6);
  for (let i = 0; i < 40; i++) {
    const x = rng.range(E + 51, east.x1 - 4), z = rng.range(55, 76);
    k.crop(x, z, rng.range(0.35, 0.6), 0xa5803a, 0xffe79a);
  }
  {
    const x = E + 72, z = 64, m = mb(x, z);
    m.cylinder(x, z, 0, 2.1, 0.08, 0.08, 5, look(0x6b4a32, L.WOOD), false);
    m.box(x, 1.55, z, 1.7, 0.16, 0.16, 0, look(0x6b4a32, L.WOOD));
    m.box(x, 1.25, z, 0.6, 0.8, 0.3, 0, look(0x7a2f28));
    m.ball(x, 2.05, z, 0.26, 0.28, 0.26, look(0xe8cf9a), 7, 5, 0.1);
    m.cylinder(x, z, 2.24, 2.28, 0.48, 0.48, 9, look(0x3a3a40), true);
    m.cylinder(x, z, 2.28, 2.6, 0.26, 0.2, 9, look(0x3a3a40), true);
    col.circle(x, z, 0.3);
  }
  bale(E + 46, 68);
  bale(E + 46.6, 70, 0.5);
  manure(E + 22, 56);
  for (let i = 0; i < 6; i++) hen(E + rng.range(16, 30), rng.range(24, 30));
  k.parking.push({ x: E + 30, z: 57, a: 0, type: 'traktor' });

  // the road signs at both ends
  k.board(VILLAGE.x0 + 105, 1.6, 78.4, 9, 2.4, 'DOLNÍ PRDELICE', '#f2efe4', '#111111');
  k.board(E + 14, 1.6, 78.4, 9, 2.4, 'DOLNÍ PRDELICE\nCIZÍ, NEPRUĎTE', '#f2efe4', '#111111');

  // where the locals stroll
  k.walks.push({ village: true, pts: [[W + 33, 34], [W + 70, 34], [W + 70, 59], [W + 33, 59]] });
  k.walks.push({ village: true, pts: [[W + 6, 29], [west.x1 - 6, 29], [west.x1 - 6, 47], [W + 84, 47], [W + 84, 29]] });
  k.walks.push({ village: true, pts: [[W + 20, 63.5], [W + 68, 63.5], [W + 90, 63.5], [W + 90, 47], [W + 68, 33], [W + 20, 33]] });
  k.walks.push({ village: true, pts: [[west.x1 + 1.7, 16], [west.x1 + 1.7, 76], [E - 1.7, 76], [E - 1.7, 16]] });
  k.walks.push({ village: true, pts: [[E + 17, 27], [E + 34, 27], [E + 34, 52], [E + 17, 52]] });
}
