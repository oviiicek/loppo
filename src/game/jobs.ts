/** the side of the story nobody planned: a pig on the run, a ball with a fire, a bailiff's stickers, a day out for pensioners */
import { angleDiff, clamp, dist, lerp } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import { BARN, type Prop, type PropId } from '../entities/props.ts';
import { handAt } from './arms.ts';
import {
  ACTORS, actorOf, BAILIFF, BEERED, clean, HUNT, HUNT_LOST, HUNT_OFF, MAYOR, SCRIPT, share, STUCK, TRIP_BACK, TRIP_FALL, TRIP_HOLD, TRIP_WAIT, type VoiceId,
} from './dialogue.ts';
import type { Game } from './game.ts';
import { Fail, type Script, type Target } from './jobkit.ts';
import type { Missions } from './missions.ts';
import type { Ped } from './peds.ts';
import { mouth, REACT, YOU } from './street.ts';
import type { Vehicle } from './vehicle.ts';

type RGB = [number, number, number];
const rgb = (h: number): RGB => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

/** a point on a car: metres ahead of its middle, metres to its right */
const onCar = (v: Vehicle, ahead: number, right: number) => ({
  x: v.x + Math.cos(v.a) * ahead - Math.sin(v.a) * right,
  z: v.z + Math.sin(v.a) * ahead + Math.cos(v.a) * right,
});

/** somebody the job needs at a place: whatever chases them off, back they come */
function stay(p: Ped, at: Target) {
  if (p.state === 'flee' && p.timer > 0.7) p.timer = 0.7;
  if (p.state !== 'walk') return;
  if (dist(p.x, p.z, at.x, at.z) < 0.9) {
    p.state = 'idle';
    p.timer = 999;
    p.walk = null;
  } else {
    p.walk = { pts: [[at.x, at.z]] };
    p.idx = 0;
    p.pace = 2;
  }
}

/** Tonda says it, or if he cannot get a word in it is at least written down */
function remark(g: Game, text: string) {
  const said = g.bark('tonda', text, () => ({ x: g.player.x, y: 2.8, z: g.player.z }), { prio: YOU, life: 2 + text.length * 0.05 });
  if (said === false) g.message(clean(text), 'good');
}

/** take somebody off the street for good */
function lift(g: Game, p: Ped) {
  const i = g.peds.list.indexOf(p);
  if (i >= 0) g.peds.list.splice(i, 1);
  p.gone = true;
}

// ---------------------------------------------------------------- the pig

/** where it may run: the green, between the two rows of cottages */
const GREEN = { x0: 438, z0: 28, x1: 547, z1: 65 };
const HUNTERS = 3;

interface Pig { x: number; z: number; a: number; v: number; whim: number; turn: number; rest: number }

/** away from whatever is closest, round the pond and never into a wall */
function trot(g: Game, p: Pig, scary: { x: number; z: number; r: number; loud?: boolean }[], tired: number, dt: number) {
  let fx = 0, fz = 0, scared = false, loud = false;
  for (const s of scary) {
    const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz) || 1;
    if (d > s.r) continue;
    scared = true;
    loud ||= !!s.loud;
    const k = 0.15 + (1 - d / s.r) ** 2;
    fx += (dx / d) * k;
    fz += (dz / d) * k;
  }
  p.rest -= dt;
  if ((p.whim -= dt) <= 0) {
    p.whim = rnd(0.5, 1.5);
    p.turn = rnd(-1.2, 1.2);
    if (!scared && Math.random() < 0.45) p.rest = rnd(0.8, 2);
  }
  let want = scared ? Math.atan2(fz, fx) + p.turn * 0.5 : p.a + p.turn * 0.4;
  const out = p.x < GREEN.x0 || p.x > GREEN.x1 || p.z < GREEN.z0 || p.z > GREEN.z1;
  if (out) want = Math.atan2((GREEN.z0 + GREEN.z1) / 2 - p.z, (GREEN.x0 + GREEN.x1) / 2 - p.x);
  // try the way it wants to go, then further and further to both sides
  const look = 2.2 + p.v * 0.25;
  const free = (a: number) => {
    const x = p.x + Math.cos(a) * look, z = p.z + Math.sin(a) * look;
    return !g.city.col.solid(x, z, 0.6) && (out || (x > GREEN.x0 && x < GREEN.x1 && z > GREEN.z0 && z < GREEN.z1));
  };
  for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI])
    if (free(want + off)) {
      want += off;
      break;
    }
  p.a += angleDiff(p.a, want) * Math.min(1, 9 * dt);
  // it outruns a tractor for a while; men with knives it takes for people with buckets, until it is late
  const speed = loud ? lerp(8.6, 5.2, tired) : scared ? 4.4 : p.rest > 0 ? 0 : 1.7;
  p.v += (speed - p.v) * Math.min(1, 5 * dt);
  const at = g.city.col.resolve(p.x + Math.cos(p.a) * p.v * dt, p.z + Math.sin(p.a) * p.v * dt, 0.55, () => {});
  p.x = at.x;
  p.z = at.z;
}

export function* pigHunt(m: Missions): Script {
  const g = m.g;
  yield* m.say('dvur', SCRIPT.prase1, SCRIPT.prase2, SCRIPT.prase3);
  const tractor = m.car('traktor', 507, 34, Math.PI, rgb(0xc9342c));
  const pig: Pig = { x: 462, z: 40, a: 0, v: 0, whim: 1, turn: 0, rest: 3 };
  const body = m.prop('pig', pig.x, 0, pig.z);
  let tired = 0, knife = 0, grunt = 1, honked = g.honkedAt, told = 0, bump = 0;

  // the neighbours: they run after it with a knife over their heads
  const men: { ped: Ped | null; blade: Prop; from: Target; back: number }[] = [[441, 34], [541, 47], [500, 63]].slice(0, HUNTERS).map(([x, z]) => ({ ped: null, blade: m.prop('knife', x, -9, z), from: { x, z }, back: 0 }));
  const hunt = (on: boolean) => {
    for (const [i, h] of men.entries()) {
      h.blade.y = -9;
      if (h.ped && (h.ped.gone || h.ped.state === 'dead')) {
        h.ped = null;
        h.back = g.time + 25;
      }
      if (!on) continue;
      if (!h.ped) {
        if (g.time < h.back) continue;
        h.ped = m.guest(g.peds.make(h.from.x, h.from.z, false, 'm', 'strejc'), { actor: i, bio: 'jde si pro ovar' });
      }
      const p = h.ped;
      if (p.state === 'idle' || p.state === 'chat') p.state = 'walk';
      if (p.state !== 'walk') continue;
      p.walk = { pts: [[pig.x, pig.z]] };
      p.idx = 0;
      p.pace = 4.6;
      p.aim = 0.3;
      const hand = handAt(p.x, p.z, p.a, -3, 'shovel');
      h.blade.x = hand.x;
      h.blade.y = hand.y;
      h.blade.z = hand.z;
      h.blade.a = p.a;
      const d = dist(p.x, p.z, pig.x, pig.z);
      if (d < 1.7) knife += m.dt;
      if (d < 12 && p.quiet < -5 && Math.random() < m.dt * 0.5 && g.bark(actorOf('strejc', i), g.street.fresh(share(HUNT, i)), mouth(p), { prio: REACT }) !== false) p.quiet = 2;
    }
    knife = Math.max(0, knife - m.dt * 0.25);
  };

  m.check(() => (tractor.wreck ? 'Traktor shořel. Prase se směje.' : null));
  m.check(() => (knife > 2 ? 'Sousedi byli rychlejší. Večer je ovar a ty nejsi zvanej.' : null));
  while (tired < 1) {
    const on = g.player.vehicle === tractor;
    const d = dist(tractor.x, tractor.z, pig.x, pig.z);
    const close = men.filter((h) => h.ped?.state === 'walk' && dist(h.ped.x, h.ped.z, pig.x, pig.z) < 5).length;
    trot(g, pig, [{ x: tractor.x, z: tractor.z, r: on ? 13 : 0, loud: true }, ...men.flatMap((h) => (h.ped?.state === 'walk' ? [{ x: h.ped.x, z: h.ped.z, r: 5.5 }] : []))], tired, m.dt);
    // a nudge from the bumper: it flies on a bit, insulted
    bump -= m.dt;
    if (on && tractor.distanceTo(pig.x, pig.z) < 0.6) {
      const dx = pig.x - tractor.x, dz = pig.z - tractor.z, l = Math.hypot(dx, dz) || 1;
      pig.x += (dx / l) * 0.3;
      pig.z += (dz / l) * 0.3;
      if (bump <= 0) {
        bump = 0.8;
        tired = Math.min(1, tired + 0.07);
        pig.v = 11;
        pig.a = Math.atan2(dz, dx);
        g.audio.squeal(0);
        g.fx.dust(pig.x, pig.z, 0.5, 0.4, 0.3);
      }
    }
    if (on && d < 7) tired += m.dt * (d < 4 ? 0.2 : 0.13);
    else tired = Math.max(0, tired - m.dt * 0.03);
    if (on) {
      if (!told) {
        told = g.time;
        m.tune('zabijacka');
        g.message('Drž se u prasete, dokud se neuhoní. Klakson zažene sousedy.', 'info');
      }
      if (g.honkedAt > honked) {
        honked = g.honkedAt;
        const ran = men.filter((h) => h.ped && h.ped.state !== 'down' && dist(h.ped.x, h.ped.z, tractor.x, tractor.z) < 17);
        for (const h of ran) g.peds.scare(h.ped!, tractor.x, tractor.z, rnd(4, 6));
        const loud = ran[0];
        if (loud) g.bark(actorOf('strejc', men.indexOf(loud)), g.street.fresh(share(HUNT_OFF, men.indexOf(loud))), mouth(loud.ped!), { prio: YOU });
      }
    }
    hunt(on && g.time - told > 7);
    if ((grunt -= m.dt) <= 0) {
      grunt = pig.v > 4 ? rnd(0.5, 1.1) : rnd(1.6, 3.5);
      if (pig.v > 6 && Math.random() < 0.4) g.audio.squeal(dist(pig.x, pig.z, g.player.x, g.player.z));
      else g.audio.oink(dist(pig.x, pig.z, g.player.x, g.player.z));
    }
    if (pig.v > 5 && Math.random() < 0.3) g.fx.dust(pig.x, pig.z, 0.45, 0.36, 0.24);
    body.x = pig.x;
    body.z = pig.z;
    body.a = pig.a;
    body.y = pig.v > 1 ? Math.abs(Math.sin(g.time * (6 + pig.v))) * 0.16 : 0;
    m.objective = !on ? 'Nasedni na traktor' : close ? 'Sousedi ho mají na dosah, trub!' : 'Uhoň Exekutora (drž se u něj)';
    m.target = on ? pig : tractor;
    m.ring = on ? 2.2 : 3.2;
    m.status = () => `Uhoněný: ${Math.round(tired * 100)} %`;
    yield;
  }

  // up on the roof with it; whose dinner it is depends on where the tractor goes
  g.audio.pickup();
  g.message('Exekutor vylezl na střechu a chrápe.', 'good');
  m.status = null;
  for (const h of men) {
    h.blade.y = -9;
    if (!h.ped || h.ped.gone) continue;
    h.ped.walk = null;
    h.ped.pace = 1.2;
  }
  const sad = men.findIndex((h) => h.ped && !h.ped.gone && h.ped.state !== 'down' && h.ped.state !== 'dead');
  if (sad >= 0) g.bark(actorOf('strejc', sad), g.street.fresh(share(HUNT_LOST, sad)), mouth(men[sad].ped!), { prio: YOU });
  const pen = { x: 455, z: 53 }, bath = g.city.places.panelak;
  let vana = false;
  for (;;) {
    const on = g.player.vehicle === tractor;
    const at = onCar(tractor, -0.72, 2.6 * tractor.roll);
    Object.assign(body, { x: at.x, y: 2.66, z: at.z, a: tractor.a, roll: tractor.roll });
    m.objective = on ? 'Zelená: vrať ho Kroupovi. Modrá: schovej ho babce do vany' : 'Vrať se na traktor';
    m.target = on ? pen : tractor;
    m.other = on ? bath : null;
    m.ring = 4.5;
    if (on && tractor.speed < 2.5) {
      if (dist(tractor.x, tractor.z, pen.x, pen.z) < 6) break;
      if (dist(tractor.x, tractor.z, bath.x, bath.z) < 8) {
        vana = true;
        break;
      }
    }
    yield;
  }
  m.other = null;
  if (vana) {
    m.payout = 1500;
    m.outcome = 'praseVana';
    m.flags.add('vana');
    m.clear();
    yield* m.say('kitchen', SCRIPT.praseVana1, SCRIPT.praseVana2);
    g.arms.give('carp');
  } else {
    m.flags.add('chlivek');
    m.clear();
    yield* m.say('dvur', SCRIPT.praseDoma1, SCRIPT.praseDoma2, SCRIPT.praseDoma3);
  }
}

// ---------------------------------------------------------------- the fire

const REACH = 22;
/** seconds the barn lasts with every corner of it burning */
const BURNS = 115;

export function* barnFire(m: Missions): Script {
  const g = m.g;
  yield* m.say('pub', SCRIPT.bal1, SCRIPT.bal2, SCRIPT.bal3);
  const truck = m.car('hasici', 350, 374, -Math.PI / 2, rgb(0xd1221a));
  const { x, z, hx, hz, wall, roof } = BARN;
  const spots = [[-7, wall - 0.6, hz], [7, wall - 0.6, hz], [0, wall + roof, 0], [-7, wall - 0.6, -hz], [7, wall - 0.6, -hz]].map(([dx, y, dz]) => ({ x: x + dx, y, z: z + dz, k: 1 }));
  let barn = 100, beer = 0, burning = false, pull = 0, flicker = 0, foam = 0, wet = 0, aboard = false;
  m.check(() => (truck.wreck ? 'Shořelo i hasičský auto. To se povede málokomu.' : null));

  const flames = () => {
    if (dist(x, z, g.camX, g.camZ) > 75) return;
    for (const s of spots) {
      if (s.k <= 0) continue;
      const wide = s.y > wall + 1 ? 7 : 3.4;
      if (Math.random() < 0.75 * s.k + 0.1) g.fx.fire(s.x + rnd(-wide, wide), s.y + rnd(-1.6, 0.6), s.z + rnd(-0.8, 0.8), 1.1 + s.k * 1.3);
      if (Math.random() < 0.12) g.fx.smoke(s.x + rnd(-wide, wide), s.y + 1.5, s.z, rnd(0.08, 0.25), 1.3 + s.k, 3, 0.55);
    }
    if ((flicker -= m.dt) <= 0) {
      flicker = 0.09;
      for (const s of spots) if (s.k > 0) g.fx.flash(s.x, s.z, 15, [1, 0.5, 0.14], (0.8 + Math.random() * 0.6) * s.k, 0.22);
    }
  };
  /** the nearest flames in reach, or nothing but grass */
  const aim = () => {
    const near = spots.filter((s) => s.k > 0).sort((a, b) => dist(a.x, a.z, truck.x, truck.z) - dist(b.x, b.z, truck.x, truck.z))[0];
    return near && dist(near.x, near.z, truck.x, truck.z) < REACH ? near : null;
  };
  const spray = () => {
    if (pull <= 0) return;
    pull -= m.dt;
    if (beer <= 0) {
      if (Math.random() < 0.1) g.audio.empty();
      return;
    }
    beer = Math.max(0, beer - m.dt * 0.034);
    g.audio.hose();
    const s = aim();
    const from = onCar(truck, 1.2, 0);
    const ahead = onCar(truck, 15, 0);
    const to = s ?? { x: ahead.x, y: 0.3, z: ahead.z, k: 0 };
    const far = dist(from.x, from.z, to.x, to.z), t = 0.3 + far * 0.034;
    for (let i = 0; i < 3; i++) {
      const jx = rnd(-0.5, 0.5), jz = rnd(-0.5, 0.5);
      g.fx.add({ x: from.x, y: 3.1, z: from.z, vx: (to.x - from.x + jx) / t, vy: (to.y - 3.1) / t + 7 * t, vz: (to.z - from.z + jz) / t, life: t, size: rnd(0.12, 0.24), r: 1.25, g: rnd(0.72, 0.9), b: 0.14, a: 0.85, kind: 1, gravity: 14 });
    }
    if ((foam -= m.dt) <= 0) {
      foam = 0.07;
      g.fx.smoke(to.x + rnd(-1.4, 1.4), to.y, to.z + rnd(-0.6, 0.6), 0.96, 0.7, 1.1, 0.7);
    }
    if (s) {
      s.k -= m.dt * 0.3;
      if (s.k <= 0) {
        s.k = 0;
        g.audio.pickup();
        const left = spots.filter((o) => o.k > 0).length;
        if (left) g.message(`${pick(['Uhašeno! A pění to!', 'Jedno ohnisko míň, jeden půllitr v tahu.', 'Sssss. Na zdraví!', 'Tenhle trám už je pod obraz.'])} Zbývá ${left}.`, 'good');
      }
    }
    // whoever stands under it is not going to complain
    if ((wet -= m.dt) <= 0)
      for (const p of g.peds.list)
        if (!p.cop && p.state !== 'down' && p.state !== 'dead' && dist(p.x, p.z, to.x, to.z) < 3) {
          wet = 2.5;
          g.peds.speak(p, BEERED, YOU);
          break;
        }
  };
  const pump = { x: g.city.places.pivovar.x, z: g.city.places.pivovar.z + 6 };
  /** standing at the brewery long enough fills her up */
  const fill = () => {
    if (g.player.vehicle !== truck || truck.speed > 1.5 || dist(truck.x, truck.z, pump.x, pump.z) > 11) return false;
    beer = Math.min(1, beer + m.dt * 0.27);
    if (Math.random() < 0.3) g.fx.smoke(truck.x + rnd(-1, 1), 3, truck.z + rnd(-1, 1), 0.97, 0.45, 0.8, 0.6);
    return true;
  };
  const step = () => {
    // with the blue light on anything goes, and it comes on whenever he climbs in
    const on = g.player.vehicle === truck;
    if (on && !aboard) truck.siren = true;
    aboard = on;
    if (on && truck.siren && g.wanted.heat > 0) g.wanted.clear();
    if (burning) {
      const heat = spots.reduce((n, s) => n + s.k, 0) / spots.length;
      // plum brandy on the flames gets it over with
      const help = g.arms.fires.some((f) => Math.abs(f.x - x) < hx + 4 && Math.abs(f.z - z) < hz + 4) ? 4 : 1;
      barn = Math.max(0, barn - (m.dt * heat * help * 100) / BURNS);
      for (const s of spots) if (s.k > 0) s.k = Math.min(1, s.k + m.dt * 0.014);
    }
    flames();
    spray();
  };

  while (g.player.vehicle !== truck) {
    step();
    m.objective = 'Nasedni do hasičského auta před hospodou';
    m.target = truck;
    yield;
  }
  m.tune('hasici');
  g.message('Maják bliká, takže teď smíš všechno.', 'info');
  while (beer < 1) {
    step();
    const on = g.player.vehicle === truck;
    m.objective = !on ? 'Vrať se do hasičského auta' : fill() ? `Čepujeme… stůj! ${Math.round(beer * 100)} %` : 'Zastav u pivovaru a načepuj cisternu';
    m.target = on ? pump : truck;
    m.ring = on ? 6 : 3.2;
    yield;
  }
  g.audio.coin();
  yield* m.say('office', SCRIPT.bal4, SCRIPT.bal5, SCRIPT.bal6);
  burning = true;
  m.status = () => `Stodola: ${Math.ceil(barn)} %   Cisterna: ${Math.round(beer * 100)} %`;
  m.trigger = { car: truck, label: 'PIVO', pull: () => (pull = 0.1) };
  let told = false;
  while (barn > 0 && spots.some((s) => s.k > 0)) {
    step();
    const on = g.player.vehicle === truck;
    const s = aim();
    const next = spots.filter((o) => o.k > 0).sort((a, b) => dist(a.x, a.z, truck.x, truck.z) - dist(b.x, b.z, truck.x, truck.z))[0];
    m.ring = 5;
    if (!on) {
      m.objective = 'Vrať se do hasičského auta';
      m.target = truck;
      m.ring = 3.2;
    } else if (beer <= 0 || (beer < 0.98 && fill())) {
      m.objective = fill() ? `Čepujeme… stůj! ${Math.round(beer * 100)} %` : 'Došlo pivo! Doplň cisternu u pivovaru';
      m.target = pump;
    } else {
      m.objective = s ? 'Drž PIVO a has!' : dist(truck.x, truck.z, x, z) < 45 ? 'Objeď stodolu k dalším plamenům' : 'Uhas Kocourkovu stodolu. Nebo se courej a nech ji lehnout';
      m.target = next;
      if (s && !told) {
        told = true;
        g.message('Drž tlačítko PIVO, stříká to samo na nejbližší plameny.', 'info');
      }
    }
    yield;
  }
  m.trigger = null;
  m.status = null;
  m.target = null;
  m.objective = '';
  truck.siren = false;
  if (barn > 0) {
    m.payout = 2500;
    g.fx.smoke(x, wall + roof, z, 0.9, 3, 4, 0.7);
    for (let t = 1.2; t > 0; t -= m.dt) yield;
    yield* m.say('dvur', SCRIPT.balUhasil1, SCRIPT.balUhasil2, SCRIPT.balUhasil3);
    g.arms.give('molotov');
    return;
  }
  m.payout = 6000;
  m.outcome = 'balShorela';
  // down it comes
  m.flags.add('stodola');
  const near = dist(x, z, g.camX, g.camZ);
  g.audio.explosion(near);
  g.fx.shake = Math.max(g.fx.shake, clamp(1.1 - near / 70, 0, 1));
  for (const dx of [-7, 0, 7]) g.fx.explosion(x + dx, z);
  for (let i = 0; i < 26; i++) g.renderer.addSplat(x + rnd(-hx - 4, hx + 4), z + (Math.random() < 0.5 ? -1 : 1) * rnd(hz, hz + 4), rnd(1, 3), [0.04, 0.035, 0.03], 0.55);
  g.message('Stodola to má za sebou.', 'bad');
  for (let t = 2.4; t > 0; t -= m.dt) yield;
  yield* m.say('office', SCRIPT.balShorela1, SCRIPT.balShorela2, SCRIPT.balShorela3);
}

// ---------------------------------------------------------------- the bailiff

interface Lien { id: PropId; at: () => Target; near: number; put: () => Omit<Prop, 'id' | 'a'>; line: string; done: Prop | null; car?: Vehicle }

export function* stickers(m: Missions): Script {
  const g = m.g;
  yield* m.say('trafika', SCRIPT.exekutor1, SCRIPT.exekutor2, SCRIPT.exekutor3);
  const { panelak, radnice, policie } = g.city.places;
  const car = m.car('jezevec', 471, 126, 0, rgb(0x24262c));
  car.tag = 'exekutor';

  // the man himself, admiring somebody's fridge
  const post = { x: 466, z: 123.5 };
  let man: Ped | null = null;
  while (g.player.vehicle !== car) {
    if (car.wreck) throw new Fail('Exekutorovo auto shořelo i se samolepkama.');
    if ((!man || man.gone) && dist(g.player.x, g.player.z, post.x, post.z) < 95) {
      man = m.guest(g.peds.make(post.x, post.z, false, 'm', 'brnak'), { actor: 1, state: 'idle', timer: 999, name: 'Exekutor Mrkvička', bio: 'bere i to, co nemáš', shirt: rgb(0x2a2c34), trousers: rgb(0x1a1b20), hair: rgb(0x1a1410) });
    }
    if (man && !man.gone) stay(man, post);
    m.objective = 'Ukradni exekutorovi auto na sídlišti';
    m.target = car;
    yield;
  }
  m.tune('exekutor');
  g.wanted.setStars(1);
  if (man && !man.gone && man.state !== 'dead') {
    const p = man;
    g.bark('brnak2', BAILIFF, mouth(p), { prio: YOU, life: 4 });
    p.busy = false;
    p.state = 'attack';
    p.timer = 8;
  }
  g.message('V kufru je celá role samolepek.', 'good');

  // everything the mayor calls his own
  const rys = m.car('rys', 379, 357, 0, [0.93, 0.75, 0.2]);
  rys.tag = 'starosta';
  const home = { x: 358, z: 364 };
  let mayor: Ped | null = null, shy = 0;
  const board = g.city.fountains[0];
  const liens: Lien[] = [
    { id: 'sticker', at: () => rys, near: 3.6, put: () => ({ x: rys.x, y: 1.3, z: rys.z + 0.4 }), line: STUCK.rys, done: null, car: rys },
    { id: 'seal', at: () => ({ x: radnice.x, z: radnice.z }), near: 4, put: () => ({ x: radnice.x + 5.4, y: 0.9, z: radnice.z - 1.9 }), line: STUCK.radnice, done: null },
    { id: 'seal', at: () => ({ x: board[0], z: board[2] + 8 }), near: 4, put: () => ({ x: board[0], y: 0.8, z: board[2] + 6.6 }), line: STUCK.kasna, done: null },
    { id: 'seal', at: () => ({ x: 492, z: 81.5 }), near: 5, put: () => ({ x: 494.5, y: 3.7, z: 77.7 }), line: STUCK.slib, done: null },
    { id: 'seal', at: () => ({ x: policie.x, z: policie.z - 3.4 }), near: 4, put: () => ({ x: policie.x + 7.4, y: 0.9, z: policie.z - 6.4 }), line: STUCK.sluzebna, done: null },
    { id: 'sticker', at: () => mayor ?? home, near: 2.6, put: () => ({ x: (mayor ?? home).x, y: mayor?.state === 'dead' ? 0.5 : 0.9, z: (mayor ?? home).z + 0.75 }), line: STUCK.starosta, done: null },
  ];
  const boss = liens[5];
  let hold = 0;
  for (;;) {
    // the mayor takes the air on his square until somebody sticks something on him
    if ((!mayor || mayor.gone) && !boss.done && dist(g.player.x, g.player.z, home.x, home.z) < 95) {
      mayor = m.guest(g.peds.make(home.x, home.z, false, 'm', 'brnak'), { actor: 2, state: 'idle', timer: 999, name: 'Starosta Kratochvíl', bio: 'slibuje, že slíbí', shirt: rgb(0x31508a), trousers: rgb(0x22242c), hair: rgb(0xc8c4bc) });
    }
    if (mayor?.state === 'dead') {
      // he can be seized like this as well
      home.x = mayor.x;
      home.z = mayor.z;
    } else if (mayor && !mayor.gone && !boss.done) stay(mayor, home);
    for (const l of liens) if (l.done && (l.car || l === boss)) Object.assign(l.done, l.put());
    const todo = liens.filter((l) => !l.done);
    if (!todo.length) break;
    const p = g.player;
    const far = (l: Lien) => dist(l.at().x, l.at().z, p.x, p.z);
    const next = todo.sort((a, b) => far(a) - far(b))[0];
    const close = far(next) < next.near;
    m.target = next.at();
    m.ring = Math.min(3.2, next.near);
    m.objective = p.vehicle && far(next) < 14 ? 'Vystup a nalep samolepku' : `Polep starostův majetek: ${liens.length - todo.length}/${liens.length}`;
    hold = close && !p.vehicle && p.down <= 0 ? hold + m.dt : 0;
    if (hold > 0.45) {
      hold = 0;
      const { x, y, z } = next.put();
      next.done = m.prop(next.id, x, y, z);
      g.audio.splat(0);
      g.audio.door();
      g.fx.bits(x, y + 0.6, z, 10, 1, 1, 0.95, 3);
      if (next === boss && mayor && mayor.state !== 'dead') {
        g.peds.scare(mayor, p.x, p.z, 6);
        g.bark('brnak3', g.street.next(MAYOR), mouth(mayor), { prio: YOU, life: 4 });
        g.message(STUCK.starosta, 'good');
      } else remark(g, next.line);
      const n = liens.length - todo.length + 1;
      if (n === 2) g.wanted.setStars(1);
      if (n === 4) g.wanted.setStars(2);
      if (n === liens.length) g.wanted.setStars(2);
    }
    // he sees you coming with the roll in your hand
    if (mayor && !boss.done && mayor.state === 'idle' && !p.vehicle && g.time > shy && dist(mayor.x, mayor.z, p.x, p.z) < 7) {
      shy = g.time + 20;
      g.peds.scare(mayor, p.x, p.z, 1.2);
    }
    yield;
  }
  g.message('Hotovo, starosta nemá ani tkaničky. Teď zmiz.', 'good');
  for (;;) {
    for (const l of liens) if (l.done && (l.car || (l === boss && mayor && !mayor.gone))) Object.assign(l.done, l.put());
    if (g.wanted.stars > 0) {
      m.objective = 'Setřes policajty – ujeď z dohledu, nebo zajeď do Lakovny';
      m.target = g.city.places.lakovna;
    } else {
      m.objective = 'Stav se za babkou v paneláku';
      m.target = panelak;
      m.ring = 4;
      if (dist(g.player.x, g.player.z, panelak.x, panelak.z) < 5 && g.player.speed < 3) break;
    }
    yield;
  }
  m.clear();
  if (g.player.vehicle !== rys) g.removeVehicle(rys);
  yield* m.say('kitchen', SCRIPT.exekutor4, SCRIPT.exekutor5, SCRIPT.exekutor6);
}

// ---------------------------------------------------------------- the day out

/** seats on the roof of the lorry: metres ahead of its middle, metres to the right */
const SEATS: [number, number][] = [[1.05, -0.62], [1.05, 0.62], [-0.3, -0.62], [-0.3, 0.62], [-1.65, -0.62], [-1.65, 0.62], [-3, -0.62], [-3, 0.62]];
const ROOF = 3.16;
const COATS = [0xb23a56, 0x5a6ab0, 0x3f8a6a, 0xc08a2a, 0x8a4a8a, 0xd06a4a, 0x4a7a9a, 0x9a9a3a].map(rgb);
const GREYS = [0xd8d8d8, 0xb8b0a0, 0x9a9a9a, 0xe4dccc].map(rgb);

interface Tumble { x: number; y: number; z: number; a: number; vx: number; vy: number; vz: number; w: number }
interface Granny { state: 'waits' | 'rides' | 'flies' | 'lost'; fell: boolean; ped: Ped | null; at: Target; actor: number; body: Tumble | null; shirt: RGB; trousers: RGB; hair: RGB }

export function* dayOut(m: Missions): Script {
  const g = m.g;
  yield* m.say('office', SCRIPT.zajezd1, SCRIPT.zajezd2, SCRIPT.zajezd3);
  const truck = m.car('bizon', 748, 646, Math.PI, rgb(0xe0a92a));
  const stop = { x: 506, z: 679 }, pub = { x: 478, z: 34 };
  const all: Granny[] = SEATS.map((_, i) => ({
    state: 'waits', fell: false, ped: null, at: { x: 501.5 + (i % 4) * 1.5, z: 685 + Math.floor(i / 4) * 1.5 }, actor: i % ACTORS, body: null,
    shirt: COATS[i % COATS.length], trousers: rgb(0x3a3440), hair: GREYS[i % GREYS.length],
  }));
  let strain = 0, wasVx = 0, wasVz = 0, grace = 1, boarding = 0, said = 0, asked = 0, loaded = false;
  m.check(() => (truck.wreck ? 'Náklaďák shořel. Hrnce přežily, nikdo je nechce.' : null));

  const say = (o: Granny, lines: string[], follow: () => { x: number; y: number; z: number } | null, prio: number) =>
    g.bark(actorOf('tetka', o.actor) as VoiceId, g.street.fresh(share(lines, o.actor)), follow, { prio });
  const seat = (o: Granny) => {
    const [f, r] = SEATS[all.indexOf(o)];
    return onCar(truck, f, r + truck.roll * ROOF);
  };
  const riders = () => all.filter((o) => o.state === 'rides');

  /** those on the ground: they turn up when you come near, and stay where they stand */
  const ground = () => {
    for (const o of all) {
      if (o.state !== 'waits') continue;
      if (o.ped?.state === 'dead') {
        o.state = 'lost';
        continue;
      }
      if (!o.ped || o.ped.gone) {
        if (o.fell) o.state = 'lost';
        else if (dist(g.player.x, g.player.z, o.at.x, o.at.z) < 115) land(o);
        continue;
      }
      stay(o.ped, o.at);
    }
  };
  const land = (o: Granny) => {
    const look = { actor: o.actor, shirt: o.shirt, trousers: o.trousers, hair: o.hair, bio: 'jede pro hrnec zadarmo' };
    return (o.ped = m.guest(g.peds.make(o.at.x, o.at.z, false, 'f', 'tetka'), { ...look, state: 'idle', timer: 999, a: -Math.PI / 2 }));
  };
  /** one after another they climb up, as long as the lorry stands still */
  const climb = (reach: number) => {
    const ready = (o: Granny) => o.state === 'waits' && o.ped && !o.ped.gone && o.ped.state !== 'down' && dist(o.ped.x, o.ped.z, truck.x, truck.z) < reach;
    const near = g.player.vehicle === truck && truck.speed < 1.6 ? all.filter(ready) : [];
    if (!near.length) {
      boarding = 0;
      return false;
    }
    if ((boarding += m.dt) > 0.42) {
      boarding = 0;
      const o = near[0];
      lift(g, o.ped!);
      o.ped = null;
      o.state = 'rides';
      grace = 1;
      strain = 0;
      g.audio.swing();
      g.audio.door();
      if (o.fell) {
        o.fell = false;
        say(o, TRIP_BACK, () => ({ ...seat(o), y: ROOF + 2.6 }), YOU);
      }
    }
    return true;
  };
  const drop = (o: Granny) => {
    const p = seat(o);
    o.state = 'flies';
    o.body = { x: p.x, y: ROOF, z: p.z, a: truck.a, vx: truck.vx * 0.8 + rnd(-3, 3), vy: 3.2, vz: truck.vz * 0.8 + rnd(-3, 3), w: rnd(-6, 6) };
    g.audio.fall();
    g.fx.shake = Math.min(1, g.fx.shake + 0.3);
    g.message(pick(['Babka přes palubu!', 'Jedna vystoupila za jízdy!', 'Vlasta si to rozmyslela!', 'O jeden hrnec míň!', 'Tahle chtěla místo u okna!']), 'bad');
  };
  /** corners, brakes and bumps shake them loose */
  const cling = () => {
    const acc = Math.hypot(truck.vx - wasVx, truck.vz - wasVz) / Math.max(m.dt, 0.001);
    wasVx = truck.vx;
    wasVz = truck.vz;
    const up = riders();
    if (grace > 0 || !up.length) {
      grace -= m.dt;
      return;
    }
    if (acc > 11) strain += (Math.min(acc, 330) - 11) * m.dt * 0.075;
    else strain = Math.max(0, strain - m.dt * 0.17);
    if (strain > 0.5 && g.time > said) {
      said = g.time + rnd(5, 9);
      const o = pick(up);
      say(o, TRIP_HOLD, () => (o.state === 'rides' ? { ...seat(o), y: ROOF + 2.6 } : null), REACT);
    }
    if (strain >= 1) {
      strain = 0.3;
      drop(pick(up));
    }
  };
  const tumble = (o: Granny) => {
    const b = o.body!;
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 0) {
      const k = Math.max(0, sp - 8.5 * m.dt * (b.y > 0.02 ? 0.2 : 1)) / sp;
      b.vx *= k;
      b.vz *= k;
    }
    b.vy -= 18 * m.dt;
    b.y += b.vy * m.dt;
    if (b.y <= 0) {
      if (b.vy < -4) {
        g.audio.thud();
        g.fx.dust(b.x, b.z, 0.55, 0.5, 0.45);
        b.vy *= -0.3;
      } else b.vy = 0;
      b.y = 0;
    }
    const at = g.city.col.resolve(b.x + b.vx * m.dt, b.z + b.vz * m.dt, 0.45, (nx, nz) => {
      const vn = b.vx * nx + b.vz * nz;
      if (vn < 0) {
        b.vx -= nx * vn * 1.5;
        b.vz -= nz * vn * 1.5;
      }
    });
    b.x = at.x;
    b.z = at.z;
    b.a += b.w * m.dt;
    b.w *= Math.exp(-2 * m.dt);
    if (b.y > 0 || sp > 0.4) return;
    // she sits up, straightens her scarf and has something to say
    o.state = 'waits';
    o.fell = true;
    o.at = { x: b.x, z: b.z };
    o.body = null;
    const p = land(o);
    Object.assign(p, { state: 'down', timer: 1.1, a: b.a, kx: 0, kz: 0, quiet: 6 });
    say(o, TRIP_FALL, mouth(p), YOU);
  };
  const draw = () => {
    m.actors.length = 0;
    all.forEach((o, i) => {
      const look = { female: true, shirt: o.shirt, trousers: o.trousers, hair: o.hair };
      if (o.state === 'rides')
        m.actors.push({ ...look, ...seat(o), y: ROOF, a: truck.a + Math.sin(g.time * 0.6 + i * 2) * 0.5, phase: g.time * 5 + i, swing: Math.min(0.5, strain * 0.6), pose: strain > 0.45 ? -5 : 0 });
      else if (o.state === 'flies') m.actors.push({ ...look, x: o.body!.x, y: o.body!.y, z: o.body!.z, a: o.body!.a, phase: 0, swing: 0, pose: 1 });
    });
  };

  for (;;) {
    ground();
    cling();
    for (const o of all) if (o.state === 'flies') tumble(o);
    const on = g.player.vehicle === truck;
    const up = riders().length;
    m.other = null;
    m.ring = 3.2;
    if (!loaded) {
      const waiting = all.filter((o) => o.state === 'waits');
      m.status = up ? () => `Babky na střeše: ${riders().length}` : null;
      if (!on) {
        m.objective = 'Nasedni do náklaďáku s hrncema';
        m.target = truck;
      } else if (climb(12)) {
        m.objective = 'Babky lezou na střechu… stůj!';
        m.target = null;
      } else {
        m.objective = 'Zastav u babek před nádražím';
        m.target = stop;
        m.ring = 6;
      }
      const first = waiting.find((o) => o.ped && !o.ped.gone);
      if (first && g.time > asked && dist(truck.x, truck.z, stop.x, stop.z) < 28) {
        asked = g.time + 7;
        const o = pick(waiting.filter((q) => q.ped && !q.ped.gone && q.ped.state === 'idle'));
        if (o) say(o, TRIP_WAIT, mouth(o.ped!), REACT);
      }
      if (!waiting.length) {
        if (!up) throw new Fail('Žádná babka nezbyla. Výlet se ruší, květiny se objednávaj.');
        loaded = true;
        m.timer = 175;
        m.tune('zajezd');
        g.message('Drží se jen tak tak. Zatáčky a brzdy zlehka!', 'info');
        m.status = () => `Babky: ${riders().length}/${all.length}   Drží se: ${Math.max(0, Math.round((1 - strain) * 100))} %`;
      }
    } else {
      const down = all.filter((o) => o.state === 'waits').sort((a, b) => dist(a.at.x, a.at.z, truck.x, truck.z) - dist(b.at.x, b.at.z, truck.x, truck.z));
      if (down.length) m.other = down[0].at;
      if (!on) {
        m.objective = 'Vrať se do náklaďáku';
        m.target = truck;
      } else if (climb(7)) m.objective = 'Leze zpátky nahoru… stůj!';
      else {
        m.objective = down.length ? 'Odvez babky do Prdelic. Modrá: ta, co vypadla' : 'Odvez babky do hospody v Prdelicích (jemně!)';
        m.target = pub;
        m.ring = 6;
        if (dist(truck.x, truck.z, pub.x, pub.z) < 9.5 && truck.speed < 2.5) {
          if (up) break;
        }
      }
      if (!up && !down.length && !all.some((o) => o.state === 'flies')) throw new Fail('Na předváděčku nedojela ani jedna. Kocourek pláče do hrnce.');
    }
    draw();
    yield;
  }
  const n = riders().length;
  m.payout = n * 600;
  m.timer = null;
  m.status = null;
  m.clear();
  m.take(truck);
  yield* m.say('dvur', SCRIPT.zajezd4, n === all.length ? SCRIPT.zajezdVse : n >= all.length / 2 ? SCRIPT.zajezdPar : SCRIPT.zajezdMalo, SCRIPT.zajezd5, SCRIPT.zajezd6);
}
