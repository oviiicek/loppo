/**
 * The cars once more, with both front doors cut out of them so that they can swing, and with what there is to be seen
 * behind: a floor, two seats, the dark. Only a car with a door open is drawn like this, all others are as they were.
 */
import { MeshBuilder, STRIDE, type Look, type P3, type Vertices } from '../gfx/geometry.ts';
import { L } from '../gfx/textures.ts';
import { buildVehicle, DOORS, paint, With, type VehicleType } from './models.ts';

/** how far a door opens, in radians */
export const WIDE = 1.15;

/** a corner of a flat piece, and its place on the picture that covers it */
type Corner = [x: number, y: number, z: number, u: number, v: number];
/** what is on this side of it has a*x + b*y + c*z below d */
type Plane = [a: number, b: number, c: number, d: number];

/** what of a piece lies on this side of a plane, and what beyond it */
function cut(piece: Corner[], [a, b, c, d]: Plane): [here: Corner[], there: Corner[]] {
  const off = piece.map(([x, y, z]) => a * x + b * y + c * z - d);
  if (!off.some((o) => o < -1e-4)) return [[], piece];
  if (!off.some((o) => o > 1e-4)) return [piece, []];
  const here: Corner[] = [], there: Corner[] = [];
  piece.forEach((p, i) => {
    const q = piece[(i + 1) % piece.length], o = off[i], e = off[(i + 1) % piece.length];
    if (o <= 0) here.push(p);
    if (o >= 0) there.push(p);
    if (o * e >= 0) return;
    const between = p.map((v, k) => v + ((q[k] - v) * o) / (o - e)) as Corner;
    here.push(between);
    there.push(between);
  });
  return [here, there];
}

const plain = (col: number): Look => ({ col, layer: L.WHITE });
const trim = plain(0x38353a), rest = plain(0x5b5148), pane = plain(0x223040), dark = plain(0x19181c), carpet = plain(0x242126), cloth = plain(0x86684a);

export function buildOpen(type: VehicleType): Vertices {
  const { back, front, knee, rake, low, belt, top, inner, outer, pane: side, flare } = DOORS[type]!;
  const m = new MeshBuilder(), all = buildVehicle(type), f = new Float32Array(all.buffer, 0, all.byteLength >> 2), s = new Int8Array(all.buffer, 0, all.byteLength);
  // the hole goes right through the car, from one door to the other
  const hole: Plane[] = [[-1, 0, 0, -back], [1, 0, 0, front], [1, rake, 0, front + rake * knee], [0, -1, 0, -low], [0, 1, 0, top]];
  for (let o = 0; o < all.byteLength; o += STRIDE * 3) {
    const piece = [0, 1, 2].map((k): Corner => {
      const i = (o + k * STRIDE) >> 2;
      return [f[i], f[i + 1], f[i + 2], f[i + 4], f[i + 5]];
    });
    const look: Look = { col: (all[o + 24] << 16) | (all[o + 25] << 8) | all[o + 26], layer: all[o + 28], mat: all[o + 29] };
    const put = (piece: Corner[], door = 0) => {
      // (see VEHICLE in worldVS: a door has the place where it hangs instead of a picture)
      const corner = ([x, y, z, u, v]: Corner) => m.vertex(x, y, z, s[o + 12] / 127, s[o + 13] / 127, s[o + 14] / 127, door ? front : u, door ? (door > 1 ? outer : -outer) : v, { ...look, part: door });
      for (let i = 2; i < piece.length; i++) [piece[0], piece[i - 1], piece[i]].forEach(corner);
    };
    const on = all[o + 31];
    if (on === With.Door) put(piece, piece[0][2] > 0 ? 2 : 1);
    let inside = on === With.Body ? [] : piece;
    const left: Corner[][] = [];
    for (const plane of on === With.Body ? [] : hole) {
      const [here, there] = cut(inside, plane);
      left.push(there);
      if (!(inside = here).length) break;
    }
    if (on === With.Door) continue;
    // (what does not reach into it at all stays in one piece)
    if (!inside.length) {
      put(piece);
      continue;
    }
    for (const q of left) put(q);
    const [right, others] = cut(inside, [0, 0, -1, -inner]);
    put(right, 2);
    // (and what is in the middle would only be in the way)
    put(cut(others, [0, 0, 1, -inner])[0], 1);
  }

  const tip = front - rake * (top - knee);
  for (const door of [1, 2]) {
    /** a face of the right door, and the same one of the left door the other way round */
    const face = (corners: P3[], look: Look) => {
      const at = corners.map(([x, y, z]): P3 => [x, y, door > 1 ? z : -z]), [a, b, c, d] = door > 1 ? at : at.reverse(), hang = door > 1 ? outer : -outer;
      m.quad(a, b, c, d, { ...look, part: door }, front, hang, front, hang);
    };
    const inside = (y0: number, y1: number, x1: number, look: Look, z = inner) => face([[front, y0, z], [back, y0, z], [back, y1, z], [x1, y1, z]], look);
    inside(low, belt, front, trim);
    inside(belt - 0.24, belt - 0.12, front, rest, inner - 0.004);
    if (knee > belt) inside(belt, knee, front, pane);
    if (top > knee) inside(Math.max(knee, belt), top, tip, pane);
    // its top, and the edge that leans back
    face([[back, top, side], [tip, top, side], [tip, top, inner], [back, top, inner]], paint);
    if (top > knee) face([[front, knee, side + flare], [front, knee, inner], [tip, top, inner], [tip, top, side]], paint);
    // the edge that is pulled shut
    face([[back, low, inner], [back, low, outer], [back, belt, outer], [back, belt, inner]], paint);
    face([[back, belt, inner], [back, belt, side], [back, top, side], [back, top, inner]], paint);
  }

  // the floor, the wall behind the seats and what is under the windscreen
  m.quad([back, low, outer], [front, low, outer], [front, low, -outer], [back, low, -outer], carpet);
  m.quad([back, low, outer], [back, low, -outer], [back, belt, -outer], [back, belt, outer], dark);
  m.quad([back, belt, side], [back, belt, -side], [back, top, -side], [back, top, side], dark);
  m.quad([front, low, -outer], [front, low, outer], [front, knee, outer], [front, knee, -outer], dark);
  const high = Math.min(top - 0.12, belt + 0.3) - low;
  for (const z of [-side / 2, side / 2]) {
    m.box(back + 0.33, low + 0.11, z, 0.6, 0.22, side * 0.66, 0, cloth);
    m.box(back + 0.1, low + high / 2, z, 0.17, high, side * 0.62, 0, cloth);
  }
  return m.data();
}
