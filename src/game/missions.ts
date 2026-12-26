/** story missions, the taxi side job and the golden gnomes */
import { angleDiff, clamp, dist } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import type { Marker } from '../gfx/renderer.ts';
import { Coffin } from './coffin.ts';
import type { Game } from './game.ts';
import { GNOMES, NEWS_AFTER, TAXI_BYE, TAXI_HELLO } from './lines.ts';
import type { Ped } from './peds.ts';
import { newAi, steerTo } from './traffic.ts';
import type { Vehicle } from './vehicle.ts';

export interface Line { who: string; text: string }
export interface Target { x: number; z: number }
type Script = Generator<void, void, void>;

interface Mission {
  id: string;
  giver: string;
  who: string;
  title: string;
  reward: number;
  run: (m: Missions) => Script;
}

class Fail {
  why: string;
  constructor(why: string) {
    this.why = why;
  }
}

const L = (who: string, ...texts: string[]): Line[] => texts.map((text) => ({ who, text }));
const ME = 'Tonda';
const BABKA = 'Babka Libuše';
const FRANTA = 'Hospodský Franta';
const RUDA = 'Mechanik Ruda';
const BOSS = 'Pan Kocourek';

const YELLOW: [number, number, number] = [1, 0.78, 0.1];
const GREEN: [number, number, number] = [0.25, 1, 0.45];

// ---------------------------------------------------------------------------

function* groceries(m: Missions): Script {
  const g = m.g;
  yield* m.say(
    L(BABKA, 'Tondo! No konečně. Už jsem myslela, že tě zavřeli. Zase.', 'Nohy mě neposlouchaj, hlava mě neposlouchá a děda mě neposlouchal už zaživa.', 'Skoč mi do večerky pro nákup a hoď mi ho domů. Tady máš seznam.'),
    L(ME, 'Rohlíky, mlíko, bylinná… a smuteční věnec?'),
    L(BABKA, 'Ten je pro mě. Chci si ho vyzkoušet, dokud mě to baví.', 'Auto si klidně vezmi. Jen ho vrať, kde’s ho vzal. Nebo aspoň kousek vedle.'),
  );
  g.message('Zelená záře ukazuje cíl. U auta zmáčkni NASTOUPIT.', 'info');
  yield* m.reach(g.city.places.vecerka, 3.6, 'Dojdi (nebo dojeď) do večerky', { stop: true });
  yield* m.say(
    L('Prodavač', 'Pro babičku Libuši? Rohlíky jsou od středy, mlíko od pondělí a věnec z druhé ruky.'),
    L(ME, 'Z druhé ruky?'),
    L('Prodavač', 'Klid. Ten první už ho nepotřebuje.'),
  );
  yield* m.reach(g.city.places.panelak, 4.5, 'Odvez nákup k babčinu paneláku', { stop: true });
  yield* m.say(
    L(BABKA, 'Hodnej kluk. Tady máš pětikilo. Koláč nedostaneš, ten je na pohřeb.'),
    L(ME, 'Na čí?'),
    L(BABKA, 'To se uvidí. Franta v hospodě U Kance někoho shání, běž za ním.'),
  );
}

function* beer(m: Missions): Script {
  const g = m.g;
  yield* m.say(
    L(FRANTA, 'Tondo, katastrofa. Došlo pivo. Štamgasti začínaj mluvit o politice.', 'Pepa už řekl slovo „rozpočet“. Nemáme moc času.'),
    L(ME, 'A kde to pivo je?'),
    L(FRANTA, 'U pivovaru stojí zelená dodávka plná sudů. Šofér spí, klíčky v zapalování.', 'Jeď s citem. Když ty sudy rozbiješ, budem spolu pít vodu do smrti. Tvý.'),
  );
  const van = m.car('mravenec', 262, 60, Math.PI, [0.16, 0.5, 0.26]);
  yield* m.getIn(van, 'Nasedni do pivovarské dodávky');
  m.timer = 80;
  m.check(() => (van.health < 50 ? 'Sudy popraskaly a kanály v Brodě jsou šťastný.' : null));
  m.status = () => `Sudy: ${Math.max(0, Math.round((van.health - 50) * 2))} % celých`;
  yield* m.reach(g.city.places.hospoda, 6.5, 'Zavez pivo ke Kanci', { vehicle: van, stop: true });
  yield* m.say(
    L(FRANTA, 'Zlatej kluk! Nalejvá se! Pepo, o rozpočtu už ani slovo.', 'Jo, a babka tě sháněla. Prej rodinná tragédie. Tvářila se spokojeně.'),
  );
}

function* funeral(m: Missions): Script {
  const g = m.g;
  yield* m.say(
    L(BABKA, 'Tondo, mám smutnou zprávu. Strejda Lojza umřel.'),
    L(ME, 'To je mi líto.'),
    L(BABKA, 'Mně taky. Dlužil mi tři stovky.', 'Pohřebák je v servisu, tak jsme ho přivázali na střechu Kuny. Odvez ho na hřbitov za pivovarem.', 'Jen jemně. Popruhy jsou z výprodeje a Lojza má na prstě můj prsten.'),
    L(ME, 'Vy jste mu ho dala?'),
    L(BABKA, 'Ne. Vzal si ho. Proto s ním jedeš ty, a ne cizí lidi.'),
  );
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
  yield* m.say(
    L('Farář', 'Drazí pozůstalí… a Tondo.', 'Lojza byl člověk, který… který byl. Amen.'),
    L(BABKA, falls === 0 ? 'Krásně jsi ho dovezl. Takhle v klidu nejel ani zaživa.' : falls < 3 ? `Vypadl jen ${falls}×. To on z hospody padal častějc.` : `Vypadl ${falls}×. Aspoň se naposledy pořádně proběhl.`, 'Prsten mám zpátky. Tady máš za odvoz.'),
  );
}

function* yellowLynx(m: Missions): Script {
  const g = m.g;
  yield* m.say(
    L(RUDA, 'Starosta si koupil žlutýho Rysa. Za obecní, samozřejmě.', 'Stojí před radnicí. Přivez mi ho, dostane nový lak a nový rodný list.'),
    L(ME, 'To je krádež.'),
    L(RUDA, 'To je přerozdělování. Starosta to dělá od rána do večera a ještě za to bere plat.', 'Jen mi sem nepřitáhni policajty. Posledně chtěli kafe a dva dny neodešli.'),
  );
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
  yield* m.say(L(RUDA, 'Paráda. Přestříkám ho na mysliveckou zeleň a starosta ho nepozná ani v zrcátku.', 'Čtyři tisíce. A Franta zase brečí kvůli frajírkům s tuningem, stav se.'));
}

function* paintRevenge(m: Missions): Script {
  const g = m.g;
  yield* m.say(
    L(FRANTA, 'Pět frajírků v našlapanejch károch mi každou noc túruje pod oknem.', 'Jeden má výfuk tak velkej, že v něm bydlí kuna. Ta živá.', 'Tady máš značkovač z firemního teambuildingu. Obarvi je. Všech pět.'),
    L(ME, 'Nebude to mít dohru?'),
    L(FRANTA, 'Dohru má všechno. Tahle bude aspoň barevná. Každýho dvakrát, tlačítko BARVA.'),
  );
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
  yield* m.say(L(FRANTA, 'Teď svítěj i bez neonů! Tři tisíce a pivo na účet podniku.', 'Pan Kocourek se po tobě ptal. Bacha, ten nosí kravatu i v sauně.'));
}

function* smokescreen(m: Missions): Script {
  const g = m.g;
  yield* m.say(
    L(BOSS, 'Pane Tondo. Posaďte se. Ne, stůjte, mám novou sedačku.', 'Nejsem žádný korupčník. Jen pomáhám penězům najít domov.', 'Dnes potřebuji, aby policie hledala někoho jiného. Konkrétně vás.', 'Získejte tři hvězdy, minutu jim utíkejte a pak zmizte.'),
    L(ME, 'A když mě chytnou?'),
    L(BOSS, 'Pak se neznáme. Ani já vás, ani vy mě, ani vaše maminka vás.'),
  );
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
  yield* m.say(L(BOSS, 'Výtečně. Zatímco honili vás, přestěhoval jsem účetnictví. Do kamen.', 'Pět tisíc. Na faktuře bude „poradenské služby“. Jako u všeho.'));
}

/** race route as [column, row] of crossroads */
const RACE: [number, number][] = [[4, 5], [4, 3], [2, 3], [2, 1], [4, 1], [4, 2], [5, 2], [5, 5], [4, 5]];

function* nightRace(m: Missions): Script {
  const g = m.g;
  yield* m.say(
    L(RUDA, 'Dneska v noci se jede Brodský okruh. Startovný platím já, ty vyhraješ.', 'Auto ti půjčím. Když rozbiješ auto, zaplatíš ho. Když sebe, platí pojišťovna.'),
    L(ME, 'A brzdy fungujou?'),
    L(RUDA, 'Brzdy jsou pro lidi, co si nevěřej.'),
  );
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
  yield* m.say(L(RUDA, 'No vidíš! Šest tisíc je tvejch. A to auto si klidně nech, stejně není moje.', 'Kocourek má prej životní kšeft. Já bych mu nevěřil ani dobrý den.'));
}

function* bigJob(m: Missions): Script {
  const g = m.g;
  yield* m.say(
    L(BOSS, 'Na radnici stojí zlatý havran. Patří městu. Takže tak trochu i nám.', 'Vezměte dodávku, naložte sochu a dopravte ji na nádraží. Ve vagónu sedm čekají na „zahradní nábytek“.'),
    L(ME, 'A policie?'),
    L(BOSS, 'Ta bude. Hodně. Zmobilizovali i strážmistra v důchodu.'),
  );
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
  yield* m.say(
    L(BOSS, 'Nádhera! Mimochodem, ten havran je sádrový a jen natřený bronzem.'),
    L(ME, 'Cože?!'),
    L(BOSS, 'Klid. Pojištěný je jako zlatý. Vítejte ve firmě, partnere. Padesát tisíc, doklad nečekejte.'),
    L(BABKA, 'Tondo! Viděla jsem tě v televizi. Konečně jsi někdo. Zítra mi přivezeš uhlí, hvězdo.'),
  );
}

export const STORY: Mission[] = [
  { id: 'nakup', giver: 'trafika', who: BABKA, title: 'Nákup pro babku', reward: 500, run: groceries },
  { id: 'pivo', giver: 'hospoda', who: FRANTA, title: 'Pivo musí dotéct', reward: 1500, run: beer },
  { id: 'pohreb', giver: 'trafika', who: BABKA, title: 'Poslední jízda strejdy Lojzy', reward: 2000, run: funeral },
  { id: 'rys', giver: 'ruda', who: RUDA, title: 'Starostův Rys', reward: 4000, run: yellowLynx },
  { id: 'barva', giver: 'hospoda', who: FRANTA, title: 'Barevná odveta', reward: 3000, run: paintRevenge },
  { id: 'clona', giver: 'kocourek', who: BOSS, title: 'Kouřová clona', reward: 5000, run: smokescreen },
  { id: 'zavod', giver: 'ruda', who: RUDA, title: 'Brodský okruh', reward: 6000, run: nightRace },
  { id: 'kseft', giver: 'kocourek', who: BOSS, title: 'Velký kšeft', reward: 50000, run: bigJob },
];

// ---------------------------------------------------------------------------

interface Fare { state: 'pickup' | 'drive'; ped: Ped | null; from: Target; to: Target & { name: string }; time: number }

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
  *say(...parts: Line[][]): Script {
    this.g.talk(parts.flat());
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
  }

  private succeed() {
    const m = this.active!;
    const pay = this.payout ?? m.reward;
    this.done.add(m.id);
    this.stop(true);
    this.g.player.money += pay;
    this.g.showBanner(m.id === 'kseft' ? 'KONEC PŘÍBĚHU' : 'ÚKOL SPLNĚN', m.id === 'kseft' ? `Velký kšeft vyšel! +${pay.toLocaleString('cs-CZ')} Kč · Díky za hraní.` : `${m.title} · +${pay.toLocaleString('cs-CZ')} Kč`, 'good');
    this.g.audio.success();
    this.g.news(NEWS_AFTER[m.id], 6);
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
    this.objective = '';
    this.target = null;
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
      g.message(all ? 'Máš všech 12 zlatých trpaslíků! +10 000 Kč navíc.' : `Zlatý trpaslík ${this.gnomes.size}/${g.city.gnomes.length}: ${GNOMES[(this.gnomes.size - 1) % GNOMES.length]}`, 'good');
      g.audio.pickup();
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
      const ped = g.peds.make(from.x, from.z);
      ped.state = 'idle';
      ped.timer = 999;
      this.fare = { state: 'pickup', ped, from, to, time: 0 };
      g.message('Dispečink: máš zákazníka!', 'info');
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
        g.message(`„${pick(TAXI_HELLO).replace('{kam}', f.to.name)}“`, 'info');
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
      const out = g.peds.make(v.x + rnd(-2, 2), v.z + 2.2);
      out.state = 'walk';
      g.peds.speak(out, TAXI_BYE);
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
  }
}
