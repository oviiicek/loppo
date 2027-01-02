"""getting away: running, the vest, the kebab and what comes after it, paying the officer who has caught up, losing the police on foot"""
import json, pathlib, subprocess
from h import run

ROOT = pathlib.Path(__file__).resolve().parent.parent
COPS = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
  const d = await import(process.argv[1]);
  console.log(JSON.stringify({ wait: d.COP_WAIT, resume: d.COP_RESUME, hello: d.COP_HELLO, deal: d.COP_DEAL, poor: d.COP_POOR }));""",
  (ROOT / 'src/game/dialogue.ts').as_uri()], stderr=subprocess.DEVNULL))

SETUP = """() => {
  const k = window.kseft, G = k.game, p = G.player, bark = G.bark.bind(G);
  window.LOG = [];
  G.bark = (v, text, ...o) => { const said = bark(v, text, ...o); if (said !== false) LOG.push(text); return said; };
  G.voices.say = () => null; G.voices.speaking = () => false;
  window.T = {
    tick(n = 1) { for (let i = 0; i < n; i++) { k.input.inCar = !!p.vehicle; k.input.poll(1/60); G.update(1/60); } },
    // nobody about but the man himself
    empty() { G.vehicles = []; G.peds.list = []; G.peds.max = 0; G.traffic.update = () => {}; G.dialog = null; G.toasts = []; },
  };
}"""


AFTER = """() => {
  const k = window.kseft, G = k.game, p = G.player;
  Object.assign(T, {
    /** he stands in an empty street and these are after him, so many metres off */
    after(stars, ...at) { T.empty(); G.over = null; G.wanted.clear(); G.wanted.spawn = () => {}; G.focus.reset(); G.street.reset(); G.fx.bubbles = []; G.arms.reset(); Object.assign(p, { vehicle: null, health: 100, armor: 0, money: 10000, stamina: 1, winded: false });
      p.place(236, 244, 0); G.snapCamera(); G.wanted.setStars(stars); LOG.length = 0; const cops = at.map(([dx, dz]) => { const c = G.peds.make(p.x + dx, p.z + dz, true); c.state = 'walk'; return c; }); window.C = cops[0]; return cops; },
    /** until one of them can be spoken to */
    button() { for (let i = 0; i < 600 && !G.focus.near?.cop && !G.over; i++) T.tick(1); k.panels.update(); },
    /** metres between the two of them */
    gap: (c = C) => Math.hypot(c.x - p.x, c.z - p.z),
    /** until he is caught, in seconds; null when nobody has him in all that time */
    caught(seconds) { for (let i = 1; i <= seconds * 60; i++) { T.tick(1); if (G.over) return +(i / 60).toFixed(2); } return null; },
    shown: () => [...document.querySelectorAll('#t-asks button')].map((b) => b.textContent.replace(/\\s/g, ' ')),
    talking: () => !!G.focus.talker && !document.getElementById('talk').hidden,
  });
}"""


def bribe(g):
    """the officer who has caught up can be spoken to: he stops, waits for an offer and can be paid"""
    g.ev(AFTER)
    said = lambda what: g.ev("(list) => LOG.filter((text) => list.includes(text))", COPS[what])

    def hail(stars, *at):
        """they come, the button comes up, and the thumb finds it"""
        g.ev("([stars, at]) => { T.after(stars, ...at); T.button(); }", [stars, at])
        g.pg.tap('#btn-talk')
        g.ev("() => { T.tick(2); kseft.panels.update(); }")

    r = g.ev("() => { T.after(1, [-12, 0]); T.button(); return [kseft.game.focus.near === C, +T.gap().toFixed(1), T.caught(5)]; }")
    check("the button is up a second and a half before he has him", r[0] and r[2] and r[2] >= 1.5, r)

    # ---- he waits ----
    hail(1, [-12, 0])
    r = g.ev("() => { const at = [C.x, C.z], t = T.caught(10); kseft.panels.update(); return [T.talking(), t, C.x === at[0] && C.z === at[1], C.grab, +Math.cos(C.a - Math.atan2(kseft.game.player.z - C.z, kseft.game.player.x - C.x)).toFixed(3)]; }")
    check("spoken to he stops, looks at him and waits, ten seconds if need be", r == [True, None, True, 0, 1], r)
    check("and has something to say for it, no good day", len(said('wait')) == 1 and not said('hello'), g.ev("() => LOG"))
    g.pg.tap('#t-close')
    r = g.ev("() => { kseft.panels.update(); return [T.talking(), C.grab, +T.gap().toFixed(1), T.caught(5)]; }")
    check("the list closed he goes on, from nought", r[:2] == [False, 0] and r[3] and 0.8 < r[3] < 1.7, r)
    check("and complains, though he was still talking himself", len(said('resume')) == 1, g.ev("() => LOG"))
    r = g.ev("""() => { const G = kseft.game; T.after(1, [-4, 0]); T.tick(1); G.focus.openTalk(); T.tick(5); const first = G.fx.bubbles.map((b) => b.text); G.focus.closeTalk(); const second = G.fx.bubbles.map((b) => b.text), n = LOG.length;
      // somebody else has the floor by now: nobody shouts him down
      T.after(1, [-4, 0]); T.tick(1); G.focus.openTalk(); G.street.reset(); G.street.take(3, null, 5); G.focus.closeTalk(); return [first.length, second.length, first[0] !== second[0], n, LOG.length]; }""")
    check("he cuts himself short and nobody else", r == [1, 1, True, 2, 1], r)

    r = g.ev("""() => { const G = kseft.game, shots = []; const fire = G.copShot; G.copShot = (x, z) => shots.push([x, z]); T.after(3, [-5, 0], [9, 2]); T.tick(1); G.focus.openTalk(); shots.length = 0; const t = T.caught(4), both = [C, G.peds.list[1]].map((c) => shots.filter(([x, z]) => Math.hypot(x - c.x, z - c.z) < 1).length); G.copShot = fire; return [!!G.focus.talker, t, both]; }""")
    check("at three stars he holds his fire, the other one does not", r[0] and r[1] is None and r[2][0] == 0 and r[2][1] >= 2, r)

    # (the second time there is only the town under the thumb, and a tap there closes the list)
    g.ev("() => { T.after(1, [-12, 0]); T.button(); }")
    at = g.ev("() => { const r = document.getElementById('btn-talk').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }")
    r = []
    for wait in 10, 10, 30:
        g.pg.touchscreen.tap(*at)
        g.ev("(n) => { T.tick(n); kseft.panels.update(); }", wait)
        r.append(g.ev("() => T.talking()"))
    check("the button hit twice in a hurry opens the list all the same", r == [True, True, True], r)
    g.pg.touchscreen.tap(*at)
    r = g.ev("() => { T.tick(1); kseft.panels.update(); return T.talking(); }")
    check("a tap on the town later on closes it", not r, r)

    # ---- the others do not wait ----
    hail(2, [-12, 0], [-20, 3])
    r = g.ev("() => { const t = T.caught(10); T.tick(1); return [t, kseft.game.over?.kind, kseft.game.focus.talker === null, +T.gap().toFixed(1)]; }")
    check("meanwhile another one comes and has him", r[0] and r[0] > 1.5 and r[1:3] == ['police', True] and r[3] > 3, r)
    check("and the first one does not ask him back", not said('resume'), g.ev("() => LOG"))
    # he is out of the game in the middle of it: nothing of it is left afterwards
    r = g.ev("""() => { const G = kseft.game, out = []; const end = (fn) => { T.after(1, [-4, 0]); T.tick(1); G.focus.openTalk(); T.tick(2); fn(); T.tick(2); out.push([G.focus.talker === null, LOG.length]); };
      end(() => G.peds.knock(C, 6, 0)); end(() => G.peds.die(C, 1, 0)); end(() => { G.enterNow(G.spawnVehicle('kuna', 236, 244, 0)); }); return out; }""")
    check("knocked down, dead or left standing by a car he says no more", r == [[True, 1]] * 3, r)
    r = g.ev("() => { const G = kseft.game; T.after(1, [-4, 0]); T.tick(1); G.focus.openTalk(); T.tick(2); G.peds.damage(C, 30, 1, 0, 'shot'); T.tick(1); return [C.state !== 'down', G.focus.talker === null, T.caught(5)]; }")
    check("he does not stand there to be shot at", r[:2] == [True, True] and r[2], r)

    # ---- the hero stops as well ----
    for keys in (['d'], ['d', 'Shift'], ['Shift']):
        for key in keys:
            g.pg.keyboard.down(key)
        # (on his heels: he would never catch up with one who runs)
        g.ev("() => { T.after(1, [-4, 0]); T.tick(30); C.x = kseft.game.player.x - 4; C.z = kseft.game.player.z; T.tick(1); kseft.panels.update(); }")
        fast = g.ev("() => kseft.game.player.speed")
        g.pg.tap('#btn-talk')
        r = g.ev("() => { const t = T.caught(6), G = kseft.game; kseft.panels.update(); return [T.talking(), t, +G.player.speed.toFixed(2), +T.gap().toFixed(1)]; }")
        check(f"with {' and '.join(keys)} held down he stops all the same and the list stays", fast > 6 and r[:3] == [True, None, 0] and r[3] < 5.5, [fast, r])
        for key in keys:
            g.pg.keyboard.up(key)
        r = g.ev("() => { T.tick(20); return kseft.game.focus.talker === C; }")
        check("  letting go changes nothing", r, r)
    g.pg.keyboard.down('d')
    r = g.ev("() => { let i = 0; for (; i < 120 && kseft.game.focus.talker; i++) T.tick(1); return [+T.gap().toFixed(1), +(i / 60).toFixed(2)]; }")
    # (he was four metres off when he was spoken to)
    check("pushed anew it takes him away, and the officer lets him have no more than two metres", 5.4 < r[0] < 6 and r[1] < 0.6, r)
    g.pg.keyboard.up('d')
    g.pg.keyboard.down('d')
    g.ev("() => { T.after(1, [-4, 0]); T.tick(1); kseft.panels.update(); }")
    g.pg.tap('#btn-talk')
    g.ev("() => { T.tick(30); kseft.panels.update(); }")
    g.pg.tap('#t-close')
    r = g.ev("() => { T.tick(20); return kseft.game.player.speed; }")
    check("closed with the stick still pushed he runs at once", r > 6, r)
    g.pg.keyboard.up('d')

    # the left thumb never leaves the stick: the right one has to do it all by itself (and the browser makes no click of its taps)
    cdp = g.pg.context.new_cdp_session(g.pg)
    def touch(kind, *fingers):
        """every finger that is down, and for touchEnd the one that goes up"""
        cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'id': i, 'x': x, 'y': y} for i, x, y in fingers]})
    def right(what):
        x, y = g.ev("(what) => { const r = document.querySelector(what).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }", what)
        touch('touchStart', (1, 175, 310), (2, x, y))
        touch('touchEnd', (2, x, y))
    g.ev("() => T.after(1, [-4, 0])")
    touch('touchStart', (1, 130, 310))
    touch('touchMove', (1, 175, 310))
    g.ev("() => { T.tick(20); C.x = kseft.game.player.x - 4; T.tick(1); kseft.panels.update(); }")
    look = lambda: g.ev("() => { T.tick(30); kseft.panels.update(); return [T.talking(), kseft.input.moveX > 0.5, kseft.game.player.speed > 6]; }")
    right('#btn-talk')
    r = [look()]
    right('#t-close')
    r.append(look())
    g.ev("() => { C.x = kseft.game.player.x - 4; T.tick(1); kseft.panels.update(); }")
    right('#btn-talk')
    r.append(look())
    right('[data-ask=copDeal]')
    r.append(g.ev("() => { const G = kseft.game, asked = !!G.dialog; while (G.dialog) G.advanceDialog(); return [asked, G.wanted.stars]; }"))
    r.append(look())
    touch('touchEnd', (1, 175, 310))
    check("with the left thumb on the stick all along the right one speaks to him, closes the list and pays, and he runs on at once",
          r == [[True, True, False], [False, True, True], [True, True, False], [True, 0], [False, True, True]], r)

    # ---- what it costs ----
    hail(2, [-12, 0])
    g.ev("() => { window.B = document.querySelector('[data-ask=copDeal]'); }")
    look = lambda: g.ev("() => { kseft.panels.update(); return [T.shown()[1], B.className, B.isConnected]; }")
    r = [look()]
    g.ev("() => { kseft.game.player.money = 1999; }")
    r.append(look())
    g.ev("() => { kseft.game.wanted.setStars(3); }")
    r.append(look())
    g.ev("() => { kseft.game.player.money = 3000; }")
    r.append(look())
    ask = 'Nedalo by se to domluvit?'
    check("the price is on the button, red when he cannot pay, and goes up with the stars",
          r == [[ask + '2 000 Kč', '', True], [ask + '2 000 Kč', 'poor', True], [ask + '3 000 Kč', 'poor', True], [ask + '3 000 Kč', '', True]], r)
    g.pg.tap('[data-ask=copDeal]')
    r = g.ev("() => { const G = kseft.game, lines = G.dialog.lines.map((l) => l.text); while (G.dialog) G.advanceDialog(); T.tick(1); return [lines[1], G.wanted.stars, G.player.money, G.over]; }")
    check("he pays, and that is the end of it", r[0] in COPS['deal'] and r[1:] == [0, 0, None], r)
    r = g.ev("() => { const at = [C.x, C.z]; T.tick(60 * 8); return [C.state, +Math.hypot(C.x - at[0], C.z - at[1]).toFixed(1), kseft.game.over]; }")
    check("the officer goes his way", r[0] == 'walk' and r[1] > 3 and r[2] is None, r)
    r = g.ev("() => { T.after(0, [-2, 0]); C.beat = true; T.tick(1); kseft.game.focus.openTalk(); T.tick(1); kseft.panels.update(); return [T.shown()[1], LOG.length]; }")
    check("an officer on his beat wants nothing and wishes a good day", r == [ask, 1] and said('hello'), r)
    hail(1, [-12, 0])
    g.ev("() => { kseft.game.player.money = 999; }")
    g.pg.tap('[data-ask=copDeal]')
    r = g.ev("() => { const G = kseft.game, lines = G.dialog.lines.map((l) => l.text); while (G.dialog) G.advanceDialog(); return [lines[1], G.wanted.stars, G.player.money, T.caught(5)]; }")
    check("with less than that he is after him again, and for more", r[0] in COPS['poor'] and r[1:3] == [2, 999] and r[3], r)
    check("but asks nobody back once he has had his answer", not said('resume'), g.ev("() => LOG"))

    # ---- whose button it is ----
    r = g.ev("""() => { const G = kseft.game, p = G.player, out = [], who = () => { T.tick(1); return [C, window.Q].indexOf(G.focus.near); };
      const meet = (stars, dx) => { T.after(stars, [dx, 0]); window.Q = G.peds.make(p.x + 1.5, p.z, false, 'f'); Q.state = 'idle'; Q.timer = 99; return who(); };
      // (right behind him, and as far as he can be spoken to)
      out.push(meet(1, -3), meet(1, -5.4)); G.focus.ped = Q; out.push(who()); G.focus.ped = null; out.push(meet(1, -7)); G.wanted.clear(); C.beat = true; C.x = p.x - 3; out.push(who()); return out; }""")
    check("in a chase it belongs to the officer, whoever stands by, unless he picked somebody himself", r == [0, 0, 1, 1, 1], r)
    r = g.ev("""() => { const G = kseft.game, p = G.player, { col } = G.city;
      // a thin wall with six metres of room on either side of its middle: where that is, and which way is across
      const free = (w) => [-1, 1].every((side) => { for (let d = w.half + 0.5; d < w.half + 6; d += 0.4) for (let e = -2; e <= 2; e += 0.5) if (col.solid(w.x + w.nx * d * side - w.nz * e, w.z + w.nz * d * side + w.nx * e, 0.4)) return false; return true; });
      const wall = col.boxes.map((b) => { const wide = b.x1 - b.x0, deep = b.z1 - b.z0, across = wide < deep; return { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, nx: across ? 1 : 0, nz: across ? 0 : 1, half: Math.min(wide, deep) / 2, long: Math.max(wide, deep) }; }).find((w) => w.half <= 0.5 && w.long >= 8 && free(w));
      const meet = (far, walled) => { T.after(1, [-far, 0]); if (walled) { p.place(wall.x - wall.nx * far / 2, wall.z - wall.nz * far / 2, 0); C.x = wall.x + wall.nx * far / 2; C.z = wall.z + wall.nz * far / 2; }
        const Q = G.peds.make(p.x + (walled ? wall.nz : 0) * 1.5 + (walled ? 0 : 1.5), p.z + (walled ? wall.nx * 1.5 : 0), false, 'f'); Q.state = 'idle'; Q.timer = 99; T.tick(1); return [C, Q].indexOf(G.focus.near); };
      return [meet(5, true), meet(5, false), meet(3, true)]; }""")
    check("from further off than a word carries not through a wall, close by through it all the same", r == [1, 0, 0], r)
    # (jumping out of the way of a car is a state he stays in once he is after somebody)
    r = g.ev("() => { T.after(1, [-4, 0]); C.state = 'flee'; T.tick(1); const near = kseft.game.focus.near === C; kseft.game.focus.openTalk(); return [near, T.caught(3), kseft.game.focus.talker === C]; }")
    check("also when he has just jumped out of the way of a car", r == [True, None, True], r)


failed = []


def check(name, ok, extra=''):
    if not ok:
        failed.append(name)
    print(('ok   ' if ok else 'FAIL ') + name, extra)


def no_errors(g):
    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])


def offer(g):
    """the dearest offer there is, on a small phone and on an upright one: all of it can be read"""
    g.ev(SETUP)
    g.ev(AFTER)
    g.pg.tap("#new")
    g.step(0.5)
    r = g.ev("""() => { T.after(5, [-4, 0]); T.tick(1); kseft.game.focus.openTalk(); T.tick(1); kseft.panels.update(); const cut = (e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight, box = document.getElementById('talk'), r = box.getBoundingClientRect(), at = [...document.querySelectorAll('#t-asks button')];
      return [T.shown()[1], at.filter(cut).length, cut(box), r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, at.every((b) => b.offsetHeight >= 38 && parseFloat(getComputedStyle(b).fontSize) >= 13)]; }""")
    size = g.pg.viewport_size
    check(f"{size['width']} x {size['height']}: the offer and its price are all there", r == ['Nedalo by se to domluvit?5 000 Kč', 0, False, True, True], r)
    no_errors(g)


def t(g):
    g.ev(SETUP)
    g.pg.tap("#new")
    g.step(0.5)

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

    bribe(g)

    # ---- out of sight, out of mind ----
    g.ev("() => { const G = kseft.game, p = G.player; T.empty(); G.wanted.clear(); G.wanted.setStars(2); G.wanted.spawn = () => {}; p.place(236, 310); }")
    st = g.ev("() => { T.tick(60 * 11); const a = kseft.game.wanted.stars; T.tick(60 * 2); return [a, kseft.game.wanted.stars]; }")
    check("on foot he shakes them off in twelve seconds", st == [2, 0], st)

    no_errors(g)


run(t)
run(offer, w=568, h=320)
run(offer, w=390, h=844)
print('FAILED:' if failed else 'all passed', failed or '')
