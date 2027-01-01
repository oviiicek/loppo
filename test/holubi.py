"""the pigeons: where a flock sits, who may walk through it and who sends it up, how soon it is down again, feathers, what falls from above, night, a new game; nothing is drawn elsewhere in town"""
from h import run

SETUP = """() => {
  const k = window.kseft, G = k.game, P = G.pigeons, p = G.player, c = G.city;
  // the simulation runs far faster than sound: nobody waits for a recording
  G.voices.say = () => null; G.voices.speaking = () => false;
  window.HEARD = []; window.TOLD = [];
  for (const name of ['flutter', 'coo', 'poof']) { const real = G.audio[name].bind(G.audio); G.audio[name] = (d, dur) => { HEARD.push(dur ? 'flap' : name); real(d, dur); }; }
  const message = G.message.bind(G);
  G.message = (text, kind) => { TOLD.push(text); message(text, kind); };
  window.T = {
    tick(n = 1) { for (let i = 0; i < n; i++) { k.input.inCar = !!p.vehicle; k.input.poll(1 / 60); G.update(1 / 60); } },
    /** a new game at noon with him by one of their places and nobody else about: 0 and 1 are on the square, 2 is the church, 3 the station, 4 the park. At the station there is the most room, and nobody builds anything there */
    fresh(n = 3, hour = 12, dx = 14, dz = 4) {
      delete k.input.poll; k.play(false); G.traffic.update = () => {}; G.vehicles = []; G.peds.list = []; G.peds.max = 0; G.peds.corners = []; G.peds.spots = [{ x: -999, z: -999, back: 1e9 }];
      const h = P.haunts[n]; T.go(h.x + dx, h.z + dz, hour); HEARD.length = TOLD.length = 0; return P.flocks.find((f) => f.home === h);
    },
    go(x, z, hour) { G.dialog = G.over = null; if (hour !== undefined) G.clock = hour * 60; p.place(x, z); G.snapCamera(); T.look(); T.tick(31); },
    /** he has walked there, he was not put there by a tow truck or a hospital: then the birds would be others */
    put(x, z, a) { p.place(x, z, a); P.was = { x, z }; G.snapCamera(); },
    /** somebody is always building something on the square: a way right through the middle of them (or so far past the last one) with nothing on it, as [x, z, angle] of where it begins */
    lane(f, back, on, { past = 0, r = 1.6, ways = 48 } = {}) {
      for (let i = 0; i < ways; i++) { const a = ((i * 29) % ways) / ways * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a), out = past && past + Math.max(...f.birds.map((b) => (b.z - f.z) * ux - (b.x - f.x) * uz)), x = f.x - uz * out, z = f.z + ux * out;
        if (c.col.clear(x - ux * back, z - uz * back, x + ux * on, z + uz * on, r)) return [x - ux * back, z - uz * back, a]; } return null; },
    /** straight on at so many metres a second, whatever he does with the pedals */
    drive(v, a, s) { v.vx = Math.cos(a) * s; v.vz = Math.sin(a) * s; v.a = a; v.w = 0; },
    /** what is on the display is known only once something has been drawn */
    look() { k.renderer.updateCamera(G.frame()); },
    /** the joystick and the run button held for so many steps, `each` looks on */
    push(x, z, run, n, each = () => {}) { k.input.poll = () => Object.assign(k.input, { moveX: x, moveZ: z, run }); for (let i = 0; i < n; i++) { T.tick(1); if (each(i)) break; } delete k.input.poll; },
    /** it sits on the ground, and that is neither a road nor water nor inside of anything */
    sits(b) { return !b.wings && b.y < 0.15 && [0, 2, 3, 6, 7].includes(c.surf[Math.floor(b.z) * 800 + Math.floor(b.x)]) && !c.col.solid(b.x, b.z, 0.25); },
    up(f) { return f.birds.filter((b) => b.wings && b.y > 0.3).length / f.birds.length; },
    /** the seconds until all of it sits again */
    down(f, most = 15) { for (let i = 0; i < most * 60; i++) { if (!f.air && f.birds.every(T.sits)) return +(i / 60).toFixed(1); T.tick(1); } return null; },
    near(f) { return Math.min(...f.birds.map((b) => Math.hypot(b.x - p.x, b.z - p.z))); },
    drawn() { G.frame(); return Object.values(G.inst.pigeon).reduce((n, it) => n + it.n, 0); },
    birds() { return P.flocks.reduce((n, f) => n + f.birds.length, 0); },
    /** everything that could be held against him, or count for anything */
    account() { return JSON.stringify([G.stats.knocked, G.stats.killed, G.stats.wrecked, G.stats.fines, G.wanted.heat, G.wanted.stars, p.money, p.health]); },
  };
}"""

failed = []


def check(name, ok, extra=''):
    if not ok:
        failed.append(name)
    print(('ok   ' if ok else 'FAIL ') + name, extra)


# what sends a flock up: f sits there, and this goes on until it is in the air (or for eight seconds)
SCARES = {
    'his car': "const way = T.lane(f, 20, 3); G.enterNow(G.spawnVehicle('kuna', ...way)); k.input.poll = () => { k.input.gas = 1; };",
    "a stranger's car": "const way = T.lane(f, 20, 3), v = G.spawnVehicle('jezevec', ...way); v.driver = 'ai'; each = () => T.drive(v, way[2], 12);",
    'a shot from 25 metres': "G.arms.give('pistol'); T.put(f.x + 25, f.z, 0); k.input.poll = () => { k.input.shoot = true; };",
    'a shot of the police': "T.put(f.x + 25, f.z); G.copShot(f.x + 15, f.z, 3);",
    'the horn': "G.enterNow(G.spawnVehicle('kuna', f.x + 15, f.z, 0)); k.input.pressed.add('horn');",
    'what comes after a kebab': "T.put(f.x + 9, f.z); G.gas.charges = 1; k.input.pressed.add('fart');",
    'a car blowing up': "T.put(f.x + 30, f.z); const v = G.spawnVehicle('kuna', f.x - 35, f.z, 0); G.explode(v);",
    'a shovel swung at them': "G.arms.give('shovel'); T.put(f.birds[0].x + 1.5, f.birds[0].z, Math.PI); k.input.poll = () => { k.input.shoot = true; };",
}


def t(g):
    g.pg.tap("#new")
    g.step(0.5)
    g.ev(SETUP)

    # ---- where they sit ----
    r = g.ev("""() => { T.fresh(0); const P = kseft.game.pigeons, gaps = P.flocks.flatMap((f) => f.birds.map((b) => Math.min(...f.birds.filter((o) => o !== b).map((o) => Math.hypot(o.x - b.x, o.z - b.z)))));
      return [P.flocks.map((f) => f.birds.length), P.flocks.every((f) => f.birds.every(T.sits)), +Math.min(...gaps).toFixed(2), T.drawn() === T.birds()]; }""")
    check("two flocks on the square, ten to sixteen each, every bird on open ground and none on another", len(r[0]) == 2 and all(10 <= n <= 16 for n in r[0]) and r[1] and r[2] > 0.3 and r[3], r)
    r = g.ev("""() => { const P = kseft.game.pigeons, out = []; for (let n = 0; n < P.haunts.length; n++) { const f = T.fresh(n); let bad = 0; for (let i = 0; i < 40; i++) { T.tick(30); bad += f ? f.birds.filter((b) => !T.sits(b)).length : 99; } out.push(bad); } return out; }""")
    check("so it is at the church, at the station and in the park, and twenty seconds of pottering about do not change that", r == [0] * 5, r)
    r = g.ev("""() => { const f = T.fresh(3, 12, -7, -7), at = f.birds.map((b) => [b.x, b.z]), seen = [0, 0]; for (let i = 0; i < 600; i++) { T.tick(1); for (const b of f.birds) { if (b.tip < -0.5) seen[0]++; if (b.to !== b && b.pecks <= 0) seen[1]++; } }
      return [f.birds.filter((b, i) => Math.hypot(b.x - at[i][0], b.z - at[i][1]) > 0.4).length / f.birds.length, seen.map((n) => +(n / 600 / f.birds.length).toFixed(2)), HEARD.filter((h) => h === 'coo').length, !!f.air]; }""")
    check("they walk about, peck and mutter to themselves when he stands by", r[0] > 0.6 and all(0.05 < n < 0.6 for n in r[1]) and 1 <= r[2] <= 6 and not r[3], r)

    # ---- who may walk through ----
    for what, stick in (('strolling', 0.5), ('walking', 1)):
        r = g.ev("""(s) => { const p = kseft.game.player, f = T.fresh(), [x, z, a] = T.lane(f, 9, 9, { r: 0.6 }); T.put(x, z, a); let air = false, near = 9, high = 0;
          T.push(Math.cos(a) * s, Math.sin(a) * s, false, s < 1 ? 400 : 180, () => { air ||= !!f.air; near = Math.min(near, T.near(f)); high = Math.max(high, ...f.birds.map((b) => b.y)); });
          return [+Math.hypot(p.x - x, p.z - z).toFixed(1), air, +near.toFixed(2), +high.toFixed(2), f.birds.every(T.sits), HEARD.includes('flutter')]; }""", stick)
        check(f"{what} right through them: they step out of his way and stay on the ground", r[0] > 15 and not r[1] and r[2] > 0.35 and r[3] < 1.1 and r[4] and not r[5], r)
    r = g.ev("""() => { const G = kseft.game, f = T.fresh(); let air = false;
      for (let i = 0; i < 6; i++) { const q = G.peds.make(f.x - 9 + i, f.z - 3 + i, false, 'm'); q.walk = { pts: [[f.x + 10, f.z - 3 + i], [f.x - 10, f.z + 3 - i]] }; q.idx = 0; q.dir = 1; }
      for (let i = 0; i < 60 * 25; i++) { T.tick(1); air ||= !!f.air; } return [G.peds.list.length, air, f.birds.every(T.sits)]; }""")
    check("people of the town walk through them for half a minute and nobody minds", r == [6, False, True], r)
    r = g.ev("""() => { const G = kseft.game, f = T.fresh(), way = T.lane(f, 16, 16, { past: 5 }), v = G.spawnVehicle('jezevec', ...way); let air = false; v.driver = 'ai'; for (let i = 0; i < 155; i++) { T.drive(v, way[2], 12); T.tick(1); air ||= !!f.air; } return [air, Math.hypot(v.x - way[0], v.z - way[1]) > 28]; }""")
    check("nor a car that passes five metres off", r == [False, True], r)

    # ---- running into them, with real keys ----
    key = 'dsaw'[g.ev("() => { const f = window.F = T.fresh(), way = T.lane(f, 13, 4, { r: 0.6, ways: 4 }); T.put(...way); window.WAS = { x: f.x, z: f.z }; window.LEFT = []; return Math.round(way[2] / Math.PI * 2); }")]
    g.pg.keyboard.down(key)
    g.pg.keyboard.down('Shift')
    r = g.ev("""() => { let n = 0; while (!F.air && n++ < 180) T.tick(1); const near = T.near(F), p = kseft.game.player; window.FAR = new Map(F.birds.map((b) => [b, Math.hypot(b.x - p.x, b.z - p.z)]));
      for (let i = 0; i < 60; i++) { T.tick(1); for (const b of F.birds) if (b.wings && !LEFT.includes(b)) LEFT.push(b); } return [+(n / 60).toFixed(1), +near.toFixed(1), +T.up(F).toFixed(2), HEARD.filter((h) => h === 'flutter').length]; }""")
    check("he runs at them: up they go four metres ahead of him, within a second nearly all of them, and it claps once", 0.5 < r[0] < 2 and 3.5 < r[1] < 4.5 and r[2] > 0.85 and r[3] == 1, r)
    r = g.ev("() => { const mean = (l) => l.reduce((s, b) => s + FAR.get(b), 0) / l.length; const half = LEFT.length >> 1; return [+mean(LEFT.slice(0, half)).toFixed(1), +mean(LEFT.slice(-half)).toFixed(1)]; }")
    check("the nearest first, the others after them", r[0] < r[1] - 0.3, r)
    g.pg.keyboard.up(key)
    g.pg.keyboard.up('Shift')
    r = g.ev("""() => { let high = 0; const turn = new Set(); for (let i = 0; i < 90; i++) { T.tick(1); high = Math.max(high, ...F.birds.map((b) => b.y)); for (const b of F.birds) turn.add(Math.round(b.a)); } const s = T.down(F);
      return [s && s + 2.5, +high.toFixed(1), turn.size, +Math.hypot(F.x - WAS.x, F.z - WAS.z).toFixed(1), F.birds.every(T.sits)]; }""")
    check("they wheel over the roofs and within ten seconds all of them sit on open ground some way off", r[0] is not None and r[0] < 10 and 4 < r[1] < 9 and r[2] >= 3 and r[3] > 4 and r[4], r)
    r = g.ev("""() => { const P = kseft.game.pigeons, out = []; for (let n = 0; n < P.haunts.length; n++) { const f = T.fresh(n); let bad = 0, longest = 0;
        for (let i = 0; i < 25; i++) { const a = i * 2.4, x = f.x + Math.cos(a) * 7, z = f.z + Math.sin(a) * 7; T.put(x, z); P.scare(x, z); T.tick(30); const s = T.down(f); if (s === null || s > 9.5) bad++; longest = Math.max(longest, s ?? 99); }
        out.push([bad, +(longest + 0.5).toFixed(1)]); } return out; }""")
    check("a hundred and twenty-five times in five places, from every side", all(x[0] == 0 for x in r), r)
    r = g.ev("""() => { const p = kseft.game.player, f = T.fresh(); kseft.game.pigeons.scare(f.x, f.z + 6); T.tick(60 * 3.4); const was = { ...f.air.to }, spot = f.birds[0].to; T.put(spot.x + 0.5, spot.z); T.tick(5); const now = f.air.to, far = Math.hypot(now.x - p.x, now.z - p.z); return [Math.hypot(now.x - was.x, now.z - was.z) > 1, far > 9, T.down(f) !== null]; }""")
    check("somebody stands where they meant to come down: they look for another place", r == [True, True, True], r)

    # ---- everything else that frightens them ----
    for what, js in SCARES.items():
        r = g.ev("""(js) => { const k = kseft, G = k.game, p = G.player, f = T.fresh(); let each = () => {}, n = 0; eval(js); while (!f.air && n++ < 480) { each(); T.tick(1); }
          delete k.input.poll; k.input.shoot = false; let up = 0; for (let i = 0; i < 60; i++) { each(); T.tick(1); up = Math.max(up, T.up(f)); } return [+(n / 60).toFixed(1), +up.toFixed(2), HEARD.filter((h) => h === 'flutter').length]; }""", js)
        check(f"{what} sends them up", r[0] < 8 and r[1] > 0.85 and r[2] >= 1, r)
    r = g.ev("""() => { const G = kseft.game, P = G.pigeons; T.fresh(2); T.put(300, 335); const at = [...Array(10)].map((_, i) => ({ x: 290 + i, z: 309.4 })), f = { x: 295, z: 309.4, home: P.haunts[2], air: null, vx: 0, vz: 0, birds: at.map((q) => P.hatch(q)) }; P.flocks = [f]; P.census = () => {};
      const t = G.rail.trams[0]; t.s = G.rail.nearestS(262, 320); t.wait = 0; t.speed = 9; t.lastStop = 0; let n = 0, near = 99; while (!f.air && n++ < 600) { T.tick(1); near = Math.min(...G.rail.cars.map((c) => Math.hypot(c.x - f.x, c.z - f.z))); } delete P.census; return [n, +near.toFixed(1)]; }""")
    check("a tram does as well, when they sit by the track", 10 < r[0] < 600 and r[1] < 18, r)
    r = g.ev("""() => { const G = kseft.game, p = G.player, out = []; for (const d of [44, 60]) { const f = T.fresh(); G.arms.give('pistol'); T.put(f.x, f.z - d); G.arms.fire(); T.tick(5); out.push(!!f.air); } return out; }""")
    check("a shot is heard for 45 metres and no further", r == [True, False], r)

    # ---- under the wheels ----
    r = g.ev("""() => { const G = kseft.game, P = G.pigeons; for (let i = 0; i < 20; i++) { const f = T.fresh(), n = f.birds.length, was = T.account(); G.arrest = G.die = () => {}; const dots = G.fx.list.length, way = T.lane(f, 20, 9), v = G.spawnVehicle('kuna', ...way); G.enterNow(v); let most = 0;
        for (let k = 0; k < 78; k++) { T.drive(v, way[2], 22); T.tick(1); most = Math.max(most, G.fx.list.length); }
        if (f.birds.length === n) continue; T.drive(v, way[2], 0); delete G.arrest; delete G.die; return [n - f.birds.length, T.account() === was, most - dots > 25, HEARD.includes('poof'), P.flocks.includes(f)]; } return null; }""")
    check("a fast car gets one or a few: a cloud of feathers, no star, nothing on his account", r and 1 <= r[0] <= 9 and r[1:] == [True] * 4, r)
    r = g.ev("""() => { const G = kseft.game; let hit = 0; for (let i = 0; i < 12; i++) { const f = T.fresh(), n = f.birds.length, way = T.lane(f, 13, 9), v = G.spawnVehicle('kuna', ...way); G.enterNow(v); for (let k = 0; k < 60 * 9; k++) { T.drive(v, way[2], 2.5); T.tick(1); } hit += n - f.birds.length; } return hit; }""")
    check("whoever creeps through them gets nobody", r == 0, r)

    # ---- from above ----
    r = g.ev("""() => { const G = kseft.game, P = G.pigeons, p = G.player, f = T.fresh(), was = T.account(), out = []; for (const d of [0, 2]) { TOLD.length = 0; const marks = kseft.renderer.decalUsed; P.plop({ ...f.birds[0], x: p.x + 1, y: 5.5, z: p.z }, p.x + d, p.z); T.tick(40); const early = TOLD.length; T.tick(30); out.push([early, TOLD.length, kseft.renderer.decalUsed - marks]); } return [out, T.account() === was]; }""")
    check("what one of them drops leaves a mark, and if it lands on him a word about it; it does him no harm", r == [[[0, 1, 1], [0, 0, 1]], True], r)
    r = g.ev("""() => { const G = kseft.game, P = G.pigeons, p = G.player, f = T.fresh(); let drops = 0, flights = 0, hits = 0; const said = new Set(); const plop = P.plop.bind(P); P.plop = (...a) => { drops++; plop(...a); };
      for (let i = 0; i < 70; i++) { const a = i * 2.4; T.put(f.x + Math.cos(a) * 6, f.z + Math.sin(a) * 6); G.time += 30; TOLD.length = 0; P.scare(p.x, p.z); flights += P.flocks.filter((q) => q.air).length; T.tick(40); T.down(f); for (const s of TOLD) if (/holub|shora|štěstí|znamení/i.test(s)) { said.add(s); hits++; } } delete P.plop; return [flights, drops, hits, [...said]]; }""")
    check("that happens now and then, not every time, and he gets his share of it", 0.15 < r[1] / r[0] < 0.95 and 0.05 < r[2] / r[0] < 0.6 and 3 <= len(r[3]) <= 7, r)

    # ---- night, a new game, elsewhere ----
    r = g.ev("""() => { const P = kseft.game.pigeons; T.fresh(0, 20.98); const before = P.flocks.length; T.look(); T.tick(60 * 3); const leaving = P.flocks.map((q) => q.air && q.air.away); T.tick(60 * 9); const gone = [P.flocks.length, T.drawn()];
      const at = []; for (const h of [22, 0, 4.9, 5.1, 12]) { T.fresh(0, h); at.push(P.flocks.length); } return [before, leaving, gone, at]; }""")
    check("at nine they fly off to bed before his eyes, until five there is not one, then they are back", r[0] == 2 and r[1] and all(r[1]) and r[2:] == [[0, 0], [0, 0, 0, 2, 2]], r)
    r = g.ev("""() => { const k = kseft, G = k.game, P = G.pigeons, f = T.fresh(); P.scare(f.x, f.z + 5); T.tick(100); P.plop(f.birds[0], f.x, f.z); const mid = [!!f.air, P.drops.length]; k.play(false); const now = [P.flocks.length, P.drops.length]; T.tick(40); now.push(P.flocks.length, T.drawn());
      k.play(true); T.tick(2); return [mid, now, P.flocks.length, P.flocks.every((q) => !q.air && q.birds.every(T.sits))]; }""")
    check("a new game begins without them, and a saved one on the square with two flocks at rest", r[0][0] and r[0][1] >= 1 and r[1] == [0, 0, 0, 0] and r[2:] == [2, True], r)
    r = g.ev("""() => { const G = kseft.game, P = G.pigeons, f = T.fresh(); P.scare(f.x, f.z + 5); T.tick(30); G.die(); for (let i = 0; i < 1200 && G.over; i++) T.tick(1); T.look(); T.tick(60); const out = [P.flocks.length, T.drawn()]; T.go(370, 376); return [...out, P.flocks.length, P.flocks.every((q) => q.birds.every(T.sits))]; }""")
    check("outside the hospital there are none, and back on the square they sit as ever", r == [0, 0, 2, True], r)
    r = g.ev("""() => { const P = kseft.game.pigeons, out = []; T.fresh(0); for (const [x, z] of [[60, 600], [614, 604], [506, 50], [236, 244], [770, 380]]) { T.go(x, z); T.look(); T.tick(60); out.push(P.flocks.length + T.drawn()); } return out; }""")
    check("elsewhere in town nothing of it is drawn", r == [0] * 5, r)
    r = g.ev("""() => { const G = kseft.game, P = G.pigeons, f = T.fresh(); P.scare(f.x, f.z + 5); T.tick(50); const state = () => JSON.stringify([P.drops, P.timer, P.flocks.map((q) => [q.x, q.z, q.air?.t, q.birds.map((b) => [b.x, b.y, b.z, b.a, b.tip, b.beat, b.wait, b.wings])])]); const was = state(); G.frame(); G.frame(); return was === state(); }""")
    check("drawing them changes nothing", r is True)
    r = g.ev("""() => { const k = kseft, G = k.game; T.fresh(); G.save(); return Object.keys(JSON.parse(localStorage.getItem('kseft.save'))).join(' '); }""")
    check("and nothing about them is saved", r == 'money done gnomes stats arms armor moles', r)

    # ---- what it costs ----
    r = g.ev("""() => { const k = kseft, G = k.game, P = G.pigeons, gl = k.renderer.gl, out = []; T.fresh(0); T.put(368, 381); T.tick(5);
      const cost = () => { const n = [0, 0], one = gl.drawArrays, many = gl.drawArraysInstanced; gl.drawArrays = (m, from, count) => { n[0]++; n[1] += count; one.call(gl, m, from, count); }; gl.drawArraysInstanced = (m, from, count, times) => { n[0]++; n[1] += count * times; many.call(gl, m, from, count, times); };
        k.renderer.render(G.frame()); delete gl.drawArrays; delete gl.drawArraysInstanced; return n; };
      for (const air of [false, true]) { if (air) { P.scare(368, 396, 99); T.tick(70); } G.span = 50; const all = cost(), seen = Object.values(G.inst.pigeon).map((it) => it.seen), flocks = P.flocks; P.flocks = []; const without = cost(); P.flocks = flocks; out.push([all[0] - without[0], all[1] - without[1], seen]); } return out; }""")
    check("both flocks of the square in view, on the ground and in the air: at most six calls more and 14 thousand vertices, the shadows as well", all(0 < x[0] <= 6 and 0 < x[1] <= 14000 and sum(x[2]) >= 10 for x in r), r)
    r = g.ev("""() => { const a = kseft.audio, ctx = a.context, count = (fn) => { let n = 0; const names = ['createGain', 'createOscillator', 'createBiquadFilter', 'createBufferSource'];
        for (const f of names) ctx[f] = (...x) => { n++; return AudioContext.prototype[f].apply(ctx, x); }; a.last = {}; for (let i = 0; i < 16; i++) fn(); for (const f of names) delete ctx[f]; return n; };
      return [count(() => a.flutter(5)), count(() => a.flutter(5, 0.3)), count(() => a.coo(5)), count(() => a.flutter(80)), count(() => a.coo(20))]; }""")
    check("sixteen pairs of wings make one sound out of a few nodes, and far off none", 0 < r[0] <= 4 and 0 < r[1] <= 4 and 0 < r[2] <= 14 and r[3:] == [0, 0], r)

    # ---- behind the menu ----
    r = g.ev("""() => { const G = kseft.game, P = G.pigeons; T.fresh(0); TOLD.length = 0; G.attractStart(); let most = 0, air = 0; for (let i = 0; i < 60 * 150; i++) { if (i % 20 === 0) T.look(); G.attract(1 / 60); most = Math.max(most, P.flocks.length); if (P.flocks.some((f) => f.birds.some((b) => !b.wings && !T.sits(b)))) air++; } return [most, air, TOLD.length, T.drawn() <= T.birds()]; }""")
    check("they are there behind the menu too, and nothing breaks", r == [2, 0, 0, True], r)
    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])


run(t)
print('FAILED:' if failed else 'all passed', failed or '')
