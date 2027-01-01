/**
 * Trees, spruces, bushes and crops. A crown is a handful of round heaps of leaves with single leaves sticking out all
 * over them, so that no edge is left. The camera only ever looks down: what cannot be seen from above is never built.
 * Every kind is grown a few times round the origin and then copied all over the town, each time turned, sized and tinted
 * a little differently.
 */
import { Rng } from '../core/rng.ts';
import { Mat, MeshBuilder, type Look, type P3 } from './geometry.ts';
import { L } from './textures.ts';

interface Heap { x: number; y: number; z: number; r: number; h: number }
/** a corner of a leaf: where, which way it faces, where in the picture of leaves, how light (0..1), how far the wind moves it (0..255) */
interface Corner { p: P3; n: P3; u: number; v: number; t: number; sway: number }
type Grow = (m: MeshBuilder, r: Rng) => void;

const TAU = Math.PI * 2;
/** metres across one repeat of the leaves */
const TILE = 2.6;
/** how many different ones of each kind there are */
const VARIANTS = 3;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const unit = (v: P3): P3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sum = (f: (i: number) => number): P3 => [f(0), f(1), f(2)];

const leafy = (m: MeshBuilder, ...corners: Corner[]) => {
  for (const { p, n, u, v, t, sway } of corners)
    m.vertex(p[0], p[1], p[2], n[0], n[1], n[2], u, v, { col: Math.round(clamp01(t) * 255) << 16, layer: L.LEAVES, mat: Mat.Foliage, extra: Math.min(255, Math.round(sway)) });
};
const bark = (m: MeshBuilder, h: number, r0: number, r1: number, col: number) => m.cylinder(0, 0, 0, h, r0, r1, 5, { col, layer: L.PLASTER }, false);

// ---------- crowns ----------
/** the ways the camera looks from: straight above, and all round at the slant of the edge of the display */
const VIEWS: P3[] = [[0, 1, 0], ...Array.from({ length: 8 }, (_, i) => unit([Math.cos((i / 8) * TAU), 1.05, Math.sin((i / 8) * TAU)]))];
/** how deep in a heap a point is: under 1 inside, 1 on its surface */
const within = (h: Heap, p: P3) => ((p[0] - h.x) / h.r) ** 2 + ((p[1] - h.y) / h.h) ** 2 + ((p[2] - h.z) / h.r) ** 2;
/** does a heap (a bit smaller than it is) stand in the way from p towards d? */
const blocks = (h: Heap, p: P3, d: P3, k = 0.86) => {
  const q: P3 = [(p[0] - h.x) / (h.r * k), (p[1] - h.y) / (h.h * k), (p[2] - h.z) / (h.r * k)], e: P3 = [d[0] / (h.r * k), d[1] / (h.h * k), d[2] / (h.r * k)];
  const a = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, b = q[0] * e[0] + q[1] * e[1] + q[2] * e[2], c = q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - 1;
  return c < 0 || (b < 0 && b * b > a * c);
};
/** n heaps round the trunk: how far from it, how high and how big, each from .. to */
const around = (r: Rng, n: number, far: [number, number], y: [number, number], size: [number, number], flat = 0.88): Heap[] => {
  const turn = r.range(0, TAU);
  return Array.from({ length: n }, (_, i) => {
    const a = turn + ((i + r.range(-0.22, 0.22)) / n) * TAU, d = r.range(...far), s = r.range(...size);
    return { x: Math.cos(a) * d, y: r.range(...y), z: Math.sin(a) * d, r: s, h: s * flat };
  });
};

interface Leaves {
  /** how many single leaves on the edge of a heap one metre wide, and how many on its top */
  rim: number; top: number;
  long: number; wide: number;
  seg?: number;
  /** how many times bigger the tree will be made: its leaves must not grow with it */
  size?: number;
}

function crown(m: MeshBuilder, heaps: Heap[], r: Rng, { rim, top, long, wide, seg = 6, size = 1 }: Leaves) {
  const low = Math.min(...heaps.map((h) => h.y)), high = Math.max(...heaps.map((h) => h.y + h.h));
  const height = (y: number) => clamp01((y - low) / (high - low));
  const mid: P3 = [0, low - (high - low) * 0.3, 0];
  const seen = (h: Heap, ps: P3[]) => VIEWS.some((d) => ps.some((p) => !heaps.some((g) => g !== h && blocks(g, p, d))));
  /** a place on a heap, `up` radians from its top and `a` round it */
  const at = (h: Heap, up: number, a: number) => {
    const s = Math.sin(up), x = s * Math.cos(a), y = Math.cos(up), z = s * Math.sin(a);
    const p: P3 = [h.x + x * h.r, h.y + y * h.h, h.z + z * h.r], own = unit([x / h.r, y / h.h, z / h.r]);
    // every heap is round by itself, and all of them together are round as well
    const all = unit(sum((i) => p[i] - mid[i]));
    // where two heaps meet it is dark
    let crease = 1;
    for (const g of heaps) if (g !== h) crease *= 0.25 + 0.75 * clamp01((within(g, p) - 0.75) / 1.1);
    return {
      p, own, n: unit(sum((i) => own[i] * 0.72 + all[i] * 0.28)), lit: crease * (0.55 + 0.45 * height(p[1])), sway: 90 + 150 * height(p[1]),
      // the picture of leaves lies over it like a cloth
      u: (up * Math.cos(a) * h.r * size) / TILE, v: (up * Math.sin(a) * h.r * size) / TILE,
    };
  };
  for (const h of heaps) {
    const turn = r.range(0, TAU), du = r.next(), dv = r.next();
    const leaf = (up: number, a: number, out: number, light: number) => {
      const q = at(h, up, a), n = q.own, w = r.range(-0.7, 0.7), l = (long / size) * r.range(0.8, 1.25), b = (wide / size) * r.range(0.8, 1.2);
      const jitter: P3 = [r.range(-0.25, 0.25), r.range(-0.15, 0.25), r.range(-0.25, 0.25)], bright = light * r.range(0.8, 1.15), u = r.next(), v = r.next();
      // it points down the slope, a bit to one side and out of the heap
      const down: P3 = [Math.cos(up) * Math.cos(a), -Math.sin(up), Math.cos(up) * Math.sin(a)], side: P3 = [-Math.sin(a), 0, Math.cos(a)];
      const d = unit(sum((i) => down[i] * Math.cos(w) + side[i] * Math.sin(w) + n[i] * out)), s = unit(cross(n, d));
      const spot = (along: number, across: number) => sum((i) => q.p[i] + n[i] * 0.04 + d[i] * l * along + s[i] * b * across);
      const end = spot(0.65, 0);
      if (!seen(h, [end, q.p])) return;
      const nn = unit(sum((i) => q.n[i] + jitter[i])), root = { n: nn, u, t: q.lit * bright * 0.4, sway: q.sway }, f = (b * size) / TILE;
      leafy(m,
        { ...root, p: spot(-0.35, 1), v: v + f },
        { ...root, p: spot(-0.35, -1), v: v - f },
        { p: end, n: nn, u: u + (l * size) / TILE, v, t: (0.3 + 0.7 * q.lit) * bright, sway: q.sway + 25 });
    };
    // single leaves first: what they cover need not be painted twice
    for (let i = 0; i < top; i++) leaf(0.2 + 0.75 * Math.sqrt((i + 0.5) / top), turn + i * 2.39996, 0.3, 1);
    const n = Math.round(rim * h.r * size);
    for (let i = 0; i < n; i++) leaf(i % 2 ? 1.15 : 1.5, turn + ((i + r.range(-0.3, 0.3)) / n) * TAU, i % 2 ? 0.75 : 1.25, i % 2 ? 0.95 : 0.75);
    // the heap itself is a cap with a skirt of teeth under it, the leaves on its edge cover what is between them
    const put = (...qs: ReturnType<typeof at>[]) => {
      if (seen(h, [...qs.map((q) => q.p), sum((i) => (qs[0].p[i] + qs[1].p[i] + qs[2].p[i]) / 3)]))
        leafy(m, ...qs.map((q) => ({ p: q.p, n: q.n, u: q.u + du, v: q.v + dv, t: q.lit * (0.04 + 0.78 * Math.max(0, q.own[1])), sway: q.sway })));
    };
    const ring = (i: number, up: number) => at(h, up, turn + (i / seg) * TAU), cap = at(h, 0, 0);
    for (let i = 0; i < seg; i++) {
      put(cap, ring(i + 1, 0.98), ring(i, 0.98));
      put(ring(i, 0.98), ring(i + 1, 0.98), ring(i + 0.5, 1.62));
    }
  }
}

/** fruit or blossoms on the leaves, in a colour of their own */
function dots(m: MeshBuilder, heaps: Heap[], r: Rng, n: number, wide: number, col: number) {
  const look: Look = { col, layer: L.WHITE, mat: Mat.Foliage, extra: 190 };
  for (let i = 0; i < n; i++) {
    const h = heaps[i % heaps.length], a = r.range(0, TAU), up = r.range(0.2, 1.1), turn = r.range(0, TAU);
    const d: P3 = [Math.sin(up) * Math.cos(a), Math.cos(up), Math.sin(up) * Math.sin(a)], p: P3 = [h.x + d[0] * h.r * 1.06, h.y + d[1] * h.h * 1.06, h.z + d[2] * h.r * 1.06];
    if (heaps.some((g) => g !== h && within(g, p) < 1)) continue;
    const s = unit(cross(d, [0, 0.1, 1])), t = cross(d, s);
    for (const k of [0, 1, 2, 0, 2, 3, 0, 3, 4]) {
      const q = turn + (k / 5) * TAU;
      m.vertex(...sum((j) => p[j] + ((s[j] * Math.cos(q) + t[j] * Math.sin(q)) * wide) / 2), ...d, 0, 0, look);
    }
  }
}

// ---------- trees ----------
export type Kind = 'lime' | 'maple' | 'birch' | 'gold' | 'copper' | 'apple' | 'plum' | 'willow';

const lime: Grow = (m, r) => {
  crown(m, [{ x: r.range(-0.2, 0.2), y: 4.6, z: r.range(-0.2, 0.2), r: 1.2, h: 1.1 }, ...around(r, 5, [1.15, 1.4], [3.2, 3.9], [0.95, 1.25])], r, { rim: 18, top: 5, long: 0.42, wide: 0.2 });
  bark(m, 3, 0.26, 0.18, 0x85776a);
};
/** the old one on the village green is twice the size of any other */
const OLD = 1.9;
const oldLime: Grow = (m, r) => {
  const heaps: Heap[] = [{ x: 0, y: 4.7, z: 0, r: 0.9, h: 0.85 }, ...around(r, 5, [0.85, 1], [4.1, 4.5], [0.72, 0.85]), ...around(r, 8, [1.5, 1.75], [3.1, 3.7], [0.66, 0.85])];
  crown(m, heaps, r, { rim: 17, top: 7, long: 0.48, wide: 0.22, size: OLD });
  bark(m, 3, 0.26, 0.18, 0x85776a);
};
const maple: Grow = (m, r) => {
  crown(m, [{ x: 0, y: 4.5, z: 0, r: 1.25, h: 1.1 }, ...around(r, 6, [1.3, 1.6], [3.1, 3.8], [0.85, 1.1], 0.82)], r, { rim: 17, top: 5, long: 0.46, wide: 0.23 });
  bark(m, 3, 0.28, 0.2, 0x6e6259);
};
const birch: Grow = (m, r) => {
  const heaps: Heap[] = [{ x: 0, y: 5.5, z: 0, r: 0.72, h: 0.8 }];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + r.range(-0.3, 0.3), d = r.range(0.65, 1);
    heaps.push({ x: Math.cos(a) * d, y: 5 - i * 0.34, z: Math.sin(a) * d, r: r.range(0.65, 0.82), h: r.range(0.6, 0.75) });
  }
  crown(m, heaps, r, { rim: 14, top: 2, long: 0.42, wide: 0.18, seg: 5 });
  bark(m, 5, 0.2, 0.08, 0xf2efe6);
  for (let i = 0; i < 5; i++) {
    const a = r.range(0, TAU), y = 0.4 + i * 0.55, k = 0.2 - y * 0.02, c = Math.cos(a) * k, s = Math.sin(a) * k;
    m.quad([c - s * 0.5, y, s + c * 0.5], [c + s * 0.5, y, s - c * 0.5], [c + s * 0.5, y + 0.14, s - c * 0.5], [c - s * 0.5, y + 0.14, s + c * 0.5], { col: 0x24211f, layer: L.WHITE });
  }
};
const fruit = (col: number): Grow => (m, r) => {
  const heaps: Heap[] = [{ x: 0, y: 3.9, z: 0, r: 1.25, h: 1.1 }, ...around(r, 4, [1.1, 1.35], [2.9, 3.4], [1, 1.25])];
  dots(m, heaps, r, 20, 0.4, col);
  crown(m, heaps, r, { rim: 14, top: 4, long: 0.54, wide: 0.26 });
  bark(m, 2.6, 0.26, 0.2, 0x7d7064);
};
/** long locks that rise a little and then hang almost to the ground, over a dark inside */
const willow: Grow = (m, r) => {
  for (let i = 0; i < 46; i++) {
    const low = i % 2, a = i * 2.39996 + r.range(-0.2, 0.2), c = Math.cos(a), s = Math.sin(a), w = r.range(0.2, 0.3), u = r.next(), v = r.next(), light = r.range(0.8, 1.1);
    const at = (d: number, y: number, side: number, t: number, sway: number): Corner => ({
      p: [c * d - s * side, y, s * d + c * side], n: unit([c * d - s * side * 1.5, 2.6 - d * 0.7, s * d + c * side * 1.5]), u: u + d / TILE, v: v + side / TILE, t: t * light, sway,
    });
    const [from, top, mid, bend, end, down] = low ? [0.9, 4.5, 1.9, 3.7, 2.6, 1.4] : [0.15, 5.1, 1.25, 4.7, 2.1, 2.7];
    const left = at(mid, bend, -w, 0.6, 150), right = at(mid, bend, w, 0.6, 150);
    leafy(m, at(from, top, 0, low ? 0.35 : 0.85, 110), right, left);
    leafy(m, left, right, at(end * r.range(0.9, 1.1), down * r.range(0.85, 1.2), 0, 1, 250));
  }
  const at = (i: number, d: number, y: number, t: number): Corner => {
    const c = Math.cos((i / 6) * TAU) * d, s = Math.sin((i / 6) * TAU) * d;
    return { p: [c, y, s], n: unit([c, d ? 1.2 : 1, s]), u: c / TILE, v: s / TILE, t, sway: 120 };
  };
  for (let i = 0; i < 6; i++) {
    leafy(m, at(i, 0, 5.25, 0.95), at(i + 1, 0.75, 5, 0.7), at(i, 0.75, 5, 0.7));
    leafy(m, at(i, 0, 4.9, 0), at(i + 1, 1.9, 2.4, 0), at(i, 1.9, 2.4, 0));
  }
  bark(m, 3, 0.34, 0.24, 0x7d7264);
};

/** two colours and a shape for each: the inside of the crown and the ends of the leaves in the sun */
const TREES: Record<Kind, [deep: number, tip: number, Grow]> = {
  lime: [0x2c5724, 0xbfe568, lime],
  maple: [0x1a3d20, 0x7fb650, maple],
  birch: [0x45752f, 0xcde98a, birch],
  gold: [0x4f6220, 0xdccf58, lime],
  copper: [0x29131b, 0x94484c, maple],
  apple: [0x2f5426, 0xa9cf66, fruit(0xd8342a)],
  plum: [0x2b4a2a, 0x93bd66, fruit(0x6a46ae)],
  willow: [0x3d6327, 0xd0e676, willow],
};

// ---------- spruces ----------
/** how far the branches of a storey reach, how high their ends are, how many there are */
type Storey = [far: number, y: number, n: number];
const SPRUCE: Storey[] = [[2.35, 0.75, 11], [2, 1.65, 10], [1.62, 2.55, 9], [1.24, 3.45, 8], [0.86, 4.35, 7], [0.5, 5.25, 5]];
/** the one on the square is twice as big, so it has twice as many of them */
const CHRISTMAS = Array.from({ length: 12 }, (_, i): Storey => [2.5 - i * 0.185, 0.55 + i * 0.44, 20 - Math.round(i * 1.3)]);

/** every branch is a single triangle and round only by its light, `inner` is how far from the trunk it comes into sight */
const spruce = (storeys: Storey[], inner: number): Grow => (m, r) => {
  for (let i = storeys.length - 1; i >= 0; i--) {
    const [far, y, n] = storeys[i], f = i / (storeys.length - 1), turn = r.range(0, TAU), sway = 30 + 180 * f, from = far * (f === 1 ? 0.18 : inner);
    for (let b = 0; b < n; b++) {
      const a = turn + ((b + r.range(-0.15, 0.15)) / n) * TAU, half = (TAU / n) * 0.72, long = far * r.range(0.86, 1.14), u = r.next(), v = r.next();
      const root = (k: number): Corner => ({
        p: [Math.cos(a + half * k) * from, y + (far - from) * (0.62 + 0.9 * f), Math.sin(a + half * k) * from],
        n: unit([Math.cos(a + 1.25 * k) * 0.9, 0.75, Math.sin(a + 1.25 * k) * 0.9]), u, v: v + (0.5 * k * far * half) / TILE, t: 0.12 + 0.3 * f, sway,
      });
      const end: Corner = { p: [Math.cos(a) * long, y - r.range(0, 0.25), Math.sin(a) * long], n: unit([Math.cos(a) * 0.6, 0.9, Math.sin(a) * 0.6]), u: u + long / TILE, v, t: r.range(0.75, 1), sway: sway + 15 };
      leafy(m, root(1), end, root(-1));
    }
  }
  // it is dark inside
  const at = (k: number, d: number, y: number, t: number): Corner => {
    const c = Math.cos((k / 5) * TAU), s = Math.sin((k / 5) * TAU);
    return { p: [c * d, y, s * d], n: unit(d ? [c, 0.5, s] : [0, 1, 0]), u: k * 0.3, v: d, t, sway: d ? 30 : 220 };
  };
  for (let k = 0; k < 5; k++) leafy(m, at(k, 0, 6.7, 0.9), at(k + 1, 1.25, 0.9, 0), at(k, 1.25, 0.9, 0));
  m.cylinder(0, 0, 0, 1.1, 0.25, 0.22, 4, { col: 0x54443a, layer: L.PLASTER }, false);
};

// ---------- bushes and crops ----------
/** most bushes are just green, some are in bloom */
const BLOOM = [0, 0, 0, 0xee8fb4, 0xf6f1e4, 0xf4d444];
const bush = (bloom: number): Grow => (m, r) => {
  const heaps: Heap[] = [{ x: 0, y: 0.35, z: 0, r: 0.72, h: 0.62 }, { x: r.range(0.35, 0.55), y: 0.22, z: r.range(-0.3, 0.3), r: 0.5, h: 0.42 }];
  if (bloom) dots(m, heaps, r, 14, 0.24, bloom);
  crown(m, heaps, r, { rim: 20, top: 5, long: 0.34, wide: 0.15, seg: 5 });
};
/** a few leaves standing round, the first three of them upright */
const tuft: Grow = (m, r) => {
  for (let i = 0; i < 8; i++) {
    const up = i < 3, a = i * 2.39996 + r.range(-0.3, 0.3), c = Math.cos(a), s = Math.sin(a), w = r.range(0.14, 0.22);
    const at = (d: number, y: number, side: number, t: number, sway: number): Corner => ({ p: [c * d - s * side, y, s * d + c * side], n: unit([c * 0.5, 1, s * 0.5]), u: a + d / TILE, v: a + side / TILE, t, sway });
    const root = (side: number) => at(-0.05, up ? 0.3 : 0.26, side, up ? 0.45 : 0.1, 60);
    leafy(m, root(w), at(up ? r.range(0.25, 0.4) : r.range(0.65, 0.9), up ? r.range(0.5, 0.62) : r.range(0.12, 0.3), 0, up ? 1 : 0.8, 150), root(-w));
  }
};

const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((c, k) => c | (Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k), 0);

/** plants them all; what it has once grown it keeps for the next spot */
export class Nursery {
  private grown = new Map<string, MeshBuilder>();

  private plant(m: MeshBuilder, x: number, z: number, s: number, id: string, grow: Grow, deep: number, tip: number, tone = 0) {
    // a die of its own for every spot, so that the rest of the town never notices
    const r = new Rng((Math.round(x * 50) * 73856093) ^ (Math.round(z * 50) * 19349663)), key = id + r.int(1, VARIANTS), t = r.range(-tone, tone);
    let g = this.grown.get(key);
    if (!g) {
      grow((g = new MeshBuilder()), new Rng([...key].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)));
      this.grown.set(key, g);
    }
    m.stamp(g, x, z, s, r.range(0, TAU), mix(deep, tip, Math.max(0, t)), mix(tip, deep, Math.max(0, -t)));
  }

  tree(m: MeshBuilder, x: number, z: number, s: number, kind: Kind) {
    const [deep, tip, grow] = TREES[s >= OLD ? 'lime' : kind];
    this.plant(m, x, z, s, s >= OLD ? 'old' : kind, s >= OLD ? oldLime : grow, deep, tip, 0.12);
  }

  spruce(m: MeshBuilder, x: number, z: number, s: number, silver = false) {
    this.plant(m, x, z, s, 'spruce', spruce(SPRUCE, 0.48), silver ? 0x23423c : 0x102a1a, silver ? 0x9cc4b4 : 0x68a75c, 0.15);
  }

  bush(m: MeshBuilder, x: number, z: number, s: number, die: number) {
    const bloom = BLOOM[Math.floor(die * BLOOM.length)];
    this.plant(m, x, z, s, `bush${bloom}-`, bush(bloom), 0x28491f, 0xa8d362, 0.15);
  }

  /** something that grows in a field, or what is left of it */
  crop(m: MeshBuilder, x: number, z: number, s: number, deep: number, tip: number) {
    this.plant(m, x, z, s, 'crop', tuft, deep, tip);
  }

  /** twelve metres of spruce; `bulb` is asked to hang a light on the end of every other branch */
  christmasTree(m: MeshBuilder, x: number, z: number, bulb: (x: number, y: number, z: number) => void) {
    const s = 1.84, g = new MeshBuilder();
    spruce(CHRISTMAS, 0.62)(g, new Rng(24));
    m.stamp(g, x, z, s, 0, 0x0f2d1b, 0x5a9f58);
    // (a branch is three corners of eight numbers each, and the second of them is its end)
    const v = new Float32Array(g.data().buffer);
    for (let i = CHRISTMAS.reduce((n, [, , k]) => n + k, 0) - 1; i >= 0; i -= 2) bulb(x + v[i * 24 + 8] * s, v[i * 24 + 9] * s, z + v[i * 24 + 10] * s);
  }
}
