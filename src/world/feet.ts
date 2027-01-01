/** the ground is darker at the foot of whatever stands on it: what the light map has to know, 12 numbers each, see lightVS */
import type { Collision } from './collision.ts';
import { RIVER, Surf } from './layout.ts';

export function feet(col: Collision, surf: Uint8Array): Float32Array {
  const out: number[] = [];
  const put = (x: number, z: number, hx: number, hz: number, round: number, reach: number, dark: number) => out.push(x, z, reach, 2, hx, hz, round, dark, 1, 0, 0, 0);
  for (const { x0, z0, x1, z1 } of col.boxes) {
    // the walls at the edge of the world and along the river are there to stop people, nobody can see them
    if (x0 < 0 || z0 < 0 || x1 > col.size || z1 > col.size || (x0 < RIVER.x0 && x1 > RIVER.x1 && z1 - z0 > 1)) continue;
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, thin = Math.min(x1 - x0, z1 - z0);
    // a pond has but a low rim, a fence has gaps in it, a garden wall is no house
    const pond = surf[Math.floor(z) * col.size + Math.floor(x)] === Surf.Water;
    const [reach, dark] = pond || thin < 0.3 ? [0.8, 0.35] : thin < 0.8 ? [1.2, 0.5] : [1.7, 0.72];
    put(x, z, (x1 - x0) / 2, (z1 - z0) / 2, 0, reach, dark);
  }
  for (const c of col.circles) put(c.x, c.z, 0, 0, c.r, c.r > 1 ? 1.5 : 0.7, c.r > 1 ? 0.62 : 0.5);
  return new Float32Array(out);
}
