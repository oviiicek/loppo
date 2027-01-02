/** the town from above: corner radar and the big map */
import type { Game } from '../game/game.ts';
import { half, HS, RAIL_Z, RIVER, QUAY, VS, WORLD } from '../world/layout.ts';

/** place, caption, and where the caption goes relative to its dot (in text heights) */
const LABELS: [string, string, number, number][] = [
  ['trafika', 'Trafika', 0, -1], ['hospoda', 'Hospoda', -1.6, 0], ['ruda', 'Autoservis', 0, 1.6], ['lakovna', 'Lakovna', 0, -1],
  ['kocourek', 'Kocourek', -0.8, -1], ['nemocnice', 'Špitál', 0, -1], ['policie', 'Policie', 0, 1.6], ['hrbitov', 'Hřbitov', 0.8, 1.4],
  ['pivovar', 'Pivovar', -0.8, -1], ['nadrazi', 'Nádraží', 0, -1], ['radnice', 'Radnice', 0, -1], ['vecerka', 'Večerka', 1.2, -0.6], ['zbrane', 'Zbraně', 1.6, -0.5],
  ['krtci', 'Krtci', 0, 1.6],
];

export class TownMap {
  private base: HTMLCanvasElement;
  private g: Game;
  /** how many metres the radar reaches */
  private range = 75;

  constructor(g: Game) {
    this.g = g;
    const cv = (this.base = document.createElement('canvas'));
    cv.width = cv.height = WORLD;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#3f6b3a';
    c.fillRect(0, 0, WORLD, WORLD);
    c.fillStyle = '#3d7ea6';
    c.fillRect(RIVER.x0, 0, RIVER.x1 - RIVER.x0, WORLD);
    c.fillStyle = '#8d877c';
    c.fillRect(RIVER.x0 - QUAY, 0, QUAY, WORLD);
    c.fillRect(RIVER.x1, 0, QUAY, WORLD);
    for (const f of g.city.footprints) {
      c.fillStyle = f.col;
      c.fillRect(f.x0, f.z0, Math.max(1.5, f.x1 - f.x0), Math.max(1.5, f.z1 - f.z0));
    }
    // streets
    const nodes = g.city.roads.nodes;
    c.lineCap = 'square';
    for (const pass of [0, 1]) {
      for (const n of nodes)
        for (const l of n.links) {
          if (l < n.id) continue;
          const s = g.city.roads.street(n.id, l);
          c.strokeStyle = pass ? '#4b4e55' : '#aaa598';
          c.lineWidth = pass ? s.w : half(s) * 2;
          c.beginPath();
          c.moveTo(n.x, n.z);
          c.lineTo(nodes[l].x, nodes[l].z);
          c.stroke();
        }
      // roads run on to the edge of the map
      for (const s of VS) {
        c.fillStyle = pass ? '#4b4e55' : '#aaa598';
        const w = pass ? s.w : half(s) * 2;
        c.fillRect(s.c - w / 2, 14, w, HS[0].c - 14);
        c.fillRect(s.c - w / 2, HS[HS.length - 1].c, w, WORLD - 28 - HS[HS.length - 1].c);
      }
      for (const s of HS) {
        c.fillStyle = pass ? '#4b4e55' : '#aaa598';
        const w = pass ? s.w : half(s) * 2;
        c.fillRect(14, s.c - w / 2, VS[0].c - 14, w);
        c.fillRect(VS[VS.length - 1].c, s.c - w / 2, WORLD - 14 - VS[VS.length - 1].c, w);
      }
    }
    c.strokeStyle = '#c9c2b4';
    c.lineWidth = 4;
    c.setLineDash([3, 3]);
    c.beginPath();
    c.moveTo(0, RAIL_Z);
    c.lineTo(WORLD, RAIL_Z);
    c.stroke();
  }

  private dot(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = '#111';
    c.stroke();
  }

  private arrow(c: CanvasRenderingContext2D, x: number, y: number, a: number, s: number) {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.beginPath();
    c.moveTo(s, 0);
    c.lineTo(-s * 0.8, s * 0.7);
    c.lineTo(-s * 0.4, 0);
    c.lineTo(-s * 0.8, -s * 0.7);
    c.closePath();
    c.fillStyle = '#fff';
    c.strokeStyle = '#111';
    c.lineWidth = 2;
    c.fill();
    c.stroke();
    c.restore();
  }

  /**
   * Where the police look for him: a flat tint and a broad rim with a dark edge, so that it shows on grass and on asphalt alike
   * and is not taken for the mark of a job. Blue while nobody sees him, red when they are after him.
   */
  private circle(c: CanvasRenderingContext2D, x: number, y: number, r: number, line: number) {
    const lost = this.g.wanted.lost;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = lost ? 'rgba(60, 120, 255, 0.3)' : 'rgba(255, 50, 40, 0.24)';
    c.fill();
    c.lineWidth = line * 2;
    c.strokeStyle = 'rgba(10, 10, 20, 0.75)';
    c.stroke();
    c.lineWidth = line;
    c.strokeStyle = lost ? '#a9ccff' : '#ff6a58';
    c.stroke();
  }

  /** the little round map that turns with nothing: north stays up */
  radar(c: CanvasRenderingContext2D, size: number) {
    const g = this.g;
    const p = g.player;
    const ring = g.wanted.ring;
    // it always reaches past the nearest way out of the circle: the last fifth of the radar is what lies beyond it
    const out = ring ? ring.r - Math.hypot(p.x - ring.x, p.z - ring.z) : 0;
    const want = Math.max(p.vehicle ? 105 : 75, out * 1.25);
    const range = (this.range += (want - this.range) * 0.2);
    const k = size / (range * 2);
    c.clearRect(0, 0, size, size);
    c.save();
    c.beginPath();
    c.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = '#2b472a';
    c.fillRect(0, 0, size, size);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.base, p.x - range, p.z - range, range * 2, range * 2, 0, 0, size, size);
    if (ring) this.circle(c, size / 2 + (ring.x - p.x) * k, size / 2 + (ring.z - p.z) * k, ring.r * k, size * 0.022);
    for (const v of g.vehicles) {
      if (!v.siren) continue;
      this.dot(c, size / 2 + (v.x - p.x) * k, size / 2 + (v.z - p.z) * k, size * 0.035, (g.time * 3) % 1 < 0.5 ? '#2f6bff' : '#ff3b30');
    }
    const pin = (x: number, z: number, color: string, r: number) => {
      let dx = (x - p.x) * k, dy = (z - p.z) * k;
      const d = Math.hypot(dx, dy), max = size / 2 - r - 3;
      if (d > max) {
        dx *= max / d;
        dy *= max / d;
      }
      this.dot(c, size / 2 + dx, size / 2 + dy, r, color);
    };
    const m = g.missions;
    if (!m.active && m.next) {
      const at = g.city.places[m.next.giver];
      pin(at.x, at.z, '#ffd23a', size * 0.055);
    }
    if (m.target) pin(m.target.x, m.target.z, '#43ff7a', size * 0.055);
    this.arrow(c, size / 2, size / 2, p.a, size * 0.065);
    c.restore();
  }

  full(c: CanvasRenderingContext2D, size: number) {
    const g = this.g;
    const k = size / WORLD;
    c.clearRect(0, 0, size, size);
    c.drawImage(this.base, 0, 0, size, size);
    const ring = g.wanted.ring;
    if (ring) this.circle(c, ring.x * k, ring.z * k, ring.r * k, size * 0.007);
    const font = Math.max(10, size * 0.03);
    c.font = `700 ${font}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (const [id, name, ox, oy] of LABELS) {
      const at = g.city.places[id];
      if (!at) continue;
      const x = at.x * k, y = at.z * k;
      this.dot(c, x, y, size * 0.008, '#ddd');
      // keep captions inside the map
      const half = c.measureText(name).width / 2 + 2;
      const tx = Math.max(half, Math.min(size - half, x + ox * font * 1.5));
      const ty = Math.max(font, Math.min(size - font, y + oy * font * 0.8));
      c.strokeStyle = 'rgba(0,0,0,0.8)';
      c.lineWidth = font * 0.28;
      c.strokeText(name, tx, ty);
      c.fillStyle = '#fff';
      c.fillText(name, tx, ty);
    }
    // where a kebab can be had
    c.font = `900 ${font * 0.8}px system-ui, sans-serif`;
    for (const at of Object.values(g.city.places)) {
      if (!at.id.startsWith('kebab')) continue;
      this.dot(c, at.x * k, at.z * k, font * 0.55, '#b6ff5a');
      c.fillStyle = '#16210a';
      c.fillText('K', at.x * k, at.z * k + 0.5);
    }
    const m = g.missions;
    if (!m.active && m.next) {
      const at = g.city.places[m.next.giver];
      this.dot(c, at.x * k, at.z * k, 7, '#ffd23a');
    }
    if (m.target) this.dot(c, m.target.x * k, m.target.z * k, 7, '#43ff7a');
    this.arrow(c, g.player.x * k, g.player.z * k, g.player.a, 10);
  }
}
