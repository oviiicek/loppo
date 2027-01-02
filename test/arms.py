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

    # ---- whoever is locked on to is what he points at, and his body shows it ----
    g.ev("""() => { const G = kseft.game, p = G.player, k = kseft, off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      /** where the man he is locked on to is, and how far from that his chest and what he holds are turned; how high his right hand is, and how far from it the thing in it */
      T.aim = (q) => { G.frame(); const at = Math.atan2(q.z - p.z, q.x - p.x), R = k.renderer.crowd, held = G.inst.held[G.arms.current], h = held && held.n ? [...held.data.subarray(0, 4)] : null;
        // (the hero is the last one in the picture; his right forearm is bone 6, and the palm 0.95 m high on somebody who just stands)
        const o = (R.n - 1) * R.row + 6 * 12, palm = [0, 1, 2].map((r) => R.data[o + r * 4 + 1] * 0.95 + R.data[o + r * 4 + 2] * 0.275 + R.data[o + r * 4 + 3]);
        return { chest: off(p.body.chest, at), gun: h && off(h[3], at), hand: palm[1], gap: h && Math.hypot(h[0] - palm[0], h[1] - palm[1], h[2] - palm[2]), course: Math.hypot(p.vx, p.vz) > 1 ? off(Math.atan2(p.vz, p.vx), T.way) : null }; };
      /** a man on that side of him while he stands, or goes that way; after so many steps */
      T.lock = (w, from, way, n) => { G.wanted.clear(); G.peds.list = []; G.peds.max = 0; G.focus.reset(); p.health = 100; p.place(246, 262, 0); G.snapCamera(); T.clean(); if (!G.arms.has(w)) G.arms.give(w); G.arms.select(w); T.way = way;
        k.input.poll = () => Object.assign(k.input, { moveX: way === null ? 0 : Math.cos(way), moveZ: way === null ? 0 : Math.sin(way), run: false, shoot: false }); T.tick(20);
        const q = G.peds.make(p.x + Math.cos(from) * 9, p.z + Math.sin(from) * 9, false, 'm'); q.state = 'idle'; q.timer = 99; G.focus.ped = q; T.tick(n); return q; }; }""")
    for wid in ('fists', 'pistol', 'smg', 'shovel', 'molotov'):
        r = g.ev("""(w) => { const out = []; for (let i = 0; i < 8; i++) out.push(T.aim(T.lock(w, i * Math.PI / 4, null, 24))); return out; }""", wid)
        check(f"{wid}: on whichever side somebody is, in 0.4 s he has turned to him and has it up", all(x['chest'] < 0.06 and x['hand'] > 1.5 and (x['gap'] is None or x['gap'] < 0.02) for x in r), [round(x['chest'], 2) for x in r])
        if wid in ('pistol', 'smg'):
            check(f"{wid}: and the barrel points at him", all(x['gun'] < 0.06 for x in r), [round(x['gun'], 2) for x in r])
        r = g.ev("""(w) => { const out = []; for (let i = 0; i < 8; i++) for (const from of [0, 2.2]) out.push(T.aim(T.lock(w, from, i * Math.PI / 4, 40))); return out; }""", wid)
        check(f"{wid}: going any other way he keeps it on him all the same", all(x['chest'] < 0.16 and x['course'] is not None and x['course'] < 0.05 and (wid not in ('pistol', 'smg') or x['gun'] < 0.16) for x in r), [round(x['chest'], 2) for x in r])
    r = g.ev("""() => { const G = kseft.game, p = G.player, q = T.lock('pistol', 0, null, 30), was = []; let most = 0, late = 0; for (let i = 0; i < 120; i++) { const a = i / 120 * Math.PI * 2; q.x = p.x + Math.cos(a) * 5; q.z = p.z + Math.sin(a) * 5; const c = p.body.chest; T.tick(1); most = Math.max(most, Math.abs(Math.atan2(Math.sin(p.body.chest - c), Math.cos(p.body.chest - c)))); late = Math.max(late, T.aim(q).chest); }
      return [+most.toFixed(2), +late.toFixed(2)]; }""")
    check("somebody runs all the way round him: the gun goes with him without a jump", r[0] < 0.1 and r[1] < 0.25, r)
    r = g.ev("""() => { const G = kseft.game, p = G.player, out = []; for (const w of ['fists', 'pistol', 'shovel']) { const q = T.lock(w, Math.PI, null, 30), up = T.aim(q).hand; G.focus.clear(); T.tick(30); const stands = T.aim(q); kseft.input.poll = () => Object.assign(kseft.input, { moveX: 1, moveZ: 0 }); T.tick(40); out.push([up, stands.hand, stands.chest, p.body.chest, Number.isNaN(p.body.aim)]); } return out; }""")
    check("let go of, he lowers it where he stands, and looks where he is going again", all(x[0] > 1.5 and (x[1] < 1.3 or i == 2) and x[2] < 0.1 and abs(x[3]) < 0.1 and x[4] for i, x in enumerate(r)), r)
    r = g.ev("""() => { const G = kseft.game, p = G.player, out = []; for (const w of ['pistol', 'shotgun']) { const q = T.lock(w, 0, null, 30), before = [...G.inst.held[w].data.subarray(0, 10)]; G.frame(); const rest = [...G.inst.held[w].data.subarray(0, 10)]; G.arms.cooldown = 0; G.arms.fire(); T.tick(1); G.frame(); const shot = [...G.inst.held[w].data.subarray(0, 10)]; out.push([+(rest[0] - shot[0]).toFixed(2), +(shot[9] - rest[9]).toFixed(2)]); } return out; }""")
    check("a shot throws the gun back and up", all(x[0] > 0.05 and x[1] > 0.1 for x in r) and r[1][0] > r[0][0], r)
    r = g.ev("""() => { const G = kseft.game, p = G.player; T.lock('fists', 0, null, 1); G.focus.clear(); G.peds.list = []; const c = G.peds.make(p.x + 9, p.z + 3, true); c.state = 'walk'; G.wanted.setStars(3); G.copShot = () => {}; T.tick(40); G.frame(); const h = [...G.inst.held.pistol.data.subarray(0, 4)], at = Math.atan2(p.z - c.z, p.x - c.x); delete G.copShot;
      const gun = [Math.abs(Math.sin(c.body.chest - at)), Math.abs(Math.sin(h[3] - at)), Math.cos(h[3] - at) > 0]; G.wanted.clear(); G.peds.list = []; const q = G.peds.make(p.x + 3, p.z, false, 'm'); q.state = 'attack'; q.timer = 9; q.cooldown = 9; T.tick(40); const fists = [q.body.mix[7] > 0.9, Math.abs(Math.sin(q.body.chest - Math.PI)) < 0.1]; G.peds.list = []; delete kseft.input.poll; return [gun, fists]; }""")
    check("an officer who shoots points it at him as well, and whoever fights him has his fists up", r[0][0] < 0.06 and r[0][1] < 0.06 and r[0][2] and r[1] == [True, True], r)

    # ---- the bodies of everybody else ----
    r = g.ev("""() => { const G = kseft.game, p = G.player, k = kseft, R = k.renderer.crowd, out = {};
      // where the soles of the one in that row are (his feet are bones 9 and 12)
      const sole = (row, i) => { const o = row * R.row + (i ? 12 : 9) * 12, r = i ? 0.115 : -0.115; return [0, 1, 2].map((j) => R.data[o + j * 4 + 1] * 0.1 + R.data[o + j * 4 + 2] * r + R.data[o + j * 4 + 3]); };
      const slides = (who, row, n) => { let was = null, slid = 0, went = 0; for (let i = 0; i < n; i++) { T.tick(1); G.frame(); const now = { f: [sole(row(), 0), sole(row(), 1)], x: who.x, z: who.z };
          if (was) { const down = [0, 1].filter((j) => now.f[j][1] < 0.16 && was.f[j][1] < 0.16); if (down.length) slid += Math.min(...down.map((j) => Math.hypot(now.f[j][0] - was.f[j][0], now.f[j][2] - was.f[j][2]))); went += Math.hypot(now.x - was.x, now.z - was.z); } was = now; } return [+(slid / went).toFixed(3), +(went / n * 60).toFixed(1)]; };
      T.lock('fists', 0, null, 1); G.focus.clear(); G.peds.list = []; k.input.poll = () => Object.assign(k.input, { moveX: 1, moveZ: 0, run: true }); T.tick(30); out.runs = slides(p, () => R.n - 1, 60);
      k.input.poll = () => Object.assign(k.input, { moveX: 0, moveZ: 0, run: false }); p.place(246, 262, 0); G.snapCamera(); const q = G.peds.make(238, 266, false, 'm'); q.state = 'walk'; q.walk = { pts: [[238, 266], [275, 266]] }; q.idx = 1; q.dir = 1; T.tick(30); out.walks = slides(q, () => 0, 120);
      // a shove from the front: on his back, and on his feet again by the time he runs
      q.a = 0; q.body.place(q.x, q.z, 0); q.state = 'idle'; q.timer = 99; T.tick(5); G.peds.damage(q, 5, -6, 0, 'melee'); const long = q.timer; T.tick(Math.round(long * 30)); out.lies = [q.state, +q.body.flat.toFixed(2), q.body.prone, q.body.tall < 0.8]; for (let i = 0; i < 300 && q.state === 'down'; i++) T.tick(1); out.up = [q.state, +q.body.flat.toFixed(2)];
      delete k.input.poll; G.peds.list = []; G.wanted.clear(); return out; }""")
    check("the foot on the ground stays where it is, of a man who runs as well as of one who walks", r['runs'][0] < 0.12 and r['runs'][1] > 8 and r['walks'][0] < 0.12 and r['walks'][1] > 1, r)
    check("who is knocked down lies flat on his back, and has got up by the time he runs away", r['lies'] == ['down', 1, False, True] and r['up'][0] == 'flee' and r['up'][1] < 0.1, r)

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
    g.ev("() => { const G = kseft.game, p = G.player; G.peds.list.length = 0; p.place(236, 244); G.snapCamera(); G.arms.select('pistol'); window.V = T.victim(6, 0); const q = G.peds.make(p.x, p.z + 12, false, 'f'); q.state = 'idle'; q.timer = 60; G.focus.clear(); G.focus.ped = V; T.tick(3); kseft.panels.update(); }")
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

    # who is dead or out cold rings nobody up
    r = g.ev("""() => { const G = kseft.game, p = G.player, max = G.peds.max; G.wanted.clear(); G.focus.reset(); G.peds.list = []; G.peds.max = 0; p.place(236, 244); G.snapCamera();
      G.vehicles = G.vehicles.filter((v) => Math.hypot(v.x - p.x, v.z - p.z) > 70); G.arms.select('pistol');
      const lies = T.victim(3, 3); G.peds.knock(lies, 0, 1); lies.timer = 60; const q = G.peds.make(p.x + 6, p.z, false, 'm'); q.state = 'idle'; q.timer = 60; q.hp = 1; G.focus.ped = q;
      G.arms.cooldown = 0; G.arms.fire(); T.tick(30); const alone = [q.state, lies.state, G.wanted.stars];
      const w = G.peds.make(p.x, p.z + 12, false, 'f'); w.state = 'idle'; w.timer = 60; G.wanted.crime(30, q.x, q.z); const seen = G.wanted.stars; G.peds.max = max; G.wanted.clear(); return [alone, seen]; }""")
    check("a murder that only the dead and the knocked out saw brings no star", r[0] == ['dead', 'down', 0], r)
    check("with somebody on his feet nearby it does", r[1] == 1, r)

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

    # the pause button under the right thumb while the left one stays on the stick (the browser makes no click of that)
    cdp = g.pg.context.new_cdp_session(g.pg)
    def touch(kind, *fingers):
        """every finger that is down, and for touchEnd the one that goes up"""
        cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'id': i, 'x': x, 'y': y} for i, x, y in fingers]})
    def state():
        g.pg.wait_for_timeout(400)
        return g.ev("() => kseft.state")
    at = g.ev("() => { const r = document.getElementById('pause').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }")
    touch('touchStart', (1, 130, 310))
    touch('touchMove', (1, 175, 310))
    touch('touchStart', (1, 175, 310), (2, *at))
    touch('touchEnd', (2, *at))
    r = [state()]
    touch('touchEnd', (1, 175, 310))
    r.append(state())
    check("PAUZA works while the other thumb holds the stick, and stays", r == ['pause', 'pause'], r)
    # and back into the game by the second finger, the first one never leaving the stick
    back = g.ev("() => { const r = document.getElementById('resume').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }")
    g.pg.tap('#resume')
    g.ev("() => { const G = kseft.game; G.player.place(236, 244, 0); T.tick(1); }")
    touch('touchStart', (1, 130, 310))
    touch('touchMove', (1, 175, 310))
    touch('touchStart', (1, 175, 310), (2, *at))
    touch('touchEnd', (2, *at))
    r = [state()]
    touch('touchStart', (1, 175, 310), (2, *back))
    touch('touchEnd', (2, *back))
    r.append(state())
    walked = g.ev("() => { const p = kseft.game.player, x = p.x; T.tick(20); return p.x - x; }")
    touch('touchEnd', (1, 175, 310))
    check("ZPĚT DO HRY works while the other thumb holds the stick, and he walks on", r == ['pause', 'play'] and walked > 0.3, [r, walked])
    g.pg.touchscreen.tap(*at)
    g.pg.tap('#resume')
    r = [state()]
    g.pg.touchscreen.tap(*at)
    r.append(state())
    g.pg.tap('#resume')
    g.pg.mouse.click(*at)
    r.append(state())
    g.pg.tap('#resume')
    for key in ('p', 'p', 'Escape', 'Escape'):
        g.pg.keyboard.press(key)
        r.append(state())
    check("one finger, the mouse, P and Escape pause as before", r == ['play', 'pause', 'pause', 'pause', 'play', 'pause', 'play'], r)

    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])
    failed = [n for n, ok in checks if not ok]
    print('FAILED:' if failed else 'all passed', failed if failed else len(checks))

run(t)
