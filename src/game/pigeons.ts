/** the pigeons of the town: whoever walks by they let pass, whoever runs, drives, shoots or honks at them gets the whole flock in the air */
import { angleDiff, clamp, dist, lerp, smoothstep, TAU } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import type { PigeonPose } from '../entities/pigeon.ts';
import type { Instanced } from '../gfx/renderer.ts';
import type { Rect } from '../world/city.ts';
import { Surf } from '../world/layout.ts';
import { PK } from './fx.ts';
import type { Game, Instances } from './game.ts';

/** so many in a flock, and so many flocks at once */
const LEAST = 10, MOST = 16, FLOCKS = 2;
/** minutes after midnight: when they go to sleep and when they are back */
const DUSK = 21 * 60, DAWN = 5 * 60;
/** metres: how near the hero has to be for a place to have a flock, and how near the camera for it to move */
const NEAR = 95, SIGHT = 64;
/** metres: how far apart a flock sits and how far from home it lands */
const SPREAD = 3.8, ROAM = 26;
/** metres a second: a man who runs (walking he makes 6.3), and a car or a tram they do not wait for */
const RUNS = 7.5, DRIVES = 3;
/** how many times a second the wings change from up to down */
const BEAT = 9;
/** how far on in its flight one that turns back for the hero is over his head */
const OVER = 0.43;
/** how fast what they drop falls, and how long it takes */
const FALL = 14, fallTime = (y: number) => Math.sqrt((2 * y) / FALL);

type Spot = { x: number; z: number };
type Rgb = [number, number, number];

/** roughly where they live. Somebody is always building something there, so the free ground is looked for every time */
interface Haunt extends Spot {
  /** there was no room: when to look again */
  again: number;
}

interface Bird extends Spot {
  y: number;
  /** which way it looks, and how far it is tipped: down for a crumb, up to climb */
  a: number;
  tip: number;
  coat: Rgb;
  /** how far on with its wing beat (or its steps), every one somewhere else */
  beat: number;
  wings: boolean;
  /** it only sails for a moment */
  sails: boolean;
  /** where it is going, on foot or through the air */
  to: Spot;
  pace: number;
  /** seconds: till it thinks of something else, or till it takes off as well */
  wait: number;
  pecks: number;
  /** seconds left of a short flutter out of the way, and how long it takes */
  hop: number;
  hopTime: number;
  // ---- in the air with the others ----
  /** metres a second, and where it was when it set out */
  vx: number;
  vz: number;
  from: Spot & { y: number };
  /** its place among the others, how far it bursts out of the crowd at first (or how fast it was going already), how much later than they it lands */
  place: Spot & { y: number };
  burst: Spot;
  late: number;
  /** seconds till it drops something */
  load: number;
}

/** a wheel that drifts from where they were to where they come down: which way they set off, which way round and how wide it is */
interface Round { from: Spot; to: Spot; ux: number; uz: number; side: number; wide: number }

interface Flight extends Round {
  t: number;
  time: number;
  high: number;
  /** they have only changed their minds, in the air */
  again: boolean;
  /** off to bed, they are not coming back */
  away: boolean;
  /** this one turns back to fly right over the hero */
  aims: Bird | null;
}

/** where a flock can come down, every one on a spot of its own, and how it gets there */
type Plan = Omit<Round, 'from'> & { spots: Spot[] };

interface Flock extends Spot {
  home: Haunt;
  birds: Bird[];
  air: Flight | null;
  vx: number;
  vz: number;
}

/** whoever is on the ground among them: where, how fast and how wide */
interface Foot extends Spot { vx: number; vz: number; r: number }

const PLOP = [
  'Holub 1, Tonda 0. Odveta se nechystá.',
  'Stát na tebe kašle. Holub na tebe sere.',
  'Všechno dobrý přichází shora. Farář kecal.',
  'Nebe ti dalo znamení. Teče ti za límec.',
  'Razítko shora. Konečně máš něco úředně potvrzený.',
  'Přímej zásah. Ten holub byl na vojně.',
  'Prej to nosí štěstí. Zatím to jenom smrdí.',
];

/** grey ones above all, a white or a brown one here and there */
const coat = (): Rgb => {
  const die = rnd(0, 1), k = rnd(0.86, 1.1);
  return die < 0.09 ? [2.2, 2, 1.75] : die < 0.22 ? [k * 1.1, k * 0.72, k * 0.52] : die < 0.38 ? [0.66, 0.68, 0.72] : [k, k, k];
};

export class Pigeons {
  flocks: Flock[] = [];
  private g: Game;
  private haunts: Haunt[];
  private roofs: Rect[];
  /** what is on its way down, and how soon it gets there */
  private drops: (Spot & { t: number })[] = [];
  private timer = 0;
  /** where the hero was when somebody last looked who is about */
  private was: Spot = { x: -999, z: -999 };
  private mutter = 0;
  private hitAt = -999;

  constructor(g: Game) {
    this.g = g;
    const { kostel, nadrazi, park } = g.city.places;
    this.haunts = [[356, 372], [380, 392], [kostel.x, kostel.z - 3], [nadrazi.x - 6, nadrazi.z - 4], [park.x, park.z + 8]].map(([x, z]) => ({ x, z, again: 0 }));
    // (the map knows stalls as well, and whole squares: nothing to fly round)
    this.roofs = g.city.footprints.filter((r) => {
      const narrow = Math.min(r.x1 - r.x0, r.z1 - r.z0);
      return narrow > 5 && narrow < 40;
    });
  }

  reset() {
    this.flocks = [];
    this.drops = [];
    this.timer = this.mutter = 0;
    this.was = { x: -999, z: -999 };
    this.hitAt = -999;
    for (const h of this.haunts) h.again = 0;
  }

  /** a bang, a horn or a smell: every flock within so many metres of it goes up */
  scare(x: number, z: number, reach = 45) {
    const near = this.flocks.filter((f) => dist(f.x, f.z, x, z) < reach).sort((a, b) => dist(a.x, a.z, x, z) - dist(b.x, b.z, x, z));
    for (const f of near) this.startle(f, x, z);
  }

  update(dt: number) {
    const g = this.g;
    if ((this.timer -= dt) <= 0) {
      this.timer = 0.5;
      this.census();
    }
    for (const f of this.flocks) {
      // (those nobody can see sit still)
      if (!f.air && dist(f.x, f.z, g.camX, g.camZ) > SIGHT) continue;
      this.watch(f);
      if (f.air) this.fly(f, f.air, dt);
      else this.potter(f, dt);
      this.runOver(f);
    }
    this.flocks = this.flocks.filter((f) => f.birds.length);
    this.drip(dt);
    this.murmur(dt);
  }

  // ---------- who is where ----------

  private seen(q: Spot) {
    const g = this.g;
    return g.visible(q.x, q.z, 10) || dist(q.x, q.z, g.camX, g.camZ) < 25;
  }

  /** the two places nearest to the hero have a flock each, unless it is night or there is no room. Nobody sees them come or go, except to bed */
  private census() {
    const g = this.g, { x, z } = g.player, asleep = g.clock >= DUSK || g.clock < DAWN;
    const far = (h: Spot) => dist(h.x, h.z, x, z);
    // (a new game, the way out of hospital: a place he has not walked to, so they have been sitting here all the time)
    const landed = far(this.was) > 40;
    this.was = { x, z };
    const near = asleep ? [] : this.haunts.filter((h) => far(h) < NEAR).sort((a, b) => far(a) - far(b)).slice(0, FLOCKS);
    this.flocks = landed ? [] : this.flocks.filter((f) => near.includes(f.home) || this.seen(f));
    if (asleep) for (const f of this.flocks) if (!f.air?.away) this.lift(f, f.x - rnd(-1, 1), f.z - rnd(-1, 1), null);
    for (const h of near)
      if (this.flocks.length < FLOCKS && g.time >= h.again && !this.flocks.some((f) => f.home === h) && (landed || !this.seen(h)) && !this.settle(h)) h.again = g.time + 15;
  }

  private settle(home: Haunt): boolean {
    const many = Math.floor(rnd(LEAST, MOST + 1));
    for (let i = 0; i < 16; i++) {
      const a = rnd(0, TAU), x = home.x + Math.cos(a) * i * 0.8, z = home.z + Math.sin(a) * i * 0.8;
      // (rather a small one than none)
      const spots = this.room(x, z, i < 8 ? many : LEAST);
      if (!spots) continue;
      this.flocks.push({ x, z, home, air: null, vx: 0, vz: 0, birds: spots.map((at) => this.hatch(at)) });
      return true;
    }
    return false;
  }

  private hatch(at: Spot): Bird {
    return {
      ...at, y: this.level(at), a: rnd(0, TAU), tip: 0, coat: coat(), beat: rnd(0, 20), wings: false, sails: false, to: at, pace: 0, wait: rnd(0, 2), pecks: 0,
      hop: 0, hopTime: 1, vx: 0, vz: 0, from: { ...at, y: 0 }, place: { ...at, y: 0 }, burst: at, late: 0, load: 0,
    };
  }

  // ---------- the ground ----------

  private surf(x: number, z: number): Surf {
    const at = (v: number) => clamp(Math.floor(v), 0, 799);
    return this.g.city.surf[at(z) * 800 + at(x)] as Surf;
  }

  /** neither road nor water nor somebody's rape, and no wall within so many metres */
  private open(x: number, z: number, r = 0.3) {
    const s = this.surf(x, z);
    return s !== Surf.Road && s !== Surf.Water && s !== Surf.Field && !this.g.city.col.solid(x, z, r);
  }

  /** room for one: open all around it, no car on top of it and nothing burning */
  private free(x: number, z: number) {
    const { vehicles, arms } = this.g;
    return this.open(x, z, 0.5) && [-0.7, 0.7].every((dx) => [-0.7, 0.7].every((dz) => this.open(x + dx, z + dz, 0)))
      && !vehicles.some((v) => Math.abs(v.x - x) < 6 && Math.abs(v.z - z) < 6 && v.distanceTo(x, z) < 1) && !arms.fires.some((q) => dist(q.x, q.z, x, z) < 5);
  }

  /** places for so many of them round about here, or null if there are not that many */
  private room(x: number, z: number, many: number): Spot[] | null {
    const out: Spot[] = [];
    for (let i = 0; i < many * 5 && out.length < many; i++) {
      const a = rnd(0, TAU), d = Math.sqrt(rnd(0, 1)) * SPREAD, q = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d };
      if (this.free(q.x, q.z) && !out.some((o) => dist(o.x, o.z, q.x, q.z) < 0.7)) out.push(q);
    }
    return out.length === many ? out : null;
  }

  /** pavements and platforms are a step up */
  private level(q: Spot) {
    const s = this.surf(q.x, q.z);
    return s === Surf.Sidewalk || s === Surf.Concrete ? 0.11 : 0.02;
  }

  // ---------- on foot ----------

  private potter(f: Flock, dt: number) {
    const feet = this.feet(f);
    let x = 0, z = 0;
    for (const b of f.birds) {
      if (b.hop > 0) this.hopping(b, dt);
      else if (!this.dodge(b, feet, dt)) this.graze(f, b, dt);
      // nobody stands on anybody else
      for (const o of f.birds) {
        const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz);
        if (o === b || b.wings || d > 0.55 || d < 0.01 || !this.open(b.x + (dx / d) * dt, b.z + (dz / d) * dt)) continue;
        b.x += (dx / d) * dt * 0.5;
        b.z += (dz / d) * dt * 0.5;
      }
      x += b.x;
      z += b.z;
    }
    f.x = x / f.birds.length;
    f.z = z / f.birds.length;
  }

  /** the hero, the people and the cars that are right there among them */
  private feet(f: Flock): Foot[] {
    const g = this.g, p = g.player;
    const by = (q: Spot) => Math.abs(q.x - f.x) < 13 && Math.abs(q.z - f.z) < 13;
    const out: Foot[] = g.attracting || p.vehicle || !by(p) ? [] : [{ x: p.x, z: p.z, vx: p.vx, vz: p.vz, r: 0.35 }];
    for (const o of g.peds.list) {
      if (!by(o) || o.state === 'dead') continue;
      const v = o.state === 'walk' ? o.pace : o.state === 'flee' ? 5.2 : 0;
      out.push({ x: o.x, z: o.z, vx: Math.cos(o.a) * v, vz: Math.sin(o.a) * v, r: 0.3 });
    }
    for (const v of g.vehicles) if (by(v)) for (const [x, z, r] of v.circles()) out.push({ x, z, vx: v.vx, vz: v.vz, r });
    return out;
  }

  /** somebody comes too near: out of his way, aside rather than ahead of him, and if he is quick with a flutter. False: nobody does */
  private dodge(b: Bird, feet: Foot[], dt: number): boolean {
    let mx = 0, mz = 0, pace = 0, quick = false;
    for (const o of feet) {
      const dx = b.x - o.x, dz = b.z - o.z;
      if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
      const v = Math.hypot(o.vx, o.vz), d = Math.hypot(dx, dz) || 0.01;
      if (d > o.r + 0.45 + v * 0.2) continue;
      const ux = v > 0.4 ? o.vx / v : 0, uz = v > 0.4 ? o.vz / v : 0, side = ux * dz - uz * dx < 0 ? -1 : 1;
      mx += dx / d - uz * side * 1.5;
      mz += dz / d + ux * side * 1.5;
      pace = Math.max(pace, 1.2 + v * 0.42);
      quick ||= v > 4.5 && d < o.r + 0.6 + v * 0.12;
    }
    const l = Math.hypot(mx, mz);
    if (!pace || l < 0.01) return false;
    b.pecks = b.wait = 0;
    b.to = b;
    if (!quick && this.step(b, mx / l, mz / l, pace, dt)) return true;
    // (and one in a corner flies over his head)
    const a = Math.atan2(mz, mx);
    for (const turn of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.1]) {
      const far = rnd(1.6, 2.5), x = Math.cos(a + turn) * far, z = Math.sin(a + turn) * far;
      if (!this.open(b.x + x, b.z + z, 0.5)) continue;
      b.hop = b.hopTime = rnd(0.5, 0.65);
      b.vx = x / b.hopTime;
      b.vz = z / b.hopTime;
      b.wings = true;
      this.g.audio.flutter(dist(b.x, b.z, this.g.camX, this.g.camZ), 0.3);
      return true;
    }
    return true;
  }

  private hopping(b: Bird, dt: number) {
    b.hop -= dt;
    b.beat += dt * BEAT * 1.5;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.a += angleDiff(b.a, Math.atan2(b.vz, b.vx)) * Math.min(1, 14 * dt);
    const k = 1 - Math.max(0, b.hop) / b.hopTime;
    b.y = this.level(b) + 2.8 * k * (1 - k);
    b.tip = 0.3;
    if (b.hop <= 0) this.land(b);
  }

  private land(b: Bird) {
    b.wings = b.sails = false;
    b.y = this.level(b);
    b.to = b;
    b.pecks = b.hop = 0;
    b.wait = rnd(0.2, 1.4);
  }

  /** that far that way, or along whatever is in the way. False: there is no way at all */
  private step(b: Bird, mx: number, mz: number, pace: number, dt: number): boolean {
    for (const turn of [0, 0.8, -0.8, 1.5, -1.5]) {
      const c = Math.cos(turn), s = Math.sin(turn), ux = mx * c - mz * s, uz = mx * s + mz * c, x = b.x + ux * pace * dt, z = b.z + uz * pace * dt;
      if (!this.open(x, z)) continue;
      b.x = x;
      b.z = z;
      b.y = this.level(b);
      b.a += angleDiff(b.a, Math.atan2(uz, ux)) * Math.min(1, 12 * dt);
      // it nods as it walks
      b.beat += pace * dt * 9;
      b.tip = Math.sin(b.beat * 2) * 0.09;
      return true;
    }
    return false;
  }

  /** left in peace: a few steps, a few crumbs, a look around */
  private graze(f: Flock, b: Bird, dt: number) {
    b.wait -= dt;
    const d = dist(b.x, b.z, b.to.x, b.to.z);
    if (d > 0.08 && b.wait > 0 && this.step(b, (b.to.x - b.x) / d, (b.to.z - b.z) / d, b.pace, dt)) return;
    if (b.pecks > 0) {
      b.pecks -= dt;
      const k = ((b.pecks / 0.42) % 1) / 0.75;
      b.tip = k < 1 ? -0.95 * Math.sin(k * Math.PI) : 0;
      return;
    }
    b.tip = 0;
    // (got there: first the crumb)
    if (b.to !== b) {
      b.to = b;
      b.pecks = 0.42 * Math.floor(rnd(1, 4.9));
      b.wait = rnd(0.2, 1.6);
      return;
    }
    if (b.wait > 0) return;
    b.wait = rnd(0.4, 1.8);
    if (rnd(0, 1) < 0.25) b.pecks = 0.42 * Math.floor(rnd(1, 3.9));
    else {
      const a = b.a + rnd(-1.9, 1.9), far = rnd(0.5, 2.2), x = b.x + Math.cos(a) * far, z = b.z + Math.sin(a) * far;
      // (back among the others when it has strayed)
      const to = dist(x, z, f.x, f.z) < SPREAD ? { x, z } : { x: lerp(b.x, f.x, 0.4), z: lerp(b.z, f.z, 0.4) };
      if (!this.free(to.x, to.z) || f.birds.some((o) => o !== b && dist(o.x, o.z, to.x, to.z) < 0.6)) return;
      b.to = to;
      b.pace = rnd(0.5, 1);
      b.wait = far / b.pace + 1;
    }
  }

  // ---------- up and away ----------

  /** is anybody after them? People just walking about are not, or no flock would ever sit */
  private watch(f: Flock) {
    const g = this.g, p = g.player, w = f.air;
    if (w && (w.away || w.t < w.time * 0.5)) return;
    // (those in the air look where they are going to come down)
    const at = (b: Bird) => (w ? b.to : b), mid = w ? w.to : f;
    const near = (x: number, z: number, r: number) => dist(x, z, mid.x, mid.z) < r + 12 && f.birds.some((b) => dist(at(b).x, at(b).z, x, z) < r);
    const swings = g.arms.pose() <= -3;
    if (!g.attracting && !p.vehicle && near(p.x, p.z, p.speed > RUNS ? 4.2 : swings ? 3 : w ? 2 : 0)) return this.startle(f, p.x, p.z);
    for (const v of g.vehicles) {
      const s = v.speed;
      if (s < DRIVES) {
        if (w && near(v.x, v.z, v.spec.len / 2 + 0.5)) return this.startle(f, v.x, v.z);
        continue;
      }
      if (dist(v.x, v.z, mid.x, mid.z) > 20 + s * 0.4) continue;
      const ux = v.vx / s, uz = v.vz / s, ahead = v.spec.len / 2 + 2 + s * 0.28, wide = v.spec.wid / 2 + 1.8;
      const meets = (b: Bird) => {
        const dx = at(b).x - v.x, dz = at(b).z - v.z, on = dx * ux + dz * uz;
        return on > -3 && on < ahead && Math.abs(dx * uz - dz * ux) < wide;
      };
      if (f.birds.some(meets)) return this.startle(f, v.x, v.z);
    }
    for (const c of g.rail.cars) if (c.speed > DRIVES && near(c.x, c.z, 11)) return this.startle(f, c.x, c.z);
  }

  /** something frightens them from that side */
  private startle(f: Flock, x: number, z: number) {
    // (on their way up they know already)
    if (f.air && (f.air.away || f.air.t < f.air.time * 0.5)) return;
    this.lift(f, x, z, this.landing(f, x, z));
  }

  /** which way they go: away from there, and those in the air rather straight on */
  private heading(f: Flock, x: number, z: number) {
    return f.air && Math.hypot(f.vx, f.vz) > 1 ? Math.atan2(f.vz, f.vx) : Math.atan2(f.z - z, f.x - x);
  }

  /**
   * Where they come down again: some way off and not far from home, out of reach of the hero and of what has frightened them.
   * Of several such places it is one that they can reach round the houses and not through them, and if possible on the display.
   */
  private landing(f: Flock, x: number, z: number): Plan | null {
    const g = this.g, p = g.player, a = this.heading(f, x, z);
    const roofs = this.roofs.filter((r) => r.x1 > f.x - 45 && r.x0 < f.x + 45 && r.z1 > f.z - 45 && r.z0 < f.z + 45);
    const trouble = (round: Round) => {
      let n = 0;
      for (let k = 0.15; k < 1; k += 0.07) {
        const q = this.wheel(round, k);
        n += roofs.some((r) => q.x > r.x0 - 2.5 && q.x < r.x1 + 2.5 && q.z > r.z0 - 2.5 && q.z < r.z1 + 2.5) ? 1 : g.city.col.solid(q.x, q.z, 1) ? 0.3 : g.visible(q.x, q.z, -3) ? 0 : 0.15;
      }
      return n;
    };
    let best: Plan | null = null, least = Infinity;
    for (let i = 0; i < 28 && least > 0.5; i++) {
      // first the way they are going, then anywhere round their home
      const near = i < 16, t = near ? a + rnd(-1, 1) * (0.5 + i * 0.16) : rnd(0, TAU), d = near ? rnd(9, 18) : rnd(0, ROAM), from = near ? f : f.home;
      const to = { x: from.x + Math.cos(t) * d, z: from.z + Math.sin(t) * d };
      if (dist(to.x, to.z, f.home.x, f.home.z) > ROAM || dist(to.x, to.z, p.x, p.z) < 10 || dist(to.x, to.z, x, z) < 10) continue;
      if (this.flocks.some((o) => o !== f && dist(o.air?.to.x ?? o.x, o.air?.to.z ?? o.z, to.x, to.z) < 10)) continue;
      // (right by a road the first tram would send them up again)
      if (i < 24 && [0, 1, 2, 3, 4, 5, 6, 7].some((n) => this.surf(to.x + Math.cos((n / 8) * TAU) * 8, to.z + Math.sin((n / 8) * TAU) * 8) === Surf.Road)) continue;
      const spots = this.room(to.x, to.z, f.birds.length);
      if (!spots) continue;
      // (in the air they can only carry on)
      const way = a + (f.air ? 0 : rnd(-0.8, 0.8)), wide = rnd(5.5, 7.5);
      for (const side of rnd(0, 1) < 0.5 ? [1, -1] : [-1, 1]) {
        const plan = { to, spots, ux: Math.cos(way), uz: Math.sin(way), side, wide }, n = trouble({ ...plan, from: f }) + i * 0.01;
        if (n >= least) continue;
        least = n;
        best = plan;
      }
    }
    return best;
  }

  /** the middle of the flock on its round, k from 0 to 1 */
  private wheel({ from, to, ux, uz, side, wide }: Round, k: number): Spot {
    const p = smoothstep(0, 1, k), turn = TAU * p, on = Math.sin(turn) * wide, off = (1 - Math.cos(turn)) * wide * side;
    return { x: lerp(from.x, to.x, p) + ux * on - uz * off, z: lerp(from.z, to.z, p) + uz * on + ux * off };
  }

  /** off they go, the nearest first and the others after them; with nowhere to come down they are gone for good */
  private lift(f: Flock, x: number, z: number, plan: Plan | null) {
    const g = this.g, a = this.heading(f, x, z), again = !!f.air, ux = plan?.ux ?? Math.cos(a), uz = plan?.uz ?? Math.sin(a);
    const least = Math.min(...f.birds.map((b) => dist(b.x, b.z, x, z)));
    f.air = {
      t: 0, time: !plan ? 7.5 : again ? rnd(4, 4.6) : rnd(5, 5.8), from: { x: f.x, z: f.z }, to: plan?.to ?? { x: f.x + ux * 75, z: f.z + uz * 75 },
      ux, uz, side: plan?.side ?? 1, wide: plan?.wide ?? 0, high: plan ? rnd(4.8, 6.2) : 15, again, away: !plan, aims: null,
    };
    f.birds.forEach((b, i) => {
      const d = dist(b.x, b.z, x, z) || 1, t = rnd(0, TAU), far = Math.sqrt(rnd(0, 1)) * 2.6, out = rnd(1, 3);
      // (and one in eight has been asleep: that is the one a car gets)
      b.wait = b.wings ? 0 : Math.min(0.85, Math.min(0.55, (d - least) / 16) + (rnd(0, 1) < 0.12 ? rnd(0.2, 0.5) : rnd(0, 0.12)));
      b.from = { x: b.x, y: b.y, z: b.z };
      b.place = { x: Math.cos(t) * far, y: rnd(-0.9, 1.1), z: Math.sin(t) * far };
      b.burst = b.wings ? { x: b.vx, z: b.vz } : again ? { x: 0, z: 0 } : { x: ((b.x - x) / d) * out + rnd(-1, 1), z: ((b.z - z) / d) * out + rnd(-1, 1) };
      b.late = rnd(0, 0.5);
      b.to = plan?.spots[i] ?? { x: f.air!.to.x + b.place.x, z: f.air!.to.z + b.place.z };
      b.hop = b.load = b.pecks = 0;
    });
    if (!again) {
      g.audio.flutter(dist(f.x, f.z, g.camX, g.camZ));
      for (let i = 0; i < 4; i++) this.feather(pick(f.birds), 0.5, rnd(-1, 1), rnd(-1, 1));
    }
    // now and then one of them has to
    for (let i = 0; i < 2; i++) if (rnd(0, 1) < 0.12) pick(f.birds).load = rnd(1, 3.2);
    // and the first one cannot stand him
    const [b] = f.birds, p = g.player;
    if (!plan || g.attracting || p.vehicle || g.time - this.hitAt < 30 || dist(f.x, f.z, p.x, p.z) > 22 || rnd(0, 1) > 0.33) return;
    f.air.aims = b;
    b.load = OVER * (f.air.time + b.late - b.wait);
  }

  private fly(f: Flock, w: Flight, dt: number) {
    const g = this.g, p = g.player, was = { x: f.x, z: f.z };
    w.t += dt;
    Object.assign(f, this.wheel(w, clamp(w.t / w.time, 0, 1)));
    f.vx = (f.x - was.x) / dt;
    f.vz = (f.z - was.z) / dt;
    let down = 0;
    for (const b of f.birds) {
      const t = w.t - b.wait, k = t / (w.time + b.late - b.wait);
      if (t <= 0) {
        b.tip = 0.12;
        // (nobody sleeps through a pair of boots)
        if (!p.vehicle && dist(b.x, b.z, p.x, p.z) < 1.3) b.wait = w.t;
        continue;
      }
      if (k >= 1) {
        if (b.wings) {
          b.x = b.to.x;
          b.z = b.to.z;
          this.land(b);
        }
        down++;
        continue;
      }
      b.wings = true;
      b.beat += dt * BEAT * (t < 1 ? 1.35 : 1);
      // out of the crowd first, then to its place among the others, then to its own spot on the ground
      const q = this.wheel(w, k), join = smoothstep(0, 0.35, k), home = smoothstep(0.5, 1, k);
      const out = w.again ? t * (1 - smoothstep(0, 1.3, t)) : smoothstep(0, 0.13, k) * (1 - smoothstep(0.13, 0.5, k));
      const sway = Math.sin(w.t * 1.9 + b.place.x * 3) * 0.45 * join * (1 - home), hunt = b === w.aims ? smoothstep(OVER - 0.27, OVER, k) * (1 - smoothstep(OVER, OVER + 0.3, k)) : 0;
      const x = lerp(q.x + lerp(lerp(b.from.x - w.from.x, b.place.x + sway, join), b.to.x - w.to.x, home) + b.burst.x * out, p.x, hunt);
      const z = lerp(q.z + lerp(lerp(b.from.z - w.from.z, b.place.z + sway, join), b.to.z - w.to.z, home) + b.burst.z * out, p.z, hunt);
      const y = lerp(lerp(b.from.y, w.high + b.place.y, smoothstep(0, 1.15, t)), w.away ? w.high : this.level(b.to), w.away ? 0 : smoothstep(0.55, 1, k));
      b.vx = (x - b.x) / dt;
      b.vz = (z - b.z) / dt;
      const v = Math.hypot(b.vx, b.vz);
      if (v > 0.5) b.a += angleDiff(b.a, Math.atan2(b.vz, b.vx)) * Math.min(1, 10 * dt);
      // nose up to climb and once more to brake over the ground
      const nose = k > 0.86 ? 0.5 : clamp(Math.atan2((y - b.y) / dt, v + 2) * 0.8, -0.3, 0.7);
      b.tip += (nose - b.tip) * Math.min(1, 9 * dt);
      b.sails = k > 0.5 && k < 0.86 && Math.sin(b.beat * 0.45 + b.place.z * 5) > 0.1;
      b.x = x;
      b.y = y;
      b.z = z;
      // (meant for him it comes down where he will be by then: whoever turns aside now is lucky)
      if (b.load > 0 && (b.load -= dt) <= 0) this.plop(b, hunt ? p.x + p.vx * fallTime(y) : x + b.vx * 0.1, hunt ? p.z + p.vz * fallTime(y) : z + b.vz * 0.1);
    }
    if (down < f.birds.length) return;
    f.air = null;
    if (w.away) f.birds = [];
  }

  // ---------- what is left of it ----------

  private feather(b: Bird, y: number, vx: number, vz: number, size = 1) {
    const k = rnd(0.55, 1.1), [r, g, l] = b.coat;
    this.g.fx.add({ x: b.x + rnd(-0.2, 0.2), y: b.y + y, z: b.z + rnd(-0.2, 0.2), vx, vy: rnd(0.6, 2.8), vz, life: rnd(1.4, 3), size: size * rnd(0.05, 0.1), r: 0.72 * r * k, g: 0.77 * g * k, b: 0.84 * l * k, a: 1, kind: PK.Bit, gravity: 2, drag: 2.2 });
  }

  /** whoever was not quick enough: a cloud of feathers, and that is all that ever comes of it */
  private runOver(f: Flock) {
    const g = this.g;
    for (const v of g.vehicles) {
      if (v.speed < 4 || dist(v.x, v.z, f.x, f.z) > 25) continue;
      f.birds = f.birds.filter((b) => {
        if (b.y > 1.2 || Math.abs(b.x - v.x) > 6 || Math.abs(b.z - v.z) > 6 || v.distanceTo(b.x, b.z) > 0.15) return true;
        for (let i = 0; i < 30; i++) this.feather(b, rnd(0.3, 1.3), v.vx * rnd(0, 0.5) + rnd(-4, 4), v.vz * rnd(0, 0.5) + rnd(-4, 4), 1.7);
        for (let i = 0; i < 2; i++) g.fx.smoke(b.x, 0.7, b.z, 0.85, 0.5, 0.7, 0.3);
        g.audio.poof(dist(b.x, b.z, g.camX, g.camZ));
        return false;
      });
    }
  }

  /** it lets go of something that comes down there */
  private plop(b: Bird, x: number, z: number) {
    const t = fallTime(b.y);
    this.g.fx.add({ x: b.x, y: b.y, z: b.z, vx: (x - b.x) / t, vz: (z - b.z) / t, life: t * 1.6, size: 0.1, r: 1, g: 1, b: 0.94, a: 1, kind: PK.Bit, gravity: FALL });
    this.drops.push({ x, z, t });
  }

  private drip(dt: number) {
    const g = this.g, p = g.player;
    this.drops = this.drops.filter((q) => {
      if ((q.t -= dt) > 0) return true;
      if (!g.vehicles.some((v) => v.distanceTo(q.x, q.z) < 0.1)) g.renderer.addSplat(q.x, q.z, rnd(0.3, 0.45), [0.95, 0.95, 0.9], 0.95);
      if (g.attracting || g.over || p.vehicle || dist(q.x, q.z, p.x, p.z) > 0.7) return false;
      this.hitAt = g.time;
      g.fx.bits(p.x, 2.1, p.z, 7, 0.95, 0.95, 0.9, 1.6);
      g.audio.splat(0);
      g.message(g.street.next(PLOP), 'bad');
      return false;
    });
  }

  /** whoever stands about nearby hears them mutter */
  private murmur(dt: number) {
    const g = this.g, p = g.player;
    if (g.attracting || p.vehicle || p.speed > 1 || (this.mutter -= dt) > 0) return;
    const d = Math.min(...this.flocks.filter((f) => !f.air).map((f) => dist(f.x, f.z, p.x, p.z)));
    if (d > 13) return;
    this.mutter = rnd(2.2, 6);
    g.audio.coo(d);
  }

  // ---------- drawing ----------

  draw(inst: Instances, put: (it: Instanced, ...f: number[]) => void) {
    const g = this.g;
    for (const it of Object.values(inst.pigeon)) it.n = 0;
    for (const f of this.flocks) {
      if (dist(f.x, f.z, g.camX, g.camZ) > SIGHT + 10) continue;
      for (const b of f.birds) {
        const pose: PigeonPose = !b.wings ? 'sit' : b.sails || Math.floor(b.beat) % 2 ? 'down' : 'up';
        // x y z angle, colour, damage, and then as for something held in a hand: tipped by so much
        put(inst.pigeon[pose], b.x, b.wings ? b.y + 0.25 : b.y, b.z, b.a, ...b.coat, 0, -1, b.tip, 0, 0);
      }
    }
  }
}
