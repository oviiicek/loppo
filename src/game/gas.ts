/** what a kebab does to a man, and to whoever is chasing him */
import { dist } from '../core/math.ts';
import { rnd } from '../core/rng.ts';
import { COP_FART, FART_SAY, NEWS_FART } from './dialogue.ts';
import { voiceOf } from './peds.ts';
import { ALARM, mouth, YOU } from './street.ts';
import type { Game } from './game.ts';

export const MAX_GAS = 6;
/** how long a cloud hangs about */
const LASTS = 5;

interface Cloud { x: number; z: number; t: number; hit: Set<object> }

export class Gas {
  charges = 0;
  clouds: Cloud[] = [];
  private wait = 0;
  private reported = false;
  private g: Game;

  constructor(g: Game) {
    this.g = g;
  }

  reset() {
    this.charges = 0;
    this.clouds = [];
    this.wait = 0;
    this.reported = false;
  }

  eat() {
    this.charges = Math.min(MAX_GAS, this.charges + 3);
  }

  release() {
    const g = this.g;
    const p = g.player;
    if (this.charges <= 0 || this.wait > 0 || p.down > 0 || g.over) return;
    this.charges--;
    this.wait = 1;
    const v = p.vehicle;
    const back = v ? v.spec.len / 2 + 0.6 : 0.7;
    this.clouds.push({ x: p.x - Math.cos(p.a) * back, z: p.z - Math.sin(p.a) * back, t: LASTS, hit: new Set() });
    p.relief = 0.7;
    g.audio.fart();
    g.pigeons.scare(p.x, p.z, 16);
    if (!g.moles.smoke(p.x, p.z)) g.tonda(g.street.fresh(FART_SAY), ALARM);
    // the first one with the police about makes the news
    if (!this.reported && g.wanted.stars > 0) {
      this.reported = true;
      g.news(NEWS_FART, 6);
    }
  }

  update(dt: number) {
    this.wait -= dt;
    let n = 0;
    for (const c of this.clouds) {
      c.t -= dt;
      if (c.t <= 0) continue;
      this.clouds[n++] = c;
      // it spreads in under a second
      const r = Math.min(5.5, 1.5 + (LASTS - c.t) * 6);
      this.puffs(c, r, dt);
      this.stun(c, r);
    }
    this.clouds.length = n;
  }

  private puffs(c: Cloud, r: number, dt: number) {
    const many = dt * (c.t > 1 ? 34 : 12);
    for (let i = Math.random(); i < many; i++) {
      const a = rnd(0, Math.PI * 2), d = Math.sqrt(Math.random()) * r;
      this.g.fx.add({ x: c.x + Math.cos(a) * d, y: rnd(0.3, 1.7), z: c.z + Math.sin(a) * d, vx: rnd(-0.3, 0.3), vy: rnd(0.1, 0.5), vz: rnd(-0.3, 0.3), life: rnd(0.9, 1.7), size: rnd(0.55, 1), grow: 0.9, r: rnd(0.4, 0.55), g: rnd(0.6, 0.74), b: 0.1, a: 0.5, drag: 0.5 });
    }
  }

  /** officers keel over, everybody else runs, patrol cars lose their way */
  private stun(c: Cloud, r: number) {
    const g = this.g;
    for (const o of g.peds.list) {
      if (c.hit.has(o) || o.state === 'down' || o.state === 'dead' || dist(o.x, o.z, c.x, c.z) > r) continue;
      c.hit.add(o);
      if (!o.cop) {
        g.peds.scare(o, c.x, c.z, 5);
        continue;
      }
      if (g.wanted.stars === 0) g.wanted.crime(25, o.x, o.z, true);
      o.state = 'down';
      o.timer = rnd(4.5, 6);
      o.kx = o.kz = 0;
      o.aim = 0;
      o.grab = 0;
      g.bark(voiceOf(o), g.street.fresh(COP_FART), mouth(o), { prio: YOU, bad: true });
    }
    for (const v of g.vehicles) {
      if (v.driver !== 'cop' || v.wreck || v.distanceTo(c.x, c.z) > r + 1) continue;
      v.blind = Math.max(v.blind, 3);
      if (c.hit.has(v)) continue;
      c.hit.add(v);
      g.bark(v.id % 2 ? 'cop' : 'cop2', g.street.fresh(COP_FART), () => (v.dead ? null : { x: v.x, y: 3.2, z: v.z }), { prio: ALARM, bad: true, fx: 'mega' });
    }
  }
}
