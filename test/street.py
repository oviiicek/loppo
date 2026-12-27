"""the street: one voice at a time, people stopping for a word, the man who needs a smoke, words that can be read"""
from h import run

SETUP = """() => {
  const k = window.kseft, G = k.game, p = G.player;
  window.LOG = [];
  const bark = G.bark.bind(G);
  G.bark = (v, text, follow, o) => { const r = bark(v, text, follow, o); if (r !== false && follow()) { const at = follow(); LOG.push({ t: G.time, v, text, d: Math.hypot(at.x - p.x, at.z - p.z) }); } return r; };
  // the simulation runs far faster than sound: time the talking by the clock of the game
  G.voices.say = () => null; G.voices.speaking = () => false;
  window.T = {
    tick(n = 1) { for (let i = 0; i < n; i++) { k.input.inCar = !!p.vehicle; k.input.poll(1/60); G.update(1/60); } },
    clean() { G.vehicles = G.vehicles.filter((v) => Math.hypot(v.x - p.x, v.z - p.z) > 25 || v === p.vehicle); },
  };
}"""

failed = []


def check(name, ok, extra=''):
    if not ok:
        failed.append(name)
    print(('ok   ' if ok else 'FAIL ') + name, extra)


def t(g):
    g.ev(SETUP)
    g.pg.tap("#new")
    g.step(0.5)

    # the man with no food: two of them, at the pub and at the station
    bums = g.ev("() => kseft.game.peds.list.filter((q) => q.bum).map((q) => [q.name, q.x, q.z, q.state])")
    check("two beggars sit in town", len(bums) == 2 and all(b[3] == 'beg' for b in bums), bums)
    g.ev("() => { const G = kseft.game, p = G.player, b = G.peds.list.find((q) => q.bum); window.B = b; p.place(b.x + 5, b.z); G.snapCamera(); T.clean(); LOG.length = 0; T.tick(420); }")
    said = g.ev("() => LOG.filter((l) => l.v === 'bezdak').map((l) => l.text)")
    check("he asks when you come by", said, said[:2])
    g.ev("() => { kseft.game.peds.list = kseft.game.peds.list.filter((q) => q.bum || Math.hypot(q.x - B.x, q.z - B.z) > 8); }")
    g.shot("s1-beggar")
    g.ev("() => { const G = kseft.game, p = G.player; p.x = B.x + 2; p.z = B.z; G.focus.clear(); T.tick(2); G.focus.openTalk(); T.tick(1); kseft.panels.update(); }")
    opts = g.ev("() => [...document.querySelectorAll('#t-asks button')].map((b) => b.textContent)")
    check("five things to say to him", len(opts) == 5, opts)
    g.shot("s2-beggar-asks")
    r = g.ev("""() => { const G = kseft.game, p = G.player; p.money = 500; G.focus.ask('bumStovka'); const lines = G.dialog ? G.dialog.lines.map((l) => [l.voice, l.text]) : null;
      let n = 0; while (G.dialog && n++ < 9) G.advanceDialog(); return [lines, p.money, !!G.waypoint]; }""")
    check("a hundred buys a secret", r[1] == 400 and r[0] and len(r[0]) == 3 and r[0][1][0] == 'bezdak', r)
    r = g.ev("() => { T.tick(400); return [B.state, Math.hypot(B.x - B.bum.home.x, B.z - B.bum.home.z)]; }")
    check("he sits down again", r[0] == 'beg' and r[1] < 1, r)
    r = g.ev("() => { const G = kseft.game; G.peds.gunfire(B.x, B.z); T.tick(30); const fled = B.state; T.tick(1500); return [fled, B.state, Math.hypot(B.x - B.bum.home.x, B.z - B.bum.home.z)]; }")
    check("shooting chases him off and he comes back", r[0] == 'flee' and r[1] == 'beg', r)

    # conversations: stand near a waiting pair and listen
    r = g.ev("""() => { const G = kseft.game, p = G.player; G.wanted.clear(); G.peds.list = G.peds.list.filter((q) => q.bum); p.place(236, 244); G.snapCamera(); T.clean(); G.street.reset();
      const a = G.peds.make(240, 244, false, 'm', 'strejc'), b = G.peds.make(241.4, 244, false, 'f', 'tetka');
      a.state = b.state = 'chat'; a.mate = b; b.mate = a; a.walk = b.walk = G.city.walks[0];
      const look = () => ({ states: [a.state, b.state], gone: [a.gone, b.gone], 'focus.ped': G.focus.ped && G.focus.ped.name, dialog: G.dialog && G.dialog.lines.map((l) => l.text), over: G.over && [G.over.kind, +G.over.t.toFixed(1)], stars: G.wanted.stars, at: +G.time.toFixed(1) });
      window.A = a; window.BB = b; LOG.length = 0; const states = [], why = []; for (let i = 0; i < 1500; i++) { T.tick(1); if (i === 60) { states.push(a.state, b.state); why.push(look()); } }
      states.push(a.state, b.state); why.push(look()); return [states, LOG.filter((l) => l.v.startsWith('strejc') || l.v.startsWith('tetka')).map((l) => [+l.t.toFixed(1), l.v, l.text]), why]; }""")
    states, lines, why = r
    met = states[:2] == ['chat', 'chat'] and len(lines) >= 3
    check("two people stop for a word", met, lines[:6])
    if not met:
        print('     after a second:', why[0])
        print('     at the end:    ', why[1])
    talk = [l for i, l in enumerate(lines) if i == 0 or l[0] - lines[i - 1][0] < 6.5]
    check("they take turns", all(talk[i][1] != talk[i + 1][1] for i in range(len(talk) - 1)), [l[1] for l in talk])
    check("then walk on", 'chat' not in states[2:], states)

    # nobody talks over anybody: a whole crowd for a minute
    r = g.ev("""() => { const G = kseft.game, p = G.player; G.wanted.clear(); p.place(368, 330); G.snapCamera(); T.clean(); G.street.reset();
      G.peds.reset(); G.peds.prewarm(); LOG.length = 0; const t0 = G.time;
      for (let i = 0; i < 90 * 60; i++) { T.tick(1); if (i % 600 === 0) p.health = 100; }
      return LOG.filter((l) => l.d < 30).map((l) => [+(l.t - t0).toFixed(1), l.v, l.text]); }""")
    gaps = [round(r[i + 1][0] - r[i][0], 1) for i in range(len(r) - 1)]
    print('     in 90 s:', len(r), 'lines; gaps', gaps[:30])
    for l in r[:14]:
        print('       ', l)
    check("talk is now and then, not all the time", 1 <= len(r) <= 20, len(r))
    check("no two lines at once", all(x > 1.2 for x in gaps), sorted(gaps)[:5])

    # a manhunt: the police do not shout over each other
    r = g.ev("""() => { const G = kseft.game, p = G.player; G.wanted.clear(); G.over = null; G.peds.list = []; p.place(236, 244); G.snapCamera(); T.clean(); G.street.reset();
      G.wanted.setStars(2); for (let i = 0; i < 5; i++) { const c = G.peds.make(236 + 8 * Math.cos(i), 244 + 8 * Math.sin(i), true); c.state = 'walk'; }
      const cops = G.peds.list.filter((q) => q.cop); LOG.length = 0; const t0 = G.time;
      for (let i = 0; i < 40 * 60; i++) { for (const c of cops) c.grab = 0; if (G.wanted.stars < 2) G.wanted.setStars(2); p.health = 100; T.tick(1); }
      return LOG.filter((l) => l.v.startsWith('cop')).map((l) => +(l.t - t0).toFixed(1)); }""")
    gaps = [round(r[i + 1] - r[i], 1) for i in range(len(r) - 1)]
    check("one officer at a time, seconds apart", len(r) >= 2 and all(x >= 5.9 for x in gaps), gaps)

    # being hit gets a word in even while others talk
    r = g.ev("""() => { const G = kseft.game, p = G.player; G.wanted.clear(); G.over = null; p.health = 100; G.peds.list = []; p.place(236, 244); G.snapCamera(); T.clean(); G.street.reset();
      const q = G.peds.make(237.4, 244, false, 'm', 'brnak'); q.state = 'idle'; q.timer = 60; G.street.take(0, null, 5);
      LOG.length = 0; G.peds.damage(q, 5, 1, 0, 'melee'); return LOG.map((l) => [l.v, l.text]); }""")
    check("a punch is answered at once", r and r[0][0].startswith('brnak'), r)

    no_errors(g)


def no_errors(g):
    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])


STAGE = """() => {
  const k = window.kseft, G = k.game, p = G.player;
  window.S = {
    LONG: ['Tož sem mu povidal, ať si to auto strčí do garáže, a von že prej žádnou nemá.', 'Šak ju dycky prohraje v kartách, enom co ju postaví.', 'Šéfe! Nemáš chálku? Od rána sem neměl nic, kurva.', 'Tohle bude zase den.'],
    empty() { G.peds.list = []; G.peds.max = 0; G.focus.reset(); G.fx.bubbles = []; G.toasts = []; p.place(236, 246); G.snapCamera(); T.clean(); T.tick(1); k.panels.update(); },
    /** a man so many metres from the hero, going nowhere */
    man(dx, dz, cop = false) { const q = G.peds.make(p.x + dx, p.z + dz, cop, 'm'); q.state = 'idle'; q.timer = 99; return q; },
    /** says it whoever has the floor; where from is written on the spot, a new function every time */
    say(q, text, o) { G.street.reset(); return G.bark('strejc', text, () => ({ x: q.x, y: 2.6, z: q.z }), { prio: 3, life: 6, ...o }); },
    boxes(what) { return [...document.querySelectorAll(what)].map((e) => { const r = e.getBoundingClientRect(); return { text: e.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom }; }).filter((r) => r.b > r.t); },
  };
}"""


def words(g):
    """a phone held one way or the other: everything said can be read"""
    g.ev(SETUP)
    g.ev(STAGE)
    g.pg.tap("#new")
    g.step(0.5)
    wide = g.ev("() => innerWidth > innerHeight")
    way = 'wide: ' if wide else 'tall: '
    boxes = lambda what='.bubble': g.ev("(what) => S.boxes(what)", what)
    over = lambda a, b: min(a['r'], b['r']) - max(a['l'], b['l']) > 1 and min(a['b'], b['b']) - max(a['t'], b['t']) > 1

    # the beggar asks, the hero presses the button, the beggar greets him
    g.ev("() => { const G = kseft.game, p = G.player, b = G.peds.list.find((q) => q.bum); G.peds.list = [b]; G.peds.max = 0; p.place(b.x + 2, b.z); G.snapCamera(); T.clean(); }")
    for _ in range(80):
        g.ev("() => T.tick(6)")
        if g.ev("() => kseft.game.fx.bubbles.length"):
            break
    g.draw()
    asked = [b['text'] for b in boxes()]
    g.pg.tap("#btn-talk")
    g.ev("() => T.tick(2)")
    g.draw()
    hello = [b['text'] for b in boxes()]
    check(way + "one man, one bubble", len(asked) == 1 and len(hello) == 1 and asked != hello, [asked, hello])
    g.pg.tap("#t-asks button >> nth=0")
    g.ev("() => { const G = kseft.game; for (let n = 0; G.dialog && n < 9; n++) G.advanceDialog(); T.tick(2); }")
    g.draw()
    check(way + "his greeting does not come back after the talk", not boxes(), boxes())

    # two people side by side and the hero, from the top edge of the screen down
    cover, hidden, count = [], [], []
    for dz in (-11, -8, -5, -2, 4) if wide else (-17, -13, -9, -2, 9):
        g.ev("(dz) => { S.empty(); window.A = S.man(1.5, dz); window.BB = S.man(2.9, dz); S.say(A, S.LONG[0]); }", dz)
        g.draw()
        g.ev("() => S.say(BB, S.LONG[1])")
        g.draw()
        g.ev("() => S.say(kseft.game.player, S.LONG[3])")
        g.draw()
        said, bars = boxes(), boxes('#objective, #weapons, #stats, #pause, #radar')
        count.append(len(said))
        cover += [(dz, a['text'][:9], b['text'][:9]) for i, a in enumerate(said) for b in said[i + 1:] if over(a, b)]
        hidden += [(dz, a['text'][:9]) for a in said if any(over(a, b) for b in bars) or a['l'] < 0 or a['t'] < 0 or a['r'] > g.pg.viewport_size['width'] or a['b'] > g.pg.viewport_size['height']]
    check(way + "neighbours do not cover each other's words", count == [3] * 5 and not cover, [count, cover])
    check(way + "no words under the bars at the top or off the screen", len(bars) == 5 and not hidden, hidden)

    # two people walk past each other while they talk
    r = g.ev("""() => { S.empty(); const a = S.man(-5, -3), b = S.man(5, -2.4), last = {}; let covered = 0, jumps = 0, moving = 0;
      kseft.renderer.render(kseft.game.frame()); S.say(a, S.LONG[1]);
      for (let i = 0; i < 300; i++) { a.x += 1.6 / 60; b.x -= 1.6 / 60; if (i === 30) S.say(b, S.LONG[2]); kseft.hud.update(1 / 60);
        const now = S.boxes('.bubble'); if (now.length > 1 && Math.min(now[0].r, now[1].r) - Math.max(now[0].l, now[1].l) > 1 && Math.min(now[0].b, now[1].b) - Math.max(now[0].t, now[1].t) > 1) covered++;
        const fast = now.some((q) => last[q.text] && Math.hypot(q.l - last[q.text].l, q.t - last[q.text].t) > 8); if (fast && !moving) jumps++; moving = fast;
        for (const q of now) last[q.text] = q; }
      return [covered, jumps]; }""")
    check(way + "walking past each other, one makes way once and that is it", r[0] < 15 and r[1] <= 1, r)

    # a fourth one speaks up: he is heard, so he can be read as well
    g.ev("() => { S.empty(); for (let i = 0; i < 4; i++) S.say(S.man(-9 + i * 5, 3 - i), S.LONG[i]); }")
    g.draw()
    said = [b['text'] for b in boxes()]
    check(way + "whoever speaks last can be read", len(said) == 3 and g.ev("() => S.LONG[3]") in said, said)

    # who is talking is known by where he stands; money and a knock are not talk
    r = g.ev("""() => { S.empty(); const G = kseft.game, p = G.player, me = () => ({ x: p.x, y: 2.8, z: p.z }); S.say(p, 'Jedna.'); G.fx.money(p.x, p.z, 500); G.fx.say('Ťuk!', me, 1, 'bad'); G.street.reset(); G.bark('tonda', 'Dvě.', me, { prio: 3 });
      const one = G.fx.bubbles.map((b) => b.text); G.fx.bubbles = []; G.fx.money(p.x, p.z, 500);
      const c = S.man(4, 0, true); G.street.reset(); G.wanted.holler('Stůj!', () => ({ x: c.x, y: 2.6, z: c.z })); const shout = G.fx.bubbles.map((b) => b.text); G.street.reset(); G.peds.damage(c, 5, 1, 0, 'melee'); return [one, shout, G.fx.bubbles.length, G.fx.bubbles.some((b) => b.text === 'Stůj!')]; }""")
    check(way + "new words replace only the old words of the same mouth", len(r[0]) == 3 and 'Jedna.' not in r[0] and len(r[1]) == 2 and r[2] == 2 and not r[3], r)

    # the arrow drawn right through somebody's words: they look the same with it and without it
    g.ev("() => { S.empty(); S.say(kseft.game.player, S.LONG[0]); }")
    g.draw()
    b = boxes()[0]
    x, y = (b['l'] + b['r']) / 2, (b['t'] + b['b']) / 2
    g.ev("([x, y]) => { const a = document.getElementById('arrow'); a.style.opacity = '1'; a.style.transform = `translate(${x}px, ${y}px)`; }", [x, y])
    clip = {'x': x - 24, 'y': y - 14, 'width': 48, 'height': 28}
    crossed = g.pg.screenshot(clip=clip)
    g.ev("() => { document.getElementById('arrow').style.opacity = '0'; }")
    check(way + "the arrow goes under the words", crossed == g.pg.screenshot(clip=clip))
    # someone talks from where the button is, while another man stands by the hero
    g.ev("() => { S.empty(); S.man(-1.4, 0.3); T.tick(2); kseft.panels.update(); }")
    btn = boxes('#btn-talk')
    g.ev("""() => { const G = kseft.game, p = G.player, r = document.getElementById('btn-talk').getBoundingClientRect(); let dx = 0, dz = 0;
      // where a man has to stand for his head to be on the button
      for (let i = 0; i < 20; i++) { const s = kseft.renderer.toScreen(p.x + dx, 2.6, p.z + dz); dx += (r.x + r.width / 2 - s.x) / 60; dz += (r.bottom - 4 - s.y) / 60; }
      S.say(S.man(dx, dz), S.LONG[1]); }""")
    g.draw()
    said = boxes()
    size = g.pg.viewport_size
    check(way + "words leave the INTERAKCE button free", len(btn) == 1 and len(said) == 1 and not over(said[0], btn[0])
          and said[0]['l'] >= 0 and said[0]['t'] >= 0 and said[0]['r'] <= size['width'] and said[0]['b'] <= size['height'], [said, btn])
    g.shot('s3-button-' + way[:4])
    no_errors(g)


def driving(g):
    """a small phone on its side, in a car, with everything on the screen at once"""
    g.ev(SETUP)
    g.ev(STAGE)
    g.pg.tap("#new")
    g.step(0.5)
    g.ev("""() => { S.empty(); const G = kseft.game, p = G.player, v = G.vehicles.find((q) => !q.wreck && q.spec); v.x = 236; v.z = 310; p.place(v.x, v.z + 2.2); G.snapCamera(); }""")
    g.pg.tap('#btn-enter')
    g.ev("() => { for (let i = 0; i < 400; i++) { T.tick(1); kseft.renderer.updateCamera(kseft.game.frame()); } }")
    for toasts in (1, 2):
        r = g.ev("""(toasts) => { const k = window.kseft, G = k.game, ms = G.missions; G.toasts = []; G.banner = null; G.fx.bubbles = [];
          G.audio.radio.caption = () => 'Ve Vraním Brodě prší a já nemám na nájem, pošli aspoň rohlík';
          G.ticker = { text: 'Policie hledá muže, který v centru vypustil něco, z čeho omdlévají i holubi.', t: 60 };
          Object.defineProperty(ms, 'timer', { get: () => 42, configurable: true }); ms.status = () => 'Popruhy: 80 %';
          G.message('Kuna 1.2 · Rádio chytá jenom sračky.', 'info'); if (toasts > 1) G.message('Zdarma to není, vole', 'bad');
          const run = (n) => { for (let i = 0; i < n; i++) { T.tick(1); k.renderer.updateCamera(G.frame()); k.hud.update(1 / 60); } };
          run(20); G.street.reset(); G.tonda(S.LONG[0], 3); run(30);
          return [!!G.player.vehicle, S.boxes('#objective, #status, #ticker, #lyric, .toast').length, S.boxes('.bubble'), innerWidth, innerHeight]; }""", toasts)
        car, sheets, said, w, h = r
        check(f"in a car with {toasts} notice(s): the latest words are all on the screen", car and sheets == 4 + toasts and len(said) == 1
              and said[0]['l'] >= 0 and said[0]['t'] >= 0 and said[0]['r'] <= w and said[0]['b'] <= h, r)
        g.shot(f's4-car-{toasts}')
    no_errors(g)


run(t)
run(words)
run(words, w=390, h=844)
run(driving, w=640, h=360)
print('FAILED:' if failed else 'all passed', failed or '')
