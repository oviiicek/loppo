/** what the hero carries and what happens when it goes off */
import { angleDiff, clamp, dist, lerp } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import { muzzle, type WeaponId } from '../entities/weapons.ts';
import { Act, Move, type Body } from './body.ts';
import { hand, pose } from './bones.ts';
import { PK } from './fx.ts';
import type { Game } from './game.ts';
import { BARKS } from './dialogue.ts';
import type { Ped } from './peds.ts';
import type { Vehicle } from './vehicle.ts';

export interface WeaponDef {
  name: string;
  /** what the fire button says, and the button on a locked target */
  verb: string;
  act: string;
  kind: 'melee' | 'paint' | 'gun' | 'lob' | 'rocket';
  damage: number;
  cooldown: number;
  range: number;
  pellets: number;
  spread: number;
  /** rounds in one pickup or purchase; 0 = never runs out */
  ammo: number;
  price: number;
  car: boolean;
  /** held in both hands */
  heavy: boolean;
}

const W = (name: string, verb: string, act: string, kind: WeaponDef['kind'], o: Partial<WeaponDef> = {}): WeaponDef => ({
  name, verb, act, kind, damage: 0, cooldown: 0.4, range: 2, pellets: 1, spread: 0, ammo: 0, price: 0, car: false, heavy: false, ...o,
});

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: W('Pěsti', 'BUM', 'Praštit', 'melee', { damage: 13, cooldown: 0.4, range: 1.6 }),
  carp: W('Vánoční kapr', 'PLESK', 'Pleskni', 'melee', { damage: 20, cooldown: 0.5, range: 1.9, price: 90 }),
  shovel: W('Lopata', 'LOPATA', 'Lopatou', 'melee', { damage: 36, cooldown: 0.68, range: 2.3, price: 200 }),
  paint: W('Barvička', 'BARVA', 'Obarvit', 'paint', { cooldown: 0.24, range: 30, car: true }),
  pistol: W('Dědova pistole', 'PAL', 'Střílet', 'gun', { damage: 30, cooldown: 0.36, range: 32, spread: 0.02, ammo: 24, price: 800, car: true }),
  smg: W('Samopal', 'PAL', 'Střílet', 'gun', { damage: 13, cooldown: 0.095, range: 28, spread: 0.075, ammo: 90, price: 3500, car: true, heavy: true }),
  shotgun: W('Myslivecká dvojka', 'PAL', 'Střílet', 'gun', { damage: 12, cooldown: 0.95, range: 17, pellets: 7, spread: 0.19, ammo: 14, price: 2500, heavy: true }),
  molotov: W('Slivovice', 'HOĎ', 'Hodit', 'lob', { cooldown: 1.0, range: 18, ammo: 4, price: 150, car: true }),
  rocket: W('Silvestrovská rachejtle', 'ODPAL', 'Odpálit', 'rocket', { cooldown: 1.3, range: 45, ammo: 3, price: 6000, heavy: true }),
};

/** the seven places in the bar at the top: two for hand weapons, five for the rest */
export const SLOTS: WeaponId[][] = [['fists'], ['carp', 'shovel'], ['pistol', 'paint'], ['smg'], ['shotgun'], ['molotov'], ['rocket']];
export const ORDER: WeaponId[] = SLOTS.flat();
const ALWAYS: WeaponId[] = ['fists', 'paint'];
const SWING = 0.26;
/** how he stands with each of them when there is somebody to use it on, and how he carries it about */
const READY: Record<WeaponId, Act> = { fists: Act.Guard, carp: Act.Club, shovel: Act.Bat, paint: Act.Pistol, pistol: Act.Pistol, smg: Act.Rifle, shotgun: Act.Rifle, molotov: Act.Bottle, rocket: Act.Rocket };
const CARRIED: Record<WeaponId, Act> = { fists: Act.Rest, carp: Act.Rest, shovel: Act.Shoulder, paint: Act.Rest, pistol: Act.Rest, smg: Act.Carry, shotgun: Act.Carry, molotov: Act.Hold, rocket: Act.Rocket };
const BLOWS: Partial<Record<WeaponId, Move>> = { fists: Move.Jab, carp: Move.Slap, shovel: Move.Sweep, molotov: Move.Throw };
/** how hard a shot pushes back */
const KICK: Partial<Record<WeaponId, number>> = { paint: 0.4, pistol: 1, smg: 0.5, shotgun: 1.7, rocket: 1.3 };

interface Projectile { kind: 'molotov' | 'rocket'; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; owner: Vehicle | null }
interface Fire { x: number; z: number; t: number; tick: number }
interface Ray { x: number; z: number; d: number; ped?: Ped; veh?: Vehicle; wall?: boolean }

export class Arms {
  private g: Game;
  private own = new Map<WeaponId, number>();
  /** what a place with two things in it was last used for */
  private latest = new Map<number, WeaponId>();
  current: WeaponId = 'fists';
  private carChoice: WeaponId = 'paint';
  cooldown = 0;
  /** seconds since a real weapon was last used */
  since = 99;
  /** the blow on its way: what kind it is and how far it has got, in seconds */
  private swing = -1;
  private move = Move.None;
  /** which way he last shot or hit, and how long ago */
  private line = 0;
  private used = 99;
  private flying: Projectile[] = [];
  fires: Fire[] = [];
  private barkWait = 0;
  private dryWait = 0;

  constructor(g: Game) {
    this.g = g;
    this.reset();
  }

  reset() {
    this.own.clear();
    this.latest.clear();
    for (const id of ALWAYS) this.own.set(id, 0);
    this.current = 'fists';
    this.carChoice = 'paint';
    this.cooldown = 0;
    this.since = 99;
    this.swing = -1;
    this.flying = [];
    this.fires = [];
  }

  save() {
    return { have: [...this.own], current: this.current, car: this.carChoice };
  }

  load(data: { have?: [string, number][]; current?: string; car?: string } | undefined) {
    for (const [id, n] of data?.have ?? []) if (id in WEAPONS) this.own.set(id as WeaponId, Number(n) || 0);
    if (data?.current && this.own.has(data.current as WeaponId)) this.current = data.current as WeaponId;
    if (data?.car && this.own.has(data.car as WeaponId)) this.carChoice = data.car as WeaponId;
  }

  get list(): WeaponId[] {
    return ORDER.filter((id) => this.own.has(id));
  }
  has(id: WeaponId) {
    return this.own.has(id);
  }
  ammoOf(id: WeaponId): number {
    return WEAPONS[id].ammo ? (this.own.get(id) ?? 0) : Infinity;
  }

  /** what fires right now: in a car only some things can be used */
  get active(): WeaponId {
    if (!this.g.player.vehicle || WEAPONS[this.current].car) return this.current;
    // a long gun stays on the back seat: take a gun from the glovebox, not the last bottle
    const loaded = (id: WeaponId) => this.own.has(id) && this.ammoOf(id) > 0;
    if (WEAPONS[this.carChoice].kind === 'gun' && loaded(this.carChoice)) return this.carChoice;
    return (['smg', 'pistol', this.carChoice, 'molotov'] as WeaponId[]).find(loaded) ?? 'paint';
  }

  /** picked up or bought */
  give(id: WeaponId) {
    const def = WEAPONS[id];
    const fresh = !this.own.has(id);
    this.own.set(id, Math.min(def.ammo * 6, (this.own.get(id) ?? 0) + def.ammo));
    if (fresh) this.select(id);
    return fresh;
  }

  select(id: WeaponId) {
    if (!this.own.has(id)) return;
    this.current = id;
    this.latest.set(SLOTS.findIndex((s) => s.includes(id)), id);
    if (WEAPONS[id].car) this.carChoice = id;
    this.swing = -1;
    this.g.audio.reload();
  }

  /** what a place in the bar holds and can use right now */
  private usable(i: number): WeaponId[] {
    const car = !!this.g.player.vehicle;
    return SLOTS[i].filter((id) => this.own.has(id) && (!car || WEAPONS[id].car));
  }

  /** what a place in the bar shows: what is in the hand, else what was there last; null for an empty one */
  shown(i: number): WeaponId | null {
    const have = SLOTS[i].filter((id) => this.own.has(id));
    if (!have.length) return null;
    if (have.includes(this.active)) return this.active;
    const usable = this.usable(i);
    const last = this.latest.get(i);
    return last && usable.includes(last) ? last : usable[usable.length - 1] ?? have[0];
  }

  /** a tap on a place: take what is there; a tap on what is already in the hand, the other thing */
  pickSlot(i: number) {
    const usable = this.usable(i);
    if (!usable.length) {
      this.g.message(SLOTS[i].some((id) => this.own.has(id)) ? 'Z auta to nepůjde.' : 'Tady zatím nic nemáš. Zkus U Reza.', 'info');
      return;
    }
    const at = usable.indexOf(this.active);
    const next = at >= 0 ? usable[(at + 1) % usable.length] : this.shown(i)!;
    if (next === this.current && !this.g.player.vehicle) return;
    this.select(next);
    this.g.message(WEAPONS[next].name, 'info');
  }

  /** the next place along that has something in it */
  cycle() {
    const from = SLOTS.findIndex((s) => s.includes(this.active));
    for (let k = 1; k <= SLOTS.length; k++) {
      const i = (from + k) % SLOTS.length;
      if (this.usable(i).length) return this.pickSlot(i);
    }
  }

  /** the police keep everything but your hands and the paint */
  confiscate() {
    const lost = [...this.own.keys()].filter((id) => !ALWAYS.includes(id));
    for (const id of lost) this.own.delete(id);
    this.current = 'fists';
    this.carChoice = 'paint';
    return lost.length > 0;
  }

  /** is the hero waving something dangerous about? */
  get threatening() {
    const kind = WEAPONS[this.active].kind;
    return this.since < 6 || (this.g.focus.active && (kind === 'gun' || kind === 'rocket' || kind === 'lob'));
  }

  /** what the hero's body has to do about what he holds: whom he points it at, how he stands with it, and how far a blow has got */
  handle(b: Body) {
    const { focus, player: p } = this.g, lock = focus.dead || focus.asking ? null : focus.point();
    // (with nobody in his sights he stays for a moment the way he fired)
    const busy = !!lock || this.used < (WEAPONS[this.current].kind === 'melee' ? 0.5 : 1.3);
    b.aim = lock ? Math.atan2(lock.z - p.z, lock.x - p.x) : busy ? this.line : NaN;
    b.act = (busy ? READY : CARRIED)[this.current];
    if (this.swing >= 0) b.strike(this.move, this.swing / SWING);
    else b.blow = -1;
  }

  /** is he hitting out, or throwing something? */
  get swings() {
    return this.swing >= 0;
  }

  /** a bottle is out of the hand as soon as it is thrown */
  get inHand(): WeaponId | null {
    return this.current === 'fists' || (this.swing >= 0 && this.move === Move.Throw) ? null : this.current;
  }

  update(dt: number) {
    this.cooldown -= dt;
    this.since += dt;
    this.used += dt;
    this.barkWait -= dt;
    this.dryWait -= dt;
    if (this.swing >= 0 && (this.swing += dt) > SWING) this.swing = -1;
    this.updateFlying(dt);
    this.updateFires(dt);
  }

  // ---------- pulling the trigger ----------
  fire() {
    const g = this.g;
    const p = g.player;
    if (this.cooldown > 0 || p.down > 0 || g.over) return;
    const id = this.active;
    const def = WEAPONS[id];
    const v = p.vehicle;
    if (v && def.kind === 'melee') return;
    // a mole within reach gets it over the head, with whatever is in the hand
    if (!v && g.moles.strike(id)) {
      this.cooldown = WEAPONS.fists.cooldown;
      this.swing = 0;
      this.move = Move.Smash;
      this.used = 99;
      return;
    }
    if (def.ammo && this.ammoOf(id) <= 0) return;
    const ox = v ? v.x : p.x, oz = v ? v.z : p.z;
    const aim = this.aim(ox, oz, v, def);
    this.cooldown = def.cooldown;
    if (!v) {
      p.a = this.line = aim;
      this.used = 0;
      const b = p.body, act = READY[id];
      // (the shot is out at once, so he has to have it up at once)
      if (Math.abs(angleDiff(b.chest, aim)) > 0.2 || b.mix[act] < 0.7) b.snap(act, aim);
      b.kick = KICK[id] ?? 0;
    }
    const cos = Math.cos(aim), sin = Math.sin(aim);
    const fwd = v ? v.spec.len / 2 + 0.3 : 0.95, side = v ? 0 : 0.39;
    const mx = ox + cos * fwd - sin * side, mz = oz + sin * fwd + cos * side;

    if (def.kind === 'melee') this.strike(id, def, ox, oz, aim);
    else if (def.kind === 'paint') {
      const off = v ? v.spec.len / 2 : 0.6;
      g.shootPaint(ox + cos * off, oz + sin * off, aim, v);
    } else if (def.kind === 'gun') this.volley(id, def, ox, oz, mx, mz, aim, v);
    else if (def.kind === 'lob') {
      const lock = g.focus.dead ? null : g.focus.point();
      const d = clamp(lock ? dist(ox, oz, lock.x, lock.z) : 12, 3, def.range);
      const tx = ox + cos * d, tz = oz + sin * d;
      const t = 0.45 + d * 0.022;
      this.flying.push({ kind: 'molotov', x: mx, y: 1.85, z: mz, vx: (tx - mx) / t, vy: (0.15 - 1.85) / t + 0.5 * 14 * t, vz: (tz - mz) / t, life: t + 1, owner: v });
      this.swing = v ? -1 : 0;
      this.move = Move.Throw;
      g.audio.swing();
      this.spend(id);
    } else {
      this.flying.push({ kind: 'rocket', x: mx, y: 1.65, z: mz, vx: cos * 30, vy: 0, vz: sin * 30, life: 1.5, owner: v });
      g.audio.gun('rocket', dist(ox, oz, g.camX, g.camZ));
      g.fx.flash(mx, mz, 8, [1, 0.7, 0.3], 2, 0.15);
      for (let i = 0; i < 8; i++) g.fx.smoke(mx - cos * 1.6, 1.5, mz - sin * 1.6, 0.6, 0.6, 1.2, 0.6);
      g.gunfire(ox, oz, 12);
      this.since = 0;
      this.spend(id);
    }
  }

  /** where to point: the locked target, or whatever is roughly ahead */
  private aim(ox: number, oz: number, v: Vehicle | null, def: WeaponDef): number {
    const g = this.g;
    const heading = v ? v.a : g.player.a;
    const lock = g.focus.dead ? null : g.focus.point();
    const speed = def.kind === 'paint' ? 46 : def.kind === 'rocket' ? 30 : def.kind === 'gun' ? 400 : 20;
    if (lock) {
      const lead = dist(ox, oz, lock.x, lock.z) / speed;
      return Math.atan2(lock.z + lock.vz * lead - oz, lock.x + lock.vx * lead - ox);
    }
    const cone = v ? 2.2 : def.kind === 'melee' ? 1.4 : 0.95;
    const range = def.kind === 'melee' ? def.range + 0.7 : Math.min(30, def.range);
    let best = Infinity, aim = heading;
    const consider = (x: number, z: number, weight: number) => {
      const d = dist(ox, oz, x, z);
      if (d > range || d < 0.4) return;
      const off = Math.abs(angleDiff(heading, Math.atan2(z - oz, x - ox)));
      if (off > cone) return;
      const score = d * (1 + off) * weight;
      if (score < best && g.city.col.clear(ox, oz, x, z, 0.15)) {
        best = score;
        aim = Math.atan2(z - oz, x - ox);
      }
    };
    if (def.kind !== 'melee')
      for (const t of g.vehicles) {
        if (t === v || t.wreck) continue;
        const lead = dist(ox, oz, t.x, t.z) / speed;
        consider(t.x + t.vx * lead, t.z + t.vz * lead, t.tag === 'target' ? 0.3 : t.driver === 'cop' ? 0.7 : t.driver === 'none' ? 1.8 : 1.2);
      }
    for (const p of g.peds.list) if (p.state !== 'down' && p.state !== 'dead') consider(p.x, p.z, p.cop ? 0.7 : def.kind === 'paint' ? 1.6 : 1);
    return aim;
  }

  private volley(id: WeaponId, def: WeaponDef, ox: number, oz: number, mx: number, mz: number, aim: number, v: Vehicle | null) {
    const g = this.g;
    let my = 1.68;
    if (!v) {
      // (what is seen of a shot comes out of the barrel, wherever he holds it)
      const { body, look, x, z } = g.player, l = muzzle(id);
      pose(body, look, x, 0, z, id);
      mx = hand.x + Math.cos(aim) * l;
      mz = hand.z + Math.sin(aim) * l;
      my = hand.y + 0.12;
    }
    const people = new Map<Ped, 'dead' | 'hurt'>();
    const cars = new Map<Vehicle, { n: number; x: number; z: number }>();
    for (let i = 0; i < def.pellets; i++) {
      const a = aim + (def.spread ? rnd(-def.spread, def.spread) : 0);
      const hit = this.march(ox, oz, a, def.range, v);
      this.tracer(mx, mz, hit.x, hit.z, my);
      if (hit.ped) {
        const push = id === 'shotgun' ? (hit.d < 8 ? 5 : 2) : 1.5;
        const r = g.peds.damage(hit.ped, def.damage, Math.cos(a) * push, Math.sin(a) * push, 'shot');
        if (r !== 'none' && people.get(hit.ped) !== 'dead') people.set(hit.ped, r);
      } else if (hit.veh) {
        const c = cars.get(hit.veh) ?? { n: 0, x: hit.x, z: hit.z };
        c.n += def.damage;
        cars.set(hit.veh, c);
        g.fx.sparks(hit.x, 1.1, hit.z, 3);
      } else if (hit.wall) g.fx.bits(hit.x, 1.4, hit.z, 3, 0.7, 0.66, 0.6, 2.5);
    }
    for (const [p, r] of people) this.blame(p, r);
    for (const [c, h] of cars) g.shotCar(c, h.n * 0.42, h.x, h.z);
    const d = dist(ox, oz, g.camX, g.camZ);
    g.audio.gun(id === 'smg' ? 'smg' : id === 'shotgun' ? 'shotgun' : 'pistol', d);
    g.fx.flash(mx, mz, id === 'shotgun' ? 9 : 6, [1, 0.8, 0.4], id === 'shotgun' ? 2.4 : 1.6, 0.07);
    g.fx.add({ x: mx, y: my, z: mz, life: 0.06, size: id === 'shotgun' ? 0.55 : 0.34, r: 3.4, g: 2.4, b: 0.8, a: 1, kind: PK.Glow });
    // the empty casing hops out to the side
    g.fx.add({ x: mx - Math.cos(aim) * 0.4, y: 1.6, z: mz - Math.sin(aim) * 0.4, vx: -Math.sin(aim) * rnd(2, 3), vy: rnd(2, 3), vz: Math.cos(aim) * rnd(2, 3), life: 0.7, size: 0.07, r: 0.95, g: 0.72, b: 0.25, a: 1, kind: PK.Bit, gravity: 14 });
    if (id === 'shotgun') g.fx.shake = Math.min(1, g.fx.shake + 0.22);
    this.since = 0;
    g.gunfire(ox, oz, id === 'smg' ? 1.6 : id === 'shotgun' ? 6 : 4);
    this.spend(id);
  }

  private strike(id: WeaponId, def: WeaponDef, ox: number, oz: number, aim: number) {
    const g = this.g;
    this.swing = 0;
    this.move = BLOWS[id] ?? Move.Jab;
    const cos = Math.cos(aim), sin = Math.sin(aim);
    const push = id === 'shovel' ? 7 : id === 'carp' ? 4 : 2.5;
    const near = g.peds.list
      .filter((p) => p.state !== 'dead' && dist(ox, oz, p.x, p.z) < def.range + 0.35 && Math.abs(angleDiff(aim, Math.atan2(p.z - oz, p.x - ox))) < 1.15)
      .sort((a, b) => dist(ox, oz, a.x, a.z) - dist(ox, oz, b.x, b.z))
      .slice(0, id === 'shovel' ? 3 : 1);
    let landed = near.length > 0;
    for (const p of near) {
      const r = g.peds.damage(p, def.damage, cos * push, sin * push, id === 'carp' ? 'carp' : 'melee');
      if (id === 'carp') for (let i = 0; i < 10; i++) g.fx.water(p.x, 1.4, p.z);
      if (r !== 'none') this.blame(p, r, true);
    }
    if (!landed) {
      const v = g.vehicles.find((t) => t.distanceTo(ox + cos * 1.2, oz + sin * 1.2) < 0.35);
      if (v) {
        landed = true;
        g.shotCar(v, id === 'shovel' ? 9 : 1.5, ox + cos * 1.2, oz + sin * 1.2);
      }
    }
    if (landed) {
      g.audio.hitSound(id === 'shovel' ? 'shovel' : id === 'carp' ? 'carp' : 'fists');
      if (id === 'shovel') g.fx.shake = Math.min(1, g.fx.shake + 0.15);
      this.since = Math.min(this.since, 3);
      if (this.barkWait <= 0 && Math.random() < 0.3) {
        this.barkWait = 7;
        g.tonda(g.street.fresh(BARKS));
      }
    } else g.audio.swing();
  }

  /** tell the police what that was worth */
  private blame(p: Ped, r: 'dead' | 'hurt', soft = false) {
    const heat = r === 'dead' ? (p.cop ? 100 : soft ? 45 : 60) : p.cop ? 40 : soft ? 9 : 16;
    this.g.wanted.crime(heat, p.x, p.z, p.cop);
  }

  private spend(id: WeaponId) {
    if (!WEAPONS[id].ammo) return;
    const left = (this.own.get(id) ?? 0) - 1;
    if (left > 0) {
      this.own.set(id, left);
      return;
    }
    this.own.delete(id);
    if (this.current === id) this.current = this.own.has('pistol') ? 'pistol' : 'fists';
    if (this.carChoice === id) this.carChoice = this.own.has('pistol') ? 'pistol' : 'paint';
    this.g.audio.empty();
    this.g.message(`Došlo střelivo: ${WEAPONS[id].name}`, 'bad');
  }

  /** walk a straight line until something is in the way */
  private march(x: number, z: number, a: number, range: number, own: Vehicle | null): Ray {
    const g = this.g;
    const cx = Math.cos(a), cz = Math.sin(a);
    const people = g.peds.list.filter((p) => p.state !== 'dead' && dist(p.x, p.z, x, z) < range + 1);
    const cars = g.vehicles.filter((v) => v !== own && dist(v.x, v.z, x, z) < range + 6);
    for (let d = own ? own.spec.len / 2 : 0.3; d <= range; d += 0.42) {
      const px = x + cx * d, pz = z + cz * d;
      for (const p of people) if (Math.abs(p.x - px) < 0.6 && Math.abs(p.z - pz) < 0.6 && dist(px, pz, p.x, p.z) < 0.55) return { x: px, z: pz, d, ped: p };
      for (const v of cars) if (Math.abs(v.x - px) < 6 && Math.abs(v.z - pz) < 6 && v.distanceTo(px, pz) < 0.1) return { x: px, z: pz, d, veh: v };
      if (g.city.col.solid(px, pz, 0.05)) return { x: px, z: pz, d, wall: true };
    }
    return { x: x + cx * range, z: z + cz * range, d: range };
  }

  private tracer(x0: number, z0: number, x1: number, z1: number, y: number) {
    const n = Math.ceil(dist(x0, z0, x1, z1) / 0.9);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      this.g.fx.add({ x: lerp(x0, x1, t), y, z: lerp(z0, z1, t), life: 0.04 + 0.05 * t, size: 0.08, r: 3, g: 2.3, b: 0.9, a: 0.35 + 0.55 * t, kind: PK.Glow });
    }
  }

  // ---------- things in the air and on the ground ----------
  private updateFlying(dt: number) {
    const g = this.g;
    let n = 0;
    for (const s of this.flying) {
      s.life -= dt;
      let boom = s.life <= 0;
      for (let k = 0; k < 3 && !boom; k++) {
        s.x += (s.vx * dt) / 3;
        s.z += (s.vz * dt) / 3;
        if (s.kind === 'molotov') s.vy -= (14 * dt) / 3;
        s.y += (s.vy * dt) / 3;
        boom =
          (s.y <= 0.15 && s.vy < 0) ||
          (s.y < 3 && g.city.col.solid(s.x, s.z, 0.1)) ||
          (s.y < 2.3 && g.peds.list.some((p) => p.state !== 'dead' && dist(p.x, p.z, s.x, s.z) < 0.6)) ||
          g.vehicles.some((v) => v !== s.owner && s.y < 2.3 && Math.abs(v.x - s.x) < 6 && Math.abs(v.z - s.z) < 6 && v.distanceTo(s.x, s.z) < 0.15);
      }
      if (s.kind === 'rocket') {
        g.fx.add({ x: s.x, y: s.y, z: s.z, life: 0.08, size: 0.42, r: 3.4, g: 2.0, b: 0.6, a: 1, kind: PK.Glow });
        for (let i = 0; i < 2; i++) g.fx.add({ x: s.x - s.vx * 0.02 * i, y: s.y, z: s.z - s.vz * 0.02 * i, vx: rnd(-2, 2), vy: rnd(-1, 2), vz: rnd(-2, 2), life: rnd(0.2, 0.5), size: 0.12, r: 3, g: rnd(0.6, 2.6), b: rnd(0.2, 2), a: 1, kind: PK.Glow });
        g.fx.smoke(s.x, s.y, s.z, 0.7, 0.3, 0.8, 0.4);
      } else g.fx.add({ x: s.x, y: s.y + 0.35, z: s.z, life: 0.18, size: 0.16, r: 3, g: 1.4, b: 0.25, a: 1, kind: PK.Glow });
      if (!boom) this.flying[n++] = s;
      else if (s.kind === 'molotov') this.ignite(s.x, s.z);
      else g.fireworks(s.x, s.z);
    }
    this.flying.length = n;
  }

  private ignite(x: number, z: number) {
    const g = this.g;
    this.fires.push({ x, z, t: 6.5, tick: 0 });
    g.audio.glass(dist(x, z, g.camX, g.camZ));
    g.fx.flash(x, z, 14, [1, 0.55, 0.2], 2.2, 0.4);
    for (let i = 0; i < 26; i++) g.fx.fire(x + rnd(-1.6, 1.6), rnd(0.2, 0.8), z + rnd(-1.6, 1.6), 1.1);
    g.renderer.addSplat(x, z, 2.6, [0.04, 0.035, 0.03], 0.55);
    this.since = 0;
    g.gunfire(x, z, 12);
  }

  private updateFires(dt: number) {
    const g = this.g;
    const p = g.player;
    for (const f of this.fires) {
      f.t -= dt;
      f.tick -= dt;
      const k = clamp(f.t / 1.5, 0, 1);
      for (let i = 0; i < 2; i++) if (Math.random() < k) g.fx.fire(f.x + rnd(-2, 2) * k, 0.25, f.z + rnd(-2, 2) * k, 0.9);
      if (Math.random() < dt * 5) g.fx.smoke(f.x + rnd(-1.5, 1.5), 1.6, f.z + rnd(-1.5, 1.5), 0.18, 0.8, 2.2, 0.55);
      if (f.tick > 0) continue;
      f.tick = 0.4;
      for (const o of g.peds.list) {
        if (o.state === 'dead' || dist(o.x, o.z, f.x, f.z) > 2.8) continue;
        const r = g.peds.damage(o, 14, 0, 0, 'fire');
        if (r === 'dead') this.blame(o, r);
        else if (r === 'hurt') g.peds.scare(o, f.x, f.z, 4);
      }
      for (const v of g.vehicles) if (Math.abs(v.x - f.x) < 8 && Math.abs(v.z - f.z) < 8 && v.distanceTo(f.x, f.z) < 2.2) g.shotCar(v, 8, v.x, v.z);
      if (!p.vehicle && dist(p.x, p.z, f.x, f.z) < 2.6) p.hurt(7);
    }
    this.fires = this.fires.filter((f) => f.t > 0);
  }

  /** bottles in flight, for drawing */
  get bottles() {
    return this.flying.filter((s) => s.kind === 'molotov');
  }

  /** a shot from a police officer on foot */
  copShot(x: number, z: number, stars: number) {
    const g = this.g;
    const p = g.player;
    const v = p.vehicle;
    const tx = v ? v.x : p.x, tz = v ? v.z : p.z;
    const d = dist(x, z, tx, tz);
    const a = Math.atan2(tz - z, tx - x);
    // (a running man is hard to hit)
    const hit = Math.random() < (v ? 0.75 : clamp(0.8 - d * 0.028, 0.3, 0.7) * (p.running ? 0.45 : 1));
    const aim = hit ? a : a + (Math.random() < 0.5 ? -1 : 1) * rnd(0.08, 0.16);
    const reach = hit ? d - 0.3 : d + 5;
    const mx = x + Math.cos(a) * 0.95, mz = z + Math.sin(a) * 0.95;
    this.tracer(mx, mz, x + Math.cos(aim) * reach, z + Math.sin(aim) * reach, 1.68);
    g.fx.flash(mx, mz, 5, [1, 0.8, 0.4], 1.4, 0.07);
    g.audio.gun('pistol', dist(x, z, g.camX, g.camZ));
    if (!hit) return;
    if (v) {
      g.damageVehicle(v, 4 + stars, tx, tz, 2);
      if (Math.random() < 0.25) p.hurt(3);
    } else p.hurt(4 + stars, 0, 0, 0.9);
  }
}
