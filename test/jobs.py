"""the side jobs: the pig, the barn, the bailiff, the pensioners on the roof, and the grave with a view"""
import sys
from h import run

LIB = """
window.K = {
  start(id) { const G = kseft.game, p = G.player, m = G.missions; m.abort(); G.dialog = null; G.over = null; G.wanted.clear(); m.flags.clear(); p.health = 100; G.peds.list = G.peds.list.filter((q) => q.bum);
    if (p.vehicle) p.exit(true); for (let n = 0; m.next && n < 40; n++) m.done.add(m.next.id); m.done.delete(id);
    const at = G.city.places[m.next.giver]; p.place(at.x + 9, at.z); G.snapCamera(); this.tick(3); p.x = at.x; p.z = at.z; this.tick(3); this.skip(); return m.active?.id; },
  tick(n = 1) { const G = kseft.game; for (let i = 0; i < n; i++) { kseft.input.inCar = !!G.player.vehicle; kseft.input.poll(1 / 60); this.drive?.(kseft.input); G.update(1 / 60); } },
  skip() { const G = kseft.game, said = []; for (let n = 0; G.dialog && n < 40; n++) { said.push(G.dialog.lines[G.dialog.i].text); G.advanceDialog(); this.tick(); } return said; },
  car(type) { return kseft.game.vehicles.find((v) => v.type === type && v.keep); },
  into(v) { const G = kseft.game, p = G.player; if (p.vehicle) p.exit(true); G.enterNow(v); G.missions.onEnter(v); this.tick(2); G.snapCamera(); },
  jump(x, z) { const p = kseft.game.player, v = p.vehicle; if (v) { v.x = x; v.z = z; v.vx = v.vz = v.w = 0; } p.x = x; p.z = z; p.vx = p.vz = 0; kseft.game.snapCamera(); },
  st() { const G = kseft.game, m = G.missions; return { on: m.active?.id ?? null, obj: m.objective, at: m.target && [m.target.x, m.target.z], money: G.player.money, stars: G.wanted.stars, flags: [...m.flags], banner: G.banner?.sub ?? '', props: m.props.length, actors: m.actors.length }; },
}; null
"""


def t(g):
    g.ev(LIB)
    g.pg.tap("#new")
    g.step(0.5)
    g.ev("K.skip()")
    failed = []

    def check(name, ok, extra=''):
        if not ok:
            failed.append(name)
        print(('ok   ' if ok else 'FAIL ') + name, extra)

    def end():
        g.ev("K.drive = null")
        said = g.ev("K.skip()")
        g.ev("K.tick(3)")
        return said, g.ev("K.st()")

    # ---------------------------------------------------------------- the pig
    chase = "() => { const m = kseft.game.missions; for (let i = 0; i < 1500 && m.objective.startsWith('Uho') | m.objective.startsWith('Soused'); i++) { const p = m.target; if (i % 20 === 0) K.jump(p.x + 1.5, p.z); K.tick(); } return m.objective; }"
    for place, pay, flag in (("[455, 53]", 3000, 'chlivek'), ("[458, 124]", 1500, 'vana')):
        g.ev("K.start('prase'); kseft.game.player.money = 0; K.into(K.car('traktor'))")
        obj = g.ev(chase)
        check("a pig that is kept company climbs on the tractor", obj.startswith('Zelen'), obj)
        g.ev(f"K.jump(...{place}); K.tick(4)")
        said, s = end()
        check(f"delivered: {flag}", s['on'] is None and s['money'] == pay and s['flags'] == [flag] and s['props'] == 0, (s['money'], s['flags'], len(said)))
    check("babka swaps it for the carp", g.ev("kseft.game.arms.has('carp')"))
    g.ev("K.start('prase'); K.into(K.car('traktor')); for (let i = 0; i < 90 && kseft.game.missions.active; i++) K.tick(60)")
    check("left alone, the neighbours get it", 'Sousedi' in g.ev("K.st()")['banner'], g.ev("K.st()")['banner'])
    r = g.ev("""() => { const G = kseft.game; K.start('prase'); const t = K.car('traktor'); K.into(t); K.tick(60 * 9); const men = G.peds.list.filter((p) => p.bio === 'jde si pro ovar'); men.forEach((p, i) => { p.x = t.x + 5 + i; p.z = t.z + 3; }); K.tick();
      kseft.input.pressed.add('horn'); K.tick(2); return men.map((p) => p.state); }""")
    check("the horn sends them running", len(r) == 3 and all(x == 'flee' for x in r), r)

    # ---------------------------------------------------------------- the barn
    fill = "K.start('bal'); kseft.game.player.money = 0; K.into(K.car('hasici')); const at = kseft.game.city.places.pivovar; K.jump(at.x, at.z + 6); K.tick(60 * 5);"
    g.ev("() => { " + fill + " }")
    check("a full tank, and Kocourek is on the line", g.ev("kseft.game.dialog?.lines[0].who") == 'Pan Kocourek')
    g.ev("K.skip()")
    g.ev("() => { const m = kseft.game.missions; K.drive = () => m.trigger?.pull(); for (let i = 0; i < 40 && m.active && !kseft.game.dialog; i++) { K.jump(600, i % 2 ? 86 : 51); K.tick(60); } }")
    said, s = end()
    check("put out with beer", s['on'] is None and s['money'] == 2500 and not s['flags'] and 'pivem' in said[0], (s['money'], said[:1]))
    g.ev("() => { " + fill + " K.skip(); K.jump(560, 200); for (let i = 0; i < 150 && !kseft.game.dialog; i++) K.tick(60); }")
    said, s = end()
    check("left to burn, Kocourek pays", s['on'] is None and s['money'] == 6000 and s['flags'] == ['stodola'], (s['money'], s['flags']))

    # ---------------------------------------------------------------- the bailiff
    g.ev("() => { K.start('exekutor'); kseft.game.player.money = 0; const c = kseft.game.vehicles.find((v) => v.tag === 'exekutor'); K.jump(c.x + 4, c.z + 4); K.tick(30); K.into(c); }")
    check("stealing his car gets noticed", g.ev("K.st()")['stars'] == 1)
    n = g.ev("""() => { const G = kseft.game, p = G.player; let n = 0; if (p.vehicle) p.exit(true);
      for (; n < 12 && G.missions.objective.startsWith('Polep'); n++) { const t = G.missions.target; K.jump(t.x + 0.6, t.z + 0.6); p.health = 100; G.over = null; K.tick(40); } return [n, G.missions.props.length, G.wanted.stars]; }""")
    check("six stickers, then the police", n[1] == 6 and n[2] >= 2, n)
    g.ev("kseft.game.wanted.clear(); K.jump(458, 121); K.tick(10)")
    said, s = end()
    check("babka has the last word", s['on'] is None and s['money'] == 4500 and len(said) == 5, s['money'])

    # ---------------------------------------------------------------- the day out
    load = """K.start('zajezd'); const G = kseft.game; G.player.money = 0; const v = K.car('bizon'); K.into(v); K.jump(506, 679); for (let i = 0; i < 20 && !G.missions.objective.startsWith('Odvez'); i++) K.tick(60);"""
    r = g.ev("() => { " + load + " return [G.missions.actors.length, G.missions.timer > 100]; }")
    check("eight pensioners on the roof", r == [8, True], r)
    r = g.ev("""() => { const G = kseft.game, m = G.missions, v = K.car('bizon'); K.jump(560, 500); K.tick(90); let n = 0;
      // throw it about until somebody lets go
      for (; n < 200 && m.actors.length === 8; n++) { v.vx = n % 2 ? 9 : -9; K.tick(); } const flying = m.actors.filter((a) => a.pose === 1).length; v.vx = v.vz = 0; K.drive = (i) => { i.brake = 0; i.gas = 0; }; K.tick(200); return [n, flying, m.actors.length, m.other && Math.hypot(m.other.x - v.x, m.other.z - v.z), G.peds.list.filter((p) => p.bio.startsWith('jede pro hrnec')).length]; }""")
    check("shaken, they fall off", r[1] >= 1 or r[2] < 8, r)
    g.ev("() => { const m = kseft.game.missions; for (let i = 0; i < 12 && m.actors.length < 8; i++) { if (m.other) K.jump(m.other.x + 3, m.other.z); K.tick(90); } }")
    check("and climb back up", g.ev("kseft.game.missions.actors.length") == 8, g.ev("K.st()"))
    g.ev("K.jump(478, 34); K.tick(5)")
    said, s = end()
    check("everybody delivered", s['on'] is None and s['money'] == 4800 and 'všecky' in said[1], (s['money'], said[1:2]))

    # ---------------------------------------------------------------- the grave
    r = g.ev("""() => { const G = kseft.game, p = G.player; G.missions.abort(); G.missions.done.add('zajezd'); if (p.vehicle) p.exit(true); p.money = 1000; p.place(373.6, 56); K.tick(3); K.jump(373.6, 49.6); K.tick(5);
      const poor = [!!G.dialog, p.money]; p.money = 30000; K.jump(373.6, 56); K.tick(3); K.jump(373.6, 49.6); K.tick(3); const lines = K.skip().length; const before = p.money; K.jump(373.6, 56); K.tick(200); const away = p.money;
      K.jump(373.6, 49.6); K.tick(3); K.skip(); K.tick(160); return [poor, lines, before, away, p.money, [...G.missions.flags]]; }""")
    check("no money, no eternity", r[0] == [False, 1000], r[0])
    check("walking away buys nothing", r[1] == 5 and r[2] == r[3] == 30000, r[1:4])
    check("standing still does", r[4] == 5000 and 'hrob' in r[5], r[4:])
    r = g.ev("""() => { const G = kseft.game, p = G.player; K.jump(373.6, 56); G.wanted.setStars(3); G.wanted.unseen = 0; K.tick(3); K.jump(373.6, 49.6); K.tick(10); const seen = [G.extras.hidden > 0, G.wanted.stars];
      G.vehicles = G.vehicles.filter((v) => v.type !== 'policie'); G.peds.list = G.peds.list.filter((q) => !q.cop); K.jump(373.6, 56); G.wanted.unseen = 5; K.tick(3); K.jump(373.6, 49.6); K.tick(70); const under = [G.extras.hidden > 0, G.wanted.stars]; K.tick(240);
      return [seen, under, G.extras.hidden, p.health]; }""")
    check("no hiding under their noses", r[0] == [False, 3], r[0])
    check("out of sight he is gone for good", r[1] == [True, 0] and r[2] == 0 and r[3] == 100, r[1:])

    # what the town remembers survives a restart
    r = g.ev("() => { const G = kseft.game; G.missions.flags.add('vana'); G.save(); G.begin(true); return [...G.missions.flags].sort(); }")
    check("flags are saved", r == ['hrob', 'vana'], r)
    g.draw()

    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])
    if failed:
        sys.exit(f"FAILED: {failed}")
    print("side jobs OK")


run(t)
