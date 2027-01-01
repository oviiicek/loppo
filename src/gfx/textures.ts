/** All surface textures and shop signs are painted here at start-up; the game ships no image files. */
import { Rng } from '../core/rng.ts';

export const L = {
  WHITE: 0,
  ASPHALT: 1,
  SIDEWALK: 2,
  COBBLE: 3,
  GRASS: 4,
  DIRT: 5,
  WATER: 6,
  OLD: 7,
  PANEL: 8,
  BALCONY: 9,
  HOUSE: 10,
  FACTORY: 11,
  CHURCH: 12,
  TILES: 13,
  FLATROOF: 14,
  METAL: 15,
  BRICK: 16,
  PLASTER: 17,
  RAPE: 18,
  WHEAT: 19,
  SHOP: 20,
  CONCRETE: 21,
  BALLAST: 22,
  WOOD: 23,
  LEAVES: 24,
  TUFTS: 25,
  CLOUDS: 26,
} as const;
const LAYERS = 27;
export const TEX_SIZE = 256;

type Ctx = CanvasRenderingContext2D;
type Painter = (c: Ctx, mask: Ctx, rng: Rng) => void;

const S = TEX_SIZE;

function fill(c: Ctx, col: string, x = 0, y = 0, w = S, h = S) {
  c.fillStyle = col;
  c.fillRect(x, y, w, h);
}

/** tileable grain: many tiny dots, wrapped at the edges */
function grain(c: Ctx, rng: Rng, n: number, cols: string[], min = 1, max = 3) {
  for (let i = 0; i < n; i++) {
    const x = rng.range(0, S), y = rng.range(0, S), r = rng.range(min, max);
    c.fillStyle = rng.pick(cols);
    c.fillRect(x, y, r, r);
    if (x + r > S) c.fillRect(x - S, y, r, r);
    if (y + r > S) c.fillRect(x, y - S, r, r);
  }
}

function blotches(c: Ctx, rng: Rng, n: number, col: string, rmin: number, rmax: number) {
  for (let i = 0; i < n; i++) {
    const x = rng.range(0, S), y = rng.range(0, S), r = rng.range(rmin, rmax);
    for (const dx of [-S, 0, S])
      for (const dy of [-S, 0, S]) {
        const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
  }
}

/** tileable blades of grass: one path for each shade, or the start-up would feel it */
function blades(c: Ctx, rng: Rng, n: number, cols: string[], min: number, max: number) {
  c.lineWidth = 1;
  for (const col of cols) {
    c.strokeStyle = col;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const x = rng.range(0, S), y = rng.range(0, S), a = rng.range(0, 6.283), l = rng.range(min, max), dx = Math.cos(a) * l, dy = Math.sin(a) * l;
      for (const ox of x + dx > S ? [0, -S] : x + dx < 0 ? [0, S] : [0])
        for (const oy of y + dy > S ? [0, -S] : y + dy < 0 ? [0, S] : [0]) {
          c.moveTo(x + ox, y + oy);
          c.lineTo(x + ox + dx, y + oy + dy);
        }
    }
    c.stroke();
  }
}

/** tileable clouds, 0..255: every octave has twice as many cells as the one before, and half the say */
function clouds(rng: Rng, cells: number, octaves: number): Float32Array {
  const out = new Float32Array(S * S), from = new Uint8Array(S), to = new Uint8Array(S), part = new Float32Array(S);
  for (let o = 0, weight = 255 / (2 - 2 ** (1 - octaves)); o < octaves; o++, cells *= 2, weight /= 2) {
    for (let i = 0; i < S; i++) {
      const t = (i / S) * cells, k = Math.floor(t), f = t - k;
      from[i] = k;
      to[i] = (k + 1) % cells;
      part[i] = f * f * (3 - 2 * f);
    }
    // first along the rows of cells, then between them
    const rows = new Float32Array(S * cells), dot = new Float32Array(cells);
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) dot[i] = rng.next() * weight;
      for (let x = 0; x < S; x++) rows[j * S + x] = dot[from[x]] + (dot[to[x]] - dot[from[x]]) * part[x];
    }
    for (let y = 0; y < S; y++) {
      const a = from[y] * S, b = to[y] * S, f = part[y];
      for (let x = 0; x < S; x++) out[y * S + x] += rows[a + x] + (rows[b + x] - rows[a + x]) * f;
    }
  }
  return out;
}

function glassPane(c: Ctx, m: Ctx, x: number, y: number, w: number, h: number) {
  const g = c.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#54697d');
  g.addColorStop(0.45, '#2b3846');
  g.addColorStop(0.55, '#3d5064');
  g.addColorStop(1, '#222c38');
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
  m.fillStyle = '#fff';
  m.fillRect(x, y, w, h);
}

function frame(c: Ctx, m: Ctx, x: number, y: number, w: number, h: number, col: string, t = 7, cross = true) {
  fill(c, col, x - t, y - t, w + t * 2, h + t * 2);
  glassPane(c, m, x, y, w, h);
  if (cross) {
    fill(c, col, x + w / 2 - 3, y, 6, h);
    fill(c, col, x, y + h * 0.36, w, 5);
    m.fillStyle = '#000';
    m.fillRect(x + w / 2 - 3, y, 6, h);
    m.fillRect(x, y + h * 0.36, w, 5);
  }
}

const painters: Record<number, Painter> = {
  [L.WHITE]: (c) => fill(c, '#ffffff'),
  [L.ASPHALT]: (c, _m, r) => {
    fill(c, '#55565c');
    blotches(c, r, 18, 'rgba(30,30,36,0.35)', 20, 70);
    blotches(c, r, 10, 'rgba(120,120,128,0.18)', 15, 50);
    grain(c, r, 9000, ['#47484e', '#64656b', '#5b5c62', '#4c4d53', '#77777c'], 1, 2.5);
    c.strokeStyle = 'rgba(28,28,32,0.6)';
    c.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      let x = r.range(20, S - 20), y = r.range(20, S - 20);
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 7; k++) {
        x += r.range(-14, 14);
        y += r.range(2, 12);
        c.lineTo(x, y);
      }
      c.stroke();
    }
  },
  [L.SIDEWALK]: (c, _m, r) => {
    fill(c, '#77736c');
    const n = 4, t = S / n;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const v = r.int(160, 185);
        fill(c, `rgb(${v},${v - 4},${v - 11})`, i * t + 2, j * t + 2, t - 4, t - 4);
      }
    grain(c, r, 3000, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.12)'], 1, 3);
  },
  [L.COBBLE]: (c, _m, r) => {
    fill(c, '#4e4741');
    const n = 9, t = S / n;
    for (let j = 0; j < n; j++)
      for (let i = -1; i <= n; i++) {
        const x = i * t + (j % 2) * t * 0.5 + r.range(-2, 2), y = j * t + r.range(-2, 2);
        const v = r.int(105, 160);
        c.fillStyle = `rgb(${v + r.int(0, 14)},${v},${v - r.int(4, 14)})`;
        c.beginPath();
        c.roundRect(x + 2, y + 2, t - 4, t - 4, 8);
        c.fill();
        c.fillStyle = 'rgba(255,255,255,0.18)';
        c.fillRect(x + 7, y + 5, t - 15, 4);
      }
  },
  // a calm lawn: whatever would be seen to repeat (patches, tufts, flowers) is added by the shader out of TUFTS and CLOUDS
  [L.GRASS]: (c, _m, r) => {
    fill(c, '#697b4a');
    blades(c, r, 2000, ['#5d6e40', '#738651', '#637543', '#7d9059'], 3, 7);
    blades(c, r, 700, ['#8a9b61', '#536434', '#a39c68'], 3, 7);
  },
  [L.DIRT]: (c, _m, r) => {
    fill(c, '#8d7153');
    blotches(c, r, 20, 'rgba(92,70,48,0.5)', 18, 60);
    grain(c, r, 5000, ['#7a6045', '#a1855f', '#94785a', '#665038'], 1, 4);
  },
  [L.WATER]: (c, _m, r) => {
    fill(c, '#2c5a70');
    blotches(c, r, 26, 'rgba(70,130,150,0.45)', 14, 50);
    blotches(c, r, 18, 'rgba(16,44,66,0.45)', 14, 50);
  },
  [L.OLD]: (c, m, r) => {
    fill(c, '#eeeae2');
    grain(c, r, 2600, ['rgba(0,0,0,0.06)', 'rgba(255,255,255,0.18)'], 2, 5);
    // cornice between floors
    fill(c, '#ffffff', 0, 0, S, 14);
    fill(c, '#b4ada2', 0, 14, S, 7);
    // stucco window head
    fill(c, '#ffffff', 66, 42, 124, 16);
    fill(c, '#bdb6aa', 66, 58, 124, 5);
    frame(c, m, 80, 72, 96, 134, '#faf8f2', 10);
    fill(c, '#ffffff', 64, 214, 128, 12);
    fill(c, '#9a9388', 70, 226, 116, 7);
  },
  [L.PANEL]: (c, m, r) => {
    fill(c, '#e9e7e2');
    grain(c, r, 2200, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.2)'], 2, 4);
    fill(c, '#9e9b95', 0, S - 5, S, 5);
    fill(c, '#9e9b95', 0, 0, 4, S);
    frame(c, m, 52, 66, 152, 112, '#fdfdfb', 8);
    fill(c, '#c4c0b8', 40, 188, 176, 9);
  },
  [L.BALCONY]: (c, m, r) => {
    fill(c, '#e9e7e2');
    grain(c, r, 2000, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.2)'], 2, 4);
    fill(c, '#9e9b95', 0, S - 5, S, 5);
    fill(c, '#77746e', 24, 40, 208, 200);
    frame(c, m, 44, 62, 70, 170, '#fdfdfb', 6, false);
    frame(c, m, 128, 62, 84, 104, '#fdfdfb', 6);
    fill(c, '#d9d5cc', 16, 164, 224, 76);
    for (let x = 26; x < 232; x += 18) fill(c, '#8f8b84', x, 174, 5, 58);
    fill(c, '#f6f4ee', 16, 158, 224, 10);
    fill(c, '#6f6b65', 16, 240, 224, 8);
  },
  [L.HOUSE]: (c, m, r) => {
    fill(c, '#f1ede4');
    grain(c, r, 3000, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.2)'], 2, 4);
    frame(c, m, 88, 80, 80, 92, '#ffffff', 8);
    for (const x of [46, 182]) {
      fill(c, '#8a5a36', x, 74, 30, 104);
      for (let y = 82; y < 172; y += 12) fill(c, '#6d4428', x + 3, y, 24, 4);
    }
    fill(c, '#a19a8d', 74, 184, 108, 9);
    fill(c, '#8b847a', 0, S - 18, S, 18);
  },
  [L.FACTORY]: (c, m, r) => {
    fill(c, '#b9bcc0');
    for (let x = 0; x < S; x += 16) {
      fill(c, '#d6d9dc', x, 0, 6, S);
      fill(c, '#8d9196', x + 10, 0, 4, S);
    }
    fill(c, '#5c6066', 0, 44, S, 74);
    for (let x = 6; x < S; x += 64) glassPane(c, m, x, 52, 52, 58);
    grain(c, r, 900, ['rgba(120,70,30,0.25)', 'rgba(0,0,0,0.15)'], 2, 6);
  },
  [L.CHURCH]: (c, m, r) => {
    fill(c, '#e8ddc6');
    for (let y = 0; y < S; y += 32)
      for (let x = (y / 32) % 2 ? -32 : 0; x < S; x += 64) {
        c.strokeStyle = 'rgba(110,95,70,0.35)';
        c.strokeRect(x, y, 64, 32);
      }
    grain(c, r, 2500, ['rgba(0,0,0,0.08)', 'rgba(255,255,255,0.2)'], 2, 5);
    c.fillStyle = '#fbf6ea';
    c.beginPath();
    c.moveTo(88, 224);
    c.lineTo(88, 96);
    c.arc(128, 96, 40, Math.PI, 0);
    c.lineTo(168, 224);
    c.fill();
    c.save();
    m.save();
    for (const k of [c, m]) {
      k.beginPath();
      k.moveTo(98, 214);
      k.lineTo(98, 98);
      k.arc(128, 98, 30, Math.PI, 0);
      k.lineTo(158, 214);
      k.clip();
    }
    glassPane(c, m, 98, 60, 60, 160);
    fill(c, '#d8ceb8', 126, 60, 4, 160);
    for (let y = 100; y < 214; y += 28) fill(c, '#d8ceb8', 98, y, 60, 3);
    c.restore();
    m.restore();
  },
  [L.TILES]: (c, _m, r) => {
    fill(c, '#d8d4d0');
    const rows = 10, cols = 10, h = S / rows, w = S / cols;
    for (let j = 0; j < rows; j++) {
      for (let i = -1; i <= cols; i++) {
        const x = i * w + (j % 2) * w * 0.5, y = j * h;
        const v = r.chance(0.07) ? r.int(140, 165) : r.int(180, 238);
        c.fillStyle = `rgb(${v},${v},${v})`;
        c.beginPath();
        c.roundRect(x + 1, y - 2, w - 2, h + 2, [0, 0, 11, 11]);
        c.fill();
      }
      fill(c, 'rgba(0,0,0,0.3)', 0, j * h + h - 4, S, 3);
    }
    // years of soot and moss
    blotches(c, r, 14, 'rgba(46,52,30,0.16)', 16, 54);
  },
  [L.FLATROOF]: (c, _m, r) => {
    fill(c, '#77767a');
    blotches(c, r, 20, 'rgba(40,40,46,0.4)', 18, 60);
    grain(c, r, 6000, ['#68676b', '#8a898d', '#5c5b60', '#9a9a9c'], 1, 3);
    fill(c, 'rgba(0,0,0,0.25)', 0, 0, S, 3);
    fill(c, 'rgba(0,0,0,0.25)', 0, 0, 3, S);
  },
  [L.METAL]: (c, _m, r) => {
    fill(c, '#c2c6cc');
    for (let x = 0; x < S; x += 32) {
      fill(c, '#e3e6ea', x, 0, 9, S);
      fill(c, '#92979f', x + 20, 0, 7, S);
    }
    blotches(c, r, 10, 'rgba(120,80,40,0.3)', 10, 34);
  },
  [L.BRICK]: (c, _m, r) => {
    fill(c, '#c9bcae');
    const rows = 12, h = S / rows, w = S / 5;
    for (let j = 0; j < rows; j++)
      for (let i = -1; i <= 5; i++) {
        const x = i * w + (j % 2) * w * 0.5;
        c.fillStyle = `rgb(${r.int(150, 188)},${r.int(72, 96)},${r.int(52, 72)})`;
        c.fillRect(x + 2, j * h + 2, w - 4, h - 4);
      }
    grain(c, r, 2500, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.1)'], 1, 3);
  },
  [L.PLASTER]: (c, _m, r) => {
    fill(c, '#ece9e2');
    blotches(c, r, 12, 'rgba(160,150,130,0.18)', 20, 70);
    grain(c, r, 5000, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.25)'], 1, 4);
  },
  [L.RAPE]: (c, _m, r) => {
    fill(c, '#6f8a35');
    blades(c, r, 700, ['#587329', '#86a044'], 3, 6);
    grain(c, r, 6200, ['#dfc437', '#ecd44e', '#c9ab2a', '#f3e27a'], 1.5, 4);
  },
  [L.WHEAT]: (c, _m, r) => {
    fill(c, '#bf9d4e');
    for (let x = 0; x < S; x += 32) fill(c, 'rgba(112,84,34,0.3)', x, 0, 9, S);
    blades(c, r, 1700, ['#a98739', '#cfb063', '#dcc37c', '#b5934a'], 4, 8);
    blades(c, r, 500, ['#ead79b', '#8f7030'], 4, 8);
  },
  [L.SHOP]: (c, m, r) => {
    fill(c, '#d9d3c7');
    grain(c, r, 1500, ['rgba(0,0,0,0.08)', 'rgba(255,255,255,0.2)'], 2, 4);
    fill(c, '#4a3b30', 10, 44, 150, 182);
    glassPane(c, m, 20, 54, 130, 150);
    for (let i = 0; i < 9; i++)
      fill(c, r.pick(['#c94f3d', '#e2b13c', '#4f8f5b', '#4b6fb0', '#ddd3c0']), 28 + (i % 5) * 24, 168 + (i > 4 ? -26 : 4), 16, r.int(16, 26));
    fill(c, '#3b2f27', 176, 56, 66, 200);
    glassPane(c, m, 186, 68, 46, 100);
    fill(c, '#d9b45a', 188, 184, 8, 16);
    fill(c, '#8d857a', 0, S - 24, S, 24);
    fill(c, '#8d857a', 0, 0, S, 14);
  },
  [L.CONCRETE]: (c, _m, r) => {
    fill(c, '#a9a7a2');
    blotches(c, r, 30, 'rgba(90,86,78,0.11)', 10, 40);
    grain(c, r, 4000, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.14)'], 1, 3);
    fill(c, 'rgba(0,0,0,0.25)', 0, 0, S, 3);
    fill(c, 'rgba(0,0,0,0.25)', 0, 0, 3, S);
  },
  [L.BALLAST]: (c, _m, r) => {
    fill(c, '#5f5751');
    grain(c, r, 3500, ['#7a716a', '#8d857c', '#4b443f', '#6e625a', '#968f87'], 4, 9);
  },
  [L.WOOD]: (c, _m, r) => {
    fill(c, '#a9784a');
    for (let x = 0; x < S; x += 32) {
      fill(c, `rgb(${r.int(150, 185)},${r.int(105, 130)},${r.int(65, 85)})`, x, 0, 31, S);
      fill(c, '#5d3f26', x + 31, 0, 1, S);
    }
    grain(c, r, 700, ['rgba(60,36,18,0.35)'], 1, 5);
  },
  // nearly grey, the plants bring their own greens: a dark inside and leaves over it, the later the lighter
  [L.LEAVES]: (c, _m, r) => {
    fill(c, '#5c6a5e');
    const coats: [number, string, string][] = [[230, '#7d8b7c', '#8f9c8a'], [230, '#a3b09a', '#b6c2a8'], [170, '#c9d4b8', '#dde6c8'], [90, '#eff6de', '#ffffee']];
    for (const [n, side, lit] of coats)
      for (let i = 0; i < n; i++) {
        const x = r.range(0, S), y = r.range(0, S), a = r.range(0, 6.283), long = r.range(15, 25), wide = long * r.range(0.26, 0.36);
        for (const dx of x < 26 ? [0, S] : x > S - 26 ? [0, -S] : [0])
          for (const dy of y < 26 ? [0, S] : y > S - 26 ? [0, -S] : [0]) {
            c.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), x + dx, y + dy);
            for (const [half, col] of [[1, side], [-1, lit]] as const) {
              c.fillStyle = col;
              c.beginPath();
              c.moveTo(-long / 2, 0);
              c.quadraticCurveTo(0, half * wide * 1.5, long / 2, 0);
              c.fill();
            }
          }
      }
    c.setTransform(1, 0, 0, 1, 0, 0);
  },
  // what grows higher than the lawn, seen from above: tufts, and flowers that keep together. The mask says where
  [L.TUFTS]: (c, m, r) => {
    fill(c, '#697b4a');
    const stroke = (k: Ctx, col: string, x: number, y: number, dx: number, dy: number, w: number) => {
      k.strokeStyle = col;
      k.lineWidth = w;
      k.beginPath();
      k.moveTo(x, y);
      k.lineTo(x + dx, y + dy);
      k.stroke();
    };
    // (the shader turns every square of this another way, so nothing may cross its edge)
    const spot = (edge: number) => r.range(edge, S - edge);
    let near = [0, 0];
    for (let i = 0; i < 30; i++) {
      // (two or three together, and a bit of shade under them)
      const mate = i % 3 ? 11 : 0, x = mate ? near[0] + r.range(-mate, mate) : spot(38), y = mate ? near[1] + r.range(-mate, mate) : spot(38), big = r.range(5, 11), n = r.int(13, 19);
      near = [x, y];
      stroke(c, '#45562f', x, y, big * 0.35, -big * 0.25, big * 0.8);
      stroke(m, 'rgba(255,255,255,0.5)', x, y, big * 0.35, -big * 0.25, big * 0.8);
      for (const [far, col, w] of [[1, '#4f6535', 2], [1, '#6c8447', 1.4], [0.9, '#8ba35a', 1]] as const)
        for (let k = 0; k < n; k++) {
          const a = r.range(0, 6.283), l = big * far * r.range(0.45, 1.15), ox = r.range(-2, 2), oy = r.range(-2, 2);
          for (const [q, ink] of [[c, col], [m, '#fff']] as const) stroke(q, ink, x + ox, y + oy, Math.cos(a) * l, Math.sin(a) * l, w);
        }
    }
    for (let i = 0; i < 9; i++) {
      const x = spot(22), y = spot(22), col = r.pick(['#f6f4ea', '#f6f4ea', '#f2cf3a', '#f2cf3a', '#b78ad0']);
      for (let k = r.int(7, 15); k > 0; k--) {
        const a = r.range(0, 6.283), d = r.range(0, 17), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
        for (const [q, ink, w] of [[c, '#4a6030', 4], [m, '#888', 4], [c, col, 2.6], [m, '#fff', 2.6]] as const) stroke(q, ink, px - w / 2, py, w, 0, w);
      }
    }
  },
  // four slow clouds in the four channels, for everything that must not look tiled
  [L.CLOUDS]: (c, m, r) => {
    const four = [clouds(r, 4, 4), clouds(r, 6, 4), clouds(r, 5, 3), clouds(r, 16, 3)];
    const col = c.createImageData(S, S), mask = m.createImageData(S, S);
    for (let i = 0, o = 0; i < S * S; i++, o += 4) {
      for (let k = 0; k < 3; k++) col.data[o + k] = four[k][i];
      mask.data[o] = four[3][i];
      col.data[o + 3] = mask.data[o + 3] = 255;
    }
    c.putImageData(col, 0, 0);
    m.putImageData(mask, 0, 0);
  },
};

/** RGBA data for every layer: colour in RGB, window mask in alpha. Row 0 = bottom of the texture. */
export function paintLayers(): { size: number; layers: number; data: Uint8Array } {
  const data = new Uint8Array(S * S * 4 * LAYERS);
  const make = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    return cv.getContext('2d', { willReadFrequently: true })!;
  };
  const col = make(), mask = make();
  for (let layer = 0; layer < LAYERS; layer++) {
    col.clearRect(0, 0, S, S);
    fill(mask, '#000');
    painters[layer](col, mask, new Rng(1000 + layer));
    const a = col.getImageData(0, 0, S, S).data;
    const b = mask.getImageData(0, 0, S, S).data;
    const base = layer * S * S * 4;
    for (let y = 0; y < S; y++) {
      const src = y * S * 4;
      const dst = base + (S - 1 - y) * S * 4;
      for (let x = 0; x < S * 4; x += 4) {
        data[dst + x] = a[src + x];
        data[dst + x + 1] = a[src + x + 1];
        data[dst + x + 2] = a[src + x + 2];
        data[dst + x + 3] = b[src + x];
      }
    }
  }
  return { size: S, layers: LAYERS, data };
}

// ---------- signs ----------
export const SIGN_COLS = 4;
export const SIGN_ROWS = 24;

const signList: { text: string; bg: string; fg: string }[] = [];

/** register a sign text and get its cell in the atlas */
export function signCell(text: string, bg = '#7a1f1f', fg = '#fff4d6'): number {
  let i = signList.findIndex((s) => s.text === text && s.bg === bg);
  if (i < 0) {
    i = signList.length;
    signList.push({ text, bg, fg });
  }
  return i;
}

export function signUv(cell: number): [number, number, number, number] {
  const cx = cell % SIGN_COLS, cy = Math.floor(cell / SIGN_COLS);
  const u0 = cx / SIGN_COLS, u1 = (cx + 1) / SIGN_COLS;
  const v1 = 1 - cy / SIGN_ROWS, v0 = 1 - (cy + 1) / SIGN_ROWS;
  return [u0 + 0.002, v0 + 0.002, u1 - 0.002, v1 - 0.002];
}

/** call after the town has been built (all signs registered) */
export function paintSigns(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = SIGN_ROWS * 64;
  const c = cv.getContext('2d')!;
  const w = 1024 / SIGN_COLS, h = 64;
  signList.forEach((s, i) => {
    const x = (i % SIGN_COLS) * w, y = Math.floor(i / SIGN_COLS) * h;
    c.fillStyle = s.bg;
    c.fillRect(x, y, w, h);
    c.strokeStyle = s.fg;
    c.lineWidth = 4;
    c.strokeRect(x + 6, y + 6, w - 12, h - 12);
    c.fillStyle = s.fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    // one or two lines, each as large as fits
    const lines = s.text.split('\n');
    lines.forEach((line, k) => {
      let size = lines.length > 1 ? 28 : 38;
      do {
        c.font = `900 ${size}px "Arial Narrow", "Roboto Condensed", Arial, sans-serif`;
        size -= 1;
      } while (c.measureText(line).width > w - 24 && size > 12);
      c.fillText(line, x + w / 2, y + (h * (k + 0.5)) / lines.length + (lines.length > 1 ? (k ? -1 : 3) : 2));
    });
  });
  return cv;
}
