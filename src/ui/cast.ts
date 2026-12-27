/** the story's people in pixels: big talking heads, and the small ones busy in the background */
import { c, Pix, type C } from './pix.ts';

export type Who = 'tonda' | 'babka' | 'franta' | 'ruda' | 'boss' | 'shop' | 'priest' | 'kroupa';
export type Mouth = 0 | 1 | 2;
export type Pose = 'wipe' | 'count' | 'coins' | 'stir' | 'knit' | 'wrench' | 'read' | 'rub' | 'hanky' | 'whet' | 'idle';

/** whose head goes with a voice: old Kroupa borrows his from the village */
export const faceOf = (voice: string): Who => (voice === 'strejc' ? 'kroupa' : (voice as Who));

export const FACE_W = 56;
export const FACE_H = 60;

const LINE = c('#170d14');
const WHITE = c('#fbf6ec');
const TEETH = c('#f4ead2');
const INSIDE = c('#4a1620');
const TONGUE = c('#c4525a');
const GOLD = c('#ffd23a');

// ---------------------------------------------------------------- the heads

/** recolour only what is already this colour: stubble and blush stay on the skin */
function speckle(p: Pix, x: number, y: number, w: number, h: number, on: C[], col: C, step = 2) {
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) if ((i * 3 + j * 5) % step === 0 && on.includes(p.get(i, j))) p.dot(i, j, col);
}

function eyes(p: Pix, y: number, blink: boolean, iris: C, lid = 0, lidColour: C = 0, xs = [21, 31]) {
  for (const x of xs) {
    if (blink) {
      p.rect(x, y + 1, 5, 1, LINE);
      continue;
    }
    p.rect(x, y, 5, 3, WHITE);
    p.rect(x + 2, y, 2, 3, iris);
    p.dot(x + 2, y + 1, LINE);
    p.dot(x + 3, y, WHITE);
    if (lid) p.rect(x, y, 5, lid, lidColour);
    p.rect(x, y + (lid ? lid - 1 : -1), 5, 1, LINE);
  }
}

function mouth(p: Pix, open: Mouth, x: number, y: number, wide: number, lip: C, teeth = true) {
  const half = Math.floor(wide / 2);
  if (open === 0) {
    p.rect(x - half + 1, y, wide - 2, 1, lip);
    return;
  }
  if (open === 1) {
    p.ellipse(x, y + 1, half - 1, 1.6, INSIDE);
    if (teeth) p.rect(x - half + 2, y, wide - 4, 1, TEETH);
  } else {
    p.ellipse(x, y + 2, half, 3.6, INSIDE);
    if (teeth) p.rect(x - half + 2, y - 1, wide - 3, 2, TEETH);
    p.ellipse(x, y + 4, half - 2, 1.2, TONGUE);
  }
  p.rect(x - half + 1, y - (open === 2 ? 2 : 1), wide - 2, 1, lip);
}

/** shoulders and neck, the same build under every head */
function bust(p: Pix, shirt: C, dark: C, skin: C, shade: C, thick = 6) {
  p.poly([3, 60, 6, 52, 13, 47, 22, 44, 34, 44, 43, 47, 50, 52, 53, 60], shirt);
  p.poly([34, 44, 43, 47, 50, 52, 53, 60, 43, 60, 40, 50], dark);
  p.rect(28 - thick, 37, thick * 2, 11, shade);
  p.rect(28 - thick, 37, thick * 2 - 3, 9, skin);
}

/** a skull lit from the left, with ears */
function skull(p: Pix, skin: C, shade: C, cx: number, cy: number, rx: number, ry: number) {
  p.ellipse(cx - rx, cy + 1, 3, 4, skin);
  p.ellipse(cx + rx, cy + 1, 3, 4, shade);
  p.ellipse(cx, cy, rx, ry, shade);
  p.ellipse(cx - 1.5, cy - 0.5, rx - 1.5, ry - 0.5, skin);
}

const FACES: Record<Who, (p: Pix, open: Mouth, blink: boolean) => void> = {
  tonda(p, open, blink) {
    const skin = c('#eab08a'), shade = c('#c4855f');
    bust(p, c('#d8322a'), c('#9c2019'), skin, shade);
    p.poly([22, 44, 34, 44, 28, 55], WHITE);
    p.line(28, 55, 28, 60, c('#7d1712'));
    skull(p, skin, shade, 28, 24, 13, 15);
    p.poly([17, 30, 39, 30, 34, 41, 30, 43, 25, 43, 21, 41], skin);
    const hair = c('#5b3519'), shine = c('#83532a');
    p.poly([14, 24, 14, 12, 20, 7, 30, 5, 39, 8, 43, 15, 43, 25, 40, 17, 35, 13, 30, 16, 27, 13, 21, 15, 18, 19, 16, 26], hair);
    p.poly([23, 8, 27, 3, 37, 2, 32, 8], hair);
    p.line(20, 10, 30, 7, shine);
    p.line(29, 5, 35, 3, shine);
    p.line(20, 21, 26, 20, hair, 2);
    p.line(30, 19, 36, 17, hair, 2);
    eyes(p, 23, blink, c('#3f6b36'));
    p.rect(29, 26, 2, 6, shade);
    p.rect(26, 31, 5, 2, shade);
    p.dot(26, 32, LINE);
    p.dot(30, 32, LINE);
    speckle(p, 16, 33, 25, 11, [skin, shade], c('#a86f4e'), 3);
    mouth(p, open, 28, 37, 11, c('#8c3f34'));
    if (open === 0) p.line(32, 37, 34, 35, c('#8c3f34'));
    p.line(33, 38, 42, 35, c('#e8d39a'));
  },

  babka(p, open, blink) {
    const skin = c('#e9b899'), shade = c('#bf8a6c'), scarf = c('#b4222c'), scarfDark = c('#801820');
    bust(p, c('#36528c'), c('#253a66'), skin, shade);
    p.poly([20, 44, 36, 44, 28, 51], c('#e8e0d0'));
    for (const [x, y] of [[10, 55], [15, 50], [41, 52], [46, 57], [12, 59]]) p.dot(x, y, c('#f0c8d0'));
    p.ellipse(28, 21, 18, 16, scarfDark);
    skull(p, skin, shade, 28, 26, 13, 15);
    p.poly([11, 26, 13, 12, 20, 6, 30, 4, 39, 8, 44, 15, 45, 26, 40, 18, 34, 13, 28, 12, 21, 13, 16, 18], scarf);
    p.poly([11, 22, 16, 22, 18, 34, 24, 42, 27, 45, 19, 44, 13, 36], scarf);
    p.poly([45, 22, 40, 22, 38, 34, 32, 42, 29, 45, 37, 44, 43, 36], scarfDark);
    p.ellipse(28, 45, 3, 2, scarf);
    p.poly([26, 46, 20, 53, 25, 54, 28, 47], scarf);
    p.poly([30, 46, 36, 53, 31, 54, 28, 47], scarfDark);
    for (const [x, y] of [[17, 10], [25, 7], [35, 8], [41, 15], [13, 20], [14, 31], [42, 31], [23, 51], [33, 51], [30, 9]]) p.dot(x, y, WHITE);
    const grey = c('#d8d6de');
    for (const [x, y] of [[18, 16], [22, 14], [34, 14], [38, 16]]) p.ellipse(x, y, 2.5, 1.5, grey);
    p.line(23, 18, 33, 18, shade);
    p.line(22, 20, 30, 20, shade);
    // round glasses
    const rim = c('#4c3530');
    for (const x of [23, 33]) {
      p.ellipse(x, 25, 5, 4.5, rim);
      p.ellipse(x, 25, 4, 3.5, c('#d6e6ee'));
    }
    p.line(27, 24, 29, 24, rim);
    p.line(14, 23, 18, 24, rim);
    p.line(38, 24, 42, 23, rim);
    eyes(p, 24, blink, c('#46597c'));
    p.ellipse(28, 32, 3, 2, shade);
    p.dot(27, 31, c('#f7d2b8'));
    p.ellipse(19, 32, 2.5, 1.6, c('#dd877a'));
    p.ellipse(37, 32, 2.5, 1.6, c('#dd877a'));
    p.line(22, 33, 20, 38, shade);
    p.line(34, 33, 36, 38, shade);
    if (open === 0) {
      p.line(24, 37, 32, 37, c('#8c4a44'));
      p.dot(23, 36, shade);
      p.dot(33, 36, shade);
    } else {
      p.ellipse(28, open === 2 ? 39 : 38, 4, open === 2 ? 3.5 : 1.8, INSIDE);
      // the one tooth she has left
      p.rect(29, 36, 2, 2, TEETH);
      p.line(25, 36, 28, 36, c('#8c4a44'));
    }
    p.ellipse(28, 50, 2, 2, GOLD);
  },

  franta(p, open, blink) {
    const skin = c('#eca78a'), shade = c('#c4775c'), hair = c('#73431f');
    bust(p, c('#ece9df'), c('#c6c0b2'), skin, shade, 8);
    p.rect(14, 48, 4, 12, c('#2f5b3a'));
    p.rect(38, 48, 4, 12, c('#244a2e'));
    p.poly([38, 44, 47, 48, 46, 60, 39, 60], c('#d8dfec'));
    p.line(39, 56, 46, 56, c('#4a6fb0'));
    p.line(39, 58, 46, 58, c('#4a6fb0'));
    skull(p, skin, shade, 28, 25, 15, 16);
    p.ellipse(28, 39, 11, 4, skin);
    p.line(19, 40, 37, 40, shade);
    p.ellipse(22, 13, 5, 2.5, c('#f9cbb0'));
    p.ellipse(13, 23, 2.5, 6, hair);
    p.ellipse(43, 23, 2.5, 6, hair);
    p.line(19, 10, 25, 8, hair);
    p.line(27, 8, 34, 9, hair);
    p.poly([18, 20, 27, 18, 27, 21, 19, 22], c('#54300f'));
    p.poly([38, 20, 29, 18, 29, 21, 37, 22], c('#54300f'));
    eyes(p, 23, blink, c('#4a3320'), 0, 0, [21, 30]);
    p.ellipse(28, 30, 4, 4, c('#dd5a47'));
    p.dot(26, 28, c('#f6a590'));
    p.ellipse(18, 31, 3, 2, c('#e07464'));
    p.ellipse(38, 31, 3, 2, c('#e07464'));
    mouth(p, open, 28, 38, 11, c('#8c3f34'));
    // the walrus
    const tache = c('#6a3a18'), dark = c('#48260e');
    p.poly([13, 38, 17, 33, 24, 32, 28, 34, 32, 32, 39, 33, 43, 38, 40, 40, 36, 37, 31, 37, 28, 36, 25, 37, 20, 37, 16, 40], tache);
    p.line(18, 35, 23, 34, c('#96602e'));
    p.line(33, 34, 38, 35, dark);
    p.line(16, 39, 20, 36, dark);
    p.line(36, 36, 40, 39, dark);
  },

  ruda(p, open, blink) {
    const skin = c('#d89a72'), shade = c('#ae744f'), cap = c('#25426f'), capDark = c('#172c4c');
    bust(p, c('#9a9a96'), c('#6e6e6a'), skin, shade, 9);
    p.poly([17, 51, 39, 51, 40, 60, 16, 60], c('#3d5c8c'));
    p.line(17, 51, 12, 46, c('#3d5c8c'), 3);
    p.line(39, 51, 44, 46, c('#2c466c'), 3);
    p.ellipse(19, 53, 1.5, 1.5, c('#d6dae0'));
    p.ellipse(37, 53, 1.5, 1.5, c('#d6dae0'));
    skull(p, skin, shade, 28, 23, 14, 14);
    p.poly([14, 26, 42, 26, 41, 36, 36, 43, 20, 43, 15, 36], skin);
    p.poly([38, 26, 42, 26, 41, 36, 36, 43, 34, 43, 39, 34], shade);
    // a cap worn backwards, the strap across the forehead
    p.ellipse(28, 13, 15, 8.5, cap);
    p.rect(13, 13, 31, 5, cap);
    p.ellipse(28, 18, 8, 4, skin);
    p.rect(20, 16, 17, 2, capDark);
    p.line(16, 9, 26, 6, c('#3c62a0'));
    p.rect(13, 18, 3, 7, c('#3a281c'));
    p.rect(41, 18, 3, 7, c('#2c1e14'));
    p.line(19, 20, 26, 21, c('#362418'), 2);
    p.line(30, 21, 37, 20, c('#362418'), 2);
    eyes(p, 23, blink, c('#564428'), 1, shade);
    p.rect(29, 25, 3, 6, shade);
    p.rect(25, 30, 7, 2, shade);
    p.dot(25, 32, LINE);
    p.dot(31, 32, LINE);
    speckle(p, 14, 31, 29, 13, [skin, shade], c('#7c5640'), 2);
    speckle(p, 33, 26, 7, 5, [skin, shade, c('#7c5640')], c('#3a302c'), 2);
    speckle(p, 19, 17, 6, 3, [skin], c('#3a302c'), 2);
    mouth(p, open, 27, 37, 11, c('#6e342a'));
    p.line(32, 38, 43, 41, WHITE, 2);
    p.rect(43, 40, 2, 2, c('#ff7a2a'));
  },

  boss(p, open, blink) {
    const skin = c('#ebb291'), shade = c('#c28967'), hair = c('#1d1924');
    bust(p, c('#2d3042'), c('#1c1e2b'), skin, shade, 8);
    p.poly([21, 44, 35, 44, 28, 58], WHITE);
    p.poly([26, 46, 30, 46, 31, 58, 28, 60, 25, 58], c('#7b3da6'));
    p.rect(26, 52, 5, 1, GOLD);
    p.line(21, 45, 15, 56, c('#434760'));
    p.line(35, 45, 41, 56, c('#12131c'));
    skull(p, skin, shade, 28, 25, 15, 15);
    p.ellipse(28, 40, 12, 5, shade);
    p.ellipse(27, 39, 11, 4.5, skin);
    p.line(19, 40, 37, 40, shade);
    p.poly([13, 24, 12, 13, 19, 8, 31, 6, 42, 9, 45, 16, 44, 24, 41, 15, 33, 12, 22, 12, 17, 15, 15, 25], hair);
    for (const [a, b, d, e] of [[18, 12, 30, 8], [22, 11, 38, 9], [34, 12, 42, 14]]) p.line(a, b, d, e, c('#5b5368'));
    p.line(19, 21, 26, 20, hair);
    p.line(30, 18, 37, 17, hair);
    eyes(p, 22, blink, c('#2a2a32'), 1, shade);
    p.ellipse(28, 30, 3.5, 2.6, shade);
    p.ellipse(27, 29, 2, 1.5, skin);
    p.line(21, 35, 26, 34, hair);
    p.line(30, 34, 35, 35, hair);
    mouth(p, open, 28, 37, 11, c('#8e4238'));
    if (open) p.rect(30, open === 2 ? 36 : 37, 2, 2, GOLD);
    else p.line(32, 37, 35, 36, c('#8e4238'));
    p.ellipse(19, 30, 2.5, 1.5, c('#d98a78'));
  },

  shop(p, open, blink) {
    const skin = c('#dcb59a'), shade = c('#b48a70'), hair = c('#3a2a20');
    bust(p, c('#e8e4d6'), c('#c2bdac'), skin, shade, 5);
    for (let x = 7; x < 52; x += 6) for (let y = 45; y < 60; y++) if (p.get(x, y) && p.get(x, y) !== skin && p.get(x, y) !== shade) p.rect(x, y, 2, 1, c('#3f7a52'));
    p.dot(29, 43, shade);
    p.rect(35, 51, 10, 6, WHITE);
    p.line(37, 53, 43, 53, LINE);
    p.line(37, 55, 41, 55, LINE);
    skull(p, skin, shade, 28, 24, 12, 16);
    p.ellipse(16, 24, 2, 7, hair);
    p.ellipse(40, 24, 2, 7, hair);
    for (const [a, b, d, e] of [[16, 16, 27, 9], [16, 19, 34, 9], [20, 16, 39, 12], [30, 13, 40, 17]]) p.line(a, b, d, e, hair);
    p.line(19, 19, 37, 19, hair, 2);
    eyes(p, 22, blink, c('#4a4438'), 2, shade);
    p.rect(28, 25, 2, 7, shade);
    p.rect(25, 31, 6, 2, shade);
    p.dot(25, 33, LINE);
    p.dot(30, 33, LINE);
    // half-moon glasses, halfway down the nose
    const rim = c('#26222a');
    for (const x of [23, 33]) {
      p.line(x - 4, 28, x + 4, 28, rim);
      p.line(x - 3, 29, x - 3, 30, rim);
      p.line(x + 3, 29, x + 3, 30, rim);
      p.line(x - 2, 31, x + 2, 31, rim);
    }
    p.line(27, 28, 29, 28, rim);
    p.dot(36, 34, c('#d0544c'));
    speckle(p, 19, 34, 19, 7, [skin, shade], c('#9c7c66'), 5);
    mouth(p, open, 28, 37, 9, c('#85463e'));
    if (open === 0) {
      p.dot(24, 38, c('#85463e'));
      p.dot(32, 38, c('#85463e'));
    }
  },

  priest(p, open, blink) {
    const skin = c('#edb89a'), shade = c('#c78d6c'), grey = c('#bdb8b2');
    bust(p, c('#1e1c26'), c('#100f16'), skin, shade, 7);
    p.rect(22, 44, 12, 3, c('#14121a'));
    p.rect(25, 44, 6, 3, WHITE);
    p.line(28, 50, 28, 58, GOLD, 2);
    p.line(25, 52, 31, 52, GOLD, 2);
    skull(p, skin, shade, 28, 24, 14, 16);
    p.ellipse(23, 12, 6, 2.5, c('#fad0b8'));
    p.ellipse(14, 24, 3, 8, grey);
    p.ellipse(42, 24, 3, 8, c('#9a958f'));
    p.line(15, 16, 19, 13, grey);
    p.line(41, 16, 37, 13, grey);
    p.line(19, 20, 25, 19, grey, 2);
    p.line(31, 19, 37, 20, grey, 2);
    const rim = c('#c9a64a');
    for (const x of [23, 33]) {
      p.ellipse(x, 24, 5, 4, rim);
      p.ellipse(x, 24, 4, 3, c('#dbe8ef'));
    }
    p.line(27, 23, 29, 23, rim);
    eyes(p, 23, blink, c('#40506a'));
    p.ellipse(28, 31, 3.5, 3, c('#de7662'));
    p.dot(26, 29, c('#f4ad98'));
    p.ellipse(19, 31, 3, 2, c('#df7d6c'));
    p.ellipse(37, 31, 3, 2, c('#df7d6c'));
    mouth(p, open, 28, 37, 10, c('#8c3f3a'));
    if (open === 0) {
      p.dot(23, 36, c('#8c3f3a'));
      p.dot(33, 36, c('#8c3f3a'));
    }
    p.line(22, 42, 34, 42, shade);
  },

  kroupa(p, open, blink) {
    const skin = c('#dd9a72'), shade = c('#b06f4c'), straw = c('#e6bd52'), strawDark = c('#b0852c'), grey = c('#d8d3c8');
    const shirt = c('#3f7a52'), shirtDark = c('#2a5638'), stripe = c('#cfd2a0');
    bust(p, shirt, shirtDark, skin, shade, 7);
    // checked flannel, and braces to hold the rest
    for (let y = 44; y < 60; y++)
      for (let x = 3; x < 53; x++) if ((x % 7 === 2 || y % 6 === 1) && [shirt, shirtDark].includes(p.get(x, y))) p.dot(x, y, stripe);
    p.line(17, 47, 15, 60, c('#7a3a24'), 3);
    p.line(39, 47, 41, 60, c('#5c2a1a'), 3);
    skull(p, skin, shade, 28, 26, 13, 15);
    p.ellipse(15, 28, 2.5, 5, grey);
    p.ellipse(41, 28, 2.5, 5, c('#a8a298'));
    p.poly([17, 32, 39, 32, 37, 41, 32, 44, 24, 44, 19, 41], skin);
    speckle(p, 16, 34, 25, 11, [skin, shade], grey, 3);
    // the straw hat, older than the republic
    p.ellipse(28, 17, 25, 5, strawDark);
    p.ellipse(28, 16, 24, 4, straw);
    p.poly([15, 16, 17, 6, 22, 2, 34, 2, 39, 6, 41, 16], straw);
    p.poly([35, 3, 39, 6, 41, 16, 36, 16], strawDark);
    p.rect(15, 12, 27, 3, c('#8a2f24'));
    for (const [a, b, d, e] of [[20, 5, 19, 11], [25, 3, 25, 11], [30, 3, 31, 11], [8, 16, 18, 17], [34, 18, 46, 16]]) p.line(a, b, d, e, strawDark);
    p.line(5, 15, 1, 11, straw);
    p.line(50, 14, 54, 10, straw);
    p.line(19, 23, 26, 22, grey, 2);
    p.line(30, 22, 37, 23, grey, 2);
    eyes(p, 26, blink, c('#3f6a7a'), 1, shade);
    p.ellipse(28, 33, 4, 3.4, c('#d8503e'));
    p.dot(26, 31, c('#f2a08c'));
    p.ellipse(19, 34, 3, 2, c('#d87460'));
    p.ellipse(37, 34, 3, 2, c('#d87460'));
    mouth(p, open, 28, 40, 10, c('#8a3f32'));
    // some of the teeth stayed at the wedding
    if (open) p.rect(27, open === 2 ? 39 : 40, 3, 2, INSIDE);
    p.poly([18, 40, 21, 36, 28, 37, 35, 36, 38, 40, 36, 41, 33, 38, 28, 39, 23, 38, 20, 41], grey);
    p.line(34, 40, 45, 44, c('#c8a03a'));
    p.line(44, 43, 48, 45, c('#f0d070'), 2);
  },
};

/** a talking head, 56 x 60, outlined */
export function drawFace(p: Pix, who: Who, open: Mouth, blink: boolean) {
  p.clear();
  FACES[who](p, open, blink);
  p.outline(LINE);
  p.flush();
}

// ---------------------------------------------------------------- the small ones

interface Look { skin: string; shade: string; shirt: string; dark: string; hand?: string }

const LOOKS: Record<Who, Look> = {
  tonda: { skin: '#eab08a', shade: '#c4855f', shirt: '#d8322a', dark: '#9c2019' },
  babka: { skin: '#e9b899', shade: '#bf8a6c', shirt: '#36528c', dark: '#253a66' },
  franta: { skin: '#eca78a', shade: '#c4775c', shirt: '#ece9df', dark: '#c6c0b2' },
  ruda: { skin: '#d89a72', shade: '#ae744f', shirt: '#3d5c8c', dark: '#2c466c' },
  boss: { skin: '#ebb291', shade: '#c28967', shirt: '#2d3042', dark: '#1c1e2b' },
  shop: { skin: '#dcb59a', shade: '#b48a70', shirt: '#e8e4d6', dark: '#c2bdac' },
  priest: { skin: '#edb89a', shade: '#c78d6c', shirt: '#24222e', dark: '#15141c' },
  kroupa: { skin: '#dd9a72', shade: '#b06f4c', shirt: '#3f7a52', dark: '#2a5638' },
};

export const BODY_W = 48;
export const BODY_H = 56;

/** head and shoulders down to the waist, in the middle of a 48 x 56 sprite; the hands do something */
export function drawBody(p: Pix, who: Who, t: number, open: Mouth, pose: Pose) {
  p.clear();
  const look = LOOKS[who];
  const skin = c(look.skin), shade = c(look.shade), shirt = c(look.shirt), dark = c(look.dark);
  const sway = Math.round(Math.sin(t * 1.7) * 0.6);
  const hx = 24 + sway, hy = 14;
  // body
  p.poly([11, 56, 12, 32, 16, 26, 22, 23, 26, 23, 32, 26, 36, 32, 37, 56], shirt);
  p.poly([28, 24, 32, 26, 36, 32, 37, 56, 31, 56, 31, 32], dark);
  p.rect(hx - 3, 20, 6, 5, shade);
  if (who === 'franta') {
    p.poly([17, 34, 31, 34, 33, 56, 15, 56], c('#2f5b3a'));
    p.line(17, 34, 15, 26, c('#2f5b3a'));
    p.line(31, 34, 33, 26, c('#2f5b3a'));
  } else if (who === 'boss') {
    p.poly([21, 24, 27, 24, 24, 34], WHITE);
    p.line(24, 26, 24, 34, c('#7b3da6'), 2);
  } else if (who === 'ruda') {
    p.rect(18, 24, 12, 9, c('#9a9a96'));
    p.line(18, 25, 18, 36, shirt, 2);
    p.line(29, 25, 29, 36, dark, 2);
  } else if (who === 'priest') {
    p.rect(22, 24, 4, 3, WHITE);
    p.line(24, 30, 24, 37, GOLD);
    p.line(22, 32, 26, 32, GOLD);
  } else if (who === 'shop') for (let x = 14; x < 36; x += 4) p.line(x, 27, x, 56, c('#3f7a52'));
  else if (who === 'babka') p.poly([19, 30, 29, 30, 33, 56, 15, 56], c('#8a6ea8'));
  else if (who === 'kroupa') {
    for (let y = 29; y < 56; y += 5) p.line(13, y, 36, y, c('#6a9a6a'));
    p.line(18, 25, 17, 56, c('#7a3a24'), 2);
    p.line(29, 25, 31, 56, c('#5c2a1a'), 2);
  }
  // head
  if (who === 'babka') p.ellipse(hx, hy - 1, 11, 11, c('#801820'));
  p.ellipse(hx - 8, hy + 1, 2, 2.5, skin);
  p.ellipse(hx + 8, hy + 1, 2, 2.5, shade);
  p.ellipse(hx, hy, 8, 9.5, shade);
  p.ellipse(hx - 1, hy - 0.5, 7, 9, skin);
  const eye = (x: number) => p.rect(x, hy - 1, 1, (t % 3.1) < 0.12 ? 1 : 2, LINE);
  switch (who) {
    case 'babka': {
      const s = c('#b4222c');
      p.poly([hx - 10, hy + 2, hx - 8, hy - 8, hx - 2, hy - 11, hx + 4, hy - 10, hx + 9, hy - 6, hx + 10, hy + 2, hx + 7, hy - 4, hx, hy - 6, hx - 7, hy - 4], s);
      p.line(hx - 8, hy + 2, hx - 2, hy + 10, s, 2);
      p.line(hx + 8, hy + 2, hx + 2, hy + 10, c('#801820'), 2);
      p.dot(hx - 4, hy - 8, WHITE);
      p.dot(hx + 5, hy - 7, WHITE);
      p.rect(hx - 6, hy - 2, 5, 4, c('#4c3530'));
      p.rect(hx + 1, hy - 2, 5, 4, c('#4c3530'));
      p.rect(hx - 5, hy - 1, 3, 2, c('#d6e6ee'));
      p.rect(hx + 2, hy - 1, 3, 2, c('#d6e6ee'));
      p.line(hx - 5, hy - 5, hx - 3, hy - 4, c('#d8d6de'));
      break;
    }
    case 'franta':
      p.ellipse(hx - 3, hy - 7, 3, 1.5, c('#f9cbb0'));
      p.rect(hx - 9, hy - 3, 2, 6, c('#73431f'));
      p.rect(hx + 8, hy - 3, 2, 6, c('#73431f'));
      p.rect(hx - 6, hy - 3, 4, 1, c('#54300f'));
      p.rect(hx + 2, hy - 3, 4, 1, c('#54300f'));
      p.ellipse(hx, hy + 2, 2, 2, c('#dd5a47'));
      break;
    case 'ruda':
      p.ellipse(hx, hy - 6, 9, 5, c('#25426f'));
      p.rect(hx - 9, hy - 6, 18, 3, c('#25426f'));
      p.rect(hx - 4, hy - 4, 9, 1, c('#172c4c'));
      p.dither(hx - 6, hy + 4, 13, 5, c('#7c5640'));
      p.line(hx + 2, hy + 6, hx + 9, hy + 8, WHITE);
      break;
    case 'boss':
      p.poly([hx - 9, hy, hx - 8, hy - 8, hx - 2, hy - 11, hx + 6, hy - 9, hx + 9, hy - 2, hx + 6, hy - 6, hx - 4, hy - 7, hx - 7, hy - 4], c('#1d1924'));
      p.line(hx - 4, hy - 8, hx + 3, hy - 9, c('#5b5368'));
      p.line(hx - 4, hy + 4, hx + 4, hy + 4, c('#1d1924'));
      break;
    case 'shop':
      p.rect(hx - 9, hy - 3, 2, 8, c('#3a2a20'));
      p.rect(hx + 8, hy - 3, 2, 8, c('#3a2a20'));
      p.line(hx - 7, hy - 6, hx + 5, hy - 9, c('#3a2a20'));
      p.line(hx - 5, hy - 5, hx + 7, hy - 6, c('#3a2a20'));
      p.line(hx - 5, hy - 3, hx + 5, hy - 3, c('#3a2a20'));
      p.line(hx - 6, hy + 2, hx - 1, hy + 2, c('#26222a'));
      p.line(hx + 1, hy + 2, hx + 6, hy + 2, c('#26222a'));
      break;
    case 'priest':
      p.ellipse(hx - 3, hy - 7, 3, 1.5, c('#fad0b8'));
      p.rect(hx - 9, hy - 4, 3, 8, c('#bdb8b2'));
      p.rect(hx + 7, hy - 4, 3, 8, c('#9a958f'));
      p.rect(hx - 6, hy - 2, 5, 4, c('#c9a64a'));
      p.rect(hx + 1, hy - 2, 5, 4, c('#c9a64a'));
      p.rect(hx - 5, hy - 1, 3, 2, c('#dbe8ef'));
      p.rect(hx + 2, hy - 1, 3, 2, c('#dbe8ef'));
      p.ellipse(hx, hy + 2, 1.5, 1.5, c('#de7662'));
      break;
    case 'kroupa':
      p.ellipse(hx, hy - 5, 13, 2.6, c('#b0852c'));
      p.ellipse(hx, hy - 6, 12, 2, c('#e6bd52'));
      p.rect(hx - 6, hy - 12, 13, 6, c('#e6bd52'));
      p.rect(hx - 6, hy - 8, 13, 2, c('#8a2f24'));
      p.rect(hx - 9, hy - 2, 2, 5, c('#d8d3c8'));
      p.rect(hx + 8, hy - 2, 2, 5, c('#a8a298'));
      p.ellipse(hx, hy + 2, 2, 1.8, c('#d8503e'));
      p.line(hx - 4, hy + 4, hx + 4, hy + 4, c('#d8d3c8'));
      break;
    default:
  }
  eye(hx - 4);
  eye(hx + 3);
  if (who !== 'franta' && who !== 'priest') p.rect(hx, hy + 1, 1, 2, shade);
  // the mouth
  if (open === 0) p.rect(hx - 2, hy + 5, 5, 1, c('#7a342c'));
  else p.rect(hx - 2, hy + 4, 5, open === 2 ? 4 : 2, INSIDE);
  if (who === 'franta') {
    p.poly([hx - 7, hy + 6, hx - 4, hy + 3, hx, hy + 4, hx + 4, hy + 3, hx + 7, hy + 6, hx + 3, hy + 5, hx, hy + 4, hx - 3, hy + 5], c('#6a3a18'));
  }
  hands(p, who, t, pose, c(look.hand ?? look.skin), shade, shirt, dark);
  p.outline(LINE);
}

/** two arms from the shoulders to wherever the pose puts the hands, and what they hold */
function hands(p: Pix, who: Who, t: number, pose: Pose, skin: C, shade: C, sleeve: C, dark: C) {
  const arm = (from: number, x: number, y: number, col: C) => {
    const sx = from < 0 ? 15 : 33;
    const ex = (sx + x) / 2 + from * 5, ey = Math.max(34, (30 + y) / 2 + 5);
    p.line(sx, 30, ex, ey, col, 4);
    p.line(ex, ey, x, y, col, 4);
  };
  const hand = (x: number, y: number) => {
    p.rect(x - 2, y - 2, 4, 4, skin);
    p.rect(x + 1, y - 1, 1, 3, shade);
  };
  let l: [number, number] = [14, 46], r: [number, number] = [34, 46];
  if (pose === 'wipe') {
    // a glass in one hand, a cloth going round in the other
    l = [17, 39];
    r = [27 + Math.cos(t * 8) * 4, 36 + Math.sin(t * 8) * 3];
    arm(-1, l[0], l[1], sleeve);
    p.rect(17, 28, 9, 11, c('#bfe0ee'));
    p.rect(18, 28, 2, 9, WHITE);
    p.rect(17, 38, 9, 1, c('#7fa8bc'));
    hand(l[0], l[1]);
    arm(1, r[0], r[1], dark);
    p.ellipse(r[0] - 1, r[1] - 1, 4, 3, c('#f2f0ea'));
    p.line(r[0] - 3, r[1], r[0] - 6, r[1] + 5, c('#d8d4c8'), 2);
    hand(r[0] + 1, r[1] + 1);
    if (Math.sin(t * 2.3) > 0.93) {
      p.line(14, 25, 14, 29, WHITE);
      p.line(12, 27, 16, 27, WHITE);
    }
    return;
  }
  if (pose === 'count') {
    l = [18, 41];
    r = [30, 40 - Math.max(0, Math.sin(t * 9)) * 2];
    arm(-1, l[0], l[1], sleeve);
    arm(1, r[0], r[1], dark);
    for (let k = 0; k < 4; k++) p.rect(16, 37 - k, 14, 2, c(k % 2 ? '#5f9a62' : '#86c088'));
    // one note on its way over
    const f = (t * 1.6) % 1;
    p.rect(20 + f * 12, 33 - Math.sin(f * Math.PI) * 8, 8, 4, c('#9ed49c'));
    hand(l[0], l[1]);
    hand(r[0], r[1]);
    p.rect(r[0] - 2, r[1] + 1, 4, 1, GOLD);
    return;
  }
  if (pose === 'coins') {
    // chin in one hand, the other sorting change
    const step = Math.floor(t * 2.2) % 3;
    l = [21, 24];
    r = [30 + step * 2, 44 - (step === 1 ? 2 : 0)];
    arm(-1, l[0], l[1], sleeve);
    arm(1, r[0], r[1], dark);
    hand(l[0], l[1]);
    hand(r[0], r[1]);
    p.ellipse(r[0] + 1, r[1] - 3, 1.5, 1, GOLD);
    return;
  }
  if (pose === 'stir') {
    l = [13, 44];
    r = [34 + Math.cos(t * 3.4) * 3, 36 + Math.sin(t * 3.4) * 1.5];
    arm(-1, l[0], l[1], sleeve);
    arm(1, r[0], r[1], dark);
    p.line(r[0], r[1], 37 + Math.cos(t * 3.4) * 2, 47, c('#a9753f'), 2);
    hand(l[0], l[1]);
    hand(r[0], r[1]);
    return;
  }
  if (pose === 'knit') {
    const k = Math.sin(t * 9) * 2;
    l = [17, 40 + k * 0.5];
    r = [31, 40 - k * 0.5];
    arm(-1, l[0], l[1], sleeve);
    arm(1, r[0], r[1], dark);
    p.poly([17, 41, 31, 41, 29, 52, 19, 52], c('#d8643a'));
    for (let y = 43; y < 52; y += 3) p.line(19, y, 29, y, c('#f0a060'));
    p.line(l[0], l[1], 30, 32 + k, c('#d8d8e0'));
    p.line(r[0], r[1], 18, 32 - k, c('#d8d8e0'));
    hand(l[0], l[1]);
    hand(r[0], r[1]);
    return;
  }
  if (pose === 'wrench') {
    const k = (Math.sin(t * 5) + 1) / 2;
    l = [15, 42];
    arm(-1, l[0], l[1], sleeve);
    p.line(15, 42, 32, 30, c('#aab0ba'), 3);
    p.ellipse(34, 28, 3.5, 3.5, c('#aab0ba'));
    p.ellipse(35, 27, 1.8, 1.8, 0);
    p.line(17, 40, 30, 31, c('#e8ecf2'));
    hand(l[0], l[1]);
    r = [21 + k * 9, 38 - k * 6];
    arm(1, r[0], r[1], dark);
    p.ellipse(r[0], r[1], 4, 3, c('#b83a30'));
    hand(r[0] + 1, r[1] + 2);
    return;
  }
  if (pose === 'read') {
    l = [15, 41];
    r = [33, 41];
    arm(-1, l[0], l[1], sleeve);
    arm(1, r[0], r[1], dark);
    p.poly([13, 33, 24, 36, 35, 33, 35, 44, 24, 47, 13, 44], c('#5a2320'));
    p.poly([15, 34, 23, 37, 23, 45, 15, 42], c('#f2ead4'));
    p.poly([33, 34, 25, 37, 25, 45, 33, 42], c('#e4dbc2'));
    for (let y = 37; y < 43; y += 2) {
      p.line(16, y, 21, y + 1, c('#8a8070'));
      p.line(27, y + 1, 32, y, c('#8a8070'));
    }
    const f = (t % 4.5) / 0.5;
    if (f < 1) p.poly([24, 37, 24 + (1 - f * 2) * 8, 33, 24 + (1 - f * 2) * 8, 42, 24, 46], WHITE);
    hand(l[0], l[1]);
    hand(r[0], r[1]);
    return;
  }
  if (pose === 'rub') {
    const k = Math.sin(t * 11) * 2;
    l = [22 + k, 37];
    r = [26 - k, 39];
    arm(-1, l[0], l[1], sleeve);
    arm(1, r[0], r[1], dark);
    hand(l[0], l[1]);
    hand(r[0], r[1]);
    return;
  }
  if (pose === 'whet') {
    // a knife going over the stone, slowly and with love
    const k = (Math.sin(t * 5.5) + 1) / 2;
    l = [16, 42];
    r = [35 - k * 7, 36 + k * 2];
    arm(-1, l[0], l[1], sleeve);
    p.rect(12, 37, 13, 4, c('#8a8a92'));
    p.rect(12, 37, 13, 1, c('#b8b8c0'));
    hand(l[0], l[1]);
    arm(1, r[0], r[1], dark);
    p.poly([r[0] - 1, r[1] - 2, r[0] - 13, r[1] - 3, r[0] - 17, r[1], r[0] - 1, r[1] + 1], c('#e8ecf2'));
    p.line(r[0] - 14, r[1], r[0] - 2, r[1], c('#aab0ba'));
    p.rect(r[0] - 1, r[1] - 2, 5, 4, c('#5a3a24'));
    hand(r[0] + 1, r[1] + 1);
    if (k > 0.86) for (const [x, y] of [[11, 35], [9, 32], [13, 33]]) p.dot(x, y, c('#ffe27a'));
    return;
  }
  if (pose === 'hanky') {
    l = [14, 45];
    r = [31, 17 + Math.sin(t * 5)];
    arm(-1, l[0], l[1], sleeve);
    arm(1, r[0], r[1], dark);
    p.poly([27, 13, 33, 14, 31, 22, 28, 20], WHITE);
    hand(l[0], l[1]);
    hand(r[0], r[1]);
    return;
  }
  arm(-1, l[0], l[1], sleeve);
  arm(1, r[0], r[1], dark);
  hand(l[0], l[1]);
  hand(r[0], r[1]);
}
