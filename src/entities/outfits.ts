/** who wears what: the numbers that make one skin (people.ts) into everybody in town. Nobody but Tonda goes about in red */
import { pick, rnd } from '../core/rng.ts';
import { Piece, Slot, SLOTS } from './people.ts';

export type Rgb = [number, number, number];
export type Prop = 'cane' | 'bag' | 'phone' | 'seat' | null;

export interface Outfit {
  female: boolean;
  /** times 2.27 m; how stout, how thick in the limbs and how wide in the shoulders */
  tall: number;
  wide: number;
  limbs: number;
  shoulders: number;
  /** a bit for every Piece */
  worn: number;
  /** four numbers for every Slot */
  colours: Float32Array;
  /** the hat comes off when he falls */
  loose: boolean;
  /** what goes with him in a hand, or under him */
  prop: Prop;
}

export const rgb = (h: number): Rgb => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

type Dress = Partial<Omit<Outfit, 'worn' | 'colours'>> & { on?: Piece[]; c: Partial<Record<keyof typeof NAMES, number>> };
const NAMES = { shirt: Slot.Shirt, arm: Slot.Arm, sleeve: Slot.Sleeve, hem: Slot.Hem, legs: Slot.Legs, shin: Slot.Shin, shoes: Slot.Shoes, skin: Slot.Skin, hair: Slot.Hair, hat: Slot.Hat, extra: Slot.Extra } as const;

/** what is not said follows from the rest: a long sleeve is like the shirt, a shirt hangs out, trousers reach the ground */
function outfit({ on = [], c, ...rest }: Dress): Outfit {
  const shirt = c.shirt ?? 0xffffff, arm = c.arm ?? shirt, legs = c.legs ?? 0x2b3a55;
  const all = { shirt, arm, sleeve: c.sleeve ?? arm, hem: c.hem ?? shirt, legs, shin: c.shin ?? legs, shoes: c.shoes ?? 0x1c1a1b, skin: c.skin ?? 0xe9b08c, hair: c.hair ?? 0x3a2618, hat: c.hat ?? 0x333333, extra: c.extra ?? 0xe8e4da };
  const colours = new Float32Array(SLOTS * 4);
  for (const [name, slot] of Object.entries(NAMES)) colours.set([...rgb(all[name as keyof typeof all]), 1], (slot - 1) * 4);
  return { female: false, tall: 1, wide: 1, limbs: 1, shoulders: 1, loose: false, prop: null, ...rest, worn: on.reduce((w, p) => w | (1 << p), 0), colours };
}

export const wears = (o: Outfit, p: Piece) => !!(o.worn & (1 << p));
/** so many more or fewer things on */
export function wear(o: Outfit, p: Piece, on: boolean) {
  o.worn = on ? o.worn | (1 << p) : o.worn & ~(1 << p);
}
export function paint(o: Outfit, [r, g, b]: Rgb, ...slots: Slot[]) {
  for (const s of slots) o.colours.set([r, g, b, 1], (s - 1) * 4);
}

const chance = (p: number) => Math.random() < p;
const SKINS = [0xf0bd98, 0xe9b08c, 0xe2a27c, 0xf3c8a8, 0xd99a74];
const GREY = [0xd8d8d8, 0x9a9a9a, 0xc4beb2, 0x777777, 0xeeeeea];

// ---------- the ones with a name ----------
const RED = 0xe8241a, NAVY = 0x16223c;

/** a tired man in the red jacket he has had since school */
export const tonda = (): Outfit => outfit({
  tall: 1.03, wide: 1.04, shoulders: 1.04, on: [Piece.Hair, Piece.Tufts, Piece.Front],
  c: { shirt: RED, legs: 0x24324f, shoes: 0xdedbd2, skin: 0xeab08a, hair: 0x5b3519, extra: 0xf1eee4 },
});
/** the vest goes over the jacket: the chest is navy and the sleeves stay red */
export function vest(o: Outfit, on: boolean) {
  if (wears(o, Piece.Pouches) === on) return;
  wear(o, Piece.Pouches, on);
  wear(o, Piece.Front, !on);
  paint(o, rgb(on ? NAVY : RED), Slot.Shirt);
  o.wide = on ? 1.14 : 1.04;
}

/** the man with no food and no cigarettes: a woolly hat, a beard and everything he owns on him at once */
export const bum = (): Outfit => outfit({
  tall: 0.98, wide: 1.1, on: [Piece.Hair, Piece.Dome, Piece.Bobble, Piece.Beard, Piece.Tache, Piece.Coat, Piece.Front, Piece.Collar], prop: 'seat',
  c: { shirt: 0x6b5233, sleeve: 0x5a4a3a, legs: 0x3d4033, shin: 0x55504a, shoes: 0x3a2c22, skin: 0xd98f6c, hair: 0x8d8578, hat: 0x4e7a3a, extra: 0xc08a2e },
});

/** an old miner who lives under the moles, in his vest */
export const neighbour = (): Outfit => outfit({
  wide: 1.12, on: [Piece.Rim, Piece.Tache, Piece.Belly],
  c: { shirt: 0xf1efe8, arm: 0xdfa07c, hem: 0x4b4a55, legs: 0x4b4a55, skin: 0xdfa07c, hair: 0xb9b6b0 },
});

/** uncle Lojza in his only suit */
export const uncle = (): Outfit => outfit({
  on: [Piece.Rim, Piece.Tache, Piece.Front, Piece.Collar],
  c: { shirt: 0x17171c, legs: 0x17171c, skin: 0xcfc9b4, hair: 0xd2d2d6, extra: 0xe9e9ee },
});

export const officer = (): Outfit => outfit({
  tall: rnd(0.98, 1.04), wide: rnd(1, 1.12), loose: true,
  on: [Piece.Hair, Piece.Crown, Piece.Kit, Piece.Belt, Piece.Collar, ...(chance(0.4) ? [Piece.Tache] : []), ...(chance(0.35) ? [Piece.Belly] : [])],
  c: { shirt: 0x24386f, legs: 0x151c33, hem: 0x151c33, skin: pick(SKINS), hair: pick([0x2a1c12, 0x5a3a1e, 0x151515]), hat: 0x1a2850, extra: 0x9db7dd },
});

// ---------- everybody else ----------
/** a man from town */
function bloke(age: number): Outfit {
  const old = age >= 47, grey = old && chance(0.65), bald = age > 34 && chance(0.35), stout = chance(old ? 0.5 : 0.28);
  const on: Piece[] = [bald ? Piece.Rim : Piece.Hair];
  const shirt = pick([0x2f5f9e, 0x4d6b3a, 0x8b8f98, 0xd9a22b, 0x2b8a8f, 0xf0eee6, 0x6b4a86, 0x2c3340, 0xb9713a, 0x5f7fb8]);
  const jeans = pick([0x31486f, 0x46505f, 0x8c7a5c, 0x23252c, 0x56613f]);
  const c: Dress['c'] = { shirt, legs: jeans, shoes: pick([0x2a211c, 0x17171b, 0xd9d6cc]), skin: pick(SKINS), hair: grey ? pick(GREY) : pick([0x2a1c12, 0x5a3a1e, 0x94683a, 0x151515, 0x7a3a1c]), hat: pick([0x23252c, 0x2f5f9e, 0x4d6b3a, 0x8a6a42, 0x35705a]), extra: pick([0xf1eee4, 0x23252c, 0xd9d2bd]) };
  const r = Math.random();
  // short sleeves, a jacket over something lighter, a tracksuit, or a sweater
  if (r < 0.26) Object.assign(c, { sleeve: c.skin });
  else if (r < 0.62) on.push(Piece.Front, Piece.Collar);
  else if (r < 0.74) Object.assign(c, { legs: shirt, extra: 0xf1eee4, shoes: 0xe6e3da }, on.push(Piece.Collar));
  else if (r < 0.86) Object.assign(c, { hem: jeans }, on.push(Piece.Belt));
  const h = Math.random();
  if (old && h < 0.4) on.push(Piece.Dome, Piece.Visor);
  else if (h < 0.22) on.push(Piece.Dome, Piece.Visor);
  else if (h < 0.36) on.push(Piece.Dome, ...(chance(0.5) ? [Piece.Bobble] : []));
  if (chance(0.28)) on.push(Piece.Tache);
  if (chance(0.22)) on.push(Piece.Beard, Piece.Tache);
  if (chance(old ? 0.35 : 0.1)) on.push(Piece.Glasses);
  if (stout) on.push(Piece.Belly);
  return outfit({ on, c, tall: rnd(0.95, 1.06), wide: stout ? rnd(1.1, 1.22) : rnd(0.94, 1.05), limbs: stout ? 1.1 : rnd(0.94, 1.04), loose: on.includes(Piece.Visor), prop: null });
}

/** a young woman from town */
function girl(): Outfit {
  const on: Piece[] = [Piece.Hair, pick([Piece.Long, Piece.Long, Piece.Tail, Piece.Tail, Piece.Bun])];
  const shirt = pick([0xe56a9c, 0xf3efe4, 0x39b0ab, 0xf0c23a, 0x8a5bb5, 0x5b83c4, 0xe98a4a, 0x2c2f3a, 0x9ccf6a]);
  const c: Dress['c'] = { shirt, skin: pick(SKINS), hair: pick([0xe3c274, 0xe3c274, 0x5a3a1e, 0x2a1c12, 0x9c4a22, 0x151515, 0xc64a78]), hat: pick([0xe56a9c, 0xf3efe4, 0x39b0ab]), extra: pick([0x7a3f28, 0x23252c, 0xe0563c, 0xf0c23a, 0xf3efe4]), shoes: pick([0xf0ede4, 0x23252c, 0xe56a9c]) };
  const r = Math.random();
  if (r < 0.48) Object.assign(c, { legs: pick([0x3d5f97, 0x23252c, 0x6d86b0, 0xe4dfd0]), hem: shirt });
  else {
    // a dress, or a skirt in another colour
    on.push(Piece.Skirt);
    Object.assign(c, { hem: r < 0.72 ? shirt : pick([0x2c2f3a, 0x8a5bb5, 0x3d5f97, 0xb5443f, 0x39b0ab]), legs: c.skin, shin: chance(0.4) ? 0x2a2730 : c.skin });
  }
  if (chance(0.45)) Object.assign(c, { sleeve: c.skin });
  else if (chance(0.5)) on.push(Piece.Collar);
  if (chance(0.16)) on.push(Piece.Dome, ...(chance(0.6) ? [Piece.Bobble] : []));
  if (chance(0.12)) on.push(Piece.Glasses);
  const prop: Prop = chance(0.5) ? 'bag' : chance(0.3) ? 'phone' : null;
  if (prop) on.push(prop === 'bag' ? Piece.Bag : Piece.Phone);
  return outfit({ female: true, on, c, tall: rnd(0.9, 0.98), wide: rnd(0.9, 1.02), limbs: rnd(0.8, 0.88), shoulders: 0.86, prop });
}

/** a man from the village: a hat, wellingtons, and a stick when he is old enough */
function uncleOf(age: number): Outfit {
  const on: Piece[] = [chance(0.5) ? Piece.Rim : Piece.Hair], stout = chance(0.45);
  const work = chance(0.4), coat = work ? pick([0x2f569a, 0x35609f]) : pick([0x6a5a42, 0x4b5a3c, 0x5d5f63, 0x7a4f35, 0x3e4a5c]);
  const c: Dress['c'] = { shirt: coat, legs: work ? coat : pick([0x4a4238, 0x3a3a40, 0x5a5140]), skin: pick([0xe2a27c, 0xd9926c, 0xe9b08c]), hair: pick(GREY), hat: pick([0x4b3b2c, 0x3f4a36, 0x55585c, 0x2b2623]), extra: pick([0xe9e4d4, 0xc9d3dc, 0xb98d5a]), shoes: 0x22251f };
  // (wellingtons)
  if (chance(0.5)) Object.assign(c, { shin: pick([0x2c3a2a, 0x1d1f20]), shoes: 0x1d1f20 });
  if (chance(0.7)) on.push(Piece.Front);
  if (chance(0.5)) on.push(Piece.Collar);
  if (chance(0.62)) on.push(Piece.Dome, Piece.Brim);
  else if (chance(0.75)) on.push(Piece.Dome, Piece.Visor);
  if (chance(0.5)) on.push(Piece.Tache);
  if (chance(0.18)) on.push(Piece.Beard, Piece.Tache);
  if (chance(0.35)) on.push(Piece.Glasses);
  if (stout) on.push(Piece.Belly);
  const cane = age >= 70 && chance(0.6);
  if (cane) on.push(Piece.Cane);
  return outfit({ on, c, tall: rnd(0.92, 1), wide: stout ? rnd(1.1, 1.2) : rnd(0.95, 1.05), loose: on.includes(Piece.Dome), prop: cane ? 'cane' : null });
}

/** a woman from the village: a scarf on her head, and an apron that only comes off for a funeral */
function aunt(age: number): Outfit {
  const scarf = chance(0.7), on: Piece[] = [Piece.Skirt, ...(scarf ? [Piece.Scarf] : [Piece.Hair, Piece.Bun])], stout = chance(0.6);
  const dress = pick([0x3c5a94, 0x6b4a7a, 0x3f6e5b, 0x7a5a3c, 0x58606c, 0x8a5570]), top = chance(0.5) ? dress : pick([0xb9a079, 0x7d8ea6, 0xa06f86, 0x6f8a6a]);
  const c: Dress['c'] = { shirt: top, hem: dress, legs: 0x8a6a52, shin: pick([0x8a6a52, 0xb58d6e, 0x4a4048]), shoes: pick([0x2a211c, 0x4a3326]), skin: pick([0xe9b08c, 0xe2a27c]), hair: pick(GREY), hat: pick([0xc43a52, 0x2f6fb0, 0x2f8a5a, 0xe8b93a, 0xf0ece0, 0xd8662f]), extra: pick([0xf3efe4, 0xa9c8e6, 0xf0d6dc, 0xd8e4b8]) };
  if (chance(0.82)) on.push(Piece.Apron);
  if (chance(0.3)) on.push(Piece.Glasses);
  const bag = chance(0.35);
  if (bag) on.push(Piece.Bag);
  return outfit({ female: true, on, c, tall: rnd(0.84, 0.92) - (age > 75 ? 0.03 : 0), wide: stout ? rnd(1.14, 1.3) : rnd(0.98, 1.08), limbs: rnd(0.9, 1), shoulders: 0.9, prop: bag ? 'bag' : null });
}

export type Folk = 'strejc' | 'brnak' | 'tetka' | 'mlada';
export const passerby = (who: Folk, age: number): Outfit => (who === 'brnak' ? bloke(age) : who === 'mlada' ? girl() : who === 'strejc' ? uncleOf(age) : aunt(age));
