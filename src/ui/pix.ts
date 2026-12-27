/** a tiny pixel painter: the story scenes are drawn small and blown up without smoothing */

export type C = number;

/** '#rrggbb' to the little-endian ABGR word of ImageData */
const memo = new Map<string, C>();
export function c(hex: string): C {
  let v = memo.get(hex);
  if (v === undefined) {
    const n = parseInt(hex.slice(1), 16);
    v = (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
    memo.set(hex, v);
  }
  return v;
}

/** a mix of two colours */
export function mix(a: C, b: C, k: number): C {
  const ch = (s: number) => Math.round(((a >>> s) & 255) * (1 - k) + ((b >>> s) & 255) * k);
  return (0xff000000 | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0;
}

export class Pix {
  readonly cv: HTMLCanvasElement;
  w = 0;
  h = 0;
  d!: Uint32Array;
  private img!: ImageData;
  private ctx: CanvasRenderingContext2D;

  constructor(w: number, h: number, cv = document.createElement('canvas')) {
    this.cv = cv;
    this.ctx = cv.getContext('2d')!;
    this.resize(w, h);
  }

  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.w = this.cv.width = w;
    this.h = this.cv.height = h;
    this.img = this.ctx.createImageData(w, h);
    this.d = new Uint32Array(this.img.data.buffer);
  }

  clear(col: C = 0) {
    this.d.fill(col);
  }

  copy(from: Pix) {
    this.d.set(from.d);
  }

  flush() {
    this.ctx.putImageData(this.img, 0, 0);
  }

  dot(x: number, y: number, col: C) {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = col;
  }

  get(x: number, y: number): C {
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.d[y * this.w + x] : 0;
  }

  rect(x: number, y: number, w: number, h: number, col: C) {
    const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w)), y1 = Math.min(this.h, Math.round(y + h));
    for (let j = y0; j < y1; j++) this.d.fill(col, j * this.w + x0, j * this.w + Math.max(x0, x1));
  }

  /** every other pixel: for stubble, shade and fog */
  dither(x: number, y: number, w: number, h: number, col: C, step = 2) {
    for (let j = Math.round(y); j < y + h; j++)
      for (let i = Math.round(x); i < x + w; i++) if ((i + j * (step - 1)) % step === 0) this.dot(i, j, col);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, col: C) {
    if (rx <= 0 || ry <= 0) return;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      const dy = (y - cy) / ry;
      if (Math.abs(dy) > 1) continue;
      const half = rx * Math.sqrt(1 - dy * dy);
      this.rect(Math.round(cx - half), y, Math.round(cx + half) - Math.round(cx - half) + 1, 1, col);
    }
  }

  /** points as x0, y0, x1, y1, ... filled by scan lines */
  poly(p: number[], col: C) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < p.length; i += 2) {
      lo = Math.min(lo, p[i]);
      hi = Math.max(hi, p[i]);
    }
    for (let y = Math.floor(lo); y <= Math.ceil(hi); y++) {
      const xs: number[] = [];
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const y0 = p[j + 1], y1 = p[i + 1];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) xs.push(p[j] + ((y - y0) / (y1 - y0)) * (p[i] - p[j]));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) this.rect(Math.round(xs[k]), y, Math.round(xs[k + 1]) - Math.round(xs[k]) + 1, 1, col);
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, col: C, t = 1) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      if (t <= 1) this.dot(x, y, col);
      else this.rect(x - (t - 1) / 2, y - (t - 1) / 2, t, t, col);
    }
  }

  /** soft light: blended into what is already there */
  glow(cx: number, cy: number, r: number, col: C, strength = 0.5) {
    for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(this.h, cy + r); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(this.w, cx + r); x++) {
        const q = 1 - Math.hypot(x - cx, y - cy) / r;
        if (q <= 0) continue;
        const i = y * this.w + x;
        this.d[i] = mix(this.d[i], col, Math.min(1, q * q * strength));
      }
  }

  /** a dark line round everything drawn so far (for sprites on a clear ground) */
  outline(col: C) {
    const { w, h, d } = this;
    const edge: number[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (d[i]) continue;
        if ((x > 0 && d[i - 1]) || (x < w - 1 && d[i + 1]) || (y > 0 && d[i - w]) || (y < h - 1 && d[i + w])) edge.push(i);
      }
    for (const i of edge) d[i] = col;
  }

  /** stamp a sprite; clear pixels stay clear */
  blit(s: Pix, x: number, y: number, flip = false) {
    x = Math.round(x);
    y = Math.round(y);
    for (let j = 0; j < s.h; j++) {
      if (y + j < 0 || y + j >= this.h) continue;
      for (let i = 0; i < s.w; i++) {
        const v = s.d[j * s.w + (flip ? s.w - 1 - i : i)];
        if (v && x + i >= 0 && x + i < this.w) this.d[(y + j) * this.w + x + i] = v;
      }
    }
  }

  /** capitals three pixels wide, with Czech accents; returns the width drawn */
  text(s: string, x: number, y: number, col: C, shadow?: C): number {
    let at = Math.round(x);
    for (const ch of s.toUpperCase()) {
      const [base, mark] = ACCENTS[ch] ?? [ch, ''];
      const g = FONT[base] ?? FONT['?'];
      const wide = g[0].length;
      const put = (dx: number, dy: number) => {
        if (shadow !== undefined) this.dot(at + dx + 1, y + dy + 1, shadow);
        this.dot(at + dx, y + dy, col);
      };
      g.forEach((row, j) => [...row].forEach((b, i) => b === '1' && put(i, j)));
      const mid = Math.floor(wide / 2);
      if (mark === 'a') {
        put(mid, -1);
        put(mid + 1, -2);
      } else if (mark === 'h') {
        put(mid - 1, -2);
        put(mid, -1);
        put(mid + 1, -2);
      } else if (mark === 'o') put(mid, -2);
      at += wide + 1;
    }
    return at - Math.round(x) - 1;
  }

  /** the width text() would take */
  measure(s: string): number {
    let n = 0;
    for (const ch of s.toUpperCase()) n += (FONT[ACCENTS[ch]?.[0] ?? ch] ?? FONT['?'])[0].length + 1;
    return n - 1;
  }
}

const ACCENTS: Record<string, [string, string]> = {
  Á: ['A', 'a'], É: ['E', 'a'], Í: ['I', 'a'], Ó: ['O', 'a'], Ú: ['U', 'a'], Ý: ['Y', 'a'],
  Č: ['C', 'h'], Ď: ['D', 'h'], Ě: ['E', 'h'], Ň: ['N', 'h'], Ř: ['R', 'h'], Š: ['S', 'h'], Ť: ['T', 'h'], Ž: ['Z', 'h'], Ů: ['U', 'o'],
};

const FONT: Record<string, string[]> = Object.fromEntries(
  Object.entries({
    A: '010 101 111 101 101', B: '110 101 110 101 110', C: '011 100 100 100 011', D: '110 101 101 101 110', E: '111 100 110 100 111',
    F: '111 100 110 100 100', G: '011 100 101 101 011', H: '101 101 111 101 101', I: '111 010 010 010 111', J: '001 001 001 101 010',
    K: '101 101 110 101 101', L: '100 100 100 100 111', M: '10001 11011 10101 10001 10001', N: '1001 1101 1011 1001 1001',
    O: '010 101 101 101 010', P: '110 101 110 100 100', Q: '010 101 101 111 011', R: '110 101 110 101 101', S: '011 100 010 001 110',
    T: '111 010 010 010 010', U: '101 101 101 101 111', V: '101 101 101 101 010', W: '10001 10001 10101 11011 10001',
    X: '101 101 010 101 101', Y: '101 101 010 010 010', Z: '111 001 010 100 111',
    '0': '111 101 101 101 111', '1': '010 110 010 010 111', '2': '110 001 010 100 111', '3': '110 001 010 001 110', '4': '101 101 111 001 001',
    '5': '111 100 110 001 110', '6': '011 100 111 101 111', '7': '111 001 010 010 010', '8': '111 101 111 101 111', '9': '111 101 111 001 110',
    ' ': '00 00 00 00 00', '.': '0 0 0 0 1', ',': '0 0 0 1 1', '!': '1 1 1 0 1', '?': '110 001 010 000 010', '-': '000 000 111 000 000',
    ':': '0 1 0 1 0', "'": '1 1 0 0 0', '–': '000 000 111 000 000',
  }).map(([k, v]) => [k, v.split(' ')]),
);
