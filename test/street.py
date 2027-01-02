"""the street: one voice at a time, people stopping for a word, the man who needs a smoke, words that can be read, car doors, a car that can be seen on any phone"""
import json, pathlib, subprocess
from h import run

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEXTS = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
  const d = await import(process.argv[1]);
  console.log(JSON.stringify({ car: d.CAR_QUIPS, regions: { CARJACK: d.CARJACK, BAIL: d.BAIL, SCARED: d.SCARED, HONKED: d.HONKED },
    lists: { TIRED: d.TIRED, COP_HELLO: d.COP_HELLO, COP_HIT: d.COP_HIT }, carjack: d.COP_CARJACK }));""",
  (ROOT / 'src/game/dialogue.ts').as_uri()], stderr=subprocess.DEVNULL))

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
    # (how high his head is)
    HEAD = "() => +(B.body.tall * B.look.tall).toFixed(2)"
    g.ev("() => { const G = kseft.game, p = G.player, b = G.peds.list.find((q) => q.bum); window.B = b; p.place(b.x + 5, b.z); G.snapCamera(); T.clean(); LOG.length = 0; T.tick(420); }")
    said = g.ev("() => LOG.filter((l) => l.v === 'bezdak').map((l) => l.text)")
    check("he asks when you come by", said, said[:2])
    sits = g.ev(HEAD)
    g.ev("() => { kseft.game.peds.list = kseft.game.peds.list.filter((q) => q.bum || Math.hypot(q.x - B.x, q.z - B.z) > 8); }")
    g.shot("s1-beggar")
    g.ev("() => { const G = kseft.game, p = G.player; p.x = B.x + 2; p.z = B.z; G.focus.clear(); T.tick(2); G.focus.openTalk(); T.tick(1); kseft.panels.update(); }")
    opts = g.ev("() => [...document.querySelectorAll('#t-asks button')].map((b) => b.textContent)")
    check("five things to say to him", len(opts) == 5, opts)
    g.ev("() => T.tick(40)")
    stands = g.ev(HEAD)
    check("he really sits on the ground, and stands up when he is spoken to", sits < 1.4 and stands > 2, [sits, stands])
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
      window.A = a; window.BB = b; LOG.length = 0; const states = [], why = []; let meeting = null; for (let i = 0; i < 1500; i++) { T.tick(1); const m = G.street.meeting; if (!meeting && m && (m.a === a || m.b === a)) meeting = m; if (i === 60) { states.push(a.state, b.state); why.push(look()); } }
      states.push(a.state, b.state); why.push(look()); const theirs = LOG.filter((l) => l.v.startsWith('strejc') || l.v.startsWith('tetka')).map((l) => [+l.t.toFixed(1), l.v, l.text]);
      return [states, theirs, why, theirs.filter((l) => meeting && meeting.lines.includes(l[2]))]; }""")
    states, lines, why, talk = r
    met = states[:2] == ['chat', 'chat'] and len(lines) >= 3
    check("two people stop for a word", met, lines[:6])
    if not met:
        print('     after a second:', why[0])
        print('     at the end:    ', why[1])
    # (only the lines of that one talk: what either of them says afterwards, jumping from a car or muttering, is no turn in it)
    check("they take turns", len(talk) > 1 and all(talk[i][1] != talk[i + 1][1] for i in range(len(talk) - 1)), [l[1] for l in talk])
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


def repeats(g):
    """what is heard again and again does not come round too soon"""
    lists = {**{f'CAR_QUIPS.{car}': lines for car, lines in TEXTS['car'].items()},
             **{f'{name}.{region}': lines for name, by in TEXTS['regions'].items() for region, lines in by.items()}, **TEXTS['lists']}
    short = {name: len({json.dumps(line) for line in lines}) for name, lines in lists.items()}
    short = {name: n for name, n in short.items() if n < 6}
    check("the short lists have six lines or more", not short, short)
    g.ev(SETUP)
    g.ev(STAGE)
    g.pg.tap("#new")
    g.step(0.5)

    said = g.ev("""() => { S.empty(); const G = kseft.game, p = G.player, out = []; G.street.reset();
      for (let i = 0; i < 6; i++) { G.vehicles = []; G.spawnVehicle('hasici', p.x + 2.5, p.z, -Math.PI / 2); T.tick(1); G.toasts = []; p.toggleCar(); out.push(G.toasts.at(-1)?.text); T.tick(60); p.vehicle = null; p.place(236, 246); }
      return out; }""")
    check("six fire engines, six different remarks", len(said) == 6 and all(said) and len(set(said)) == 6, said)

    # (a few times over, each time with nothing heard yet: one lucky round proves little)
    rounds = g.ev("""() => { const G = kseft.game, out = [];
      const ask = (q, id) => { G.focus.near = q; G.focus.talker = null; G.focus.openTalk(); const hello = G.fx.bubbles.at(-1)?.text; T.tick(1); G.focus.ask(id); const answer = G.dialog.lines.at(-1).text; while (G.dialog) G.advanceDialog(); T.tick(30); return [hello, answer]; };
      for (let n = 0; n < 5; n++) { S.empty(); kseft.renderer.updateCamera(G.frame()); G.street.reset(); const q = S.man(1.5, 0, true), times = [];
        for (let i = 0; i < 4; i++) { G.street.said = null; times.push(ask(q, 'copTime')[1]); }
        const hellos = []; for (let i = 0; i < 6; i++) { G.street.said = null; hellos.push(ask(q, 'copHello')); }
        out.push([times, hellos]); }
      return out; }""")
    times = [r[0] for r in rounds]
    check("the time four times, four different answers", all(len(set(t)) == 4 for t in times), times[:2])
    strip = lambda text: text.split('> ')[-1]
    same = [h for r in rounds for h in r[1] if not h[0] or strip(h[0]) == strip(h[1])]
    check("his good day is not answered with the greeting just said", not same, same[:3])

    r = g.ev("""(lines) => { S.empty(); const G = kseft.game, p = G.player; G.wanted.clear(); G.street.reset(); const v = G.spawnVehicle('policie', p.x + 2.5, p.z, -Math.PI / 2); v.driver = 'cop';
      // two more of them right there, with plenty to shout about
      G.wanted.setStars(2); const others = [S.man(-5, 2, true), S.man(5, 3, true)]; T.tick(1); LOG.length = 0; G.fx.bubbles = []; G.street.reset();
      p.toggleCar(); const q = G.peds.list.at(-1), mine = LOG.find((l) => lines.includes(l.text)); if (!mine) return [!!p.vehicle, null, LOG.map((l) => l.text)];
      const own = mine.v === (q.actor % 2 ? 'cop2' : 'cop'), words = mine.text.replace(/<[^>]*> */g, ''), up = () => G.fx.bubbles.some((b) => b.text === words), bubble = up();
      for (const c of others) { c.state = 'walk'; c.grab = 0; }
      // (never mind the pause the police keep between two shouts: only the turn to talk may stop this one)
      G.wanted.shoutAgain = 0; G.wanted.holler('Stůj!', () => ({ x: p.x + 3, y: 2.6, z: p.z })); T.tick(60);
      return [!!p.vehicle, [q.cop, own, bubble, up()], LOG.map((l) => l.text)]; }""", TEXTS['carjack'])
    check("an officer thrown out of his car says so in his own voice", r[0] and r[1] and r[1][:3] == [True, True, True], r)
    check("and the others do not shout him down", r[1] and r[1][3] and len(r[2]) == 1, r[2])

    # the hero sits in the stolen car and does not move: time to get a thumb on the gas
    r = g.ev("""() => { S.empty(); const G = kseft.game, p = G.player; G.wanted.clear(); G.over = null; p.vehicle = null; p.place(236, 246); G.vehicles = []; G.street.reset(); const v = G.spawnVehicle('policie', p.x + 2.5, p.z, -Math.PI / 2); v.driver = 'cop';
      p.toggleCar(); const q = G.peds.list.at(-1), first = q.state; T.tick(150); const early = !!G.over; T.tick(210); return [first, early, G.over && G.over.kind]; }""")
    check("the officer on the ground gives a moment, then he can arrest", r == ['down', False, 'police'], r)
    thrown(g)
    no_errors(g)


THROWN = """() => {
  const k = window.kseft, G = k.game, p = G.player, { col, surf } = G.city;
  // the south wall of a house with a yard as good as empty in front of it
  const yard = (x, z) => { for (let d = 0.6; d < 9; d += 0.4) for (let e = -7; e <= 7; e += 0.5) if (col.solid(x + e, z + d, 0.3)) return false; return true; };
  const wall = col.boxes.map((b) => ({ x: (b.x0 + b.x1) / 2, z: b.z1, wide: b.x1 - b.x0, deep: b.z1 - b.z0 })).find((b) => b.wide > 9 && b.deep > 9 && b.z > 100 && b.z < 700 && surf[Math.floor(b.z - 2) * 800 + Math.floor(b.x)] !== 5 && yard(b.x, b.z));
  const [fx, , fz] = G.city.fountains[0];
  window.O = {
    at: wall,
    /** the car stands so many metres from the wall, its nose to the east (the wall on its left) or to the west */
    wall: (gap, a, type = 'policie', others = []) => O.out(type, wall.x, wall.z + gap + 0.93, a, others),
    fountain: (gap) => O.out('policie', fx, fz + 5.35 + gap + 0.93, 0),
    /** he takes the car from whoever sits in it; what is under that one a moment later: his feet, his belly, his chest and his head */
    out(type, x, z, a, others = []) { S.empty(); Object.assign(G, { vehicles: [], over: null, dialog: null }); G.wanted.clear(); G.street.reset(); p.vehicle = null; p.place(x, z); G.snapCamera();
      const v = G.spawnVehicle(type, x, z, a), turn = a ? -1 : 1; v.driver = type === 'policie' ? 'cop' : 'ai'; const rest = others.map(([dx, dz]) => G.spawnVehicle('kuna', x + dx * turn, z + dz, a));
      p.toggleCar(); const q = G.peds.list.at(-1); T.tick(type === 'policie' ? 70 : 60); O.q = q;
      const on = [-0.9, 0, 0.7, 1.35].map((l) => [q.x + Math.cos(q.a) * l, q.z + Math.sin(q.a) * l]).slice(0, q.state === 'down' ? 4 : 2).map(([x, z]) => (v.distanceTo(x, z) < 0.2 ? 'his car' : rest.some((o) => o.distanceTo(x, z) < 0.2) ? 'a car' : surf[Math.floor(z) * 800 + Math.floor(x)] === 5 ? 'water' : col.solid(x, z, 0.1) ? 'a wall' : ''));
      O.open = v.doors.map((d) => d.open > 0.3); O.car = v;
      const dx = (q.x - x) * turn, dz = (q.z - z) * turn; return [q.state, Math.abs(dz) > Math.abs(dx) ? (dz < 0 ? 'left' : 'right') : dx < 0 ? 'back' : 'front', on.filter(Boolean).join()]; },
    /** how much of him lies under words */
    under() { k.renderer.render(G.frame()); for (let i = 0; i < 20; i++) k.hud.update(1 / 60); const said = S.boxes('.bubble'); return [said.length, [-0.9, 0, 0.7, 1.35].map((l) => k.renderer.toScreen(O.q.x + Math.cos(O.q.a) * l, 0.3, O.q.z + Math.sin(O.q.a) * l)).filter((e) => said.some((r) => e.x > r.l && e.x < r.r && e.y > r.t && e.y < r.b)).length]; },
  };
}"""


def thrown(g):
    """whoever is thrown out of his car lies where he can be seen: not in a wall, not in the water and not under a car"""
    g.ev(THROWN)
    r = g.ev("() => [3.5, 0.1, 0.4, 0.8, 1.5].map((gap) => O.wall(gap, 0))")
    check("out of the driver's door, and with a wall there out of the other one", r == [['down', 'left', '']] + [['down', 'right', '']] * 4, r)
    r = g.ev("() => [0.1, 0.4, 0.8, 1.5].map((gap) => O.wall(gap, Math.PI))")
    check("a wall on the other side is no matter", r == [['down', 'left', '']] * 4, r)
    r = g.ev("() => [0.1, 0.6].map((gap) => O.fountain(gap))")
    check("by the fountain he stays dry", r == [['down', 'right', '']] * 2, r)
    r = g.ev("() => [[[0, -2.6], [0, 2.6]], [[0, -2.6], [0, 2.6], [-5, 0]]].map((others) => O.wall(4, 0, 'policie', others))")
    check("between two cars he flies over the boot, with a third one behind over the bonnet", r == [['down', 'back', ''], ['down', 'front', '']], r)
    r = g.ev("() => [O.wall(3.5, 0, 'kuna'), O.wall(0.3, 0, 'kuna'), O.wall(0.3, Math.PI, 'kuna')]")
    check("any other driver runs away from a wall as well", r == [['flee', 'left', ''], ['flee', 'right', ''], ['flee', 'left', '']], r)
    r = g.ev("""() => { const near = [[0, -2.6], [0, 2.6]]; return [[3.5, 0], [0.4, 0], [0.4, Math.PI], [4, 0, 'policie', near], [3.5, 0, 'kuna'], [0.3, 0, 'kuna']].map((a) => { const side = O.wall(...a)[1], open = O.open, v = O.car; T.tick(120); const waits = v.doors.map((d) => d.open > 0.1);
      const poll = k.input.poll; k.input.poll = () => { k.input.gas = 1; }; let t; for (t = 0; v.ajar && t < 200; t++) T.tick(1); k.input.poll = poll; return [side, open.indexOf(true), open.join() === waits.join(), t < 90]; }); }""".replace('k.input', 'kseft.input'))
    check("he goes through an open door, the one on his side (over the boot it is the driver's), and it stays open until the car drives off",
          r == [['left', 0, True, True], ['right', 1, True, True], ['left', 0, True, True], ['back', 0, True, True], ['left', 0, True, True], ['right', 1, True, True]], r)
    r = g.ev("() => [[3.5, 0], [0.4, 0], [3.5, Math.PI]].map(([gap, a]) => { O.wall(gap, a); return O.under(); })")
    check("and does not lie under his own words", r == [[1, 0]] * 3, r)


DOORS = """() => {
  const k = window.kseft, G = k.game, p = G.player, I = k.input, { col } = G.city, audio = G.audio, WIDE = 1.15;
  const shape = { kuna: [0.87, 1.42, 0.89], jezevec: [1.02, 1.21, 0.93], policie: [1.02, 1.21, 0.93], taxi: [1.02, 1.21, 0.93] };
  window.BANGS = 0; const door = audio.door.bind(audio); audio.door = (...a) => { BANGS++; return door(...a); };
  /** what the thumbs do */
  let thumbs = {};
  I.poll = () => Object.assign(I, { moveX: 0, moveZ: 0, run: false, shoot: false, gas: 0, brake: 0, steer: 0, handbrake: false }, thumbs);
  window.C = {
    hold(what) { thumbs = what; },
    /** he sits in such a car, alone in an empty street */
    car(type = 'jezevec', x = 236, z = 246, a = 0) { S.empty(); Object.assign(G, { vehicles: [], over: null, dialog: null }); G.traffic.update = () => {}; G.wanted.clear(); G.wanted.spawn = () => {}; C.hold({}); p.vehicle = null; p.place(x, z, a); const v = G.spawnVehicle(type, x, z, a); G.enterNow(v); G.snapCamera(); T.tick(3); BANGS = 0; return (window.V = v); },
    open: () => V.doors.map((d) => +d.open.toFixed(2)),
    /** how far he is seen from where he is */
    off: () => +Math.hypot(p.body.dx, p.body.dz, p.body.dy).toFixed(2),
    /** seconds until both doors are shut, or null */
    shut(seconds = 5) { for (let i = 0; i <= seconds * 60; i++) { if (!V.ajar) return +(i / 60).toFixed(2); T.tick(1); } return null; },
    /** does a door stick into something? */
    pokes() { const [front, long, outer] = shape[V.type], c = Math.cos(V.a), s = Math.sin(V.a); return V.doors.some((d, side) => d.open > 0 && [0.5, 0.75, 1].some((q) => { const a = d.open * WIDE, f = front - Math.cos(a) * long * q, r = (side ? 1 : -1) * (outer + Math.sin(a) * long * q), x = V.x + c * f - s * r, z = V.z + s * f + c * r; return col.solid(x, z, 0.01) || G.vehicles.some((o) => o !== V && o.distanceTo(x, z) <= 0); })); },
  };
}"""


def doors(g):
    """car doors: they open and shut, whoever is in a hurry leaves them open, and nobody ever waits for them"""
    g.ev(SETUP)
    g.ev(STAGE)
    g.ev(THROWN)
    g.pg.tap("#new")
    g.step(2)
    r = g.ev("() => { const all = kseft.game.vehicles; return [all.length > 10, all.filter((v) => v.ajar).length]; }")
    check("cars that stand about or drive by have their doors shut", r == [True, 0], r)
    g.ev(DOORS)

    # ---- getting out ----
    r = g.ev("""() => { const G = kseft.game, p = G.player; C.car(); p.exit(); const out = { on_foot: !p.vehicle, spot: [+(p.x - V.x).toFixed(1), +(p.z - V.z).toFixed(1)] }; T.tick(1); out.sits = [C.off(), +p.body.inside.toFixed(1)]; T.tick(17); out.at300 = C.open(); T.tick(10); out.stands = [C.off(), p.body.inside]; out.shut = +(28 / 60 + C.shut()).toFixed(2); out.bangs = BANGS; return out; }""")
    check("in no hurry he climbs out by his own door and it bangs shut behind him, all in less than a second", r['on_foot'] and r['spot'][1] < -1.4 and r['sits'][0] > 1 and r['sits'][1] == 1 and r['at300'][0] > 0.95 and r['at300'][1] == 0 and r['stands'] == [0, 0] and 0.6 < r['shut'] < 1 and r['bangs'] == 1, r)
    r = g.ev("""() => { const p = kseft.game.player; C.car(); C.hold({ moveX: 0, moveZ: -1 }); p.exit(); const z = p.z; T.tick(15); const went = +(z - p.z).toFixed(2); return { went, shut: +(0.25 + C.shut()).toFixed(2), bangs: BANGS, far: +(z - p.z).toFixed(1) }; }""")
    check("the stick works at once, and the door shuts behind him by itself", r['went'] > 0.9 and r['shut'] < 1 and r['bangs'] == 1 and r['far'] > 3, r)
    r = g.ev("""() => { const G = kseft.game, p = G.player, out = {}; const leaves = (name, before, after = () => {}) => { C.car(); before(); p.exit(); after(); T.tick(300); out[name] = [C.open()[0], BANGS]; G.wanted.clear(); };
      leaves('police', () => G.wanted.setStars(1)); leaves('runs', () => C.hold({ moveZ: -1, run: true })); leaves('runs a moment later', () => {}, () => { T.tick(20); C.hold({ moveZ: -1, run: true }); }); leaves('rolls', () => { V.vx = 6; }); leaves('burns', () => { V.burn = 99; }); return out; }""")
    check("with the police after him, running, out of a car that rolls or burns he leaves it wide open", all(v == [1, 0] for v in r.values()) and len(r) == 5, r)

    # ---- and back again ----
    r = g.ev("""() => { const G = kseft.game, p = G.player; C.car(); C.hold({ moveZ: -1, run: true }); p.exit(); T.tick(60); C.hold({}); T.tick(1200); const still = C.open(); p.place(V.x, V.z - 2, 0); p.toggleCar(); const at = !!p.vehicle; T.tick(1); const shown = G.doors.boarding.length; return [still, at, shown, C.shut(), BANGS]; }""")
    check("when he comes back it is still open, and shuts after him", r[0] == [1, 0] and r[1] and r[2] == 1 and r[3] < 0.8 and r[4] == 1, r)
    r = g.ev("""() => { const p = kseft.game.player, out = []; for (const [dx, dz] of [[-0.5, -1.6], [0, 1.6], [-3, 0.2], [3, -0.2]]) { C.car(); p.vehicle = null; V.driver = 'none'; p.place(V.x + dx, V.z + dz, 0); p.toggleCar(); T.tick(10); const open = C.open(); out.push([open[0] > 0.3, open[1] > 0.3, C.shut() < 0.9, BANGS]); } return out; }""")
    check("he gets in by the nearer door", r == [[True, False, True, 1], [False, True, True, 1], [True, False, True, 1], [True, False, True, 1]], r)
    r = g.ev("""() => { const G = kseft.game, p = G.player, out = []; for (const walks of [false, true]) { C.car(); if (walks) { p.vehicle = null; V.driver = 'none'; p.place(V.x - 1, V.z - 1.7, 0); p.toggleCar(); } C.hold({ gas: 1 }); const x = V.x; T.tick(45); out.push([+(V.x - x).toFixed(3), +V.speed.toFixed(3)]); } return [out, C.shut()]; }""")
    check("a foot on the gas works from the first moment, as if there were no doors", r[0][0] == r[0][1] and r[0][0][0] > 2 and r[1] is not None, r)
    r = g.ev("""() => { const G = kseft.game, p = G.player; C.car(); C.hold({ moveZ: -1, run: true }); p.exit(); T.tick(60); C.hold({}); p.place(V.x, V.z + 2, 0); p.toggleCar(); T.tick(120); const waits = C.open(); C.hold({ gas: 1 }); const t = C.shut(); return [waits, t, +V.speed.toFixed(1)]; }""")
    check("a door left open bangs shut as the car drives off", r[0] == [1, 0] and r[1] and r[1] < 1 and 2 < r[2] < 8, r)
    r = g.ev("""() => { const G = kseft.game, p = G.player, out = []; for (const stars of [0, 1]) for (const after of [1, 3, 8, 15]) { C.car(); p.vehicle = null; V.driver = 'none'; p.place(V.x, V.z + 1.6, 0); G.wanted.setStars(stars); p.toggleCar(); T.tick(after); const got_in = !!p.vehicle; p.exit(); T.tick(90); out.push([got_in, ...C.open()]); G.wanted.clear(); } return out; }""")
    check("in by the right-hand door and straight out again: that one shuts too, and in a hurry only the one he left by stays open", r == [[True, 0, 0]] * 4 + [[True, 1, 0]] * 4, r)

    # ---- where there is no room ----
    r = g.ev("""() => { const G = kseft.game, p = G.player, out = [], at = O.at; for (const type of ['kuna', 'jezevec']) for (const gap of [0.1, 0.3, 0.6, 0.9, 1.3]) { C.car(type, at.x, at.z + gap + (type === 'kuna' ? 0.89 : 0.93)); G.doors.open(V, 0); let pokes = false, most = 0; for (let i = 0; i < 40; i++) { T.tick(1); pokes ||= C.pokes(); most = Math.max(most, V.doors[0].open); }
        p.exit(); T.tick(40); out.push([gap, +most.toFixed(2), pokes || C.pokes(), p.z > V.z ? 'right' : 'left', G.city.col.solid(p.x, p.z, 0.3)]); } return out; }""")
    check("by a wall a door only opens as far as it can, and with no room there he gets out on the other side", all(not poke and not stuck for _, _, poke, _, stuck in r) and [q[3] for q in r] == ['right', 'right', 'right', 'right', 'left'] * 2 and all(r[i][1] < r[i + 1][1] for i in (0, 1, 2, 3, 5, 6, 7, 8)), r)
    r = g.ev("""() => { const G = kseft.game, p = G.player, out = []; for (const gap of [0.4, 0.8, 1.4]) { C.car('kuna'); G.spawnVehicle('kuna', 236, 246 - 1.78 - gap, 0); G.doors.open(V, 0); let pokes = false; for (let i = 0; i < 30; i++) { T.tick(1); pokes ||= C.pokes(); } out.push([C.open()[0] < 1, pokes]); } return out; }""")
    check("nor does it go into the car beside", r == [[True, False]] * 3, r)

    # ---- everybody else ----
    r = g.ev("""() => { const G = kseft.game, p = G.player, out = {}; C.car('kuna'); p.exit(true); p.place(230, 240); V.driver = 'ai'; V.doors.forEach((d) => { d.open = d.stays = 0; }); G.bail(V); const q = G.peds.list.at(-1); T.tick(2); out.bails = [q.body.inside > 0.9, Math.hypot(q.body.dx, q.body.dz) > 0.8]; T.tick(90); out.driver = C.open();
      C.car('policie'); p.exit(true); p.place(230, 240); V.driver = 'cop'; V.shut(); const cop = G.wanted.letOut(V, {}); T.tick(90); out.officer = [C.open(), cop.cop]; V.vx = 9; T.tick(30); out.drives = C.open(); return out; }""")
    check("a driver who has had enough and an officer who jumps out leave theirs open, and the patrol car shuts it on the way", r == {'bails': [True, True], 'driver': [1, 0], 'officer': [[0, 1], True], 'drives': [0, 0]}, r)
    r = g.ev("""() => { const G = kseft.game, ms = G.missions, out = {}; C.car('taxi'); ms.fare = null; ms.taxiWait = 0; T.tick(2); const q = ms.fare.ped; Object.assign(q, { x: V.x - 1, z: V.z + 4 }); G.peds.list = [q]; BANGS = 0; T.tick(1); out.gone = !G.peds.list.length; let most = [0, 0]; const look = (n) => { most = [0, 0]; for (let i = 0; i < n; i++) { T.tick(1); most = most.map((m, j) => Math.max(m, V.doors[j].open)); } }; look(90); out.in = [most, C.open()];
      ms.fare.to = { ...ms.fare.to, x: V.x, z: V.z }; look(90); out.out = [most, C.open()]; out.same = G.peds.list.at(-1).look === q.look; return out; }""")
    check("the customer of a taxi uses the other door, shuts it, and is the same one when he gets out", r == {'gone': True, 'in': [[0, 1], [0, 0]], 'out': [[0, 1], [0, 0]], 'same': True}, r)
    r = g.ev("""() => { const G = kseft.game, p = G.player, at = G.city.places.lakovna; C.car('kuna', at.x, at.z); G.doors.open(V, 0); G.doors.open(V, 1); T.tick(20); const open = C.open(); p.money = 1000; V.health = 50; T.tick(2); return [open, C.open(), p.money]; }""")
    check("the paint shop gives it back with its doors shut", r == [[1, 1], [0, 0], 700], r)
    no_errors(g)


SIDE = """() => {
  const k = window.kseft, G = k.game, p = G.player, ms = G.missions;
  window.D = {
    /** everything drawn over the town just now. Of a headline only the words, it fades out at the ends */
    seen(what = '#controls .btn, #pause, #radar, #stats, #weapons, #objective, #status, #ticker, #lyric, .toast, #banner-title, #banner-sub, #talk') {
      return [...document.querySelectorAll(what)].filter((e) => getComputedStyle(e).visibility !== 'hidden').map((e) => { const r = e.getBoundingClientRect(); return { what: e.id || e.className, l: r.left, t: r.top, r: r.right, b: r.bottom, disc: e.matches('.btn:not(#btn-talk), #pause, #radar') }; }).filter((q) => q.b > q.t); },
    /** do two of them touch? Round ones only with their discs */
    hit(a, b) {
      const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (w < 0.5 || h < 0.5) return false;
      const [x, y, d] = a.disc ? [(a.l + a.r) / 2, (a.t + a.b) / 2, (a.r - a.l) / 2] : [0, 0, 0], [u, v, e] = b.disc ? [(b.l + b.r) / 2, (b.t + b.b) / 2, (b.r - b.l) / 2] : [0, 0, 0];
      if (d && e) return Math.hypot(x - u, y - v) < d + e;
      const far = (x, y, q) => Math.hypot(Math.max(q.l - x, 0, x - q.r), Math.max(q.t - y, 0, y - q.b));
      return d ? far(x, y, b) < d : e ? far(u, v, a) < e : true;
    },
    /** what lies over what, and what sticks out of the display */
    mess() { const all = D.seen(); return all.flatMap((a, i) => [...all.slice(i + 1).filter((b) => D.hit(a, b)).map((b) => a.what + ' x ' + b.what), ...(a.l < 0 || a.t < 0 || a.r > innerWidth || a.b > innerHeight ? [a.what + ' off'] : [])]); },
    /** buttons too small for a thumb, or with something else in the way of it */
    lost() { return [...document.querySelectorAll('#controls .btn, #pause, #weapons button')].filter((e) => { const r = e.getBoundingClientRect(); return r.height && (Math.min(r.width, r.height) < 43.9 || !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))); }).map((e) => e.id || 'weapon ' + e.dataset.slot); },
    /** a cutout of the display on either side */
    cut(px) { for (const side of ['--l', '--r']) document.documentElement.style.setProperty(side, px + 'px'); },
    hud(n) { for (let i = 0; i < n; i++) { const f = G.frame(); f.shakeX = f.shakeZ = 0; k.renderer.updateCamera(f); k.hud.update(1 / 60); k.panels.update(); } },
    /** by how much what the game thinks a bubble measures differs from what it does */
    off() { return [...k.hud.bubbles.values()].map((q) => Math.max(Math.abs(q.w - q.el.offsetWidth), Math.abs(q.h - q.el.offsetHeight))); },
    car() { const v = p.vehicle, c = Math.cos(v.a), s = Math.sin(v.a), q = [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [0, 1.6].map((y) => [i * v.spec.len / 2, j * (v.spec.wid / 2 + 0.2), y]))).map(([l, w, y]) => k.renderer.toScreen(v.x + c * l - s * w, y, v.z + s * l + c * w)), x = q.map((e) => e.x), y = q.map((e) => e.y);
      return { l: Math.min(...x), t: Math.min(...y), r: Math.max(...x), b: Math.max(...y) }; },
    /** he goes four ways at four speeds, the camera as far ahead of him as it ever wants to look (really it lags behind that), and says something each time: what is over his car, and words nobody can read */
    ways(text) { const v = p.vehicle, over = {}, lost = []; for (const kmh of [0, 43, 72, 100]) for (const [way, x, z] of [['up', 0, -1], ['down', 0, 1], ['right', 1, 0], ['left', -1, 0]]) {
        const s = kmh / 3.6, lead = Math.min(15, s * 0.42), name = way + ' ' + kmh; Object.assign(v, { a: Math.atan2(z, x), vx: x * s, vz: z * s }); G.camX = v.x + x * lead; G.camZ = v.z + z * lead; G.span = 30 + Math.min(20, s * 0.6);
        G.fx.bubbles = []; D.hud(1); G.street.reset(); G.tonda(text, 3); D.hud(30); const car = D.car(), said = D.seen('.bubble'), under = [...D.seen(), ...said].filter((q) => D.hit(car, q)).map((q) => q.what);
        if (under.length) over[name] = under; if (said.length !== 1 || said.some((q) => q.l < 0 || q.t < 0 || q.r > innerWidth || q.b > innerHeight || D.seen('#stats, #radar, #pause, #objective, #status, #ticker, #lyric, .toast').some((o) => D.hit(o, q)))) lost.push(name); }
      return [over, lost]; },
    /** every weapon, wanted, hurt and out of breath, after a kebab, on a job against the clock, with news on the radio and two notices, and a song under it all */
    all(long) { for (const w of ['carp', 'pistol', 'smg', 'shotgun', 'molotov', 'rocket']) if (!G.arms.has(w)) G.arms.give(w); G.arms.select('paint'); G.gas.charges = 2; G.wanted.setStars(3); Object.assign(p, { armor: 60, money: 123456 });
      ms.objective = long ? 'Zastav autem u rakve a nalož strejdu' : 'Odvez strejdu na hřbitov (jemně!)'; ms.target = { x: 400, z: 100 }; ms.timer = 142; ms.status = () => long ? 'Strejda je na silnici! · spadl 3×' : 'Popruhy: 80 %';
      G.audio.radio.caption = () => 'v noci chrápe tak, že se nám v kuchyni třesou skla,'; G.ticker = { text: long ? 'Policie varuje před mužem, který útočí vlastním zadkem. Nepřibližujte se a nezapalujte sirky.' : 'Policie hledá muže v bundě. Našli tři, ani jeden to není.', t: 60 };
      G.toasts = []; G.message('Kuna 1.2 · Rádio chytá jenom sračky.', 'info'); G.message(long ? 'Starosta má alarm napojený na služebnu! Setřes policajty.' : 'Zdarma to není, vole', 'bad'); D.hud(15); },
    on() { return D.seen('#objective, #status, #ticker, #lyric, .toast, #banner-title').map((q) => q.what.split(' ')[0]).join(' '); },
  };
}"""


def driving(g):
    """a phone on its side with everything on the display at once: nothing lies over anything, and least of all over the hero and his car"""
    g.ev(SETUP)
    g.ev(STAGE)
    g.ev(SIDE)
    # (things fly in, and they are measured where they land)
    g.pg.add_style_tag(content='* { animation: none !important; }')
    g.pg.tap("#new")
    g.step(0.5)
    size = g.pg.viewport_size
    way = f"{size['width']} x {size['height']}"

    # on foot, somebody to talk to next to him
    g.ev("() => { S.empty(); S.man(1.6, 0); T.tick(2); D.all(); }")
    r = g.ev("() => [D.on(), D.mess(), D.lost()]")
    # (the smallest ones have room for one notice only)
    notices = 'toast' if size['height'] < 350 else 'toast toast'
    check(way + " on foot: nothing lies over anything, and there is room for thumbs", r == [f'objective status ticker {notices}', [], []], r)
    g.shot(f's4-foot-{size["width"]}')
    r = g.ev("""() => { const G = kseft.game; G.focus.openTalk(); D.hud(20); const at = kseft.renderer.toScreen(G.player.x, 1, G.player.z), him = { l: at.x - 12, r: at.x + 12, t: at.y - 15, b: at.y + 15 }, out = [D.seen('#talk').length, D.mess(), D.seen().filter((q) => D.hit(q, him)).map((q) => q.what)]; G.focus.closeTalk(); D.hud(20); return out; }""")
    check(way + " on foot: he sees himself beside the questions, and nothing lies over them", r == [1, [], []], r)
    r = g.ev("""() => { const G = kseft.game, out = []; for (const [title, sub, time] of [['PŮLNOC!', 'Šťastný nový rok, ten starý už tě měl dost!', 142], ['ÚKOL SPLNĚN', 'Poslední jízda strejdy Lojzy · +2 000 Kč', null]]) {
      Object.assign(G.missions, { timer: time, status: null }); G.banner = { title, sub, kind: 'good', t: 9 }; D.hud(2); const head = kseft.renderer.toScreen(G.player.x, 1.9, G.player.z).y; out.push([D.on(), D.mess(), head - Math.max(...D.seen('#banner').map((q) => q.b)) > 5]); }
      G.banner = null; return out; }""")
    check(way + " on foot: a headline takes the place of the goal, never of the time, and is over nobody's head",
          r == [[f'status ticker {notices} banner-title', [], True], [f'ticker {notices} banner-title', [], True]], r)
    if size['height'] < 350:
        r = g.ev("""() => { const G = kseft.game; D.all(true); G.toasts = []; G.message('Starosta má alarm napojený na služebnu! Setřes policajty.', 'bad'); G.message('Strejda vypadl z rakve a leží na silnici. Nalož ho, než si ho někdo všimne.', 'bad'); D.hud(15); return [D.on(), D.mess().filter((m) => m.includes('toast') || m.includes('ticker'))]; }""")
        check(way + " on foot: two long notices do not lie over a long piece of news", r == ['objective status ticker toast', []], r)

    # he gets in while somebody is still talking
    for i in 0, 1:
        g.ev("(i) => { S.empty(); const G = kseft.game, p = G.player; G.vehicles = []; G.spawnVehicle('kuna', p.x + 2.2, p.z, -Math.PI / 2); T.tick(2); G.toasts = []; G.street.reset(); G.tonda(S.LONG[i], 30); D.hud(20); }", i)
        g.pg.tap('#btn-enter')
        g.step(0.5)
        r = g.ev("() => { D.hud(40); if (!kseft.game.player.vehicle) return null; const car = D.car(), said = D.seen('.bubble'); return [said.length, said.filter((q) => D.hit(car, q)).length]; }")
        check(way + f" getting in while line {i} is being said: the words make way for the car", r == [1, 0], r)
        measured = lambda: g.ev("() => { D.hud(2); return [D.off(), [...document.querySelectorAll('.bubble')].map((e) => e.style.width)]; }")
        fits = lambda r: r[0] and max(r[0]) <= 1 and r[1] == [''] * len(r[1])
        g.pg.tap('#btn-enter')
        g.step(0.1)
        out = g.ev("() => !kseft.game.player.vehicle")
        r = measured()
        check(way + f" getting out while line {i} is being said: the words are measured anew", out and fits(r), [out, r])
        g.pg.set_viewport_size({'width': size['height'], 'height': size['width']})
        g.draw()
        r = measured()
        check(way + f" turning the phone while line {i} is being said: the words are measured anew", fits(r), r)
        g.pg.set_viewport_size(size)
        g.draw()
        r = measured()
        check(way + f" and turning it back with line {i}", fits(r), r)
        g.ev("() => { kseft.game.player.vehicle = null; }")

    # and in a car
    g.ev("""() => { S.empty(); const G = kseft.game, v = G.spawnVehicle('kuna', 236, 310, 0); G.player.place(v.x, v.z); G.enterNow(v); G.snapCamera(); T.clean(); T.tick(2); D.all(true); }""")
    r = g.ev("() => [D.on(), D.mess(), D.lost()]")
    check(way + " in a car: the news silences the song, of the notices only the last one, and nothing lies over anything", r == ['objective status ticker toast', [], []], r)
    g.pg.tap('#weapons button[data-slot="3"]')
    r = g.ev("() => { D.hud(2); return [kseft.game.arms.current, [...document.querySelectorAll('#weapons button')].filter((b) => b.offsetHeight).map((b) => b.dataset.slot).join('')]; }")
    check(way + " in a car: only weapons that work there, and a tap takes one", r == ['smg', '235'], r)
    g.ev("() => D.all(true)")
    r = g.ev("() => D.ways(S.LONG[0])")
    check(way + " in a car: whichever way he goes and however fast, he sees his car and what he says", r == [{}, []], r)
    g.ev("() => { kseft.game.ticker = null; D.hud(2); }")
    r = [g.ev("() => [D.on(), D.mess()]"), g.ev("() => D.ways(S.LONG[1])")]
    check(way + " in a car: after the news the song, and he sees his car", r == [['objective status lyric toast', []], [{}, []]], r)
    g.ev("() => { const G = kseft.game; G.banner = { title: 'Dolní Prdelice', sub: 'Tady sa mluví po našem.', kind: 'info', t: 9 }; D.hud(2); }")
    r = [g.ev("() => [D.on(), D.mess()]"), g.ev("() => D.ways(S.LONG[3])")]
    check(way + " in a car: under a headline the time runs on, and he sees his car", r == [['status lyric toast banner-title', []], [{}, []]], r)

    # a display with a cutout in it
    g.ev("() => { kseft.game.banner = null; D.cut(40); D.all(); }")
    r = [g.ev("() => [D.mess(), D.lost()]"), g.ev("() => D.ways('Kdo to tu parkuje, vole?')")]
    check(way + " with a cutout: the same in a car", r == [[[], []], [{}, []]], r)
    g.shot(f's4-car-{size["width"]}')
    g.ev("() => { const G = kseft.game; G.player.vehicle = null; S.empty(); S.man(1.6, 0); T.tick(2); D.all(); }")
    r = g.ev("() => [D.mess(), D.lost()]")
    check(way + " with a cutout: the same on foot", r == [[], []], r)
    no_errors(g)


run(t)
run(repeats)
run(doors)
run(words)
run(words, w=390, h=844)
for w, h in (568, 320), (640, 360), (800, 360), (844, 390), (915, 412):
    run(driving, w=w, h=h)
print('FAILED:' if failed else 'all passed', failed or '')
