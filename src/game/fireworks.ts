/** New Year's rockets over the square: something to look at. Nobody gets hurt and nobody runs away */
import { clamp, dist, lerp, smoothstep, TAU } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import { half, HS, VS } from '../world/layout.ts';
import { MIDNIGHT, PARTY_TONDA } from './dialogue.ts';
import { PK } from './fx.ts';
import type { Game } from './game.ts';
import { CHAT } from './street.ts';

type Rgb = [number, number, number];
type Kind = 'ball' | 'double' | 'ring' | 'willow';

interface Rocket {
  kind: Kind;
  color: Rgb;
  second: Rgb;
  /** where it leaves the ground and where it opens */
  x0: number; z0: number;
  x: number; y: number; z: number;
  t: number;
  /** seconds of climbing */
  time: number;
  /** how far its stars fly and how big one of them is, so that it fills about the same piece of any display */
  r: number;
  star: number;
}

// far over one, so that they glow; as pure as they come, or by day they would all look white
const RED: Rgb = [5.5, 0.2, 0.12], GREEN: Rgb = [0.25, 4.6, 0.45], BLUE: Rgb = [0.15, 0.9, 6], GOLD: Rgb = [5, 2.5, 0.3];
const PINK: Rgb = [5.5, 0.15, 2.6], CYAN: Rgb = [0.1, 3.8, 4.8], VIOLET: Rgb = [2.5, 0.2, 6], SILVER: Rgb = [4, 4.2, 4.8];
const PAIRS: [Rgb, Rgb][] = [[RED, GOLD], [RED, SILVER], [BLUE, GOLD], [BLUE, PINK], [GREEN, GOLD], [GREEN, PINK], [VIOLET, GOLD], [VIOLET, GREEN], [PINK, CYAN], [CYAN, PINK]];
const KINDS: Kind[] = ['ball', 'ball', 'double', 'double', 'ring', 'willow'];

/** the square, the depth of the houses along its sides, and how far over the roofs a rocket may still open */
const X0 = VS[2].c + half(VS[2]), X1 = VS[3].c - half(VS[3]), Z0 = HS[2].c + half(HS[2]), Z1 = HS[3].c - half(HS[3]);
const HOUSES = 14.5;
const OVER = 12;
/** no roof around the square is higher than this, only the tower in the middle of the town hall */
const ROOFS = 16.5;
const TOWER_X = (X0 + X1) / 2, TOWER_Z = Z0 + 10.75;
/** how long a burst is thick enough to hide things, and how far down the display its stars sink meanwhile (in metres on the ground) */
const OPEN = 0.9;
const SINK = 3;
/** seconds between two lights that fill the display: over three flashes a second can bring on a fit */
const CALM = 0.35;
/** after so many seconds of watching the hero says something about it, and not again for so long */
const WATCH = 2.5;
const REMARK = 180;

export class Fireworks {
  private g: Game;
  private flying: Rocket[] = [];
  /** bursts still up there: how many particles, and how long since they opened */
  private up: { n: number; age: number }[] = [];
  private wait = 0;
  private salvoLeft = 0;
  private lastKind: Kind = 'ball';
  private lastPair = PAIRS[0];
  /** metres a second the hero really makes: a wall stops him whatever his legs do, and in the menu he rides along with the camera */
  private vx = 0;
  private vz = 0;
  private px = 0;
  private pz = 0;
  private litAt = -9;
  private watched = 0;
  private remarkAt = -REMARK;
  /** twelve has struck and nobody has said so yet */
  private struck = false;

  constructor(g: Game) {
    this.g = g;
  }

  reset() {
    this.flying = [];
    this.up = [];
    this.wait = 0.5;
    this.salvoLeft = 0;
    this.watched = 0;
    this.remarkAt = -REMARK;
    this.struck = false;
    this.g.fx.keep = null;
  }

  /** the whole town lets go at once, wherever the hero is */
  salvo(seconds: number) {
    this.salvoLeft = Math.max(this.salvoLeft, seconds);
    this.wait = 0;
  }

  /** the clock of the game has just come round to twelve */
  midnight() {
    if (!this.g.party) return;
    this.struck = true;
    this.salvo(20);
  }

  /** the headline waits for the hospital, the police and any other headline to be over */
  private announce() {
    const g = this.g;
    if (g.over || g.banner) return;
    this.struck = false;
    g.showBanner('PŮLNOC!', MIDNIGHT, 'good');
    // (he finishes what he is saying first)
    g.narrate(MIDNIGHT, g.narration);
  }

  update(dt: number) {
    const g = this.g;
    if (!g.party) return;
    if (this.struck) this.announce();
    const salvo = this.salvoLeft > 0;
    if (salvo) this.salvoLeft -= dt;
    // the menu flies all over the middle of town and takes its fireworks along
    const anywhere = salvo || g.attracting;
    if (anywhere || this.near()) this.schedule(dt, salvo, anywhere);
    else if (!this.flying.length && !this.up.length) {
      g.fx.keep = null;
      this.watched = 0;
      return;
    }
    // whoever walks back in under it still sees himself
    g.fx.keep = g.attracting ? null : { x: g.player.x, z: g.player.z, cam: g.renderer.camPos };
    this.up = this.up.filter((b) => (b.age += dt) < 3);
    let n = 0;
    for (const r of this.flying) {
      r.t += dt;
      if (r.t < r.time) {
        this.climb(r, dt);
        this.flying[n++] = r;
      } else this.burst(r, salvo);
    }
    this.flying.length = n;
    this.remark(dt);
  }

  /** Tonda looks up. He waits until nobody is talking, and the rockets all over town at midnight are not enough for him */
  private remark(dt: number) {
    const g = this.g;
    if (g.attracting || g.over || !this.near()) this.watched = 0;
    else if (this.up.length) this.watched += dt;
    if (this.watched < WATCH || g.time - this.remarkAt < REMARK || !g.street.may(CHAT)) return;
    this.remarkAt = g.time;
    g.tonda(g.street.fresh(PARTY_TONDA), CHAT);
  }

  /** could anything over the square show on the display? */
  private near() {
    const v = this.g.renderer.view;
    return v.maxX > X0 - OVER && v.minX < X1 + OVER && v.maxZ > Z0 - OVER && v.minZ < Z1 + OVER;
  }

  private schedule(dt: number, salvo: boolean, anywhere: boolean) {
    const { x, z } = this.g.player, step = dist(x, z, this.px, this.pz) < 1;
    this.vx = step ? (x - this.px) / dt : 0;
    this.vz = step ? (z - this.pz) / dt : 0;
    this.px = x;
    this.pz = z;
    const hour = this.g.clock / 60;
    const night = hour >= 17 || hour < 2;
    this.wait -= dt;
    if (salvo) this.wait = Math.min(this.wait, 0.3);
    else if (night) this.wait = Math.min(this.wait, 2.6);
    if (this.wait > 0) return;
    let many = 1;
    if (salvo) this.wait = rnd(0.13, 0.3);
    else if (!night) this.wait = rnd(9, 20);
    else {
      this.wait = rnd(0.9, 1.9);
      if (Math.random() < 0.25) {
        many = Math.random() < 0.6 ? 2 : 3;
        this.wait += many * 0.35;
      }
    }
    let sent = false;
    for (let i = 0; i < many; i++) sent = this.send(anywhere) || sent;
    // no room on the display just now: look again in a moment
    if (!sent) this.wait = Math.min(this.wait, 0.25);
  }

  private send(anywhere: boolean, kind = this.other(KINDS, this.lastKind), pair = this.other(PAIRS, this.lastPair)) {
    const time = rnd(0.85, 1.1);
    const at = this.aim(time, anywhere);
    const pad = at && this.pad(at.x, at.z, anywhere);
    if (!at || !pad) return false;
    this.lastKind = kind;
    this.lastPair = pair;
    const [color, second] = kind === 'willow' ? [GOLD, GOLD] : pair;
    this.launch({ kind, color, second, x0: pad.x, z0: pad.z, ...at, t: 0, time });
    return true;
  }

  private other<T>(list: T[], last: T) {
    let it = pick(list);
    for (let i = 0; i < 4 && it === last; i++) it = pick(list);
    return it;
  }

  /** a place in the air that shows on the display, but not over the hero and what is right around him */
  private aim(time: number, anywhere: boolean) {
    const { renderer, player: p, city, attracting } = this.g;
    const { camPos: cam, view: v, canvas } = renderer;
    const { vx, vz } = this;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    // it opens where he will be by then
    const dx = vx * time, dz = vz * time;
    let best: { x: number; y: number; z: number; r: number; star: number } | null = null, off = 9;
    for (let i = 0, found = 0; i < 60 && found < 3; i++) {
      // whatever is up there hides a spot on the ground further out, so start from the spot
      const gx = rnd(v.minX, v.maxX), gz = rnd(v.minZ, v.maxZ);
      let x = 0, z = 0, left = 1;
      const rise = (y: number) => {
        left = 1 - y / cam[1];
        x = cam[0] + (gx - cam[0]) * left;
        z = cam[2] + (gz - cam[2]) * left;
        return y;
      };
      let y = rise(rnd(11.5, 13));
      const roof = city.col.solid(x + dx, z + dz, 2);
      if (roof) y = rise(ROOFS);
      if (!anywhere && (x + dx < X0 - OVER || x + dx > X1 + OVER || z + dz < Z0 - OVER || z + dz > Z1 + OVER)) continue;
      // (neither inside the tower nor hidden behind it)
      if ([y, 19, 24, 28].some((up) => {
        const k = (up - y) / (cam[1] - y);
        return dist(lerp(x, cam[0], k) + dx, lerp(z, cam[2], k) + dz, TOWER_X, TOWER_Z) < 8;
      })) continue;
      const s = renderer.toScreen(x, y, z);
      const metre = renderer.toScreen(x + 1, y, z).x - s.x;
      if (!(metre > 0)) return null;
      const r = clamp(Math.min(0.37 * h, 0.31 * w) / metre, 4.2, 7.5);
      const edge = (attracting ? 0.85 : 0.55) * r * metre;
      if (s.x < edge || s.x > w - edge || s.y < edge || s.y > h - edge) continue;
      // halfway through it will be here, for he walks on and the camera with him
      const sx = s.x - ((vx * OPEN) / 2) * metre, sy = s.y - ((vz * OPEN) / 2) * metre;
      if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
      // while it is open he walks on and the stars sink down the display: neither may bring them together
      const ax = gx - p.x, az = gz - p.z, bx = (-vx * OPEN) / left, bz = SINK - (vz * OPEN) / left;
      const t = clamp(-(ax * bx + az * bz) / (bx * bx + bz * bz), 0, 1);
      if (!attracting && Math.hypot(ax + bx * t, az + bz * t) < Math.max(9, (1.1 * r) / left + 2)) continue;
      // of three such places the one nearest the middle (in the menu the furthest, clear of the text), and rather over
      // open ground: elsewhere in town there are blocks of flats it would go off inside of
      found++;
      const o = Math.max(Math.abs(sx / w - 0.5), Math.abs(sy / h - 0.5)) * (attracting ? -1 : 1) + (roof ? (anywhere ? 1 : 0.15) : 0);
      if (o > off) continue;
      off = o;
      best = { x: x + dx, y, z: z + dz, r, star: clamp(5.5 / metre, 0.16, 0.45) };
    }
    return best;
  }

  /** where on the cobbles it takes off: a little aside so that it leans, never out of a wall or at the hero's feet */
  private pad(x: number, z: number, anywhere: boolean) {
    const p = this.g.player;
    for (let i = 0; i < 20; i++) {
      const a = rnd(0, TAU), d = rnd(1, 5) + i * 0.5;
      let px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (!anywhere) {
        px = clamp(px, X0 + HOUSES, X1 - HOUSES);
        pz = clamp(pz, Z0 + 1.5, Z1 - 1.5);
      }
      if (dist(px, pz, p.x, p.z) > 5 && dist(px, pz, x, z) < 28 && !this.g.city.col.solid(px, pz, 1)) return { x: px, z: pz };
    }
    return anywhere ? { x, z } : null;
  }

  /** 0 by day, 1 in the dark */
  private get dark() {
    const h = this.g.clock / 60;
    return h > 12 ? smoothstep(18.6, 20.6, h) : 1 - smoothstep(4.8, 6.8, h);
  }

  /** it leaves the ground */
  private launch(r: Rocket) {
    const { fx, audio, camX, camZ } = this.g;
    this.flying.push(r);
    audio.whizz(dist(r.x0, r.z0, camX, camZ));
    fx.flash(r.x0, r.z0, 7, [1, 0.7, 0.3], 1.8, 0.35);
    this.smoke(r.x0, 0.5, r.z0, 3, 0.4, 0.8);
    for (let i = 0; i < 8; i++)
      fx.add({ x: r.x0, y: 0.3, z: r.z0, vx: rnd(-3, 3), vy: rnd(1, 3), vz: rnd(-3, 3), life: rnd(0.2, 0.45), size: r.star * 0.6, r: 4, g: 2.4, b: 0.7, a: 1, kind: PK.Glow, gravity: 9, drag: 2 });
  }

  private climb(r: Rocket, dt: number) {
    const { fx } = this.g;
    const s = r.t / r.time, up = 1 - (1 - s) * (1 - s);
    const x = r.x0 + (r.x - r.x0) * s, y = 0.4 + (r.y - 0.4) * up, z = r.z0 + (r.z - r.z0) * s;
    fx.add({ x, y, z, life: 0.05, size: r.star * 1.7, r: 3.4, g: 2.6, b: 1.4, a: 1, kind: PK.Glow });
    for (let i = Math.random(); i < dt * 80; i++)
      fx.add({ x: x + rnd(-0.08, 0.08), y, z: z + rnd(-0.08, 0.08), vx: rnd(-0.6, 0.6), vy: rnd(-1.5, 0), vz: rnd(-0.6, 0.6), life: rnd(0.25, 0.8), size: r.star * rnd(0.45, 0.8), r: 4, g: rnd(1.7, 2.6), b: 0.5, a: 1, kind: PK.Glow, gravity: 4 });
    if (Math.random() < dt * 14) fx.flash(x, z, 6, [1, 0.7, 0.3], 0.9 * (1 - s), 0.14);
  }

  /** and opens at the top */
  private burst(r: Rocket, salvo: boolean) {
    const { fx, audio, camX, camZ, time } = this.g;
    const { x, y, z } = r;
    audio.pop(dist(x, z, camX, camZ), salvo ? 1 : rnd(0.4, 0.8));
    const top = Math.max(...r.color);
    // (softer than the stars: gold has to light the town gold, not orange like a burning car)
    const c = r.color.map((v) => (v / top) ** 0.6) as Rgb;
    // several at a time share the light, or the town would go white; and gold and green look twice as bright as red and blue
    const dark = this.dark, others = this.up.filter((b) => b.age < 0.8).length;
    const lit = (1.2 - 0.85 * (0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2])) / (1 + others);
    // (one too soon after the last great light opens without a light of its own)
    const light = time - this.litAt >= CALM;
    if (light) {
      this.litAt = time;
      fx.flash(x, z, 26, c, lerp(2.7, 2.3, dark) * lit, r.kind === 'willow' ? 1.5 : 0.9);
    }
    // a white hot core and the colour spilling out around it
    fx.add({ x, y, z, life: 0.1, size: r.r * 0.18, grow: r.r, r: 1.8, g: 1.7, b: 1.5, a: 1, kind: PK.Glow });
    fx.add({ x, y, z, life: 0.25, size: r.r * 0.8, r: 0.35 + c[0], g: 0.35 + c[1], b: 0.35 + c[2], a: 0.55 * lit, kind: PK.Glow });
    // and into the haze, hung up over the roofs, which the light on the ground does not reach
    const cam = this.g.renderer.camPos, s = clamp((19 - y) / (cam[1] - y), 0, 0.5);
    if (light && others < 3) fx.add({ x: lerp(x, cam[0], s), y: lerp(y, cam[1], s), z: lerp(z, cam[2], s), life: 0.8, size: r.r * 2.6 * (1 - s), r: c[0], g: c[1], b: c[2], a: lerp(0.16, 0.48, dark) * lit, kind: PK.Glow });
    // the more is up already, the thinner it gets
    const load = this.up.reduce((n, b) => n + (b.age < 1.8 ? b.n : 0), 0) + this.flying.length * 40;
    const many = clamp(((salvo ? 860 : 430) - load) / 90, 0.45, salvo ? 0.7 : 1);
    if (r.kind === 'ball') this.shell(r, 74 * many, r.r, r.color);
    else if (r.kind === 'double') {
      this.shell(r, 44 * many, r.r, r.color);
      this.shell(r, 24 * many, r.r * 0.5, r.second);
    } else if (r.kind === 'ring') {
      this.ring(r, 36 * many, r.r * 1.1, r.color);
      this.shell(r, 14 * many, r.r * 0.35, r.second);
    } else this.willow(r, 40 * many);
    this.smoke(x, y, z, 4, 2, 1.6, c);
    this.up.push({ n: 80 * many, age: 0 });
  }

  /** it catches a little of the colour. Left to the night sky alone it would be as blue as a balloon */
  private smoke(x: number, y: number, z: number, n: number, wide: number, size: number, c: Rgb = [1, 1, 1]) {
    const dark = this.dark, r = lerp(0.6, 1.1, dark), g = lerp(0.6, 0.88, dark), b = lerp(0.62, 0.55, dark);
    for (let i = 0; i < n; i++)
      this.g.fx.add({ x: x + rnd(-wide, wide), y: y + rnd(-wide, wide) / 2, z: z + rnd(-wide, wide), vx: rnd(0.3, 1), vy: rnd(0, 0.4), vz: rnd(-0.4, 0.4), life: rnd(1.8, 3), size: size * rnd(0.8, 1.2), grow: 0.8, r: r + c[0] * 0.2, g: g + c[1] * 0.2, b: b + c[2] * 0.2, a: 0.26, drag: 0.3 });
  }

  private star(r: Rocket, dx: number, dy: number, dz: number, reach: number, c: Rgb) {
    // white hot in the middle, the more so in the dark
    const drag = 3.2, v = reach * drag * rnd(0.94, 1.06), hot = lerp(0.25, 0.5, this.dark);
    this.g.fx.add({ x: r.x, y: r.y, z: r.z, vx: dx * v, vy: dy * v, vz: dz * v, life: rnd(1.1, 1.7), size: r.star, grow: r.star * -0.25, r: c[0] + hot, g: c[1] + hot, b: c[2] + hot, a: 1, kind: PK.Glow, gravity: 12, drag, tail: 0.4 });
  }

  /** evenly in every direction */
  private shell(r: Rocket, n: number, reach: number, c: Rgb) {
    const turn = rnd(0, TAU);
    for (let i = 0.5; i < n; i++) {
      const e = 1 - (2 * i) / n, flat = Math.sqrt(Math.max(0, 1 - e * e)), a = turn + i * 2.39996;
      this.star(r, e, flat * Math.cos(a), flat * Math.sin(a), reach, c);
    }
  }

  /** a hoop turned roughly towards the camera */
  private ring(r: Rocket, n: number, reach: number, c: Rgb) {
    n = Math.round(n);
    const lean = -0.4 + rnd(-0.6, 0.6), roll = rnd(-0.55, 0.55);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, u = Math.cos(a), v = Math.sin(a);
      this.star(r, u * Math.cos(roll), u * Math.sin(roll) + v * Math.sin(lean), v * Math.cos(lean), reach, c);
    }
  }

  /** golden branches that hang down and take their time */
  private willow(r: Rocket, n: number) {
    const drag = 2.2, turn = rnd(0, TAU);
    for (let i = 0.5; i < n; i++) {
      const e = 1 - (1.5 * i) / n, flat = Math.sqrt(1 - e * e), a = turn + i * 2.39996, v = r.r * drag * rnd(0.8, 1.15);
      this.g.fx.add({ x: r.x, y: r.y, z: r.z, vx: flat * Math.cos(a) * v, vy: e * v, vz: flat * Math.sin(a) * v, life: rnd(1.8, 2.5), size: r.star * 0.8, r: GOLD[0], g: GOLD[1], b: GOLD[2], a: 1, kind: PK.Glow, gravity: 8, drag, tail: 1 });
    }
  }
}
