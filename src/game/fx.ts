/** particles, flashes, speech bubbles and floating numbers */
import type { Batch } from '../gfx/renderer.ts';
import { dist } from '../core/math.ts';
import { rnd } from '../core/rng.ts';

export const enum PK {
  Smoke = 0,
  Glow = 1,
  Rain = 2,
  Bit = 3,
}

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number;
  size: number; grow: number;
  r: number; g: number; b: number; a: number;
  kind: PK;
  gravity: number;
  drag: number;
}

export interface Flash { x: number; z: number; r: number; c: [number, number, number]; i: number; life: number; max: number }
/** spoken: somebody says it. Money and knocks only float over their spot */
export interface Bubble { id: number; text: string; follow: () => { x: number; y: number; z: number } | null; life: number; kind: 'say' | 'money' | 'bad'; spoken: boolean }

const MAX = 1400;

export class Fx {
  private list: Particle[] = [];
  flashes: Flash[] = [];
  bubbles: Bubble[] = [];
  shake = 0;
  private bubbleId = 0;

  clear() {
    this.list = [];
    this.flashes = [];
    this.bubbles = [];
    this.shake = 0;
  }

  add(p: Partial<Particle> & { x: number; y: number; z: number }) {
    if (this.list.length >= MAX) this.list.shift();
    const life = p.life ?? 1;
    this.list.push({
      vx: 0, vy: 0, vz: 0, size: 0.5, grow: 0, r: 1, g: 1, b: 1, a: 1, kind: PK.Smoke, gravity: 0, drag: 0,
      ...p, life, max: life,
    } as Particle);
  }

  smoke(x: number, y: number, z: number, shade: number, size = 0.6, life = 1.6, alpha = 0.5) {
    this.add({ x, y, z, vx: rnd(-0.4, 0.4) + 0.5, vy: rnd(0.8, 1.8), vz: rnd(-0.4, 0.4), life: rnd(life * 0.7, life), size, grow: size * 1.6, r: shade, g: shade, b: shade * 1.04, a: alpha, drag: 0.4 });
  }
  dust(x: number, z: number, r: number, g: number, b: number) {
    this.add({ x: x + rnd(-0.3, 0.3), y: 0.3, z: z + rnd(-0.3, 0.3), vx: rnd(-1, 1), vy: rnd(0.4, 1.2), vz: rnd(-1, 1), life: rnd(0.4, 0.9), size: 0.35, grow: 1.4, r, g, b, a: 0.45, drag: 1.5 });
  }
  fire(x: number, y: number, z: number, size = 0.7) {
    this.add({ x: x + rnd(-0.4, 0.4), y, z: z + rnd(-0.4, 0.4), vy: rnd(1.5, 3), vx: rnd(-0.3, 0.3), vz: rnd(-0.3, 0.3), life: rnd(0.25, 0.55), size: size * rnd(0.7, 1.2), grow: -0.6, r: 2.2, g: rnd(0.6, 1.2), b: 0.15, a: 0.9, kind: PK.Glow });
  }
  sparks(x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++)
      this.add({ x, y, z, vx: rnd(-7, 7), vy: rnd(1, 6), vz: rnd(-7, 7), life: rnd(0.15, 0.5), size: rnd(0.07, 0.16), r: 3, g: 2, b: 0.6, a: 1, kind: PK.Glow, gravity: 16, drag: 1 });
  }
  bits(x: number, y: number, z: number, n: number, r: number, g: number, b: number, speed = 5) {
    for (let i = 0; i < n; i++)
      this.add({ x, y, z, vx: rnd(-speed, speed), vy: rnd(1, speed), vz: rnd(-speed, speed), life: rnd(0.4, 1.1), size: rnd(0.07, 0.2), r, g, b, a: 1, kind: PK.Bit, gravity: 14, drag: 0.6 });
  }
  water(x: number, y: number, z: number) {
    const a = rnd(0, Math.PI * 2), s = rnd(0.8, 2.2);
    this.add({ x, y, z, vx: Math.cos(a) * s, vy: rnd(2.5, 4.2), vz: Math.sin(a) * s, life: rnd(0.7, 1), size: rnd(0.08, 0.16), r: 0.8, g: 0.92, b: 1, a: 0.8, gravity: 9 });
  }
  flash(x: number, z: number, r: number, c: [number, number, number], i: number, life: number) {
    this.flashes.push({ x, z, r, c, i, life, max: life });
  }
  explosion(x: number, z: number) {
    for (let i = 0; i < 46; i++)
      this.add({ x: x + rnd(-1, 1), y: rnd(0.5, 2), z: z + rnd(-1, 1), vx: rnd(-6, 6), vy: rnd(1, 8), vz: rnd(-6, 6), life: rnd(0.3, 0.9), size: rnd(0.8, 2.1), grow: 1.2, r: 2.6, g: rnd(0.7, 1.4), b: 0.2, a: 0.95, kind: PK.Glow, drag: 2.5 });
    for (let i = 0; i < 26; i++) this.smoke(x + rnd(-2, 2), rnd(0.5, 3), z + rnd(-2, 2), rnd(0.08, 0.22), 1.4, 3.4, 0.7);
    this.sparks(x, 1, z, 30);
    this.bits(x, 1, z, 24, 0.16, 0.16, 0.18, 11);
    this.flash(x, z, 30, [1, 0.6, 0.25], 3.2, 0.7);
  }

  /** words over a spot in town; spoken ones take the place of whatever the same mouth was still saying */
  say(text: string, follow: Bubble['follow'], life = 2.2, kind: Bubble['kind'] = 'say', spoken = false) {
    const at = spoken ? follow() : null;
    if (at) this.hush(at);
    this.bubbles.push({ id: ++this.bubbleId, text, follow, life, kind, spoken });
  }
  /** whoever talks on this spot stops. No two people stand on one, so that is what a speaker is known by */
  hush(at: { x: number; z: number }) {
    this.bubbles = this.bubbles.filter((b) => {
      const was = b.spoken ? b.follow() : null;
      return !was || dist(was.x, was.z, at.x, at.z) > 0.1;
    });
  }
  money(x: number, z: number, amount: number) {
    let y = 2.5;
    this.say(`${amount > 0 ? '+' : ''}${amount.toLocaleString('cs-CZ')} Kč`, () => ({ x, y: (y += 0.03), z }), 1.6, amount > 0 ? 'money' : 'bad');
  }

  update(dt: number) {
    let n = 0;
    for (const p of this.list) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d;
      p.vz *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.02) {
        p.y = 0.02;
        p.vy = 0;
        p.vx *= 0.8;
        p.vz *= 0.8;
      }
      p.size = Math.max(0.01, p.size + p.grow * dt);
      this.list[n++] = p;
    }
    this.list.length = n;
    this.flashes = this.flashes.filter((f) => (f.life -= dt) > 0);
    this.bubbles = this.bubbles.filter((b) => (b.life -= dt) > 0);
    this.shake = Math.max(0, this.shake - dt * 2.4);
  }

  write(batch: Batch) {
    for (const p of this.list) {
      const t = p.life / p.max;
      const fade = p.kind === PK.Smoke ? Math.min(1, t * 1.8) * Math.min(1, (1 - t) * 8 + 0.3) : Math.min(1, t * 2.5);
      batch.push(p.x, p.y, p.z, p.size, p.r, p.g, p.b, p.a * fade, p.kind, 0, 0, 0);
    }
  }
}
