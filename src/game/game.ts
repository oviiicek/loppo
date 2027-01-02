/** the whole simulation: everything that moves, and what one frame of it looks like */
import { Audio } from '../audio/audio.ts';
import { Voices, type Speech, type VoiceOpts } from '../audio/voice.ts';
import type { VehicleType } from '../entities/models.ts';
import { WIDE } from '../entities/doors.ts';
import { paint, type Outfit } from '../entities/outfits.ts';
import { Piece, Slot } from '../entities/people.ts';
import type { PigeonPose } from '../entities/pigeon.ts';
import { HELD, type WeaponId } from '../entities/weapons.ts';
import { Batch, type Env, type Frame, type Instanced, type Marker, type Renderer } from '../gfx/renderer.ts';
import { clamp, damp, dist, lerp, smoothstep, TAU } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import * as store from '../core/store.ts';
import type { City } from '../world/city.ts';
import { inVillage, RAIL_Z, Surf } from '../world/layout.ts';
import type { Coffin } from './coffin.ts';
import { Fx } from './fx.ts';
import { Fireworks } from './fireworks.ts';
import { Arms, SLOTS } from './arms.ts';
import { Act, type Body } from './body.ts';
import { bones, hand, pose } from './bones.ts';
import { Doors } from './doors.ts';
import type { PlaceId } from '../ui/places.ts';
import { BAIL, BUSTED, CAR_QUIPS, clean, NARR, NEWS_RAIN, NEWS_SHOOTING, NEWS_STARS, PAINTED, STATION_LINES, WASTED, type Line, type Party, type VoiceId } from './dialogue.ts';
import { Focus } from './focus.ts';
import { Gas } from './gas.ts';
import { Goods, type PickupId } from './goods.ts';
import { Missions } from './missions.ts';
import { Moles } from './moles.ts';
import { Peds, type Ped } from './peds.ts';
import { Pigeons } from './pigeons.ts';
import { Player } from './player.ts';
import { Wanted } from './police.ts';
import { Rail } from './rail.ts';
import { ALARM, CHAT, REACT, sayTime, Street, YOU } from './street.ts';
import { Traffic } from './traffic.ts';
import { collideCars, Vehicle, type CarType } from './vehicle.ts';

export type Press = 'enter' | 'horn' | 'radio' | 'weapon' | 'talk' | 'fart' | `slot${number}`;

export interface Controls {
  steer: number;
  gas: number;
  brake: number;
  handbrake: boolean;
  moveX: number;
  moveZ: number;
  shoot: boolean;
  /** the legs as hard as they go */
  run: boolean;
  /** one-off presses, emptied every step */
  pressed: Set<Press>;
}

export interface Instances {
  vehicles: Record<VehicleType, Instanced>;
  man: Instanced;
  woman: Instanced;
  /** in a hand, and lying about town */
  held: Record<WeaponId, Instanced | null>;
  loose: Record<PickupId, Instanced | null>;
  gnome: Instanced;
  statue: Instanced;
  coffin: Instanced;
  mole: Instanced;
  helmet: Instanced;
  pigeon: Record<PigeonPose, Instanced>;
}

/** puts somebody into the picture, with what he holds in his right hand */
export type DrawPerson = (b: Body, look: Outfit, x: number, y: number, z: number, held?: WeaponId | null, glow?: number) => void;

export interface Toast { text: string; kind: 'good' | 'bad' | 'info'; t: number }
export interface Banner { title: string; sub: string; kind: 'good' | 'bad' | 'info'; t: number }
/** a line of a conversation; rate nudges the pitch of a passer-by */
export type Spoken = Line & { rate?: number };
interface Shot { x: number; z: number; vx: number; vz: number; life: number; owner: Vehicle | null; color: [number, number, number] }

const PAINT: [number, number, number][] = [[1, 0.18, 0.55], [0.2, 0.95, 0.3], [0.15, 0.6, 1], [1, 0.78, 0.08], [0.72, 0.28, 1]];
/** a car that goes up this many seconds after the hero had a hand in it is his doing; what others do to it later is not */
const BLAME = 15;
/** the colour a thing glows in, where it is not a weapon */
const LOOT_GLOW: Partial<Record<PickupId, [number, number, number]>> = { vest: [0.25, 0.6, 1], kebab: [0.55, 0.95, 0.2] };

export class Game {
  /** whether the hero is in the village, once known */
  private village: boolean | null = null;
  readonly city: City;
  readonly renderer: Renderer;
  readonly audio: Audio;
  readonly input: Controls;
  private inst: Instances;
  vehicles: Vehicle[] = [];
  readonly player: Player;
  readonly doors: Doors;
  readonly peds: Peds;
  readonly street: Street;
  readonly traffic: Traffic;
  readonly rail: Rail;
  readonly wanted: Wanted;
  readonly missions: Missions;
  readonly fx = new Fx();
  readonly voices: Voices;
  readonly arms: Arms;
  readonly focus: Focus;
  readonly goods: Goods;
  readonly gas: Gas;
  readonly newYear: Fireworks;
  readonly moles: Moles;
  readonly pigeons: Pigeons;
  /** the night the calendar in the phone brings: rockets over the square, or null for any other day */
  party: Party | null = null;
  /** the ironmonger's counter is open and the town waits */
  shop = false;
  /** somewhere a passer-by pointed to */
  waypoint: { x: number; z: number; label: string; t: number } | null = null;
  private shotNews = -999;
  private quipAt = -999;
  coffin: Coffin | null = null;

  /** true while the town is only the backdrop of the main menu */
  attracting = false;
  private attractTime = 0;
  time = 0;
  /** minutes after midnight */
  clock = 17 * 60 + 5;
  wet = 0;
  private rain = false;
  /** it rains so much that whoever has an umbrella puts it up */
  get pours() {
    return this.rain && this.wet > 0.12;
  }
  private weatherTimer = 100;

  dialog: { lines: Spoken[]; i: number; done?: () => void; scene?: PlaceId; with?: Ped } | null = null;
  narration: ReturnType<Voices['say']> = null;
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
  stats = { knocked: 0, stolen: 0, wrecked: 0, painted: 0, km: 0, busted: 0, wasted: 0, fines: 0, killed: 0 };

  constructor(city: City, renderer: Renderer, inst: Instances, audio: Audio, input: Controls) {
    this.city = city;
    this.renderer = renderer;
    this.inst = inst;
    this.audio = audio;
    this.input = input;
    this.player = new Player(this);
    this.doors = new Doors(this);
    this.peds = new Peds(this);
    this.street = new Street(this);
    this.traffic = new Traffic(this);
    this.rail = new Rail(this);
    this.wanted = new Wanted(this);
    this.missions = new Missions(this);
    this.voices = new Voices(audio);
    audio.radio.hush = () => (this.voices.speaking('radio') ? 2 : this.voices.talking ? 1 : 0);
    this.arms = new Arms(this);
    this.focus = new Focus(this);
    this.goods = new Goods(this);
    this.gas = new Gas(this);
    this.newYear = new Fireworks(this);
    this.moles = new Moles(this);
    this.pigeons = new Pigeons(this);
  }

  // ---------- life cycle ----------
  static hasSave() {
    return !!store.load('kseft.save');
  }

  /** empty the streets and forget everything that was going on */
  private reset() {
    this.missions.abort();
    this.fx.clear();
    this.coffin = null;
    this.statue = null;
    this.vehicles = [];
    this.doors.reset();
    this.peds.reset();
    this.street.reset();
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
    this.stats = { knocked: 0, stolen: 0, wrecked: 0, painted: 0, km: 0, busted: 0, wasted: 0, fines: 0, killed: 0 };
    this.arms.reset();
    this.focus.reset();
    this.village = null;
    this.goods.reset();
    this.gas.reset();
    this.newYear.reset();
    this.moles.reset();
    this.pigeons.reset();
    this.player.armor = 0;
    this.player.stamina = 1;
    this.player.winded = false;
    this.voices.stop();
    this.shop = false;
    this.waypoint = null;
    this.shotNews = this.quipAt = -999;
  }

  begin(continueSaved: boolean) {
    this.reset();
    this.attracting = false;
    this.audio.quiet = false;
    this.audio.radio.rewind();
    this.missions.done.clear();
    this.missions.gnomes.clear();
    this.player.money = 0;
    this.clock = 17 * 60 + 5;
    this.wet = 0;
    this.rain = false;
    let at = { x: 236.5, z: 310.2 };
    if (continueSaved) {
      try {
        const s = JSON.parse(store.load('kseft.save') ?? '{}');
        this.player.money = Number(s.money) || 0;
        for (const id of s.done ?? []) this.missions.done.add(String(id));
        for (const i of s.gnomes ?? []) this.missions.gnomes.add(Number(i));
        Object.assign(this.stats, s.stats ?? {});
        this.moles.load(s.moles);
        this.arms.load(s.arms);
        this.player.armor = clamp(Number(s.armor) || 0, 0, 100);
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
    this.pigeons.update(dt);
    this.emitters(dt);
    this.newYear.update(dt);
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
    store.save('kseft.save', JSON.stringify({ money: this.player.money, done: [...this.missions.done], gnomes: [...this.missions.gnomes], stats: this.stats, arms: this.arms.save(), armor: Math.round(this.player.armor), moles: this.moles.save() }));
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
    this.doors.forget(this.player);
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

  /** scene: the picture to talk in front of; street talk has none, but there is somebody he talks with */
  talk(lines: Spoken[], done?: () => void, scene?: PlaceId, other?: Ped) {
    this.focus.talker = null;
    this.dialog = lines.length ? { lines, i: 0, done, scene, with: other } : null;
    if (!this.dialog) done?.();
  }

  advanceDialog() {
    const d = this.dialog;
    if (!d) return;
    this.voices.stop('talk');
    if (++d.i < d.lines.length) return;
    this.dialog = null;
    d.done?.();
  }

  /**
   * Somebody in the street says something: a bubble, and a voice if near enough.
   * false: somebody else has the floor, so it goes unsaid. true: only the bubble.
   */
  bark(v: VoiceId, text: string, follow: () => { x: number; y: number; z: number } | null, o: VoiceOpts & { bad?: boolean; life?: number; prio?: number; flowing?: boolean } = {}): Speech | boolean {
    const at = follow();
    if (!at) return false;
    const d = dist(at.x, at.z, this.player.x, this.player.z);
    const heard = d <= 30 && !this.attracting;
    const prio = o.prio ?? CHAT;
    if (heard && !this.street.may(prio, o.flowing)) return false;
    this.fx.say(clean(text), follow, o.life ?? 1.4 + clean(text).length * 0.045, o.bad ? 'bad' : 'say', true);
    if (!heard) return true;
    const vol = clamp(1.15 - d / 30, 0.12, 1) * (o.vol ?? 1);
    const speech = this.voices.say(v, text, {
      ...o, ch: 'street', urgent: true, vol, pan: clamp((at.x - this.camX) / 16, -0.8, 0.8), fx: o.fx ?? 'street',
      // the further off, the duller it sounds
      cut: clamp(15000 - d * 430, 2800, 15000),
    });
    this.street.take(prio, speech, sayTime(clean(text)));
    this.street.note(text);
    return speech ?? true;
  }

  /** the hero thinking out loud */
  tonda(text: string, prio: number = REACT) {
    this.bark('tonda', text, () => ({ x: this.player.x, y: 2.8, z: this.player.z }), { prio, life: 1.8 + clean(text).length * 0.05 });
  }

  narrate(text: string, after?: ReturnType<Voices['say']>) {
    return (this.narration = this.voices.say('narr', text, { ch: 'narr', after }));
  }

  setWaypoint(at: { x: number; z: number }, label: string) {
    this.waypoint = { x: at.x, z: at.z, label, t: 90 };
  }

  showStatue(x: number, z: number) {
    this.statue = { x, z };
  }
  hideStatue() {
    this.statue = null;
  }

  carEntered(v: Vehicle) {
    const quips = CAR_QUIPS[v.type];
    const quip = quips ? this.street.next(quips) : '';
    this.message(quip ? `${v.spec.name} · ${clean(quip)}` : v.spec.name, 'info');
    if (quip && this.time - this.quipAt > 18 && Math.random() < 0.75 && this.street.may(REACT)) {
      this.quipAt = this.time;
      this.street.take(REACT, this.voices.say('tonda', quip, { ch: 'street', urgent: true }), sayTime(quip));
    }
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
      if (mine) {
        this.message('Hoří! Vyskoč!', 'bad');
        this.narrate(NARR.fire);
      }
    }
  }

  explode(v: Vehicle) {
    if (v.wreck) return;
    const his = this.time - v.blame < BLAME;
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
      if (his) o.blame = this.time;
      this.damageVehicle(o, 65 * k, (o.x + v.x) / 2, (o.z + v.z) / 2, 10 * k);
    }
    this.blastPeople(v.x, v.z, 9);
    if (!this.player.vehicle && !this.over) {
      const pd = dist(this.player.x, this.player.z, v.x, v.z);
      if (pd < 8) this.player.hurt(70 * (1 - pd / 8), ((this.player.x - v.x) / (pd || 1)) * 9, ((this.player.z - v.z) / (pd || 1)) * 9);
    }
    // two strangers may crash and burn as they like
    if (his) this.wanted.crime(20, v.x, v.z);
  }

  private blastPeople(x: number, z: number, radius: number) {
    let dead = 0;
    this.moles.blast(x, z, radius);
    this.pigeons.scare(x, z, 60);
    for (const p of this.peds.list) {
      if (p.state === 'dead') continue;
      const d = dist(p.x, p.z, x, z);
      if (d < radius) {
        const ux = (p.x - x) / (d || 1), uz = (p.z - z) / (d || 1);
        if (this.peds.damage(p, d < radius * 0.45 ? 120 : 30, ux * 9, uz * 9, 'blast') === 'dead') dead++;
      } else if (d < radius * 3.3) this.peds.scare(p, x, z, 6);
    }
    return dead;
  }

  /** a New Year's rocket goes off where it lands */
  fireworks(x: number, z: number) {
    const d = dist(x, z, this.camX, this.camZ);
    this.fx.explosion(x, z);
    for (const [r, g, b] of [[3.4, 0.5, 0.7], [0.5, 3.2, 0.9], [0.6, 1.3, 3.6], [3.4, 2.6, 0.4], [2.6, 0.7, 3.4]]) {
      for (let i = 0; i < 14; i++)
        this.fx.add({ x, y: 2.5, z, vx: rnd(-11, 11), vy: rnd(2, 13), vz: rnd(-11, 11), life: rnd(0.7, 1.5), size: rnd(0.14, 0.26), r, g, b, a: 1, kind: 1, gravity: 9, drag: 1.3 });
      this.fx.flash(x + rnd(-5, 5), z + rnd(-5, 5), 9, [r / 3.4, g / 3.4, b / 3.4], 1.6, rnd(0.4, 1.1));
    }
    this.fx.shake = Math.max(this.fx.shake, clamp(1 - d / 60, 0, 1));
    this.audio.explosion(d);
    this.audio.crackle(d);
    this.renderer.addSplat(x, z, 3.4, [0.03, 0.03, 0.03], 0.55);
    for (const o of [...this.vehicles]) {
      const od = dist(o.x, o.z, x, z);
      if (od > 7.5) continue;
      const k = 1 - od / 9;
      o.vx += ((o.x - x) / (od || 1)) * 11 * k;
      o.vz += ((o.z - z) / (od || 1)) * 11 * k;
      o.w += rnd(-4, 4) * k;
      o.blame = this.time;
      this.damageVehicle(o, 120 * k, (o.x + x) / 2, (o.z + z) / 2, 9 * k);
    }
    const dead = this.blastPeople(x, z, 7.5);
    const p = this.player;
    if (!p.vehicle && !this.over) {
      const pd = dist(p.x, p.z, x, z);
      if (pd < 6) p.hurt(60 * (1 - pd / 6), ((p.x - x) / (pd || 1)) * 9, ((p.z - z) / (pd || 1)) * 9);
    }
    this.gunfire(x, z, 14 + dead * 40);
  }

  /** bangs clear the street, make the news and interest the police */
  gunfire(x: number, z: number, heat: number) {
    this.moles.scare(x, z);
    this.pigeons.scare(x, z);
    this.peds.gunfire(x, z, heat > 10 ? 40 : 22);
    if (this.time - this.shotNews > 100) {
      this.shotNews = this.time;
      this.news(NEWS_SHOOTING, 5);
    }
    this.wanted.crime(heat, x, z);
  }

  /** bullets, shovels and the like against a car */
  shotCar(v: Vehicle, amount: number, x: number, z: number) {
    v.blame = this.time;
    this.damageVehicle(v, amount, x, z, 2);
    if (v.driver === 'cop') this.wanted.crime(26, v.x, v.z, true);
    else if (v.driver === 'ai') {
      this.wanted.crime(5, v.x, v.z);
      if (Math.random() < 0.25 || v.health < 55) this.bail(v);
      else v.horn = 0.6;
    } else this.wanted.crime(2, v.x, v.z);
  }

  /** the driver has had enough and gets out */
  private bail(v: Vehicle) {
    const { x, z, door } = this.doors.wayOut(v, 0);
    const out = this.peds.make(x, z);
    this.doors.leave(out, v, door);
    this.peds.scare(out, this.player.x, this.player.z, 7);
    this.peds.speak(out, BAIL, YOU);
    v.driver = 'none';
    v.ai = null;
    v.throttle = v.brake = v.steer = 0;
    v.idle = 0;
  }

  copShot(x: number, z: number, stars: number) {
    this.arms.copShot(x, z, stars);
    this.pigeons.scare(x, z);
  }

  soul(x: number, z: number) {
    for (let i = 0; i < 9; i++)
      this.fx.add({ x: x + rnd(-0.2, 0.2), y: 0.5 + i * 0.07, z: z + rnd(-0.2, 0.2), vy: 1.5, life: rnd(1.4, 2), size: 0.34 - i * 0.022, r: 1.5, g: 1.7, b: 2.4, a: 0.75, kind: 1 });
    // and a little halo on top
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      this.fx.add({ x: x + Math.cos(a) * 0.42, y: 1.55, z: z + Math.sin(a) * 0.42, vy: 1.5, life: 1.8, size: 0.09, r: 3, g: 2.4, b: 0.6, a: 1, kind: 1 });
    }
    this.audio.soul(dist(x, z, this.camX, this.camZ));
  }

  // ---------- the marker ----------
  shootPaint(x: number, z: number, a: number, owner: Vehicle | null) {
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
        this.wanted.crime(v.type === 'policie' ? 30 : 4, v.x, v.z, v.type === 'policie' && v.driver === 'ai');
      }
      return true;
    }
    for (const p of this.peds.list) {
      if (p.state === 'down' || p.state === 'dead' || Math.abs(p.x - s.x) > 1 || dist(p.x, p.z, s.x, s.z) > 0.55) continue;
      burst(1.3);
      paint(p.look, s.color, Slot.Shirt, Slot.Arm, Slot.Sleeve, Slot.Extra);
      if (p.cop) this.wanted.crime(35, p.x, p.z, true);
      else {
        this.peds.scare(p, this.player.x, this.player.z, 4);
        this.peds.speak(p, PAINTED, YOU);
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
    this.end('police');
  }

  die() {
    this.end('hospital');
  }

  private end(kind: 'police' | 'hospital') {
    if (this.over) return;
    if (kind === 'police') this.stats.busted++;
    else this.stats.wasted++;
    const line = this.street.next(kind === 'police' ? BUSTED : WASTED);
    this.over = { kind, t: 4.2 + line.length * 0.03, line };
    this.shop = false;
    this.focus.clear();
    this.voices.stop();
    this.audio.fail();
    this.narrate(line, this.narrate(kind === 'police' ? NARR.busted : NARR.wasted));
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
    this.player.armor = 0;
    this.gas.reset();
    if (kind === 'police' && this.arms.confiscate()) this.message('Zbraně ti sebrali. I kapra.', 'bad');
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

  /** like GTA: the name of the place as you come into it */
  private areaName() {
    const { x, z } = this.player;
    if (this.village === null) this.village = inVillage(x, z);
    // (a little further out before it counts as leaving, so the name does not flicker)
    const now = this.village ? inVillage(x - 6, z - 6) || inVillage(x + 6, z - 6) : inVillage(x, z);
    if (now === this.village || this.banner) return;
    this.village = now;
    this.showBanner(now ? 'Dolní Prdelice' : 'Vraní Brod', now ? 'Tady sa mluví po našem.' : 'Město, kde se krade slušně.', 'info');
  }

  // ---------- one step ----------
  update(dt: number) {
    const input = this.input;
    for (const t of this.toasts) t.t -= dt;
    this.toasts = this.toasts.filter((t) => t.t > 0);
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
    if (this.dialog || this.shop) {
      this.mime(dt);
      this.doors.update(dt);
      input.pressed.clear();
      this.audio.update({ speed: null, throttle: 0, heavy: false, slide: 0, siren: Infinity });
      return;
    }
    this.time += dt;
    this.clock = (this.clock + dt) % 1440;
    if (this.clock < dt) this.newYear.midnight();
    this.weather(dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.3);

    const p = this.player;
    if (this.over) {
      this.over.t -= dt;
      input.gas = input.brake = input.steer = 0;
      input.moveX = input.moveZ = 0;
      input.shoot = false;
      input.run = false;
      input.pressed.clear();
      if (this.over.t <= 0) this.respawn();
    }
    if (input.pressed.has('enter')) p.toggleCar();
    if (input.pressed.has('horn') && p.vehicle) this.honk(p.vehicle);
    if (input.pressed.has('radio') && p.vehicle) this.tune();
    if (input.pressed.has('talk') && !this.over) this.focus.openTalk();
    if (input.pressed.has('fart') && !this.over) this.gas.release();
    if (input.pressed.has('weapon') && !this.over) this.arms.cycle();
    for (let i = 0; i < SLOTS.length; i++) if (input.pressed.has(`slot${i}`) && !this.over) this.arms.pickSlot(i);
    input.pressed.clear();
    if (input.shoot) this.arms.fire();
    this.focus.update();

    p.update(dt);
    this.areaName();
    this.traffic.update(dt);
    this.wanted.update(dt);
    this.rail.update(dt);
    this.updateVehicles(dt);
    this.peds.update(dt);
    this.street.update(dt);
    this.runOver();
    this.arms.update(dt);
    this.updateShots(dt);
    this.goods.update(dt);
    this.gas.update(dt);
    if (this.waypoint && ((this.waypoint.t -= dt) <= 0 || dist(p.x, p.z, this.waypoint.x, this.waypoint.z) < 3)) this.waypoint = null;
    this.coffin?.update(dt, this);
    this.lakovna();
    if (!this.over) this.missions.update(dt);
    this.doors.update(dt);
    this.moles.update(dt);
    this.pigeons.update(dt);
    this.stats.km += (p.speed * dt) / 1000;
    this.emitters(dt);
    this.newYear.update(dt);
    this.fx.update(dt);
    this.updateNews(dt);
    this.updateCamera(dt);
    this.updateAudio();
  }

  /** the town holds its breath while the two of them talk. They do not: whoever has the word waves his hands about */
  private mime(dt: number) {
    const d = this.dialog, o = d?.with, p = this.player;
    if (!d || !o) return;
    const his = d.lines[d.i].voice === 'tonda', a = Math.atan2(o.z - p.z, o.x - p.x);
    const act = (b: Body, x: number, z: number, to: number, does: Act) => {
      b.act = does;
      b.aim = NaN;
      b.eyes = to;
      b.step(dt, x, z, to);
    };
    act(p.body, p.x, p.z, a, his ? Act.Talk : Act.Rest);
    act(o.body, o.x, o.z, a + Math.PI, o.state === 'hands' ? Act.HandsUp : o.bum ? Act.Rest : his ? o.habit : Act.Talk);
  }

  private weather(dt: number) {
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.rain = !this.rain && Math.random() < 0.4;
      this.weatherTimer = this.rain ? rnd(50, 90) : rnd(90, 180);
      if (this.rain) this.news(NEWS_RAIN);
    }
    this.wet = clamp(this.wet + (this.rain ? dt * 0.09 : -dt * 0.03), 0, 1);
  }

  private tune() {
    const name = this.audio.cycleStation();
    this.message(`📻 ${name}`, 'info');
    this.voices.stop('radio');
    this.voices.say('dj', STATION_LINES[this.audio.station], { ch: 'radio', fx: 'radio' });
  }

  private honk(v: Vehicle) {
    this.pigeons.scare(v.x, v.z, 28);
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
    if (this.player.vehicle) this.player.vehicle.blame = this.time;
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
        const mine = a === this.player.vehicle ? b : b === this.player.vehicle ? a : null;
        // who runs into whom? Nobody blames the hero for being rammed
        const his = !!mine && this.player.vehicle!.towards(mine) >= mine.towards(this.player.vehicle!);
        const hit = collideCars(a, b);
        if (hit.impact <= 0) continue;
        if (hit.impact > 4) {
          const total = a.spec.mass + b.spec.mass;
          this.crashDamage(a, (hit.impact - 4) * 3.4 * (b.spec.mass / total), hit.x, hit.z, hit.impact);
          this.crashDamage(b, (hit.impact - 4) * 3.4 * (a.spec.mass / total), hit.x, hit.z, hit.impact);
          if (mine) {
            mine.blame = this.time;
            if (his) this.wanted.crime(mine.type === 'policie' ? 25 : Math.min(9, hit.impact), hit.x, hit.z, mine.driver === 'cop');
          }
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
        if (p.state === 'down' || p.state === 'dead' || Math.abs(p.x - v.x) > 6 || Math.abs(p.z - v.z) > 6 || v.distanceTo(p.x, p.z) > 0.32) continue;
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
          this.wanted.crime(p.cop ? 55 : 20, p.x, p.z, p.cop);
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
    v!.shut();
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
    if (stars >= 3 && this.starsWere < 3) this.news(this.street.next(NEWS_STARS), 2);
    this.starsWere = stars;
    for (const n of this.newsQueue) n.delay -= dt;
    this.newsTimer -= dt;
    if (this.ticker && (this.ticker.t -= dt) <= 0) this.ticker = null;
    // (what is new would hang right over the moles)
    if (this.ticker || this.moles.busy) return;
    const i = this.newsQueue.findIndex((n) => n.delay <= 0);
    if (i >= 0) {
      this.broadcast(this.newsQueue.splice(i, 1)[0].text);
      this.newsTimer = Math.max(this.newsTimer, 30);
    } else if (this.newsTimer <= 0 && !this.audio.radio.busy) {
      // idle chatter waits for the song to finish
      this.newsTimer = rnd(45, 75);
      if (this.player.vehicle && this.audio.station < 3) this.broadcast(this.street.news());
    }
  }

  private broadcast(text: string) {
    this.ticker = { text: clean(text), t: 9 };
    // you only hear it if there is a radio about
    if (this.player.vehicle && this.audio.station < 3) this.voices.say('news', text, { ch: 'radio', fx: 'radio' });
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
    const [tx, tz] = this.moles.look(p.x + clamp(p.vx * lead, -15, 15), p.z + clamp(p.vz * lead, -15, 15));
    this.camX = damp(this.camX, tx, 5, dt);
    this.camZ = damp(this.camZ, tz, 5, dt);
    if (dist(this.camX, this.camZ, p.x, p.z) > 26) this.snapCamera();
    const want = v ? 30 + Math.min(20, v.speed * 0.6) : p.running ? 28 : 24;
    this.span = damp(this.span, want, 1.6, dt);
  }

  // ---------- drawing ----------
  private env(): Env {
    const h = this.clock / 60, wet = this.wet;
    const night = h > 12 ? smoothstep(18.4, 20.4, h) : 1 - smoothstep(4.8, 6.8, h);
    // the golden hour: the game starts in it, and it lasts until the night has come
    const warm = h > 12 ? smoothstep(15, 17.1, h) : 1 - smoothstep(6.8, 9, h);
    // and between the two everything is blue for a while
    const blue = night * (1 - night) * 4;
    type Three = [number, number, number];
    const mix3 = (day: Three, gold: Three, dark: Three) => [0, 1, 2].map((i) => lerp(lerp(day[i], gold[i], warm), dark[i], night)) as Three;
    /** rain leaves a light cold and grey, more so by day, and lets this much of it through */
    const rain = (c: Three, through: number) => {
      const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15, dull = wet * lerp(0.8, 0.3, night);
      return c.map((v, i) => lerp(v, l, dull) * lerp(1, through * [0.97, 1, 1.06][i], wet)) as Three;
    };
    const sunDir = mix3([-0.45, 0.72, 0.52], [-0.66, 0.54, 0.5], [-0.3, 0.85, 0.42]);
    const len = Math.hypot(...sunDir);
    sunDir[0] /= len; sunDir[1] /= len; sunDir[2] /= len;
    const [r, g, b] = mix3([0.55, 0.6, 0.67], [0.56, 0.6, 0.69], [0.165, 0.22, 0.35]);
    return {
      sunDir,
      sunCol: rain(mix3([1.02, 0.97, 0.85], [1.34, 1, 0.6], [0.2, 0.25, 0.38]), lerp(0.28, 0.8, night)),
      // (this alone lights what is in the shade)
      skyCol: rain([r * (1 - 0.05 * blue), g * (1 + 0.03 * blue), b * (1 + 0.13 * blue)], lerp(1.15, 1.3, night)),
      groundCol: rain(mix3([0.4, 0.36, 0.31], [0.4, 0.33, 0.27], [0.1, 0.11, 0.16]), 1),
      // (nobody sees as far as the haze, only past the edge of the map: there should be more fields)
      fogCol: rain(mix3([0.42, 0.53, 0.3], [0.44, 0.47, 0.24], [0.07, 0.12, 0.11]), 1),
      tint: mix3([1, 1, 1], [1, 1, 0.99], [0.98, 1, 1.03]),
      night,
      wet,
      sat: lerp(1.08, 1.02, night) - 0.1 * wet,
      bloom: lerp(lerp(0.5, 0.6, warm), 1, night),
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
    for (const m of [...Object.values(this.inst.vehicles), ...Object.values(this.doors.meshes)]) m.n = 0;
    this.inst.man.n = this.inst.woman.n = this.inst.gnome.n = this.inst.statue.n = this.inst.coffin.n = 0;
    this.inst.mole.n = this.inst.helmet.n = 0;
    for (const set of [this.inst.held, this.inst.loose]) for (const it of Object.values(set)) if (it) it.n = 0;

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
      const [left, right] = c.doors, open = this.doors.mesh(c);
      put(open ?? this.inst.vehicles[c.type], c.x, 0, c.z, c.a, c.color[0], c.color[1], c.color[2], c.wreck ? 0.95 : (100 - c.health) * 0.0032,
        on, c.braking, beacon, c.roll, left.open * WIDE, right.open * WIDE);
      const fx = Math.cos(c.a), fz = Math.sin(c.a);
      // (a little light comes on over the seats, and falls out through the door)
      if (open && night > 0.1 && !c.wreck) for (const side of [0, 1] as const) if (c.doors[side].open > 0) point(...this.doors.sill(c, side), 3.2, [1, 0.74, 0.4], 1.5 * night * c.doors[side].open);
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
    const { crowd } = this.renderer;
    crowd.n = this.inst.man.top = this.inst.woman.top = 0;
    const person: DrawPerson = (b, look, x, y, z, held = null, glow) => {
      const it = look.female ? this.inst.woman : this.inst.man, thing = held && this.inst.held[held];
      if (b.hidden || (crowd.n + 1) * crowd.row > crowd.data.length || (it.n + 1) * 16 > it.data.length) return;
      // (who is getting in or out of a car is seen on his way)
      x += b.dx;
      y += b.dy;
      z += b.dz;
      pose(b, look, x, y, z, held);
      bones(look, x, y, z, crowd.data, crowd.n * crowd.row, glow);
      // (the last two are for the dark spot under him: how long he lies and which way)
      const worn = look.worn | (look.prop === 'seat' && b.mix[Act.Sit] > 0.5 ? 1 << Piece.Seat : 0) | (look.prop === 'umbrella' && b.mix[Act.Umbrella] > 0.5 ? 1 << Piece.Umbrella : 0);
      it.top = Math.max(it.top, 31 - Math.clz32(worn));
      put(it, x, y, z, crowd.n++, worn & 0xffff, worn >>> 16, b.flat * 0.75, b.fell);
      // a held thing: paint untouched, "lights" -1 and the tip angle
      if (thing) put(thing, hand.x, hand.y, hand.z, hand.a, 1, 1, 1, 0, -1, hand.tip, 0, 0);
    };
    // (of the people only those in the picture, and those a step away whose shadow may fall into it)
    const wide = this.renderer.canvas.clientWidth / Math.max(1, this.renderer.canvas.clientHeight), high = (this.span / Math.min(1, wide)) * 0.72;
    for (const o of this.peds.list) {
      if (Math.abs(o.z - cz) > high + 6 || Math.abs(o.x - cx) > high * wide + 6) continue;
      // the man with nothing to eat is never without a bottle
      person(o.body, o.look, o.x, 0, o.z, o.cop && o.aim > 0 && o.state !== 'attack' ? 'pistol' : o.bum && o.body.flat < 0.5 && o.state !== 'hands' ? 'molotov' : null);
    }
    if (!v && !this.attracting) {
      // (in the dark it is the red of him that one looks for)
      person(p.body, p.look, p.x, 0, p.z, p.down > 0 || this.over || p.body.inside > 0.3 ? null : this.arms.inHand, 1 + 0.5 * night);
      if (night > 0.2) point(p.x, p.z, 5.5, [0.8, 0.85, 1], 0.4 * night);
    }
    for (const { who, x, z } of this.doors.boarding) person(who.body, who.look, x, 0, z, null, who === p ? 1 + 0.5 * night : 1);
    for (const b of this.arms.bottles) {
      const it = this.inst.held.molotov;
      if (it) put(it, b.x, b.y, b.z, Math.atan2(b.vz, b.vx), 1, 1, 1, 0, -1, this.time * 14, 0, 0);
    }
    for (const f of this.arms.fires) if (near(f.x, f.z)) point(f.x, f.z, 9 * Math.min(1, f.t / 1.5), [1, 0.5, 0.15], 1.3 + Math.random() * 0.5);
    if (!this.attracting)
      for (const s of this.goods.list) {
        if (s.wait > 0 || !near(s.x, s.z)) continue;
        const it = this.inst.loose[s.id];
        if (it) put(it, s.x, 1.05 + Math.sin(this.time * 2.6 + s.x) * 0.16, s.z, this.time * 1.7 + s.z, 1, 1, 1, 0, -1, 0, 0, 0);
        point(s.x, s.z, 3.6, LOOT_GLOW[s.id] ?? [1, 0.62, 0.2], 0.55 + 0.25 * Math.sin(this.time * 4 + s.x));
      }
    const gold: [number, number, number] = [1, 0.74, 0.16];
    this.city.gnomes.forEach((g, i) => {
      if (!this.missions.gnomes.has(i) && near(g.x, g.z)) put(this.inst.gnome, g.x, Math.abs(Math.sin(this.time * 2 + i)) * 0.12, g.z, this.time * 1.4 + i, gold[0], gold[1], gold[2], 0);
    });
    if (this.statue) put(this.inst.statue, this.statue.x, 0, this.statue.z, Math.PI * 0.75, gold[0], gold[1], gold[2], 0);
    this.moles.draw(this.inst, put, person);
    this.pigeons.draw(this.inst, put);
    const cf = this.coffin;
    if (cf) {
      put(this.inst.coffin, cf.box.x, cf.box.y, cf.box.z, cf.box.a, 1, 1, 1, 0, 0, 0, 0, cf.loaded ? cf.car.roll : 0);
      if (!cf.loaded) person(cf.corpse, cf.suit, cf.uncle.x, cf.uncle.y, cf.uncle.z);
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
    if (!this.attracting) {
      for (const s of this.goods.list) if (s.wait <= 0 && near(s.x, s.z)) markers.push({ x: s.x, z: s.z, r: 0.9, h: 0.25, color: LOOT_GLOW[s.id] ?? [1, 0.55, 0.12] });
      const shop = this.city.places.zbrane;
      if (near(shop.x, shop.z)) markers.push({ x: shop.x, z: shop.z, r: 1.5, h: 0.5, color: [1, 0.55, 0.12] });
      if (this.waypoint) markers.push({ x: this.waypoint.x, z: this.waypoint.z, r: 2.2, h: 1.6, color: [0.25, 0.7, 1] });
    }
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
