"""the street: one voice at a time, people stopping for a word, the man who needs a smoke"""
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


def t(g):
    g.ev(SETUP)
    g.pg.tap("#new")
    g.step(0.5)
    failed = []

    def check(name, ok, extra=''):
        if not ok:
            failed.append(name)
        print(('ok   ' if ok else 'FAIL ') + name, extra)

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
      window.A = a; window.BB = b; LOG.length = 0; const states = []; for (let i = 0; i < 1500; i++) { T.tick(1); if (i === 60) states.push(a.state, b.state); }
      states.push(a.state, b.state); return [states, LOG.filter((l) => l.v.startsWith('strejc') || l.v.startsWith('tetka')).map((l) => [+l.t.toFixed(1), l.v, l.text])]; }""")
    states, lines = r
    check("two people stop for a word", states[:2] == ['chat', 'chat'] and len(lines) >= 3, lines[:6])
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

    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])
    print('FAILED:' if failed else 'all passed', failed or '')


run(t)
