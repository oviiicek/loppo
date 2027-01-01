/**
 * Triangle builder. Vertex = 32 bytes:
 *   pos f32x3 | normal i8x4 | uv f32x2 | color u8x4 | info u8x4 (texture layer, material, part, extra)
 */
export const STRIDE = 32;
export type Vertices = Uint8Array<ArrayBuffer>;

export const enum Mat {
  Plain = 0,
  Windows = 1,
  Sign = 2,
  Lamp = 3,
  Water = 4,
  Foliage = 5,
  Ground = 6,
  Headlight = 7,
  Taillight = 8,
  BeaconBlue = 9,
  BeaconRed = 10,
  Glass = 11,
  Paint = 12,
  Bulb = 13,
  Soft = 14,
  /** poles and the like: too thin to hide anyone, so never cut away */
  Thin = 15,
  /** a line painted on the road; flat() tells its corners where they are, for its edges wear off first */
  Line = 16,
}

export interface Look {
  col?: number;
  layer?: number;
  mat?: Mat;
  part?: number;
  extra?: number;
}

export type P3 = [number, number, number];

export class MeshBuilder {
  private buf = new ArrayBuffer(STRIDE * 1024);
  private f = new Float32Array(this.buf);
  private u = new Uint8Array(this.buf);
  private s = new Int8Array(this.buf);
  count = 0;

  private grow(n: number) {
    const need = (this.count + n) * STRIDE;
    if (need <= this.buf.byteLength) return;
    let size = this.buf.byteLength * 2;
    while (size < need) size *= 2;
    const nb = new ArrayBuffer(size);
    new Uint8Array(nb).set(this.u);
    this.buf = nb;
    this.f = new Float32Array(nb);
    this.u = new Uint8Array(nb);
    this.s = new Int8Array(nb);
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, tu: number, tv: number, look: Look) {
    this.grow(1);
    const o = this.count * STRIDE;
    const fo = o >> 2;
    this.f[fo] = x;
    this.f[fo + 1] = y;
    this.f[fo + 2] = z;
    this.s[o + 12] = Math.round(nx * 127);
    this.s[o + 13] = Math.round(ny * 127);
    this.s[o + 14] = Math.round(nz * 127);
    this.s[o + 15] = 0;
    this.f[fo + 4] = tu;
    this.f[fo + 5] = tv;
    const c = look.col ?? 0xffffff;
    this.u[o + 24] = (c >> 16) & 255;
    this.u[o + 25] = (c >> 8) & 255;
    this.u[o + 26] = c & 255;
    this.u[o + 27] = 255;
    this.u[o + 28] = look.layer ?? 0;
    this.u[o + 29] = look.mat ?? 0;
    this.u[o + 30] = look.part ?? 0;
    this.u[o + 31] = look.extra ?? 0;
    this.count++;
  }

  private normalOf(a: P3, b: P3, c: P3): P3 {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }

  /** counter-clockwise seen from the front */
  tri(a: P3, b: P3, c: P3, look: Look, uv: [number, number, number, number, number, number] = [0, 0, 1, 0, 0.5, 1]) {
    const n = this.normalOf(a, b, c);
    this.vertex(a[0], a[1], a[2], n[0], n[1], n[2], uv[0], uv[1], look);
    this.vertex(b[0], b[1], b[2], n[0], n[1], n[2], uv[2], uv[3], look);
    this.vertex(c[0], c[1], c[2], n[0], n[1], n[2], uv[4], uv[5], look);
  }

  /** a bottom-left, b bottom-right, c top-right, d top-left as seen from the front */
  quad(a: P3, b: P3, c: P3, d: P3, look: Look, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    let n = this.normalOf(a, b, c);
    if (!Number.isFinite(n[0])) n = this.normalOf(a, c, d);
    const [nx, ny, nz] = n;
    this.vertex(a[0], a[1], a[2], nx, ny, nz, u0, v0, look);
    this.vertex(b[0], b[1], b[2], nx, ny, nz, u1, v0, look);
    this.vertex(c[0], c[1], c[2], nx, ny, nz, u1, v1, look);
    this.vertex(a[0], a[1], a[2], nx, ny, nz, u0, v0, look);
    this.vertex(c[0], c[1], c[2], nx, ny, nz, u1, v1, look);
    this.vertex(d[0], d[1], d[2], nx, ny, nz, u0, v1, look);
  }

  /** horizontal face looking up; textures are mapped in world space. `tell` gives two numbers (0..1) to each corner, see vState in worldVS */
  flat(x0: number, z0: number, x1: number, z1: number, y: number, look: Look, tile = 4, tell?: (x: number, z: number) => [number, number]) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], look, x0 / tile, -z1 / tile, x1 / tile, -z0 / tile);
    if (!tell) return;
    for (let o = (this.count - 6) * STRIDE; o < this.count * STRIDE; o += STRIDE) {
      // (the numbers of the vertex are only nearly those that were put in)
      const [a, b] = tell(Math.abs(this.f[o >> 2] - x0) < Math.abs(this.f[o >> 2] - x1) ? x0 : x1, Math.abs(this.f[(o >> 2) + 2] - z0) < Math.abs(this.f[(o >> 2) + 2] - z1) ? z0 : z1);
      this.u[o + 30] = Math.round(a * 255);
      this.u[o + 31] = Math.round(b * 255);
    }
  }

  /** vertical wall from a to b (a is left when seen from outside) with whole texture repeats */
  wall(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, look: Look, bay = 3, floor = 3, uStart = 0) {
    const len = Math.hypot(bx - ax, bz - az);
    const nu = Math.max(1, Math.round(len / bay));
    const nv = Math.max(0.05, (y1 - y0) / floor);
    this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], look, uStart, 0, uStart + nu, nv);
  }

  /** four walls of an axis-aligned block */
  walls(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, look: Look, bay = 3, floor = 3, seed = 0) {
    this.wall(x0, z1, x1, z1, y0, y1, look, bay, floor, seed);
    this.wall(x1, z1, x1, z0, y0, y1, look, bay, floor, seed + 17);
    this.wall(x1, z0, x0, z0, y0, y1, look, bay, floor, seed + 31);
    this.wall(x0, z0, x0, z1, y0, y1, look, bay, floor, seed + 47);
  }

  /** box turned by yaw around its centre; sizes are full lengths along forward / up / right */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, yaw: number, look: Look, bottom = false) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const p = (lx: number, ly: number, lz: number): P3 => [cx + c * lx - s * lz, cy + ly, cz + s * lx + c * lz];
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    // right side (+z), front (+x), left (-z), back (-x), top
    this.quad(p(-hx, -hy, hz), p(hx, -hy, hz), p(hx, hy, hz), p(-hx, hy, hz), look, 0, 0, sx / 2, sy / 2);
    this.quad(p(hx, -hy, hz), p(hx, -hy, -hz), p(hx, hy, -hz), p(hx, hy, hz), look, 0, 0, sz / 2, sy / 2);
    this.quad(p(hx, -hy, -hz), p(-hx, -hy, -hz), p(-hx, hy, -hz), p(hx, hy, -hz), look, 0, 0, sx / 2, sy / 2);
    this.quad(p(-hx, -hy, -hz), p(-hx, -hy, hz), p(-hx, hy, hz), p(-hx, hy, -hz), look, 0, 0, sz / 2, sy / 2);
    this.quad(p(-hx, hy, hz), p(hx, hy, hz), p(hx, hy, -hz), p(-hx, hy, -hz), look, 0, 0, sx / 2, sz / 2);
    if (bottom) this.quad(p(-hx, -hy, -hz), p(hx, -hy, -hz), p(hx, -hy, hz), p(-hx, -hy, hz), look);
  }

  cylinder(cx: number, cz: number, y0: number, y1: number, r0: number, r1: number, seg: number, look: Look, cap = true) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      // outward facing: increasing angle goes clockwise seen from above (x east, z south)
      this.quad(
        [cx + c1 * r0, y0, cz + s1 * r0],
        [cx + c0 * r0, y0, cz + s0 * r0],
        [cx + c0 * r1, y1, cz + s0 * r1],
        [cx + c1 * r1, y1, cz + s1 * r1],
        look, i / 2, 0, (i + 1) / 2, (y1 - y0) / 2,
      );
      if (cap && r1 > 0.001)
        this.tri([cx, y1, cz], [cx + c1 * r1, y1, cz + s1 * r1], [cx + c0 * r1, y1, cz + s0 * r1], look);
    }
  }

  /** lumpy low-poly ball (heads, domes; for anything with leaves see plants.ts) */
  ball(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, look: Look, seg = 7, rings = 5, lump = 0) {
    const pt = (i: number, j: number): P3 => {
      const th = (j / rings) * Math.PI;
      const ph = ((i % seg) / seg) * Math.PI * 2 + (j % 2) * 0.35;
      const k = 1 + lump * Math.sin(i * 12.9 + j * 78.2 + cx * 3.1 + cz * 1.7);
      return [cx + Math.sin(th) * Math.cos(ph) * rx * k, cy + Math.cos(th) * ry * k, cz + Math.sin(th) * Math.sin(ph) * rz * k];
    };
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < seg; i++) {
        const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
        if (j > 0) this.tri(a, b, c, look);
        if (j < rings - 1) this.tri(a, c, d, look);
      }
  }

  /** pitched roof over a rectangle; ridge runs along 'x' or 'z'. Four metres of tiles to a picture */
  gable(x0: number, z0: number, x1: number, z1: number, y: number, h: number, axis: 'x' | 'z', over: number, roof: Look, gableWall: Look) {
    const X0 = x0 - over, X1 = x1 + over, Z0 = z0 - over, Z1 = z1 + over;
    // tiles of their own go over the ridge, one after another along it
    const cap: Look = { ...roof, col: [16, 8, 0].reduce((c, k) => c | (Math.min(255, (((roof.col ?? 0xffffff) >> k) & 255) * 1.22) << k), 0) }, top = y + h + 0.12;
    const ridge = (a: P3, b: P3, c: P3, d: P3) => {
      const v = Math.hypot(b[0] - a[0], b[2] - a[2]) / 4;
      this.tri(a, b, c, cap, [0.52, 0, 0.52, v, 0.57, v]);
      this.tri(a, c, d, cap, [0.52, 0, 0.57, v, 0.57, 0]);
    };
    if (axis === 'x') {
      const zm = (z0 + z1) / 2, sl = Math.hypot(h, (Z1 - Z0) / 2);
      this.quad([X0, y, Z1], [X1, y, Z1], [X1, y + h, zm], [X0, y + h, zm], roof, 0, 0, (X1 - X0) / 4, sl / 4);
      this.quad([X1, y, Z0], [X0, y, Z0], [X0, y + h, zm], [X1, y + h, zm], roof, 0, 0, (X1 - X0) / 4, sl / 4);
      ridge([X0, top - 0.16, zm + 0.22], [X1, top - 0.16, zm + 0.22], [X1, top, zm], [X0, top, zm]);
      ridge([X1, top - 0.16, zm - 0.22], [X0, top - 0.16, zm - 0.22], [X0, top, zm], [X1, top, zm]);
      this.tri([x1, y, z1], [x1, y, z0], [x1, y + h, zm], gableWall);
      this.tri([x0, y, z0], [x0, y, z1], [x0, y + h, zm], gableWall);
    } else {
      const xm = (x0 + x1) / 2, sl = Math.hypot(h, (X1 - X0) / 2);
      this.quad([X1, y, Z1], [X1, y, Z0], [xm, y + h, Z0], [xm, y + h, Z1], roof, 0, 0, (Z1 - Z0) / 4, sl / 4);
      this.quad([X0, y, Z0], [X0, y, Z1], [xm, y + h, Z1], [xm, y + h, Z0], roof, 0, 0, (Z1 - Z0) / 4, sl / 4);
      ridge([xm + 0.22, top - 0.16, Z1], [xm + 0.22, top - 0.16, Z0], [xm, top, Z0], [xm, top, Z1]);
      ridge([xm - 0.22, top - 0.16, Z0], [xm - 0.22, top - 0.16, Z1], [xm, top, Z1], [xm, top, Z0]);
      this.tri([x0, y, z1], [x1, y, z1], [xm, y + h, z1], gableWall);
      this.tri([x1, y, z0], [x0, y, z0], [xm, y + h, z0], gableWall);
    }
  }

  /** four sided pointed roof */
  pyramid(x0: number, z0: number, x1: number, z1: number, y: number, h: number, look: Look) {
    const apex: P3 = [(x0 + x1) / 2, y + h, (z0 + z1) / 2];
    const along = (x1 - x0) / 4, deep = (z1 - z0) / 4, up = (half: number) => Math.hypot(h, half) / 4;
    this.tri([x0, y, z1], [x1, y, z1], apex, look, [0, 0, along, 0, along / 2, up(deep * 2)]);
    this.tri([x1, y, z1], [x1, y, z0], apex, look, [0, 0, deep, 0, deep / 2, up(along * 2)]);
    this.tri([x1, y, z0], [x0, y, z0], apex, look, [0, 0, along, 0, along / 2, up(deep * 2)]);
    this.tri([x0, y, z0], [x0, y, z1], apex, look, [0, 0, deep, 0, deep / 2, up(along * 2)]);
  }

  /**
   * A copy of something built round the origin, turned and sized. Its leaves take their colour from two: `deep` is the
   * inside of the crown, `tip` the ends in the sun, and the red of a leaf says how far between them it is
   * (a plant that is not just red keeps its own, so does everything else).
   */
  stamp(from: MeshBuilder, x: number, z: number, s: number, yaw: number, deep: number, tip: number) {
    this.grow(from.count);
    const first = this.count * STRIDE, c = Math.cos(yaw), q = Math.sin(yaw);
    // (one more than 127 would come out as -128 and face the other way)
    const byte = (v: number) => Math.max(-127, Math.min(127, Math.round(v)));
    this.u.set(from.data(), first);
    for (let o = first; o < first + from.count * STRIDE; o += STRIDE) {
      const f = o >> 2, px = this.f[f] * s, pz = this.f[f + 2] * s, nx = this.s[o + 12], nz = this.s[o + 14];
      this.f[f] = x + c * px - q * pz;
      this.f[f + 1] *= s;
      this.f[f + 2] = z + q * px + c * pz;
      this.s[o + 12] = byte(c * nx - q * nz);
      this.s[o + 14] = byte(q * nx + c * nz);
      if (this.u[o + 29] !== Mat.Foliage || this.u[o + 25]) continue;
      // (leaves are as big on a small tree as on a large one)
      this.f[f + 4] *= s;
      this.f[f + 5] *= s;
      const t = this.u[o + 24] / 255;
      for (let k = 0; k < 3; k++) this.u[o + 24 + k] = ((deep >> (16 - k * 8)) & 255) * (1 - t) + ((tip >> (16 - k * 8)) & 255) * t;
    }
    this.count += from.count;
  }

  /** (a view, not a copy: the town has tens of megabytes) */
  data(): Vertices {
    return new Uint8Array(this.buf, 0, this.count * STRIDE);
  }
}
