/** grown-ups on the sidewalks, plus police officers on foot */
import { angleDiff, clamp, dist } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import type { Walk } from '../world/city.ts';
import { AIMED, ANGRY, CHAT_F, CHAT_M, COP_DOWN, COP_HIT, COP_SHOUTS, GUNFIRE, HIT, HONKED, LASTWORDS, SCARED, SHOT, CARPED, type Pair } from './dialogue.ts';
import type { Game } from './game.ts';
import type { Vehicle } from './vehicle.ts';

export type Gender = 'm' | 'f';
export type HurtHow = 'shot' | 'melee' | 'carp' | 'blast' | 'fire';

export interface Ped {
  x: number;
  z: number;
  a: number;
  state: 'walk' | 'idle' | 'flee' | 'down' | 'dead' | 'hands' | 'talk' | 'attack';
  walk: Walk | null;
  idx: number;
  dir: 1 | -1;
  pace: number;
  timer: number;
  /** what to run away from */
  fx: number;
  fz: number;
  kx: number;
  kz: number;
  phase: number;
  swing: number;
  shirt: [number, number, number];
  trousers: [number, number, number];
  hair: [number, number, number];
  cop: boolean;
  /** an officer on an ordinary walk, not one sent after somebody */
  beat?: boolean;
  grab: number;
  painted: number;
  gone: boolean;
  gender: Gender;
  name: string;
  bio: string;
  hp: number;
  maxHp: number;
  /** this person's voice is a touch higher or lower than the next one's */
  rate: number;
  /** seconds until they may say something again */
  quiet: number;
  /** shooting stance or punch timers */
  aim: number;
  cooldown: number;
}

const c = (h: number): [number, number, number] => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const SHIRTS = [0xd8362c, 0x2f6fd0, 0xf2f0e8, 0x2f9a5a, 0xf0a020, 0x7a2f6a, 0x1f8f95, 0x444a55, 0xe86a9a, 0x8a5a36, 0xf5d020, 0x6a7ac8].map(c);
const TROUSERS = [0x2b3a55, 0x3a3a40, 0x5a4a38, 0x1d1d22, 0x6a7280, 0x35465f, 0x7a6a50].map(c);
const HAIR = [0x2a1c12, 0x5a3a1e, 0xb08040, 0xd8d8d8, 0x151515, 0x8a3a1a, 0xe0c070, 0x777777].map(c);

const MEN = ['Pan Vomáčka', 'Strýc Pepa', 'Pan Kadlec', 'Důchodce Ferda', 'Pan Šourek', 'Mirek z přízemí', 'Pan Hrnčíř', 'Kuřák Vašek', 'Pan Zelenka', 'Rybář Luboš', 'Pan Ťukal', 'Soused Bedřich', 'Pan Mrázek', 'Jarda Trubka'];
const WOMEN = ['Paní Jarmila', 'Paní Hrubešová', 'Tetka Božena', 'Paní Vlasta', 'Dáša z trafiky', 'Paní Kolářová', 'Zdena z paneláku', 'Paní Květa', 'Babča Maruška', 'Paní Pospíšilová', 'Sousedka Hanka', 'Paní Vrbová'];
const BIOS = [
  'tři exekuce, jeden papoušek', 'sbírá víčka od jogurtů', 'čeká na zelenou od roku 2009', 'alergie na pondělky', 'mistr okresu v mariáši',
  'má kapra ve vaně', 'dluží Frantovi osm piv', 'volá do rádia čtyřikrát denně', 'u moře nikdy nebyl, jen na Lipně', 'plete ponožky celému paneláku',
  'staví chatu od roku 1987', 'věří horoskopům i jízdním řádům', 'vlastní půlku garáže', 'jí rohlíky jen ve slevě', 'trpaslíky nepočítá, ale ví o nich',
];
const COPS = ['Strážmistr Bouček', 'Strážník Kulhánek', 'Nadstrážmistr Šebek', 'Strážmistr Vonásek'];

export class Peds {
  list: Ped[] = [];
  private g: Game;
  private timer = 0;
  private chatter = 6;
  private panic = 0;
  max = 46;

  constructor(g: Game) {
    this.g = g;
  }

  reset() {
    this.list = [];
    this.panic = 0;
  }

  make(x: number, z: number, cop = false, gender: Gender = cop || Math.random() < 0.5 ? 'm' : 'f'): Ped {
    const p: Ped = {
      x, z, a: Math.random() * 6.28, state: 'walk', walk: null, idx: 0, dir: 1, pace: rnd(1.1, 1.9), timer: 0,
      fx: x, fz: z, kx: 0, kz: 0, phase: Math.random() * 6.28, swing: 0, cop, grab: 0, painted: 0, gone: false,
      shirt: cop ? c(0x1c2c5e) : pick(SHIRTS), trousers: cop ? c(0x141a30) : pick(TROUSERS), hair: cop ? c(0x0f1a3c) : pick(HAIR),
      gender, name: cop ? pick(COPS) : pick(gender === 'm' ? MEN : WOMEN),
      bio: cop ? 'padla mu za deset minut' : `${Math.floor(rnd(28, 89))} let · ${pick(BIOS)}`,
      hp: cop ? 110 : 60, maxHp: cop ? 110 : 60, rate: cop ? 1 : rnd(0.95, 1.06), quiet: 0, aim: 0, cooldown: 0,
    };
    // the bios are written for men; a few words need bending
    if (gender === 'f') p.bio = p.bio.replace('nebyl', 'nebyla');
    this.list.push(p);
    return p;
  }

  private spawn(initial: boolean) {
    const g = this.g;
    const pl = g.player;
    for (let t = 0; t < 6; t++) {
      const w = pick(g.city.walks);
      const i = Math.floor(Math.random() * w.pts.length);
      const a = w.pts[i], b = w.pts[(i + 1) % w.pts.length];
      const k = Math.random();
      const x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k;
      const d = dist(x, z, pl.x, pl.z);
      if (d < (initial ? 8 : 40) || d > 105) continue;
      if (!initial && g.visible(x, z, 2)) continue;
      const beat = Math.random() < 0.05 && this.list.filter((o) => o.beat).length < 2;
      const p = this.make(x, z, beat);
      p.beat = beat;
      p.walk = w;
      p.dir = Math.random() < 0.5 ? 1 : -1;
      p.idx = p.dir === 1 ? (i + 1) % w.pts.length : i;
      if (Math.random() < 0.08) {
        p.state = 'idle';
        p.timer = rnd(4, 14);
      }
      return;
    }
  }

  prewarm() {
    for (let i = 0; i < 260 && this.list.length < this.max; i++) this.spawn(true);
  }

  /** send someone running away from a point */
  scare(p: Ped, x: number, z: number, t = 4) {
    if (p.state === 'down' || p.state === 'dead' || p.cop) return;
    p.state = 'flee';
    p.fx = x;
    p.fz = z;
    p.timer = t;
  }

  knock(p: Ped, vx: number, vz: number) {
    if (p.state === 'dead') return;
    p.state = 'down';
    p.timer = rnd(2.8, 4.5);
    p.kx = vx * 0.5;
    p.kz = vz * 0.5;
    p.a = Math.atan2(vz, vx);
    this.g.fx.bits(p.x, 1, p.z, 7, 1, 0.85, 0.2, 3);
    if (!p.cop && Math.random() < 0.75) this.speak(p, HIT);
    this.g.stats.knocked++;
  }

  /**
   * a weapon did some damage; (vx, vz) is the shove.
   * Says what happened so the caller can tell the police.
   */
  damage(p: Ped, amount: number, vx: number, vz: number, how: HurtHow): 'dead' | 'hurt' | 'none' {
    if (p.state === 'dead') return 'none';
    p.hp -= amount;
    const hard = how === 'blast' || Math.hypot(vx, vz) > 4;
    if (how !== 'fire') this.g.fx.bits(p.x, 1.2, p.z, 5, 1, 0.9, 0.35, 3);
    if (p.hp <= 0) {
      this.die(p, vx, vz);
      return 'dead';
    }
    if (hard || (how !== 'shot' && how !== 'fire')) {
      p.state = 'down';
      p.timer = rnd(2.2, 3.4);
      p.kx = vx * 0.5;
      p.kz = vz * 0.5;
      p.a = Math.atan2(vz, vx);
    } else if (!p.cop && p.state !== 'down') {
      this.scare(p, this.g.player.x, this.g.player.z, 6);
    }
    if (p.cop) this.speak(p, COP_HIT, how !== 'fire');
    else this.speak(p, how === 'carp' ? CARPED : SHOT, how !== 'fire');
    return 'hurt';
  }

  die(p: Ped, vx: number, vz: number) {
    p.state = 'dead';
    p.hp = 0;
    p.timer = 0;
    p.aim = 0;
    p.kx = vx * 0.6;
    p.kz = vz * 0.6;
    if (vx || vz) p.a = Math.atan2(vz, vx);
    this.g.stats.killed++;
    p.quiet = 0;
    if (p.cop) this.speak(p, [COP_DOWN], true);
    else if (Math.random() < 0.65) this.speak(p, LASTWORDS, true);
  }

  /** shots and bangs: clear the street */
  gunfire(x: number, z: number, radius = 24) {
    let speaker: Ped | null = null;
    for (const p of this.list) {
      if (p.cop || p.state === 'down' || p.state === 'dead' || p.state === 'attack') continue;
      if (dist(p.x, p.z, x, z) > radius) continue;
      if (p.state !== 'hands') this.scare(p, x, z, rnd(4, 7));
      if (!speaker || Math.random() < 0.3) speaker = p;
    }
    if (speaker && this.panic <= 0) {
      this.panic = 3.2;
      this.speak(speaker, GUNFIRE, true);
    }
  }

  /** somebody points something at them */
  aimedAt(p: Ped) {
    if (p.cop || p.state === 'down' || p.state === 'dead' || p.state === 'attack') return;
    p.state = 'hands';
    p.timer = 3.5;
    p.quiet = 0;
    this.speak(p, AIMED, true);
  }

  /** somebody leans on the horn */
  honked(x: number, z: number) {
    const near = this.list.filter((p) => !p.cop && p.state !== 'down' && p.state !== 'dead' && dist(p.x, p.z, x, z) < 14);
    if (!near.length) return;
    const p = pick(near);
    this.speak(p, HONKED);
    for (const o of near) if (dist(o.x, o.z, x, z) < 7) this.scare(o, x, z, 1.6);
  }

  /** a line out of a list, in the person's own voice */
  speak(p: Ped, lines: (Pair | string)[], urgent = false) {
    if (p.quiet > 0 && !urgent) return;
    const line = pick(lines);
    const text = typeof line === 'string' ? line : line[p.gender === 'm' ? 0 : 1];
    p.quiet = 2.4;
    this.g.bark(p.cop ? 'cop' : p.gender === 'm' ? 'pedm' : 'pedf', text, () => (p.gone ? null : { x: p.x, y: p.state === 'dead' || p.state === 'down' ? 1.2 : 2.6, z: p.z }), { rate: p.rate, urgent });
  }

  update(dt: number) {
    const g = this.g;
    const pl = g.player;
    this.timer -= dt;
    this.panic -= dt;
    if (this.timer <= 0) {
      this.timer = 0.25;
      const civil = this.list.reduce((n, p) => n + (p.cop ? 0 : 1), 0);
      for (let i = 0; i < Math.min(3, this.max - civil); i++) this.spawn(false);
      this.list = this.list.filter((p) => {
        const d = dist(p.x, p.z, pl.x, pl.z);
        p.gone = d > 135 || (p.cop && !p.beat && g.wanted.stars === 0 && !g.visible(p.x, p.z, 2)) || (p.state === 'dead' && (p.timer > 12 || (p.timer > 5 && !g.visible(p.x, p.z, 1))));
        return !p.gone;
      });
    }
    this.chatter -= dt;
    if (this.chatter <= 0) {
      this.chatter = rnd(5, 11);
      const near = this.list.filter((p) => !p.cop && p.state === 'walk' && dist(p.x, p.z, pl.x, pl.z) < 14);
      if (near.length) {
        const p = pick(near);
        this.speak(p, p.gender === 'm' ? CHAT_M : CHAT_F);
      }
    }

    const moving: Vehicle[] = g.vehicles.filter((v) => v.speed > 3 && dist(v.x, v.z, pl.x, pl.z) < 140);
    for (const p of this.list) {
      let mx = 0, mz = 0, sp = 0;
      p.quiet -= dt;
      p.cooldown -= dt;
      if (p.aim > 0) p.aim -= dt;
      if (p.state === 'dead') {
        const before = p.timer;
        p.timer += dt;
        p.x += p.kx * dt;
        p.z += p.kz * dt;
        p.kx *= Math.exp(-5 * dt);
        p.kz *= Math.exp(-5 * dt);
        p.swing = 0;
        // off they go: a little light with a halo
        if (before < 2 && p.timer >= 2) g.soul(p.x, p.z);
      } else if (p.state === 'down') {
        p.timer -= dt;
        p.x += p.kx * dt;
        p.z += p.kz * dt;
        p.kx *= Math.exp(-5 * dt);
        p.kz *= Math.exp(-5 * dt);
        p.swing = 0;
        if (p.timer <= 0) {
          p.state = 'flee';
          p.fx = pl.x;
          p.fz = pl.z;
          p.timer = 5;
          if (!p.cop) this.speak(p, ANGRY);
        }
      } else if (p.cop && !(p.beat && g.wanted.stars === 0)) {
        this.chase(p, dt);
        continue;
      } else if (p.state === 'flee') {
        p.timer -= dt;
        const dx = p.x - p.fx, dz = p.z - p.fz, d = Math.hypot(dx, dz) || 1;
        mx = dx / d;
        mz = dz / d;
        sp = 5.2;
        if (p.timer <= 0) p.state = 'walk';
      } else if (p.state === 'idle') {
        p.timer -= dt;
        if (p.timer <= 0) p.state = 'walk';
      } else if (p.state === 'talk' || p.state === 'hands') {
        p.timer -= dt;
        p.a += angleDiff(p.a, Math.atan2(pl.z - p.z, pl.x - p.x)) * Math.min(1, 10 * dt);
        if (p.timer <= 0) {
          if (p.state === 'hands') this.scare(p, pl.x, pl.z, 5);
          else p.state = 'walk';
        }
      } else if (p.state === 'attack') {
        p.timer -= dt;
        const dx = pl.x - p.x, dz = pl.z - p.z, d = Math.hypot(dx, dz) || 1;
        p.a = Math.atan2(dz, dx);
        if (d > 1.15) {
          mx = dx / d;
          mz = dz / d;
          sp = 3.6;
        } else if (p.cooldown <= 0 && !pl.vehicle && !g.over) {
          p.cooldown = 1.1;
          p.aim = 0.3;
          pl.hurt(6, mx * 3, mz * 3);
          g.audio.hitSound('fists');
        }
        if (p.timer <= 0 || d > 22 || pl.vehicle || g.over) p.state = 'walk';
      } else if (p.walk) {
        const n = p.walk.pts.length;
        const t = p.walk.pts[p.idx];
        const dx = t[0] - p.x, dz = t[1] - p.z, d = Math.hypot(dx, dz);
        if (d < 0.9) p.idx = (p.idx + p.dir + n) % n;
        else {
          mx = dx / d;
          mz = dz / d;
          sp = p.pace;
        }
      } else {
        // got out of a car and has nowhere to walk: join the closest sidewalk
        let best = Infinity;
        for (const w of g.city.walks)
          for (let i = 0; i < w.pts.length; i++) {
            const d = dist(p.x, p.z, w.pts[i][0], w.pts[i][1]);
            if (d < best) {
              best = d;
              p.walk = w;
              p.idx = i;
            }
          }
      }

      // jump out of the way of cars
      if (p.state !== 'down' && p.state !== 'dead') {
        for (const v of moving) {
          const dx = p.x - v.x, dz = p.z - v.z;
          if (Math.abs(dx) > 16 || Math.abs(dz) > 16) continue;
          const vs = v.speed;
          const ux = v.vx / vs, uz = v.vz / vs;
          const f = dx * ux + dz * uz, s = -dx * uz + dz * ux;
          if (f > 0 && f < 2.5 + vs * 0.45 && Math.abs(s) < v.spec.wid / 2 + 0.9) {
            const side = s >= 0 ? 1 : -1;
            mx = -uz * side;
            mz = ux * side;
            sp = 6.5;
            if (p.state !== 'flee' && Math.random() < 0.3) this.speak(p, p.cop ? COP_SHOUTS : SCARED);
            p.state = 'flee';
            p.timer = 0.6;
            p.fx = p.x - mx;
            p.fz = p.z - mz;
          }
        }
      }

      if (sp > 0) {
        p.x += mx * sp * dt;
        p.z += mz * sp * dt;
        if (p.state !== 'attack') p.a += angleDiff(p.a, Math.atan2(mz, mx)) * Math.min(1, 10 * dt);
        p.phase += sp * dt * 3.4;
      }
      p.swing += ((sp > 0 ? clamp(0.25 + sp * 0.12, 0, 0.95) : 0) - p.swing) * Math.min(1, 10 * dt);
      if (sp > 0 || p.state === 'down' || p.state === 'dead') {
        const r = g.city.col.resolve(p.x, p.z, 0.4, () => {});
        p.x = r.x;
        p.z = r.z;
      }
    }
  }

  private chase(p: Ped, dt: number) {
    const g = this.g;
    const pl = g.player;
    const stars = g.wanted.stars;
    const tx = pl.vehicle ? pl.vehicle.x : pl.x, tz = pl.vehicle ? pl.vehicle.z : pl.z;
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1;
    let sp = 0;
    if (stars === 0) {
      p.swing *= 0.9;
      return;
    }
    if (p.quiet < -3 && d < 20 && Math.random() < dt * 0.35) {
      p.quiet = 2;
      g.bark('cop', g.wanted.shout(), () => (p.gone || p.state === 'dead' ? null : { x: p.x, y: 2.6, z: p.z }), { bad: true });
    }
    const reach = pl.vehicle ? 2.4 : 1.15;
    // from three stars up, or when you are waving a gun about, they shoot
    const shooting = (stars >= 3 || (stars >= 1 && g.arms.threatening)) && d < 17 && d > 3.5 && !g.over && g.city.col.clear(p.x, p.z, tx, tz, 0.15);
    if (shooting) {
      p.aim = 0.5;
      if (p.cooldown <= 0) {
        p.cooldown = rnd(1.1, 1.8) - stars * 0.08;
        g.copShot(p.x, p.z, stars);
      }
    } else if (d > reach - 0.2) {
      sp = 5.6;
      p.x += (dx / d) * sp * dt;
      p.z += (dz / d) * sp * dt;
    }
    p.a = Math.atan2(dz, dx);
    p.phase += sp * dt * 3.4;
    p.swing += ((sp ? 0.8 : 0) - p.swing) * Math.min(1, 10 * dt);
    const r = g.city.col.resolve(p.x, p.z, 0.4, () => {});
    p.x = r.x;
    p.z = r.z;
    const canArrest = d < reach + 0.2 && (!pl.vehicle || pl.vehicle.speed < 2.5);
    p.grab = canArrest ? p.grab + dt : Math.max(0, p.grab - dt);
    if (p.grab > 0.8) g.wanted.bust();
  }
}
