/** grown-ups on the sidewalks, plus police officers on foot */
import { angleDiff, clamp, dist } from '../core/math.ts';
import { inVillage } from '../world/layout.ts';
import { pick, rnd } from '../core/rng.ts';
import type { Walk } from '../world/city.ts';
import { bum, officer, passerby, type Outfit, type Prop } from '../entities/outfits.ts';
import { Act, Body, Move } from './body.ts';
import { ACTORS, actorOf, AIMED, ANGRY, BUM_AIMED, BUM_HURT, BUM_LAST, CARPED, CHAT as SMALL_TALK, COP_DOWN, COP_HIT, COP_SHOUTS, FOLK, GUNFIRE, HIT, HONKED, LASTWORDS, PAINTED, part, PUNCHED, regionOf, SCARED, share, SHOT, type Persona, type Reaction, type Region, type VoiceId } from './dialogue.ts';
import type { Game } from './game.ts';
import { ALARM, CHAT, mouth, REACT, sayTime, YOU } from './street.ts';
import type { Vehicle } from './vehicle.ts';

export type Gender = 'm' | 'f';
export type HurtHow = 'shot' | 'melee' | 'carp' | 'blast' | 'fire';

export interface Ped {
  x: number;
  z: number;
  a: number;
  state: 'walk' | 'idle' | 'flee' | 'down' | 'dead' | 'hands' | 'talk' | 'attack' | 'chat' | 'beg';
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
  /** what he has on, what his bones do, and how he stands when there is nothing to do */
  look: Outfit;
  body: Body;
  habit: Act;
  /** until when he is saying something */
  talks: number;
  cop: boolean;
  /** an officer on an ordinary walk, not one sent after somebody */
  beat?: boolean;
  /** while they have to look for somebody: where he goes, on what clue, for how long yet, and whether he runs */
  quest?: { x: number; z: number; clue: number; t: number; runs: boolean };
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
  /** whose voice this is (police officers have their own) */
  persona: Persona | null;
  /** which of the actors sharing that voice, and whether anybody has heard them yet */
  actor: number;
  spoke: boolean;
  /** who they are standing and talking with, and when they last did */
  mate: Ped | null;
  chatted: number;
  /** waiting for something (a taxi): not to be drawn into a chat */
  busy?: boolean;
  /** the man with no food and no cigarettes: where he sits, when he asks next */
  bum?: { home: { x: number; z: number }; next: number; waiting: boolean };
}

const NAMES: Record<Persona, string[]> = {
  strejc: ['Strejc Pepa', 'Stařeček Ferda', 'Strýc Metoděj', 'Jožin od Bláhů', 'Pan Vomáčka', 'Dědek Šourek', 'Soused Bedřich', 'Vašek od prasat'],
  brnak: ['Borec Jarda', 'Pepa z herny', 'Pan Ťukal', 'Honza Dlužník', 'Mirek Kuřák', 'Radek z paneláku', 'Kamil Trubka', 'Vašek Chlast'],
  tetka: ['Tetka Božena', 'Stařenka Anežka', 'Babča Maruška', 'Teta Vlasta', 'Sousedka Hanka', 'Květa od husí', 'Tetka Jarmila', 'Bláhovka'],
  mlada: ['Dáša z trafiky', 'Verča ze sídliště', 'Nikol z kadeřnictví', 'Míša z večerky', 'Terka z herny', 'Zdena z paneláku'],
};
const AGES: Record<Persona, [number, number]> = { strejc: [56, 89], brnak: [23, 55], tetka: [47, 89], mlada: [19, 41] };
const BIOS: Record<Region, string[]> = {
  town: [
    'tři exekuce, jeden papoušek', 'sbírá víčka od jogurtů', 'čeká na zelenou od roku 2009', 'alergie na pondělky', 'mistr okresu v mariáši',
    'má kapra ve vaně', 'dluží Frantovi osm piv', 'volá do rádia čtyřikrát denně', 'u moře nikdy nebyl, jen na Lipně', 'plete ponožky celému paneláku',
    'věří horoskopům i jízdním řádům', 'vlastní půlku garáže', 'jí rohlíky jen ve slevě', 'kadí jen v práci, ať je to placený',
  ],
  village: [
    'pálí načerno, ale poctivě', 'chová husy a zášť', 'má prase jménem Exekutor', 'v dědině se ho bojí i kozel', 'staví chalupu od roku 1987',
    'ví o každým, kdo si prdne', 'mistr dědiny v hodu hnojem', 'sklep plný, hlava prázdná', 'byl jednou v Praze, nelíbilo se mu',
  ],
};
/** metres a second an officer runs, and how fast he walks when he looks round */
const RUN = 4.9, STROLL = 2.4;
const COPS = ['Strážmistr Bouček', 'Strážník Kulhánek', 'Nadstrážmistr Šebek', 'Strážmistr Vonásek'];
/** how each of them likes to stand about */
const HABITS: Record<Persona | 'cop', Act[]> = {
  brnak: [Act.Pockets, Act.Pockets, Act.Crossed, Act.Rest], mlada: [Act.Rest, Act.Rest, Act.Akimbo, Act.Crossed],
  strejc: [Act.Behind, Act.Behind, Act.Pockets, Act.Akimbo], tetka: [Act.Akimbo, Act.Akimbo, Act.Crossed, Act.Rest], cop: [Act.Akimbo, Act.Behind, Act.Crossed],
};
/** unless there is something in their hands */
const HOLDS: Partial<Record<NonNullable<Prop>, Act>> = { cane: Act.Cane, phone: Act.Phone, bag: Act.Rest };

const BUM_SAYS = new Map<Reaction | string[], string[]>([
  [HIT, BUM_HURT], [PUNCHED, BUM_HURT], [SHOT, BUM_HURT], [CARPED, BUM_HURT], [ANGRY, BUM_HURT], [PAINTED, BUM_HURT],
  [AIMED, [BUM_AIMED]], [LASTWORDS, [BUM_LAST]],
]);

/** the recorded voice of somebody in the street */
export const voiceOf = (p: Ped): VoiceId => (p.cop ? (p.actor % 2 ? 'cop2' : 'cop') : p.bum ? 'bezdak' : actorOf(p.persona!, p.actor));

export class Peds {
  list: Ped[] = [];
  private g: Game;
  private timer = 0;
  private chatter = 6;
  private panic = 0;
  /** where the man with nothing lives, and when a new one may turn up */
  private spots: { x: number; z: number; back: number }[] = [];
  /** corners of town where two usually stand and talk */
  private corners: { x: number; z: number; back: number; ped: Ped | null }[] = [];
  max = 46;

  constructor(g: Game) {
    this.g = g;
  }

  reset() {
    this.list = [];
    this.spots = [];
    this.corners = [];
    this.panic = 0;
  }

  make(x: number, z: number, cop = false, gender: Gender = cop || Math.random() < 0.5 ? 'm' : 'f', persona?: Persona): Ped {
    // in the village they talk Moravian, everywhere else common Czech
    const voice = cop ? null : persona ?? FOLK[inVillage(x, z) ? 'village' : 'town'][gender === 'm' ? 0 : 1];
    const age = voice ? Math.floor(rnd(...AGES[voice])) : 40, look = voice ? passerby(voice, age) : officer();
    const p: Ped = {
      x, z, a: Math.random() * 6.28, state: 'walk', walk: null, idx: 0, dir: 1, pace: rnd(1.1, 1.9), timer: 0,
      fx: x, fz: z, kx: 0, kz: 0, phase: Math.random() * 6.28, swing: 0, cop, grab: 0, painted: 0, gone: false,
      look, body: new Body(clamp((age - 56) / 22, 0, 1)), habit: HOLDS[look.prop ?? 'umbrella'] ?? pick(HABITS[voice ?? 'cop']), talks: -1,
      gender, name: voice ? this.freeName(voice) : pick(COPS),
      bio: voice ? `${age} let · ${pick(BIOS[regionOf(voice)])}` : 'padla mu za deset minut',
      hp: cop ? 110 : 60, maxHp: cop ? 110 : 60, rate: cop ? 1 : rnd(0.95, 1.06), quiet: 0, aim: 0, cooldown: 0,
      persona: voice, actor: this.nextActor(voice ?? 'cop'), spoke: false, mate: null, chatted: -100,
    };
    if (voice === 'strejc' || voice === 'tetka') p.pace = rnd(0.8, 1.3);
    // the bios are written for men; a few words need bending
    if (gender === 'f') p.bio = p.bio.replace('nebyl', 'nebyla').replace('se ho bojí', 'se jí bojí').replace('byl jednou', 'byla jednou').replace('se mu', 'se jí');
    this.list.push(p);
    return p;
  }

  /** the actors take turns, so two of a kind side by side rarely share a voice */
  private turns: Record<string, number> = {};
  private nextActor(kind: string) {
    return (this.turns[kind] = ((this.turns[kind] ?? Math.floor(Math.random() * ACTORS)) + 1) % ACTORS);
  }

  /** the man who needs a smoke, outside the pub and at the station */
  private settle(spot: { x: number; z: number }) {
    const p = this.make(spot.x, spot.z, false, 'm', 'brnak');
    p.name = 'Bezďák Kája';
    p.bio = 'bydlí venku od privatizace · čeká na cígo';
    p.bum = { home: { x: spot.x, z: spot.z }, next: this.g.time + 4, waiting: false };
    p.state = 'beg';
    p.look = bum();
    p.body = new Body(0.35);
    p.habit = Act.Rest;
    p.rate = 1;
    p.pace = 1;
    p.hp = p.maxHp = 80;
  }

  /** a bit of free pavement by a place */
  private spotBy(id: string, around: number[][]) {
    const at = this.g.city.places[id];
    for (const [dx, dz] of around) {
      const x = at.x + dx, z = at.z + dz;
      if (!this.g.city.col.solid(x, z, 0.7)) return { x, z };
    }
    return null;
  }

  /** the two beggars, and the corners where people stand about */
  private furnish() {
    if (this.spots.length) return;
    for (const id of ['hospoda', 'nadrazi']) {
      const at = this.spotBy(id, [[2.5, 3], [2.5, -3], [-3, 3], [3, 0], [0, 3], [0, -3], [-3, 0], [0, 0]]);
      if (!at) continue;
      this.spots.push({ ...at, back: 0 });
      this.settle(at);
    }
    const around = [[5, 4], [-5, 4], [5, -4], [-5, -4], [6, 0], [-6, 0], [0, 6], [0, -6]];
    for (const id of ['kostel', 'radnice', 'trafika', 'vecerka', 'skola', 'park']) {
      const at = this.spotBy(id, around);
      if (at) this.corners.push({ ...at, back: 0, ped: null });
    }
    // and the middle of the square, between the church and the town hall
    const { kostel, radnice } = this.g.city.places;
    const x = (kostel.x + radnice.x) / 2, z = (kostel.z + radnice.z) / 2;
    const middle = [[-7, -4], ...around].map(([dx, dz]) => ({ x: x + dx, z: z + dz })).find((at) => !this.g.city.col.solid(at.x, at.z, 0.7));
    if (middle) this.corners.push({ ...middle, back: 0, ped: null });
    // in the village: outside the pub, under the lime and by the chapel
    for (const [vx, vz] of [[482, 29.5], [506, 58], [590, 47.5]]) if (!this.g.city.col.solid(vx, vz, 0.7)) this.corners.push({ x: vx, z: vz, back: 0, ped: null });
  }

  private gather(at: { x: number; z: number }): Ped {
    const p = this.make(at.x, at.z);
    for (let t = 0; t < 6 && !p.mate; t++) this.pairUp(p);
    return p;
  }

  /** fill the empty corners that are near enough to matter and not being looked at */
  private fillCorners(initial: boolean) {
    const g = this.g;
    const pl = g.player;
    for (const c of this.corners) {
      if (c.ped && !c.ped.gone && c.ped.state === 'chat') {
        c.back = g.time + 75;
        continue;
      }
      const d = dist(c.x, c.z, pl.x, pl.z);
      if (d > 105 || (!initial && (g.time < c.back || d < 20 || g.visible(c.x, c.z, 2)))) continue;
      c.ped = this.gather(c);
      c.back = g.time + 75;
    }
  }

  private spawn(initial: boolean) {
    const g = this.g;
    const pl = g.player;
    // there are few paths in the village, so near it they are picked more often
    const nearVillage = pl.z < 160 && pl.x > 360 && pl.x < 740;
    const village = nearVillage ? g.city.walks.filter((w) => w.village) : [];
    // a village is not a square on market day
    const full = this.list.filter((o) => inVillage(o.x, o.z)).length >= 16;
    for (let t = 0; t < 6; t++) {
      const w = village.length && Math.random() < 0.55 ? pick(village) : pick(g.city.walks);
      const i = Math.floor(Math.random() * w.pts.length);
      const a = w.pts[i], b = w.pts[(i + 1) % w.pts.length];
      const k = Math.random();
      const x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k;
      const d = dist(x, z, pl.x, pl.z);
      if (d < (initial ? 8 : 40) || d > 105 || (full && inVillage(x, z))) continue;
      if (!initial && g.visible(x, z, 2)) continue;
      const beat = Math.random() < 0.05 && this.list.filter((o) => o.beat).length < 2;
      const p = this.make(x, z, beat);
      p.beat = beat;
      p.walk = w;
      p.dir = Math.random() < 0.5 ? 1 : -1;
      p.idx = p.dir === 1 ? (i + 1) % w.pts.length : i;
      if (!beat && Math.random() < 0.13) this.pairUp(p);
      else if (Math.random() < 0.08) {
        p.state = 'idle';
        p.timer = rnd(4, 14);
      }
      return;
    }
  }

  /** somebody for p to stop and talk with */
  private pairUp(p: Ped) {
    const side = Math.random() * 6.28;
    const x = p.x + Math.cos(side) * 1.4, z = p.z + Math.sin(side) * 1.4;
    if (this.g.city.col.solid(x, z, 0.5)) return;
    const male = p.gender !== 'm';
    const q = this.make(x, z, false, male ? 'm' : 'f', FOLK[regionOf(p.persona!)][male ? 0 : 1]);
    q.walk = p.walk;
    q.idx = p.idx;
    q.dir = p.dir === 1 ? -1 : 1;
    p.state = q.state = 'chat';
    p.mate = q;
    q.mate = p;
  }

  prewarm() {
    this.furnish();
    this.fillCorners(true);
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
    if (!p.cop && Math.random() < 0.85) this.speak(p, HIT, YOU);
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
    } else {
      if (p.state !== 'down') p.body.jolt(vx * 4, vz * 4);
      if (!p.cop && p.state !== 'down') this.scare(p, this.g.player.x, this.g.player.z, 6);
    }
    const prio = how === 'fire' ? REACT : YOU;
    if (p.cop) this.speak(p, COP_HIT, prio);
    else this.speak(p, how === 'carp' ? CARPED : how === 'melee' ? PUNCHED : SHOT, prio);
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
    if (p.cop) this.speak(p, COP_DOWN, YOU);
    else if (Math.random() < 0.65) this.speak(p, LASTWORDS, YOU);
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
      this.speak(speaker, GUNFIRE, ALARM);
    }
  }

  /** somebody points something at them */
  aimedAt(p: Ped) {
    if (p.cop || p.state === 'down' || p.state === 'dead' || p.state === 'attack') return;
    p.state = 'hands';
    p.timer = 3.5;
    p.quiet = 0;
    this.speak(p, AIMED, YOU);
  }

  /** somebody leans on the horn */
  honked(x: number, z: number) {
    const near = this.list.filter((p) => !p.cop && p.state !== 'down' && p.state !== 'dead' && dist(p.x, p.z, x, z) < 14);
    if (!near.length) return;
    const p = pick(near);
    this.speak(p, HONKED, REACT);
    for (const o of near) if (dist(o.x, o.z, x, z) < 7) this.scare(o, x, z, 1.6);
  }

  /** a name nobody around is using, while there are any left */
  private freeName(v: Persona): string {
    const free = NAMES[v].filter((n) => !this.list.some((q) => q.name === n));
    return pick(free.length ? free : NAMES[v]);
  }

  /** a line out of a list, in the person's own voice */
  speak(p: Ped, lines: Reaction | string[], prio: number = REACT) {
    if (p.quiet > 0 && prio < ALARM) return;
    let list: Reaction | string[] = lines;
    if (p.bum) {
      const instead = BUM_SAYS.get(lines);
      if (!instead) return;
      list = instead;
    }
    // (the man with nothing has lines of his own, everybody else says their share of a list)
    const persona = p.bum ? null : p.persona;
    const pool = Array.isArray(list)
      ? persona ? share(list, p.actor) : list
      : persona ? part(list, persona, p.actor) : list.town.map((l) => l[0]);
    if (!pool.length) return;
    const text = this.g.street.fresh(pool);
    if (this.g.bark(voiceOf(p), text, mouth(p), { rate: p.rate, prio }) !== false) {
      p.quiet = 2.4;
      p.talks = this.g.time + sayTime(text);
      p.spoke = true;
    }
  }

  /** what his body makes of it all: the rest of the game only says where he is and what he is up to */
  private embody(p: Ped, dt: number) {
    const g = this.g, pl = g.player, b = p.body;
    // (nobody sees the ones further off)
    if (!g.visible(p.x, p.z, 12) && dist(p.x, p.z, g.camX, g.camZ) > 32) return b.follow(p.x, p.z, p.a);
    const about = !g.attracting && !pl.vehicle, hero = Math.atan2(pl.z - p.z, pl.x - p.x);
    let act: Act = p.habit === Act.Cane ? Act.Cane : Act.Rest;
    b.aim = b.eyes = NaN;
    b.down = 0;
    switch (p.state) {
      case 'down':
        b.down = Math.max(dt, p.timer);
        break;
      case 'dead':
        b.down = Infinity;
        break;
      case 'hands':
        act = Act.HandsUp;
        b.eyes = hero;
        break;
      case 'attack':
        act = Act.Guard;
        b.aim = p.a;
        break;
      case 'flee':
        // (some wave their arms about, others save their breath)
        if (b.seed < 0.6) act = Act.Panic;
        break;
      case 'beg':
        act = Act.Sit;
        if (about && dist(p.x, p.z, pl.x, pl.z) < 10) b.eyes = hero;
        break;
      case 'talk':
        act = g.time < p.talks ? Act.Talk : p.habit;
        b.eyes = hero;
        break;
      case 'chat':
        act = g.time < p.talks ? Act.Talk : p.habit;
        if (p.mate) b.eyes = Math.atan2(p.mate.z - p.z, p.mate.x - p.x);
        break;
      case 'idle':
        // (whoever waits for a taxi lets it know)
        act = p.busy && pl.vehicle && Math.sin(g.time * 0.9) > 0 ? Act.Hail : p.habit;
        break;
      default:
        // (an old man walks with his hands behind his back, and some have them in their pockets)
        if (p.habit === Act.Phone || (p.habit === Act.Behind && !p.cop) || (p.habit === Act.Pockets && b.seed > 0.6)) act = p.habit;
    }
    if (g.pours && p.look.prop === 'umbrella' && (p.state === 'walk' || p.state === 'idle' || p.state === 'chat' || p.state === 'talk')) act = Act.Umbrella;
    if (p.state === 'attack' && p.aim > 0) b.strike(Move.Jab, clamp(1 - p.aim / 0.3, 0, 1));
    else b.blow = -1;
    if (p.cop && p.state === 'walk') {
      if (p.aim > 0) {
        act = Act.Pistol;
        b.aim = p.a;
      } else if (p.grab > 0.05) act = Act.Grab;
    }
    b.act = act;
    b.step(dt, p.x, p.z, p.a);
  }

  update(dt: number) {
    const g = this.g;
    const pl = g.player;
    this.timer -= dt;
    this.panic -= dt;
    if (this.timer <= 0) {
      this.timer = 0.25;
      const civil = this.list.reduce((n, p) => n + (p.cop || p.bum ? 0 : 1), 0);
      for (let i = 0; i < Math.min(3, this.max - civil); i++) this.spawn(false);
      this.list = this.list.filter((p) => {
        const d = dist(p.x, p.z, pl.x, pl.z);
        // (the man with nothing stays where he lives, however far away you go)
        p.gone = (d > 135 && !p.bum) || (p.cop && !p.beat && g.wanted.stars === 0 && !g.visible(p.x, p.z, 2)) || (p.state === 'dead' && (p.timer > 12 || (p.timer > 5 && !g.visible(p.x, p.z, 1))));
        return !p.gone;
      });
      for (const spot of this.spots) {
        if (this.list.some((p) => p.bum && p.bum.home.x === spot.x && p.bum.home.z === spot.z)) spot.back = g.time + 90;
        else if (g.time > spot.back && dist(spot.x, spot.z, pl.x, pl.z) > 60) this.settle(spot);
      }
      this.fillCorners(false);
    }
    this.chatter -= dt;
    if (this.chatter <= 0) {
      this.chatter = rnd(16, 30);
      // now and then somebody passing by mutters something to themselves
      const near = this.list.filter((p) => !p.cop && !p.bum && p.state === 'walk' && dist(p.x, p.z, pl.x, pl.z) < 14);
      if (near.length && !g.street.chatting) {
        const p = pick(near);
        this.speak(p, g.street.festive(p.persona!) ?? SMALL_TALK[p.persona!], CHAT);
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
        // off they go: a little light with a halo
        if (before < 2 && p.timer >= 2) g.soul(p.x, p.z);
      } else if (p.state === 'down') {
        p.timer -= dt;
        p.x += p.kx * dt;
        p.z += p.kz * dt;
        p.kx *= Math.exp(-5 * dt);
        p.kz *= Math.exp(-5 * dt);
        if (p.timer <= 0) {
          // (an officer is back on the job, and can be talked to again)
          p.state = p.cop ? 'walk' : 'flee';
          p.fx = pl.x;
          p.fz = pl.z;
          p.timer = 5;
          if (!p.cop) this.speak(p, ANGRY, REACT);
        }
      } else if (p.cop && !(p.beat && !g.wanted.calls(p))) {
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
      } else if (p.state === 'chat') {
        const m = p.mate;
        if (!m || m.gone || m.state !== 'chat') {
          p.state = 'walk';
          p.mate = null;
        } else p.a += angleDiff(p.a, Math.atan2(m.z - p.z, m.x - p.x)) * Math.min(1, 8 * dt);
      } else if (p.state === 'beg') {
        // stands about; the street does his talking
      } else if (p.bum && p.state === 'walk') {
        // back to his spot
        const dx = p.bum.home.x - p.x, dz = p.bum.home.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.8) p.state = 'beg';
        else {
          mx = dx / d;
          mz = dz / d;
          sp = p.pace;
        }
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
            if (p.state !== 'flee' && Math.random() < 0.3) this.speak(p, p.cop ? COP_SHOUTS : SCARED, REACT);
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
      }
      if (sp > 0 || p.state === 'down' || p.state === 'dead') {
        const r = g.city.col.resolve(p.x, p.z, 0.4, () => {});
        p.x = r.x;
        p.z = r.z;
      }
    }
    for (const p of this.list) this.embody(p, dt);
  }

  /** he has lost him: to where he was last seen first, then he looks round wherever he can walk to from there */
  private prowl(p: Ped, dt: number) {
    const { ring, clue } = this.g.wanted, { col } = this.g.city, { x, z, r } = ring!;
    const q = p.quest;
    if (!q || q.clue !== clue) return (p.quest = { x, z, clue, t: 2 + dist(p.x, p.z, x, z) / RUN, runs: true });
    if ((q.t -= dt) > 0 && dist(p.x, p.z, q.x, q.z) > 1) return q;
    Object.assign(q, { x: p.x, z: p.z, t: 1, runs: false });
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * 6.28, d = rnd(6, 18), qx = p.x + Math.cos(a) * d, qz = p.z + Math.sin(a) * d;
      if (dist(qx, qz, x, z) > r || col.solid(qx, qz, 0.5) || !col.clear(p.x, p.z, qx, qz, 0.45)) continue;
      Object.assign(q, { x: qx, z: qz, t: d / STROLL + 1 });
      break;
    }
    return q;
  }

  private chase(p: Ped, dt: number) {
    const g = this.g;
    const pl = g.player;
    const { stars, lost } = g.wanted;
    const at = lost ? this.prowl(p, dt) : pl.vehicle ?? pl;
    const tx = at.x, tz = at.z;
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1;
    let sp = 0;
    // whoever he is talking to stands and waits for an offer, the others do not
    if (g.focus.talker === p) {
      p.grab = 0;
      p.a = Math.atan2(dz, dx);
      p.swing *= Math.exp(-10 * dt);
      return;
    }
    if (stars === 0) {
      p.swing *= 0.9;
      return;
    }
    if (!lost && p.quiet < -3 && d < 20 && Math.random() < dt * 0.35) {
      p.quiet = 2;
      g.wanted.holler(g.wanted.shout(), () => (p.gone || p.state === 'dead' ? null : { x: p.x, y: 2.6, z: p.z }));
    }
    const reach = lost ? 0.5 : pl.vehicle ? 2.4 : 1.15;
    // from three stars up, or when you are waving a gun about, they shoot
    const shooting = !lost && (stars >= 3 || (stars >= 1 && g.arms.threatening)) && d < 17 && d > 3.5 && !g.over && g.city.col.clear(p.x, p.z, tx, tz, 0.15);
    if (shooting) {
      p.aim = 0.5;
      if (p.cooldown <= 0) {
        p.cooldown = rnd(1.1, 1.8) - stars * 0.08;
        g.copShot(p.x, p.z, stars);
      }
    } else if (d > reach - 0.2) {
      sp = lost && !p.quest!.runs ? STROLL : RUN;
      p.x += (dx / d) * sp * dt;
      p.z += (dz / d) * sp * dt;
    }
    p.a = Math.atan2(dz, dx);
    p.phase += sp * dt * 3.4;
    p.swing += ((sp ? (sp < RUN ? 0.5 : 0.8) : 0) - p.swing) * Math.min(1, 10 * dt);
    const r = g.city.col.resolve(p.x, p.z, 0.4, () => {});
    p.x = r.x;
    p.z = r.z;
    const canArrest = !lost && d < reach + 0.2 && (!pl.vehicle || pl.vehicle.speed < 2.5);
    p.grab = canArrest ? p.grab + dt : Math.max(0, p.grab - dt);
    if (p.grab > 0.8) g.wanted.bust();
  }
}
