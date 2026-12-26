/** the whole simulation: everything that moves, and what one frame of it looks like */
import { Audio } from '../audio/audio.ts';
import type { VehicleType } from '../entities/models.ts';
import { Batch, type Env, type Frame, type Instanced, type Marker, type Renderer } from '../gfx/renderer.ts';
import { clamp, damp, dist, lerp, smoothstep, TAU } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import type { City } from '../world/city.ts';
import { RAIL_Z, Surf } from '../world/layout.ts';
import type { Coffin } from './coffin.ts';
import { Fx } from './fx.ts';
import { BUSTED, CAR_QUIPS, NEWS_IDLE, NEWS_STARS, PAINTED, WASTED } from './lines.ts';
import { Missions, type Line } from './missions.ts';
import { Peds } from './peds.ts';
import { Player } from './player.ts';
import { Wanted } from './police.ts';
import { Rail } from './rail.ts';
import { Traffic } from './traffic.ts';
import { collideCars, Vehicle, type CarType } from './vehicle.ts';

export interface Controls {
  steer: number;
  gas: number;
  brake: number;
  handbrake: boolean;
  moveX: number;
  moveZ: number;
  shoot: boolean;
  /** one-off presses, emptied every step */
  pressed: Set<'enter' | 'horn' | 'radio'>;
}

export interface Instances {
  vehicles: Record<VehicleType, Instanced>;
  person: Instanced;
  gnome: Instanced;
  statue: Instanced;
  coffin: Instanced;
}

export interface Toast { text: string; kind: 'good' | 'bad' | 'info'; t: number }
export interface Banner { title: string; sub: string; kind: 'good' | 'bad' | 'info'; t: number }
interface Shot { x: number; z: number; vx: number; vz: number; life: number; owner: Vehicle | null; color: [number, number, number] }

const PAINT: [number, number, number][] = [[1, 0.18, 0.55], [0.2, 0.95, 0.3], [0.15, 0.6, 1], [1, 0.78, 0.08], [0.72, 0.28, 1]];
const SAVE_KEY = 'kseft.save';

export class Game {
  readonly city: City;
  readonly renderer: Renderer;
  readonly audio: Audio;
  readonly input: Controls;
  private inst: Instances;
  vehicles: Vehicle[] = [];
  readonly player: Player;
  readonly peds: Peds;
  readonly traffic: Traffic;
  readonly rail: Rail;
  readonly wanted: Wanted;
  readonly missions: Missions;
  readonly fx = new Fx();
  coffin: Coffin | null = null;

  /** true while the town is only the backdrop of the main menu */
  attracting = false;
  private attractTime = 0;
  time = 0;
  /** minutes after midnight */
  clock = 17 * 60 + 5;
  wet = 0;
  private rain = false;
  private weatherTimer = 100;

  dialog: { lines: Line[]; i: number } | null = null;
  toasts: Toast[] = [];
  banner: Banner | null = null;
  ticker: { text: string; t: number } | null = null;
  private newsQueue: { text: string; delay: number }[] = [];
  private newsTimer = 20;
  private starsWere = 0;
  over: { kind: 'hospital' | 'police'; t: number; line: string } | null = null;
  damageFlash = 0;
  private shots: Shot[] = [];
  private statue: { x: number; z: number } | null = null;
  private painting = false;

  camX = 0;
  camZ = 0;
  private span = 30;
  /** recent damage so one crash does not drain the car in a single tick */
  private hitCooldown = new WeakMap<Vehicle, number>();
  private smokeTimer = 0;
  private lights = new Batch(12, 1400);
  private particles = new Batch(12, 2600);
  private markerList: Marker[] = [];
  stats = { knocked: 0, stolen: 0, wrecked: 0, painted: 0, km: 0, busted: 0, wasted: 0, fines: 0 };

  constructor(city: City, renderer: Renderer, inst: Instances, audio: Audio, input: Controls) {
    this.city = city;
    this.renderer = renderer;
    this.inst = inst;
    this.audio = audio;
    this.input = input;
    this.player = new Player(this);
    this.peds = new Peds(this);
    this.traffic = new Traffic(this);
    this.rail = new Rail(this);
    this.wanted = new Wanted(this);
    this.missions = new Missions(this);
  }

  // ---------- life cycle ----------
  static hasSave() {
    try {
      return !!localStorage.getItem(SAVE_KEY);
    } catch {
      return false;
    }
  }

  /** empty the streets and forget everything that was going on */
  private reset() {
    this.missions.abort();
    this.fx.clear();
    this.coffin = null;
    this.statue = null;
    this.vehicles = [];
    this.peds.reset();
    this.traffic.reset();
    this.wanted.clear();
    this.renderer.clearDecals();
    this.fx.bubbles = [];
    this.toasts = [];
    this.banner = null;
    this.ticker = null;
    this.over = null;
    this.dialog = null;
    this.shots = [];
    this.newsQueue = [];
    this.newsTimer = 20;
    this.starsWere = 0;
    this.damageFlash = 0;
    this.span = 30;
    this.stats = { knocked: 0, stolen: 0, wrecked: 0, painted: 0, km: 0, busted: 0, wasted: 0, fines: 0 };
  }

  begin(continueSaved: boolean) {
    this.reset();
    this.attracting = false;
    this.audio.quiet = false;
    this.missions.done.clear();
    this.missions.gnomes.clear();
    this.player.money = 0;
    this.clock = 17 * 60 + 5;
    this.wet = 0;
    this.rain = false;
    let at = { x: 236.5, z: 310.2 };
    if (continueSaved) {
      try {
        const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}');
        this.player.money = Number(s.money) || 0;
        for (const id of s.done ?? []) this.missions.done.add(String(id));
        for (const i of s.gnomes ?? []) this.missions.gnomes.add(Number(i));
        Object.assign(this.stats, s.stats ?? {});
        at = { x: 368, z: 366 };
      } catch {
        /* a broken save just starts over */
      }
    }
    this.player.place(at.x, at.z, Math.PI);
    this.snapCamera();
    this.traffic.prewarm();
    this.peds.prewarm();
    if (!continueSaved) {
      for (const o of [...this.vehicles]) if (dist(o.x, o.z, 246, 312.4) < 7) this.removeVehicle(o);
      this.spawnVehicle('kuna', 246, 312.4, 0, [0.85, 0.2, 0.16]).keep = false;
      this.save();
    }
    this.missions.arm();
    const next = this.missions.next;
    this.message(next ? `${next.who} tě čeká – dojdi ke žluté značce.` : 'Vraní Brod je tvůj. Dělej si, co chceš.', 'info');
  }

  /** the town going about its business behind the main menu */
  attractStart() {
    this.reset();
    this.attracting = true;
    this.audio.silence();
    this.clock = 18 * 60 + 50;
    this.wet = 0;
    this.rain = false;
    this.attractTime = 0;
    this.span = 36;
    this.drift();
    this.traffic.prewarm();
    this.peds.prewarm();
  }

  /** slow flight over the middle of town; the hidden hero follows so that life spawns around */
  private drift() {
    const t = this.attractTime * 0.035;
    this.camX = 368 + Math.sin(t) * 120;
    this.camZ = 345 + Math.sin(t * 1.7) * 70;
    this.player.place(this.camX, this.camZ);
  }

  attract(dt: number) {
    this.time += dt;
    this.attractTime += dt;
    this.drift();
    this.traffic.update(dt);
    this.rail.update(dt);
    this.updateVehicles(dt);
    this.peds.update(dt);
    this.emitters(dt);
    this.fx.update(dt);
  }

  unstuck() {
    if (this.wanted.stars > 0) {
      this.message('Teď ne. Policajti tě zaseklýho mají radši.', 'bad');
      return;
    }
    const roads = this.city.roads;
    const n = roads.nodes[roads.nearest(this.player.x, this.player.z)];
    const v = this.player.vehicle;
    if (v) {
      const next = roads.nodes[n.links[0]];
      v.x = n.x;
      v.z = n.z;
      v.a = Math.atan2(next.z - n.z, next.x - n.x);
      v.vx = v.vz = v.w = 0;
    }
    this.player.x = n.x;
    this.player.z = n.z;
    this.snapCamera();
    this.message('Vytáhla tě odtahovka. Fakturu pošlou babičce.', 'info');
  }

  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ money: this.player.money, done: [...this.missions.done], gnomes: [...this.missions.gnomes], stats: this.stats }));
    } catch {
      /* private mode: play without saving */
    }
  }

  // ---------- helpers used by the parts ----------
  spawnVehicle(type: CarType, x: number, z: number, a: number, color?: [number, number, number]) {
    const v = new Vehicle(type, x, z, a, color ? [...color] : undefined);
    this.vehicles.push(v);
    return v;
  }

  removeVehicle(v: Vehicle) {
    v.dead = true;
    const i = this.vehicles.indexOf(v);
    if (i >= 0) this.vehicles.splice(i, 1);
    if (this.player.vehicle === v) this.player.vehicle = null;
  }

  /** put the player straight behind the wheel */
  enterNow(v: Vehicle) {
    v.driver = 'player';
    v.ai = null;
    v.parkSpot = -1;
    this.player.vehicle = v;
    this.player.x = v.x;
    this.player.z = v.z;
  }

  visible(x: number, z: number, margin: number) {
    const r = this.renderer.view;
    return x > r.minX - margin && x < r.maxX + margin && z > r.minZ - margin && z < r.maxZ + margin;
  }

  message(text: string, kind: Toast['kind'] = 'info') {
    this.toasts = this.toasts.filter((t) => t.text !== text);
    this.toasts.push({ text, kind, t: 2.6 + text.length * 0.035 });
    if (this.toasts.length > 3) this.toasts.shift();
  }

  showBanner(title: string, sub: string, kind: Banner['kind']) {
    this.banner = { title, sub, kind, t: kind === 'info' ? 2.8 : 4.5 };
  }

  news(text: string | undefined, delay = 0) {
    if (text) this.newsQueue.push({ text, delay });
  }

  talk(lines: Line[]) {
    this.dialog = lines.length ? { lines, i: 0 } : null;
  }

  advanceDialog() {
    if (!this.dialog) return;
    if (++this.dialog.i >= this.dialog.lines.length) this.dialog = null;
  }

  showStatue(x: number, z: number) {
    this.statue = { x, z };
  }
  hideStatue() {
    this.statue = null;
  }

  carEntered(v: Vehicle) {
    const quips = CAR_QUIPS[v.type];
    this.message(quips ? `${v.spec.name} · ${pick(quips)}` : v.spec.name, 'info');
  }

  // ---------- damage ----------
  damageVehicle(v: Vehicle, amount: number, x: number, z: number, impact: number) {
    if (v.wreck || amount <= 0) return;
    const mine = v === this.player.vehicle;
    v.health -= amount * (mine ? 0.75 : 1);
    v.idle = 0;
    this.audio.crash(impact, dist(x, z, this.camX, this.camZ));
    this.fx.sparks(x, 0.7, z, Math.min(14, 3 + impact));
    if (amount > 8) this.fx.bits(x, 0.8, z, Math.min(12, amount * 0.4), 0.1, 0.1, 0.12, 6);
    if (mine) {
      this.fx.shake = Math.min(1, this.fx.shake + impact * 0.03);
      if (amount > 26) this.player.hurt((amount - 26) * 0.45);
      if (amount > 4 && navigator.vibrate) navigator.vibrate(Math.min(80, amount * 2));
    }
    if (v.health <= 0 && v.burn < 0) {
      v.health = 0;
      v.burn = 4.2;
      if (mine) this.message('Hoří! Vyskoč!', 'bad');
    }
  }

  explode(v: Vehicle) {
    if (v.wreck) return;
    v.wreck = true;
    v.burn = -1;
    v.health = 0;
    v.siren = false;
    v.idle = 0;
    this.stats.wrecked++;
    const d = dist(v.x, v.z, this.camX, this.camZ);
    this.fx.explosion(v.x, v.z);
    this.fx.shake = Math.max(this.fx.shake, clamp(1 - d / 60, 0, 1));
    this.audio.explosion(d);
    this.renderer.addSplat(v.x, v.z, 4.2, [0.03, 0.03, 0.03], 0.6);
    if (v.driver === 'player') {
      this.player.exit(true);
      this.player.hurt(100);
    }
    v.driver = 'none';
    v.ai = null;
    v.throttle = v.brake = v.steer = 0;
    for (const o of this.vehicles) {
      if (o === v) continue;
      const od = dist(o.x, o.z, v.x, v.z);
      if (od > 9) continue;
      const k = 1 - od / 9;
      o.vx += ((o.x - v.x) / (od || 1)) * 12 * k;
      o.vz += ((o.z - v.z) / (od || 1)) * 12 * k;
      o.w += rnd(-4, 4) * k;
      this.damageVehicle(o, 65 * k, (o.x + v.x) / 2, (o.z + v.z) / 2, 10 * k);
    }
    for (const p of this.peds.list) {
      const pd = dist(p.x, p.z, v.x, v.z);
      if (pd < 9) this.peds.knock(p, ((p.x - v.x) / (pd || 1)) * 9, ((p.z - v.z) / (pd || 1)) * 9);
      else if (pd < 30) this.peds.scare(p, v.x, v.z, 6);
    }
    if (!this.player.vehicle && !this.over) {
      const pd = dist(this.player.x, this.player.z, v.x, v.z);
      if (pd < 8) this.player.hurt(70 * (1 - pd / 8), ((this.player.x - v.x) / (pd || 1)) * 9, ((this.player.z - v.z) / (pd || 1)) * 9);
    }
    this.wanted.crime(20, v.x, v.z);
  }

  // ---------- the marker ----------
  shoot(x: number, z: number, a: number, owner: Vehicle | null) {
    const color = pick(PAINT);
    const j = a + rnd(-0.025, 0.025);
    this.shots.push({ x, z, vx: Math.cos(j) * 46 + (owner?.vx ?? 0) * 0.5, vz: Math.sin(j) * 46 + (owner?.vz ?? 0) * 0.5, life: 0.75, owner, color });
    this.audio.shoot();
    this.fx.flash(x, z, 4, color, 1.2, 0.08);
  }

  private updateShots(dt: number) {
    let n = 0;
    for (const s of this.shots) {
      s.life -= dt;
      let done = s.life <= 0;
      for (let k = 0; k < 3 && !done; k++) {
        s.x += (s.vx * dt) / 3;
        s.z += (s.vz * dt) / 3;
        done = this.hitTest(s);
      }
      if (!done) this.shots[n++] = s;
      else if (s.life <= 0) this.renderer.addSplat(s.x, s.z, rnd(0.35, 0.6), s.color, 0.85);
    }
    this.shots.length = n;
  }

  private hitTest(s: Shot): boolean {
    const d = dist(s.x, s.z, this.camX, this.camZ);
    const burst = (y: number) => {
      this.fx.bits(s.x, y, s.z, 8, s.color[0], s.color[1], s.color[2], 3.5);
      this.renderer.addSplat(s.x + rnd(-0.3, 0.3), s.z + rnd(-0.3, 0.3), rnd(0.5, 0.85), s.color, 0.85);
      this.audio.splat(d);
    };
    for (const v of this.vehicles) {
      if (v === s.owner || Math.abs(v.x - s.x) > 6 || Math.abs(v.z - s.z) > 6 || v.distanceTo(s.x, s.z) > 0.12) continue;
      burst(1.1);
      v.paint++;
      this.stats.painted++;
      v.color = [lerp(v.color[0], s.color[0], 0.42), lerp(v.color[1], s.color[1], 0.42), lerp(v.color[2], s.color[2], 0.42)];
      if (v.driver === 'cop') {
        v.blind = 3.5;
        this.wanted.crime(28, v.x, v.z, true);
      } else {
        if (v.driver === 'ai') v.horn = 0.5;
        this.wanted.crime(v.type === 'policie' ? 30 : 4, v.x, v.z, v.type === 'policie');
      }
      return true;
    }
    for (const p of this.peds.list) {
      if (p.state === 'down' || Math.abs(p.x - s.x) > 1 || dist(p.x, p.z, s.x, s.z) > 0.55) continue;
      burst(1.3);
      p.shirt = [...s.color];
      if (p.cop) this.wanted.crime(35, p.x, p.z, true);
      else {
        this.peds.scare(p, this.player.x, this.player.z, 4);
        this.peds.speak(p, PAINTED);
        this.wanted.crime(8, p.x, p.z);
      }
      return true;
    }
    if (this.city.col.solid(s.x, s.z, 0.1)) {
      burst(1);
      return true;
    }
    return false;
  }

  // ---------- police and hospital ----------
  arrest() {
    if (this.over) return;
    this.stats.busted++;
    this.over = { kind: 'police', t: 4.2, line: pick(BUSTED) };
    this.audio.fail();
  }

  die() {
    if (this.over) return;
    this.stats.wasted++;
    this.over = { kind: 'hospital', t: 4.2, line: pick(WASTED) };
    this.audio.fail();
  }

  private respawn() {
    const kind = this.over!.kind;
    this.over = null;
    const v = this.player.vehicle;
    if (v) {
      this.player.vehicle = null;
      v.driver = 'none';
      v.throttle = v.brake = v.steer = 0;
    }
    if (this.missions.active) this.missions.fail(kind === 'police' ? 'Sebrali tě.' : 'Skončil jsi v nemocnici.');
    this.wanted.clear();
    this.peds.list = this.peds.list.filter((p) => !p.cop);
    for (const c of [...this.vehicles]) if (c.type === 'policie' && c.parkSpot < 0 && dist(c.x, c.z, this.player.x, this.player.z) < 60) this.removeVehicle(c);
    const at = this.city.places[kind === 'police' ? 'policie' : 'nemocnice'];
    this.player.place(at.x, at.z + 1.5);
    const fee = Math.min(this.player.money, Math.max(100, Math.round(this.player.money * 0.1 / 10) * 10));
    this.player.money -= fee;
    this.stats.fines += fee;
    if (fee) this.message(`${kind === 'police' ? 'Pokuta' : 'Regulační poplatek'}: −${fee.toLocaleString('cs-CZ')} Kč`, 'bad');
    this.snapCamera();
    this.save();
  }

  // ---------- one step ----------
  update(dt: number) {
    const input = this.input;
    for (const t of this.toasts) t.t -= dt;
    this.toasts = this.toasts.filter((t) => t.t > 0);
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
    if (this.dialog) {
      input.pressed.clear();
      this.audio.update({ speed: null, throttle: 0, heavy: false, slide: 0, siren: Infinity });
      return;
    }
    this.time += dt;
    this.clock = (this.clock + dt) % 1440;
    this.weather(dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.3);

    const p = this.player;
    if (this.over) {
      this.over.t -= dt;
      input.gas = input.brake = input.steer = 0;
      input.moveX = input.moveZ = 0;
      input.shoot = false;
      input.pressed.clear();
      if (this.over.t <= 0) this.respawn();
    }
    if (input.pressed.has('enter')) p.toggleCar();
    if (input.pressed.has('horn') && p.vehicle) this.honk(p.vehicle);
    if (input.pressed.has('radio') && p.vehicle) this.message(`📻 ${this.audio.cycleStation()}`, 'info');
    input.pressed.clear();
    if (input.shoot) p.shoot();

    p.update(dt);
    this.traffic.update(dt);
    this.wanted.update(dt);
    this.rail.update(dt);
    this.updateVehicles(dt);
    this.peds.update(dt);
    this.runOver();
    this.updateShots(dt);
    this.coffin?.update(dt, this);
    this.lakovna();
    if (!this.over) this.missions.update(dt);
    this.stats.km += (p.speed * dt) / 1000;
    this.emitters(dt);
    this.fx.update(dt);
    this.updateNews(dt);
    this.updateCamera(dt);
    this.updateAudio();
  }

  private weather(dt: number) {
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.rain = !this.rain && Math.random() < 0.4;
      this.weatherTimer = this.rain ? rnd(50, 90) : rnd(90, 180);
      if (this.rain) this.news('Počasí: prší. Meteorologové jsou překvapeni, že to tentokrát vyšlo.');
    }
    this.wet = clamp(this.wet + (this.rain ? dt * 0.09 : -dt * 0.03), 0, 1);
  }

  private honk(v: Vehicle) {
    if (v.type === 'policie' || v.type === 'sanitka' || v.type === 'hasici') {
      v.siren = !v.siren;
      return;
    }
    this.audio.fanfare(v.spec.len > 6);
    this.peds.honked(v.x, v.z);
  }

  private surface(x: number, z: number): Surf {
    const ix = clamp(Math.floor(x), 0, 799), iz = clamp(Math.floor(z), 0, 799);
    return this.city.surf[iz * 800 + ix] as Surf;
  }

  private updateVehicles(dt: number) {
    const list = this.vehicles;
    for (const v of list) {
      v.idle += dt;
      if (v.blind > 0) v.blind -= dt;
      if (v.horn > 0) {
        if (v.horn > 0.4 && dist(v.x, v.z, this.camX, this.camZ) < 40) this.audio.horn(v.spec.len > 6);
        v.horn -= dt;
      }
      if (!v.asleep) {
        v.integrate(dt, this.surface(v.x, v.z), this.wet);
        const hit = v.collideStatic(this.city.col);
        if (hit.impact > 6) this.crashDamage(v, (hit.impact - 6) * 2.2, hit.x, hit.z, hit.impact);
        v.x = clamp(v.x, 12, 788);
        v.z = clamp(v.z, 12, 786);
        this.skid(v);
      } else v.skidL = v.skidR = null;
    }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (a.asleep && b.asleep) continue;
        const hit = collideCars(a, b);
        if (hit.impact <= 0) continue;
        const mine = a === this.player.vehicle ? b : b === this.player.vehicle ? a : null;
        if (hit.impact > 4) {
          const total = a.spec.mass + b.spec.mass;
          this.crashDamage(a, (hit.impact - 4) * 3.4 * (b.spec.mass / total), hit.x, hit.z, hit.impact);
          this.crashDamage(b, (hit.impact - 4) * 3.4 * (a.spec.mass / total), hit.x, hit.z, hit.impact);
          if (mine) this.wanted.crime(mine.type === 'policie' ? 25 : Math.min(9, hit.impact), hit.x, hit.z, mine.driver === 'cop');
        }
        if (mine && mine.driver === 'ai' && hit.impact > 2.5) {
          mine.horn = 0.9;
          if (mine.ai) mine.ai.ignore = Math.min(mine.ai.ignore, 0);
        }
      }
    }
    for (const v of [...list]) {
      if (v.burn >= 0) {
        v.burn -= dt;
        const c = Math.cos(v.a), s = Math.sin(v.a);
        const front = v.spec.len * 0.3;
        this.fx.fire(v.x + c * front, 1, v.z + s * front, 0.8);
        if (Math.random() < 0.3) this.fx.smoke(v.x + c * front, 1.5, v.z + s * front, 0.1, 0.8, 2.2, 0.6);
        if (v.burn <= 0) this.explode(v);
      } else if (v.health < 55 && Math.random() < (v.wreck ? 0.05 : (55 - v.health) / 260)) {
        const c = Math.cos(v.a), s = Math.sin(v.a);
        const front = v.spec.len * 0.34;
        this.fx.smoke(v.x + c * front, 1, v.z + s * front, v.health < 30 ? 0.14 : 0.55, 0.45, 1.5, 0.5);
      }
    }
  }

  private crashDamage(v: Vehicle, amount: number, x: number, z: number, impact: number) {
    const last = this.hitCooldown.get(v) ?? -9;
    if (this.time - last < 0.25) return;
    this.hitCooldown.set(v, this.time);
    this.damageVehicle(v, amount, x, z, impact);
  }

  private skid(v: Vehicle) {
    const hard = v.slide > 3.6 || (v.handbrake && v.speed > 7) || (v.braking && v.speed > 14);
    if (!hard || dist(v.x, v.z, this.camX, this.camZ) > 80) {
      v.skidL = v.skidR = null;
      return;
    }
    const c = Math.cos(v.a), s = Math.sin(v.a);
    const back = -v.spec.len * 0.32, side = v.spec.wid * 0.4;
    const l: [number, number] = [v.x + c * back + s * side, v.z + s * back - c * side];
    const r: [number, number] = [v.x + c * back - s * side, v.z + s * back + c * side];
    const off = this.surface(v.x, v.z) === Surf.Grass || this.surface(v.x, v.z) === Surf.Field;
    if (v.skidL && v.skidR && dist(l[0], l[1], v.skidL[0], v.skidL[1]) > 0.45) {
      this.renderer.addSkid(v.skidL[0], v.skidL[1], l[0], l[1], 0.24, off ? 0.3 : 0.45);
      this.renderer.addSkid(v.skidR![0], v.skidR![1], r[0], r[1], 0.24, off ? 0.3 : 0.45);
      v.skidL = l;
      v.skidR = r;
      if (off) this.fx.dust(l[0], l[1], 0.45, 0.36, 0.24);
      else if (Math.random() < 0.35) this.fx.smoke(r[0], 0.3, r[1], 0.75, 0.35, 0.7, 0.3);
    } else if (!v.skidL) {
      v.skidL = l;
      v.skidR = r;
    }
  }

  private runOver() {
    for (const v of this.vehicles) {
      const sp = v.speed;
      if (sp < 2.8) continue;
      for (const p of this.peds.list) {
        if (p.state === 'down' || Math.abs(p.x - v.x) > 6 || Math.abs(p.z - v.z) > 6 || v.distanceTo(p.x, p.z) > 0.32) continue;
        if (sp < 4.5) {
          const dx = p.x - v.x, dz = p.z - v.z, d = Math.hypot(dx, dz) || 1;
          p.x += (dx / d) * 0.25;
          p.z += (dz / d) * 0.25;
          this.peds.scare(p, v.x, v.z, 2);
          continue;
        }
        this.peds.knock(p, v.vx, v.vz);
        this.audio.thud();
        if (v === this.player.vehicle) {
          this.fx.shake = Math.min(1, this.fx.shake + 0.18);
          this.wanted.crime(p.cop ? 55 : 17, p.x, p.z, p.cop);
        }
      }
    }
  }

  private lakovna() {
    const p = this.player;
    const v = p.vehicle;
    const at = this.city.places.lakovna;
    const near = !!v && dist(v.x, v.z, at.x, at.z) < 4.5 && v.speed < 2;
    if (!near) {
      this.painting = false;
      return;
    }
    if (this.painting || v!.tag === 'starosta') return;
    const worth = this.wanted.stars > 0 || v!.health < 90;
    if (!worth) return;
    this.painting = true;
    if (p.money < 300) {
      this.message('Lakovna: „Na sekeru nestříkám. Tři stovky, nebo nic.“', 'bad');
      return;
    }
    p.money -= 300;
    v!.health = 100;
    v!.burn = -1;
    v!.paint = 0;
    v!.color = pick(v!.spec.colors).slice() as [number, number, number];
    this.wanted.clear();
    this.audio.coin();
    this.message('Přelakováno za 300 Kč. Teď jsi úplně jinej člověk.', 'good');
    this.save();
  }

  private emitters(dt: number) {
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.22;
      for (const [x, y, z] of this.city.smoke) if (Math.abs(x - this.camX) < 45 && Math.abs(z - this.camZ) < 45 && Math.random() < 0.3) this.fx.smoke(x, y, z, 0.7, 0.45, 3, 0.32);
    }
    for (const [x, y, z] of this.city.fountains) if (Math.abs(x - this.camX) < 40 && Math.abs(z - this.camZ) < 40) for (let i = 0; i < 2; i++) this.fx.water(x, y, z);
    this.missions.gnomes.size < this.city.gnomes.length && this.city.gnomes.forEach((g, i) => {
      if (!this.missions.gnomes.has(i) && Math.abs(g.x - this.camX) < 35 && Math.abs(g.z - this.camZ) < 35 && Math.random() < dt * 5)
        this.fx.add({ x: g.x + rnd(-0.5, 0.5), y: rnd(0.3, 1.4), z: g.z + rnd(-0.5, 0.5), vy: 0.6, life: 0.6, size: 0.1, r: 3, g: 2.3, b: 0.7, a: 1, kind: 1 });
    });
  }

  private updateNews(dt: number) {
    const stars = this.wanted.stars;
    if (stars >= 3 && this.starsWere < 3) this.news(pick(NEWS_STARS), 2);
    this.starsWere = stars;
    for (const n of this.newsQueue) n.delay -= dt;
    this.newsTimer -= dt;
    if (this.ticker && (this.ticker.t -= dt) <= 0) this.ticker = null;
    if (this.ticker) return;
    const i = this.newsQueue.findIndex((n) => n.delay <= 0);
    if (i >= 0) {
      this.ticker = { text: this.newsQueue.splice(i, 1)[0].text, t: 9 };
      this.newsTimer = Math.max(this.newsTimer, 30);
    } else if (this.newsTimer <= 0) {
      this.newsTimer = rnd(45, 75);
      if (this.player.vehicle && this.audio.station < 3) this.ticker = { text: pick(NEWS_IDLE), t: 9 };
    }
  }

  private updateAudio() {
    const v = this.player.vehicle;
    let siren = Infinity;
    for (const c of this.vehicles) if (c.siren) siren = Math.min(siren, dist(c.x, c.z, this.camX, this.camZ));
    this.audio.update({
      speed: v ? v.forwardSpeed : null,
      throttle: v ? Math.max(v.throttle, v.brake * (v.forwardSpeed < -0.5 ? 1 : 0)) : 0,
      heavy: !!v && (v.spec.len > 6 || v.type === 'traktor'),
      slide: v ? v.slide : 0,
      siren,
    });
  }

  snapCamera() {
    this.camX = this.player.x;
    this.camZ = this.player.z;
  }

  private updateCamera(dt: number) {
    const p = this.player;
    const v = p.vehicle;
    const lead = v ? 0.42 : 0.25;
    const tx = p.x + clamp(p.vx * lead, -15, 15);
    const tz = p.z + clamp(p.vz * lead, -15, 15);
    this.camX = damp(this.camX, tx, 5, dt);
    this.camZ = damp(this.camZ, tz, 5, dt);
    if (dist(this.camX, this.camZ, p.x, p.z) > 26) this.snapCamera();
    const want = v ? 30 + Math.min(20, v.speed * 0.6) : 24;
    this.span = damp(this.span, want, 1.6, dt);
  }

  // ---------- drawing ----------
  private env(): Env {
    const h = this.clock / 60;
    const night = h > 12 ? smoothstep(18.6, 20.6, h) : 1 - smoothstep(4.8, 6.8, h);
    const warm = (1 - night) * (h > 12 ? smoothstep(15.5, 18.2, h) : 1 - smoothstep(6.5, 9, h));
    const mix3 = (day: number[], dusk: number[], dark: number[]) =>
      [0, 1, 2].map((i) => lerp(lerp(day[i], dusk[i], warm), dark[i], night)) as [number, number, number];
    const wet = this.wet;
    const sunDir = mix3([-0.45, 0.72, 0.52], [-0.68, 0.5, 0.5], [-0.3, 0.85, 0.42]);
    const len = Math.hypot(...sunDir);
    sunDir[0] /= len; sunDir[1] /= len; sunDir[2] /= len;
    const dim = 1 - 0.42 * wet * (1 - night);
    const sunCol = mix3([0.95, 0.87, 0.72], [1.04, 0.69, 0.42], [0.2, 0.26, 0.42]).map((c) => c * dim) as [number, number, number];
    return {
      sunDir,
      sunCol,
      skyCol: mix3([0.46, 0.53, 0.68], [0.42, 0.42, 0.6], [0.16, 0.2, 0.34]),
      groundCol: mix3([0.34, 0.3, 0.27], [0.3, 0.24, 0.22], [0.09, 0.09, 0.13]),
      fogCol: mix3([0.62, 0.68, 0.78], [0.66, 0.54, 0.54], [0.05, 0.07, 0.12]),
      tint: mix3([1.02, 1, 0.98], [1.05, 0.99, 0.94], [0.96, 0.98, 1.06]),
      night,
      wet,
      sat: 1.1 - 0.16 * wet,
      bloom: lerp(lerp(0.55, 0.7, warm), 1, night),
    };
  }

  frame(): Frame {
    const env = this.env();
    const p = this.player;
    const v = p.vehicle;
    const reach = this.span * 1.9 + 24;
    const cx = this.camX, cz = this.camZ;
    const near = (x: number, z: number, r = reach) => Math.abs(x - cx) < r && Math.abs(z - cz) < r;
    const night = env.night;
    const lightsOn = night > 0.3 || this.wet > 0.45 ? 1 : 0;
    const lights = this.lights;
    const parts = this.particles;
    lights.clear();
    parts.clear();
    for (const m of Object.values(this.inst.vehicles)) m.n = 0;
    this.inst.person.n = this.inst.gnome.n = this.inst.statue.n = this.inst.coffin.n = 0;

    const put = (it: Instanced, ...f: number[]) => {
      if ((it.n + 1) * 16 > it.data.length) return;
      const o = it.n * 16;
      it.data.fill(0, o, o + 16);
      it.data.set(f, o);
      it.n++;
    };
    const point = (x: number, z: number, r: number, c: [number, number, number], i: number) => lights.push(x, z, r, 0, c[0], c[1], c[2], i, 0, 0, 0, 0);
    const cone = (x: number, z: number, r: number, c: [number, number, number], i: number, dx: number, dz: number, cos: number) =>
      lights.push(x, z, r, 1, c[0], c[1], c[2], i, dx, dz, cos, 0);

    if (night > 0.04) for (const l of this.city.lamps) if (near(l.x, l.z, reach + 10)) point(l.x, l.z, l.r, l.c, l.i * night);

    for (const c of this.vehicles) {
      if (!near(c.x, c.z)) continue;
      const on = lightsOn && c.driver !== 'none' && !c.wreck ? 1 : 0;
      const beacon = c.siren ? 1 : 0;
      put(this.inst.vehicles[c.type], c.x, 0, c.z, c.a, c.color[0], c.color[1], c.color[2], c.wreck ? 0.95 : (100 - c.health) * 0.0032,
        on, c.braking, beacon, c.roll);
      const fx = Math.cos(c.a), fz = Math.sin(c.a);
      if (on) {
        cone(c.x + fx * (c.spec.len / 2), c.z + fz * (c.spec.len / 2), 17, [1, 0.92, 0.76], 0.5 + 0.75 * night, fx, fz, 0.86);
        if (night > 0.3) point(c.x - fx * (c.spec.len / 2 + 0.5), c.z - fz * (c.spec.len / 2 + 0.5), 3.2, [1, 0.1, 0.05], c.braking ? 0.9 : 0.4);
      }
      if (beacon) {
        const blue = (this.time * 2.4) % 1 < 0.5;
        point(c.x, c.z, 13, blue ? [0.1, 0.35, 1] : [1, 0.12, 0.08], 0.8 + 1.2 * night);
      }
      if (c.burn >= 0) point(c.x, c.z, 10, [1, 0.5, 0.15], 1.2 + Math.random() * 0.5);
    }
    for (const c of this.rail.cars) {
      if (!near(c.x, c.z, reach + 8)) continue;
      const col: [number, number, number] = c.type === 'loco' ? [0.16, 0.34, 0.62] : c.type === 'wagon' ? (c.color ?? [0.5, 0.4, 0.3]) : [0.84, 0.13, 0.1];
      const a = c.a + (c.flip ? Math.PI : 0);
      put(this.inst.vehicles[c.type], c.x, c.z === RAIL_Z ? 0.2 : 0, c.z, a, col[0], col[1], col[2], 0, lightsOn, 0, 0, 0);
      if (lightsOn && (c.type === 'loco' || (c.type === 'tram' && !c.flip))) {
        const fx = Math.cos(a), fz = Math.sin(a);
        cone(c.x + fx * 4, c.z + fz * 4, 20, [1, 0.94, 0.8], night, fx, fz, 0.88);
      }
      if (lightsOn && c.type !== 'wagon') point(c.x, c.z, 5.5, [1, 0.85, 0.55], 0.55 * night);
    }
    const lying = (it: number) => (it ? 1 : 0);
    for (const o of this.peds.list) {
      if (!near(o.x, o.z)) continue;
      put(this.inst.person, o.x, 0, o.z, o.a, o.shirt[0], o.shirt[1], o.shirt[2], o.phase, o.trousers[0], o.trousers[1], o.trousers[2], lying(o.state === 'down' ? 1 : 0), o.hair[0], o.hair[1], o.hair[2], o.swing);
    }
    if (!v && !this.attracting) {
      put(this.inst.person, p.x, 0, p.z, p.a, 0.86, 0.13, 0.1, p.phase, 0.14, 0.19, 0.34, lying(p.down > 0 || this.over ? 1 : 0), 0.3, 0.18, 0.08, p.swing);
      if (night > 0.2) point(p.x, p.z, 5.5, [0.8, 0.85, 1], 0.4 * night);
    }
    const gold: [number, number, number] = [1, 0.74, 0.16];
    this.city.gnomes.forEach((g, i) => {
      if (!this.missions.gnomes.has(i) && near(g.x, g.z)) put(this.inst.gnome, g.x, Math.abs(Math.sin(this.time * 2 + i)) * 0.12, g.z, this.time * 1.4 + i, gold[0], gold[1], gold[2], 0);
    });
    if (this.statue) put(this.inst.statue, this.statue.x, 0, this.statue.z, Math.PI * 0.75, gold[0], gold[1], gold[2], 0);
    const cf = this.coffin;
    if (cf) {
      put(this.inst.coffin, cf.box.x, cf.box.y, cf.box.z, cf.box.a, 1, 1, 1, 0, 0, 0, 0, cf.loaded ? cf.car.roll : 0);
      if (!cf.loaded) {
        const u = cf.uncle;
        put(this.inst.person, u.x, u.y, u.z, u.a, 0.07, 0.07, 0.09, 0, 0.07, 0.07, 0.09, 1, 0.82, 0.82, 0.84, 0);
      }
    }

    for (const f of this.fx.flashes) point(f.x, f.z, f.r, f.c, (f.i * f.life) / f.max);
    this.fx.write(parts);
    for (const s of this.shots) parts.push(s.x, 1.15, s.z, 0.17, s.color[0] * 1.6, s.color[1] * 1.6, s.color[2] * 1.6, 1, 3, 0, 0, 0);
    if (this.wet > 0.2 && this.rain) {
      const n = Math.floor(520 * this.wet);
      const r = this.span * 0.95 + 6;
      for (let i = 0; i < n; i++) {
        const hx = ((i * 0.61803) % 1) * 2 - 1, hz = ((i * 0.75488) % 1) * 2 - 1;
        const fall = ((this.time * 1.5 + i * 0.137) % 1) * 16;
        parts.push(cx + hx * r - fall * 0.12, 16 - fall, cz + hz * r, 0.55, 0.7, 0.78, 0.95, 0.3, 2, -0.12, 1, 0.02);
      }
    }

    const markers = this.markerList;
    markers.length = 0;
    if (!this.attracting) this.missions.markers(markers);
    if (!v && !this.over && !this.attracting) markers.push({ x: p.x, z: p.z, r: 0.85, h: 0.04, color: [0.5, 0.55, 0.6] });
    if (this.coffin && !this.coffin.loaded && this.coffin.loading > 0) markers.push({ x: this.coffin.box.x, z: this.coffin.box.z, r: 3 - this.coffin.loading * 1.4, h: 0.3, color: [1, 1, 1] });

    const shake = this.fx.shake * this.fx.shake;
    const aspect = this.renderer.canvas.clientWidth / Math.max(1, this.renderer.canvas.clientHeight);
    return {
      time: this.time % (TAU * 1000),
      env,
      targetX: cx,
      targetZ: cz,
      span: this.span * (aspect < 1 ? 0.8 : 1),
      shakeX: (Math.random() - 0.5) * shake * 1.6,
      shakeZ: (Math.random() - 0.5) * shake * 1.6,
      playerX: p.x,
      playerY: 1,
      playerZ: p.z,
      lights,
      particles: parts,
      markers,
      damage: clamp(this.damageFlash + (p.health < 25 ? 0.25 + 0.1 * Math.sin(this.time * 5) : 0), 0, 1),
      gray: this.over ? clamp((4.2 - this.over.t) * 0.8, 0, 1) : 0,
    };
  }
}
