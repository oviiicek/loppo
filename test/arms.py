"""weapons, targeting, the interaction button, conversations and the shop, driven through real touches"""
import sys
from h import run

SETUP = """() => {
  const k = window.kseft, G = k.game, p = G.player;
  window.T = {
    tick(n = 1) { for (let i = 0; i < n; i++) { k.input.inCar = !!p.vehicle; k.input.poll(1/60); G.update(1/60); } },
    // a grown-up standing still a few metres away, with a clear view
    victim(dx = 4, dz = 0, gender = 'm') {
      G.peds.list = G.peds.list.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) > 14);
      const q = G.peds.make(p.x + dx, p.z + dz, false, gender);
      q.state = 'idle'; q.timer = 60;
      return q;
    },
    screen(q, y = 1.3) { const s = G.renderer.toScreen(q.x, y, q.z); const r = k.renderer.canvas.getBoundingClientRect(); return [s.x, s.y]; },
    clean() { G.vehicles = G.vehicles.filter((v) => Math.hypot(v.x - p.x, v.z - p.z) > 12 || v === p.vehicle); },
    // the fire button (its keyboard twin) held down or let go
    hold(on) { dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: 'KeyX' })); },
  };
}"""

def t(g):
    g.ev(SETUP)
    g.pg.tap("#new")
    g.step(0.5)
    checks = []
    def check(name, ok, extra=''):
        checks.append((name, bool(ok)))
        print(('ok   ' if ok else 'FAIL ') + name, extra)

    # the shop: walk up to the counter
    g.ev("() => { const G = kseft.game, p = G.player, s = G.city.places.zbrane; G.player.money = 12000; p.place(s.x, s.z + 6); G.snapCamera(); T.clean(); T.tick(2); }")
    g.step(1.2)
    g.shot("a1-stall")
    g.ev("() => { const G = kseft.game, p = G.player, s = G.city.places.zbrane; p.x = s.x; p.z = s.z + 0.4; T.tick(3); }")
    check("shop opens", g.ev("() => kseft.game.shop"))
    g.ev("() => kseft.panels.update()")
    g.shot("a2-shop")
    g.pg.tap(".ware[data-ware=pistol]")
    g.pg.tap(".ware[data-ware=shotgun]")
    g.ev("() => kseft.panels.update()")
    check("bought pistol and shotgun", g.ev("() => kseft.game.arms.has('pistol') && kseft.game.arms.has('shotgun')"), g.ev("() => kseft.game.player.money"))
    g.pg.tap("#shop-close")
    check("shop closes", not g.ev("() => kseft.game.shop"))
    g.step(0.3)
    check("counter stays shut until you walk away", not g.ev("() => kseft.game.shop"))

    # tap a person: a mark, no card
    g.ev("() => { const G = kseft.game, p = G.player; p.place(236, 244); G.snapCamera(); T.clean(); T.tick(5); window.V = T.victim(6, 0, 'f'); G.arms.select('fists'); T.tick(10); }")
    g.ev("() => kseft.panels.update()")
    g.draw()
    x, y = g.ev("() => T.screen(V)")
    g.pg.touchscreen.tap(x, y)
    check("tap targets the person", g.ev("() => kseft.game.focus.ped === V"), g.ev("() => kseft.game.focus.ped && kseft.game.focus.ped.name"))
    g.ev("() => { T.tick(2); kseft.panels.update(); }")
    check("a mark over the head, nothing at the bottom", g.ev("() => !document.getElementById('mark').hidden && document.getElementById('talk').hidden"))
    g.shot("a3-target")
    check("too far for a word", g.ev("() => document.getElementById('btn-talk').hidden"))
    g.pg.touchscreen.tap(x, y)
    check("a second tap lets go", g.ev("() => !kseft.game.focus.ped"))

    # walk up and the button appears
    g.ev("() => { V.x = kseft.game.player.x + 2.4; V.z = kseft.game.player.z; T.tick(3); kseft.panels.update(); }")
    check("close up: the interaction button", g.ev("() => !document.getElementById('btn-talk').hidden"), g.ev("() => document.getElementById('talkName').textContent"))
    g.shot("a4-button")
    g.pg.tap("#btn-talk")
    g.ev("() => { T.tick(2); kseft.panels.update(); }")
    n = g.ev("() => document.querySelectorAll('#t-asks button').length")
    check("questions listed", g.ev("() => kseft.game.focus.talker === V") and n == 7, n)
    g.shot("a5-asks")
    g.pg.tap("#t-close")
    g.ev("() => { T.tick(2); kseft.panels.update(); }")
    check("the list closes", g.ev("() => !kseft.game.focus.talker && document.getElementById('talk').hidden"))
    g.pg.tap("#btn-talk")
    g.ev("() => { T.tick(2); kseft.panels.update(); }")
    g.ev("() => { const G = kseft.game; G.player.x -= 8; T.tick(2); kseft.panels.update(); }")
    check("walking off closes it", g.ev("() => !kseft.game.focus.talker"))
    g.ev("() => { const G = kseft.game; G.player.x += 8; T.tick(2); kseft.panels.update(); }")
    g.pg.tap("#btn-talk")
    g.ev("() => { T.tick(2); kseft.panels.update(); }")
    g.pg.tap("#t-asks button >> nth=0")
    check("question starts a conversation", g.ev("() => !!kseft.game.dialog"), g.ev("() => kseft.game.dialog && kseft.game.dialog.lines.map(l => l.text)"))
    for _ in range(3):
        g.ev("() => kseft.hud.update(0.6)")
    g.shot("a6-talk")
    g.ev("() => { const G = kseft.game; let n = 0; while (G.dialog && n++ < 9) G.advanceDialog(); }")

    # every question for a man and a woman runs to the end
    bad = g.ev("""() => {
      const G = kseft.game, p = G.player, bad = [];
      for (const gender of ['m', 'f']) for (const id of ['how','work','gnome','gun','money','joke','insult','rob','copHello','copDeal','copTime','copInsult']) {
        try {
          const q = T.victim(3, 0, gender); if (id.startsWith('cop')) q.cop = true;
          G.focus.reset(); G.focus.talker = q; G.arms.current = 'pistol';
          G.focus.ask(id);
          if (!G.dialog) { bad.push(id + ' no dialog'); continue; }
          if (G.dialog.lines.some((l) => !l.text || !l.voice)) bad.push(id + ' empty line');
          let n = 0; while (G.dialog && n++ < 9) G.advanceDialog();
          T.tick(3);
        } catch (e) { bad.push(id + ' ' + e.message); }
      }
      G.wanted.clear(); p.money = 12000; p.health = 100;
      return bad;
    }""")
    check("all questions", not bad, bad)

    # shoot the targeted person with the fire button
    g.ev("() => { const G = kseft.game, p = G.player; G.peds.list.length = 0; p.place(236, 244); G.snapCamera(); G.arms.select('pistol'); window.V = T.victim(6, 0); G.focus.clear(); G.focus.ped = V; T.tick(3); kseft.panels.update(); }")
    ammo0 = g.ev("() => kseft.game.arms.ammoOf('pistol')")
    check("a gun pointed at someone raises their hands", g.ev("() => V.state === 'hands'"), g.ev("() => V.state"))
    g.shot("a6b-handsup")
    g.ev("() => { T.hold(true); T.tick(20); }")
    g.ev("() => kseft.panels.update()")
    g.shot("a7-shooting")
    g.ev("() => { T.tick(60); T.hold(false); T.tick(1); }")
    check("two pistol rounds put them down for good", g.ev("() => V.state === 'dead'"), g.ev("() => [V.state, V.hp, kseft.game.arms.ammoOf('pistol')]"))
    check("ammo used", g.ev("() => kseft.game.arms.ammoOf('pistol')") < ammo0)
    check("police take note", g.ev("() => kseft.game.wanted.stars") >= 1, g.ev("() => kseft.game.wanted.stars"))
    g.ev("() => T.tick(80)")
    g.shot("a8-soul")

    # shotgun, smg, carp and shovel
    for wid, n in (('shotgun', 3), ('smg', 30), ('carp', 8), ('shovel', 8), ('fists', 10)):
        r = g.ev("""([wid, n]) => { const G = kseft.game, p = G.player; G.wanted.clear(); G.over = null; p.health = 100; G.peds.list.length = 0; p.place(236, 244); G.snapCamera();
          if (!G.arms.has(wid)) G.arms.give(wid); G.arms.select(wid); const q = T.victim(wid === 'shotgun' || wid === 'smg' ? 6 : 1.3, 0); G.focus.clear(); G.focus.ped = q;
          T.hold(true); let i = 0; for (; i < 900 && q.state !== 'dead'; i++) T.tick(1); T.hold(false); T.tick(1); window.V = q; return [q.state, i / 60]; }""", [wid, n])
        check(f"{wid} works", r[0] == 'dead', r)
    g.ev("() => { const G = kseft.game; G.arms.give('shovel'); G.arms.select('shovel'); window.V = T.victim(1.5, 0.3, 'f'); G.focus.clear(); G.focus.ped = V; G.arms.cooldown = 0; G.arms.fire(); T.tick(7); }")
    g.shot("a9-shovel")

    # melee walks up by itself
    d = g.ev("""() => { const G = kseft.game, p = G.player; G.wanted.clear(); G.peds.list.length = 0; p.place(236, 244); G.snapCamera(); G.arms.select('carp');
      const q = T.victim(9, 0); G.focus.clear(); G.focus.ped = q; T.hold(true); for (let i = 0; i < 240 && q.hp === q.maxHp; i++) T.tick(1); T.hold(false); T.tick(1); return [q.hp, Math.hypot(q.x - p.x, q.z - p.z)]; }""")
    check("with a carp he walks up", d[0] < 60, d)

    # molotov and rocket
    g.ev("() => { const G = kseft.game, p = G.player; G.wanted.clear(); G.over = null; p.health = 100; G.peds.list.length = 0; p.place(236, 244, 0); G.snapCamera(); G.arms.give('molotov'); G.arms.select('molotov'); window.V = T.victim(9, 0); G.focus.clear(); G.focus.ped = V; G.arms.cooldown = 0; G.arms.fire(); T.tick(25); }")
    g.shot("b1-bottle")
    g.ev("() => T.tick(40)")
    g.shot("b2-fire")
    check("molotov leaves a fire", g.ev("() => kseft.game.arms.fires.length") == 1)
    g.ev("() => { const G = kseft.game, p = G.player; T.tick(500); G.wanted.clear(); G.over = null; p.health = 100; G.peds.list.length = 0; p.place(236, 244, 0); G.snapCamera(); G.arms.give('rocket'); G.arms.select('rocket'); window.V = T.victim(14, 0); G.focus.clear(); G.focus.ped = V; G.arms.cooldown = 0; G.arms.fire(); T.tick(8); }")
    g.shot("b3-rocket")
    g.ev("() => T.tick(24)")
    g.shot("b4-boom")
    check("rocket takes them out", g.ev("() => V.state === 'dead'"), g.ev("() => [V.state, V.hp]"))

    # police shoot back
    r = g.ev("""() => { const G = kseft.game, p = G.player; G.wanted.clear(); G.over = null; p.health = 100; G.peds.list.length = 0; G.focus.clear(); p.place(236, 244); G.snapCamera(); T.clean();
      G.wanted.setStars(3); const c = G.peds.make(246, 244, true); c.state = 'walk'; let low = 100;
      for (let i = 0; i < 480 && !G.over; i++) { T.tick(1); low = Math.min(low, p.health); } return [low, c.state, G.over && G.over.kind]; }""")
    check("officers shoot back at three stars", r[0] < 100, r)
    g.shot("b5-police")

    # from a car
    r = g.ev("""() => { const G = kseft.game, p = G.player; G.wanted.clear(); G.over = null; p.health = 100; G.peds.list.length = 0; G.focus.clear();
      const v = G.spawnVehicle('kuna', 236, 244, 0); G.enterNow(v); G.snapCamera(); G.arms.give('pistol'); G.arms.select('shotgun');
      const q = G.peds.make(248, 242, false, 'm'); q.state = 'idle'; q.timer = 60; G.focus.ped = q;
      const a = G.arms.active; G.arms.cooldown = 0; T.hold(true); T.tick(60); T.hold(false); T.tick(1); kseft.panels.update(); return [a, q.hp, q.state]; }""")
    check("in a car the heavy gun gives way to one that fits", r[0] != 'shotgun' and r[1] < 60, r)
    g.shot("b6-car")

    # the seven places along the top: a tap takes what is there, a second tap the other thing
    g.ev("() => { const G = kseft.game, p = G.player; G.wanted.clear(); G.over = null; p.vehicle = null; p.health = 100; G.focus.clear(); G.arms.reset(); for (const w of ['carp','shovel','pistol','smg','molotov']) G.arms.give(w); G.arms.select('fists'); p.place(236, 244); G.snapCamera(); T.clean(); T.tick(2); kseft.panels.update(); }")
    check("seven places", g.ev("() => document.querySelectorAll('#weapons button').length") == 7)
    g.pg.tap('#weapons button[data-slot="1"]')
    first = g.ev("() => kseft.game.arms.current")
    g.pg.tap('#weapons button[data-slot="1"]')
    second = g.ev("() => kseft.game.arms.current")
    check("a place with two hand weapons swaps between them", {first, second} == {'carp', 'shovel'}, [first, second])
    g.pg.tap('#weapons button[data-slot="0"]')
    check("fists", g.ev("() => kseft.game.arms.current") == 'fists')
    g.pg.tap('#weapons button[data-slot="1"]')
    check("back to the hand weapon used last", g.ev("() => kseft.game.arms.current") == second)
    g.pg.tap('#weapons button[data-slot="4"]')
    check("an empty place does nothing", g.ev("() => kseft.game.arms.current") == second)
    g.pg.tap('#weapons button[data-slot="3"]')
    g.ev("() => kseft.panels.update()")
    check("ammo shown", g.ev("() => document.querySelector('#weapons button[data-slot=\"3\"] b').textContent") not in ('', '0'))
    g.shot("b6b-bar")
    r = g.ev("() => { dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'Digit3' })); T.tick(2); return kseft.game.arms.current; }")
    check("number keys pick a place", r == 'pistol', r)

    # pickups
    r = g.ev("""() => { const G = kseft.game, p = G.player; G.wanted.clear(); p.vehicle = null; G.focus.clear(); G.arms.reset();
      const s = G.goods.list[0]; p.place(s.x + 3, s.z); G.snapCamera(); T.clean(); T.tick(2); return [s.id, s.x, s.z]; }""")
    g.shot("b7-pickup")
    ok = g.ev("() => { const G = kseft.game, p = G.player, s = G.goods.list[0]; p.x = s.x; p.z = s.z; T.tick(2); return [G.arms.has(s.id), G.arms.current, s.wait]; }")
    check("pickup", ok[0] and ok[1] == r[0] and ok[2] > 0, ok)

    # arrest takes the weapons away
    ok = g.ev("() => { const G = kseft.game; G.arrest(); T.tick(600); return [G.over, G.arms.list]; }")
    check("the police keep your weapons", ok[0] is None and ok[1] == ['fists', 'paint'], ok)

    # a second finger taps somebody while the thumb keeps walking
    r = g.ev("""async () => { const k = window.kseft, G = k.game, p = G.player; G.wanted.clear(); G.over = null; p.vehicle = null; p.health = 100; G.focus.clear(); G.arms.select('fists'); G.peds.list.length = 0; p.place(236, 244); G.snapCamera(); T.clean(); T.tick(1); k.panels.update();
      const layer = document.getElementById('controls'), ev = (type, id, x, y, el = window) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      ev('pointerdown', 11, 100, 300, layer); ev('pointermove', 11, 100, 240); T.tick(20);
      const q = T.victim(-3, 0.5); T.tick(1); G.renderer.render(G.frame()); const s = G.renderer.toScreen(q.x, 1.3, q.z); const z0 = p.z;
      ev('pointerdown', 12, s.x, s.y, layer); T.tick(3); const walking = Math.abs(G.player.z - z0) > 0.05; ev('pointerup', 12, s.x, s.y); T.tick(2); const got = G.focus.ped === q; ev('pointerup', 11, 100, 240); return [walking, got, s.x]; }""")
    check("tapping with a second finger keeps the hero walking", r[0] and r[1], r)

    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])
    failed = [n for n, ok in checks if not ok]
    print('FAILED:' if failed else 'all passed', failed if failed else len(checks))

run(t)
