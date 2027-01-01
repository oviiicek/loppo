/** the pigeons of the town, more than twice the size of real ones or nobody would see them on a phone. Forward = +x, up = +y, right = +z */
import { MeshBuilder, Mat, type Look, type P3, type Vertices } from '../gfx/geometry.ts';
import { L } from '../gfx/textures.ts';

/** on its feet, and the two halves of a beat: wings up and wings down */
export type PigeonPose = 'sit' | 'up' | 'down';

// (painted, so that there are white and brown ones too)
const c = (col: number, mat: Mat = Mat.Paint): Look => ({ col, layer: L.WHITE, mat });
const BACK = c(0x5f6773), WING = c(0x6d7582), BELLY = c(0xa3a9b3), RUMP = c(0x979da8), CHEST = c(0x3b4350), COLLAR = c(0x24403b), HEAD = c(0x1b2028);
// (and the dark bars dull, or the sun would glint on them and make them white)
const BAR = c(0x1f232b, Mat.Plain), BILL = c(0x8d8378, Mat.Plain), LEG = c(0xd0503f, Mat.Plain);

/** a slice through the bird: how far forward, its top, its bottom and half its width */
type Slice = [f: number, top: number, low: number, wide: number];

/** how high on a slice it is at its widest */
const waist = ([, top, low]: Slice) => low + (top - low) * 0.55;

/** the skin between the slices, from the tail to the neck: a ridge along the back and a keel under the breast */
function trunk(m: MeshBuilder, slices: Slice[], tops: Look[]) {
  for (let i = 0; i + 1 < slices.length; i++) {
    const a = slices[i], b = slices[i + 1];
    const [f0, t0, l0, w0] = a, [f1, t1, l1, w1] = b, s0 = waist(a), s1 = waist(b);
    m.quad([f0, s0, w0], [f1, s1, w1], [f1, t1, 0], [f0, t0, 0], tops[i]);
    m.quad([f1, s1, -w1], [f0, s0, -w0], [f0, t0, 0], [f1, t1, 0], tops[i]);
    m.quad([f0, l0, 0], [f1, l1, 0], [f1, s1, w1], [f0, s0, w0], BELLY);
    m.quad([f1, l1, 0], [f0, l0, 0], [f0, s0, -w0], [f1, s1, -w1], BELLY);
  }
}

/** eight triangles are head enough, and two are a bill */
function head(m: MeshBuilder, f: number, h: number, long: number, high: number, wide: number) {
  const ring: P3[] = [[f + long, h, 0], [f, h, -wide], [f - long, h, 0], [f, h, wide]];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % 4];
    m.tri(a, b, [f, h + high, 0], HEAD);
    m.tri(b, a, [f, h - high, 0], HEAD);
  });
  const tip: P3 = [f + long * 1.55, h - high * 0.35, 0], top: P3 = [f + long * 0.8, h + high * 0.3, 0];
  const side = (s: number): P3 => [f + long * 0.7, h - high * 0.2, s * wide * 0.4];
  m.tri(side(1), tip, top, BILL);
  m.tri(tip, side(-1), top, BILL);
}

const between = (a: P3, b: P3, t: number, up = 0): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + up, a[2] + (b[2] - a[2]) * t];

/** the left half is the mirror of the right one, and its corners go the other way round */
function face(m: MeshBuilder, side: number, a: P3, b: P3, c: P3, d: P3, look: Look) {
  if (side > 0) m.quad(a, b, c, d, look);
  else m.quad(d, c, b, a, look);
}

/** a tail from above, with its dark hem */
function tail(m: MeshBuilder, from: P3, to: P3, wide: number, top: Look) {
  const end = between(from, to, 1.45);
  const row = ([f, h]: P3, w: number, s: number): P3 => [f, h, s * w];
  m.quad(row(from, 0.05, 1), row(from, 0.05, -1), row(to, wide, -1), row(to, wide, 1), top);
  m.quad(row(to, wide, 1), row(to, wide, -1), row(end, wide * 1.15, -1), row(end, wide * 1.15, 1), BAR);
}

function standing(m: MeshBuilder) {
  const slices: Slice[] = [[-0.25, 0.27, 0.2, 0.072], [-0.045, 0.387, 0.126, 0.19], [0.1, 0.423, 0.117, 0.19], [0.216, 0.45, 0.198, 0.122], [0.288, 0.558, 0.414, 0.072]];
  trunk(m, slices, [BACK, WING, CHEST, COLLAR]);
  head(m, 0.333, 0.567, 0.104, 0.086, 0.086);
  tail(m, [-0.2, 0.27, 0], [-0.37, 0.216, 0], 0.086, BACK);
  const [a, b] = slices;
  for (const s of [1, -1]) {
    // two dark bars across the folded wing, which is what makes a pigeon a pigeon
    const ridge = (t: number) => between([a[0], a[1], 0], [b[0], b[1], 0], t, 0.01);
    const edge = (t: number) => between([a[0], waist(a), s * (a[3] + 0.004)], [b[0], waist(b), s * (b[3] + 0.004)], t, 0.01);
    for (const t of [0.22, 0.62]) face(m, s, edge(t), edge(t + 0.2), ridge(t + 0.2), ridge(t), BAR);
    // seen from both sides
    const leg: P3[] = [[-0.01, 0, s * 0.055], [0.055, 0, s * 0.055], [0.027, 0.2, s * 0.063]];
    m.tri(leg[0], leg[1], leg[2], LEG);
    m.tri(leg[1], leg[0], leg[2], LEG);
  }
}

/** in the air the neck is out and the tail is spread. `arm` and `hand` say how far the two halves of a wing are raised, `back` how far the tips are swept */
function flying(m: MeshBuilder, arm: number, hand: number, back: number) {
  trunk(m, [[-0.24, 0.03, -0.02, 0.055], [-0.12, 0.08, -0.07, 0.11], [0.14, 0.09, -0.1, 0.13], [0.3, 0.06, -0.03, 0.065]], [RUMP, WING, COLLAR]);
  head(m, 0.37, 0.04, 0.1, 0.065, 0.065);
  tail(m, [-0.22, 0.02, 0], [-0.39, 0.02, 0], 0.12, BACK);
  for (const s of [1, -1]) {
    const out = (f: number, from: P3, long: number, up: number): P3 => [f, from[1] + Math.sin(up) * long, from[2] + s * Math.cos(up) * long];
    const panel = (a: P3, b: P3, c: P3, d: P3, top: Look, under: Look) => {
      face(m, s, a, b, c, d, top);
      face(m, -s, a, b, c, d, under);
    };
    // forward to the wrist, and from there back to a point
    const lead: P3 = [0.17, 0.07, s * 0.06], trail: P3 = [-0.13, 0.06, s * 0.06];
    const lead1 = out(0.25, lead, 0.3, arm), trail1 = out(-0.07, trail, 0.3, arm);
    const lead2 = out(0.1 - back, lead1, 0.4, hand), trail2 = out(0.02 - back, trail1, 0.38, hand);
    const lead3 = between(lead1, lead2, 0.4), trail3 = between(trail1, trail2, 0.3);
    panel(trail1, lead1, lead, trail, WING, BELLY);
    panel(trail3, lead3, lead1, trail1, WING, BELLY);
    // the feathers at the end are dark
    panel(trail2, lead2, lead3, trail3, BAR, BAR);
    const bar = (t: number) => [between(trail1, lead1, t, 0.014), between(trail, lead, t, 0.014)];
    for (const t of [0.04, 0.32]) {
      const [o0, i0] = bar(t), [o1, i1] = bar(t + 0.15);
      face(m, s, o0, o1, i1, i0, BAR);
    }
  }
}

export function buildPigeon(pose: PigeonPose): Vertices {
  const m = new MeshBuilder();
  if (pose === 'sit') standing(m);
  else if (pose === 'up') flying(m, 0.75, 1.2, 0.24);
  else flying(m, -0.1, -0.45, 0.16);
  return m.data();
}
