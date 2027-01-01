"""getting away: running, the vest, the kebab and what comes after it, losing the police on foot"""
from h import run

SETUP = """() => {
  const k = window.kseft, G = k.game, p = G.player;
  G.voices.say = () => null; G.voices.speaking = () => false;
  window.T = {
    tick(n = 1) { for (let i = 0; i < n; i++) { k.input.inCar = !!p.vehicle; k.input.poll(1/60); G.update(1/60); } },
    // nobody about but the man himself
    empty() { G.vehicles = []; G.peds.list = []; G.peds.max = 0; G.traffic.update = () => {}; G.dialog = null; G.toasts = []; },
  };
}"""


def t(g):
    g.ev(SETUP)
    g.pg.tap("#new")
    g.step(0.5)
    failed = []

    def check(name, ok, extra=''):
        if not ok:
            failed.append(name)
        print(('ok   ' if ok else 'FAIL ') + name, extra)

    # ---- running ----
    g.ev("() => { T.empty(); const G = kseft.game; G.player.place(236, 310, 0); G.snapCamera(); }")
    g.pg.keyboard.down('d')
    jog = g.ev("() => { T.tick(60); return kseft.game.player.speed; }")
    g.pg.keyboard.down('Shift')
    sprint = g.ev("() => { T.tick(60); return [kseft.game.player.speed, kseft.game.player.stamina, kseft.game.player.running]; }")
    check("holding run is faster than the police", 5.8 < jog < 6.6 and sprint[0] > 8.8 and sprint[2], [jog, sprint])
    check("and takes breath", 0.85 < sprint[1] < 0.95, sprint[1])
    g.ev("() => { kseft.game.player.place(236, 310, 0); T.tick(60 * 12); }")
    st = g.ev("() => { const p = kseft.game.player; return [p.winded, p.running, p.stamina]; }")
    check("after a dozen seconds he is out of it", st[0] and not st[1], st)
    g.pg.keyboard.up('d')
    g.ev("() => { const p = kseft.game.player; p.place(236, 310, 0); p.stamina = 1; p.winded = false; T.tick(30); }")
    st = g.ev("() => [kseft.game.player.speed, kseft.game.player.running]")
    check("the button alone runs him on", st[0] > 8 and st[1], st)
    g.pg.keyboard.up('Shift')
    st = g.ev("() => { T.tick(60 * 6); const p = kseft.game.player; return [p.winded, p.stamina]; }")
    check("a rest puts it back", not st[0] and st[1] == 1, st)

    # ---- the vest ----
    g.ev("() => { T.empty(); const p = kseft.game.player; p.health = 100; p.armor = 100; p.hurt(20); }")
    st = g.ev("() => [kseft.game.player.health, kseft.game.player.armor]")
    check("the vest takes most of it", 90 < st[0] < 95 and 85 < st[1] < 89, st)
    g.ev("() => { const G = kseft.game; G.player.money = 2000; G.player.armor = 0; }")
    said = g.ev("() => { const G = kseft.game; G.goods.open(); kseft.panels.update(); return !!document.querySelector('.ware[data-ware=vest]'); }")
    g.shot("c1-shop")
    g.pg.tap(".ware[data-ware=vest]")
    st = g.ev("() => [kseft.game.player.armor, kseft.game.player.money]")
    check("Reza sells one", said and st == [100, 500], st)
    g.ev("() => { kseft.game.goods.close(); kseft.game.save(); }")
    saved = g.ev("() => JSON.parse(localStorage.getItem('kseft.save')).armor")
    check("and it is saved", saved == 100, saved)

    # ---- the kebab ----
    spots = g.ev("() => kseft.game.goods.list.filter((s) => s.id === 'kebab').map((s) => [s.x, s.z])")
    check("kebab shops serve", len(spots) >= 3, len(spots))
    g.ev("([x, z]) => { T.empty(); const G = kseft.game, p = G.player; G.goods.reset(); G.gas.reset(); p.money = 500; p.health = 50; p.place(x, z); p.health = 50; G.snapCamera(); T.tick(3); }", spots[0])
    st = g.ev("() => [kseft.game.gas.charges, kseft.game.player.money, kseft.game.player.health]")
    check("the first one is free and fills him up", st[0] == 3 and st[1] == 500 and st[2] >= 80, st)
    g.ev("() => { const s = kseft.game.goods.list.find((s) => s.id === 'kebab'); s.wait = 0; T.tick(3); }")
    st = g.ev("() => [kseft.game.gas.charges, kseft.game.player.money]")
    check("no second helping while he has some left", st == [3, 500], st)
    g.ev("() => { kseft.game.gas.charges = 0; T.tick(3); }")
    st = g.ev("() => [kseft.game.gas.charges, kseft.game.player.money]")
    check("the next costs eighty", st == [3, 420], st)
    g.ev("() => { kseft.game.gas.charges = 6; }")

    # ---- and what comes after ----
    g.ev("""() => { const G = kseft.game, p = G.player; T.empty(); p.place(236, 310, 0); G.snapCamera(); G.wanted.setStars(2);
        window.C = G.peds.make(p.x - 4, p.z, true); T.tick(2); }""")
    g.ev("() => { kseft.input.pressed.add('fart'); T.tick(40); }")
    st = g.ev("() => [C.state, kseft.game.gas.charges, kseft.game.player.running]")
    check("an officer behind him keels over", st[0] == 'down' and st[1] == 5, st)
    g.ev("() => { T.tick(20); for (let i = 0; i < 3; i++) kseft.hud.update(0.1); kseft.panels.update(); }")
    g.shot("c2-fart")
    g.ev("""() => { const G = kseft.game, p = G.player; T.empty(); const car = G.spawnVehicle('policie', p.x - 6, p.z, 0); car.driver = 'cop';
        window.V = car; kseft.input.pressed.add('fart'); G.gas.update(1.1); T.tick(20); }""")
    st = g.ev("() => [V.blind, kseft.game.gas.charges]")
    check("a patrol car in the cloud loses its way", st[0] > 0 and st[1] == 4, st)

    # ---- whose fault is it when a car goes up ----
    g.ev("""() => { const G = kseft.game;
        // an empty street with somebody to see it, the hero by the kerb
        T.street = () => { T.empty(); G.wanted.clear(); G.over = null; G.wanted.spawn = () => {}; G.arms.reset(); G.focus.clear(); G.player.place(236, 310, 0); G.snapCamera(); T.w = G.peds.make(238, 297, false, 'm'); };
        T.car = (x, z, a, health, driver) => { const v = G.spawnVehicle('kuna', x, z, a); v.health = health; v.driver = driver; return v; };
        // what the police make of it at the very moment it goes up, with a witness who does not run away
        T.bang = (v) => { for (let i = 0; i < 900; i++) { Object.assign(T.w, { x: 238, z: 297, state: 'idle', timer: 99 }); const heat = G.wanted.heat; T.tick(1); if (v.wreck) return +(G.wanted.heat - heat).toFixed(1); } return null; }; }""")
    st = g.ev("""() => { T.street(); const G = kseft.game, a = T.car(238, 322, 0, 5, 'ai'), b = T.car(256, 322, Math.PI, 5, 'ai'); a.vx = 14; b.vx = -14;
        const bang = T.bang(a); T.tick(120); return [bang, b.wreck, G.wanted.heat, G.wanted.stars]; }""")
    check("two strangers crash and burn, people watch, and nobody blames the hero", st == [0, True, 0, 0], st)
    st = g.ev("""() => { T.street(); const G = kseft.game, v = T.car(250, 310, 0, 100, 'none'), next = T.car(250, 314, 0, 30, 'none'); G.arms.give('smg'); G.arms.select('smg'); G.focus.vehicle = v;
        for (let i = 0; i < 1200 && v.burn < 0; i++) { G.arms.fire(); T.tick(1); }
        return [T.bang(v), T.bang(next), G.wanted.stars]; }""")
    check("a car he shot to pieces is on him, and so is the one next to it", all(x and x >= 19 for x in st[:2]) and st[2] >= 1, st)
    st = g.ev("""() => { T.street(); const G = kseft.game, v = T.car(254, 310, 0, 5, 'none'), his = T.car(240, 310, 0, 100, 'none'); G.enterNow(his); his.vx = 16;
        for (let i = 0; i < 120 && v.burn < 0; i++) T.tick(1); G.player.exit(true); const rammed = T.bang(v);
        T.street(); const own = T.car(236, 310, 0, 5, 'none'); G.enterNow(own); T.tick(2); G.damageVehicle(own, 50, own.x, own.z, 5); G.player.exit(true); return [rammed, T.bang(own)]; }""")
    check("so is the one he rammed, and his own", all(x and x >= 19 for x in st), st)

    # ---- the square: a stall and a fountain are no place to hide from a car ----
    g.ev("""() => { const G = kseft.game, W = G.wanted, seek = W.hunt.seek; W.spawn = () => {};
        T.looks = 0; W.hunt.seek = function (...a) { T.looks++; return seek.apply(this, a); };
        // patrol cars come along the streets from every side, and nobody else is about
        T.hunted = (x, z, stars, n) => { T.empty(); W.clear(); G.over = null; G.player.place(x, z); G.snapCamera(); W.setStars(stars);
          return [[312, 240, 1.57], [500, 440, 3.14], [424, 240, 1.57], [240, 440, 0]].slice(0, n).map(([x, z, a]) => { const v = G.spawnVehicle('policie', x, z, a); W.enlist(v); return v; }); }; }""")
    st = g.ev("() => { for (const [x, z] of [[316, 380], [236, 310], [333.9, 392.5]]) { T.hunted(x, z, 3, 3); T.tick(60 * 6); } return [T.looks, kseft.game.wanted.hunt.price]; }")
    check("in the streets and under the arcades they do without the map of the square", st == [0, None], st)
    for name, x, z in (('the market', 352, 371), ('the fountain', 368, 376)):
        st = g.ev("""([x, z]) => { const G = kseft.game, p = G.player, cars = T.hunted(x, z, 2, 2); let near = 99, out = null, t = 0;
            while (t < 25 && !G.over && G.wanted.stars) { T.tick(1); t += 1 / 60; p.health = 100; for (const v of cars) near = Math.min(near, Math.hypot(v.x - p.x, v.z - p.z)); if (G.peds.list.some((o) => o.cop)) out ??= +t.toFixed(1); }
            const over = G.over?.kind; G.over = null; return [+near.toFixed(1), out, over, +t.toFixed(1)]; }""", [x, z])
        check(f"at {name} a car drives up, an officer gets out and has him", st[0] < 15 and st[1] and st[2] == 'police', st)
    st = g.ev("""() => { const G = kseft.game, W = G.wanted, I = kseft.input, cars = T.hunted(368, 412, 3, 4), v = G.spawnVehicle('jezevec', 368, 412, -1.57); G.enterNow(v); const poll = I.poll; I.poll = () => {}; T.looks = 0;
        let i = 0, worst = 0, near = 0, n = 0; const since = new Map();
        for (let s = 0; s < 60 * 30; s++) { const q = ((2 - i) * Math.PI) / 4, x = 368 + Math.cos(q) * 13.4, z = 387 + Math.sin(q) * 13.4; if (Math.hypot(x - v.x, z - v.z) < 4) i++;
          const e = Math.atan2(z - v.z, x - v.x) - v.a; I.steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(e), Math.cos(e)) * 2.4)); I.gas = v.forwardSpeed < 13 ? 1 : 0; I.brake = 0; T.tick(1); v.health = 100; v.burn = -1; G.over = null; W.unseen = 0;
          for (const c of cars) { if (c.dead || c.wreck) continue; n++; if (Math.hypot(c.x - v.x, c.z - v.z) < 12) near++; const was = since.get(c);
            if (!was || v.speed < 2 || W.chases.get(c).waits || Math.hypot(c.x - was[0], c.z - was[1]) > 2) since.set(c, [c.x, c.z, s]); else worst = Math.max(worst, (s - was[2]) / 60); } }
        I.poll = poll; G.player.exit(true); const looks = T.looks; const t = performance.now(); for (let k = 0; k < 300; k++) W.hunt.seek(340 + (k % 7) * 9, 371 + (k % 5) * 10);
        return { laps: i / 8, near: +(near / n).toFixed(2), stuck: +worst.toFixed(1), looks, ms: +((performance.now() - t) / 300).toFixed(2) }; }""")
    check("round the fountain they keep after him and do not get stuck", st['laps'] > 3 and st['near'] > 0.05 and st['stuck'] < 6, st)
    check("and one look at the map for all of them twice a second costs next to nothing", 55 <= st['looks'] <= 65 and st['ms'] < 1, [st['looks'], st['ms']])

    # ---- out of sight, out of mind ----
    g.ev("() => { const G = kseft.game, p = G.player; T.empty(); G.wanted.clear(); G.wanted.setStars(2); G.wanted.spawn = () => {}; p.place(236, 310); }")
    st = g.ev("() => { T.tick(60 * 11); const a = kseft.game.wanted.stars; T.tick(60 * 2); return [a, kseft.game.wanted.stars]; }")
    check("on foot he shakes them off in twelve seconds", st == [2, 0], st)

    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])
    print('FAILED:' if failed else 'all passed', failed or '')


run(t)
