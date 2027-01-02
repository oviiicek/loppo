/** the models that move: cars, trams and trains, and a few small things. People are in people.ts. Forward = +x, up = +y, right = +z. */
import { MeshBuilder, Mat, type Look, type P3, type Vertices } from '../gfx/geometry.ts';
import { L, signCell, signUv } from '../gfx/textures.ts';

export const paint: Look = { col: 0xffffff, layer: L.WHITE, mat: Mat.Paint };
const trim: Look = { col: 0x23242a, layer: L.WHITE };
const glass: Look = { col: 0x2b3a4c, layer: L.WHITE, mat: Mat.Glass };
/** (`extra` is for doors.ts: a wheel stays where it is when a door opens, a mirror goes with it) */
export const enum With { Body = 1, Door = 2 }
const tyre: Look = { col: 0x17171b, layer: L.WHITE, extra: With.Body };
const hub: Look = { col: 0xb9bec6, layer: L.WHITE, extra: With.Body };
const headlight: Look = { col: 0xfff3cc, layer: L.WHITE, mat: Mat.Headlight };
const taillight: Look = { col: 0xc8201a, layer: L.WHITE, mat: Mat.Taillight };
const solid = (col: number): Look => ({ col, layer: L.WHITE });

interface Section { x: number; y0: number; y1: number; w: number }

/** skin a body through cross sections ordered from back to front */
function loft(m: MeshBuilder, s: Section[], side: Look | Look[], top: Look | Look[], ends: [Look, Look]) {
  const pickL = (l: Look | Look[], i: number) => (Array.isArray(l) ? l[i] : l);
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[i], b = s[i + 1];
    const ah = a.w / 2, bh = b.w / 2;
    m.quad([a.x, a.y0, ah], [b.x, b.y0, bh], [b.x, b.y1, bh], [a.x, a.y1, ah], pickL(side, i));
    m.quad([b.x, b.y0, -bh], [a.x, a.y0, -ah], [a.x, a.y1, -ah], [b.x, b.y1, -bh], pickL(side, i));
    m.quad([a.x, a.y1, ah], [b.x, b.y1, bh], [b.x, b.y1, -bh], [a.x, a.y1, -ah], pickL(top, i));
  }
  const f = s[0], l = s[s.length - 1];
  m.quad([f.x, f.y0, -f.w / 2], [f.x, f.y0, f.w / 2], [f.x, f.y1, f.w / 2], [f.x, f.y1, -f.w / 2], ends[0]);
  m.quad([l.x, l.y0, l.w / 2], [l.x, l.y0, -l.w / 2], [l.x, l.y1, -l.w / 2], [l.x, l.y1, l.w / 2], ends[1]);
}

/** wheel with its axle along z */
function wheel(m: MeshBuilder, x: number, z: number, r: number, w: number) {
  const seg = 10;
  const out = Math.sign(z) || 1;
  const zo = z + (out * w) / 2, zi = z - (out * w) / 2;
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
    const pa = (rr: number, zz: number): P3 => [x + Math.cos(a) * rr, r + Math.sin(a) * rr, zz];
    const pb = (rr: number, zz: number): P3 => [x + Math.cos(b) * rr, r + Math.sin(b) * rr, zz];
    // tread
    const z0 = Math.min(zi, zo), z1 = Math.max(zi, zo);
    m.quad(pa(r, z1), pa(r, z0), pb(r, z0), pb(r, z1), tyre);
    const face: Look = tyre;
    if (out > 0) {
      m.tri([x, r, zo], pa(r, zo), pb(r, zo), face);
      m.tri([x, r, zo + 0.012], pa(r * 0.55, zo + 0.012), pb(r * 0.55, zo + 0.012), hub);
    } else {
      m.tri([x, r, zo], pb(r, zo), pa(r, zo), face);
      m.tri([x, r, zo - 0.012], pb(r * 0.55, zo - 0.012), pa(r * 0.55, zo - 0.012), hub);
    }
  }
}

function lights(m: MeshBuilder, len: number, w: number, y: number) {
  for (const s of [-1, 1]) {
    m.box(len / 2 - 0.03, y, s * (w / 2 - 0.34), 0.12, 0.2, 0.42, 0, headlight);
    m.box(-len / 2 + 0.03, y + 0.05, s * (w / 2 - 0.3), 0.12, 0.2, 0.4, 0, taillight);
  }
}

function sign(m: MeshBuilder, text: string, x: number, y: number, len: number, wid: number, bg: string, fg: string) {
  const [u0, v0, u1, v1] = signUv(signCell(text, bg, fg));
  const look: Look = { mat: Mat.Sign };
  // lies flat on the roof, readable along the car
  m.quad([x - len / 2, y, wid / 2], [x + len / 2, y, wid / 2], [x + len / 2, y, -wid / 2], [x - len / 2, y, -wid / 2], look, u0, v0, u1, v1);
}

interface CarShape {
  len: number;
  wid: number;
  wheelR: number;
  /** x positions of cabin: back bottom, back top, front top, front bottom */
  cab: [number, number, number, number];
  belt: number;
  roof: number;
  nose: number;
  tail: number;
}

function car(m: MeshBuilder, c: CarShape) {
  const h = c.len / 2, w = c.wid;
  const low = c.wheelR * 0.85;
  loft(m, [
    { x: -h, y0: low + 0.08, y1: c.tail - 0.12, w: w - 0.22 },
    { x: -h + 0.18, y0: low, y1: c.tail, w },
    { x: c.cab[0], y0: low, y1: c.belt, w },
    { x: c.cab[3], y0: low, y1: c.belt, w },
    { x: h - 0.3, y0: low, y1: c.nose, w: w - 0.04 },
    { x: h, y0: low + 0.08, y1: c.nose - 0.16, w: w - 0.3 },
  ], paint, paint, [paint, paint]);
  const gw = w - 0.12, rw = w - 0.36;
  loft(m, [
    { x: c.cab[0], y0: c.belt - 0.02, y1: c.belt + 0.03, w: gw },
    { x: c.cab[1], y0: c.belt - 0.02, y1: c.roof, w: rw },
    { x: c.cab[2], y0: c.belt - 0.02, y1: c.roof, w: rw },
    { x: c.cab[3], y0: c.belt - 0.02, y1: c.belt + 0.03, w: gw },
  ], glass, [glass, paint, glass], [paint, paint]);
  // roof panel sits a touch above the glass house
  m.box((c.cab[1] + c.cab[2]) / 2, c.roof + 0.025, 0, c.cab[2] - c.cab[1] + 0.1, 0.06, rw + 0.04, 0, paint);
  const mid = (c.cab[1] + c.cab[2]) / 2;
  for (const s of [-1, 1]) {
    m.box(mid, (c.belt + c.roof) / 2, s * (rw / 2 + gw / 2) / 2, 0.1, c.roof - c.belt, 0.05, 0, paint);
    m.box(c.cab[3] - 0.12, c.belt + 0.1, s * (w / 2 + 0.09), 0.16, 0.14, 0.22, 0, { ...paint, extra: With.Door });
  }
  // bumpers, sills, grille
  m.box(h - 0.04, low + 0.1, 0, 0.14, 0.2, w - 0.35, 0, trim);
  m.box(-h + 0.04, low + 0.12, 0, 0.14, 0.22, w - 0.3, 0, trim);
  m.box(0, low + 0.02, 0, c.len * 0.5, 0.12, w + 0.02, 0, trim);
  lights(m, c.len, w, c.nose - 0.22);
  const ax = h - c.wheelR - 0.35;
  for (const x of [ax, -ax]) for (const z of [w / 2 - 0.1, -w / 2 + 0.1]) wheel(m, x, z, c.wheelR, 0.26);
}

export type VehicleType =
  | 'kuna' | 'jezevec' | 'rys' | 'mravenec' | 'bizon' | 'policie' | 'taxi' | 'sanitka' | 'hasici' | 'popelari' | 'traktor'
  | 'tram' | 'tramMid' | 'loco' | 'wagon';

/** the front doors of a car: the driver's, and just the same one on the other side. See doors.ts */
export interface DoorShape {
  /** along the car: where it ends and where it hangs. Above `knee` its front edge leans back, by `rake` for every metre */
  back: number;
  front: number;
  knee: number;
  rake: number;
  /** its lower edge, where the window begins, and its top */
  low: number;
  belt: number;
  top: number;
  /** from the middle of the car: its inside, its outside, and the window, which is further out at the front by `flare` */
  inner: number;
  outer: number;
  pane: number;
  flare: number;
}

const carDoor = (c: CarShape): DoorShape => {
  const [, back, top, front] = c.cab, pane = c.wid / 2 - 0.18;
  return {
    back: (back + top) / 2 + 0.06, front: front - 0.03, knee: c.belt, rake: (front - top) / (c.roof - c.belt - 0.03),
    low: c.wheelR * 0.85 + 0.09, belt: c.belt, top: c.roof - 0.03, inner: pane - 0.07, outer: c.wid / 2, pane, flare: 0.12,
  };
};
const vanDoor = (len: number, wid: number): DoorShape => {
  const h = len / 2, side = wid / 2;
  return { back: h - 2.12, front: h - 1.06, knee: 1.72, rake: 0.83, low: 0.52, belt: 1.26, top: 2.24, inner: side - 0.2, outer: side, pane: side, flare: 0 };
};
/** (over the wheel) */
const truckDoor = (x: number, wid: number): DoorShape => {
  const side = wid / 2 - 0.05;
  return { back: x + 0.42, front: x + 1.44, knee: 2.64, rake: 0, low: 1.06, belt: 1.72, top: 2.64, inner: side - 0.2, outer: side, pane: side, flare: 0 };
};

const sedan: CarShape = { len: 4.5, wid: 1.86, wheelR: 0.35, cab: [-1.45, -0.85, 0.35, 1.05], belt: 0.95, roof: 1.48, nose: 0.82, tail: 0.92 };
const hatch: CarShape = { len: 3.8, wid: 1.78, wheelR: 0.33, cab: [-1.85, -1.6, 0.25, 0.9], belt: 0.96, roof: 1.55, nose: 0.84, tail: 0.98 };
const sports: CarShape = { len: 4.4, wid: 1.98, wheelR: 0.37, cab: [-1.45, -0.75, 0.05, 0.85], belt: 0.82, roof: 1.2, nose: 0.62, tail: 0.86 };

/** who has doors that open. (A tractor has none to speak of) */
export const DOORS: Partial<Record<VehicleType, DoorShape>> = {
  kuna: carDoor(hatch), jezevec: carDoor(sedan), rys: carDoor(sports), taxi: carDoor(sedan), policie: carDoor(sedan),
  mravenec: vanDoor(5, 2.06), sanitka: vanDoor(5.2, 2.1), bizon: truckDoor(1.85, 2.45), hasici: truckDoor(2.05, 2.45), popelari: truckDoor(1.85, 2.45),
};

function van(m: MeshBuilder, len: number, wid: number) {
  const h = len / 2;
  loft(m, [
    { x: -h, y0: 0.42, y1: 2.25, w: wid - 0.1 },
    { x: -h + 0.15, y0: 0.34, y1: 2.35, w: wid },
    { x: h - 1.5, y0: 0.34, y1: 2.35, w: wid },
    { x: h - 0.75, y0: 0.34, y1: 1.45, w: wid - 0.04 },
    { x: h - 0.1, y0: 0.38, y1: 1.12, w: wid - 0.12 },
    { x: h, y0: 0.44, y1: 0.8, w: wid - 0.3 },
  ], paint, [paint, paint, glass, paint, paint], [paint, paint]);
  for (const s of [-1, 1]) m.box(h - 1.49, 1.6, s * (wid / 2 + 0.005), 0.7, 0.62, 0.02, 0, glass);
  for (const s of [-1, 1]) m.box(h - 0.85, 1.5, s * (wid / 2 + 0.1), 0.16, 0.26, 0.18, 0, trim);
  m.box(h - 0.04, 0.5, 0, 0.14, 0.24, wid - 0.3, 0, trim);
  m.box(-h + 0.04, 0.5, 0, 0.14, 0.24, wid - 0.2, 0, trim);
  lights(m, len, wid, 0.82);
  for (const x of [h - 0.85, -h + 0.95]) for (const z of [wid / 2 - 0.1, -wid / 2 + 0.1]) wheel(m, x, z, 0.38, 0.28);
}

function truckCab(m: MeshBuilder, x: number, wid: number) {
  loft(m, [
    { x: x, y0: 0.75, y1: 2.75, w: wid - 0.1 },
    { x: x + 1.45, y0: 0.75, y1: 2.75, w: wid - 0.1 },
    { x: x + 1.9, y0: 0.75, y1: 1.75, w: wid - 0.14 },
    { x: x + 2.05, y0: 0.8, y1: 1.5, w: wid - 0.3 },
  ], paint, [paint, glass, paint], [paint, paint]);
  for (const s of [-1, 1]) m.box(x + 1.05, 2.1, s * (wid / 2 - 0.045), 0.75, 0.7, 0.02, 0, glass);
  for (const s of [-1, 1]) m.box(x + 1.75, 1.9, s * (wid / 2 + 0.15), 0.1, 0.55, 0.16, 0, trim);
}

function truckBase(m: MeshBuilder, len: number, wid: number) {
  const h = len / 2;
  m.box(0, 0.72, 0, len - 0.3, 0.24, wid - 0.7, 0, trim);
  for (const x of [h - 1.0, -h + 1.0, -h + 2.25]) for (const z of [wid / 2 - 0.18, -wid / 2 + 0.18]) wheel(m, x, z, 0.52, 0.36);
  for (const s of [-1, 1]) {
    m.box(h - 0.02, 0.95, s * (wid / 2 - 0.45), 0.1, 0.22, 0.45, 0, headlight);
    m.box(-h + 0.1, 0.8, s * (wid / 2 - 0.35), 0.1, 0.18, 0.45, 0, taillight);
  }
  m.box(h - 0.06, 0.66, 0, 0.18, 0.24, wid - 0.1, 0, trim);
}

function beacons(m: MeshBuilder, x: number, y: number, half: number) {
  m.box(x, y, 0, 0.3, 0.1, half * 2 + 0.34, 0, trim);
  m.box(x, y + 0.12, -half, 0.28, 0.18, 0.34, 0, { col: 0x2a62ff, layer: L.WHITE, mat: Mat.BeaconBlue });
  m.box(x, y + 0.12, half, 0.28, 0.18, 0.34, 0, { col: 0x2a62ff, layer: L.WHITE, mat: Mat.BeaconRed });
}

export function buildVehicle(type: VehicleType): Vertices {
  const m = new MeshBuilder();
  switch (type) {
    case 'kuna':
      car(m, hatch);
      break;
    case 'jezevec':
      car(m, sedan);
      break;
    case 'rys':
      car(m, sports);
      m.box(-2.02, 1.08, 0, 0.34, 0.07, 1.82, 0, paint);
      for (const s of [-1, 1]) m.box(-2.02, 0.96, s * 0.7, 0.12, 0.22, 0.08, 0, trim);
      for (const s of [-0.22, 0.22]) m.box(1.35, 0.835, s, 1.5, 0.03, 0.2, 0, solid(0xf4f4f4));
      break;
    case 'taxi':
      car(m, sedan);
      m.box(-0.25, 1.62, 0, 0.45, 0.2, 1.0, 0, { col: 0xffe14a, layer: L.WHITE, mat: Mat.Lamp });
      sign(m, 'TAXI', -0.25, 1.725, 0.42, 0.9, '#ffd21f', '#111111');
      break;
    case 'policie':
      car(m, sedan);
      for (const s of [-1, 1]) {
        m.box(0, 0.72, s * 0.936, 4.1, 0.2, 0.012, 0, solid(0x1a46c8));
        m.box(0, 0.52, s * 0.936, 4.1, 0.14, 0.012, 0, solid(0xffd21f));
      }
      m.box(1.55, 0.92, 0, 0.55, 0.03, 1.5, 0, solid(0x1a46c8));
      beacons(m, -0.05, 1.56, 0.42);
      sign(m, 'POLICIE', -0.55, 1.545, 0.5, 1.2, '#10306e', '#ffffff');
      break;
    case 'mravenec':
      van(m, 5.0, 2.06);
      break;
    case 'sanitka':
      van(m, 5.2, 2.1);
      for (const s of [-1, 1]) {
        m.box(-0.4, 1.15, s * 1.056, 4.0, 0.24, 0.012, 0, solid(0xd8261c));
        m.box(-0.4, 0.86, s * 1.056, 4.0, 0.14, 0.012, 0, solid(0x1a46c8));
      }
      beacons(m, 0.85, 2.4, 0.6);
      sign(m, 'ZÁCHRANKA', -0.7, 2.362, 2.4, 1.2, '#f7f7f2', '#c41c14');
      break;
    case 'bizon':
      truckBase(m, 7.8, 2.5);
      truckCab(m, 1.85, 2.45);
      m.box(-1.1, 2.0, 0, 5.3, 2.3, 2.48, 0, { col: 0xe9ebee, layer: L.METAL });
      break;
    case 'hasici':
      truckBase(m, 8.2, 2.5);
      truckCab(m, 2.05, 2.45);
      m.box(-1.0, 1.75, 0, 5.6, 1.8, 2.46, 0, paint);
      for (const s of [-1, 1]) {
        m.box(-1.0, 1.55, s * 1.236, 5.2, 0.9, 0.012, 0, { col: 0xcdd2d8, layer: L.METAL });
        m.box(-0.8, 2.85, s * 0.42, 5.8, 0.09, 0.09, 0, solid(0xd8dce2));
      }
      for (let x = -3.6; x < 2; x += 0.45) m.box(x, 2.85, 0, 0.08, 0.07, 0.84, 0, solid(0xd8dce2));
      beacons(m, 2.9, 2.82, 0.7);
      sign(m, 'HASIČI', 2.3, 2.762, 0.7, 1.7, '#b3130c', '#ffffff');
      break;
    case 'popelari':
      truckBase(m, 7.8, 2.5);
      truckCab(m, 1.85, 2.45);
      loft(m, [
        { x: -3.9, y0: 1.0, y1: 2.6, w: 2.3 },
        { x: -3.0, y0: 0.85, y1: 3.1, w: 2.48 },
        { x: 0.9, y0: 0.85, y1: 3.1, w: 2.48 },
        { x: 1.55, y0: 0.85, y1: 2.8, w: 2.4 },
      ], paint, paint, [trim, paint]);
      for (const x of [-2.2, -1.0, 0.2]) m.box(x, 2.0, 0, 0.14, 2.3, 2.54, 0, solid(0x3a3c42));
      break;
    case 'traktor': {
      loft(m, [{ x: 0.1, y0: 0.7, y1: 1.45, w: 0.95 }, { x: 1.55, y0: 0.7, y1: 1.3, w: 0.85 }], paint, paint, [paint, trim]);
      m.box(-0.75, 1.0, 0, 1.6, 0.45, 1.15, 0, paint);
      loft(m, [{ x: -1.45, y0: 1.2, y1: 2.55, w: 1.3 }, { x: 0.0, y0: 1.2, y1: 2.55, w: 1.2 }], glass, glass, [glass, glass]);
      m.box(-0.72, 2.6, 0, 1.75, 0.12, 1.5, 0, paint);
      for (const x of [-1.45, 0]) for (const z of [-0.62, 0.62]) m.box(x, 1.9, z, 0.08, 1.35, 0.08, 0, trim);
      m.cylinder(0.75, -0.3, 1.35, 2.5, 0.07, 0.07, 6, trim);
      for (const z of [0.93, -0.93]) wheel(m, -0.85, z, 0.85, 0.46);
      for (const z of [0.72, -0.72]) wheel(m, 1.15, z, 0.45, 0.28);
      lights(m, 3.3, 1.2, 1.15);
      break;
    }
    case 'tram':
    case 'tramMid': {
      const mid = type === 'tramMid';
      const half = 4.2;
      const red: Look = solid(0xc4262b), cream: Look = solid(0xf3e6c4);
      const front = !mid;
      loft(m, [
        { x: -half, y0: 0.45, y1: 1.5, w: 2.3 },
        { x: -half + 0.35, y0: 0.4, y1: 1.5, w: 2.45 },
        { x: half - 0.35, y0: 0.4, y1: 1.5, w: 2.45 },
        { x: half, y0: 0.45, y1: 1.5, w: front ? 2.0 : 2.3 },
      ], red, red, [red, red]);
      loft(m, [{ x: -half + 0.15, y0: 1.5, y1: 2.65, w: 2.38 }, { x: half - 0.25, y0: 1.5, y1: 2.65, w: 2.38 }], glass, glass, [glass, glass]);
      for (let x = -half + 0.2; x <= half - 0.2; x += 1.55) m.box(x, 2.08, 0, 0.14, 1.16, 2.42, 0, cream);
      loft(m, [
        { x: -half + 0.1, y0: 2.64, y1: 3.0, w: 2.3 },
        { x: -half + 0.7, y0: 2.64, y1: 3.14, w: 2.44 },
        { x: half - 0.7, y0: 2.64, y1: 3.14, w: 2.44 },
        { x: half - 0.15, y0: 2.64, y1: 3.0, w: 2.2 },
      ], cream, cream, [cream, cream]);
      m.box(-1.2, 3.28, 0, 2.2, 0.28, 1.4, 0, solid(0x7c8088));
      m.box(1.8, 3.24, 0, 1.3, 0.2, 1.2, 0, solid(0x8c9098));
      if (mid) {
        m.box(0.6, 3.65, 0, 0.08, 0.9, 0.08, 0, trim);
        m.box(0.6, 4.1, 0, 0.12, 0.07, 1.7, 0, trim);
      }
      m.box(0, 0.35, 0, half * 1.7, 0.3, 1.9, 0, trim);
      for (const s of [-1, 1]) {
        m.box(half - 0.05, 0.85, s * 0.7, 0.08, 0.16, 0.3, 0, headlight);
        m.box(-half + 0.05, 0.85, s * 0.75, 0.08, 0.16, 0.3, 0, taillight);
      }
      if (front) sign(m, '7  SÍDLIŠTĚ', half - 1.3, 3.155, 1.7, 1.2, '#111111', '#ffb020');
      break;
    }
    case 'loco': {
      const green: Look = solid(0x2f6b3f), yellow: Look = solid(0xf2c12e);
      m.box(0, 1.0, 0, 12.5, 0.45, 2.7, 0, trim);
      loft(m, [{ x: -6, y0: 1.2, y1: 2.9, w: 2.1 }, { x: 2.2, y0: 1.2, y1: 2.9, w: 2.1 }], green, green, [yellow, green]);
      loft(m, [{ x: 2.2, y0: 1.2, y1: 3.6, w: 2.75 }, { x: 4.6, y0: 1.2, y1: 3.6, w: 2.75 }], green, green, [green, yellow]);
      for (const s of [-1, 1]) m.box(3.4, 2.95, s * 1.385, 1.7, 0.75, 0.02, 0, glass);
      m.box(4.61, 2.95, 0, 0.02, 0.75, 2.3, 0, glass);
      m.box(3.4, 3.66, 0, 2.7, 0.14, 2.9, 0, solid(0x8a8d92));
      loft(m, [{ x: 4.6, y0: 1.2, y1: 2.4, w: 1.9 }, { x: 6, y0: 1.2, y1: 2.3, w: 1.9 }], green, green, [green, yellow]);
      for (let x = -5; x < 1; x += 2.2) m.box(x, 2.96, 0, 1.6, 0.14, 1.5, 0, solid(0x555a60));
      for (const x of [-4.4, -2.9, 2.9, 4.4]) for (const z of [-0.95, 0.95]) wheel(m, x, z, 0.55, 0.2);
      for (const s of [-1, 1]) m.box(6.02, 1.8, s * 0.65, 0.06, 0.24, 0.3, 0, headlight);
      break;
    }
    case 'wagon': {
      m.box(0, 1.0, 0, 11, 0.35, 2.7, 0, trim);
      m.box(0, 2.3, 0, 10.6, 2.3, 2.6, 0, { col: 0xffffff, layer: L.METAL, mat: Mat.Paint });
      for (const x of [-4.2, -2.8, 2.8, 4.2]) for (const z of [-0.95, 0.95]) wheel(m, x, z, 0.5, 0.2);
      break;
    }
  }
  return m.data();
}

// ---------- small things drawn with the vehicle shader ----------

/** a garden gnome, all in gold */
export function buildGnome(): Vertices {
  const m = new MeshBuilder();
  const gold: Look = { col: 0xffffff, layer: L.WHITE, mat: Mat.Paint };
  const beard: Look = { col: 0xfff1c4, layer: L.WHITE };
  m.cylinder(0, 0, 0, 0.42, 0.24, 0.16, 8, gold, true);
  m.ball(0, 0.55, 0, 0.17, 0.17, 0.17, gold, 8, 6);
  m.ball(0.1, 0.47, 0, 0.12, 0.14, 0.13, beard, 7, 5);
  m.ball(0.17, 0.57, 0, 0.05, 0.05, 0.05, gold, 6, 4);
  m.cylinder(0, 0, 0.64, 1.06, 0.19, 0, 8, gold, false);
  for (const s of [-1, 1]) m.box(0.04, 0.06, s * 0.11, 0.22, 0.12, 0.14, 0, { col: 0x6a4a20, layer: L.WHITE });
  return m.data();
}

/** the golden raven from the town hall */
export function buildStatue(): Vertices {
  const m = new MeshBuilder();
  const gold: Look = { col: 0xffffff, layer: L.WHITE, mat: Mat.Paint };
  const stone: Look = { col: 0x8f8a82, layer: L.CONCRETE };
  m.box(0, 0.45, 0, 1.3, 0.9, 1.3, 0, stone);
  m.box(0, 0.98, 0, 1.0, 0.16, 1.0, 0, stone);
  for (const s of [-1, 1]) m.box(0.05, 1.22, s * 0.16, 0.12, 0.4, 0.1, 0, gold);
  m.ball(0, 1.7, 0, 0.62, 0.42, 0.4, gold, 10, 7);
  m.ball(0.55, 2.12, 0, 0.27, 0.27, 0.25, gold, 8, 6);
  m.box(0.9, 2.1, 0, 0.34, 0.1, 0.1, 0, gold);
  for (const s of [-1, 1]) {
    m.quad([-0.45, 1.85, s * 0.35], [0.3, 1.9, s * 0.35], [-0.1, 2.45, s * 1.15], [-0.75, 2.2, s * 0.95], gold);
    m.quad([0.3, 1.9, s * 0.35], [-0.45, 1.85, s * 0.35], [-0.75, 2.2, s * 0.95], [-0.1, 2.45, s * 1.15], gold);
  }
  m.box(-0.75, 1.6, 0, 0.55, 0.08, 0.4, 0, gold);
  return m.data();
}

/** uncle Lojza's last vehicle */
export function buildCoffin(): Vertices {
  const m = new MeshBuilder();
  const wood: Look = { col: 0x7a4a2a, layer: L.WOOD };
  const lid: Look = { col: 0x96603a, layer: L.WOOD };
  const brass: Look = { col: 0xf2c552, layer: L.WHITE, mat: Mat.Glass };
  loft(m, [
    { x: -1.08, y0: 0, y1: 0.36, w: 0.48 },
    { x: 0.42, y0: 0, y1: 0.42, w: 0.9 },
    { x: 1.08, y0: 0, y1: 0.36, w: 0.62 },
  ], wood, lid, [wood, wood]);
  loft(m, [
    { x: -0.98, y0: 0.36, y1: 0.46, w: 0.34 },
    { x: 0.42, y0: 0.42, y1: 0.54, w: 0.66 },
    { x: 0.98, y0: 0.36, y1: 0.46, w: 0.44 },
  ], wood, lid, [wood, wood]);
  m.box(0.1, 0.57, 0, 0.75, 0.04, 0.1, 0, brass);
  m.box(0.3, 0.57, 0, 0.1, 0.04, 0.42, 0, brass);
  for (const s of [-1, 1]) for (const x of [-0.6, 0.55]) m.box(x, 0.2, s * 0.44, 0.22, 0.07, 0.04, 0, brass);
  return m.data();
}
