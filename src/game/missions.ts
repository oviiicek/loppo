/** story missions, the taxi side job and the golden gnomes */
import type { PlaceId } from '../ui/places.ts';
import { angleDiff, clamp, dist } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import type { Prop, PropId } from '../entities/props.ts';
import type { Marker } from '../gfx/renderer.ts';
import { Coffin } from './coffin.ts';
import type { Game } from './game.ts';
import { actorOf, BYE, clean, fareVoice, GNOMES, HELLO, NARR, NEWS_AFTER, part, SCRIPT, TITLES, TO, BABKA, BOSS, FRANTA, KROUPA, RUDA, type Line, type Persona } from './dialogue.ts';
import { Fail, type Actor, type Mission, type Script, type Target, type Trigger } from './jobkit.ts';
import { barnFire, dayOut, pigHunt, stickers } from './jobs.ts';
import type { Ped } from './peds.ts';
import { sayTime, YOU } from './street.ts';
import { newAi, steerTo } from './traffic.ts';
import type { Vehicle } from './vehicle.ts';

const YELLOW: [number, number, number] = [1, 0.78, 0.1];
const GREEN: [number, number, number] = [0.25, 1, 0.45];
const BLUE: [number, number, number] = [0.25, 0.7, 1];

// ---------------------------------------------------------------------------

function* groceries(m: Missions): Script {
  const g = m.g;
  yield* m.say('trafika', SCRIPT.nakup1, SCRIPT.nakup2, SCRIPT.nakup3);
  g.message('Zelená záře ukazuje cíl. U auta zmáčkni NASTOUPIT.', 'info');
  yield* m.reach(g.city.places.vecerka, 3.6, 'Dojdi (nebo dojeď) do večerky', { stop: true });
  yield* m.say('vecerka', SCRIPT.nakup4, SCRIPT.nakup5, SCRIPT.nakup6);
  yield* m.reach(g.city.places.panelak, 4.5, 'Odvez nákup k babčinu paneláku', { stop: true });
  yield* m.say('kitchen', SCRIPT.nakup7, SCRIPT.nakup8, SCRIPT.nakup9);
}

function* beer(m: Missions): Script {
  const g = m.g;
  yield* m.say('pub', SCRIPT.pivo1, SCRIPT.pivo2, SCRIPT.pivo3);
  const van = m.car('mravenec', 262, 60, Math.PI, [0.16, 0.5, 0.26]);
  yield* m.getIn(van, 'Nasedni do pivovarské dodávky');
  m.timer = 80;
  m.check(() => (van.health < 50 ? 'Sudy popraskaly a kanály v Brodě jsou šťastný.' : null));
  m.status = () => `Sudy: ${Math.max(0, Math.round((van.health - 50) * 2))} % celých`;
  yield* m.reach(g.city.places.hospoda, 6.5, 'Zavez pivo ke Kanci', { vehicle: van, stop: true });
  yield* m.say('pub', SCRIPT.pivo4);
}

function* funeral(m: Missions): Script {
  const g = m.g;
  yield* m.say('trafika', SCRIPT.pohreb1, SCRIPT.pohreb2, SCRIPT.pohreb3, SCRIPT.pohreb4, SCRIPT.pohreb5);
  const kuna = m.car('kuna', 236, 312.4, 0, [0.12, 0.12, 0.14]);
  const coffin = (g.coffin = new Coffin(kuna));
  yield* m.getIn(kuna, 'Nasedni do smuteční Kuny před trafikou');
  g.message('Brzdi a zatáčej jemně, jinak Lojza vystoupí.', 'info');
  m.timer = 150;
  m.check(() => (kuna.wreck ? 'Kuna shořela. Lojza dostal nechtěný žeh.' : null));
  m.status = () => (coffin.loaded ? `Popruhy: ${Math.max(0, Math.round((1 - coffin.strain) * 100))} %` : 'Strejda je na silnici!') + (coffin.falls ? ` · spadl ${coffin.falls}×` : '');
  const yard = g.city.places.hrbitov;
  for (;;) {
    if (!coffin.loaded) {
      m.objective = coffin.loading > 0 ? 'Nakládáme… stůj!' : 'Zastav autem u rakve a nalož strejdu';
      m.target = coffin.box;
      m.ring = 3;
    } else if (g.player.vehicle !== kuna) {
      m.objective = 'Vrať se do Kuny, Lojza čeká';
      m.target = kuna;
    } else {
      m.objective = 'Odvez strejdu na hřbitov (jemně!)';
      m.target = yard;
      m.ring = 6;
      if (dist(kuna.x, kuna.z, yard.x, yard.z) < 8 && kuna.speed < 2.5) break;
    }
    yield;
  }
  m.payout = Math.max(200, 2000 - coffin.falls * 300);
  m.timer = null;
  m.status = null;
  m.take(kuna);
  g.coffin = null;
  const falls = coffin.falls;
  yield* m.say('graveyard', SCRIPT.pohreb6, falls === 0 ? SCRIPT.pohrebOk : falls < 3 ? SCRIPT.pohrebPar : SCRIPT.pohrebHodne, SCRIPT.pohreb7);
}

function* yellowLynx(m: Missions): Script {
  const g = m.g;
  yield* m.say('garage', SCRIPT.rys1, SCRIPT.rys2, SCRIPT.rys3);
  const rys = m.car('rys', 379, 357, 0, [0.97, 0.78, 0.08]);
  rys.tag = 'starosta';
  yield* m.getIn(rys, 'Vezmi starostův žlutý Rys před radnicí');
  g.wanted.setStars(2);
  g.message('Starosta má alarm napojený na služebnu! Setřes policajty.', 'bad');
  const garage = g.city.places.ruda;
  m.check(() => (rys.wreck ? 'Ze starostova Rysa zbyl jen ohořelý vrak.' : null));
  for (;;) {
    if (g.wanted.stars > 0) {
      m.objective = 'Setřes policajty – ujeď z dohledu, nebo zajeď do Lakovny';
      m.target = g.city.places.lakovna;
    } else if (g.player.vehicle !== rys) {
      m.objective = 'Vrať se do Rysa';
      m.target = rys;
    } else {
      m.objective = 'Odvez Rysa do Rudova autoservisu';
      m.target = garage;
      if (dist(rys.x, rys.z, garage.x, garage.z) < 7 && rys.speed < 3) break;
    }
    yield;
  }
  m.take(rys);
  yield* m.say('garage', SCRIPT.rys4);
}

function* paintRevenge(m: Missions): Script {
  const g = m.g;
  yield* m.say('pub', SCRIPT.barva1, SCRIPT.barva2, SCRIPT.barva3);
  g.arms.select('paint');
  g.message('Drž BARVA (nebo klepni na auto). Každýho dvakrát.', 'info');
  const neon: [number, number, number][] = [[0.2, 1, 0.3], [1, 0.2, 0.75], [0.1, 0.85, 1], [1, 0.5, 0.05], [0.65, 0.25, 1]];
  const spots = [[2, 3, 3, 3], [3, 2, 4, 2], [4, 3, 4, 4], [2, 2, 2, 3], [3, 4, 2, 4]];
  const cars = spots.map(([i, j, k, l], n) => {
    const a = g.city.roads.nodes[j * 6 + i], b = g.city.roads.nodes[l * 6 + k];
    const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
    const off = g.city.roads.lane(a.id, b.id);
    const d = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / d, uz = (b.z - a.z) / d;
    for (const o of [...g.vehicles]) if (!o.keep && o !== g.player.vehicle && dist(o.x, o.z, x, z) < 8) g.removeVehicle(o);
    const v = m.car(n % 2 ? 'jezevec' : 'rys', x - uz * off, z + ux * off, Math.atan2(uz, ux), neon[n]);
    v.driver = 'ai';
    v.ai = newAi('tuner', a.id, b.id);
    v.tag = 'target';
    return v;
  });
  m.timer = 240;
  const hit = new Set<Vehicle>();
  while (hit.size < cars.length) {
    for (const v of cars)
      if (!hit.has(v) && (v.paint >= 2 || v.wreck)) {
        hit.add(v);
        v.tag = 'painted';
        g.message(pick(['Zásah! Frajer pláče!', 'Ten se nestačí divit!', 'Teď má kapotu jak velikonoční vajíčko!', 'Tuning zdarma!']), 'good');
      }
    let best: Vehicle | null = null, bd = Infinity;
    for (const v of cars) {
      const d = dist(v.x, v.z, g.player.x, g.player.z);
      if (!hit.has(v) && d < bd) {
        bd = d;
        best = v;
      }
    }
    m.target = best;
    m.objective = `Obarvi tuningáře (2 zásahy): ${hit.size}/${cars.length}`;
    yield;
  }
  yield* m.say('pub', SCRIPT.barva4);
}

function* smokescreen(m: Missions): Script {
  const g = m.g;
  yield* m.say('office', SCRIPT.clona1, SCRIPT.clona2, SCRIPT.clona3);
  m.target = null;
  while (g.wanted.stars < 3) {
    m.objective = 'Naštvi policii na 3 hvězdy';
    yield;
  }
  let left = 60;
  while (left > 0) {
    if (g.wanted.stars >= 3) {
      left -= m.dt;
      m.objective = `Utíkej jim ještě ${Math.ceil(left)} s`;
    } else m.objective = 'Vychládají! Přidej jim práci (3 hvězdy)';
    yield;
  }
  while (g.wanted.stars > 0) {
    m.objective = 'Hotovo. Teď se ztrať (Lakovna smaže hvězdy)';
    m.target = g.city.places.lakovna;
    yield;
  }
  yield* m.say('office', SCRIPT.clona4);
}

/** race route as [column, row] of crossroads */
const RACE: [number, number][] = [[4, 5], [4, 3], [2, 3], [2, 1], [4, 1], [4, 2], [5, 2], [5, 5], [4, 5]];

function* nightRace(m: Missions): Script {
  const g = m.g;
  yield* m.say('garage', SCRIPT.zavod1, SCRIPT.zavod2, SCRIPT.zavod3);
  g.clock = 22.2 * 60;
  g.wanted.clear();
  const pts = RACE.map(([i, j]) => {
    const n = g.city.roads.nodes[j * 6 + i];
    return { x: n.x, z: n.z };
  });
  const sx = pts[0].x, sz = pts[0].z;
  for (const o of g.vehicles) if (o !== g.player.vehicle && dist(o.x, o.z, sx, sz - 10) < 24) g.removeVehicle(o);
  if (g.player.vehicle) g.player.exit(true);
  // the first leg runs north
  const me = m.car('rys', sx + 3, sz - 6, -Math.PI / 2, [0.95, 0.95, 0.97]);
  g.player.place(sx + 5, sz - 6);
  g.enterNow(me);
  const rivals = [
    { car: m.car('rys', sx - 3, sz - 6, -Math.PI / 2, [0.12, 0.45, 0.95]), skill: 0.93, next: 1 },
    { car: m.car('rys', sx + 3, sz + 1, -Math.PI / 2, [0.85, 0.12, 0.1]), skill: 0.86, next: 1 },
  ];
  for (const r of rivals) {
    r.car.driver = 'ai';
    r.car.ai = newAi('racer', 0, 0);
  }
  g.snapCamera();
  for (let n = 3; n > 0; n--) {
    g.message(String(n), 'info');
    g.audio.count(false);
    g.narrate(n === 3 ? NARR.three : n === 2 ? NARR.two : NARR.one);
    let t = 1;
    while (t > 0) {
      t -= m.dt;
      me.throttle = 0;
      me.brake = 0;
      me.vx = me.vz = 0;
      yield;
    }
  }
  g.message('JEĎ!', 'good');
  g.audio.count(true);
  g.narrate(NARR.go);
  let next = 1;
  let stuck = 0;
  m.check(() => (me.wreck ? 'Závodní auto je na odpis.' : null));
  while (next < pts.length) {
    const playerProgress = next - clamp(dist(me.x, me.z, pts[next].x, pts[next].z) / 300, 0, 0.99);
    let ahead = 0;
    for (const r of rivals) {
      if (r.next >= pts.length) throw new Fail('Někdo byl v cíli dřív.');
      const p = pts[r.next], q = pts[r.next - 1], after = pts[r.next + 1];
      const d = dist(r.car.x, r.car.z, p.x, p.z);
      const prog = r.next - clamp(d / 300, 0, 0.99);
      if (prog > playerProgress) ahead++;
      // rubber band: leaders ease off, stragglers push
      const band = clamp(1 + (playerProgress - prog) * 0.16, 0.86, 1.14);
      let speed = 33 * r.skill * band;
      let tx = p.x, tz = p.z;
      if (after) {
        const turn = Math.abs(angleDiff(Math.atan2(p.z - q.z, p.x - q.x), Math.atan2(after.z - p.z, after.x - p.x)));
        if (turn > 0.5 && d < 36) speed = Math.min(speed, 12 + d * 0.3);
        if (d < 11) {
          tx = p.x + (after.x - p.x) * 0.12;
          tz = p.z + (after.z - p.z) * 0.12;
        }
      }
      // aim a bit ahead along the leg so they hold the road
      const lx = p.x - q.x, lz = p.z - q.z, ll = Math.hypot(lx, lz) || 1;
      const along = clamp(((r.car.x - q.x) * lx + (r.car.z - q.z) * lz) / ll + 22, 0, ll);
      if (d > 26) {
        tx = q.x + (lx / ll) * along;
        tz = q.z + (lz / ll) * along;
      }
      const ai = r.car.ai!;
      if (ai.reverse > 0) {
        ai.reverse -= m.dt;
        r.car.throttle = 0;
        r.car.brake = 1;
        r.car.steer = 0.7;
      } else {
        steerTo(r.car, tx, tz, speed);
        if (r.car.speed < 2 && r.car.throttle > 0.3) ai.stuck += m.dt;
        else ai.stuck = 0;
        if (ai.stuck > 1.2) {
          ai.stuck = 0;
          ai.reverse = 1;
        }
      }
      if (d < 10) r.next++;
    }
    const target = pts[next];
    if (dist(me.x, me.z, target.x, target.z) < 11 && g.player.vehicle === me) {
      next++;
      g.audio.pickup();
      if (next >= pts.length) break;
    }
    if (g.player.vehicle !== me) {
      stuck += m.dt;
      if (stuck > 12) throw new Fail('Závod nečeká na chodce.');
    } else stuck = 0;
    m.target = pts[next];
    m.ring = 9;
    m.objective = `Závod: brána ${next}/${pts.length - 1} · jsi ${ahead + 1}.`;
    yield;
  }
  for (const r of rivals) g.player.release(r.car);
  yield* m.say('garage', SCRIPT.zavod4);
}

function* bigJob(m: Missions): Script {
  const g = m.g;
  yield* m.say('office', SCRIPT.kseft1, SCRIPT.kseft2, SCRIPT.kseft3);
  const van = m.car('mravenec', 752, 646, Math.PI, [0.92, 0.92, 0.9]);
  m.check(() => (van.wreck ? 'Dodávka shořela i se sochou.' : null));
  yield* m.getIn(van, 'Nasedni do Kocourkovy dodávky');
  const hall = g.city.places.radnice;
  g.showStatue(hall.x + 6, hall.z + 5);
  let load = 0;
  while (load < 4) {
    if (g.player.vehicle !== van) {
      m.objective = 'Vrať se do dodávky';
      m.target = van;
      load = 0;
    } else if (dist(van.x, van.z, hall.x + 6, hall.z + 5) < 7 && van.speed < 1.5) {
      load += m.dt;
      m.target = null;
      m.objective = `Nakládáme sochu… stůj! ${Math.max(1, Math.ceil(4 - load))}`;
    } else {
      load = 0;
      m.objective = 'Zajeď s dodávkou před radnici a zastav';
      m.target = { x: hall.x + 6, z: hall.z + 6 };
    }
    yield;
  }
  g.hideStatue();
  g.audio.pickup();
  g.wanted.setStars(4);
  g.message('Celé město je na nohou!', 'bad');
  g.narrate(NARR.city);
  m.timer = 160;
  const station = g.city.places.nadrazi;
  m.status = () => `Dodávka: ${Math.max(0, Math.round(van.health))} %`;
  for (;;) {
    if (g.wanted.stars < 3 && dist(van.x, van.z, station.x, station.z) > 120) g.wanted.setStars(3);
    if (g.player.vehicle !== van) {
      m.objective = 'Vrať se do dodávky';
      m.target = van;
    } else {
      m.objective = 'Dostaň sochu na nádraží!';
      m.target = station;
      if (dist(van.x, van.z, station.x, station.z) < 8 && van.speed < 4) break;
    }
    yield;
  }
  g.wanted.clear();
  m.take(van);
  yield* m.say('station', SCRIPT.kseft4, SCRIPT.kseft5, SCRIPT.kseft6);
  yield* m.say('kitchen', SCRIPT.kseft7);
}

export const STORY: Mission[] = [
  { id: 'nakup', giver: 'trafika', who: BABKA, title: 'Nákup pro babku', reward: 500, run: groceries },
  { id: 'pivo', giver: 'hospoda', who: FRANTA, title: 'Pivo musí dotéct', reward: 1500, run: beer },
  { id: 'pohreb', giver: 'trafika', who: BABKA, title: 'Poslední jízda strejdy Lojzy', reward: 2000, run: funeral },
  { id: 'prase', giver: 'koza', who: KROUPA, title: 'Prase zdrhlo', reward: 3000, run: pigHunt },
  { id: 'rys', giver: 'ruda', who: RUDA, title: 'Starostův Rys', reward: 4000, run: yellowLynx },
  { id: 'barva', giver: 'hospoda', who: FRANTA, title: 'Barevná odveta', reward: 3000, run: paintRevenge },
  { id: 'clona', giver: 'kocourek', who: BOSS, title: 'Kouřová clona', reward: 5000, run: smokescreen },
  { id: 'bal', giver: 'hospoda', who: FRANTA, title: 'Hasičský bál', reward: 2500, run: barnFire },
  { id: 'exekutor', giver: 'trafika', who: BABKA, title: 'Ťuk, ťuk', reward: 4500, run: stickers },
  { id: 'zajezd', giver: 'kocourek', who: BOSS, title: 'Zájezd s hrncema', reward: 4800, run: dayOut },
  { id: 'zavod', giver: 'ruda', who: RUDA, title: 'Brodský okruh', reward: 6000, run: nightRace },
  { id: 'kseft', giver: 'kocourek', who: BOSS, title: 'Velký kšeft', reward: 50000, run: bigJob },
];

// ---------------------------------------------------------------------------

interface Fare { state: 'pickup' | 'drive'; ped: Ped | null; from: Target; to: Target & { id: string; name: string }; time: number; gender: 'm' | 'f'; voice: Persona; actor: number }

export class Missions {
  g: Game;
  done = new Set<string>();
  gnomes = new Set<number>();
  active: Mission | null = null;
  objective = '';
  target: Target | null = null;
  /** radius of the ring drawn at the target */
  ring = 3.2;
  timer: number | null = null;
  status: (() => string) | null = null;
  /** overrides the reward when the job went badly */
  payout: number | null = null;
  /** which piece of news follows, if not the usual one */
  outcome: string | null = null;
  /** a second place that would do as well */
  other: Target | null = null;
  /** things and people that exist only for the job */
  props: Prop[] = [];
  actors: Actor[] = [];
  trigger: Trigger | null = null;
  /** people of the street called in for the job; they are let go when it ends */
  private guests: Ped[] = [];
  /** what the town remembers: how a job ended, what was bought */
  flags = new Set<string>();
  dt = 0;
  private gen: Script | null = null;
  private checks: (() => string | null)[] = [];
  private cars: Vehicle[] = [];
  private armed = false;
  private fare: Fare | null = null;
  private taxiWait = 0;

  constructor(g: Game) {
    this.g = g;
  }

  get next(): Mission | null {
    return STORY.find((m) => !this.done.has(m.id)) ?? null;
  }

  // ---------- helpers for the scripts ----------
  *say(scene: PlaceId, ...parts: Line[][]): Script {
    this.g.talk(parts.flat(), undefined, scene);
    while (this.g.dialog) yield;
  }

  car(type: Parameters<Game['spawnVehicle']>[0], x: number, z: number, a: number, color?: [number, number, number]): Vehicle {
    const g = this.g;
    for (const o of [...g.vehicles]) if (!o.keep && o !== g.player.vehicle && dist(o.x, o.z, x, z) < 4.5) g.removeVehicle(o);
    const v = g.spawnVehicle(type, x, z, a, color);
    v.keep = true;
    this.cars.push(v);
    return v;
  }

  prop(id: PropId, x: number, y: number, z: number, a = 0): Prop {
    const p: Prop = { id, x, y, z, a };
    this.props.push(p);
    return p;
  }

  /** keep somebody from wandering off or being drawn into a chat until the job is over */
  guest(p: Ped, traits: Partial<Ped>): Ped {
    this.guests.push(p);
    return Object.assign(p, { busy: true }, traits);
  }

  /** tidy up before the last word: nothing left to point at, nothing left to draw */
  clear() {
    this.props = [];
    this.actors = [];
    this.trigger = null;
    this.other = this.target = null;
    this.status = null;
    this.objective = '';
  }

  /** the job's own song, if the radio has it */
  tune(song: string) {
    this.g.tuneTo(song);
  }

  /** the car is handed over and leaves the game */
  take(v: Vehicle) {
    if (this.g.player.vehicle === v) {
      v.vx = v.vz = 0;
      this.g.player.exit(true);
    }
    this.g.removeVehicle(v);
  }

  check(fn: () => string | null) {
    this.checks.push(fn);
  }

  *getIn(v: Vehicle, text: string): Script {
    while (this.g.player.vehicle !== v) {
      if (v.wreck) throw new Fail('Auto je zničené.');
      this.objective = text;
      this.target = v;
      yield;
    }
  }

  *reach(at: Target, radius: number, text: string, opts: { vehicle?: Vehicle; stop?: boolean } = {}): Script {
    for (;;) {
      const p = this.g.player;
      if (opts.vehicle && p.vehicle !== opts.vehicle) {
        this.objective = 'Vrať se do auta';
        this.target = opts.vehicle;
      } else {
        this.objective = text;
        this.target = at;
        this.ring = Math.min(radius, 6);
        if (dist(p.x, p.z, at.x, at.z) < radius && (!opts.stop || p.speed < 3)) return;
      }
      yield;
    }
  }

  // ---------- events ----------
  onEnter(_v: Vehicle) {
    this.taxiWait = 1.5;
  }
  onEscaped() {}

  fail(why: string) {
    if (!this.active) return;
    const title = this.active.title;
    this.stop();
    this.g.showBanner('ÚKOL NEVYŠEL', `${title} — ${why}`, 'bad');
    this.g.audio.fail();
    this.g.narrate(NARR.failed);
  }

  private succeed() {
    const m = this.active!;
    const pay = this.payout ?? m.reward;
    const news = NEWS_AFTER[this.outcome ?? m.id];
    this.done.add(m.id);
    this.stop(true);
    this.g.player.money += pay;
    this.g.showBanner(m.id === 'kseft' ? 'KONEC PŘÍBĚHU' : 'ÚKOL SPLNĚN', m.id === 'kseft' ? `Velký kšeft vyšel! +${pay.toLocaleString('cs-CZ')} Kč · Díky za hraní.` : `${m.title} · +${pay.toLocaleString('cs-CZ')} Kč`, 'good');
    this.g.audio.success();
    this.g.narrate(m.id === 'kseft' ? NARR.end : NARR.done);
    this.g.news(news, 9);
    this.g.save();
  }

  private stop(success = false) {
    for (const v of this.cars) {
      if (v.dead) continue;
      v.keep = false;
      v.tag = '';
      // rivals and tuners drive on as ordinary traffic
      if (v.driver === 'ai' && v.ai?.kind === 'racer') this.g.player.release(v);
      if (v.driver === 'ai' && v.ai?.kind === 'tuner') v.ai.kind = 'cruise';
      if (!success && v.driver === 'none' && v !== this.g.player.vehicle) v.idle = 1000;
    }
    this.cars = [];
    this.checks = [];
    this.gen = null;
    this.active = null;
    this.timer = null;
    this.status = null;
    this.payout = null;
    this.outcome = null;
    this.clear();
    for (const p of this.guests) {
      if (p.gone || p.state === 'dead') continue;
      p.busy = false;
      p.walk = null;
      p.pace = rnd(1, 1.6);
      if (p.state === 'idle') p.timer = 1;
    }
    this.guests = [];
    this.ring = 3.2;
    this.armed = false;
    this.g.dialog = null;
    this.g.coffin = null;
    this.g.hideStatue();
  }

  abort() {
    if (this.active) this.stop();
    this.cancelFare();
  }

  private start(m: Mission) {
    this.cancelFare();
    this.g.toasts = [];
    this.active = m;
    this.gen = m.run(this);
    this.g.showBanner(m.title, m.who, 'info');
    this.g.narrate(TITLES[m.id]);
  }

  update(dt: number) {
    this.dt = dt;
    this.gnomeStep();
    if (this.active) {
      try {
        if (this.timer !== null && !this.g.dialog) {
          this.timer -= dt;
          if (this.timer <= 0) throw new Fail('Čas vypršel.');
        }
        for (const c of this.checks) {
          const why = c();
          if (why) throw new Fail(why);
        }
        if (this.gen!.next().done) this.succeed();
      } catch (e) {
        if (e instanceof Fail) this.fail(e.why);
        else throw e;
      }
      return;
    }
    const m = this.next;
    if (m) {
      const at = this.g.city.places[m.giver];
      const p = this.g.player;
      const d = dist(p.x, p.z, at.x, at.z);
      if (d > 7) this.armed = true;
      if (this.armed && d < 3.4 && p.speed < 4 && this.g.wanted.stars === 0) {
        this.start(m);
        return;
      }
      if (d < 3.4 && this.g.wanted.stars > 0 && this.armed) {
        this.armed = false;
        this.g.message('S policajtama za zadkem se nikdo bavit nebude.', 'bad');
      }
    }
    this.taxi(dt);
  }

  /** first visit: the marker counts even if the player starts inside it */
  arm() {
    this.armed = true;
  }

  private gnomeStep() {
    const g = this.g;
    g.city.gnomes.forEach((n, i) => {
      if (this.gnomes.has(i)) return;
      if (dist(n.x, n.z, g.player.x, g.player.z) > (g.player.vehicle ? 2.6 : 1.5)) return;
      this.gnomes.add(i);
      const all = this.gnomes.size === g.city.gnomes.length;
      g.player.money += all ? 10500 : 500;
      g.fx.money(n.x, n.z, all ? 10500 : 500);
      g.fx.sparks(n.x, 0.8, n.z, 24);
      g.message(all ? 'Máš všech 12 zlatých trpaslíků! +10 000 Kč navíc.' : `Zlatý trpaslík ${this.gnomes.size}/${g.city.gnomes.length}`, 'good');
      g.audio.pickup();
      g.bark('gnome', GNOMES[(this.gnomes.size - 1) % GNOMES.length], () => ({ x: n.x, y: 1.8, z: n.z }), { prio: YOU, vol: 1.2, life: 4 });
      g.save();
    });
  }

  private cancelFare() {
    if (this.fare?.ped) this.fare.ped.walk = null;
    this.fare = null;
  }

  private taxi(dt: number) {
    const g = this.g;
    const p = g.player;
    const v = p.vehicle;
    if (!v || v.type !== 'taxi' || g.wanted.stars > 0) {
      if (this.fare) {
        g.message('Taxikaření přerušeno.', 'info');
        this.cancelFare();
        this.objective = '';
        this.target = null;
        this.timer = null;
      }
      this.taxiWait = 1.5;
      return;
    }
    if (!this.fare) {
      this.taxiWait -= dt;
      if (this.taxiWait > 0) return;
      const pts = g.city.walks.flatMap((w) => w.pts).map(([x, z]) => ({ x, z })).filter((t) => {
        const d = dist(t.x, t.z, p.x, p.z);
        return d > 50 && d < 170;
      });
      if (!pts.length) return;
      const from = pick(pts);
      const places = Object.values(g.city.places).filter((q) => dist(q.x, q.z, from.x, from.z) > 160);
      const to = pick(places);
      // the passenger's voice is one that has this destination recorded
      const woman = Math.random() < 0.5;
      const cast = fareVoice(to.id, woman);
      const ped = g.peds.make(from.x, from.z, false, woman ? 'f' : 'm', cast.persona);
      ped.actor = cast.actor;
      ped.spoke = true;
      ped.state = 'idle';
      ped.timer = 999;
      ped.busy = true;
      this.fare = { state: 'pickup', ped, from, to, time: 0, gender: ped.gender, voice: ped.persona!, actor: ped.actor };
      g.message('Dispečink: máš zákazníka!', 'info');
      g.narrate(NARR.fare);
      return;
    }
    const f = this.fare;
    f.time += dt;
    if (f.state === 'pickup') {
      if (!f.ped || f.ped.gone || !g.peds.list.includes(f.ped)) {
        this.cancelFare();
        return;
      }
      f.ped.state = 'idle';
      f.ped.timer = 999;
      this.objective = 'Taxi: zastav u zákazníka';
      this.target = f.ped;
      this.ring = 3.5;
      if (dist(v.x, v.z, f.ped.x, f.ped.z) < 6 && v.speed < 1.5) {
        g.peds.list.splice(g.peds.list.indexOf(f.ped), 1);
        f.ped.gone = true;
        f.ped = null;
        f.state = 'drive';
        f.time = 0;
        g.audio.door();
        const where = TO[f.to.id] ?? `Na místo: ${f.to.name}.`;
        const hello = pick(part(HELLO, f.voice, f.actor));
        const actor = actorOf(f.voice, f.actor);
        g.message(`„${clean(where)} ${clean(hello)}“`, 'info');
        const first = g.voices.say(actor, where, { ch: 'street', urgent: true });
        g.voices.say(actor, hello, { ch: 'street', urgent: true, after: first });
        g.street.take(YOU, first, sayTime(where) + sayTime(hello));
      }
      return;
    }
    this.objective = `Taxi: odvez zákazníka – ${f.to.name}`;
    this.target = f.to;
    this.ring = 4;
    if (dist(v.x, v.z, f.to.x, f.to.z) < 9 && v.speed < 2) {
      const d = dist(f.from.x, f.from.z, f.to.x, f.to.z);
      const bonus = Math.max(0, Math.round((d / 9 - f.time) * 6));
      const condition = clamp(v.health / 100, 0.4, 1);
      const pay = Math.round((70 + d * 1.2 + bonus) * condition / 10) * 10;
      p.money += pay;
      g.fx.money(v.x, v.z, pay);
      g.audio.coin();
      g.save();
      const out = g.peds.make(v.x + rnd(-2, 2), v.z + 2.2, false, f.gender, f.voice);
      out.actor = f.actor;
      out.spoke = true;
      out.state = 'walk';
      g.peds.speak(out, BYE, YOU);
      this.fare = null;
      this.objective = '';
      this.target = null;
      this.taxiWait = 4;
    }
  }

  /** rings and columns of light drawn by the renderer */
  markers(out: Marker[]) {
    const g = this.g;
    if (!this.active && this.next) {
      const at = g.city.places[this.next.giver];
      out.push({ x: at.x, z: at.z, r: 2.4, h: 4.5, color: YELLOW });
    }
    if (this.target) out.push({ x: this.target.x, z: this.target.z, r: this.ring, h: 6, color: this.active ? GREEN : YELLOW });
    if (this.other) out.push({ x: this.other.x, z: this.other.z, r: this.ring, h: 6, color: BLUE });
  }
}
