/** road network: one node per crossroads */
import { BRIDGES, HS, laneOffset, VS, type Street } from './layout.ts';

export interface RoadNode {
  id: number;
  i: number;
  j: number;
  x: number;
  z: number;
  links: number[];
  signal: boolean;
}

export interface RoadGraph {
  nodes: RoadNode[];
  /** street used by the edge a->b */
  street(a: number, b: number): Street;
  nearest(x: number, z: number): number;
  path(from: number, to: number): number[];
  lane(a: number, b: number): number;
}

const SIGNALS = ['1,2', '2,2', '3,2', '4,2', '2,3', '3,3'];

export function buildRoads(): RoadGraph {
  const nodes: RoadNode[] = [];
  const W = VS.length;
  for (let j = 0; j < HS.length; j++)
    for (let i = 0; i < W; i++)
      nodes.push({ id: j * W + i, i, j, x: VS[i].c, z: HS[j].c, links: [], signal: SIGNALS.includes(`${i},${j}`) });
  const link = (a: number, b: number) => {
    nodes[a].links.push(b);
    nodes[b].links.push(a);
  };
  for (let j = 0; j < HS.length; j++)
    for (let i = 0; i < W; i++) {
      if (i + 1 < W && !(i === 0 && !BRIDGES.includes(HS[j].c))) link(j * W + i, j * W + i + 1);
      if (j + 1 < HS.length) link(j * W + i, (j + 1) * W + i);
    }
  const street = (a: number, b: number) => (nodes[a].j === nodes[b].j ? HS[nodes[a].j] : VS[nodes[a].i]);
  return {
    nodes,
    street,
    lane: (a, b) => laneOffset(street(a, b)),
    nearest(x, z) {
      let best = 0, bd = Infinity;
      for (const n of nodes) {
        const d = (n.x - x) ** 2 + (n.z - z) ** 2;
        if (d < bd) {
          bd = d;
          best = n.id;
        }
      }
      return best;
    },
    path(from, to) {
      // Dijkstra on a tiny graph
      const distTo = new Array(nodes.length).fill(Infinity);
      const prev = new Array(nodes.length).fill(-1);
      const done = new Array(nodes.length).fill(false);
      distTo[from] = 0;
      for (;;) {
        let u = -1;
        for (let k = 0; k < nodes.length; k++) if (!done[k] && (u < 0 || distTo[k] < distTo[u])) u = k;
        if (u < 0 || distTo[u] === Infinity || u === to) break;
        done[u] = true;
        for (const v of nodes[u].links) {
          const d = distTo[u] + Math.hypot(nodes[v].x - nodes[u].x, nodes[v].z - nodes[u].z);
          if (d < distTo[v]) {
            distTo[v] = d;
            prev[v] = u;
          }
        }
      }
      const out: number[] = [];
      for (let u = to; u >= 0; u = prev[u]) out.unshift(u);
      return out[0] === from ? out : [from];
    },
  };
}
