/**
 * The square as a patrol car knows it: where it fits between the stalls, and how far it is from everywhere to the man they
 * are after. Only the square: in the rest of the town they keep to the streets, and a yard or a park is a place to hide.
 */
import { dist } from '../core/math.ts';
import type { City } from '../world/city.ts';
import type { Collision } from '../world/collision.ts';
import { half, HS, VS } from '../world/layout.ts';
import type { RoadNode } from '../world/roads.ts';

type Place = { x: number; z: number };

/** the streets round the square, and the square between them */
const WEST = VS[2], EAST = VS[3], NORTH = HS[2], SOUTH = HS[3];
const EDGE = { x0: WEST.c + half(WEST), z0: NORTH.c + half(NORTH), x1: EAST.c - half(EAST), z1: SOUTH.c - half(SOUTH) };
/** the grid takes in those streets too, so the best way in comes out by itself. Its outermost cells are a wall */
const CELL = 2.5;
const X0 = WEST.c - 10, Z0 = NORTH.c - 12, NX = Math.ceil((EAST.c + 10 - X0) / CELL), NZ = Math.ceil((SOUTH.c + 10 - Z0) / CELL);
const X = (c: number) => X0 + ((c % NX) + 0.5) * CELL, Z = (c: number) => Z0 + (Math.floor(c / NX) + 0.5) * CELL;
const FAR = 1e6;
/** from a cell to its eight neighbours */
const STEPS = [-1, 1, -NX, NX, -NX - 1, NX + 1, 1 - NX, NX - 1], METRES = STEPS.map((_, k) => CELL * (k < 4 ? 1 : Math.SQRT2));

export class Hunt {
  private col: Collision;
  private corners: RoadNode[];
  /** what a metre costs there: more by a wall, FAR where no car fits. Nobody needs it before the first chase on the square */
  private price: Float64Array | null = null;
  private way = new Float64Array(NX * NZ);

  constructor(city: City) {
    this.col = city.col;
    this.corners = city.roads.nodes.filter((n) => (n.x === WEST.c || n.x === EAST.c) && (n.z === NORTH.c || n.z === SOUTH.c));
  }

  /** how far it is to the square; on it nothing */
  static outside(x: number, z: number): number {
    return Math.hypot(Math.max(EDGE.x0 - x, 0, x - EDGE.x1), Math.max(EDGE.z0 - z, 0, z - EDGE.z1));
  }

  /** is a man there out in the open? Under the arcades he is not: no car gets in there, and he can lose them */
  static open(x: number, z: number): boolean {
    const arcades = (x < EDGE.x0 + 13.3 || x > EDGE.x1 - 13.3) && z > EDGE.z0 + 16 && z < EDGE.z1 - 9;
    return !arcades && Hunt.outside(x, z) === 0;
  }

  private survey(): Float64Array {
    const price = new Float64Array(NX * NZ).fill(FAR);
    for (let j = 1; j < NZ - 1; j++)
      for (let c = j * NX + 1; c < (j + 1) * NX - 1; c++)
        if (!this.col.solid(X(c), Z(c), 1.5)) price[c] = this.col.solid(X(c), Z(c), 2.6) ? 2 : 1;
    return price;
  }

  /** works out how far it is from everywhere to him. Is there any way at all? */
  seek(x: number, z: number): boolean {
    const price = (this.price ??= this.survey()), way = this.way.fill(FAR);
    // it ends wherever nothing stands between the two of them any more, or at least as near as one gets
    const i0 = Math.floor((x - X0) / CELL), j0 = Math.floor((z - Z0) / CELL);
    const queue: number[] = [];
    let near = -1, nd = FAR;
    for (let j = Math.max(0, j0 - 4); j <= Math.min(NZ - 1, j0 + 4); j++)
      for (let c = j * NX + Math.max(0, i0 - 4); c <= j * NX + Math.min(NX - 1, i0 + 4); c++) {
        if (price[c] === FAR) continue;
        const d = dist(X(c), Z(c), x, z);
        if (d < nd) {
          nd = d;
          near = c;
        }
        if (d < 10 && this.col.clear(X(c), Z(c), x, z, 0.45)) {
          way[c] = d;
          queue.push(c);
        }
      }
    if (near < 0) return false;
    if (!queue.length) {
      way[near] = nd;
      queue.push(near);
    }
    // and from there it spreads like water; a cell comes again when somebody has found a shorter way to it
    for (let head = 0; head < queue.length; head++) {
      const c = queue[head];
      for (let k = 0; k < 8; k++) {
        const n = c + STEPS[k], d = way[c] + METRES[k] * price[n];
        if (d < way[n]) {
          way[n] = d;
          queue.push(n);
        }
      }
    }
    // (should he have found a place that is cut off from the streets, they do without it)
    return this.far(this.corners[0]) < FAR;
  }

  /** the cell a car stands in, or the best one next to it when it has come too close to something; -1 where there is no way */
  private cell(x: number, z: number): number {
    const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL);
    if (i < 1 || j < 1 || i > NX - 2 || j > NZ - 2) return -1;
    let best = j * NX + i, bd = this.way[best];
    if (bd < FAR) return best;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const c = (j + dj) * NX + i + di, d = this.way[c] + dist(x, z, X(c), Z(c)) * 2;
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
    return bd < FAR ? best : -1;
  }

  /** where to steer from there: as far down the way as nothing stands between */
  ahead(x: number, z: number): Place | null {
    let c = this.cell(x, z);
    if (c < 0) return null;
    for (let n = 0; n < 12; n++) {
      let next = c;
      for (const step of STEPS) if (this.way[c + step] < this.way[next]) next = c + step;
      if (next === c || (n && !this.col.clear(x, z, X(next), Z(next), 1.35))) break;
      c = next;
    }
    return { x: X(c), z: Z(c) };
  }

  /** from out in the streets: the crossroads from where it is really the shortest way in, not the one nearest as the crow flies */
  gate(v: Place): { id: number; far: number } {
    let id = 0, far = Infinity;
    for (const n of this.corners) {
      // (the streets are a grid: round a block it is the same either way)
      const d = Math.abs(n.x - v.x) + Math.abs(n.z - v.z) + this.way[this.cell(n.x, n.z)];
      if (d < far) {
        far = d;
        id = n.id;
      }
    }
    return { id, far };
  }

  /** how far it is to him from there */
  far(v: Place): number {
    const c = this.cell(v.x, v.z);
    return c < 0 ? this.gate(v).far : this.way[c];
  }
}
