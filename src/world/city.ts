/** builds the whole town of Vraní Brod: meshes, obstacles, roads, sidewalks and points of interest */
import { MeshBuilder, Mat, type Look, type P3, type Vertices } from '../gfx/geometry.ts';
import { Nursery, type Kind } from '../gfx/plants.ts';
import { L, signCell, signUv } from '../gfx/textures.ts';
import { addHelmet, addMole } from '../entities/mole.ts';
import { addWeapon } from '../entities/weapons.ts';
import { Rng } from '../core/rng.ts';
import { Collision } from './collision.ts';
import { BRIDGES, half, HS, inVillage, QUAY, RAIL_Z, RIVER, Surf, SW, VS, WORLD } from './layout.ts';
import { buildRoads, type RoadGraph } from './roads.ts';
import { village } from './village.ts';

export const CHUNK = 96;
const NCH = Math.ceil(WORLD / CHUNK);

export interface Place { id: string; name: string; x: number; z: number }
export interface ParkSpot { x: number; z: number; a: number; type?: string; color?: number }
export interface Lamp { x: number; z: number; r: number; c: [number, number, number]; i: number; always?: boolean }
export interface Walk { pts: [number, number][]; village?: boolean }
export interface Footprint { x0: number; z0: number; x1: number; z1: number; col: string }

export interface City {
  chunks: { data: Vertices; minX: number; minZ: number; maxX: number; maxZ: number }[];
  col: Collision;
  surf: Uint8Array;
  places: Record<string, Place>;
  parking: ParkSpot[];
  lamps: Lamp[];
  walks: Walk[];
  smoke: [number, number, number][];
  fountains: [number, number, number][];
  gnomes: { x: number; z: number }[];
  signals: { x: number; y: number; z: number; node: number; axis: 0 | 1 }[];
  footprints: Footprint[];
  /** the mole patch: the dug-up bed, the holes in it, and where the man who buys them leans out of his window */
  moles: { bed: Rect; holes: { x: number; z: number }[]; man: { x: number; z: number } };
  roads: RoadGraph;
}

export type Face = 'n' | 's' | 'e' | 'w';
export interface Rect { x0: number; z0: number; x1: number; z1: number }

const PASTEL = [0xf6cd85, 0xeaa883, 0xd3e3ab, 0xf7e9b8, 0xbdd6e3, 0xecbcc7, 0xf2f1e8, 0xdcc6a4, 0xf4d490, 0xcdbcdc, 0xffd9b0, 0xc9e4d5];
const ROOFS = [0xa85a42, 0x8d4a38, 0xb26c48, 0x74483c, 0x865a4c, 0x646068, 0x9d5341, 0x59606a, 0x8a7260];
const PANEL_COLS = [0xf3c7a6, 0xf6e8ae, 0xc6e3c0, 0xc4dbee, 0xf4f2ec, 0xeec3cf, 0xf8d890, 0xd9d2ea];
const ACCENTS = [0xd4764a, 0xd9b53f, 0x6aa56a, 0x5c8fc0, 0x9a9a94, 0xc2607a];
const SHOPS = [
  'ŘEZNICTVÍ U VEGANA', 'PEKÁRNA VČEREJŠEK', 'KVĚTINY A VĚNCE', 'ZASTAVÁRNA BABIČKA', 'KADEŘNICTVÍ LYSINA',
  'OPTIKA SLEPÁ ULIČKA', 'ZUBY NA SPLÁTKY', 'SEKÁČ U POZŮSTALÝCH', 'ELEKTRO ZKRAT', 'KEBAB U TŘÍ HOLUBŮ',
  'ZLATO SKORO PRAVÉ', 'KNIHY NIKDO NEČTE', 'ŽELEZÁŘSTVÍ U REZA', 'PŮJČKY NA VŠECHNO', 'SOLÁRIUM PEČENÁČ',
  'CK NÁVRAT NEJISTÝ', 'VINOTÉKA U ŽLUČNÍKU', 'OBUV LEVÁ A LEVÁ', 'HRAČKY Z VÝKUPU', 'DROGERIE U MÁMY',
];
const SHOP_COLS = ['#7a1f1f', '#1f4d7a', '#23603a', '#6b3f12', '#4b2a6b', '#222222', '#8a4b0f'];

export function buildCity(christmas: boolean): City {
  const rng = new Rng(2026);
  const col = new Collision(WORLD);
  const surf = new Uint8Array(WORLD * WORLD);
  const meshes = Array.from({ length: NCH * NCH }, () => new MeshBuilder());
  const places: Record<string, Place> = {};
  const parking: ParkSpot[] = [];
  const lamps: Lamp[] = [];
  const walks: Walk[] = [];
  const smoke: [number, number, number][] = [];
  const fountains: [number, number, number][] = [];
  const gnomes: { x: number; z: number }[] = [];
  const footprints: Footprint[] = [];
  const signals: City['signals'] = [];
  const roads = buildRoads();
  const nursery = new Nursery();
  /** everything that grows, planted last, see the end */
  const green: [x: number, z: number, plant: (m: MeshBuilder) => void][] = [];

  const at = (x: number, z: number) => Math.min(NCH - 1, Math.max(0, Math.floor(z / CHUNK))) * NCH + Math.min(NCH - 1, Math.max(0, Math.floor(x / CHUNK)));
  const mb = (x: number, z: number) => meshes[at(x, z)];
  /** flat ground goes in at the very end and the highest first: what lies under a house or a road is then never worked out at all */
  const floor: [y: number, mesh: number, put: (m: MeshBuilder) => void][] = [];

  const paint = (x0: number, z0: number, x1: number, z1: number, s: Surf) => {
    for (let z = Math.max(0, Math.round(z0)); z < Math.min(WORLD, Math.round(z1)); z++)
      surf.fill(s, z * WORLD + Math.max(0, Math.round(x0)), z * WORLD + Math.min(WORLD, Math.round(x1)));
  };

  const ROAD = 9;
  const GROUND: Record<Surf, [Look, number]> = {
    [Surf.Grass]: [{ layer: L.GRASS, mat: Mat.Soft }, 9],
    [Surf.Road]: [{ layer: L.ASPHALT, mat: Mat.Ground }, ROAD],
    [Surf.Sidewalk]: [{ layer: L.SIDEWALK, mat: Mat.Ground }, 2.4],
    [Surf.Cobble]: [{ layer: L.COBBLE, mat: Mat.Ground }, 4.8],
    [Surf.Field]: [{ layer: L.RAPE, mat: Mat.Soft }, 6],
    [Surf.Water]: [{ layer: L.WATER, mat: Mat.Water }, 14],
    [Surf.Dirt]: [{ layer: L.DIRT, mat: Mat.Soft }, 6],
    [Surf.Concrete]: [{ layer: L.CONCRETE, mat: Mat.Ground }, 6],
  };

  /** ground rectangle, split along chunk borders. `worn` says how bare the lawn is at a corner (0..1) */
  const ground = (x0: number, z0: number, x1: number, z1: number, s: Surf, y = 0, look?: Look, tile?: number, paintSurf = true, worn?: (x: number, z: number) => number) => {
    x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(WORLD, x1); z1 = Math.min(WORLD, z1);
    if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
    if (s === Surf.Grass && y > 0.015 && !worn && !look) {
      // a lawn on top of something is trodden down all round its edge
      const rim = Math.min(1, (x1 - x0) / 3, (z1 - z0) / 3), at = (v: number, a: number, b: number) => Math.min(v - a, b - v) / rim;
      const xs = [x0, x0 + rim, x1 - rim, x1], zs = [z0, z0 + rim, z1 - rim, z1];
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) ground(xs[i], zs[j], xs[i + 1], zs[j + 1], s, y, undefined, tile, false, (x, z) => 0.9 * (1 - Math.min(1, at(x, x0, x1), at(z, z0, z1))));
      if (paintSurf) paint(x0, z0, x1, z1, s);
      return;
    }
    const [dl, dt] = GROUND[s];
    for (let cz = Math.floor(z0 / CHUNK); cz * CHUNK < z1; cz++)
      for (let cx = Math.floor(x0 / CHUNK); cx * CHUNK < x1; cx++) {
        const a = Math.max(x0, cx * CHUNK), b = Math.min(x1, (cx + 1) * CHUNK);
        const c = Math.max(z0, cz * CHUNK), d = Math.min(z1, (cz + 1) * CHUNK);
        floor.push([y, at(a, c), (m) => m.flat(a, c, b, d, y, look ?? dl, tile ?? dt, worn && ((x, z) => [0, worn(x, z)]))]);
      }
    if (!paintSurf) return;
    // what lies on a lawn does not end like a carpet
    if (y > 0.015 && y < 0.05 && s !== Surf.Grass && s !== Surf.Water) {
      // (a trodden path also lets the grass grow in over its edge, everything harder only wears the lawn beside it)
      const path = s === Surf.Dirt && !look, round = { x0, z0, x1, z1 }, wide = path ? 1 : s === Surf.Dirt ? 1.4 : 0.8, most = s === Surf.Dirt ? 1 : 0.55;
      fray(round, wide, path ? 0.9 : 0, most, 0, 0.012);
      if (path) overgrown.push(() => fray(round, 0, 0.9, most, wide, y + 0.002));
    }
    paint(x0, z0, x1, z1, s);
  };
  /** what has to wait until every path is laid: where two of them meet, no grass may grow across */
  const overgrown: (() => void)[] = [];
  /**
   * A strip of lawn along the edge of something, where it lies on a lawn: `out` metres outside the edge and `inside` metres
   * over it. It is trodden down the most (`most`) at the inner end and not at all `fade` metres further out than the strip goes.
   */
  const fray = (b: Rect, out: number, inside: number, most: number, fade: number, y: number) => {
    const k = Math.min(inside, (b.x1 - b.x0) / 2, (b.z1 - b.z0) / 2), all = out + fade + (fade || inside ? k : 0);
    const part = (d: number) => Math.min(1, Math.max(0, (out + fade - d) / all));
    const worn = (x: number, z: number) => most * part(Math.max(b.x0 - x, x - b.x1)) * part(Math.max(b.z0 - z, z - b.z1));
    const lawn = (x: number, z: number) => surf[Math.floor(z) * WORLD + Math.floor(x)] === Surf.Grass;
    /** the stretches from a to b where there is a lawn just outside */
    const along = (a: number, c: number, at: (t: number) => boolean, put: (a: number, c: number) => void) => {
      for (let from = a, t = a; t < c; ) {
        const next = Math.min(c, t + 1), on = at((t + next) / 2);
        if (!on) from = next;
        t = next;
        if (on && (t >= c || !at((t + Math.min(c, t + 1)) / 2))) put(from, t);
      }
    };
    const bit = (x0: number, z0: number, x1: number, z1: number) => ground(x0, z0, x1, z1, Surf.Grass, y, undefined, undefined, false, worn);
    const beside = out / 2 || 0.5;
    for (const [edge, side] of [[b.z0, -1], [b.z1, 1]] as const) along(b.x0 + k, b.x1 - k, (x) => lawn(x, edge + side * beside), (p, q) => bit(p, Math.min(edge - side * k, edge + side * out), q, Math.max(edge - side * k, edge + side * out)));
    for (const [edge, side] of [[b.x0, -1], [b.x1, 1]] as const) {
      const near = Math.min(edge - side * k, edge + side * out), far = Math.max(edge - side * k, edge + side * out);
      along(b.z0 + k, b.z1 - k, (z) => lawn(edge + side * beside, z), (p, q) => bit(near, p, far, q));
      // (a corner only where there is a lawn on both sides of it)
      for (const [e2, s2] of [[b.z0, -1], [b.z1, 1]] as const)
        if (lawn(edge + side * beside, e2 - s2 * 0.5) && lawn(edge - side * 0.5, e2 + s2 * beside)) bit(near, Math.min(e2 - s2 * k, e2 + s2 * out), far, Math.max(e2 - s2 * k, e2 + s2 * out));
    }
  };

  const mark = (x0: number, z0: number, x1: number, z1: number, y = 0.015, color = 0xe9e6dc) =>
    mb((x0 + x1) / 2, (z0 + z1) / 2).flat(x0, z0, x1, z1, y, { layer: L.ASPHALT, col: color, mat: Mat.Line }, ROAD, (x, z) => [x === x0 ? 0 : 1, z === z0 ? 0 : 1]);

  const foot = (x0: number, z0: number, x1: number, z1: number, c: string) => footprints.push({ x0, z0, x1, z1, col: c });
  const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
  const solidBox = (x0: number, z0: number, x1: number, z1: number) => col.box(x0, z0, x1, z1);
  const place = (id: string, name: string, x: number, z: number) => (places[id] = { id, name, x, z });
  const shopDoors: Record<string, { x: number; z: number }> = {};

  // ---------- small props ----------
  // (each of these asks the dice once and no more, or the whole town behind them would be built differently)
  const tree = (x: number, z: number, s = 1, solid = true) => {
    const die = rng.next();
    const kind: Kind = s < 0.68 ? (inVillage(x, z) || die > 0.7 ? 'plum' : 'apple')
      : die < 0.5 && Math.abs(x - (RIVER.x0 + RIVER.x1) / 2) < 40 ? 'willow'
      : die < 0.34 ? 'lime' : die < 0.6 ? 'maple' : die < 0.84 ? 'birch' : die < 0.93 ? 'gold' : 'copper';
    green.push([x, z, (m) => nursery.tree(m, x, z, s, kind)]);
    if (solid) col.circle(x, z, 0.35 * s);
  };
  const spruce = (x: number, z: number, s = 1, solid = true) => {
    const silver = rng.next() > 0.92;
    green.push([x, z, (m) => nursery.spruce(m, x, z, s, silver)]);
    if (solid) col.circle(x, z, 0.4 * s);
  };
  const bush = (x: number, z: number, s = 1) => {
    const die = rng.next();
    green.push([x, z, (m) => nursery.bush(m, x, z, s, die)]);
  };
  const crop = (x: number, z: number, h: number, deep: number, tip: number) => green.push([x, z, (m) => nursery.crop(m, x, z, h * 2, deep, tip)]);

  const lamp = (x: number, z: number, dx: number, dz: number, old = false) => {
    const m = mb(x, z);
    const pole: Look = { col: old ? 0x2a2a2e : 0x8a9096, layer: L.WHITE, mat: Mat.Thin };
    const h = old ? 4.2 : 6.2;
    m.cylinder(x, z, 0, h, 0.13, 0.08, 5, pole, false);
    if (old) {
      m.box(x, h + 0.3, z, 0.55, 0.6, 0.55, 0, { col: 0xffd9a0, layer: L.WHITE, mat: Mat.Lamp });
      m.pyramid(x - 0.4, z - 0.4, x + 0.4, z + 0.4, h + 0.6, 0.35, pole);
      lamps.push({ x, z, r: 9.5, c: [1, 0.72, 0.42], i: 1.05 });
    } else {
      const hx = x + dx * 1.3, hz = z + dz * 1.3;
      const yaw = Math.atan2(dz, dx);
      m.box((x + hx) / 2, h, (z + hz) / 2, 1.4, 0.1, 0.1, yaw, pole);
      m.box(hx, h - 0.06, hz, 0.75, 0.18, 0.36, yaw, pole);
      m.box(hx, h - 0.18, hz, 0.55, 0.06, 0.26, yaw, { col: 0xffd596, layer: L.WHITE, mat: Mat.Lamp }, true);
      lamps.push({ x: hx + dx * 0.8, z: hz + dz * 0.8, r: 12.5, c: [1, 0.7, 0.36], i: 1.15 });
    }
    col.circle(x, z, 0.2);
  };

  const bench = (x: number, z: number, yaw = 0) => {
    const m = mb(x, z);
    m.box(x, 0.45, z, 2.0, 0.1, 0.55, yaw, { col: 0xb8813f, layer: L.WOOD });
    m.box(x + Math.sin(yaw) * 0.3, 0.8, z - Math.cos(yaw) * 0.3, 2.0, 0.45, 0.08, yaw, { col: 0xb8813f, layer: L.WOOD });
    m.box(x, 0.22, z, 1.7, 0.44, 0.1, yaw, { col: 0x333338, layer: L.WHITE });
  };
  const containers = (x: number, z: number) => {
    const m = mb(x, z);
    [0x2f62c9, 0xe8c12a, 0x2f9a4a, 0x7a5236].forEach((c, i) => {
      m.box(x + i * 1.35, 0.75, z, 1.2, 1.5, 1.0, 0, { col: c, layer: L.PLASTER });
      m.box(x + i * 1.35, 1.56, z, 1.28, 0.14, 1.08, 0, { col: c, layer: L.WHITE });
    });
    solidBox(x - 0.7, z - 0.6, x + 4.75, z + 0.6);
  };
  const fence = (x0: number, z0: number, x1: number, z1: number, c = 0xb98a55, h = 0.75) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.3) return;
    const yaw = Math.atan2(z1 - z0, x1 - x0);
    const m = mb((x0 + x1) / 2, (z0 + z1) / 2);
    m.box((x0 + x1) / 2, h * 0.78, (z0 + z1) / 2, len, 0.12, 0.07, yaw, { col: c, layer: L.WOOD });
    m.box((x0 + x1) / 2, h * 0.36, (z0 + z1) / 2, len, 0.12, 0.07, yaw, { col: c, layer: L.WOOD });
    for (let d = 0; d <= len; d += 2) m.box(x0 + ((x1 - x0) * d) / len, h / 2, z0 + ((z1 - z0) * d) / len, 0.16, h, 0.16, yaw, { col: c, layer: L.WOOD });
  };

  // ---------- signs ----------
  /** slanted board over a doorway, readable from above; face is 's' or 'n' */
  const awningSign = (x: number, z: number, face: 's' | 'n', w: number, text: string, bg: string, fg = '#fff4d6', y = 3.15) => {
    const [u0, v0, u1, v1] = signUv(signCell(text, bg, fg));
    const look: Look = { mat: Mat.Sign };
    const m = mb(x, z);
    if (face === 's')
      m.quad([x - w / 2, y, z + 1.35], [x + w / 2, y, z + 1.35], [x + w / 2, y + 0.55, z + 0.06], [x - w / 2, y + 0.55, z + 0.06], look, u0, v0, u1, v1);
    else
      m.quad([x - w / 2, y + 0.55, z - 0.06], [x + w / 2, y + 0.55, z - 0.06], [x + w / 2, y, z - 1.35], [x - w / 2, y, z - 1.35], look, u0, v0, u1, v1);
  };
  /** big tilted billboard standing on a roof or on posts */
  const board = (x: number, y: number, z: number, w: number, h: number, text: string, bg: string, fg = '#fff4d6') => {
    const [u0, v0, u1, v1] = signUv(signCell(text, bg, fg));
    const m = mb(x, z);
    m.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h * 0.72, z - h * 0.7], [x - w / 2, y + h * 0.72, z - h * 0.7], { mat: Mat.Sign }, u0, v0, u1, v1);
    for (const sx of [-w / 2 + 0.3, w / 2 - 0.3]) m.box(x + sx, y - 0.2, z - 0.1, 0.15, 0.6, 0.15, 0, { col: 0x444448, layer: L.WHITE });
    lamps.push({ x, z: z + 1, r: w * 0.55, c: [1, 0.85, 0.6], i: 0.5 });
  };

  /** rectangle of wall on one side of a building, pushed outwards by o */
  const faceQuad = (b: Rect, face: Face, from: number, to: number, y0: number, y1: number, o: number, look: Look, u0 = 0, v0 = 0, u1 = 1, v1 = 1) => {
    const m = mb((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
    let a: [number, number], c: [number, number];
    if (face === 's') { a = [b.x0 + from, b.z1 + o]; c = [b.x0 + to, b.z1 + o]; }
    else if (face === 'n') { a = [b.x1 - from, b.z0 - o]; c = [b.x1 - to, b.z0 - o]; }
    else if (face === 'e') { a = [b.x1 + o, b.z1 - from]; c = [b.x1 + o, b.z1 - to]; }
    else { a = [b.x0 - o, b.z0 + from]; c = [b.x0 - o, b.z0 + to]; }
    m.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], look, u0, v0, u1, v1);
  };

  const door = (b: Rect, face: Face, at: number, c = 0x6a4630) =>
    faceQuad(b, face, at - 0.65, at + 0.65, 0, 2.4, 0.05, { col: c, layer: L.WOOD }, 0, 0, 0.6, 1);

  interface HouseOpts {
    h: number;
    color: number;
    roof: 'gable' | 'flat' | 'hip';
    roofColor?: number;
    layer?: number;
    axis?: 'x' | 'z';
    shop?: Face;
    shopName?: string;
    floorH?: number;
    bay?: number;
    doorFace?: Face;
    chimneys?: number;
  }
  const house = (b: Rect, o: HouseOpts) => {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const m = mb(cx, cz);
    const wall: Look = { col: o.color, layer: o.layer ?? L.OLD, mat: Mat.Windows };
    const floorH = o.floorH ?? 3.3;
    m.walls(b.x0, b.z0, b.x1, b.z1, 0, o.h, wall, o.bay ?? 2.9, floorH, rng.int(0, 500));
    const plinth: Look = { col: 0x9a928a, layer: L.CONCRETE };
    for (const f of ['s', 'n', 'e', 'w'] as Face[]) {
      const len = f === 's' || f === 'n' ? b.x1 - b.x0 : b.z1 - b.z0;
      faceQuad(b, f, 0, len, 0, 0.55, 0.04, plinth, 0, 0, len / 4, 0.14);
    }
    if (o.shop) {
      const len = o.shop === 's' || o.shop === 'n' ? b.x1 - b.x0 : b.z1 - b.z0;
      const bays = Math.max(1, Math.round(len / 4));
      faceQuad(b, o.shop, 0.15, len - 0.15, 0, 3.15, 0.07, { col: o.color, layer: L.SHOP, mat: Mat.Windows }, 0, 0, bays, 1);
      const name = o.shopName ?? rng.pick(SHOPS);
      rng.next();
      // one colour per name keeps the sign atlas small
      const bg = SHOP_COLS[[...name].reduce((h, ch) => h + ch.charCodeAt(0), 0) % SHOP_COLS.length];
      if (name.startsWith('KEBAB')) {
        // where the man stands to be served, out on the pavement
        const at = o.shop === 's' ? [cx, b.z1 + 2.2] : o.shop === 'n' ? [cx, b.z0 - 2.2] : o.shop === 'e' ? [b.x1 + 2.2, cz] : [b.x0 - 2.2, cz];
        place(`kebab${Object.keys(places).filter((k) => k.startsWith('kebab')).length}`, name, at[0], at[1]);
      }
      if (o.shop === 's' || o.shop === 'n') {
        const sx = cx, sz = o.shop === 's' ? b.z1 : b.z0;
        awningSign(sx, sz, o.shop, Math.min(6.5, len - 1), name, bg);
        lamps.push({ x: sx, z: sz + (o.shop === 's' ? 2.2 : -2.2), r: 5.5, c: [1, 0.8, 0.55], i: 0.75 });
      } else {
        const sx = o.shop === 'e' ? b.x1 : b.x0;
        faceQuad(b, o.shop, 0.6, len - 0.6, 3.15, 3.6, 0.5, { col: parseInt(bg.slice(1), 16), layer: L.WHITE });
        lamps.push({ x: sx + (o.shop === 'e' ? 2.2 : -2.2), z: cz, r: 5.5, c: [1, 0.8, 0.55], i: 0.75 });
      }
    } else if (o.doorFace) {
      const len = o.doorFace === 's' || o.doorFace === 'n' ? b.x1 - b.x0 : b.z1 - b.z0;
      door(b, o.doorFace, len * (0.3 + rng.next() * 0.4), rng.pick([0x6a4630, 0x3f5a46, 0x7a2f28, 0x35455f]));
    }
    const roofCol = o.roofColor ?? rng.pick(ROOFS);
    if (o.roof === 'gable') {
      const axis = o.axis ?? (b.x1 - b.x0 >= b.z1 - b.z0 ? 'x' : 'z');
      const span = axis === 'x' ? b.z1 - b.z0 : b.x1 - b.x0;
      const rh = Math.min(4.2, span * 0.33);
      m.gable(b.x0, b.z0, b.x1, b.z1, o.h, rh, axis, 0.45, { col: roofCol, layer: L.TILES }, { col: o.color, layer: L.PLASTER });
      const n = o.chimneys ?? rng.int(1, 2);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n + rng.range(-0.12, 0.12);
        const chx = axis === 'x' ? b.x0 + (b.x1 - b.x0) * t : cx + rng.range(-1.4, 1.4);
        const chz = axis === 'z' ? b.z0 + (b.z1 - b.z0) * t : cz + rng.range(-1.4, 1.4);
        m.box(chx, o.h + rh * 0.72, chz, 0.8, rh * 0.95, 0.8, 0, { col: 0xd9a58a, layer: L.BRICK });
        m.box(chx, o.h + rh * 1.22, chz, 1.0, 0.16, 1.0, 0, { col: 0x55555a, layer: L.CONCRETE });
        if (rng.chance(0.18)) smoke.push([chx, o.h + rh * 1.35, chz]);
      }
    } else if (o.roof === 'hip') {
      m.pyramid(b.x0 - 0.45, b.z0 - 0.45, b.x1 + 0.45, b.z1 + 0.45, o.h, Math.min(4, (b.x1 - b.x0) * 0.36), { col: roofCol, layer: L.TILES });
      m.box(cx + 1.4, o.h + 1.4, cz + 0.6, 0.75, 2, 0.75, 0, { col: 0xd9a58a, layer: L.BRICK });
    } else {
      m.flat(b.x0, b.z0, b.x1, b.z1, o.h, { col: 0xe6e2d8, layer: L.FLATROOF }, 7);
      const p: Look = { col: o.color, layer: L.PLASTER };
      m.box(cx, o.h + 0.3, b.z0 + 0.15, b.x1 - b.x0, 0.6, 0.3, 0, p);
      m.box(cx, o.h + 0.3, b.z1 - 0.15, b.x1 - b.x0, 0.6, 0.3, 0, p);
      m.box(b.x0 + 0.15, o.h + 0.3, cz, 0.3, 0.6, b.z1 - b.z0 - 0.6, 0, p);
      m.box(b.x1 - 0.15, o.h + 0.3, cz, 0.3, 0.6, b.z1 - b.z0 - 0.6, 0, p);
      for (let i = 0; i < rng.int(1, 3); i++)
        m.box(rng.range(b.x0 + 2, b.x1 - 2), o.h + 0.55, rng.range(b.z0 + 2, b.z1 - 2), rng.range(0.9, 2), 1.1, rng.range(0.9, 1.8), 0, { col: 0xaeb3b8, layer: L.METAL });
    }
    solidBox(b.x0, b.z0, b.x1, b.z1);
    foot(b.x0, b.z0, b.x1, b.z1, hex(roofCol));
  };

  /** prefab apartment block with freshly painted insulation */
  const panelak = (b: Rect, floors: number) => {
    const fh = 2.85, h = floors * fh + 0.6;
    const base = rng.pick(PANEL_COLS), accent = rng.pick(ACCENTS);
    const alongX = b.x1 - b.x0 > b.z1 - b.z0;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const m = mb(cx, cz);
    for (const f of ['s', 'n', 'e', 'w'] as Face[]) {
      const len = f === 's' || f === 'n' ? b.x1 - b.x0 : b.z1 - b.z0;
      const long = (f === 's' || f === 'n') === alongX;
      const n = Math.max(1, Math.round(len / 3.2));
      const w = len / n;
      for (let i = 0; i < n; i++) {
        const stripe = long ? i % 5 === 2 : i === 0;
        const balcony = long && !stripe && i % 2 === 1;
        faceQuad(b, f, i * w, (i + 1) * w, 0.6, h, 0,
          { col: stripe ? accent : base, layer: balcony ? L.BALCONY : L.PANEL, mat: Mat.Windows }, i + (f === 'n' ? 40 : 0), 0, i + 1 + (f === 'n' ? 40 : 0), floors);
      }
      faceQuad(b, f, 0, len, 0, 0.6, 0, { col: 0x8f8a84, layer: L.CONCRETE }, 0, 0, len / 4, 0.15);
    }
    // entrances
    const len = alongX ? b.x1 - b.x0 : b.z1 - b.z0;
    for (let i = 0; i < 3; i++) {
      const at = len * (0.18 + i * 0.32);
      const f: Face = alongX ? 's' : 'e';
      door(b, f, at, 0x3b4a55);
      const px = alongX ? b.x0 + at : b.x1 + 0.7, pz = alongX ? b.z1 + 0.7 : b.z1 - at;
      m.box(px, 2.75, pz, alongX ? 2.6 : 1.5, 0.18, alongX ? 1.5 : 2.6, 0, { col: accent, layer: L.PLASTER });
      lamps.push({ x: px + (alongX ? 0 : 1), z: pz + (alongX ? 1 : 0), r: 4.5, c: [0.9, 0.9, 1], i: 0.6 });
    }
    m.flat(b.x0, b.z0, b.x1, b.z1, h, { col: 0xf1ede2, layer: L.FLATROOF }, 7);
    const rim: Look = { col: 0x7d7a75, layer: L.CONCRETE };
    m.box(cx, h + 0.2, b.z0 + 0.15, b.x1 - b.x0, 0.4, 0.3, 0, rim);
    m.box(cx, h + 0.2, b.z1 - 0.15, b.x1 - b.x0, 0.4, 0.3, 0, rim);
    m.box(b.x0 + 0.15, h + 0.2, cz, 0.3, 0.4, b.z1 - b.z0 - 0.6, 0, rim);
    m.box(b.x1 - 0.15, h + 0.2, cz, 0.3, 0.4, b.z1 - b.z0 - 0.6, 0, rim);
    for (let i = 0; i < 3; i++) {
      const t = 0.18 + i * 0.32;
      const rx = alongX ? b.x0 + (b.x1 - b.x0) * t : cx, rz = alongX ? cz : b.z0 + (b.z1 - b.z0) * t;
      m.box(rx, h + 1.1, rz, 3, 2.2, 3, 0, { col: base, layer: L.PLASTER });
      m.box(rx, h + 2.25, rz, 3.3, 0.12, 3.3, 0, { col: 0x666064, layer: L.FLATROOF });
      m.cylinder(rx + 1, rz - 1, h + 2.2, h + 5, 0.05, 0.05, 4, { col: 0x9999a0, layer: L.WHITE }, false);
      m.box(rx + 1, h + 4.6, rz - 1, 1, 0.05, 0.05, 0, { col: 0x9999a0, layer: L.WHITE });
    }
    solidBox(b.x0, b.z0, b.x1, b.z1);
    foot(b.x0, b.z0, b.x1, b.z1, hex(base));
  };

  // ---------- districts ----------
  const inset = (b: Rect, d: number): Rect => ({ x0: b.x0 + d, z0: b.z0 + d, x1: b.x1 - d, z1: b.z1 - d });

  /** houses all around the block, a courtyard inside, one passage for daring drivers */
  const oldTown = (b: Rect, opts: { skip?: Face[]; names?: Partial<Record<Face, string>>; maxFloors?: number } = {}) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Cobble);
    const D = 11.5;
    const gapSide = rng.pick(['n', 's', 'e', 'w'] as Face[]);
    for (const side of ['n', 's', 'w', 'e'] as Face[]) {
      if (opts.skip?.includes(side)) continue;
      const horiz = side === 'n' || side === 's';
      const start = horiz ? b.x0 : b.z0 + D, end = horiz ? b.x1 : b.z1 - D;
      let p = start;
      let index = 0;
      const gapAt = gapSide === side ? start + (end - start) * rng.range(0.35, 0.65) : -1;
      let gapDone = gapAt < 0;
      while (p < end - 0.5) {
        let w = rng.range(9, 14);
        if (end - p - w < 8) w = end - p;
        if (!gapDone && p + w > gapAt) {
          p += 6.5;
          gapDone = true;
          continue;
        }
        w = Math.min(w, end - p);
        if (w < 5) break;
        const r: Rect = side === 'n' ? { x0: p, z0: b.z0, x1: p + w, z1: b.z0 + D }
          : side === 's' ? { x0: p, z0: b.z1 - D, x1: p + w, z1: b.z1 }
          : side === 'w' ? { x0: b.x0, z0: p, x1: b.x0 + D, z1: p + w }
          : { x0: b.x1 - D, z0: p, x1: b.x1, z1: p + w };
        const floors = rng.int(2, opts.maxFloors ?? 3);
        const named = index === 1 ? opts.names?.[side] : undefined;
        if (named) {
          const sx = side === 'w' ? r.x0 - 1.6 : side === 'e' ? r.x1 + 1.6 : (r.x0 + r.x1) / 2;
          const sz = side === 'n' ? r.z0 - 1.6 : side === 's' ? r.z1 + 1.6 : (r.z0 + r.z1) / 2;
          shopDoors[named] = { x: sx, z: sz };
        }
        house(r, {
          h: floors * 3.3 + rng.range(0.2, 0.9),
          color: rng.pick(PASTEL),
          roof: 'gable',
          axis: horiz ? 'x' : 'z',
          shop: named || rng.chance(0.45) ? side : undefined,
          shopName: named,
          doorFace: side,
        });
        p += w;
        index++;
      }
    }
    // courtyard
    const c = inset(b, D + 2);
    for (let i = 0; i < 7; i++) {
      const x = rng.range(c.x0 + 2, c.x1 - 2), z = rng.range(c.z0 + 2, c.z1 - 2);
      if (i < 3) {
        ground(x - 4, z - 4, x + 4, z + 4, Surf.Grass, 0.02);
        tree(x, z, rng.range(0.7, 1));
      } else if (i < 5) {
        const s: Rect = { x0: x - 2.5, z0: z - 2, x1: x + 2.5, z1: z + 2 };
        if (!col.solid(x, z, 4)) house(s, { h: 2.6, color: rng.pick([0xc9b79c, 0xb5c2b0, 0xc0a89a]), roof: 'gable', layer: L.PLASTER, chimneys: 0, roofColor: 0x70707a });
      } else bench(x, z, rng.chance(0.5) ? 0 : Math.PI / 2);
    }
    parking.push({ x: (b.x0 + b.x1) / 2 + 6, z: (b.z0 + b.z1) / 2, a: 0 });
  };

  const familyBlock = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    const lotsX = Math.max(1, Math.floor((b.x1 - b.x0) / 19));
    const w = (b.x1 - b.x0) / lotsX;
    const rows = b.z1 - b.z0 > 46 ? 2 : 1;
    const d = (b.z1 - b.z0) / rows;
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < lotsX; i++) {
        const lx = b.x0 + i * w, lz = b.z0 + r * d;
        const front: Face = r === 0 ? 'n' : 's';
        const hw = rng.range(7, Math.min(10, w - 4)), hd = rng.range(7, 9);
        const hx = lx + rng.range(1.5, Math.max(1.6, w - hw - 3.5));
        const hz = front === 'n' ? lz + rng.range(4, 6) : lz + d - hd - rng.range(4, 6);
        house({ x0: hx, z0: hz, x1: hx + hw, z1: hz + hd }, {
          h: rng.chance(0.55) ? 6.2 : 3.4,
          color: rng.pick([0xfaf5ea, 0xf7dfa8, 0xf2b98f, 0xd8e6c0, 0xcfdde8, 0xefe2cf, 0xf6c7a0]),
          roof: rng.chance(0.65) ? 'gable' : 'hip',
          layer: L.HOUSE,
          doorFace: front,
          bay: 3.2,
          chimneys: 1,
        });
        // driveway and garage spot
        const dx = hx + hw + 1.9;
        if (dx + 1.4 < lx + w) {
          const z0 = front === 'n' ? lz : hz + 1, z1 = front === 'n' ? hz + hd - 1 : lz + d;
          ground(dx - 1.6, z0, dx + 1.6, z1, Surf.Concrete, 0.02);
          if (rng.chance(0.55)) parking.push({ x: dx, z: (z0 + z1) / 2, a: front === 'n' ? -Math.PI / 2 : Math.PI / 2 });
        }
        const back = front === 'n' ? lz + d - 5 : lz + 5;
        if (rng.chance(0.28)) {
          const px = lx + w * 0.35;
          const m = mb(px, back);
          m.cylinder(px, back, 0, 0.9, 2.3, 2.3, 12, { col: 0xdfe6ea, layer: L.PLASTER }, false);
          m.cylinder(px, back, 0.72, 0.74, 2.15, 2.15, 12, { col: 0x59c4ee, layer: L.WATER, mat: Mat.Water });
          col.circle(px, back, 2.35);
        } else if (rng.chance(0.6)) tree(lx + w * 0.3, back, rng.range(0.55, 0.8));
        if (rng.chance(0.5)) bush(lx + w * 0.7, back + rng.range(-2, 2), rng.range(0.7, 1.2));
        fence(lx + 0.2, lz + 0.3, lx + 0.2, lz + d - 0.3);
        const fz = front === 'n' ? lz + 0.3 : lz + d - 0.3;
        fence(lx + 0.2, fz, hx + hw / 2 - 1, fz, 0xc7a06a, 0.9);
        fence(hx + hw / 2 + 1, fz, Math.min(lx + w - 0.2, hx + hw + 0.2), fz, 0xc7a06a, 0.9);
      }
  };

  /**
   * A cabbage, but only as much of it as can be seen from above: there are hundreds of them.
   * (Nothing of it may reach under the ground, or cutUp() would take the whole place for a river bank.)
   */
  const cabbage = (m: MeshBuilder, x: number, z: number, look: Look) => {
    const leaf = (i: number): P3 => {
      const k = i % 6, t = (k / 6) * Math.PI * 2 + x * 7, r = 0.35 + 0.05 * Math.sin(k * 12.9 + x * 3.1 + z * 1.7);
      return [x + Math.cos(t) * r, 0.24, z + Math.sin(t) * r];
    };
    for (let i = 0; i < 6; i++) m.tri([x, 0.42, z], leaf(i + 1), leaf(i), look, [x, z, x + 0.2, z, x + 0.1, z + 0.2]);
  };
  const allotments = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    ground(b.x0, (b.z0 + b.z1) / 2 - 2.5, b.x1, (b.z0 + b.z1) / 2 + 2.5, Surf.Dirt, 0.02);
    const nx = Math.floor((b.x1 - b.x0) / 14);
    const w = (b.x1 - b.x0) / Math.max(1, nx);
    const nz = Math.floor((b.z1 - b.z0) / 18);
    const d = (b.z1 - b.z0) / Math.max(1, nz);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = b.x0 + i * w, z = b.z0 + j * d;
        if (Math.abs(z + d / 2 - (b.z0 + b.z1) / 2) < d * 0.6) continue;
        const cx = x + rng.range(3.5, w - 4), cz = z + rng.range(3.5, 7);
        house({ x0: cx - 2.2, z0: cz - 2, x1: cx + 2.2, z1: cz + 2 }, {
          h: 2.5, color: rng.pick([0x9fd0e8, 0xf0d56a, 0xe69a7a, 0xb6d59a, 0xf2f0e8, 0xc49a6c]), roof: 'gable', layer: rng.chance(0.5) ? L.HOUSE : L.WOOD,
          chimneys: 0, roofColor: rng.pick([0x55555e, 0x8a3c2c, 0x3f6a4a, 0x7a5a40]), doorFace: 's', bay: 2.2,
        });
        const m = mb(x, z);
        for (let r = 0; r < 4; r++) {
          const bz = z + 10 + r * 1.5;
          if (bz > z + d - 1) break;
          ground(x + 2, bz - 0.45, x + w - 2, bz + 0.45, Surf.Dirt, 0.025, undefined, 2, false);
          for (let px = x + 2.4; px < x + w - 2.2; px += 1.1)
            cabbage(m, px, bz, { col: rng.pick([0x5aa03a, 0x79b84a, 0x4a8a34]), layer: L.LEAVES });
        }
        if (rng.chance(0.5)) tree(x + w - 3, z + 4, 0.55);
        if (rng.chance(0.3)) m.cylinder(x + 2, z + 3, 0, 1, 0.5, 0.5, 8, { col: 0x3a6ea8, layer: L.PLASTER });
        fence(x + 0.3, z + 0.3, x + w - 0.3, z + 0.3, 0x8d6b45, 0.7);
        fence(x + 0.3, z + 0.3, x + 0.3, z + d - 0.3, 0x8d6b45, 0.7);
      }
  };

  const square = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Cobble);
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    // town hall with its tower
    const hall: Rect = { x0: cx - 19, z0: b.z0, x1: cx + 19, z1: b.z0 + 13 };
    house(hall, { h: 11, color: 0xf6e3b4, roof: 'gable', axis: 'x', roofColor: 0xa4402b, doorFace: 's', floorH: 3.6, bay: 3.1, chimneys: 2 });
    const tw: Rect = { x0: cx - 4.5, z0: b.z0 + 6, x1: cx + 4.5, z1: b.z0 + 15.5 };
    const m = mb(cx, tw.z1);
    m.walls(tw.x0, tw.z0, tw.x1, tw.z1, 0, 24, { col: 0xf2d9a0, layer: L.OLD, mat: Mat.Windows }, 3, 4, 900);
    m.box(cx, 24.25, (tw.z0 + tw.z1) / 2, 10, 0.5, 10.5, 0, { col: 0xfffaf0, layer: L.PLASTER });
    m.pyramid(tw.x0 - 0.3, tw.z0 - 0.3, tw.x1 + 0.3, tw.z1 + 0.3, 24.5, 8, { col: 0x66b39a, layer: L.METAL });
    m.ball(cx, 33, (tw.z0 + tw.z1) / 2, 0.8, 0.8, 0.8, { col: 0xffcf4a, layer: L.WHITE }, 8, 6);
    solidBox(tw.x0, tw.z0, tw.x1, tw.z1);
    // clock
    const clockY = 19.5, cz2 = tw.z1 + 0.08;
    const face: P3[] = [];
    for (let i = 0; i < 16; i++) face.push([cx + Math.cos((i / 16) * Math.PI * 2) * 2.4, clockY + Math.sin((i / 16) * Math.PI * 2) * 2.4, cz2]);
    for (let i = 0; i < 16; i++) m.tri([cx, clockY, cz2], face[i], face[(i + 1) % 16], { col: 0xfff6df, layer: L.WHITE });
    m.quad([cx - 0.12, clockY, cz2 + 0.03], [cx + 0.12, clockY, cz2 + 0.03], [cx + 0.12, clockY + 1.9, cz2 + 0.03], [cx - 0.12, clockY + 1.9, cz2 + 0.03], { col: 0x222222, layer: L.WHITE });
    m.quad([cx, clockY - 0.12, cz2 + 0.03], [cx + 1.4, clockY - 0.12, cz2 + 0.03], [cx + 1.4, clockY + 0.12, cz2 + 0.03], [cx, clockY + 0.12, cz2 + 0.03], { col: 0x222222, layer: L.WHITE });
    awningSign(cx, tw.z1, 's', 7, 'RADNICE', '#6b1d1d', '#ffe9b0', 3.4);
    place('radnice', 'Radnice', cx, tw.z1 + 4);

    // burgher houses with arcades on both sides
    for (const side of [0, 1]) {
      const x0 = side === 0 ? b.x0 : b.x1 - 11;
      let z = b.z0 + 17, i = 0;
      while (z < b.z1 - 14) {
        const w = Math.min(rng.range(11, 14), b.z1 - 10 - z);
        const r: Rect = { x0, z0: z, x1: x0 + 11, z1: z + w };
        const inner: Face = side === 0 ? 'e' : 'w';
        const pub = side === 0 && i === 2;
        house(r, { h: rng.range(9.6, 11.4), color: pub ? 0xd98e5f : rng.pick(PASTEL), roof: 'gable', axis: 'z', shop: inner, shopName: pub ? 'HOSPODA' : undefined, chimneys: 2 });
        const px = side === 0 ? r.x1 + 1.9 : r.x0 - 1.9;
        const mm = mb(px, z);
        mm.box(side === 0 ? r.x1 + 1.0 : r.x0 - 1.0, 3.55, (r.z0 + r.z1) / 2, 2.1, 0.35, w - 0.2, 0, { col: 0xf3ead6, layer: L.PLASTER });
        for (let zz = r.z0 + 0.4; zz < r.z1; zz += 3.3) {
          mm.box(px, 1.7, zz, 0.45, 3.4, 0.45, 0, { col: 0xf3ead6, layer: L.PLASTER });
          col.circle(px, zz, 0.28);
        }
        if (pub) {
          board(r.x1 - 5.5, 13.4, (r.z0 + r.z1) / 2 + 2, 10, 2.6, 'U KANCE', '#3a2410', '#ffd36a');
          place('hospoda', 'Hospoda U Kance', r.x1 + 5.5, (r.z0 + r.z1) / 2);
          // tables with umbrellas
          for (let k = 0; k < 3; k++) {
            const tx = r.x1 + 4.2, tz = r.z0 - 9 + k * 4;
            mm.cylinder(tx, tz, 0, 0.9, 0.1, 0.1, 5, { col: 0x555555, layer: L.WHITE }, false);
            mm.cylinder(tx, tz, 0.85, 0.95, 0.75, 0.75, 8, { col: 0xdddddd, layer: L.WHITE });
            mm.cylinder(tx, tz, 2.1, 2.8, 1.5, 0, 8, { col: k % 2 ? 0xf2f0e6 : 0x2f7a4a, layer: L.PLASTER }, false);
            col.circle(tx, tz, 0.5);
          }
          mm.cylinder(r.x1 + 3, r.z1 - 1, 0, 1.2, 0.55, 0.55, 10, { col: 0x9a6a3a, layer: L.WOOD });
          col.circle(r.x1 + 3, r.z1 - 1, 0.6);
          lamps.push({ x: r.x1 + 4, z: (r.z0 + r.z1) / 2, r: 9, c: [1, 0.75, 0.4], i: 1 });
        }
        z += w;
        i++;
      }
    }

    // fountain with a boar on top
    const fx = cx, fz = cz + 6;
    const fm = mb(fx, fz);
    const stone: Look = { col: 0xd8d0c2, layer: L.CONCRETE };
    fm.cylinder(fx, fz, 0, 0.9, 5.2, 5.2, 16, stone, false);
    fm.cylinder(fx, fz, 0, 0.9, 4.6, 4.6, 16, stone, false);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, c2 = ((i + 1) / 16) * Math.PI * 2;
      const P = (r: number, t: number): P3 => [fx + Math.cos(t) * r, 0.9, fz + Math.sin(t) * r];
      fm.quad(P(5.2, c2), P(5.2, a), P(4.6, a), P(4.6, c2), stone);
    }
    fm.cylinder(fx, fz, 0.66, 0.68, 4.6, 4.6, 16, { col: 0x7fd4ee, layer: L.WATER, mat: Mat.Water });
    fm.cylinder(fx, fz, 0, 2.6, 0.8, 0.55, 8, stone);
    fm.cylinder(fx, fz, 2.6, 2.9, 1.3, 1.3, 10, stone);
    fm.box(fx, 3.45, fz, 1.5, 0.8, 0.7, 0, { col: 0x57483c, layer: L.CONCRETE });
    fm.box(fx + 0.85, 3.7, fz, 0.6, 0.55, 0.5, 0, { col: 0x57483c, layer: L.CONCRETE });
    for (const lx of [-0.5, 0.5]) for (const lz of [-0.22, 0.22]) fm.box(fx + lx, 3.0, fz + lz, 0.18, 0.35, 0.18, 0, { col: 0x57483c, layer: L.CONCRETE });
    col.circle(fx, fz, 5.35);
    fountains.push([fx, 3.6, fz]);
    foot(fx - 4, fz - 4, fx + 4, fz + 4, '#7fc4e0');

    // plague column
    const sx = cx + 22, sz = cz + 24;
    const sm = mb(sx, sz);
    sm.cylinder(sx, sz, 0, 0.45, 2.6, 2.6, 10, stone);
    sm.cylinder(sx, sz, 0.45, 1.0, 1.8, 1.8, 10, stone);
    sm.cylinder(sx, sz, 1.0, 2.6, 0.9, 0.8, 8, stone);
    sm.cylinder(sx, sz, 2.6, 9.4, 0.42, 0.34, 8, stone);
    const gold: Look = { col: 0xffc83d, layer: L.WHITE };
    sm.cylinder(sx, sz, 9.4, 10.7, 0.55, 0.15, 8, gold);
    sm.ball(sx, 11.0, sz, 0.34, 0.34, 0.34, gold, 8, 6);
    for (let i = 0; i < 8; i++) sm.box(sx + Math.cos((i / 8) * 6.283) * 0.6, 11.1, sz + Math.sin((i / 8) * 6.283) * 0.6, 0.12, 0.12, 0.12, 0, gold);
    col.circle(sx, sz, 2.6);

    if (christmas) {
      const tx = cx - 22, tz = cz + 22;
      const t = mb(tx, tz);
      const bulbs = [0xff4b3e, 0xffd23e, 0x4ecbff, 0x7dff6a, 0xfff2c8];
      let n = 0;
      nursery.christmasTree(t, tx, tz, (x, y, z) => t.box(x, y, z, 0.24, 0.24, 0.24, 0, { col: bulbs[n++ % bulbs.length], layer: L.WHITE, mat: Mat.Bulb }));
      for (let k = 0; k < 5; k++) t.box(tx, 12.3, tz, 1.5, 0.25, 0.25, (k / 5) * Math.PI, { col: 0xffe36a, layer: L.WHITE, mat: Mat.Bulb });
      col.circle(tx, tz, 3.2);
      lamps.push({ x: tx, z: tz, r: 14, c: [1, 0.8, 0.45], i: 0.9 });
      // market stalls
      for (let i = 0; i < 4; i++) {
        const mx = cx - 30 + i * 7, mz = b.z1 - 8;
        const s = mb(mx, mz);
        s.box(mx, 0.6, mz, 3.6, 1.2, 2, 0, { col: 0xb07a45, layer: L.WOOD });
        for (const px of [-1.7, 1.7]) s.box(mx + px, 1.7, mz - 0.9, 0.14, 2.4, 0.14, 0, { col: 0x7a5232, layer: L.WOOD });
        for (let k = 0; k < 6; k++) s.box(mx - 1.6 + k * 0.64, 2.85, mz + 0.05, 0.64, 0.14, 2.4, 0, { col: k % 2 ? 0xf4f1e8 : 0xc43a32, layer: L.PLASTER });
        solidBox(mx - 1.8, mz - 1, mx + 1.8, mz + 1);
        lamps.push({ x: mx, z: mz + 2, r: 4, c: [1, 0.75, 0.35], i: 0.9 });
      }
    }
    for (const [lx, lz] of [[-28, -18], [28, -18], [-28, 8], [28, 4], [-10, 34], [12, 34]] as const) lamp(cx + lx, cz + lz, 0, 1, true);
    for (const [lx, lz, a] of [[-9, 6, Math.PI / 2], [9, 6, -Math.PI / 2], [0, 15, Math.PI]] as const) bench(cx + lx, cz + lz, a);
    for (let x = cx - 26; x <= cx + 40; x += 13) if (Math.abs(x - cx) > 8) tree(x, b.z1 - 2.5, 0.75);
    walks.push({ pts: [[cx - 12, cz - 12], [cx + 12, cz - 12], [cx + 16, cz + 14], [cx - 14, cz + 16]] });
  };

  const church = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    const cx = (b.x0 + b.x1) / 2;
    ground(cx - 6, b.z0 + 4, cx + 6, b.z1, Surf.Cobble, 0.02);
    const nave: Rect = { x0: cx - 9, z0: b.z0 + 16, x1: cx + 9, z1: b.z1 - 30 };
    const m = mb(cx, nave.z1);
    m.walls(nave.x0, nave.z0, nave.x1, nave.z1, 0, 12, { col: 0xfbf1d8, layer: L.CHURCH, mat: Mat.Windows }, 6, 12, 7);
    m.gable(nave.x0, nave.z0, nave.x1, nave.z1, 12, 8, 'z', 0.6, { col: 0x8e3b2b, layer: L.TILES }, { col: 0xf3e8cd, layer: L.PLASTER });
    solidBox(nave.x0, nave.z0, nave.x1, nave.z1);
    foot(nave.x0, nave.z0, nave.x1, nave.z1, '#8e3b2b');
    // apse
    m.cylinder(cx, nave.z0, 0, 10, 7, 7, 12, { col: 0xf3e8cd, layer: L.PLASTER }, false);
    m.cylinder(cx, nave.z0, 10, 15, 7.4, 0, 12, { col: 0x8e3b2b, layer: L.TILES }, false);
    col.circle(cx, nave.z0, 7);
    // tower with onion dome
    const t: Rect = { x0: cx - 5.5, z0: nave.z1 - 2, x1: cx + 5.5, z1: nave.z1 + 9 };
    const tz = (t.z0 + t.z1) / 2;
    m.walls(t.x0, t.z0, t.x1, t.z1, 0, 24, { col: 0xfbf1d8, layer: L.CHURCH, mat: Mat.Windows }, 5.5, 8, 61);
    m.box(cx, 24.3, tz, 12, 0.6, 12, 0, { col: 0xd9ceb0, layer: L.CONCRETE });
    const copper: Look = { col: 0x5fae96, layer: L.METAL };
    m.cylinder(cx, tz, 24.6, 26.4, 4.2, 3.2, 12, copper, false);
    m.ball(cx, 29, tz, 4.4, 3.2, 4.4, copper, 14, 9);
    m.cylinder(cx, tz, 31.4, 34, 1.5, 0.45, 8, copper, false);
    m.ball(cx, 34.4, tz, 1.1, 0.9, 1.1, copper, 8, 6);
    m.cylinder(cx, tz, 35, 36.4, 0.3, 0, 6, copper, false);
    const gold: Look = { col: 0xffc83d, layer: L.WHITE };
    m.box(cx, 37.1, tz, 0.18, 2, 0.18, 0, gold);
    m.box(cx, 37.5, tz, 1, 0.18, 0.18, 0, gold);
    faceQuad(t, 's', 3.9, 7.1, 0, 4.6, 0.06, { col: 0x5a3822, layer: L.WOOD }, 0, 0, 1.4, 2);
    solidBox(t.x0, t.z0, t.x1, t.z1);
    foot(t.x0, t.z0, t.x1, t.z1, '#5fae96');
    // cemetery on the west side
    for (let gx = b.x0 + 5; gx < cx - 16; gx += 4)
      for (let gz = b.z0 + 8; gz < b.z1 - 12; gz += 4.6) {
        const g = mb(gx, gz);
        const stone = rng.pick([0x9a9a98, 0x6a6a70, 0xc7c2b6]);
        g.box(gx, 0.14, gz + 0.9, 1.2, 0.28, 2, 0, { col: stone, layer: L.CONCRETE });
        g.box(gx, 0.75, gz - 0.2, 1.1, 1.1, 0.24, 0, { col: stone, layer: L.CONCRETE });
        if (rng.chance(0.4)) {
          g.box(gx, 1.65, gz - 0.2, 0.12, 0.8, 0.12, 0, { col: 0x333338, layer: L.WHITE });
          g.box(gx, 1.8, gz - 0.2, 0.5, 0.12, 0.12, 0, { col: 0x333338, layer: L.WHITE });
        }
        if (rng.chance(0.3)) g.box(gx + 0.3, 0.4, gz + 0.6, 0.2, 0.28, 0.2, 0, { col: 0xff6a4a, layer: L.WHITE, mat: Mat.Bulb });
        col.circle(gx, gz, 0.6);
      }
    for (let gz = b.z0 + 8; gz < b.z1 - 8; gz += 12) {
      tree(cx + 22, gz, 1.1);
      tree(cx + 34, gz + 5, 1);
    }
    bench(cx + 13, b.z1 - 16, -Math.PI / 2);
    // churchyard wall with a gate towards the main street
    const wall = (x0: number, z0: number, x1: number, z1: number) => {
      const mm = mb((x0 + x1) / 2, (z0 + z1) / 2);
      mm.box((x0 + x1) / 2, 0.7, (z0 + z1) / 2, x1 - x0, 1.4, z1 - z0, 0, { col: 0xd5c7a6, layer: L.PLASTER });
      mm.box((x0 + x1) / 2, 1.45, (z0 + z1) / 2, x1 - x0 + 0.2, 0.16, z1 - z0 + 0.2, 0, { col: 0x8e3b2b, layer: L.TILES });
      solidBox(x0, z0, x1, z1);
    };
    wall(b.x0, b.z0, b.x1, b.z0 + 0.6);
    wall(b.x0, b.z1 - 0.6, cx - 8, b.z1);
    wall(cx + 8, b.z1 - 0.6, b.x1, b.z1);
    wall(b.x0, b.z0 + 0.6, b.x0 + 0.6, b.z1 - 0.6);
    wall(b.x1 - 0.6, b.z0 + 0.6, b.x1, b.z1 - 30);
    wall(b.x1 - 0.6, b.z1 - 20, b.x1, b.z1 - 0.6);
    lamps.push({ x: cx, z: t.z1 + 6, r: 13, c: [1, 0.85, 0.6], i: 0.85 });
    place('kostel', 'Kostel sv. Havrana', cx, b.z1 - 8);
  };

  const cemetery = (b: Rect) => {
    const cx = 368;
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    ground(cx - 4, b.z0 + 20, cx + 4, b.z1, Surf.Cobble, 0.02);
    const wx0 = b.x0 + 8, wx1 = b.x1 - 8, wz0 = b.z0 + 24, wz1 = b.z1 - 3;
    const wall = (x0: number, z0: number, x1: number, z1: number) => {
      const mm = mb((x0 + x1) / 2, (z0 + z1) / 2);
      mm.box((x0 + x1) / 2, 0.6, (z0 + z1) / 2, x1 - x0, 1.2, z1 - z0, 0, { col: 0xc9b99a, layer: L.BRICK });
      mm.box((x0 + x1) / 2, 1.25, (z0 + z1) / 2, x1 - x0 + 0.2, 0.14, z1 - z0 + 0.2, 0, { col: 0x6a6660, layer: L.CONCRETE });
      solidBox(x0, z0, x1, z1);
      foot(x0, z0, x1, z1, '#8b8478');
    };
    wall(wx0, wz0, wx1, wz0 + 0.5);
    wall(wx0, wz1 - 0.5, cx - 6, wz1);
    wall(cx + 6, wz1 - 0.5, wx1, wz1);
    wall(wx0, wz0 + 0.5, wx0 + 0.5, wz1 - 0.5);
    wall(wx1 - 0.5, wz0 + 0.5, wx1, wz1 - 0.5);
    for (let z = wz0 + 5; z < wz1 - 5; z += 6.5)
      for (let x = wx0 + 4; x < wx1 - 3; x += 4.2) {
        if (Math.abs(x - cx) < 6.5) continue;
        const m = mb(x, z);
        const stone = { col: rng.pick([0xc9c6be, 0xa29f98, 0x6a6b72, 0xe4dfd2]), layer: L.CONCRETE };
        // stone frame, then either soil or a polished slab inside it
        m.box(x, 0.1, z + 1.25, 1.55, 0.2, 2.35, 0, stone);
        const slab = rng.chance(0.35);
        m.box(x, 0.22, z + 1.25, 1.22, 0.06, 2.02, 0, slab ? { col: rng.pick([0x3c3d44, 0x5a5358, 0x8a8a90]), layer: L.WHITE } : { col: 0x8a6a48, layer: L.DIRT });
        if (rng.chance(0.4)) {
          m.box(x, 0.95, z, 0.24, 1.9, 0.24, 0, stone);
          m.box(x, 1.35, z, 1.05, 0.24, 0.24, 0, stone);
        } else {
          m.box(x, 0.65, z, 1.2, 1.3, 0.34, 0, stone);
          m.cylinder(x, z, 1.3, 1.45, 0.42, 0.25, 8, stone);
        }
        if (rng.chance(0.45)) m.ball(x + 0.25, 0.4, z + 1.6, 0.34, 0.2, 0.34, { col: rng.pick([0xd8362c, 0xf0a020, 0xf2f0e8, 0xb03a90]), layer: L.WHITE }, 6, 4);
        if (rng.chance(0.3)) {
          m.cylinder(x - 0.35, z + 0.55, 0.22, 0.52, 0.11, 0.11, 6, { col: 0xb8251c, layer: L.WHITE });
          m.box(x - 0.35, 0.58, z + 0.55, 0.1, 0.12, 0.1, 0, { col: 0xffc060, layer: L.WHITE, mat: Mat.Lamp });
        }
        col.circle(x, z, 0.5);
      }
    // what the dead had to say for themselves
    board(wx0 + 13, 1.9, wz0 + 7, 7, 2.3, 'ŘÍKAL JSEM,\nŽE MI NENÍ DOBŘE', '#3a3b40', '#e8e4d8');
    board(cx + 13, 1.9, wz0 + 13.5, 5.6, 2.1, 'HNED JSEM\nZPÁTKY', '#3a3b40', '#e8e4d8');
    board(wx1 - 14, 1.9, wz0 + 7, 7, 2.3, 'KONEČNĚ TICHO\nOD MANŽELKY', '#3a3b40', '#e8e4d8');
    for (const x of [wx0 + 2.5, wx1 - 2.5]) for (let z = wz0 + 3; z < wz1; z += 11) spruce(x, z, 0.9);
    for (const sx of [-6, 6]) {
      mb(cx + sx, wz1).box(cx + sx, 1.9, wz1 - 0.25, 0.6, 3.8, 0.6, 0, { col: 0xc9b99a, layer: L.BRICK });
    }
    board(cx - 15, 2.2, wz1 + 0.6, 11, 3.2, 'HŘBITOV\nVOLNÁ MÍSTA', '#23362a', '#e9f0d8');
    lamp(cx - 8, wz1 + 1.5, 1, 0, true);
    lamp(cx + 8, wz1 + 1.5, -1, 0, true);
    place('hrbitov', 'Hřbitov', cx, wz0 + 14);
    fieldBlock({ x0: b.x0, z0: b.z0, x1: b.x1, z1: wz0 - 4 }, L.WHEAT);
  };

  const park = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    ground(cx - 2.5, b.z0, cx + 2.5, b.z1, Surf.Dirt, 0.02);
    ground(b.x0, cz + 18, b.x1, cz + 23, Surf.Dirt, 0.025);
    // pond
    const p: Rect = { x0: b.x0 + 10, z0: b.z0 + 14, x1: cx - 8, z1: cz + 10 };
    ground(p.x0, p.z0, p.x1, p.z1, Surf.Water, 0.05);
    const m = mb(p.x0, p.z0);
    const stone: Look = { col: 0xbdb3a2, layer: L.CONCRETE };
    m.box((p.x0 + p.x1) / 2, 0.15, p.z0, p.x1 - p.x0 + 1, 0.4, 1, 0, stone);
    m.box((p.x0 + p.x1) / 2, 0.15, p.z1, p.x1 - p.x0 + 1, 0.4, 1, 0, stone);
    m.box(p.x0, 0.15, (p.z0 + p.z1) / 2, 1, 0.4, p.z1 - p.z0, 0, stone);
    m.box(p.x1, 0.15, (p.z0 + p.z1) / 2, 1, 0.4, p.z1 - p.z0, 0, stone);
    solidBox(p.x0, p.z0, p.x1, p.z1);
    for (let i = 0; i < 5; i++) {
      const dx = rng.range(p.x0 + 3, p.x1 - 3), dz = rng.range(p.z0 + 3, p.z1 - 3), a = rng.range(0, 6.3);
      const d = mb(dx, dz);
      d.ball(dx, 0.22, dz, 0.45, 0.25, 0.32, { col: i ? 0x7a5a3a : 0xf6f6f0, layer: L.WHITE }, 7, 4);
      d.ball(dx + Math.cos(a) * 0.42, 0.45, dz + Math.sin(a) * 0.42, 0.18, 0.18, 0.18, { col: i ? 0x2f6b4a : 0xf6f6f0, layer: L.WHITE }, 6, 4);
    }
    // gazebo
    const gx = cx + 26, gz = cz - 16;
    const g = mb(gx, gz);
    g.cylinder(gx, gz, 0, 0.35, 5, 5, 8, { col: 0xc9bfae, layer: L.CONCRETE });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.cylinder(gx + Math.cos(a) * 4.3, gz + Math.sin(a) * 4.3, 0.3, 3.4, 0.16, 0.16, 6, { col: 0xfbf7ec, layer: L.PLASTER }, false);
      col.circle(gx + Math.cos(a) * 4.3, gz + Math.sin(a) * 4.3, 0.2);
    }
    g.cylinder(gx, gz, 3.4, 5.8, 5.3, 0, 8, { col: 0x9a3b2c, layer: L.TILES }, false);
    for (let i = 0; i < 46; i++) {
      const x = rng.range(b.x0 + 3, b.x1 - 3), z = rng.range(b.z0 + 3, b.z1 - 3);
      if (Math.abs(x - cx) < 5 || (z > cz + 15 && z < cz + 26) || (x > p.x0 - 3 && x < p.x1 + 3 && z > p.z0 - 3 && z < p.z1 + 3) || Math.hypot(x - gx, z - gz) < 9) continue;
      if (rng.chance(0.2)) spruce(x, z, rng.range(0.8, 1.1));
      else tree(x, z, rng.range(0.75, 1.25));
    }
    for (let z = b.z0 + 8; z < b.z1 - 5; z += 17) {
      bench(cx + 4, z, -Math.PI / 2);
      lamp(cx - 4, z + 8, 1, 0, true);
    }
    for (let i = 0; i < 40; i++) bush(rng.range(b.x0 + 2, b.x1 - 2), rng.pick([b.z0 + 2, b.z1 - 2]), rng.range(0.6, 1));
    walks.push({ pts: [[cx, b.z0 + 2], [cx, cz + 20.5], [b.x1 - 3, cz + 20.5], [cx, cz + 20.5], [cx, b.z1 - 2], [cx, cz + 20.5], [b.x0 + 3, cz + 20.5], [cx, cz + 20.5]] });
    place('park', 'Park', cx, cz);
  };

  const parkingLot = (r: Rect, chance = 0.55) => {
    ground(r.x0, r.z0, r.x1, r.z1, Surf.Road, 0.02);
    for (let x = r.x0 + 0.5; x <= r.x1; x += 3.2) {
      mark(x, r.z0 + 0.3, x + 0.14, r.z0 + 5.2, 0.03);
      if (x + 3.2 <= r.x1 && rng.chance(chance)) parking.push({ x: x + 1.65, z: r.z0 + 2.8, a: rng.chance(0.5) ? Math.PI / 2 : -Math.PI / 2 });
    }
  };

  const sidliste = (b: Rect, variant: number) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    const w = b.x1 - b.x0, d = b.z1 - b.z0;
    const floorsA = rng.int(5, 8), floorsB = rng.int(5, 7);
    if (variant % 2 === 0) {
      panelak({ x0: b.x0 + 6, z0: b.z0 + 8, x1: b.x1 - 8, z1: b.z0 + 19 }, floorsA);
      panelak({ x0: b.x1 - 17, z0: b.z0 + 32, x1: b.x1 - 6, z1: b.z1 - 16 }, floorsB);
      parkingLot({ x0: b.x0 + 6, z0: b.z0 + 27, x1: b.x1 - 26, z1: b.z0 + 40 });
      ground(b.x0, b.z0 + 36, b.x1 - 20, b.z0 + 41, Surf.Road, 0.025);
    } else {
      panelak({ x0: b.x0 + 8, z0: b.z0 + 6, x1: b.x0 + 19, z1: b.z0 + d * 0.66 }, floorsA);
      panelak({ x0: b.x0 + 30, z0: b.z0 + d * 0.5, x1: b.x1 - 6, z1: b.z0 + d * 0.5 + 11 }, floorsB);
      parkingLot({ x0: b.x0 + 30, z0: b.z0 + 8, x1: b.x1 - 6, z1: b.z0 + 21 });
      ground(b.x0 + 26, b.z0, b.x0 + 31, b.z0 + 22, Surf.Road, 0.025);
    }
    // playground
    const px = variant % 2 === 0 ? b.x0 + 20 : b.x0 + w * 0.6, pz = b.z1 - 16;
    ground(px - 10, pz - 8, px + 10, pz + 8, Surf.Dirt, 0.03, { col: 0xf3dca6, layer: L.DIRT, mat: Mat.Soft });
    const m = mb(px, pz);
    const red: Look = { col: 0xd4433a, layer: L.WHITE };
    for (const sx of [-6, -1]) m.box(px + sx, 1.3, pz - 3, 0.16, 2.6, 0.16, 0, red);
    m.box(px - 3.5, 2.6, pz - 3, 5.2, 0.14, 0.14, 0, red);
    for (const sx of [-4.6, -2.4]) m.box(px + sx, 0.7, pz - 3, 0.7, 0.1, 0.35, 0, { col: 0x2f62c9, layer: L.WHITE });
    m.quad([px + 3, 0.2, pz + 3], [px + 4.2, 0.2, pz + 3], [px + 4.2, 1.8, pz], [px + 3, 1.8, pz], { col: 0xf2c12e, layer: L.METAL });
    m.box(px + 3.6, 0.9, pz - 0.4, 1.3, 1.8, 0.8, 0, { col: 0x2f9a4a, layer: L.PLASTER });
    m.box(px - 4, 0.15, pz + 3.5, 3.4, 0.3, 3.4, 0, { col: 0xb98a55, layer: L.WOOD });
    containers(b.x0 + 3, b.z1 - 4);
    for (let i = 0; i < 16; i++) {
      const x = rng.range(b.x0 + 3, b.x1 - 3), z = rng.range(b.z0 + 3, b.z1 - 3);
      if (!col.solid(x, z, 3.5) && surf[Math.floor(z) * WORLD + Math.floor(x)] === Surf.Grass) tree(x, z, rng.range(0.7, 1));
    }
    bench(px + 8, pz - 6);
    lamp(px - 9, pz + 7, 1, 0);
    lamp(b.x0 + 3, b.z0 + 3, 1, 1);
    lamp(b.x1 - 3, b.z0 + 26, -1, 0);
  };

  const hospital = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    const cx = (b.x0 + b.x1) / 2;
    house({ x0: b.x0 + 14, z0: b.z0 + 8, x1: b.x1 - 14, z1: b.z0 + 24 }, { h: 14, color: 0xf7f7f2, roof: 'flat', layer: L.PANEL, floorH: 3.4, doorFace: 's', bay: 3 });
    house({ x0: b.x0 + 14, z0: b.z0 + 24, x1: b.x0 + 30, z1: b.z0 + 46 }, { h: 10.4, color: 0xdff0e8, roof: 'flat', layer: L.PANEL, floorH: 3.4 });
    board(cx, 15, b.z0 + 23, 16, 4, 'NEMOCNICE\nVSTUP NA VLASTNÍ RIZIKO', '#f4f4ee', '#177a3c');
    const m = mb(cx, b.z0 + 14);
    m.box(cx, 14.4, b.z0 + 13, 6, 0.3, 1.8, 0, { col: 0x21a34e, layer: L.WHITE, mat: Mat.Bulb });
    m.box(cx, 14.4, b.z0 + 13, 1.8, 0.3, 6, 0, { col: 0x21a34e, layer: L.WHITE, mat: Mat.Bulb });
    parkingLot({ x0: b.x0 + 34, z0: b.z0 + 36, x1: b.x1 - 6, z1: b.z0 + 50 }, 0.4);
    ground(cx - 4, b.z0 + 24, cx + 4, b.z1, Surf.Road, 0.02);
    parking.push({ x: cx + 8, z: b.z0 + 29, a: 0, type: 'sanitka' });
    for (let x = b.x0 + 6; x < b.x1; x += 11) if (Math.abs(x - cx) > 8) tree(x, b.z1 - 5, 0.9);
    place('nemocnice', 'Nemocnice', cx, b.z0 + 31);
  };

  const police = (b: Rect) => {
    oldTown({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z0 + 48 }, { names: { n: 'VEČERKA' } });
    ground(b.x0, b.z0 + 48, b.x1, b.z1, Surf.Concrete);
    const st: Rect = { x0: b.x0 + 8, z0: b.z0 + 58, x1: b.x0 + 44, z1: b.z0 + 72 };
    house(st, { h: 10.6, color: 0xdfe8f2, roof: 'flat', layer: L.HOUSE, floorH: 3.4, bay: 3, doorFace: 's' });
    awningSign((st.x0 + st.x1) / 2, st.z1, 's', 9, 'POMÁHAT A VYBÍRAT', '#10306e', '#ffffff', 3.3);
    board((st.x0 + st.x1) / 2, 11.6, st.z1 - 2, 14, 2.6, 'POLICIE', '#10306e', '#ffffff');
    lamps.push({ x: (st.x0 + st.x1) / 2, z: st.z1 + 3, r: 9, c: [0.45, 0.6, 1], i: 1 });
    parkingLot({ x0: b.x0 + 52, z0: b.z0 + 58, x1: b.x0 + 84, z1: b.z0 + 70 }, 0);
    for (const k of [1, 4, 7]) parking.push({ x: b.x0 + 52.5 + k * 3.2 + 1.65, z: b.z0 + 60.8, a: Math.PI / 2, type: 'policie' });
    place('policie', 'Obvodní oddělení', (st.x0 + st.x1) / 2, st.z1 + 8);
    for (let x = b.x0 + 52; x < b.x1 - 4; x += 12) tree(x, b.z1 - 5, 0.8);
  };

  const school = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    house({ x0: b.x0 + 6, z0: b.z0 + 6, x1: b.x1 - 6, z1: b.z0 + 20 }, { h: 10.8, color: 0xf2c879, roof: 'hip', layer: L.OLD, floorH: 3.5, doorFace: 's', roofColor: 0x9a3b2c });
    board((b.x0 + b.x1) / 2, 11.6, b.z0 + 20.6, 12, 2.2, 'ZÁKLADNÍ ŠKOLA', '#27506b');
    const r: Rect = { x0: b.x0 + 14, z0: b.z0 + 38, x1: b.x1 - 14, z1: b.z1 - 14 };
    ground(r.x0, r.z0, r.x1, r.z1, Surf.Concrete, 0.02, { col: 0xd9735a, layer: L.CONCRETE, mat: Mat.Ground });
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    mark(r.x0 + 1, r.z0 + 1, r.x1 - 1, r.z0 + 1.2, 0.03);
    mark(r.x0 + 1, r.z1 - 1.2, r.x1 - 1, r.z1 - 1, 0.03);
    mark(r.x0 + 1, r.z0 + 1, r.x0 + 1.2, r.z1 - 1, 0.03);
    mark(r.x1 - 1.2, r.z0 + 1, r.x1 - 1, r.z1 - 1, 0.03);
    mark(cx - 0.1, r.z0 + 1, cx + 0.1, r.z1 - 1, 0.03);
    const m = mb(cx, cz);
    const white: Look = { col: 0xf4f4f4, layer: L.WHITE };
    for (const gx of [r.x0 + 2, r.x1 - 2]) {
      for (const dz of [-3.6, 3.6]) {
        m.box(gx, 1.2, cz + dz, 0.16, 2.4, 0.16, 0, white);
        col.circle(gx, cz + dz, 0.12);
      }
      m.box(gx, 2.4, cz, 0.16, 0.16, 7.4, 0, white);
    }
    for (let x = b.x0 + 4; x < b.x1; x += 10) tree(x, b.z1 - 5, 0.9);
    place('skola', 'Základní škola', cx, b.z0 + 28);
  };

  const fieldBlock = (b: Rect, layer: number, c = 0xffffff) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    const r = inset(b, 3);
    ground(r.x0, r.z0, r.x1, r.z1, Surf.Field, 0.03, { layer, col: c, mat: Mat.Soft }, 6);
    // low crops as tufts so the field has some depth
    for (let i = 0; i < ((r.x1 - r.x0) * (r.z1 - r.z0)) / 22; i++) {
      const x = rng.range(r.x0 + 1, r.x1 - 1), z = rng.range(r.z0 + 1, r.z1 - 1), h = rng.range(0.35, 0.6);
      if (layer === L.RAPE) crop(x, z, h, 0x4f7020, 0xffe93c);
      else crop(x, z, h, 0xa5803a, 0xffe79a);
    }
  };

  const forest = (b: Rect, n: number, broad = 0.25) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    for (let i = 0; i < n; i++) {
      const x = rng.range(b.x0 + 3, b.x1 - 3), z = rng.range(b.z0 + 3, b.z1 - 3);
      if (col.solid(x, z, 2)) continue;
      if (rng.chance(broad)) tree(x, z, rng.range(0.8, 1.2));
      else spruce(x, z, rng.range(0.8, 1.35));
    }
  };

  const hall = (r: Rect, h: number, wallCol: number, name?: string) => {
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const m = mb(cx, cz);
    m.walls(r.x0, r.z0, r.x1, r.z1, 0, h, { col: wallCol, layer: L.FACTORY, mat: Mat.Windows }, 6, h, rng.int(0, 90));
    const n = Math.max(2, Math.round((r.z1 - r.z0) / 7));
    const d = (r.z1 - r.z0) / n;
    for (let i = 0; i < n; i++) {
      const z0 = r.z0 + i * d, z1 = z0 + d;
      m.quad([r.x0, h, z1], [r.x1, h, z1], [r.x1, h + 2.6, z0 + 0.3], [r.x0, h + 2.6, z0 + 0.3], { col: 0x9fb0ba, layer: L.METAL }, 0, 0, (r.x1 - r.x0) / 3, d / 3);
      m.quad([r.x1, h, z0], [r.x0, h, z0], [r.x0, h + 2.6, z0 + 0.3], [r.x1, h + 2.6, z0 + 0.3], { col: 0xbfd8e8, layer: L.OLD, mat: Mat.Windows }, i * 9, 0, i * 9 + Math.round((r.x1 - r.x0) / 2.5), 1);
      m.tri([r.x1, h, z1], [r.x1, h, z0], [r.x1, h + 2.6, z0 + 0.3], { col: wallCol, layer: L.PLASTER });
      m.tri([r.x0, h, z0], [r.x0, h, z1], [r.x0, h + 2.6, z0 + 0.3], { col: wallCol, layer: L.PLASTER });
    }
    faceQuad(r, 's', (r.x1 - r.x0) / 2 - 3, (r.x1 - r.x0) / 2 + 3, 0, 4.4, 0.06, { col: 0x5a646e, layer: L.METAL }, 0, 0, 2, 1.4);
    if (name) board(cx, h + 2.8, r.z1 - 0.5, Math.min(18, r.x1 - r.x0 - 2), 3, name, '#f2efe4', '#8a1f16');
    lamps.push({ x: cx, z: r.z1 + 3, r: 9, c: [1, 0.9, 0.7], i: 0.9 });
    solidBox(r.x0, r.z0, r.x1, r.z1);
    foot(r.x0, r.z0, r.x1, r.z1, '#8c9298');
  };
  const chimney = (x: number, z: number, h: number) => {
    const m = mb(x, z);
    m.cylinder(x, z, 0, h, 2.1, 1.35, 12, { col: 0xd8957a, layer: L.BRICK }, false);
    m.cylinder(x, z, h - 3, h - 1.6, 1.52, 1.47, 12, { col: 0xf2f0ea, layer: L.PLASTER }, false);
    m.cylinder(x, z, h - 1.6, h, 1.48, 1.42, 12, { col: 0xc4382c, layer: L.PLASTER }, false);
    m.cylinder(x, z, h - 0.1, h, 1.0, 1.0, 10, { col: 0x151515, layer: L.WHITE });
    col.circle(x, z, 2.1);
    smoke.push([x, h + 0.5, z], [x + 0.2, h + 0.7, z]);
    foot(x - 1.5, z - 1.5, x + 1.5, z + 1.5, '#b0563f');
  };
  const crates = (x: number, z: number, nx: number, nz: number) => {
    const cols = [0xc4513a, 0x3a6ea8, 0x3f8a58, 0xd89b2c, 0x8a8f96];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const bx = x + i * 6.6, bz = z + j * 2.9;
        const m = mb(bx, bz);
        const levels = rng.int(1, 2);
        for (let k = 0; k < levels; k++) m.box(bx, 1.3 + k * 2.6, bz, 6.2, 2.55, 2.5, 0, { col: rng.pick(cols), layer: L.METAL });
        solidBox(bx - 3.1, bz - 1.25, bx + 3.1, bz + 1.25);
        foot(bx - 3.1, bz - 1.25, bx + 3.1, bz + 1.25, '#a4705a');
      }
  };
  const industrialFence = (b: Rect) => {
    const post = (x0: number, z0: number, x1: number, z1: number) => {
      fence(x0, z0, x1, z1, 0x7d848c, 1.5);
      solidBox(Math.min(x0, x1) - 0.1, Math.min(z0, z1) - 0.1, Math.max(x0, x1) + 0.1, Math.max(z0, z1) + 0.1);
    };
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    post(b.x0, b.z0, cx - 7, b.z0); post(cx + 7, b.z0, b.x1, b.z0);
    post(b.x0, b.z1, cx - 7, b.z1); post(cx + 7, b.z1, b.x1, b.z1);
    post(b.x0, b.z0, b.x0, cz - 7); post(b.x0, cz + 7, b.x0, b.z1);
    post(b.x1, b.z0, b.x1, cz - 7); post(b.x1, cz + 7, b.x1, b.z1);
  };

  const industry = (b: Rect, variant: number) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Concrete);
    const f = inset(b, 1.5);
    industrialFence(f);
    const w = f.x1 - f.x0, d = f.z1 - f.z0;
    if (variant % 2 === 0) {
      hall({ x0: f.x0 + 6, z0: f.z0 + 8, x1: f.x0 + w * 0.62, z1: f.z0 + d * 0.42 }, 7.5, 0xcfd6da);
      chimney(f.x0 + w * 0.82, f.z0 + 16, 30);
      crates(f.x0 + 12, f.z0 + d * 0.68, 3, 2);
      for (let i = 0; i < 3; i++) {
        const sx = f.x0 + w * 0.7 + i * 7, sz = f.z0 + d * 0.74;
        const m = mb(sx, sz);
        m.cylinder(sx, sz, 0, 8, 2.8, 2.8, 12, { col: 0xdfe3e6, layer: L.METAL });
        m.cylinder(sx, sz, 8, 9.4, 2.8, 0.3, 12, { col: 0xaab0b6, layer: L.METAL }, false);
        col.circle(sx, sz, 2.8);
        foot(sx - 2.4, sz - 2.4, sx + 2.4, sz + 2.4, '#c9ced4');
      }
    } else {
      hall({ x0: f.x0 + 10, z0: f.z0 + d * 0.5, x1: f.x1 - 10, z1: f.z0 + d * 0.82 }, 8, 0xd8c9ae);
      crates(f.x0 + 12, f.z0 + 9, 4, 2);
      chimney(f.x1 - 10, f.z0 + 12, 24);
    }
    lamp(f.x0 + 4, f.z0 + 4, 1, 1);
    lamp(f.x1 - 4, f.z1 - 4, -1, -1);
    lamp(f.x0 + 4, f.z1 - 4, 1, -1);
  };

  const garage = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Concrete);
    const g: Rect = { x0: b.x0 + 24, z0: b.z0 + 10, x1: b.x0 + 54, z1: b.z0 + 26 };
    const m = mb((g.x0 + g.x1) / 2, g.z1);
    house(g, { h: 6.5, color: 0xe2b35a, roof: 'flat', layer: L.FACTORY, floorH: 6.5, bay: 5 });
    faceQuad(g, 's', 5, 13, 0, 4.6, 0.08, { col: 0x1d1d22, layer: L.WHITE });
    faceQuad(g, 's', 17, 25, 0, 4.6, 0.08, { col: 0x9aa2aa, layer: L.METAL }, 0, 0, 2.6, 1.5);
    board((g.x0 + g.x1) / 2, 7.2, g.z1 - 1, 18, 3.2, 'AUTOSERVIS RUDA', '#1b1b20', '#ffcf3a');
    lamps.push({ x: g.x0 + 9, z: g.z1 + 3, r: 9, c: [1, 0.95, 0.8], i: 1.2 });
    for (const [tx, tz] of [[g.x1 + 3, g.z0 + 2], [g.x1 + 3, g.z0 + 5], [g.x1 + 5.5, g.z0 + 3.5], [g.x0 - 3, g.z0 + 2]] as const) {
      for (let k = 0; k < 4; k++) m.cylinder(tx, tz, k * 0.34, k * 0.34 + 0.3, 0.75, 0.75, 9, { col: 0x222226, layer: L.ASPHALT });
      col.circle(tx, tz, 0.8);
    }
    for (let i = 0; i < 4; i++) parking.push({ x: b.x0 + 62 + i * 3.6, z: b.z0 + 16, a: Math.PI / 2 });
    place('ruda', 'Autoservis Ruda', g.x0 + 21, g.z1 + 7);
    place('lakovna', 'Lakovna', g.x0 + 9, g.z1 + 6);
    crates(b.x0 + 14, b.z1 - 16, 3, 1);
    containers(b.x0 + 70, b.z1 - 6);
    lamp(b.x0 + 4, b.z0 + 4, 1, 1);
    lamp(b.x1 - 4, b.z1 - 4, -1, -1);
  };

  const factory = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Concrete);
    hall({ x0: b.x0 + 8, z0: b.z0 + 6, x1: b.x0 + 60, z1: b.z0 + 34 }, 9, 0xbfc7cc, 'KOCOUREK A SYN');
    chimney(b.x0 + 74, b.z0 + 14, 34);
    chimney(b.x0 + 84, b.z0 + 24, 27);
    crates(b.x0 + 14, b.z1 - 18, 3, 1);
    house({ x0: b.x0 + 66, z0: b.z1 - 32, x1: b.x0 + 86, z1: b.z1 - 20 }, { h: 7, color: 0xf4efe0, roof: 'hip', layer: L.HOUSE, doorFace: 's' });
    place('kocourek', 'Kancelář pana Kocourka', b.x0 + 76, b.z1 - 13);
    lamp(b.x0 + 4, b.z1 - 4, 1, -1);
    lamp(b.x0 + 62, b.z1 - 10, 1, -1);
  };

  const brewery = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Cobble);
    house({ x0: b.x0 + 8, z0: b.z0 + 16, x1: b.x0 + 48, z1: b.z0 + 36 }, { h: 10, color: 0xe7a983, roof: 'gable', layer: L.OLD, roofColor: 0x70402f, chimneys: 2, doorFace: 's', floorH: 3.4 });
    board(b.x0 + 28, 13.2, b.z0 + 30, 20, 3.4, 'PIVOVAR VRANÍ BROD', '#1f4a2a', '#ffd86a');
    chimney(b.x0 + 62, b.z0 + 24, 26);
    for (let i = 0; i < 3; i++) {
      const sx = b.x0 + 74 + (i % 2) * 8, sz = b.z0 + 18 + i * 8;
      const m = mb(sx, sz);
      m.cylinder(sx, sz, 0, 6.5, 2.7, 2.7, 12, { col: 0xd58a4a, layer: L.METAL });
      m.ball(sx, 6.5, sz, 2.7, 1.1, 2.7, { col: 0xe0a060, layer: L.METAL }, 10, 6);
      col.circle(sx, sz, 2.7);
    }
    for (let i = 0; i < 22; i++) {
      const bx = b.x0 + 12 + (i % 11) * 1.5, bz = b.z0 + 42 + Math.floor(i / 11) * 1.5;
      mb(bx, bz).cylinder(bx, bz, 0, 1.1, 0.62, 0.62, 9, { col: 0xb07a45, layer: L.WOOD });
    }
    solidBox(b.x0 + 11.3, b.z0 + 41.3, b.x0 + 27.8, b.z0 + 44.2);
    // stacks of barrels waiting for somebody thirsty
    for (const [bx, bz, n] of [[b.x0 + 9, b.z0 + 52, 4], [b.x0 + 14, b.z0 + 58, 3], [b.x0 + 68, b.z0 + 44, 4]] as const) {
      const m = mb(bx, bz);
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < n - row; i++) m.cylinder(bx + i * 1.35 + row * 0.67, bz, row * 1.1, row * 1.1 + 1.05, 0.62, 0.62, 9, { col: row ? 0x9a6a3c : 0xb07a45, layer: L.WOOD });
      solidBox(bx - 0.65, bz - 0.65, bx + (n - 1) * 1.35 + 0.65, bz + 0.65);
    }
    board(b.x0 + 24, 2.2, b.z0 + 62, 9, 2.6, 'VSTUP JEN STŘÍZLIVÝM\n(ZATÍM NIKDO NEPROŠEL)', '#4a2a16', '#ffe9b0');
    place('pivovar', 'Pivovar', b.x0 + 46, b.z0 + 54);
    lamp(b.x0 + 6, b.z1 - 6, 1, -1, true);
    lamp(b.x0 + 60, b.z1 - 6, 1, -1, true);
    for (let x = b.x0 + 4; x < b.x1; x += 9) spruce(x, b.z0 + 5, 1.1);
  };

  const station = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    ground(b.x0 + 6, b.z0, b.x1 - 6, RAIL_Z - 26, Surf.Cobble, 0.02);
    const st: Rect = { x0: b.x0 + 34, z0: RAIL_Z - 26, x1: b.x0 + 78, z1: RAIL_Z - 14 };
    house(st, { h: 7.8, color: 0xf6c64f, roof: 'gable', axis: 'x', layer: L.OLD, roofColor: 0xa4402b, doorFace: 'n', floorH: 3.6, chimneys: 3 });
    house({ x0: st.x0 + 17, z0: st.z0 - 2, x1: st.x0 + 27, z1: st.z1 }, { h: 10, color: 0xf9d570, roof: 'hip', layer: L.OLD, roofColor: 0x8a3525, floorH: 3.4 });
    board((st.x0 + st.x1) / 2, 11.5, st.z1 - 3, 18, 3, 'VRANÍ BROD', '#1b2f55', '#ffffff');
    awningSign((st.x0 + st.x1) / 2 - 12, st.z0, 'n', 8, 'NÁDRAŽÍ', '#1b2f55', '#ffffff');
    const pz = RAIL_Z - 8;
    ground(b.x0 + 4, pz - 2.5, b.x1 - 4, RAIL_Z - 4, Surf.Concrete, 0.12);
    for (let x = b.x0 + 16; x < b.x1 - 10; x += 16) {
      bench(x, pz - 1, 0);
      lamp(x + 8, pz - 1.8, 0, 1, true);
    }
    parkingLot({ x0: b.x0 + 84, z0: b.z0 + 12, x1: b.x1 - 6, z1: b.z0 + 25 }, 0.4);
    parking.push({ x: b.x0 + 28, z: b.z0 + 10, a: 0, type: 'taxi' });
    parking.push({ x: b.x0 + 20, z: b.z0 + 10, a: 0, type: 'taxi' });
    place('nadrazi', 'Nádraží', (st.x0 + st.x1) / 2, st.z0 - 8);
    // the town's proudest monument
    {
      const px = b.x0 + 13, pz2 = b.z0 + 23;
      const m = mb(px, pz2);
      const stone: Look = { col: 0xcfc8b8, layer: L.CONCRETE };
      m.box(px, 0.35, pz2, 4.4, 0.7, 4.4, 0, stone);
      m.box(px, 1.0, pz2, 3.0, 0.6, 3.0, 0, stone);
      m.cylinder(px, pz2, 1.3, 4.6, 0.3, 0.22, 8, { col: 0x3a3d42, layer: L.METAL });
      m.cylinder(px, pz2, 4.6, 4.9, 1.35, 1.35, 16, { col: 0xf2eee0, layer: L.WHITE });
      m.box(px, 4.94, pz2 - 0.35, 0.14, 0.04, 0.9, 0, { col: 0x222226, layer: L.WHITE });
      m.box(px + 0.3, 4.94, pz2, 0.7, 0.04, 0.14, 0, { col: 0x222226, layer: L.WHITE });
      solidBox(px - 2.2, pz2 - 2.2, px + 2.2, pz2 + 2.2);
      board(px, 1.5, pz2 + 4, 8, 2.3, 'PAMÁTNÍK\nZPOŽDĚNÉMU VLAKU', '#2a3550', '#ffffff');
      bench(px - 5.5, pz2 + 1, Math.PI / 2);
      bench(px + 5.5, pz2 + 1, -Math.PI / 2);
    }
    for (let x = b.x0 + 8; x < b.x0 + 32; x += 8) tree(x, st.z0 + 4, 1);
  };

  const meadow = (b: Rect) => {
    ground(b.x0, b.z0, b.x1, b.z1, Surf.Grass);
    for (let i = 0; i < ((b.x1 - b.x0) * (b.z1 - b.z0)) / 420; i++) {
      const x = rng.range(b.x0 + 3, b.x1 - 3), z = rng.range(b.z0 + 3, b.z1 - 3);
      if (col.solid(x, z, 2)) continue;
      if (rng.chance(0.5)) tree(x, z, rng.range(0.6, 1));
      else bush(x, z, rng.range(0.7, 1.3));
    }
  };

  /** the two banks of the river column */
  const riverside = (b: Rect, row: number) => {
    const west: Rect = { x0: b.x0, z0: b.z0, x1: RIVER.x0 - QUAY, z1: b.z1 };
    const east: Rect = { x0: RIVER.x1 + QUAY, z0: b.z0, x1: b.x1, z1: b.z1 };
    ground(west.x0, west.z0, west.x1, west.z1, Surf.Grass);
    ground(east.x0, east.z0, east.x1, east.z1, Surf.Grass);
    if (row >= 1 && row <= 4) {
      // little houses facing the street on the west bank, promenade on the east
      for (let z = b.z0 + 4; z + 12 < b.z1; z += 16) {
        house({ x0: west.x0 + 2, z0: z, x1: west.x0 + 13, z1: z + 10 }, {
          h: rng.chance(0.5) ? 6.4 : 9.6, color: rng.pick(PASTEL), roof: rng.chance(0.7) ? 'gable' : 'hip', axis: 'z', doorFace: 'w', layer: rng.chance(0.5) ? L.HOUSE : L.OLD,
        });
        tree(west.x1 - 6, z + 6, rng.range(0.8, 1.1));
      }
      ground(east.x0 + 2, b.z0, east.x0 + 7, b.z1, Surf.Sidewalk, 0.02);
      for (let z = b.z0 + 6; z < b.z1 - 4; z += 14) {
        bench(east.x0 + 1.6, z, Math.PI / 2);
        lamp(east.x0 + 7.6, z + 7, -1, 0, true);
        tree(east.x0 + 14 + rng.range(-2, 6), z, rng.range(0.9, 1.2));
        if (rng.chance(0.5)) tree(east.x0 + 24, z + 5, 1);
      }
      walks.push({ pts: [[east.x0 + 4.5, b.z0 + 1], [east.x0 + 4.5, b.z1 - 1]] });
    } else {
      meadow(west);
      meadow(east);
    }
  };

  // ---------- layout of the blocks ----------
  const bx = (i: number): [number, number] => [i === 0 ? 0 : VS[i - 1].c + half(VS[i - 1]), i === 6 ? WORLD : VS[i].c - half(VS[i])];
  const bz = (j: number): [number, number] => [j === 0 ? 0 : HS[j - 1].c + half(HS[j - 1]), j === 6 ? WORLD : HS[j].c - half(HS[j])];
  const block = (i: number, j: number): Rect => ({ x0: bx(i)[0], x1: bx(i)[1], z0: bz(j)[0], z1: bz(j)[1] });
  const rural = (i: number, j: number) => j === 0 || j === 6 && i !== 4;

  // grass under everything, so there are never holes between blocks
  ground(0, 0, RIVER.x0 - QUAY, WORLD, Surf.Grass, -0.02);
  ground(RIVER.x1 + QUAY, 0, WORLD, WORLD, Surf.Grass, -0.02);

  // streets
  for (const s of VS) {
    const z1 = s.c === 312 ? 784 : HS[5].c + half(HS[5]);
    ground(s.c - s.w / 2, 12, s.c + s.w / 2, z1, Surf.Road);
  }
  for (const s of HS) {
    const spans: [number, number][] = BRIDGES.includes(s.c) ? [[12, WORLD - 12]] : [[12, RIVER.x0 - QUAY], [RIVER.x1 + QUAY, WORLD - 12]];
    for (const [a, b] of spans) ground(a, s.c - s.w / 2, b, s.c + s.w / 2, Surf.Road, 0.002);
  }

  // sidewalk strips around every block
  for (let j = 0; j < 7; j++)
    for (let i = 0; i < 7; i++) {
      const b = block(i, j);
      const s = rural(i, j) ? Surf.Grass : Surf.Sidewalk;
      const y = s === Surf.Sidewalk ? 0.11 : 0.001;
      const strips: Rect[] = [];
      const xl = i > 0 ? SW : 0, xr = i < 6 ? SW : 0;
      if (j > 0) strips.push({ x0: b.x0 - xl, z0: b.z0 - SW, x1: b.x1 + xr, z1: b.z0 });
      if (j < 6) strips.push({ x0: b.x0 - xl, z0: b.z1, x1: b.x1 + xr, z1: b.z1 + SW });
      if (i > 0) strips.push({ x0: b.x0 - SW, z0: b.z0, x1: b.x0, z1: b.z1 });
      if (i < 6) strips.push({ x0: b.x1, z0: b.z0, x1: b.x1 + SW, z1: b.z1 });
      for (const r of strips) {
        const parts: Rect[] = i === 1 ? [{ ...r, x1: Math.min(r.x1, RIVER.x0 - QUAY) }, { ...r, x0: Math.max(r.x0, RIVER.x1 + QUAY) }] : [r];
        for (const p of parts) {
          if (p.x1 - p.x0 < 0.1) continue;
          // a country road has no kerb, only a worn edge (the block is on the other side of the strip)
          ground(p.x0, p.z0, p.x1, p.z1, s, y, undefined, undefined, true, s === Surf.Grass
            ? (x, z) => (x > b.x0 - 0.1 && x < b.x1 + 0.1 && z > b.z0 - 0.1 && z < b.z1 + 0.1 ? 0 : 0.7) : undefined);
        }
      }
      // curbs
      if (s === Surf.Sidewalk) {
        const curb: Look = { col: 0xc9c5bc, layer: L.CONCRETE };
        const lines: [number, number, number, number][] = [];
        if (j > 0) lines.push([b.x0 - xl, b.z0 - SW, b.x1 + xr, b.z0 - SW]);
        if (j < 6) lines.push([b.x0 - xl, b.z1 + SW, b.x1 + xr, b.z1 + SW]);
        if (i > 0) lines.push([b.x0 - SW, b.z0 - (j > 0 ? SW : 0), b.x0 - SW, b.z1 + (j < 6 ? SW : 0)]);
        if (i < 6) lines.push([b.x1 + SW, b.z0 - (j > 0 ? SW : 0), b.x1 + SW, b.z1 + (j < 6 ? SW : 0)]);
        for (const [ax, az, cx, cz] of lines) {
          const segs: [number, number][] = i === 1 && az === cz ? [[ax, RIVER.x0 - QUAY], [RIVER.x1 + QUAY, cx]] : [[ax, cx]];
          for (const [sa, sb] of segs) {
            if (az === cz) {
              for (let x = sa; x < sb; x += 24) {
                const e = Math.min(sb, x + 24);
                mb((x + e) / 2, az).box((x + e) / 2, 0.06, az, e - x, 0.12, 0.22, 0, curb);
              }
            } else
              for (let z = az; z < cz; z += 24) {
                const e = Math.min(cz, z + 24);
                mb(ax, (z + e) / 2).box(ax, 0.06, (z + e) / 2, 0.22, 0.12, e - z, 0, curb);
              }
          }
        }
      }
    }

  // road markings, crossings, tram tracks, lamps
  const xs = VS.map((s) => s.c), zs = HS.map((s) => s.c);
  // (bright steel in the middle of a dark groove)
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const m = mb((x0 + x1) / 2, (z0 + z1) / 2), along = x1 - x0 > z1 - z0, side = 0.07;
    m.flat(x0 - (along ? 0 : side), z0 - (along ? side : 0), x1 + (along ? 0 : side), z1 + (along ? side : 0), 0.019, { col: 0x3a3b3e, layer: L.WHITE, mat: Mat.Ground }, 2);
    m.flat(x0, z0, x1, z1, 0.022, { col: 0xa9adb3, layer: L.WHITE, mat: Mat.Ground }, 2);
  };
  const crossingsX = (cx: number, s: typeof HS[number]) => {
    for (let z = s.c - s.w / 2 + 0.7; z < s.c + s.w / 2 - 0.5; z += 1.5) mark(cx - 1.5, z, cx + 1.5, z + 0.7);
  };
  const crossingsZ = (cz: number, s: typeof VS[number]) => {
    for (let x = s.c - s.w / 2 + 0.7; x < s.c + s.w / 2 - 0.5; x += 1.5) mark(x, cz - 1.5, x + 0.7, cz + 1.5);
  };
  for (const s of HS) {
    const stops = [12, ...xs, WORLD - 12];
    for (let k = 0; k < stops.length - 1; k++) {
      let a = stops[k], b = stops[k + 1];
      if (k > 0) a += VS[k - 1].w / 2 + SW;
      if (k < VS.length) b -= VS[k].w / 2 + SW;
      const bridge = BRIDGES.includes(s.c);
      const inRiver = k === 1 && !bridge;
      if (!inRiver) {
        for (let x = a + 1; x < b - 3; x += 7) {
          mark(x, s.c - (s.tram ? s.w / 2 - 0.5 : 0.09), x + 3.4, s.c - (s.tram ? s.w / 2 - 0.68 : -0.09));
          if (s.tram) mark(x, s.c + s.w / 2 - 0.68, x + 3.4, s.c + s.w / 2 - 0.5);
        }
      }
      if (k > 0 && !(k === 2 && !bridge)) crossingsX(a - 1.6, s);
      if (k < VS.length && !(k === 1 && !bridge)) crossingsX(b + 1.6, s);
      for (let x = a + 8; x < b - 6; x += 27) {
        if (x > RIVER.x0 - 7 && x < RIVER.x1 + 7 && !bridge) continue;
        lamp(x, s.c - s.w / 2 - 0.8, 0, 1);
        if (x + 13 < b - 4 && !(x + 13 > RIVER.x0 - 7 && x + 13 < RIVER.x1 + 7 && !bridge)) lamp(x + 13, s.c + s.w / 2 + 0.8, 0, -1);
      }
    }
  }
  for (const s of VS) {
    const stops = [12, ...zs, s.c === 312 ? 784 : HS[5].c + half(HS[5])];
    for (let k = 0; k < stops.length - 1; k++) {
      let a = stops[k], b = stops[k + 1];
      if (k > 0) a += HS[k - 1].w / 2 + SW;
      if (k < HS.length) b -= HS[k].w / 2 + SW;
      for (let z = a + 1; z < b - 3; z += 7) {
        if (Math.abs(z + 1.7 - RAIL_Z) < 9) continue;
        mark(s.c - (s.tram ? s.w / 2 - 0.5 : 0.09), z, s.c - (s.tram ? s.w / 2 - 0.68 : -0.09), z + 3.4);
        if (s.tram) mark(s.c + s.w / 2 - 0.68, z, s.c + s.w / 2 - 0.5, z + 3.4);
      }
      if (k > 0 && k < 7) crossingsZ(a - 1.6, s);
      if (k < HS.length) crossingsZ(b + 1.6, s);
      if (k > 0 && k < HS.length)
        for (let z = a + 12; z < b - 8; z += 30) {
          lamp(s.c - s.w / 2 - 0.8, z, 1, 0);
          lamp(s.c + s.w / 2 + 0.8, z + 15 < b - 4 ? z + 15 : z + 6, -1, 0);
        }
    }
  }
  // tram tracks along the loop
  for (const off of [-0.75, 0.62]) {
    rail(80 + off, 320, 80 + off + 0.13, 560);
    rail(680 + off, 320, 680 + off + 0.13, 560);
    rail(80, 320 + off, 680.7, 320 + off + 0.13);
    rail(80, 560 + off, 680.7, 560 + off + 0.13);
  }
  // tram stops
  const stopShelter = (x: number, z: number, face: 's' | 'n') => {
    const m = mb(x, z);
    const back = face === 's' ? -0.9 : 0.9;
    m.box(x, 2.6, z, 5, 0.14, 2.2, 0, { col: 0xc43a32, layer: L.METAL });
    m.box(x, 1.4, z + back, 4.6, 2.2, 0.1, 0, { col: 0x9fd0e8, layer: L.WHITE, mat: Mat.Glass });
    for (const sx of [-2.3, 2.3]) m.box(x + sx, 1.3, z + back, 0.14, 2.6, 0.14, 0, { col: 0x44444a, layer: L.WHITE });
    bench(x, z + back * 0.55, face === 's' ? 0 : Math.PI);
    solidBox(x - 2.4, z + back - 0.12, x + 2.4, z + back + 0.12);
    lamps.push({ x, z, r: 4.5, c: [0.9, 0.95, 1], i: 0.8 });
  };
  stopShelter(254, 320 - 8 - 2.1, 's');
  stopShelter(470, 320 + 8 + 2.1, 'n');
  stopShelter(368, 560 + 7.5 + 2.1, 'n');
  stopShelter(628, 320 - 8 - 2.1, 's');

  // ---------- river ----------
  {
    const bankLook: Look = { col: 0xb9ab96, layer: L.CHURCH };
    const quayLook: Look = { col: 0xd9d0c0, layer: L.SIDEWALK, mat: Mat.Ground };
    ground(RIVER.x0, 0, RIVER.x1, WORLD, Surf.Water, -1.3);
    // (lower than the roads that go over the bridges)
    ground(RIVER.x0 - QUAY, 0, RIVER.x0, WORLD, Surf.Sidewalk, 0.001, quayLook, 2.4);
    ground(RIVER.x1, 0, RIVER.x1 + QUAY, WORLD, Surf.Sidewalk, 0.001, quayLook, 2.4);
    for (let z = 0; z < WORLD; z += 24) {
      const m = mb(RIVER.x0, z), m2 = mb(RIVER.x1, z);
      m.quad([RIVER.x0, -1.6, z + 24], [RIVER.x0, -1.6, z], [RIVER.x0, 0.01, z], [RIVER.x0, 0.01, z + 24], bankLook, 0, 0, 6, 0.6);
      m2.quad([RIVER.x1, -1.6, z], [RIVER.x1, -1.6, z + 24], [RIVER.x1, 0.01, z + 24], [RIVER.x1, 0.01, z], bankLook, 0, 0, 6, 0.6);
    }
    // bridges with railings, water is an obstacle everywhere else
    const gaps = BRIDGES.map((c) => HS.find((s) => s.c === c)!).map((s) => [s.c - half(s), s.c + half(s)] as const);
    let from = 0;
    for (const [g0, g1] of gaps) {
      paint(RIVER.x0, g0, RIVER.x1, g1, Surf.Road);
      // the pavements carry on over the water
      for (const [w0, w1, curbAt] of [[g0, g0 + SW, g0 + SW], [g1 - SW, g1, g1 - SW]] as const) {
        ground(RIVER.x0 - QUAY, w0, RIVER.x1 + QUAY, w1, Surf.Sidewalk, 0.11);
        for (let x = RIVER.x0 - QUAY; x < RIVER.x1 + QUAY; x += 19) {
          const e = Math.min(RIVER.x1 + QUAY, x + 19);
          mb((x + e) / 2, curbAt).box((x + e) / 2, 0.06, curbAt, e - x, 0.12, 0.22, 0, { col: 0xc9c5bc, layer: L.CONCRETE });
        }
      }
      solidBox(RIVER.x0 - 0.3, from, RIVER.x1 + 0.3, g0);
      from = g1;
      for (const z of [g0 + 0.15, g1 - 0.15]) {
        const m = mb((RIVER.x0 + RIVER.x1) / 2, z);
        const stone: Look = { col: 0xd5cab4, layer: L.CONCRETE };
        m.box((RIVER.x0 + RIVER.x1) / 2, 1.0, z, RIVER.x1 - RIVER.x0 + 8, 0.22, 0.45, 0, stone);
        for (let x = RIVER.x0 - 3.5; x <= RIVER.x1 + 3.5; x += 3.7) m.box(x, 0.5, z, 0.4, 1.0, 0.4, 0, stone);
        m.quad([RIVER.x0, -1.3, z], [RIVER.x1, -1.3, z], [RIVER.x1, 0, z], [RIVER.x0, 0, z], { col: 0x8a7c68, layer: L.BRICK }, 0, 0, 7, 0.5);
        solidBox(RIVER.x0 - QUAY, z - 0.25, RIVER.x1 + QUAY, z + 0.25);
      }
      for (const x of [RIVER.x0 + 5, RIVER.x1 - 5]) for (const z of [g0 + 0.3, g1 - 0.3]) lamp(x, z + (z < (g0 + g1) / 2 ? 0.3 : -0.3), 0, z < (g0 + g1) / 2 ? 1 : -1, true);
    }
    solidBox(RIVER.x0 - 0.3, from, RIVER.x1 + 0.3, WORLD);
    foot(RIVER.x0, 0, RIVER.x1, 1, '#3d7ea6');
  }

  // ---------- districts ----------
  forest(block(0, 0), 70);
  riverside(block(1, 0), 0);
  brewery(block(2, 0));
  cemetery(block(3, 0));
  village({ mb, ground, house, tree, bush, crop, bench, fence, board, foot, col, parking, walks, lamps }, block(4, 0), block(5, 0));
  meadow(block(6, 0));

  familyBlock(block(0, 1));
  riverside(block(1, 1), 1);
  familyBlock(block(2, 1));
  park(block(3, 1));
  sidliste(block(4, 1), 0);
  sidliste(block(5, 1), 1);
  sidliste(block(6, 1), 0);

  familyBlock(block(0, 2));
  riverside(block(1, 2), 2);
  oldTown(block(2, 2), { names: { s: 'TRAFIKA', n: 'PEKÁRNA' } });
  church(block(3, 2));
  oldTown(block(4, 2), { names: { s: 'POTRAVINY', w: 'LÉKÁRNA' } });
  hospital(block(5, 2));
  sidliste(block(6, 2), 1);

  familyBlock(block(0, 3));
  riverside(block(1, 3), 3);
  oldTown(block(2, 3));
  square(block(3, 3));
  police(block(4, 3));
  school(block(5, 3));
  sidliste(block(6, 3), 0);

  allotments(block(0, 4));
  riverside(block(1, 4), 4);
  oldTown(block(2, 4), { names: { n: 'CUKRÁRNA' } });
  oldTown(block(3, 4), { maxFloors: 2, names: { n: 'ŘEZNICTVÍ' } });
  oldTown(block(4, 4), { names: { s: 'PIVNICE' } });
  industry(block(5, 4), 0);
  sidliste(block(6, 4), 1);

  allotments(block(0, 5));
  riverside(block(1, 5), 5);
  familyBlock(block(2, 5));
  familyBlock(block(3, 5));
  familyBlock(block(4, 5));
  garage(block(5, 5));
  factory(block(6, 5));

  // ---------- south of town: railway, station, fields ----------
  {
    const rz = RAIL_Z;
    const southBlock = (i: number): Rect => ({ ...block(i, 6), z1: WORLD });
    forest(southBlock(0), 90);
    for (const i of [2, 3, 5]) {
      const b = southBlock(i);
      fieldBlock({ x0: b.x0, z0: b.z0 + 2, x1: b.x1, z1: rz - 10 }, i === 3 ? L.WHEAT : L.RAPE);
      fieldBlock({ x0: b.x0, z0: rz + 10, x1: b.x1, z1: 782 }, i === 2 ? L.WHEAT : L.RAPE);
    }
    {
      const b = southBlock(1);
      meadow({ x0: b.x0, z0: b.z0, x1: RIVER.x0 - QUAY, z1: rz - 9 });
      meadow({ x0: RIVER.x1 + QUAY, z0: b.z0, x1: b.x1, z1: rz - 9 });
      forest({ x0: b.x0, z0: rz + 10, x1: RIVER.x0 - QUAY, z1: 784 }, 14);
    }
    station({ ...southBlock(4), z1: rz - 6 });
    ground(southBlock(4).x0, rz + 6, southBlock(4).x1, WORLD, Surf.Grass);
    forest({ ...southBlock(4), z0: rz + 10, z1: 784 }, 60, 0.4);
    forest(southBlock(6), 80);

    // track bed, sleepers, rails
    ground(0, rz - 3.6, RIVER.x0 - QUAY, rz + 3.6, Surf.Dirt, 0.04, { layer: L.BALLAST, mat: Mat.Soft }, 4);
    ground(RIVER.x1 + QUAY, rz - 3.6, WORLD, rz + 3.6, Surf.Dirt, 0.04, { layer: L.BALLAST, mat: Mat.Soft }, 4);
    const deck = mb(141, rz);
    deck.box(141, -0.25, rz, 40, 0.5, 6, 0, { col: 0x7a4a3a, layer: L.METAL });
    for (const dz of [-3.1, 3.1]) deck.box(141, 1.0, rz + dz, 34, 0.35, 0.3, 0, { col: 0x7a4a3a, layer: L.METAL });
    for (let x = 4; x < WORLD; x += 1.4) mb(x, rz).box(x, 0.08, rz, 0.34, 0.1, 3.1, 0, { col: 0x5c4332, layer: L.WOOD });
    for (const dz of [-0.85, 0.85])
      for (let x = 0; x < WORLD; x += 48) mb(x + 24, rz).box(x + 24, 0.19, rz + dz, 48, 0.12, 0.12, 0, { col: 0x9aa0a8, layer: L.METAL });
    // level crossing
    ground(312 - 6, rz - 3.6, 312 + 6, rz + 3.6, Surf.Road, 0.14, { layer: L.WOOD, col: 0x8a7a6a, mat: Mat.Ground }, 3, false);
  }

  // forest ring around the map
  for (let i = 0; i < WORLD; i += 5.5) {
    for (const [x, z] of [[i, 4], [i, WORLD - 4], [4, i], [WORLD - 4, i]] as const) {
      const jx = x + rng.range(-2, 2), jz = z + rng.range(-2, 2);
      if (jx > RIVER.x0 - 5 && jx < RIVER.x1 + 5) continue;
      if (Math.abs(jz - RAIL_Z) < 7) continue;
      spruce(jx, jz, rng.range(1, 1.5), false);
    }
  }
  solidBox(-20, -20, WORLD + 20, 11);
  solidBox(-20, WORLD - 14, WORLD + 20, WORLD + 20);
  solidBox(-20, -20, 11, WORLD + 20);
  solidBox(WORLD - 11, -20, WORLD + 20, WORLD + 20);

  // ---------- billboards along the edge of town ----------
  const billboard = (x: number, z: number, text: string, bg: string, fg: string) => {
    const m = mb(x, z);
    for (const sx of [-6, 6]) {
      m.box(x + sx, 1.6, z - 0.2, 0.3, 3.2, 0.3, 0, { col: 0x55565c, layer: L.METAL });
      col.circle(x + sx, z - 0.2, 0.25);
    }
    board(x, 3.1, z, 16, 4.2, text, bg, fg);
  };
  billboard(262, 77, 'POHŘEB TEĎ\nPLAŤ POZDĚJI', '#1c1c22', '#f4e7b0');
  billboard(736, 77, 'ROZVODY OD 999 Kč\nDRUHÝ ZDARMA', '#8a1f3a', '#ffffff');
  billboard(492, 77, 'VOLTE KRATOCHVÍLA\nSLIBUJE, ŽE SLÍBÍ', '#14468a', '#ffffff');
  billboard(630, 77, 'PIVO\nPROTOŽE REALITA', '#1f5a32', '#ffe27a');
  billboard(262, 673, 'PŮJČKY HNED\nLEDVINA SE HODÍ', '#e2b21c', '#231a05');
  billboard(370, 673, 'AUTOŠKOLA SMOLÍK\nVĚTŠINA ŽÁKŮ PŘEŽILA', '#b8321f', '#fff4d6');
  billboard(640, 673, 'HLEDÁ SE TRPASLÍK\nZN. ZLATÝ', '#3a2a6b', '#ffd23a');

  // ---------- traffic lights ----------
  roads.nodes.forEach((n, id) => {
    if (!n.signal) return;
    const hx = VS[n.i].w / 2 + 1.2, hz = HS[n.j].w / 2 + 1.2;
    for (const [sx, sz, axis] of [[-1, 1, 0], [1, -1, 0], [1, 1, 1], [-1, -1, 1]] as const) {
      const x = n.x + sx * hx, z = n.z + sz * hz;
      const m = mb(x, z);
      m.cylinder(x, z, 0, 3.6, 0.1, 0.1, 5, { col: 0x3a3d42, layer: L.WHITE }, false);
      m.box(x, 4.2, z, 0.45, 1.3, 0.45, 0, { col: 0x222428, layer: L.WHITE });
      col.circle(x, z, 0.18);
      signals.push({ x, y: 4.95, z, node: id, axis });
    }
  });

  // ---------- Reza's ironmongery: a stall in the courtyard behind the trafika ----------
  {
    const x = 244, z = 281;
    const m = mb(x, z);
    const wood: Look = { col: 0xa8743f, layer: L.WOOD };
    m.box(x, 0.55, z, 4.6, 1.1, 1.0, 0, wood);
    m.box(x, 1.13, z, 4.8, 0.08, 1.14, 0, { col: 0x8a5a2c, layer: L.WOOD });
    solidBox(x - 2.3, z - 0.5, x + 2.3, z + 0.5);
    for (const sx of [-2.35, 2.35]) {
      m.box(x + sx, 1.55, z - 2.1, 0.16, 3.1, 0.16, 0, { col: 0x55565c, layer: L.WHITE });
      col.circle(x + sx, z - 2.1, 0.12);
    }
    // a striped canvas over the back half, so the counter stays in view
    for (let i = 0; i < 8; i++) {
      const x0 = x - 2.6 + i * 0.65, x1 = x0 + 0.65;
      m.quad([x0, 2.75, z - 0.95], [x1, 2.75, z - 0.95], [x1, 3.15, z - 2.2], [x0, 3.15, z - 2.2], { col: i % 2 ? 0xf2efe4 : 0xc0392b, layer: L.WHITE });
    }
    // shelves of tins and crates behind
    m.box(x, 0.8, z - 2.3, 4.4, 1.6, 0.35, 0, wood);
    for (let i = 0; i < 9; i++) m.box(x - 1.9 + i * 0.47, 1.75, z - 2.3, 0.3, 0.3, 0.3, 0, { col: [0x7d8a96, 0xb8552f, 0x3f7a3c][i % 3], layer: L.WHITE });
    for (const [bx, bz] of [[-3.1, -0.4], [-3.2, -1.4], [3.15, -1.0]] as const) {
      m.box(x + bx, 0.45, z + bz, 0.9, 0.9, 0.9, 0.3, { col: 0xc89a5a, layer: L.WOOD });
      col.circle(x + bx, z + bz, 0.45);
    }
    addWeapon(m, 'shovel', x - 1.6, 1.24, z + 0.1, 1.05);
    addWeapon(m, 'shotgun', x - 0.1, 1.24, z - 0.18, 1.1);
    addWeapon(m, 'pistol', x + 1.0, 1.3, z + 0.2, 1.3);
    addWeapon(m, 'rocket', x + 1.55, 1.22, z - 0.15, 0.9);
    board(x, 3.2, z - 2.35, 6, 1.6, 'ŽELEZÁŘSTVÍ\nU REZA', '#1f2730', '#ffd23a');
    lamps.push({ x, z: z + 0.8, r: 6, c: [1, 0.85, 0.55], i: 0.9 });
    place('zbrane', 'Železářství U Reza', x, z + 1.9);
  }

  place('trafika', 'Trafika babky Libuše', shopDoors.TRAFIKA.x, shopDoors.TRAFIKA.z);
  place('vecerka', 'Večerka', shopDoors['VEČERKA'].x, shopDoors['VEČERKA'].z);
  place('panelak', 'Babčin panelák', 458, 120);

  // ---------- sidewalk loops for walkers ----------
  for (let j = 1; j <= 5; j++)
    for (let i = 1; i <= 5; i++) {
      const b = block(i, j);
      const o = SW / 2;
      if (i === 1) {
        walks.push({ pts: [[b.x0 - o, b.z0 - o], [RIVER.x0 - QUAY - 1, b.z0 - o], [RIVER.x0 - QUAY - 1, b.z1 + o], [b.x0 - o, b.z1 + o]] });
        walks.push({ pts: [[RIVER.x1 + QUAY + 1, b.z0 - o], [b.x1 + o, b.z0 - o], [b.x1 + o, b.z1 + o], [RIVER.x1 + QUAY + 1, b.z1 + o]] });
      } else walks.push({ pts: [[b.x0 - o, b.z0 - o], [b.x1 + o, b.z0 - o], [b.x1 + o, b.z1 + o], [b.x0 - o, b.z1 + o]] });
    }

  // hidden golden gnomes
  for (const [x, z] of [
    [256, 264], [340, 226], [397, 131], [30, 500], [455, 752], [748, 640], [618, 178], [170, 250], [360, 45], [250, 20], [625, 420], [28, 140],
  ] as const) {
    let gx: number = x, gz: number = z;
    for (let r = 0; r < 30 && col.solid(gx, gz, 1.2); r++) {
      gx = x + Math.cos(r * 2.4) * (1 + r * 0.45);
      gz = z + Math.sin(r * 2.4) * (1 + r * 0.45);
    }
    gnomes.push({ x: gx, z: gz });
  }

  // street parking along quieter kerbs
  for (const s of HS) {
    if (s.tram) continue;
    for (let x = 222; x < 670; x += 9) {
      if (xs.some((v) => Math.abs(x - v) < 16)) continue;
      if (rng.chance(0.16)) parking.push({ x, z: s.c + s.w / 2 - 1.1, a: Math.PI });
    }
  }

  // ---------- the man who buys moles, on the lawn among the southern allotments ----------
  const moles: City['moles'] = { bed: { x0: 46.8, z0: 594.8, x1: 59.2, z1: 606.2 }, holes: [], man: { x: 62.9, z: 605.1 } };
  {
    const r = new Rng(77);
    const { bed, holes, man } = moles;
    const hut: Rect = { x0: 61, z0: 600.6, x1: 68.5, z1: 604 };
    const cx = (hut.x0 + hut.x1) / 2, cz = (hut.z0 + hut.z1) / 2;
    const m = mb(cx, cz);
    const plain = (c: number, mat: Mat = Mat.Plain): Look => ({ col: c, layer: L.WHITE, mat });
    /** thrown-up earth, as round as a mole makes it, with or without a way down */
    const heap = (x: number, z: number, wide: number, h: number, open: boolean, y = 0) => {
      const n = open ? 10 : 7, soil: Look = { col: 0x8f6442, layer: L.DIRT, mat: Mat.Soft };
      const rough = Array.from({ length: n }, () => r.range(0.86, 1.14)), turn = r.range(0, 1);
      const at = (i: number, k: number, up: number): P3 => {
        const t = ((i + turn) / n) * Math.PI * 2, d = wide * k * (k < 1 ? 1 : rough[i % n]);
        return [x + Math.cos(t) * d, y + up, z + Math.sin(t) * d];
      };
      for (let i = 0; i < n; i++) {
        const lip = open ? 0.62 : 0.3;
        m.quad(at(i + 1, 1, 0), at(i, 1, 0), at(i, lip, h), at(i + 1, lip, h), soil);
        if (open) {
          m.quad(at(i, 0.42, 0.2), at(i + 1, 0.42, 0.2), at(i + 1, lip, h), at(i, lip, h), plain(0x26160c));
          m.tri([x, 0.2, z], at(i + 1, 0.42, 0.2), at(i, 0.42, 0.2), plain(0x0a0604));
        } else m.tri([x, y + h * 1.25, z], at(i + 1, lip, h), at(i, lip, h), soil);
      }
    };
    ground(bed.x0, bed.z0, bed.x1, bed.z1, Surf.Dirt, 0.035, { col: 0xc79a72, layer: L.DIRT, mat: Mat.Soft }, 5);
    foot(bed.x0, bed.z0, bed.x1, bed.z1, '#8a6242');
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const at = { x: 53 + i * 4 + r.range(-0.35, 0.35), z: 600.5 + j * 3.5 + r.range(-0.3, 0.3) };
        holes.push(at);
        heap(at.x, at.z, 1.3, 0.5, true);
      }
    // the lawn has had its share as well
    for (let i = 0; i < 9; i++) heap(r.range(14, 43), r.chance(0.5) ? r.range(593, 605) : r.range(617, 628), r.range(0.6, 1), r.range(0.25, 0.4), false);
    // what is left of the carrots, round the edge
    for (let k = 0; k < 12; k++) {
      const t = r.range(0.04, 0.96), side = k % 4;
      const x = side === 2 ? bed.x0 + 0.5 : side === 3 ? bed.x1 - 0.5 : bed.x0 + (bed.x1 - bed.x0) * t, z = side === 0 ? bed.z0 + 0.45 : side === 1 ? bed.z1 - 0.45 : bed.z0 + (bed.z1 - bed.z0) * t;
      crop(x, z, 0.3, 0x2f6a22, 0x8fd04e);
    }

    // the hut: moles go in at one window, kebab comes out at the other
    m.walls(hut.x0, hut.z0, hut.x1, hut.z1, 0, 2.7, { col: 0xd8a45c, layer: L.WOOD }, 2, 2.7);
    m.box(cx, 2.77, cz, 8.2, 0.14, 4.1, 0, { col: 0x8a3c2c, layer: L.TILES });
    for (const x of [hut.x0 + 1.9, hut.x1 - 1.9]) {
      m.quad([x - 1.4, 1.05, hut.z1 + 0.03], [x + 1.4, 1.05, hut.z1 + 0.03], [x + 1.4, 2.2, hut.z1 + 0.03], [x - 1.4, 2.2, hut.z1 + 0.03], plain(0x1a1412));
      m.box(x, 1.0, hut.z1 + 0.45, 3, 0.1, 0.9, 0, { col: 0xf1e2c0, layer: L.WOOD });
    }
    solidBox(hut.x0, hut.z0, hut.x1, hut.z1 + 0.9);
    foot(hut.x0, hut.z0, hut.x1, hut.z1, '#8a3c2c');
    board(cx - 1.93, 2.5, hut.z1 + 0.75, 3.85, 1.35, 'VÝKUP KRTKŮ\n20 Kč ZA KUS', '#1f2730', '#ffd23a');
    board(cx + 1.93, 2.5, hut.z1 + 0.75, 3.85, 1.35, 'KEBAB\nMASO JE MÍSTNÍ', '#7a1f1f', '#fff4d6');
    // the old man leans out over his counter: a cap, a moustache and two elbows
    const coat = plain(0x3d5f94), cap = plain(0x6b5138);
    m.box(man.x, 1.32, man.z - 0.6, 0.62, 0.5, 1, 0, coat);
    for (const side of [-0.45, 0.45]) {
      m.box(man.x + side, 1.16, man.z - 0.25, 0.2, 0.18, 0.7, side * 0.5, coat);
      m.box(man.x + side * 0.6, 1.14, man.z + 0.1, 0.17, 0.12, 0.17, 0, plain(0xe0a184));
    }
    m.ball(man.x, 1.72, man.z, 0.22, 0.23, 0.22, plain(0xe0a184), 7, 5);
    m.box(man.x, 1.62, man.z + 0.2, 0.36, 0.1, 0.12, 0, plain(0xefebe0));
    m.cylinder(man.x, man.z - 0.05, 1.8, 1.95, 0.27, 0.2, 7, cap);
    m.box(man.x, 1.82, man.z + 0.2, 0.36, 0.05, 0.2, 0, cap);

    // the giant has dug his way through the roof, helmet, fag and all
    const top = 2.84, big = 2.1, back = hut.z0 + 0.55;
    heap(cx, back + 0.5, 1.7, 0.5, false, top);
    addMole(m, cx, top - 0.1, back, Math.PI / 2, big);
    addHelmet(m, cx, top - 0.1 + 1.16 * big, back, Math.PI / 2, big * 1.15, plain(0xffc21a, Mat.Paint));

    // (from the tip of the fag)
    smoke.push([cx - 0.8, top + 1.5, back + 2.9]);

    // the law on one side of the bed, the trade at the crossroads
    board(49.5, 0.7, 607.9, 7, 2.1, 'KRTEK JE CHRÁNĚNÝ\nMÁ HELMU', '#1f5a32', '#ffffff');
    solidBox(46, 607.7, 53, 607.95);
    board(66.6, 1.9, 570.6, 7, 2.1, 'VÝKUP KRTKŮ ZA ROHEM\nHOTOVĚ, BEZ OTÁZEK', '#1f2730', '#ffd23a');
    for (const x of [63.4, 69.8]) {
      mb(x, 570.5).box(x, 0.95, 570.5, 0.15, 1.9, 0.15, 0, { col: 0x444448, layer: L.WHITE });
      col.circle(x, 570.5, 0.15);
    }

    // a bulb on every corner, so that the shift can go on at night
    for (const x of [bed.x0 - 0.5, bed.x1 + 0.5])
      for (const z of [bed.z0 - 0.5, bed.z1 + 0.5]) {
        m.cylinder(x, z, 0, 3.1, 0.09, 0.06, 5, { col: 0x8a6a45, layer: L.WOOD, mat: Mat.Thin }, false);
        m.box(x, 3.15, z, 0.26, 0.26, 0.26, 0, plain(0xffd9a0, Mat.Lamp));
        col.circle(x, z, 0.12);
        lamps.push({ x: x + (x < 53 ? 1.6 : -1.6), z: z + (z < 600 ? 1.6 : -1.6), r: 8.5, c: [1, 0.82, 0.55], i: 0.8 });
      }
    lamps.push({ x: 53, z: 600.5, r: 9, c: [1, 0.82, 0.55], i: 0.7 }, { x: cx, z: 606, r: 7, c: [1, 0.8, 0.55], i: 0.9 });
    walks.push({ pts: [[70.7, 572], [70.7, 614.5], [18, 614.5], [70.7, 614.5], [70.7, 648]] });
    place('krtci', 'Výkup krtků', 60, 610.6);
    place('kebab6', 'KEBAB MASO JE MÍSTNÍ', 66.7, 606);
  }

  // neighbours one after another, in strips no wider than a piece of the town may be: a frame gets them in a few long runs
  const strip = (z: number) => Math.floor(z / (CHUNK / 9));
  green.sort((a, b) => strip(a[1]) - strip(b[1]) || a[0] - b[0]);
  for (const [x, z, plant] of green) plant(mb(x, z));
  for (const grow of overgrown) grow();
  // (two at the same height stay in the order they were laid: the later one is on top)
  floor.sort((a, b) => b[0] - a[0]);
  for (const [, k, put] of floor) put(meshes[k]);

  const chunks = meshes.map((m, k) => ({
    data: m.data(),
    minX: (k % NCH) * CHUNK - 8,
    minZ: Math.floor(k / NCH) * CHUNK - 8,
    maxX: (k % NCH) * CHUNK + CHUNK + 8,
    maxZ: Math.floor(k / NCH) * CHUNK + CHUNK + 8,
  }));

  // no car may be parked inside something solid
  const free = parking.filter((p) => !col.solid(p.x, p.z, 1));
  return { chunks, col, surf, places, parking: free, lamps, walks, smoke, fountains, gnomes, signals, footprints, moles, roads };
}
