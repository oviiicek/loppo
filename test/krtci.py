"""the mole patch: a round against the clock, helmets, the neighbour, gas, shots and bangs, the police about, a round cut short, what is paid once and what is saved, words that do not hide the holes"""
import json
from h import run

SETUP = """() => {
  const k = window.kseft, G = k.game, p = G.player, M = G.moles;
  // the simulation runs far faster than sound: nobody waits for a recording
  G.voices.say = () => null; G.voices.speaking = () => false;
  window.SAID = [];
  const bark = G.bark.bind(G);
  G.bark = (v, text, follow, o) => { const r = bark(v, text, follow, o); if (r !== false) SAID.push([v, text]); return r; };
  window.TOLD = [];
  const message = G.message.bind(G);
  G.message = (text, kind) => { TOLD.push(text); message(text, kind); };
  window.T = {
    tick(n = 1) { for (let i = 0; i < n; i++) { k.input.inCar = !!p.vehicle; k.input.poll(1 / 60); G.update(1 / 60); } },
    /** a quiet afternoon: he stands by a hole, knows what to do and nobody else is about. A new game, or the saved one */
    fresh(saved = false, hole = 4, told = true) {
      k.play(saved); G.traffic.update = () => {}; G.vehicles = []; G.peds.list = []; G.peds.max = 0; G.peds.corners = []; G.peds.spots = [{ x: -999, z: -999, back: 1e9 }];
      G.missions.done = new Set(['nakup', 'pivo', 'pohreb', 'rys', 'barva', 'clona', 'zavod', 'kseft']);
      G.dialog = G.banner = null; G.toasts = []; G.fx.bubbles = []; SAID.length = TOLD.length = 0; M.told = told; p.place(M.holes[hole].x, M.holes[hole].z + 1.5); G.snapCamera(); T.only([]); T.tick(2);
    },
    /** nobody looks out but these, and they stay */
    only(list, stay = 30) { for (const q of M.holes) { q.stay = q.h = q.sick = 0; q.wait = 1e9; } M.next = 1e9; for (const [i, who] of list) M.pop(M.holes[i], stay, who); },
    /** they come and go as they like again */
    free() { for (const q of M.holes) q.wait = 0; M.next = 0; },
    /** the fire button (its keyboard twin) pressed once */
    hit() { dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' })); T.tick(1); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyX' })); T.tick(29); },
    /** the beginning of a round: so many moles one after another, then nobody */
    some(n) {
      T.only([[4, n ? 'mole' : 'miner']]); T.tick(12); T.hit();
      while (M.score < n) { T.only([[4, 'mole']]); T.tick(12); T.hit(); }
      T.only([]);
    },
    /** what it has come to */
    sum() { return { score: M.score, banner: G.banner && [G.banner.title, G.banner.sub], toasts: G.toasts.map((t) => t.text), best: M.best, got: M.got }; },
    /** a whole round */
    round(n) { T.some(n); for (let i = 0; i < 60 * 60 && M.left > 0; i++) T.tick(1); return T.sum(); },
    /** what a frame costs him in a car at that place and at full speed: calls and vertices, the shadows as well */
    cost(x, z) {
      k.play(false); G.dialog = null; p.place(x, z); G.snapCamera(); G.enterNow(G.spawnVehicle('kuna', x, z, Math.PI / 2)); T.tick(20); G.span = 50;
      const R = k.renderer, gl = R.gl, n = [0, 0], one = gl.drawArrays, many = gl.drawArraysInstanced, shared = gl.drawElementsInstanced;
      gl.drawArrays = (m, from, count) => { n[0]++; n[1] += count; one.call(gl, m, from, count); };
      gl.drawArraysInstanced = (m, from, count, times) => { n[0]++; n[1] += count * times; many.call(gl, m, from, count, times); };
      // (people: every corner of theirs is worked out once, see kresleni.py)
      gl.drawElementsInstanced = (m, count, type, from, times) => { const it = R.instanced.find((q) => q.skin && [q.skin.picture, q.skin.shadow].some((s) => s.from * 2 === from && s.until[q.top] === count)); n[0]++; n[1] += it.skin[from ? 'shadow' : 'picture'].corners[it.top] * times; shared.call(gl, m, count, type, from, times); };
      R.render(G.frame()); delete gl.drawArrays; delete gl.drawArraysInstanced; delete gl.drawElementsInstanced; return n;
    },
    /** what the save says about it */
    saved() { const s = JSON.parse(localStorage.getItem('kseft.save') ?? '{}'); return [s.moles?.best, s.moles?.got, s.arms?.have.map((h) => h[0])]; },
    /** the break after it, writing down when which notice comes up and whether the headline is still there. The radio has a word of its own */
    pause(seconds, radio = false) { const out = [], seen = new Set(); G.weatherTimer = 999;
      for (let i = 0; i < seconds * 60; i++) { T.tick(1); for (const text of radio ? (G.ticker ? [G.ticker.text] : []) : G.toasts.map((t) => t.text)) if (!seen.has(text)) { seen.add(text); out.push([+(i / 60).toFixed(1), text, !!G.banner]); } } return out; },
    out() { return M.holes.filter((q) => q.stay > 0).length; },
    /** somebody looks out again within six seconds (there may be nobody for a moment, between one and the next) */
    back() { for (let i = 0; i < 360; i++) { T.tick(1); if (T.out()) return true; } return false; },
    caption() { k.hud.update(0.1); const el = document.getElementById('objective'); return el.hidden ? '' : document.getElementById('obj-text').textContent + document.getElementById('obj-dist').textContent; },
    toasts() { return G.toasts.map((t) => t.text); },
    /** two seconds of what the player sees: everything he can read, and every hole that was under something or off the display for longer than a blink, once the camera has settled */
    look() {
      const read = new Set(), hidden = new Map();
      for (let i = 0; i < 120; i++) {
        T.tick(1); k.renderer.updateCamera(G.frame()); k.hud.update(1 / 60);
        const boxes = [...document.querySelectorAll('.bubble:not(.money):not(.bad), .toast, #objective, #weapons, #stats, #radar, #pause')].map((e) => [e.id || e.textContent, e.getBoundingClientRect(), !e.id]).filter(([, r]) => r.height);
        for (const [what, , words] of boxes) if (words) read.add(what);
        if (i > 30) M.holes.forEach((q, n) => { const s = k.renderer.toScreen(q.x, 0.9, q.z);
          for (const [what, r] of [...boxes, ['the edge', { left: -1e9, right: s.x > 0 && s.x < innerWidth && s.y > 0 && s.y < innerHeight ? -1e9 : 1e9, top: -1e9, bottom: 1e9 }]]) if (s.x > r.left && s.x < r.right && s.y > r.top && s.y < r.bottom) hidden.set(n + ' ' + what, (hidden.get(n + ' ' + what) ?? 0) + 1); });
      }
      return [[...read], [...hidden].filter(([, n]) => n > 6)];
    },
  };
}"""

failed = []


def check(name, ok, extra=''):
    if not ok:
        failed.append(name)
    print(('ok   ' if ok else 'FAIL ') + name, extra)


def no_errors(g):
    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])


def finger(g, down, sel='#btn-shoot'):
    """a real finger on the glass, there until it is lifted"""
    if down:
        r = g.ev("(sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }", sel)
        g.cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': r[0], 'y': r[1]}]})
    else:
        g.cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})


def start(g):
    g.cdp = g.pg.context.new_cdp_session(g.pg)
    g.pg.tap("#new")
    g.step(0.5)
    g.ev(SETUP)


def t(g):
    start(g)
    # ---- the place ----
    r = g.ev("""() => { const G = kseft.game, c = G.city, h = c.moles.holes, k = c.places.krtci;
      return [h.length, h.filter((q) => c.col.solid(q.x, q.z, 1.2)).length, c.col.solid(k.x, k.z, 1.5), !!c.places.kebab6, G.goods.list.filter((s) => s.id === 'kebab').length]; }""")
    check("nine holes on open ground, a place to stop the car and a seventh kebab", r == [9, 0, False, True, 7], r)
    r = g.ev("""() => { T.fresh(); const G = kseft.game, p = G.player, at = G.city.places.krtci; p.place(at.x, at.z); const go = (code, n) => { dispatchEvent(new KeyboardEvent('keydown', { code })); T.tick(n); dispatchEvent(new KeyboardEvent('keyup', { code })); };
      go('KeyW', 80); go('KeyA', 65); return [+p.x.toFixed(1), +p.z.toFixed(1)]; }""")
    check("from the road one walks right in among them", abs(r[0] - 53) < 3 and 598 < r[1] < 604, r)
    r = g.ev("""() => { T.fresh(); const G = kseft.game, p = G.player, out = []; T.free(); for (const z of [648, 644]) { p.place(53, z); let n = 0; for (let i = 0; i < 60 * 12; i++) { T.tick(1); n = Math.max(n, T.out()); } out.push(n); } return out; }""")
    check("they look out as soon as he is within 45 metres, two at a time", r == [0, 2], r)

    # ---- the round, begun by a finger on the button ----
    r = g.ev("() => { T.fresh(false, 4, false); const m = kseft.game.moles; m.pop(m.holes[4], 30); T.tick(20); kseft.panels.update(); kseft.hud.update(0.1); return [T.toasts(), T.caption(), kseft.game.player.money]; }")
    check("by the first hole he is told what to do", r == [['Mlať krtky po hlavě! Červenou helmu ne.'], '', 0], r)
    finger(g, True)
    g.step(0.1)
    finger(g, False)
    r = g.ev("() => { const G = kseft.game; return [T.caption(), G.player.money, G.missions.objective, SAID.map((s) => s[0])]; }")
    check("the first blow starts it: one mole, twenty crowns, 45 seconds", r == ['Krtci: 1 · 45 s', 20, '', ['tonda']], r)
    r = g.ev("""() => { const M = kseft.game.moles; T.free(); let last = M.left, most = [0, 0]; const born = new Map(), stays = [];
      while (M.left > 0.1) { T.tick(1); const n = T.out(), rush = M.left < 18 ? 1 : 0; most[rush] = Math.max(most[rush], n);
        for (const q of M.holes) { if (q.stay > 0 && !born.has(q)) born.set(q, M.left); if (q.stay <= 0 && born.has(q)) { stays.push([born.get(q), born.get(q) - M.left]); born.delete(q); } } }
      const avg = (l) => l.reduce((a, b) => a + b[1], 0) / l.length; return [most, +avg(stays.filter((s) => s[0] > 38)).toFixed(2), +avg(stays.filter((s) => s[0] < 7 && s[0] > 1.5)).toFixed(2)]; }""")
    check("never more than two at once and three in the rush; up for a second and a half, at the end for less than one", r[0][0] == 2 and r[0][1] in (2, 3) and 1.35 < r[1] < 1.55 and 0.85 < r[2] < 1.05, r)

    # ---- who is who ----
    r = g.ev("""() => { T.fresh(); const G = kseft.game, M = G.moles, out = []; T.only([[4, 'miner']]); T.tick(12); for (let i = 0; i < 2; i++) { T.hit(); out.push([M.score, G.player.money, M.holes[4].hat, M.flung.length]); } return out; }""")
    check("a helmet takes two blows: the first one knocks it off, the second pays forty", r == [[0, 0, False, 1], [1, 40, False, 1]], r)
    r = g.ev("""() => { const G = kseft.game, M = G.moles, out = []; for (const money of [640, 40, 0]) { T.fresh(); G.player.money = money; M.left = 30; T.only([[4, 'neighbour']]); T.tick(12); T.hit(); out.push([G.player.money, M.score, T.toasts(), SAID.map((s) => s[0])]); } return out; }""")
    check("the neighbour wants a hundred, but nobody ends up below zero", r == [
        [540, 0, ['To byl soused! Bolestné −100 Kč'], ['brnak2']], [0, 0, ['To byl soused! Bolestné −40 Kč'], ['brnak2']], [0, 0, ['To byl soused! Stovku mu visíš.'], ['brnak2']]], r)
    r = g.ev("""() => { T.fresh(); const G = kseft.game, M = G.moles, p = G.player; M.left = 30; p.place((M.holes[4].x + M.holes[5].x) / 2 - 0.1, M.holes[4].z, 0); T.only([[4, 'neighbour'], [5, 'mole']]); T.tick(12); T.hit(); return [M.score, p.money]; }""")
    check("between the two he hits the one he is facing", r == [1, 20], r)

    # ---- whatever he holds ----
    r = g.ev("""() => { const G = kseft.game, M = G.moles, p = G.player, out = []; for (const id of ['paint', 'carp', 'shovel', 'pistol', 'smg', 'shotgun', 'molotov', 'rocket']) { T.fresh(); if (!G.arms.has(id)) G.arms.give(id); G.arms.current = id; const n = G.arms.ammoOf(id);
        p.place(M.holes[4].x + 2.1, M.holes[4].z, 0); T.only([[4, 'mole']]); T.tick(12); T.hit(); out.push([id, M.score, G.arms.ammoOf(id) === n && !G.arms.flying.length && G.arms.since > 1]); } return out; }""")
    check("2.1 metres behind his back, and he clubs it with anything instead of firing", all(x[1:] == [1, True] for x in r), r)
    r = g.ev("""() => { T.fresh(); const G = kseft.game, M = G.moles, p = G.player; p.place(M.holes[4].x + 2.3, M.holes[4].z, Math.PI); G.arms.give('pistol'); const n = G.arms.ammoOf('pistol'); T.only([[0, 'mole'], [4, 'mole'], [8, 'miner']]); T.tick(12); T.hit(); const first = [M.score, n - G.arms.ammoOf('pistol'), T.out()];
      const quiet = () => { T.free(); let n = 0; while (T.out() === 0 && n < 600) { T.tick(1); n++; } return +(n / 60).toFixed(1); }; first.push(quiet()); T.only([[0, 'mole'], [8, 'miner']]); T.tick(12); for (let i = 0; i < 10; i++) { G.copShot(70, 600, 3); T.tick(6); } first.push(T.out()); return first; }""")
    check("out of reach it is a shot, all of them hide and stay down for a few seconds; the police may fire as much as they like", r[:3] == [0, 1, 0] and 2 < r[3] < 7 and r[4] == 2, r)
    r = g.ev("""() => { T.fresh(); const G = kseft.game, M = G.moles, p = G.player; G.arms.give('pistol'); const n = G.arms.ammoOf('pistol'); T.only([[4, 'mole']], 0.3); T.tick(30); const gone = M.holes[4].h; T.hit(); const late = [gone, n - G.arms.ammoOf('pistol'), M.left]; T.tick(30); T.hit(); return [...late, n - G.arms.ammoOf('pistol')]; }""")
    check("a blow a moment too late is no shot yet, a second later it is", r == [0, 0, 0, 1], r)
    r = g.ev("""() => { T.fresh(); const G = kseft.game, M = G.moles, p = G.player; const q = G.peds.make(p.x + 1, p.z, false, 'm', 'brnak'); q.state = 'idle'; q.timer = 99; T.only([[4, 'mole']]); T.tick(12); G.focus.ped = q; T.hit(); const man = [q.hp < q.maxHp, M.score];
      q.hp = q.maxHp; q.state = 'idle'; q.timer = 99; q.x = p.x + 1; q.z = p.z; G.focus.clear(); T.tick(30); T.hit(); return [man, [q.hp < q.maxHp, M.score]]; }""")
    check("a man he has locked on to comes first, any other man does not", r == [[True, 0], [False, 1]], r)
    r = g.ev("""() => { T.fresh(); const G = kseft.game, M = G.moles, p = G.player; p.place(53, 612); p.health = 100; T.only([[0, 'miner'], [4, 'neighbour']]); T.tick(12); G.fireworks(55, 600.5); const n = M.holes.filter((q) => Math.hypot(q.x - 55, q.z - 600.5) < 7.5).length; T.tick(2);
      return [n, M.score, p.money, M.flung.filter((f) => !f.hat).length, T.caption()]; }""")
    check("a rocket throws out whoever is near, and all of them count", r[0] >= 8 and r[1] == r[0] - 1 == r[3] and r[4] == f'Krtci: {r[1]} · 45 s', r)

    # ---- the kebab ----
    r = g.ev("""() => { T.fresh(); const G = kseft.game, M = G.moles, p = G.player; G.gas.charges = 3; const fart = (n) => { kseft.input.pressed.add('fart'); T.tick(n); }; T.only([[0, 'miner'], [8, 'neighbour']]); fart(60); const all = M.holes.map((q) => q.who + (q.hat ? '+' : '') + (q.stay > 0 ? '' : '-')); const said = SAID.slice(), toasts = T.toasts();
      T.tick(60 * 2); const still = T.out(); T.tick(75); const after = T.out(); T.tick(90); fart(90); const soon = T.out(); T.tick(60 * 4); fart(60); return [all, said, toasts, still, after, soon, T.out(), SAID.length, G.gas.charges]; }""")
    check("gas by a hole drives all nine out for three seconds and a half, again after eight, and Tonda keeps quiet",
          r == [['mole'] * 9, [], ['Únik plynu! Celé SVJ vybíhá z děr.'], 9, 0, 0, 9, 0, 0], r)
    r = g.ev("""() => { T.fresh(); const G = kseft.game, M = G.moles, p = G.player; G.gas.charges = 1; p.place(M.holes[4].x, M.holes[4].z); T.tick(1); kseft.input.pressed.add('fart'); T.tick(80); const on = [T.out(), M.holes[4].stay > 0]; p.x += 1.6; T.tick(10); return [on, T.out()]; }""")
    check("the one under his feet has to wait till he steps off", r == [[8, False], 9], r)
    r = g.ev("""() => { T.fresh(); const G = kseft.game, M = G.moles, p = G.player; p.place(M.holes[4].x + 0.5, M.holes[4].z); T.free(); let n = 0; for (let i = 0; i < 60 * 60; i++) { T.tick(1); if (M.holes[4].stay > 0) n++; } const near = n; p.place(236, 246); G.gas.charges = 1; G.gas.wait = 0; kseft.input.pressed.add('fart'); T.tick(2); return [near, SAID.map((s) => s[0])]; }""")
    check("nobody comes up where he stands, and in town he comments on it as ever", r == [0, ['tonda']], r)

    # ---- the end, the record, what is paid only once ----
    r = g.ev("() => { T.fresh(); localStorage.removeItem('kseft.save'); return T.round(4); }")
    check("time is up: the first round is no record", r['banner'] == ['PADLA!', 'Krtků: 4 · +80 Kč · rekord 4'] and r['best'] == 4, r)
    r = g.ev("""() => { const G = kseft.game, M = G.moles; T.free(); let quiet = 0; while (T.out() === 0 && quiet < 60 * 30) { T.tick(1); quiet++; } return [+(quiet / 60).toFixed(1), SAID.map((s) => s[0])]; }""")
    check("a break of twelve seconds, and the old man has his say", 11.9 < r[0] < 15 and r[1] == ['tonda', 'strejc3'], r)
    r = g.ev("() => T.round(6)")
    check("the next one with more of them is", r['banner'] == ['NOVÝ REKORD!', 'Krtků: 6 · +120 Kč · dosud 4'], r)
    r = g.ev("() => { T.tick(60 * 13); return T.round(5); }")
    check("and one with fewer is not", r['banner'] == ['PADLA!', 'Krtků: 5 · +100 Kč · rekord 6'] and r['best'] == 6, r)
    r = g.ev("() => { T.tick(60 * 13); return T.round(0); }")
    check("not a single one", r['banner'] == ['PADLA!', 'Ani jeden. Krtci tě zvolili předsedou SVJ.'] and r['best'] == 6, r)

    r = g.ev("() => { T.fresh(true); const G = kseft.game; G.player.money = 0; const r = T.round(22); r.money = G.player.money; r.shovel = G.arms.has('shovel'); r.rockets = G.arms.has('rocket'); r.notes = T.pause(12); return r; }")
    check("the record has been saved, and twenty-two earn both of the first prizes", r['banner'] == ['NOVÝ REKORD!', 'Krtků: 22 · +440 Kč · dosud 6'] and r['money'] == 1440 and r['shovel'] and not r['rockets'], r)
    notes = r['notes']
    check("the notices wait for the headline to go and come one by one", [n[1] for n in notes] == ['10 krtků: lopata za věrnost. Za 20 je tisícovka.', '20 krtků: +1 000 Kč bez papírů. Za 30 jsou rachejtle.']
          and not any(n[2] for n in notes) and notes[1][0] - notes[0][0] > 2.5, notes)
    saved = g.ev("() => JSON.parse(localStorage.getItem('kseft.save')).moles")
    check("best and prizes are in the save", saved == {'best': 22, 'got': 2}, saved)
    r = g.ev("() => { T.fresh(true); const G = kseft.game; G.player.money = 0; const r = T.round(23); r.money = G.player.money; r.notes = T.pause(12); return r; }")
    check("after a reload the record stands and nothing is paid twice", r['banner'] == ['NOVÝ REKORD!', 'Krtků: 23 · +460 Kč · dosud 22'] and r['money'] == 460 and r['notes'] == [], r)
    r = g.ev("() => { T.fresh(true); const G = kseft.game; G.arms.select('fists'); const r = T.round(31); r.rockets = G.arms.ammoOf('rocket'); r.hand = G.arms.current; r.notes = T.pause(12).map((n) => n[1]); return r; }")
    check("thirty bring three rockets, but not into his hand", r['rockets'] == 3 and r['hand'] == 'fists' and r['notes'] == ['30 krtků: 3 rachejtle. Soused se radši stěhuje.'], r)
    r = g.ev("() => { T.fresh(); const G = kseft.game; G.arms.give('shovel'); const r = T.round(10); r.money = G.player.money; r.notes = T.pause(12).map((n) => n[1]); return r; }")
    check("who has a shovel gets two hundred", r['money'] == 400 and r['notes'] == ['10 krtků: lopatu už máš, tak +200 Kč.'], r)
    r = g.ev("""() => { const G = kseft.game, news = []; T.fresh(); for (const n of [9, 10, 11]) { T.round(n); news.push(T.pause(12.5, true)); T.free(); T.tick(5); kseft.hud.update(0.1); news.push(document.getElementById('ticker').hidden); } return news; }""")
    check("the first round that went well is on the radio once, after the headline and not over the moles",
          r[0] == r[4] == [] and len(r[2]) == 1 and 'krtka' in r[2][0][1] and not r[2][0][2] and r[1::2] == [True] * 3, r)

    # ---- saves from before the moles, and damaged ones ----
    old = {'money': 1234, 'done': ['nakup'], 'gnomes': [1], 'stats': {'knocked': 3}, 'arms': {'have': [['fists', 0], ['paint', 0]], 'current': 'fists', 'car': 'paint'}, 'armor': 50}
    odd = [None, 'x', 7, [], {}, {'best': 'abc', 'got': None}, {'best': -5, 'got': 99}, {'best': 1e999, 'got': 1.5}, {'best': {}, 'got': [2]}]
    load = "(s) => { localStorage.setItem('kseft.save', s); kseft.play(true); const G = kseft.game, M = G.moles; T.tick(5); return [G.player.money, G.missions.gnomes.size, Math.round(G.player.armor), M.best, M.got, M.left]; }"
    r = g.ev(load, json.dumps(old))
    check("an old save loads as ever", r == [1234, 1, 50, 0, 0, 0], r)
    r = [g.ev(load, json.dumps({**old, 'moles': v}).replace('Infinity', '1e999')) for v in odd]
    check("a damaged record does no harm to the rest", all(x[:3] == [1234, 1, 50] and 0 <= x[3] <= 999 and x[4] in (0, 1, 2, 3) and x[5] == 0 for x in r), [x[3:5] for x in r])
    r = g.ev(load, '{"money": 5, "moles": {"best": 3')
    check("nor does a save that is no save at all", r[3:] == [0, 0, 0], r)

    # ---- cars on the patch ----
    r = g.ev("""() => { const G = kseft.game, M = G.moles, out = []; const watch = () => { let n = 0; for (let i = 0; i < 600; i++) { T.tick(1); if (i > 1) n += T.out(); } return n; };
      for (const his of [false, true]) { T.fresh(); T.some(1); T.free(); const v = G.spawnVehicle('kuna', 53, 602, 0); if (his) G.enterNow(v); out.push(watch(), M.left > 30); G.removeVehicle(v); out.push(T.back()); } return out; }""")
    check("a car nobody sits in keeps them all down, his own as well, and that is all", r == [0, True, True] * 2, r)
    r = g.ev("""() => { const G = kseft.game, M = G.moles, h = M.holes, p = G.player, out = []; const only34 = () => { h.forEach((q, i) => { q.wait = i === 3 || i === 4 ? 0 : 1e9; }); M.next = 0; let n = 0; for (let i = 0; i < 300; i++) { T.tick(1); n = Math.max(n, [3, 4].filter((i) => h[i].stay > 0).length); } return n; };
      for (const driver of ['cop', 'ai']) { T.fresh(); T.some(1); T.only([[0, 'miner'], [3, 'mole'], [4, 'neighbour']]); T.tick(12);
        // (he has stopped right there; the chase itself comes further down)
        G.wanted.update = () => {}; const v = G.spawnVehicle('policie', (h[3].x + h[4].x) / 2, (h[3].z + h[4].z) / 2, 0); v.driver = driver; T.tick(20); const hid = [0, 3, 4].map((i) => h[i].h > 0), two = only34();
        T.free(); const seen = new Set(); let shut = 0; while (M.left > 0) { T.tick(1); if (M.left > 0 && !M.awake) shut++; h.forEach((q, i) => { if (q.stay > 0) seen.add(i); }); const q = h.find((q) => q.stay > 0 && q.h > 0.5 && q.who !== 'neighbour'); if (q && M.left > 1) { p.place(q.x, q.z + 1.4); T.hit(); } }
        const end = T.sum(); G.removeVehicle(v); T.tick(60 * 13); out.push([hid, two, shut, [...seen].sort().join(''), end.score, end.banner, only34() > 0]); delete G.wanted.update; } return out; }""")
    check("an officer in his car covers two holes and hides who is in them, the other seven go on to the end of the round; so does anybody else at the wheel",
          all(x[:3] == [[True, False, False], 0, 0] and len(x[3]) >= 5 and not set(x[3]) & set('34') and x[4] >= 10 and x[5][0] == 'PADLA!' and x[6] for x in r), r)
    r = g.ev("""() => { T.fresh(); const G = kseft.game, M = G.moles, p = G.player; G.arrest = G.die = () => {}; let shots = 0, quiet = 0, longest = 0, cars = 0; const shot = G.copShot; G.copShot = (...a) => { shots++; shot.apply(G, a); };
      T.some(1); T.free(); while (M.left > 0) { p.health = 100; if (G.wanted.stars < 4) G.wanted.setStars(4); T.tick(1); quiet = T.out() ? 0 : quiet + 1; longest = Math.max(longest, quiet); cars = Math.max(cars, G.vehicles.filter((v) => v.driver === 'cop' && Math.abs(v.x - 53) < 8 && Math.abs(v.z - 600.5) < 8).length); }
      delete G.arrest; delete G.die; delete G.copShot; return [+(longest / 60).toFixed(1), cars, shots, G.banner.title]; }""")
    check("four stars, police cars on the patch and shots in the air: somebody looks out all the time and the round runs to its end", r[0] < 8 and r[2] > 0 and r[3] == 'PADLA!', r)

    # ---- why nobody looks out ----
    r = g.ev("""() => { const G = kseft.game, M = G.moles, p = G.player, out = {}; const told = () => TOLD.splice(0).filter((t) => t.startsWith('Krtci') || t.startsWith('Auto'));
      // (round and round the patch, now nearer to the holes and now further off)
      const stroll = (s) => { for (let i = 0; i < s * 60; i++) { p.x = 53 + Math.cos(i / 90) * 9; p.z = 600.5 + Math.sin(i / 90) * 9; T.tick(1); } return told(); };
      T.fresh(); G.missions.active = { id: 'x', title: 'x' }; G.missions.gen = (function* () { for (;;) yield; })(); out.job = [stroll(40)]; p.place(53, 640); T.tick(30); out.job.push(told(), stroll(5)); G.missions.abort(); out.job.push(stroll(5));
      T.fresh(); T.some(1); let v = G.spawnVehicle('kuna', 53, 602, 0); out.car = [stroll(20), M.left > 20]; p.place(66.7, 607.4); T.tick(60); G.removeVehicle(v); v = G.spawnVehicle('rys', 53, 602, 0); T.tick(60); out.car.push(told(), stroll(20));
      T.fresh(); v = G.spawnVehicle('kuna', 40, 602, 0); G.enterNow(v); for (let i = 0; i < 80; i++) { v.x += 14 / 60; v.vx = 14; T.tick(1); } out.his = [v.x > 55, told()]; v.x = 53; v.vx = 0; T.tick(60); out.his.push(told()); p.exit(); out.his.push(!!p.vehicle, stroll(10));
      T.fresh(); G.wanted.update = () => {}; G.spawnVehicle('policie', 51, 600.5, 0).driver = 'cop'; out.cop = stroll(10); delete G.wanted.update; return out; }""")
    job, car = ['Krtci mají zavřeno. Nejdřív dodělej úkol.'], ['Auto na záhonu? Krtci nejsou blbí.']
    check("with a job on his hands he is told once that they are closed, and again only when he has been away", r['job'] == [job, [], job, []], r['job'])
    check("a car on the patch, in the middle of a round too: told once by the holes, not from the window, and once more for another car", r['car'] == [car, True, [], car], r['car'])
    check("driving across he is told nothing, once he stops there he is, and not again as he gets out", r['his'] == [True, [], car, False, []], r['his'])
    check("a police car is no reason", r['cop'] == [], r['cop'])

    # ---- cut short ----
    r = g.ev("""() => { const G = kseft.game, M = G.moles, p = G.player; T.fresh(); T.some(1); T.only([[0, 'miner'], [2, 'mole']]); T.tick(12); const out = [M.left > 40]; G.missions.active = { id: 'x', title: 'x' }; G.missions.gen = (function* () { for (;;) yield; })(); T.free(); T.tick(60 * 10);
      out.push([T.caption(), T.out(), M.holes.some((q) => q.h > 0), G.banner, M.best]); G.missions.abort(); T.free(); out.push(T.back()); return out; }""")
    check("a job of the story: nobody looks out and the round is over", r == [True, ['', 0, False, None, 0], True], r)
    r = g.ev("""() => { const G = kseft.game, M = G.moles, p = G.player, out = {};
      for (const how of ['away', 'die', 'arrest']) { T.fresh(); localStorage.removeItem('kseft.save'); G.arms.give('pistol'); T.some(22); p.money = 500; M.best = 17; T.only([[0, 'miner'], [2, 'mole']]); T.tick(12); const o = (out[how] = {});
        if (how === 'away') { p.place(53, 632); T.tick(1); } else { G[how](); T.free(); T.tick(60); o.over = [T.caption(), T.out(), M.holes.some((q) => q.h > 0), G.banner, M.best, M.got]; T.free(); for (let i = 0; i < 900 && G.over; i++) T.tick(1); }
        Object.assign(o, T.sum(), { caption: T.caption(), money: p.money, arms: ['pistol', 'shovel'].map((id) => G.arms.has(id)), saved: T.saved() }); const at = (id) => Math.hypot(p.x - G.city.places[id].x, p.z - G.city.places[id].z) < 5; o.at = [at('nemocnice'), at('policie')];
        o.notes = T.pause(12).filter((n) => n[1].includes('krtků')); o.said = SAID.some((q) => q[0] === 'strejc3'); } return out; }""")
    won = ['NOVÝ REKORD!', 'Krtků: 22 · +440 Kč · dosud 17']
    prizes = ['10 krtků: lopata za věrnost. Za 20 je tisícovka.', '20 krtků: +1 000 Kč bez papírů. Za 30 jsou rachejtle.']
    for how, at, money, arms in (('away', [False, False], 1500, [True, True]), ('die', [True, False], 1400, [True, True]), ('arrest', [False, True], 1400, [False, True])):
        o = r[how]
        check({'away': "he walks away: the round ends there and then, with a headline and all he has earned", 'die': "death stops it, and it is settled outside the hospital", 'arrest': "so does an arrest, and the police do not get the shovel he has just won"}[how],
              o.get('over', ['', 0, False, None, 17, 0]) == ['', 0, False, None, 17, 0] and o['banner'] == won and [o['caption'], o['best'], o['got'], o['at'], o['money'], o['arms']] == ['', 22, 2, at, money, arms]
              and o['saved'][:2] == [22, 2] and 'shovel' in o['saved'][2] and [n[1] for n in o['notes']] == prizes and not any(n[2] for n in o['notes']), o)
    check("and the man in the window does not shout after him", not any(r[how]['said'] for how in r), {how: r[how]['said'] for how in r})
    r = g.ev("""() => { const G = kseft.game, M = G.moles, p = G.player, out = []; T.fresh(); T.round(4); p.place(53, 640); T.tick(60 * 8); out.push(SAID.some((q) => q[0] === 'strejc3'));
      for (const dead of [false, true]) { T.fresh(); localStorage.removeItem('kseft.save'); T.some(22); if (dead) { G.die(); T.tick(30); } G.attractStart(); T.fresh(true); T.tick(120); out.push([G.banner, M.left, M.best, M.got]); } return out; }""")
    check("nor when he is gone before the old man has made up his mind; and back in the menu the round is lost, dead or alive", r == [False, [None, 0, 0, 0], [None, 0, 0, 0]], r)

    # ---- the man in the window ----
    r = g.ev("""() => { T.fresh(); const G = kseft.game, p = G.player; p.place(70.7, 606); T.tick(60 * 2); const call = SAID.splice(0); G.gas.reset(); G.goods.reset(); const s = G.goods.list.filter((q) => q.id === 'kebab').at(-1); p.place(s.x, s.z); T.tick(60 * 6); return [call, SAID.slice(), G.gas.charges]; }""")
    check("he calls out to whoever walks by, and has a word to say about his kebab", len(r[0]) == 1 and r[0][0][0] == 'strejc3' and r[1][0][0] == 'strejc3' and r[1][0][1] != r[0][0][1] and r[2] == 3, r)
    no_errors(g)


def words(g):
    """whatever is said and announced, he sees all nine holes"""
    start(g)
    size = g.pg.viewport_size
    way = f"{size['width']} x {size['height']}: "
    r = g.ev("() => [T.cost(75, 600), T.cost(75, 500)]")
    check(way + "seen from a car, the patch and the cabbage further north cost at most 60 calls and 60 thousand vertices", all(calls <= 60 and verts <= 60000 for calls, verts in r), r)

    def look(what, js, lines):
        read, hidden = [], []
        for hole in range(9):
            r = g.ev("(i) => { T.fresh(false, i, false); const G = kseft.game, M = G.moles; G.player.money = 500; %s return T.look(); }" % js, hole)
            read.append(len(r[0]))
            hidden += [[hole, *h] for h in r[1]]
        check(way + what, read == [lines] * 9 and not hidden, [r[0], hidden[:4]])

    look("Tonda opens the round and hides nothing", "T.only([[i, 'mole']]); T.tick(12); T.hit();", 2)
    look("nor does the neighbour", "M.left = 30; T.tick(30); T.only([[i, 'neighbour']]); T.tick(12); T.hit();", 2)
    look("nor does the gas", "G.gas.charges = 1; kseft.input.pressed.add('fart'); T.tick(50);", 1)
    no_errors(g)


run(t)
run(words)
run(words, w=390, h=844)
run(words, w=640, h=360)
print('FAILED:' if failed else 'all passed', failed or '')
