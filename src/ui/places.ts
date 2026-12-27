/**
 * The places the story talks in. Each is drawn small: a still back wall, somebody busy,
 * a still front (counter, table, desk) and whatever moves on top of it all.
 */
import { BODY_W, drawBody, type Mouth, type Pose, type Who } from './cast.ts';
import { c, mix, Pix, type C } from './pix.ts';

export type PlaceId = 'trafika' | 'vecerka' | 'kitchen' | 'pub' | 'garage' | 'office' | 'graveyard' | 'station' | 'dvur' | 'hrob';

/** w, h: size of the picture; base: the line of the counter top; cx: the middle */
export interface Room { w: number; h: number; base: number; cx: number }

export interface Place {
  host: Who;
  back(p: Pix, r: Room): void;
  fore(p: Pix, r: Room): void;
  /** people, between the back wall and the front */
  folk(p: Pix, r: Room, t: number, who: Who | null, open: Mouth, body: Pix): void;
  /** things that move, over everything */
  over(p: Pix, r: Room, t: number): void;
}

/** the same scatter every time */
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/** put somebody behind the counter, waist hidden */
function stand(p: Pix, r: Room, body: Pix, who: Who, pose: Pose, t: number, speaking: Who | null, open: Mouth, dx = 0, flip = false) {
  drawBody(body, who, t, speaking === who ? open : 0, pose);
  p.blit(body, r.cx - BODY_W / 2 + dx, r.base - 44, flip);
}

function sky(p: Pix, w: number, to: number, top: C, bottom: C, bands = 9) {
  for (let i = 0; i < bands; i++) p.rect(0, Math.floor((i * to) / bands), w, Math.ceil(to / bands) + 1, mix(top, bottom, i / (bands - 1)));
}

/** a board with words on it, centred */
function sign(p: Pix, words: string[], x: number, y: number, board: C, ink: C, edge: C) {
  const wide = Math.max(...words.map((s) => p.measure(s))) + 8;
  const tall = words.length * 9 + 4;
  const left = Math.round(x - wide / 2);
  p.rect(left - 1, y - 1, wide + 2, tall + 2, edge);
  p.rect(left, y, wide, tall, board);
  words.forEach((s, i) => p.text(s, x - p.measure(s) / 2, y + 4 + i * 9, ink));
}

function bottle(p: Pix, x: number, y: number, col: C, tall = 9) {
  p.rect(x, y - tall + 3, 4, tall - 3, col);
  p.rect(x + 1, y - tall, 2, 3, col);
  p.rect(x + 1, y - tall - 1, 2, 1, c('#d8c060'));
  p.rect(x, y - tall + 5, 4, 2, c('#e8e0c8'));
  p.rect(x, y - tall + 3, 1, 2, mix(col, c('#ffffff'), 0.5));
}

function mug(p: Pix, x: number, y: number, full = true) {
  p.rect(x, y - 9, 7, 10, c('#cfe4ec'));
  if (full) p.rect(x + 1, y - 8, 5, 8, c('#e8a21e'));
  if (full) p.rect(x, y - 11, 7, 3, c('#fbf6ec'));
  if (full) p.rect(x + 1, y - 12, 3, 1, c('#fbf6ec'));
  p.rect(x + 1, y - 7, 1, 6, c('#f8d070'));
  p.rect(x + 7, y - 7, 2, 1, c('#cfe4ec'));
  p.rect(x + 8, y - 6, 1, 3, c('#cfe4ec'));
  p.rect(x + 7, y - 3, 2, 1, c('#cfe4ec'));
}

/** puffs going up: steam, smoke */
function puffs(p: Pix, x: number, y: number, t: number, col: C, n = 4, rise = 22, size = 3) {
  for (let i = 0; i < n; i++) {
    const k = (t * 0.45 + i / n) % 1;
    const px = x + Math.sin((k + i) * 7) * 3 * k, py = y - k * rise;
    p.glow(px, py, size + k * size * 1.6, col, 0.75 * (1 - k));
  }
}

function flame(p: Pix, x: number, y: number, t: number, seed: number) {
  const f = Math.sin(t * 13 + seed) * 0.5 + Math.sin(t * 7.3 + seed * 3);
  p.glow(x, y - 2, 7 + f, c('#ffb03a'), 0.55);
  p.ellipse(x, y - 1, 1.4, 2 + f * 0.5, c('#ffb428'));
  p.dot(x, y - 1, c('#fff4c0'));
}

// ---------------------------------------------------------------- the pub

const pub: Place = {
  host: 'franta',
  back(p, r) {
    const { w, base, cx } = r;
    p.rect(0, 0, w, r.h, c('#3b2418'));
    for (let x = (cx % 11) - 11; x < w; x += 11) {
      p.rect(x, 0, 1, base, c('#2a170f'));
      p.rect(x + 1, 0, 1, base, c('#4c2f1e'));
    }
    p.rect(0, base - 17, w, 2, c('#59361f'));
    // a window into the evening
    const wx = cx - 60, wy = base - 68;
    p.rect(wx - 2, wy - 2, 26, 30, c('#6b4526'));
    for (let i = 0; i < 26; i++) p.rect(wx, wy + i, 22, 1, mix(c('#2b2a5c'), c('#e8805a'), i / 25));
    p.rect(wx, wy + 16, 9, 10, c('#1b1530'));
    p.rect(wx + 12, wy + 11, 10, 15, c('#1b1530'));
    for (const [x, y] of [[2, 18], [5, 22], [14, 13], [17, 13], [14, 18], [19, 21]]) p.rect(wx + x, wy + y, 2, 2, c('#ffd86a'));
    p.rect(wx + 10, wy, 2, 26, c('#6b4526'));
    p.rect(wx, wy + 8, 22, 1, c('#6b4526'));
    // the boar over its sign
    const by = base - 72;
    p.ellipse(cx, by, 10, 8, c('#5a4030'));
    p.poly([cx - 10, by - 3, cx - 9, by - 12, cx - 3, by - 7], c('#4a3226'));
    p.poly([cx + 10, by - 3, cx + 9, by - 12, cx + 3, by - 7], c('#4a3226'));
    for (let x = -6; x <= 6; x += 3) p.line(cx + x, by - 8, cx + x + 1, by - 11, c('#2e1e16'));
    p.ellipse(cx, by + 4, 5, 3.5, c('#8a6252'));
    p.rect(cx - 2, by + 3, 1, 2, c('#2e1e16'));
    p.rect(cx + 2, by + 3, 1, 2, c('#2e1e16'));
    p.line(cx - 5, by + 6, cx - 7, by + 1, c('#fbf6ec'));
    p.line(cx + 5, by + 6, cx + 7, by + 1, c('#fbf6ec'));
    for (const x of [-4, 3]) {
      p.rect(cx + x, by - 3, 2, 2, c('#ffd23a'));
      p.dot(cx + x + 1, by - 2, c('#170d14'));
    }
    sign(p, ['U KANCE'], cx, base - 62, c('#7a4a24'), c('#ffd23a'), c('#2a170f'));
    // the bottle shelves
    for (const [y, seed] of [[base - 33, 3], [base - 18, 11]]) {
      const rand = rng(seed);
      const cols = ['#2f7a4a', '#8a2f2a', '#c08a2a', '#35568c', '#d8d0c0', '#5a2a6a'];
      for (let x = cx - 40; x < cx + 40; x += 6) if (rand() > 0.12) bottle(p, x, y, c(cols[Math.floor(rand() * cols.length)]), 8 + Math.floor(rand() * 3));
      p.rect(cx - 43, y + 1, 86, 2, c('#8a5a30'));
      p.rect(cx - 43, y + 3, 86, 1, c('#24130c'));
    }
    // darts, one of them in the plaster
    const dx = cx + 49, dy = base - 56;
    const rings: [number, string][] = [[9, '#161218'], [8, '#e8e0d0'], [6, '#161218'], [5, '#c8302a'], [4, '#e8e0d0'], [2, '#2f8a4a'], [1, '#c8302a']];
    for (const [rad, col] of rings) p.ellipse(dx, dy, rad, rad, c(col));
    p.line(dx + 11, dy - 9, dx + 15, dy - 12, c('#d8d8e0'));
    p.rect(dx + 14, dy - 14, 3, 3, c('#c8302a'));
    for (const x of [cx - 30, cx + 28]) {
      p.line(x, 0, x, base - 80, c('#1a0f0a'));
      p.poly([x - 7, base - 74, x - 3, base - 80, x + 3, base - 80, x + 7, base - 74], c('#2f5b3a'));
      p.rect(x - 2, base - 74, 5, 2, c('#fff0b0'));
      p.glow(x, base - 72, 26, c('#ffcf6a'), 0.45);
    }
  },
  fore(p, r) {
    const { w, h, base, cx } = r;
    p.rect(0, base, w, 4, c('#a86c34'));
    p.rect(0, base, w, 1, c('#d9995a'));
    p.rect(0, base + 4, w, 1, c('#3a1e0e'));
    p.rect(0, base + 5, w, 30, c('#6a3c1c'));
    for (let x = (cx % 18) - 18; x < w; x += 18) {
      p.rect(x + 3, base + 8, 13, 22, c('#5a3016'));
      p.rect(x + 3, base + 8, 13, 1, c('#83502a'));
    }
    p.rect(0, base + 31, w, 2, c('#c9a64a'));
    p.rect(0, base + 35, w, h, c('#241a1f'));
    for (let y = base + 35; y < h; y += 8)
      for (let x = ((y - base - 35) % 16 ? 8 : 0) - 8; x < w; x += 16) p.rect(x, y, 8, 8, c('#2e2228'));
    // two full ones waiting
    mug(p, cx - 33, base);
    mug(p, cx - 23, base + 1);
    // the taps
    p.rect(cx + 22, base - 3, 18, 3, c('#8a6a2a'));
    for (const [i, x] of [cx + 25, cx + 33].entries()) {
      p.rect(x, base - 14, 3, 11, c('#d9b040'));
      p.rect(x, base - 14, 1, 11, c('#fff0a0'));
      p.rect(x, base - 21, 3, 7, c(i ? '#2f7a4a' : '#b0302a'));
      p.rect(x + 3, base - 12, 2, 2, c('#d9b040'));
    }
  },
  folk(p, r, t, who, open, body) {
    stand(p, r, body, 'franta', 'wipe', t, who, open, -2);
  },
  over(p, r, t) {
    const { base, cx } = r;
    // a regular asleep on the counter
    const x = cx - 46, lift = Math.round(Math.sin(t * 1.6) * 0.8);
    p.ellipse(x - 5, base - 5 + lift, 11, 7, c('#55662f'));
    p.ellipse(x + 3, base - 6 + lift, 6, 5.5, c('#d8a080'));
    p.ellipse(x + 2, base - 9 + lift, 6, 3, c('#6a5a50'));
    p.rect(x + 3, base - 6 + lift, 3, 1, c('#3a241c'));
    p.ellipse(x + 8, base - 4 + lift, 2, 2, c('#d8705a'));
    p.ellipse(x - 1, base - 1, 11, 2.5, c('#465526'));
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.4 + i / 3) % 1;
      if (k < 0.9) p.text('Z', x + 6 + k * 12 + Math.sin(k * 9) * 2, base - 18 - k * 24, mix(c('#fbf6ec'), c('#3b2418'), k * 0.7));
    }
    puffs(p, cx + 47, base - 2, t, c('#b8b0b8'), 3, 26, 2);
    p.rect(cx + 43, base - 2, 9, 2, c('#8a8a92'));
    p.rect(cx + 46, base - 3, 6, 1, c('#fbf6ec'));
    p.dot(cx + 52, base - 3, c('#ff6a2a'));
  },
};

// ---------------------------------------------------------------- babka's kitchen

const kitchen: Place = {
  host: 'babka',
  back(p, r) {
    const { w, base, cx } = r;
    p.rect(0, 0, w, r.h, c('#c4d6ac'));
    for (let y = 4; y < base; y += 9)
      for (let x = (cx % 10) + ((y - 4) % 18 ? 5 : 0) - 10; x < w; x += 10) {
        p.dot(x, y, c('#e8f0d8'));
        p.dot(x - 1, y + 1, c('#8fae7a'));
        p.dot(x + 1, y + 1, c('#8fae7a'));
      }
    // tiles behind the stove
    p.rect(0, base - 17, w, 17, c('#e6ece8'));
    for (let x = (cx % 9) - 9; x < w; x += 9) p.rect(x, base - 17, 1, 17, c('#b4c2bc'));
    p.rect(0, base - 9, w, 1, c('#b4c2bc'));
    p.rect(0, base - 18, w, 1, c('#8aa098'));
    for (let x = (cx % 27) - 23; x < w; x += 27) {
      p.rect(x, base - 14, 2, 2, c('#3a6ab0'));
      p.rect(x - 2, base - 13, 6, 1, c('#3a6ab0'));
    }
    // the window, lace and geraniums
    const wx = cx - 58, wy = base - 66;
    p.rect(wx - 2, wy - 2, 33, 36, c('#f4f0e6'));
    for (let i = 0; i < 32; i++) p.rect(wx, wy + i, 29, 1, mix(c('#6f8ed8'), c('#f4b080'), i / 31));
    p.rect(wx + 14, wy, 2, 32, c('#f4f0e6'));
    p.rect(wx, wy + 14, 29, 1, c('#f4f0e6'));
    const lace = c('#fbf8f0');
    for (let x = 0; x < 29; x++) p.rect(wx + x, wy, 1, 5 + Math.round(Math.abs(Math.sin(x * 0.65)) * 3), lace);
    for (let y = 8; y < 24; y += 1) {
      const k = Math.max(1, Math.round(7 - (y - 8) * 0.4));
      p.rect(wx, wy + y, k, 1, lace);
      p.rect(wx + 29 - k, wy + y, k, 1, lace);
    }
    p.dither(wx, wy, 29, 7, c('#d8d4e0'), 3);
    p.rect(wx - 4, wy + 34, 37, 3, c('#e8e2d4'));
    for (const x of [wx + 2, wx + 19]) {
      p.poly([x, wy + 27, x + 9, wy + 27, x + 7, wy + 34, x + 2, wy + 34], c('#c0603a'));
      p.rect(x, wy + 27, 10, 2, c('#d8784e'));
      for (const [a, b] of [[1, 24], [6, 23], [4, 26], [8, 25]]) p.ellipse(x + a, wy + b, 2, 1.6, c('#3f8a3a'));
      for (const [a, b] of [[2, 21], [7, 20], [5, 23]]) p.ellipse(x + a, wy + b, 2, 1.6, c('#e0332c'));
    }
    // grandpa, with the black ribbon
    const px = cx + 17, py = base - 63;
    p.ellipse(px, py, 10, 12, c('#c9a64a'));
    p.ellipse(px, py, 8, 10, c('#d8c4a0'));
    p.ellipse(px, py + 7, 6, 3.5, c('#6a5440'));
    p.ellipse(px, py - 1, 4, 5, c('#b89878'));
    p.rect(px - 4, py - 6, 9, 2, c('#5a4634'));
    p.rect(px - 2, py - 2, 1, 2, c('#3a2a1e'));
    p.rect(px + 2, py - 2, 1, 2, c('#3a2a1e'));
    p.rect(px - 3, py + 2, 7, 2, c('#5a4634'));
    p.line(px + 2, py - 12, px + 11, py - 3, c('#141018'), 3);
    // the cuckoo clock (the pendulum swings on top)
    const kx = cx + 43, ky = base - 74;
    p.poly([kx - 12, ky + 6, kx, ky - 5, kx + 12, ky + 6], c('#5a3418'));
    p.line(kx - 12, ky + 6, kx, ky - 5, c('#8a5a30'), 2);
    p.line(kx, ky - 5, kx + 12, ky + 6, c('#8a5a30'), 2);
    p.rect(kx - 9, ky + 6, 19, 18, c('#6a3e1e'));
    p.rect(kx - 3, ky + 1, 7, 6, c('#2a180c'));
    p.ellipse(kx, ky + 15, 6, 6, c('#f2ead4'));
    p.line(kx, ky + 15, kx, ky + 11, c('#170d14'));
    p.line(kx, ky + 15, kx + 3, ky + 16, c('#170d14'));
    // a shelf of mugs
    p.rect(cx + 30, base - 30, 34, 2, c('#8a5a30'));
    for (const [i, x] of [cx + 33, cx + 43, cx + 53].entries()) {
      p.rect(x, base - 37, 6, 7, c(['#e0e8f0', '#d84a3a', '#3a6ab0'][i]));
      p.rect(x + 6, base - 35, 2, 3, c(['#c0c8d0', '#b0382a', '#2a5090'][i]));
      p.dot(x + 2, base - 34, c('#fbf6ec'));
    }
  },
  fore(p, r) {
    const { w, h, base, cx } = r;
    p.rect(0, base + 34, w, h, c('#8a6a52'));
    for (let y = base + 34; y < h; y += 7)
      for (let x = ((y - base - 34) % 14 ? 7 : 0) - 7; x < w; x += 14) p.rect(x, y, 7, 7, c('#a08066'));
    // the stove
    p.rect(cx - 16, base + 6, 52, 30, c('#e9e6de'));
    p.rect(cx - 16, base + 6, 52, 3, c('#3a363e'));
    p.rect(cx - 16, base + 9, 52, 1, c('#ffffff'));
    p.rect(cx - 9, base + 17, 38, 15, c('#c8c4bc'));
    p.rect(cx - 6, base + 20, 32, 9, c('#2a2630'));
    p.glow(cx + 10, base + 25, 14, c('#ff8a3a'), 0.6);
    p.rect(cx - 7, base + 17, 34, 1, c('#8a8680'));
    for (const x of [-11, -5, 25, 31]) p.ellipse(cx + x, base + 12, 1.6, 1.6, c('#2a2630'));
    // the pot, red with white spots
    p.rect(cx + 2, base - 5, 22, 12, c('#c8262a'));
    p.rect(cx + 2, base - 5, 3, 12, c('#e0484a'));
    p.rect(cx + 1, base - 7, 24, 3, c('#e8e8ee'));
    p.rect(cx - 1, base - 3, 3, 3, c('#8a1a1e'));
    p.rect(cx + 24, base - 3, 3, 3, c('#8a1a1e'));
    for (const [x, y] of [[6, -1], [13, 2], [20, -2], [9, 4], [18, 4]]) p.rect(cx + x, base + y, 2, 2, c('#fbf6ec'));
    // the table with the shopping
    p.rect(cx - 62, base + 3, 40, 4, c('#c8302a'));
    for (let x = 0; x < 40; x += 6) p.rect(cx - 62 + x, base + 3, 3, 4, c('#f4ece0'));
    p.rect(cx - 62, base + 7, 40, 12, c('#c8302a'));
    for (let y = 0; y < 12; y += 4)
      for (let x = (y % 8 ? 3 : 0); x < 40; x += 6) p.rect(cx - 62 + x, base + 7 + y, 3, 4, c('#f4ece0'));
    p.rect(cx - 59, base + 19, 3, 18, c('#6a3e1e'));
    p.rect(cx - 27, base + 19, 3, 18, c('#6a3e1e'));
    p.poly([cx - 56, base - 3, cx - 38, base - 3, cx - 40, base + 3, cx - 54, base + 3], c('#b08040'));
    for (const [x, y] of [[-54, -6], [-49, -7], [-44, -5]]) {
      p.ellipse(cx + x, base + y, 5, 2.4, c('#e8b060'));
      p.line(cx + x - 3, base + y - 1, cx + x + 2, base + y - 1, c('#f8d890'));
    }
    bottle(p, cx - 31, base + 2, c('#2f6a3a'), 13);
  },
  folk(p, r, t, who, open, body) {
    stand(p, r, body, 'babka', 'stir', t, who, open, -12);
  },
  over(p, r, t) {
    const { base, cx } = r;
    puffs(p, cx + 13, base - 9, t, c('#ffffff'), 5, 30, 3);
    // pendulum, weights and the cuckoo
    const kx = cx + 43, ky = base - 74, a = Math.sin(t * 3.2) * 0.45;
    p.line(kx, ky + 24, kx + Math.sin(a) * 15, ky + 24 + Math.cos(a) * 15, c('#c9a64a'));
    p.ellipse(kx + Math.sin(a) * 15, ky + 24 + Math.cos(a) * 15, 2.5, 2.5, c('#ffd23a'));
    for (const x of [-6, 6]) {
      p.line(kx + x, ky + 24, kx + x, ky + 33, c('#8a8680'));
      p.rect(kx + x - 1, ky + 32, 3, 5, c('#4a2a14'));
    }
    if (t % 9 > 8.2) {
      p.rect(kx - 2, ky + 2, 5, 4, c('#ffd23a'));
      p.dot(kx, ky + 3, c('#170d14'));
      p.rect(kx + 3, ky + 3, 2, 1, c('#ff8a2a'));
    }
    // the cat keeps an eye on the pot
    const x = cx + 48, y = base + 36;
    const tail = Math.sin(t * 2.1) * 4;
    p.line(x + 6, y - 2, x + 11, y - 4, c('#2a242c'), 2);
    p.line(x + 11, y - 4, x + 12 + tail * 0.4, y - 11 - tail, c('#2a242c'), 2);
    p.ellipse(x + 1, y - 6, 6, 7, c('#2a242c'));
    p.ellipse(x, y - 15, 5, 4.5, c('#342c36'));
    p.poly([x - 5, y - 17, x - 4, y - 22, x - 1, y - 18], c('#342c36'));
    p.poly([x + 5, y - 17, x + 4, y - 22, x + 1, y - 18], c('#342c36'));
    if (t % 4 > 0.15) {
      p.rect(x - 3, y - 16, 2, 2, c('#d8e04a'));
      p.rect(x + 2, y - 16, 2, 2, c('#d8e04a'));
    }
    p.dot(x, y - 13, c('#e88a9a'));
  },
};

// ---------------------------------------------------------------- the newsstand

const trafika: Place = {
  host: 'babka',
  back(p, r) {
    const { w, base, cx } = r;
    sky(p, w, base + 34, c('#33285c'), c('#f09060'));
    p.ellipse(cx - 46, base - 84, 6, 6, c('#fbeec0'));
    // paneláky
    const rand = rng(21);
    for (let x = -6; x < w + 6; ) {
      const bw = 20 + Math.floor(rand() * 16), bh = 26 + Math.floor(rand() * 34);
      p.rect(x, base + 20 - bh, bw, bh + 14, c('#251c42'));
      for (let j = base + 24 - bh; j < base + 16; j += 6)
        for (let i = x + 3; i < x + bw - 3; i += 5) p.rect(i, j, 2, 3, rand() < 0.3 ? c('#ffd86a') : c('#3a2f62'));
      x += bw + 2;
    }
    // the kiosk
    p.rect(cx - 46, base - 58, 92, r.h, c('#2e7a52'));
    p.rect(cx - 46, base - 58, 3, r.h, c('#3f9a68'));
    p.rect(cx + 43, base - 58, 3, r.h, c('#1f5a3a'));
    p.rect(cx - 52, base - 74, 104, 14, c('#1d5238'));
    p.rect(cx - 52, base - 76, 104, 2, c('#3f9a68'));
    sign(p, ['TRAFIKA'], cx, base - 74, c('#f4ead2'), c('#b0201a'), c('#170d14'));
    for (let x = cx - 52, i = 0; x < cx + 52; x += 8, i++) {
      p.rect(x, base - 60, 8, 7, c(i % 2 ? '#f4ead2' : '#c8302a'));
      p.ellipse(x + 3.5, base - 53, 3.6, 2.6, c(i % 2 ? '#f4ead2' : '#c8302a'));
    }
    // inside: shelves of cigarettes and sweets
    p.rect(cx - 32, base - 49, 64, 49, c('#1e1424'));
    p.glow(cx, base - 46, 40, c('#ffd890'), 0.4);
    for (const y of [base - 37, base - 26, base - 15]) {
      for (let x = cx - 30; x < cx + 30; x += 5) {
        const col = c(['#e8e0d0', '#c8302a', '#3a6ab0', '#e8b030', '#4a9a5a', '#d86aa0'][Math.floor(rand() * 6)]);
        p.rect(x, y - 6, 4, 6, col);
        p.rect(x, y - 4, 4, 1, c('#1e1424'));
      }
      p.rect(cx - 32, y, 64, 1, c('#8a5a30'));
    }
  },
  fore(p, r) {
    const { w, h, base, cx } = r;
    p.rect(cx - 36, base, 72, 4, c('#c89a5a'));
    p.rect(cx - 36, base, 72, 1, c('#e8c484'));
    p.rect(cx - 36, base + 4, 72, 2, c('#1f5a3a'));
    sign(p, ['PIVO ZDRAŽILO!', 'LIDÉ PLÁČOU'], cx, base + 10, c('#f4ead2'), c('#170d14'), c('#c8302a'));
    // magazines pegged at both sides
    const rand = rng(5);
    for (const x of [cx - 46, cx + 33])
      for (let y = base - 46; y < base + 24; y += 17) {
        const col = c(['#d8323a', '#2a7ac8', '#e8a020', '#8a4ab0', '#20a080'][Math.floor(rand() * 5)]);
        p.rect(x, y, 13, 15, col);
        p.rect(x + 2, y + 2, 9, 2, c('#fbf6ec'));
        p.ellipse(x + 6, y + 9, 3, 3.5, c('#eab08a'));
        p.rect(x + 3, y + 5, 7, 2, c('#5b3519'));
        p.rect(x + 2, y + 13, 7, 1, c('#fbf6ec'));
      }
    // the pavement
    p.rect(0, base + 34, w, h, c('#6c6470'));
    p.rect(0, base + 34, w, 2, c('#8c8490'));
    for (let y = base + 44; y < h; y += 12) p.rect(0, y, w, 1, c('#585060'));
    for (let y = base + 34, row = 0; y < h; y += 12, row++) for (let x = (row % 2) * 9; x < w; x += 18) p.rect(x, y, 1, 12, c('#585060'));
  },
  folk(p, r, t, who, open, body) {
    stand(p, r, body, 'babka', 'knit', t, who, open);
  },
  over(p, r, t) {
    const { base, cx } = r;
    // a pigeon that has nowhere to be
    const walk = Math.sin(t * 0.55) * 14, step = Math.floor(t * 5) % 2;
    const x = cx + 40 + walk, y = base + 44;
    p.ellipse(x, y - 4, 5, 3.5, c('#9a9aac'));
    p.poly([x + 4, y - 5, x + 9, y - 3, x + 4, y - 2], c('#74748a'));
    const nod = step ? 1 : -1;
    p.ellipse(x - 4 + nod, y - 8, 2.4, 2.4, c('#7a80a0'));
    p.dot(x - 5 + nod, y - 9, c('#ff8a2a'));
    p.rect(x - 8 + nod, y - 8, 2, 1, c('#d8d0c0'));
    p.line(x - 1 - step, y - 1, x - 1 - step, y + 1, c('#e8704a'));
    p.line(x + 2 + step, y - 1, x + 2 + step, y + 1, c('#e8704a'));
    // leaves on the wind
    for (let i = 0; i < 4; i++) {
      const k = (t * 0.13 + i * 0.27) % 1;
      const lx = r.w * (1 - k) + Math.sin(k * 20 + i) * 6, ly = base - 70 + i * 17 + k * 40;
      p.rect(lx, ly, 3, 2, c(i % 2 ? '#e8902a' : '#c8562a'));
    }
  },
};

// ---------------------------------------------------------------- the corner shop

const vecerka: Place = {
  host: 'shop',
  back(p, r) {
    const { w, base, cx } = r;
    p.rect(0, 0, w, r.h, c('#cdbb92'));
    for (let y = 0; y < base; y += 10) p.rect(0, y, w, 1, c('#bca87e'));
    for (let x = (cx % 10) - 10; x < w; x += 10) p.rect(x, 0, 1, base, c('#bca87e'));
    const rand = rng(8);
    const cols = ['#c8302a', '#2a6ab0', '#e8a020', '#3a8a4a', '#8a3a8a', '#d8d0c0', '#20808a'];
    for (const y of [base - 34, base - 19, base - 4]) {
      for (let x = cx - 62; x < cx + 60; ) {
        const col = c(cols[Math.floor(rand() * cols.length)]);
        const kind = rand();
        if (kind < 0.33) {
          p.rect(x, y - 7, 5, 7, col);
          p.rect(x, y - 7, 5, 1, c('#e8e8ee'));
          p.rect(x, y - 1, 5, 1, c('#a8a8b0'));
          p.rect(x, y - 4, 5, 2, c('#fbf6ec'));
          x += 6;
        } else if (kind < 0.66) {
          const tall = 8 + Math.floor(rand() * 4);
          p.rect(x, y - tall, 7, tall, col);
          p.rect(x + 1, y - tall + 2, 5, 3, c('#f4ead2'));
          x += 8;
        } else {
          bottle(p, x, y, col, 10);
          x += 6;
        }
      }
      p.rect(cx - 64, y, 128, 2, c('#8a6a4a'));
      p.rect(cx - 64, y + 2, 128, 1, c('#5a4230'));
    }
    sign(p, ['NA DLUH', 'NEDÁVÁME'], cx + 30, base - 76, c('#f4ead2'), c('#c8201a'), c('#3a2a20'));
    sign(p, ['VEČERKA'], cx - 34, base - 70, c('#1c1830'), c('#ff5ab0'), c('#ff5ab0'));
    p.glow(cx - 34, base - 64, 24, c('#ff5ab0'), 0.35);
    p.rect(cx - 30, base - 88, 60, 3, c('#f0fbff'));
    p.rect(cx - 32, base - 89, 2, 5, c('#8a8a92'));
    p.rect(cx + 30, base - 89, 2, 5, c('#8a8a92'));
  },
  fore(p, r) {
    const { w, h, base, cx } = r;
    p.rect(0, base, w, 4, c('#b4b0bc'));
    p.rect(0, base, w, 1, c('#e0dce8'));
    p.rect(0, base + 4, w, 30, c('#4e6478'));
    p.rect(0, base + 4, w, 2, c('#34455a'));
    for (let x = (cx % 20) - 20; x < w; x += 20) p.rect(x, base + 6, 1, 28, c('#40546a'));
    sign(p, ['ROHLÍK 5 KČ', 'VČEREJŠÍ 4'], cx, base + 9, c('#ffd23a'), c('#170d14'), c('#c8302a'));
    p.rect(0, base + 34, w, h, c('#5c564e'));
    for (let y = base + 34; y < h; y += 9)
      for (let x = ((y - base - 34) % 18 ? 9 : 0) - 9; x < w; x += 18) p.rect(x, y, 9, 9, c('#6a645a'));
    // the till
    p.rect(cx - 46, base - 10, 20, 10, c('#6a6470'));
    p.rect(cx - 46, base - 10, 20, 2, c('#8c8694'));
    p.rect(cx - 43, base - 18, 14, 8, c('#4a4452'));
    p.rect(cx - 41, base - 16, 10, 4, c('#1a2a20'));
    for (let x = cx - 44; x < cx - 28; x += 4) {
      p.rect(x, base - 7, 2, 2, c('#e8e0d0'));
      p.rect(x, base - 3, 2, 2, c('#e8e0d0'));
    }
    // yesterday's rolls
    p.poly([cx + 24, base - 6, cx + 50, base - 6, cx + 46, base + 1, cx + 28, base + 1], c('#9a7040'));
    for (const [x, y] of [[29, -9], [36, -11], [44, -9], [40, -7]]) {
      p.ellipse(cx + x, base + y, 6, 2.6, c('#c8a070'));
      p.line(cx + x - 3, base + y - 1, cx + x + 2, base + y - 1, c('#dcc098'));
    }
    p.dither(cx + 32, base - 11, 8, 3, c('#7a9a6a'), 3);
  },
  folk(p, r, t, who, open, body) {
    stand(p, r, body, 'shop', 'coins', t, who, open, -2);
  },
  over(p, r, t) {
    const { base, cx } = r;
    // the fly
    const fx = cx + 37 + Math.cos(t * 3.1) * 13 + Math.sin(t * 7) * 3, fy = base - 19 + Math.sin(t * 4.3) * 7;
    p.rect(fx, fy, 2, 2, c('#170d14'));
    if (Math.floor(t * 20) % 2) {
      p.dot(fx - 1, fy - 1, c('#fbf6ec'));
      p.dot(fx + 2, fy - 1, c('#fbf6ec'));
    }
    p.text(t % 2 < 1 ? '4' : '5', cx - 38, base - 16, c('#5aff8a'));
    // the tube that wants changing
    if (t % 5 < 4.6 || Math.floor(t * 18) % 2) p.glow(cx, base - 86, 46, c('#dff4ff'), 0.32);
    else p.rect(cx - 30, base - 88, 60, 3, c('#8a92a0'));
  },
};

// ---------------------------------------------------------------- the garage

const garage: Place = {
  host: 'ruda',
  back(p, r) {
    const { w, base, cx } = r;
    p.rect(0, 0, w, r.h, c('#7a4232'));
    for (let y = 0, row = 0; y < base; y += 6, row++) {
      p.rect(0, y, w, 1, c('#5a2e24'));
      for (let x = (cx % 14) + (row % 2) * 7 - 14; x < w; x += 14) p.rect(x, y, 1, 6, c('#5a2e24'));
    }
    sign(p, ['AUTOSERVIS', 'U RUDY'], cx, base - 76, c('#23508c'), c('#fbf6ec'), c('#fbf6ec'));
    // tools on their board
    const bx = cx - 60, by = base - 58;
    p.rect(bx, by, 36, 36, c('#b08a5a'));
    for (let y = by + 3; y < by + 36; y += 5) for (let x = bx + 3; x < bx + 36; x += 5) p.dot(x, y, c('#8a6a42'));
    const metal = c('#3c3a46');
    p.line(bx + 7, by + 7, bx + 7, by + 26, metal, 2);
    p.ellipse(bx + 7, by + 6, 3.5, 3.5, metal);
    p.rect(bx + 6, by + 2, 3, 4, c('#b08a5a'));
    p.rect(bx + 13, by + 5, 10, 5, metal);
    p.line(bx + 18, by + 9, bx + 18, by + 25, c('#8a4a20'), 2);
    p.poly([bx + 25, by + 8, bx + 34, by + 8, bx + 34, by + 14, bx + 25, by + 11], c('#d8d8e0'));
    p.rect(bx + 33, by + 7, 3, 9, c('#8a4a20'));
    p.line(bx + 26, by + 19, bx + 31, by + 32, metal, 2);
    p.line(bx + 33, by + 19, bx + 28, by + 32, metal, 2);
    p.line(bx + 10, by + 31, bx + 22, by + 31, c('#c8302a'), 3);
    // a yellow car up on the lift, somebody's
    const ox = cx + 16, oy = base - 38;
    p.rect(ox + 6, oy + 2, 3, 42, c('#c8a020'));
    p.rect(ox + 40, oy + 2, 3, 42, c('#c8a020'));
    p.poly([ox, oy - 2, ox + 4, oy - 10, ox + 14, oy - 12, ox + 20, oy - 21, ox + 36, oy - 21, ox + 44, oy - 11, ox + 50, oy - 9, ox + 50, oy], c('#e8b820'));
    p.poly([ox + 17, oy - 12, ox + 21, oy - 19, ox + 27, oy - 19, ox + 27, oy - 12], c('#8ab4d0'));
    p.poly([ox + 30, oy - 19, ox + 35, oy - 19, ox + 40, oy - 12, ox + 30, oy - 12], c('#8ab4d0'));
    p.rect(ox, oy - 2, 51, 3, c('#3a3440'));
    for (const x of [11, 39]) {
      p.ellipse(ox + x, oy + 1, 6, 6, c('#1c1820'));
      p.ellipse(ox + x, oy + 1, 2.5, 2.5, c('#b8b8c0'));
    }
    p.text('RYS', ox + 21, oy - 8, c('#6a4a00'));
  },
  fore(p, r) {
    const { w, h, base, cx } = r;
    p.rect(0, base + 34, w, h, c('#57545c'));
    const rand = rng(13);
    for (let i = 0; i < (w * (h - base - 34)) / 40; i++) p.dot(rand() * w, base + 34 + rand() * (h - base - 34), c(rand() < 0.5 ? '#66636c' : '#4a474f'));
    p.ellipse(cx + 26, base + 48, 18, 4, c('#24222e'));
    p.ellipse(cx + 22, base + 47, 6, 1.2, c('#5a68a0'));
    // the bench
    p.rect(cx - 44, base, 66, 5, c('#8a6a48'));
    p.rect(cx - 44, base, 66, 1, c('#b08a62'));
    p.rect(cx - 41, base + 5, 60, 15, c('#4a5a6a'));
    for (const x of [-37, -17, 3]) {
      p.rect(cx + x, base + 8, 15, 9, c('#5a6c7e'));
      p.rect(cx + x + 5, base + 11, 5, 2, c('#c8ccd4'));
    }
    p.rect(cx - 41, base + 20, 4, 18, c('#3a2a20'));
    p.rect(cx + 15, base + 20, 4, 18, c('#3a2a20'));
    // vice, oil can, radio
    p.rect(cx - 42, base - 6, 10, 6, c('#7a8290'));
    p.rect(cx - 43, base - 9, 4, 4, c('#9aa2b0'));
    p.rect(cx - 35, base - 9, 4, 4, c('#9aa2b0'));
    p.line(cx - 32, base - 5, cx - 27, base - 5, c('#c8ccd4'));
    p.rect(cx + 10, base - 9, 10, 9, c('#c8302a'));
    p.rect(cx + 11, base - 7, 8, 3, c('#f4ead2'));
    p.line(cx + 18, base - 10, cx + 25, base - 15, c('#c8ccd4'), 2);
    // a pile of tyres
    for (const [x, y] of [[46, 30], [46, 21], [46, 12]]) {
      p.ellipse(cx + x, base + y, 13, 5.5, c('#1c1a20'));
      p.ellipse(cx + x, base + y - 1.5, 7, 2.2, c('#3a3842'));
    }
  },
  folk(p, r, t, who, open, body) {
    stand(p, r, body, 'ruda', 'wrench', t, who, open, -6);
  },
  over(p, r, t) {
    const { base, cx } = r;
    // the lamp swings on its cord
    const a = Math.sin(t * 1.4) * 0.12, len = base - 62;
    const lx = cx - 36 + Math.sin(a) * len, ly = Math.cos(a) * len;
    p.line(cx - 36, 0, lx, ly, c('#170d14'));
    p.poly([lx - 6, ly + 5, lx - 2, ly, lx + 2, ly, lx + 6, ly + 5], c('#3a3e4a'));
    p.glow(lx, ly + 8, 30, c('#fff0b0'), 0.4);
    p.rect(lx - 2, ly + 5, 5, 2, c('#fffbe0'));
    // somebody is welding out the back
    if (t % 3.4 < 1.1) {
      const sx = cx + 60, sy = base - 42;
      p.glow(sx, sy, 16, c('#9ad8ff'), 0.7);
      for (let i = 0; i < 9; i++) {
        const k = (t * 3 + i * 0.37) % 1, ang = i * 2.4;
        p.dot(sx + Math.cos(ang) * k * 14, sy + Math.sin(ang) * k * 8 + k * k * 14, c(i % 2 ? '#fff4c0' : '#ffb03a'));
      }
    }
    for (let i = 0; i < 2; i++) {
      const k = (t * 0.5 + i * 0.5) % 1;
      const nx = cx + 24 + k * 8 + Math.sin(k * 8) * 2, ny = base - 17 - k * 18;
      p.rect(nx, ny, 2, 2, c('#fbf6ec'));
      p.line(nx + 1, ny, nx + 1, ny - 5, c('#fbf6ec'));
      p.line(nx + 1, ny - 5, nx + 3, ny - 3, c('#fbf6ec'));
    }
  },
};

// ---------------------------------------------------------------- Kocourek's office

const office: Place = {
  host: 'boss',
  back(p, r) {
    const { w, base, cx } = r;
    p.rect(0, 0, w, r.h, c('#46281f'));
    for (let x = (cx % 16) - 16; x < w; x += 16) {
      p.rect(x, 0, 1, base, c('#2e1812'));
      p.rect(x + 1, 0, 1, base, c('#5c3629'));
    }
    p.rect(0, base - 20, w, 2, c('#6a3e2c'));
    // the town at night, mostly his
    const wx = cx - 62, wy = base - 78;
    p.rect(wx - 3, wy - 3, 46, 52, c('#c9a64a'));
    p.rect(wx - 1, wy - 1, 42, 48, c('#2a170f'));
    for (let i = 0; i < 46; i++) p.rect(wx, wy + i, 40, 1, mix(c('#0e1230'), c('#3c2c5c'), i / 45));
    for (const [x, y] of [[4, 5], [13, 11], [31, 4], [36, 15], [22, 3], [8, 18]]) p.dot(wx + x, wy + y, c('#fbf6ec'));
    p.ellipse(wx + 30, wy + 10, 4, 4, c('#fbeec0'));
    p.rect(wx, wy + 32, 13, 14, c('#1a1430'));
    p.rect(wx + 27, wy + 27, 13, 19, c('#1a1430'));
    p.rect(wx + 15, wy + 24, 9, 22, c('#141028'));
    p.poly([wx + 14, wy + 24, wx + 19.5, wy + 12, wx + 25, wy + 24], c('#7a2a28'));
    p.line(wx + 19, wy + 8, wx + 19, wy + 12, c('#ffd23a'));
    for (const [x, y] of [[3, 35], [8, 40], [30, 30], [35, 36], [30, 40], [18, 28]]) p.rect(wx + x, wy + y, 2, 2, c('#ffd86a'));
    p.rect(wx + 19, wy, 2, 46, c('#c9a64a'));
    // red curtain
    p.poly([wx - 4, wy - 5, wx + 8, wy - 5, wx + 2, wy + 24, wx - 4, wy + 50], c('#8a1c28'));
    p.line(wx, wy, wx - 2, wy + 40, c('#b0303c'));
    // the certificate he printed himself
    const qx = cx + 22, qy = base - 76;
    p.rect(qx - 2, qy - 2, 36, 29, c('#c9a64a'));
    p.rect(qx, qy, 32, 25, c('#f4ead2'));
    p.text('ČESTNÝ', qx + 16 - p.measure('ČESTNÝ') / 2, qy + 4, c('#2a1a10'));
    p.text('OBČAN', qx + 16 - p.measure('OBČAN') / 2, qy + 12, c('#2a1a10'));
    p.ellipse(qx + 25, qy + 20, 3, 3, c('#c8302a'));
    p.line(qx + 5, qy + 20, qx + 17, qy + 20, c('#8a8070'));
    // the safe
    p.rect(cx + 34, base - 36, 28, 36, c('#5c606c'));
    p.rect(cx + 34, base - 36, 28, 2, c('#868a96'));
    p.rect(cx + 37, base - 32, 22, 30, c('#4a4e58'));
    p.ellipse(cx + 47, base - 20, 5, 5, c('#c8ccd4'));
    p.ellipse(cx + 47, base - 20, 2, 2, c('#3a3e48'));
    p.line(cx + 47, base - 24, cx + 47, base - 22, c('#c8302a'));
    p.rect(cx + 54, base - 24, 3, 9, c('#c8ccd4'));
    // his new sofa of a chair
    p.ellipse(cx - 4, base - 42, 21, 9, c('#7a2420'));
    p.rect(cx - 25, base - 42, 43, 42, c('#7a2420'));
    for (let y = base - 38; y < base; y += 8) for (let x = cx - 20; x < cx + 16; x += 8) p.dot(x, y, c('#c9a64a'));
    p.line(cx - 24, base - 40, cx - 24, base, c('#a03830'), 2);
  },
  fore(p, r) {
    const { w, h, base, cx } = r;
    p.rect(0, base + 34, w, h, c('#3a1c26'));
    for (let y = base + 38; y < h; y += 8) for (let x = ((y - base) % 16) - 16; x < w; x += 16) p.rect(x + 6, y, 2, 2, c('#6a3440'));
    // mahogany
    p.rect(cx - 42, base, 84, 5, c('#8a3e26'));
    p.rect(cx - 42, base, 84, 1, c('#c06a44'));
    p.rect(cx - 39, base + 5, 78, 30, c('#64281a'));
    for (const x of [-35, -10, 15]) {
      p.rect(cx + x, base + 9, 20, 22, c('#541f14'));
      p.rect(cx + x, base + 9, 20, 1, c('#8a3e26'));
    }
    sign(p, ['KOCOUREK'], cx, base + 13, c('#c9a64a'), c('#2a170f'), c('#fff0a0'));
    // piles of consulting services
    for (const [x, n] of [[-36, 5], [-26, 3], [14, 4]]) {
      for (let k = 0; k < n; k++) {
        p.rect(cx + x, base - 2 - k * 2, 9, 2, c(k % 2 ? '#5f9a62' : '#8ac88c'));
        p.rect(cx + x + 3, base - 2 - k * 2, 3, 2, c('#f4ead2'));
      }
    }
    // the green lamp
    p.rect(cx + 31, base - 2, 9, 2, c('#c9a64a'));
    p.rect(cx + 35, base - 12, 2, 10, c('#c9a64a'));
    p.poly([cx + 27, base - 12, cx + 31, base - 18, cx + 41, base - 18, cx + 45, base - 12], c('#2a7a52'));
    p.rect(cx + 29, base - 12, 15, 1, c('#fff4c0'));
  },
  folk(p, r, t, who, open, body) {
    stand(p, r, body, 'boss', 'count', t, who, open, -6);
  },
  over(p, r, t) {
    const { base, cx } = r;
    p.glow(cx + 36, base - 6, 20, c('#fff0a0'), 0.3);
    // the stove that eats the accounts
    const x = cx - 51, y = base + 8;
    p.rect(x - 3, 0, 5, y - 6, c('#2a2830'));
    p.rect(x - 11, y - 8, 22, 30, c('#3a3844'));
    p.rect(x - 11, y - 8, 22, 3, c('#56545f'));
    p.rect(x - 7, y - 1, 14, 13, c('#170d14'));
    p.glow(x, y + 7, 22, c('#ff7a20'), 0.6);
    for (let i = 0; i < 4; i++) flame(p, x - 5 + i * 3.4, y + 11, t, i * 2);
    p.rect(x - 9, y + 22, 3, 5, c('#2a2830'));
    p.rect(x + 7, y + 22, 3, 5, c('#2a2830'));
    const k = (t * 0.4) % 1;
    p.rect(x + 8 + k * 10, y - 4 - Math.sin(k * 3) * 14, 4, 3, mix(c('#f4ead2'), c('#3a2018'), k));
    // ash and a cigar
    p.rect(cx - 15, base - 2, 8, 2, c('#8a8a92'));
    p.line(cx - 12, base - 3, cx - 5, base - 5, c('#6a3a1e'), 2);
    p.dot(cx - 4, base - 5, c('#ff6a2a'));
    puffs(p, cx - 4, base - 8, t, c('#c8c0d0'), 3, 24, 2);
  },
};

// ---------------------------------------------------------------- the graveyard

const stone = (p: Pix, x: number, y: number, w: number, h: number, col: C, shape: number) => {
  if (shape === 0) {
    p.rect(x, y - h + 3, w, h - 3, col);
    p.ellipse(x + (w - 1) / 2, y - h + 3, (w - 1) / 2, 3, col);
  } else if (shape === 1) {
    p.rect(x + w / 2 - 1, y - h, 3, h, col);
    p.rect(x, y - h + 3, w + 1, 3, col);
  } else p.rect(x, y - h, w, h, col);
};

const graveyard: Place = {
  host: 'priest',
  back(p, r) {
    const { w, base, cx } = r;
    sky(p, w, base + 34, c('#0b0f26'), c('#3c3a66'), 12);
    const rand = rng(31);
    for (let i = 0; i < 50; i++) p.dot(rand() * w, rand() * (base - 30), c(rand() < 0.3 ? '#fbf6ec' : '#8a8ab8'));
    p.glow(cx + 46, base - 78, 24, c('#d8d8f0'), 0.35);
    p.ellipse(cx + 46, base - 78, 9, 9, c('#eeeed8'));
    for (const [x, y, s] of [[-3, -2, 2], [3, 2, 1.5], [0, 4, 1]]) p.ellipse(cx + 46 + x, base - 78 + y, s, s, c('#cfcfc0'));
    // church
    const kx = cx - 54;
    p.rect(kx, base - 56, 14, 60, c('#1a1738'));
    p.poly([kx - 1, base - 56, kx + 7, base - 76, kx + 15, base - 56], c('#141130'));
    p.line(kx + 7, base - 83, kx + 7, base - 76, c('#4a4670'));
    p.line(kx + 4, base - 80, kx + 10, base - 80, c('#4a4670'));
    p.rect(kx + 13, base - 34, 30, 40, c('#1a1738'));
    p.poly([kx + 12, base - 34, kx + 28, base - 48, kx + 44, base - 34], c('#141130'));
    p.rect(kx + 5, base - 48, 4, 6, c('#ffd86a'));
    p.rect(kx + 22, base - 26, 4, 8, c('#8a6a3a'));
    // bare tree
    const tx = cx + 56;
    p.line(tx, base + 10, tx - 2, base - 34, c('#141024'), 4);
    for (const [a, b] of [[-16, -48], [-6, -58], [9, -52], [13, -40], [-18, -36]]) p.line(tx - 2, base - 30, tx + a, base + b, c('#141024'), 2);
    // rows of the quiet ones
    for (let x = -4; x < w; x += 11 + Math.floor(rand() * 8)) {
      stone(p, x, base - 6 + Math.floor(rand() * 4), 7, 9 + Math.floor(rand() * 7), c('#4a4a68'), Math.floor(rand() * 3));
    }
    p.rect(0, base - 6, w, r.h, c('#222436'));
    for (let x = 0; x < w; x += 3) p.dot(x + rand() * 2, base - 7, c('#2e4a3a'));
  },
  fore(p, r) {
    const { w, h, base, cx } = r;
    p.rect(0, base + 1, w, h, c('#2c2a28'));
    const rand = rng(17);
    for (let i = 0; i < (w * (h - base)) / 25; i++) p.dot(rand() * w, base + 1 + rand() * (h - base), c(['#3a3834', '#24221f', '#31402e'][Math.floor(rand() * 3)]));
    for (let x = 1; x < w; x += 4) p.line(x, base + 1, x + rand() * 3 - 1, base - 2, c('#31563c'));
    // the hole, and the box going in
    p.ellipse(cx - 2, base + 13, 32, 8, c('#0c0a0c'));
    p.poly([cx - 26, base + 8, cx - 16, base + 5, cx + 20, base + 6, cx + 24, base + 11, cx + 16, base + 16, cx - 18, base + 15], c('#8a5a30'));
    p.poly([cx - 18, base + 15, cx + 16, base + 16, cx + 24, base + 11, cx + 24, base + 14, cx + 16, base + 19, cx - 18, base + 18], c('#5c3a1e'));
    p.line(cx - 2, base + 7, cx - 2, base + 14, c('#c9a64a'), 2);
    p.line(cx - 6, base + 9, cx + 2, base + 9, c('#c9a64a'), 2);
    p.ellipse(cx - 46, base + 17, 16, 8, c('#4a3624'));
    p.ellipse(cx - 49, base + 14, 9, 4, c('#5c442e'));
    p.line(cx - 45, base + 12, cx - 37, base - 8, c('#8a6a42'), 2);
    p.rect(cx - 40, base - 11, 7, 2, c('#8a6a42'));
    // the wreath
    const gx = cx + 42, gy = base + 14;
    p.ellipse(gx, gy, 13, 13, c('#2f6a3a'));
    p.ellipse(gx, gy, 6, 6, c('#2c2a28'));
    for (let i = 0; i < 10; i++) p.ellipse(gx + Math.cos(i * 0.63) * 10, gy + Math.sin(i * 0.63) * 10, 1.6, 1.6, c(['#e8e0d8', '#c8302a', '#ffd23a'][i % 3]));
    p.poly([gx - 6, gy + 10, gx - 13, gy + 24, gx - 8, gy + 22, gx - 1, gy + 12], c('#5a2a7a'));
    p.poly([gx + 4, gy + 10, gx + 11, gy + 24, gx + 6, gy + 22, gx, gy + 12], c('#6a3a8a'));
    sign(p, ['DRAHÝ LOJZO'], cx + 34, base + 19, c('#5a2a7a'), c('#ffd23a'), c('#3a1a52'));
    for (const x of [-27, 30]) p.rect(cx + x, base + 2, 3, 6, c('#c8302a'));
  },
  folk(p, r, t, who, open, body) {
    stand(p, r, body, 'priest', 'read', t, who, open, -22);
    stand(p, r, body, 'babka', 'hanky', t, who, open, 20);
  },
  over(p, r, t) {
    const { base, cx, w } = r;
    for (const [i, x] of [-26, 31].entries()) flame(p, cx + x, base + 2, t, i * 4);
    // the crow, with opinions
    const x = cx - 53, y = base - 8;
    stone(p, x - 5, y + 14, 12, 16, c('#6a6a80'), 0);
    p.text('RIP', x - 4, y + 4, c('#2a2a3a'));
    const caw = t % 6 > 5.2;
    p.ellipse(x + 1, y - 6, 6, 4, c('#141018'));
    p.poly([x + 5, y - 8, x + 12, y - 3, x + 5, y - 4], c('#1c1822'));
    p.ellipse(x - 3, y - 10, 3, 3, c('#1c1822'));
    p.poly([x - 6, y - 11, x - 10, y - (caw ? 12 : 10), x - 5, y - 9], c('#8a8a92'));
    if (caw) p.line(x - 6, y - 8, x - 9, y - 6, c('#8a8a92'));
    p.dot(x - 4, y - 11, c('#fbf6ec'));
    if (caw) p.text('KRÁ', x - 2, y - 24, c('#fbf6ec'), c('#170d14'));
    // low fog
    for (let i = 0; i < 6; i++) {
      const fx = ((t * (3 + i) + i * 47) % (w + 60)) - 30;
      p.glow(fx, base + 22 + (i % 3) * 7, 20, c('#8a8ab8'), 0.3);
    }
  },
};

// ---------------------------------------------------------------- the station

const station: Place = {
  host: 'boss',
  back(p, r) {
    const { w, base, cx } = r;
    sky(p, w, base + 20, c('#1c2350'), c('#e07a52'), 12);
    p.poly([0, base - 14, cx - 30, base - 34, cx + 12, base - 16, cx + 50, base - 30, w, base - 12, w, base + 20, 0, base + 20], c('#2a2448'));
    // the station house
    const hx = cx - 66;
    p.rect(hx, base - 56, 46, 70, c('#c8a070'));
    p.poly([hx - 4, base - 56, hx + 23, base - 74, hx + 50, base - 56], c('#7a2a28'));
    p.ellipse(hx + 23, base - 63, 4.5, 4.5, c('#f4ead2'));
    p.line(hx + 23, base - 63, hx + 23, base - 66, c('#170d14'));
    p.line(hx + 23, base - 63, hx + 25, base - 62, c('#170d14'));
    sign(p, ['VRANÍ', 'BROD'], hx + 25, base - 52, c('#23508c'), c('#fbf6ec'), c('#fbf6ec'));
    for (const x of [6, 30]) {
      p.rect(hx + x, base - 24, 10, 14, c('#4a3426'));
      p.rect(hx + x + 1, base - 23, 8, 12, c('#ffd86a'));
      p.rect(hx + x + 4, base - 23, 2, 12, c('#4a3426'));
    }
    // wagon number seven, door open
    const vx = cx + 6;
    p.rect(vx, base - 58, 68, 50, c('#7a3428'));
    p.rect(vx - 2, base - 61, 72, 4, c('#4a2018'));
    for (let x = vx + 5; x < vx + 68; x += 9) p.rect(x, base - 57, 1, 48, c('#5c261c'));
    p.rect(vx + 22, base - 42, 30, 34, c('#1a1014'));
    p.rect(vx + 52, base - 44, 10, 38, c('#8a3e30'));
    p.text('VAGÓN 7', vx + 6, base - 53, c('#f4ead2'), c('#3a1810'));
    for (const x of [10, 24, 46, 60]) p.ellipse(vx + x, base - 5, 6, 6, c('#1c1820'));
    // a lamp post
    p.rect(cx - 14, base - 68, 2, 72, c('#2a2830'));
    p.poly([cx - 19, base - 68, cx - 16, base - 74, cx - 10, base - 74, cx - 7, base - 68], c('#2a2830'));
    p.rect(cx - 16, base - 68, 6, 2, c('#fff0b0'));
    p.glow(cx - 13, base - 64, 22, c('#ffd070'), 0.45);
  },
  fore(p, r) {
    const { w, h, base, cx } = r;
    p.rect(0, base + 3, w, h, c('#77706c'));
    p.rect(0, base + 3, w, 2, c('#e8c030'));
    const rand = rng(41);
    for (let i = 0; i < (w * (h - base)) / 30; i++) p.dot(rand() * w, base + 6 + rand() * (h - base), c(rand() < 0.5 ? '#86807a' : '#66605c'));
    // the garden furniture
    const bx = cx + 8, by = base - 14;
    p.rect(bx, by, 46, 30, c('#b08048'));
    p.rect(bx, by, 46, 3, c('#d8a868'));
    p.rect(bx, by + 27, 46, 3, c('#7a5430'));
    for (const x of [0, 22, 43]) p.rect(bx + x, by, 3, 30, c('#8a6236'));
    p.text('ZAHRADNÍ', bx + 23 - p.measure('ZAHRADNÍ') / 2, by + 8, c('#3a1c0c'));
    p.text('NÁBYTEK', bx + 23 - p.measure('NÁBYTEK') / 2, by + 18, c('#3a1c0c'));
  },
  folk(p, r, t, who, open, body) {
    stand(p, r, body, 'boss', 'rub', t, who, open, -22);
  },
  over(p, r, t) {
    const { base, cx } = r;
    // the golden raven peeping out, plaster where it chipped
    const x = cx + 30, y = base - 15;
    p.ellipse(x, y - 5, 8, 6, c('#e8b820'));
    p.ellipse(x - 4, y - 13, 5, 5, c('#ffd23a'));
    p.poly([x - 8, y - 14, x - 15, y - 11, x - 8, y - 10], c('#c89818'));
    p.poly([x + 4, y - 8, x + 15, y - 14, x + 9, y - 2], c('#c89818'));
    p.dot(x - 5, y - 14, c('#170d14'));
    p.ellipse(x + 2, y - 5, 2.4, 2, c('#f4f0ea'));
    p.dot(x - 2, y - 17, c('#f4f0ea'));
    if (t % 2.4 < 0.3) {
      p.line(x - 6, y - 21, x - 6, y - 17, c('#fbf6ec'));
      p.line(x - 8, y - 19, x - 4, y - 19, c('#fbf6ec'));
    }
    // the signal
    p.rect(cx + 60, base - 40, 2, 44, c('#2a2830'));
    p.rect(cx + 58, base - 47, 6, 9, c('#170d14'));
    const red = t % 1.6 < 0.8;
    p.rect(cx + 60, base - 45, 2, 2, c(red ? '#ff4030' : '#601810'));
    p.rect(cx + 60, base - 41, 2, 2, c(red ? '#105030' : '#40ff90'));
    puffs(p, cx + 62, base + 2, t, c('#e8e0e8'), 4, 34, 3);
  },
};

// ---------------------------------------------------------------- Kroupa's yard in Dolní Prdelice

/** who leans on the fence: Kroupa, unless babka is back from her trip */
let guest: Who = 'kroupa';

const dvur: Place = {
  host: 'kroupa',
  back(p, r) {
    const { w, base, cx } = r;
    sky(p, w, base - 4, c('#3c5c9c'), c('#f6b878'), 12);
    p.glow(cx + 47, base - 42, 28, c('#ffd89a'), 0.55);
    p.ellipse(cx + 47, base - 42, 7, 7, c('#ffe8b0'));
    p.poly([0, base - 18, cx - 44, base - 36, cx - 4, base - 22, cx + 40, base - 33, w, base - 15, w, base + 12, 0, base + 12], c('#6a8a5e'));
    p.poly([0, base - 8, cx - 18, base - 20, cx + 30, base - 12, w, base - 22, w, base + 12, 0, base + 12], c('#4c7044'));
    // rows of plum trees up the hill: next year's bottle
    for (let x = (cx % 13) - 13; x < w; x += 13) {
      p.rect(x + 6, base - 13, 1, 5, c('#4a3426'));
      p.ellipse(x + 6, base - 16, 4, 4, c('#35603a'));
      p.dot(x + 4, base - 16, c('#6a4a9a'));
      p.dot(x + 8, base - 14, c('#6a4a9a'));
    }
    // the cottage with its blue skirting
    const hx = cx - 84;
    p.rect(hx, base - 36, 58, 44, c('#f6efdf'));
    p.poly([hx - 5, base - 36, hx + 9, base - 60, hx + 49, base - 60, hx + 63, base - 36], c('#b2462f'));
    for (let y = base - 57; y < base - 36; y += 4) p.line(hx + 6 - (y - base + 57) / 2, y, hx + 52 + (y - base + 57) / 2, y, c('#8e3422'));
    p.rect(hx + 38, base - 71, 7, 15, c('#a8604a'));
    p.rect(hx + 37, base - 72, 9, 2, c('#5a4038'));
    p.rect(hx, base - 3, 58, 11, c('#3a68b4'));
    for (const x of [8, 40]) {
      p.rect(hx + x - 1, base - 27, 12, 15, c('#6a4a2e'));
      p.rect(hx + x, base - 26, 10, 13, c('#ffd86a'));
      p.rect(hx + x + 4, base - 26, 2, 13, c('#6a4a2e'));
      p.rect(hx + x, base - 20, 10, 1, c('#6a4a2e'));
      p.rect(hx + x - 1, base - 12, 12, 3, c('#7a4a2a'));
      for (let i = 0; i < 4; i++) p.ellipse(hx + x + 1 + i * 3, base - 13, 1.5, 1.5, c(i % 2 ? '#e23a4a' : '#3f7a3c'));
    }
    p.rect(hx + 23, base - 25, 13, 33, c('#4a6a4e'));
    p.rect(hx + 24, base - 24, 11, 32, c('#5c8060'));
    p.dot(hx + 33, base - 9, c('#ffd23a'));
    // bacon hung up to dry under the eaves
    for (const x of [27, 31]) {
      p.line(hx + x + 22, base - 36, hx + x + 22, base - 33, c('#4a3426'));
      p.rect(hx + x + 21, base - 33, 3, 6, c('#a83a34'));
      p.rect(hx + x + 21, base - 31, 3, 1, c('#f0c0b0'));
    }
    p.rect(0, base + 5, w, r.h, c('#6e8e40'));
  },
  fore(p, r) {
    const { w, h, base, cx } = r;
    p.rect(0, base + 20, w, h, c('#5a452c'));
    const rand = rng(53);
    for (let i = 0; i < (w * (h - base)) / 22; i++) p.dot(rand() * w, base + 21 + rand() * (h - base), c(['#6c5436', '#48361f', '#7a8a44'][Math.floor(rand() * 3)]));
    // the fence they lean on
    p.rect(0, base + 3, w, 3, c('#7c5026'));
    p.rect(0, base + 15, w, 3, c('#7c5026'));
    for (let x = (cx % 9) - 9, i = 0; x < w; x += 9, i++) {
      const top = base - 3 + ((i * 7) % 3), dark = i % 4 === 2;
      p.rect(x, top, 6, 26, c(dark ? '#94622e' : '#aa763e'));
      p.poly([x, top, x + 3, top - 4, x + 6, top], c(dark ? '#94622e' : '#aa763e'));
      p.rect(x, top, 1, 25, c('#cc9a5e'));
      p.rect(x + 5, top, 1, 26, c('#6a4220'));
      p.dot(x + 3, base + 4, c('#3a2412'));
      p.dot(x + 3, base + 16, c('#3a2412'));
    }
    // the heap, its fork and a cloud of character
    const mx = cx - 56;
    p.ellipse(mx, base + 24, 20, 9, c('#4a3520'));
    p.ellipse(mx - 3, base + 19, 13, 6, c('#5c4428'));
    for (let i = 0; i < 16; i++) p.line(mx - 14 + rand() * 28, base + 16 + rand() * 10, mx - 12 + rand() * 28, base + 16 + rand() * 10, c('#d8b14a'));
    p.line(mx + 5, base + 18, mx + 13, base - 6, c('#a8783e'), 2);
    // a bottle and two small ones on the post
    p.rect(cx + 16, base - 4, 22, 3, c('#7c5026'));
    bottle(p, cx + 19, base - 4, c('#7a9a3a'), 12);
    for (const x of [27, 33]) {
      p.rect(cx + x, base - 8, 4, 4, c('#dfeef4'));
      p.rect(cx + x + 1, base - 7, 2, 2, c('#f2e6a8'));
    }
  },
  folk(p, r, t, who, open, body) {
    if (who === 'babka' || who === 'kroupa') guest = who;
    stand(p, r, body, guest, guest === 'babka' ? 'rub' : 'whet', t, who, open, -10);
  },
  over(p, r, t) {
    const { base, cx } = r;
    // somebody large on the other side would like to know what the knife is for
    const up = Math.min(1, Math.max(0, Math.sin(t * 0.9) * 2.2)) * 9;
    const x = cx + 52, y = base + 6 - up;
    if (up > 0.5) {
      p.poly([x - 9, y - 7, x - 11, y - 15, x - 3, y - 10], c('#d97f78'));
      p.poly([x + 9, y - 7, x + 11, y - 15, x + 3, y - 10], c('#d97f78'));
      p.ellipse(x, y - 3, 11, 9, c('#f4a79c'));
      p.ellipse(x, y, 5, 4, c('#d97f78'));
      p.rect(x - 3, y - 1, 2, 2, c('#8a4a48'));
      p.rect(x + 2, y - 1, 2, 2, c('#8a4a48'));
      for (const e of [-6, 5]) {
        p.rect(x + e, y - 7, 2, 2, c('#fbf6ec'));
        p.dot(x + e + (t % 3 < 1.5 ? 0 : 1), y - 6, c('#170d14'));
      }
      // (the pickets in front of its chin)
      for (let k = (cx % 9) - 9; k < x + 14; k += 9) if (k > x - 16) p.rect(k, base + 1, 6, 9, c('#aa763e'));
      if (t % 4 > 2.6) p.text('CHRO', x - 9, y - 26, c('#fbf6ec'), c('#170d14'));
    }
    // a hen going about her business
    const hx = cx - 22 + Math.round(Math.sin(t * 0.35) * 26), peck = Math.sin(t * 7) > 0.4 ? 2 : 0, hy = base + 31;
    p.ellipse(hx, hy, 5, 3.5, c('#f4efe2'));
    p.ellipse(hx + 5, hy - 4 + peck * 2, 2, 2, c('#f4efe2'));
    p.rect(hx + 4, hy - 7 + peck * 2, 2, 1, c('#d8362c'));
    p.dot(hx + 7, hy - 4 + peck * 2, c('#f0a020'));
    p.poly([hx - 4, hy - 1, hx - 9, hy - 5, hx - 5, hy + 1], c('#e0d8c4'));
    p.rect(hx - 1, hy + 3, 1, 3, c('#f0a020'));
    p.rect(hx + 2, hy + 3, 1, 3, c('#f0a020'));
    puffs(p, cx - 60, base + 12, t, c('#9aa85a'), 4, 26, 3);
    puffs(p, cx - 43, base - 72, t, c('#d8d0d8'), 4, 24, 3);
  },
};

// ---------------------------------------------------------------- the plot with a view

const hrob: Place = {
  host: 'priest',
  back: graveyard.back,
  fore(p, r) {
    const { w, h, base, cx } = r;
    p.rect(0, base + 1, w, h, c('#2c2a28'));
    const rand = rng(23);
    for (let i = 0; i < (w * (h - base)) / 25; i++) p.dot(rand() * w, base + 1 + rand() * (h - base), c(['#3a3834', '#24221f', '#31402e'][Math.floor(rand() * 3)]));
    for (let x = 1; x < w; x += 4) p.line(x, base + 1, x + rand() * 3 - 1, base - 2, c('#31563c'));
    // the hole, already furnished: a ladder, an armchair, a standard lamp
    const x = cx + 6, y = base + 16;
    p.ellipse(x, y, 36, 10, c('#0c0a0c'));
    p.glow(x + 12, y - 8, 26, c('#ffcf6a'), 0.5);
    p.rect(x - 9, y - 12, 18, 13, c('#8a2f34'));
    p.rect(x - 12, y - 6, 5, 9, c('#a83c40'));
    p.rect(x + 7, y - 6, 5, 9, c('#74242a'));
    p.rect(x - 7, y - 10, 14, 6, c('#b04a4c'));
    p.rect(x + 18, y - 21, 1, 24, c('#c9a64a'));
    p.poly([x + 13, y - 20, x + 16, y - 27, x + 22, y - 27, x + 25, y - 20], c('#f0d890'));
    for (const d of [-24, -18]) p.line(x + d, y - 15, x + d + 3, y + 5, c('#a9753f'), 2);
    for (let k = 0; k < 4; k++) p.line(x - 23 + k, y - 11 + k * 4, x - 16 + k, y - 11 + k * 4, c('#a9753f'));
    p.ellipse(x, y + 8, 34, 4, c('#3a3026'));
    sign(p, ['S VÝHLEDEM', '25 000 KČ'], cx + 45, base - 15, c('#f4e7b0'), c('#7a1f1f'), c('#7a1f1f'));
    p.rect(cx + 44, base + 7, 3, 12, c('#8a5a30'));
    for (const k of [-27, 30]) p.rect(cx + k, base + 2, 3, 6, c('#c8302a'));
  },
  folk(p, r, t, who, open, body) {
    stand(p, r, body, 'priest', 'count', t, who, open, -24);
  },
  over: graveyard.over,
};

export const PLACES: Record<PlaceId, Place> = { trafika, vecerka, kitchen, pub, garage, office, graveyard, station, dvur, hrob };
