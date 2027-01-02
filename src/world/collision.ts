/** static obstacles of the town in a uniform grid */
export interface Box { x0: number; z0: number; x1: number; z1: number }
export interface Circle { x: number; z: number; r: number }

const CELL = 10;

export class Collision {
  private n: number;
  readonly boxes: Box[] = [];
  readonly circles: Circle[] = [];
  private boxCells: number[][];
  private circleCells: number[][];
  readonly size: number;

  constructor(size: number) {
    this.size = size;
    this.n = Math.ceil(size / CELL);
    this.boxCells = Array.from({ length: this.n * this.n }, () => []);
    this.circleCells = Array.from({ length: this.n * this.n }, () => []);
  }

  private cells(x0: number, z0: number, x1: number, z1: number, fn: (i: number) => void) {
    const n = this.n;
    const a = Math.max(0, Math.floor(x0 / CELL)), b = Math.min(n - 1, Math.floor(x1 / CELL));
    const c = Math.max(0, Math.floor(z0 / CELL)), d = Math.min(n - 1, Math.floor(z1 / CELL));
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) fn(j * n + i);
  }

  box(x0: number, z0: number, x1: number, z1: number) {
    const id = this.boxes.push({ x0, z0, x1, z1 }) - 1;
    this.cells(x0, z0, x1, z1, (c) => this.boxCells[c].push(id));
  }

  circle(x: number, z: number, r: number) {
    const id = this.circles.push({ x, z, r }) - 1;
    this.cells(x - r, z - r, x + r, z + r, (c) => this.circleCells[c].push(id));
  }

  /**
   * Calls hit(nx, nz, depth) for every obstacle a circle overlaps; (nx,nz) points out of the obstacle.
   * The callback may return the new centre, later tests use it.
   */
  resolve(x: number, z: number, r: number, hit: (nx: number, nz: number, depth: number) => void): { x: number; z: number } {
    const seenB = new Set<number>(), seenC = new Set<number>();
    this.cells(x - r, z - r, x + r, z + r, (cell) => {
      for (const id of this.boxCells[cell]) {
        if (seenB.has(id)) continue;
        seenB.add(id);
        const b = this.boxes[id];
        const px = Math.max(b.x0, Math.min(x, b.x1)), pz = Math.max(b.z0, Math.min(z, b.z1));
        let dx = x - px, dz = z - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        let nx: number, nz: number, depth: number;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          nx = dx / d; nz = dz / d; depth = r - d;
        } else {
          // centre is inside: leave through the nearest side
          const l = x - b.x0, rr = b.x1 - x, t = z - b.z0, bt = b.z1 - z;
          const m = Math.min(l, rr, t, bt);
          nx = m === l ? -1 : m === rr ? 1 : 0;
          nz = nx !== 0 ? 0 : m === t ? -1 : 1;
          depth = m + r;
        }
        x += nx * depth;
        z += nz * depth;
        hit(nx, nz, depth);
      }
      for (const id of this.circleCells[cell]) {
        if (seenC.has(id)) continue;
        seenC.add(id);
        const c = this.circles[id];
        let dx = x - c.x, dz = z - c.z;
        const d2 = dx * dx + dz * dz, rr = r + c.r;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 0.001;
        dx /= d; dz /= d;
        x += dx * (rr - d);
        z += dz * (rr - d);
        hit(dx, dz, rr - d);
      }
    });
    return { x, z };
  }

  solid(x: number, z: number, r = 0.1): boolean {
    if (x < 0 || z < 0 || x >= this.size || z >= this.size) return true;
    let found = false;
    this.cells(x - r, z - r, x + r, z + r, (cell) => {
      if (found) return;
      for (const id of this.boxCells[cell]) {
        const b = this.boxes[id];
        if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) { found = true; return; }
      }
      for (const id of this.circleCells[cell]) {
        const c = this.circles[id];
        const dx = x - c.x, dz = z - c.z, rr = r + c.r;
        if (dx * dx + dz * dz < rr * rr) { found = true; return; }
      }
    });
    return found;
  }

  /** straight line free of obstacles? It is tried every `step` metres: something thinner can slip between */
  clear(ax: number, az: number, bx: number, bz: number, r = 0.6, step = 1.6): boolean {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(d / step);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.solid(ax + (bx - ax) * t, az + (bz - az) * t, r)) return false;
    }
    return true;
  }
}
