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

    # ---- out of sight, out of mind ----
    g.ev("() => { const G = kseft.game, p = G.player; T.empty(); G.wanted.clear(); G.wanted.setStars(2); G.wanted.spawn = () => {}; p.place(236, 310); }")
    st = g.ev("() => { T.tick(60 * 11); const a = kseft.game.wanted.stars; T.tick(60 * 2); return [a, kseft.game.wanted.stars]; }")
    check("on foot he shakes them off in twelve seconds", st == [2, 0], st)

    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])
    print('FAILED:' if failed else 'all passed', failed or '')


run(t)
