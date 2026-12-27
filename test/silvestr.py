"""the last day of the year and the first one, by the calendar in the phone: rockets, what people say, midnight; nothing of it on any other day"""
import json, pathlib, subprocess
from h import run

ROOT = pathlib.Path(__file__).resolve().parent.parent
RECORDED = {(line['v'], line['text']) for line in json.loads((ROOT / 'voice/lines.json').read_text())}
TEXTS = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
  const d = await import(process.argv[1]);
  console.log(JSON.stringify({ chat: d.PARTY_CHAT, talks: d.PARTY_TALKS, news: d.PARTY_NEWS, tonda: d.PARTY_TONDA, midnight: d.MIDNIGHT }));""",
  (ROOT / 'src/game/dialogue.ts').as_uri()], stderr=subprocess.DEVNULL))
CHAT = {day: {text for lines in people.values() for text in lines} for day, people in TEXTS['chat'].items()}
TALKS = {day: [t['lines'] for t in talks] for day, talks in TEXTS['talks'].items()}
PARTY = set().union(*CHAT.values(), *(t for talks in TALKS.values() for t in talks), TEXTS['news'], TEXTS['tonda'], [TEXTS['midnight']])

SETUP = """(MIDNIGHT) => {
  const k = window.kseft, G = k.game, p = G.player;
  window.SAID = []; window.ALL = []; window.ROCKETS = 0; window.LIGHTS = []; window.SCARED = 0;
  // the simulation runs far faster than sound: write down who should say what and go on
  G.voices.say = (v, text) => { SAID.push([v, text]); ALL.push([v, text]); return null; };
  G.voices.speaking = () => false;
  const watch = (o, name, fn) => { const real = o[name].bind(o); o[name] = (...a) => { fn(...a); return real(...a); }; };
  watch(G.newYear, 'launch', () => { ROCKETS++; });
  watch(G.fx, 'flash', (x, z, r) => { if (r > 15) LIGHTS.push(G.time); });
  watch(G.peds, 'scare', () => { SCARED++; });
  watch(G.peds, 'gunfire', () => { SCARED++; });
  // nothing on wheels: people jump out of its way
  G.traffic.update = G.traffic.prewarm = G.rail.update = () => {}; G.rail.cars = [];
  Object.defineProperty(G.audio.radio, 'busy', { get: () => false });
  const free = () => { G.street.said = null; G.street.restUntil = 0; G.fx.bubbles = []; SAID.length = 0; };
  const PEOPLE = [['strejc', 'm'], ['tetka', 'f'], ['brnak', 'm'], ['mlada', 'f']];
  window.T = {
    /** the camera goes with the hero, or the rockets would not know what is on the display */
    run(seconds, fn = 'update') { for (let i = 0; i < seconds * 60; i++) { if (i % 20 === 0) k.renderer.updateCamera(G.frame()); G[fn](1 / 60); } },
    go(x, z, hour) { G.vehicles = []; G.over = G.banner = G.dialog = null; p.place(x, z); G.snapCamera(); G.clock = hour * 60; ROCKETS = SCARED = 0; SAID.length = LIGHTS.length = 0; },
    alone() { G.peds.list = []; G.peds.max = 0; G.peds.corners = []; G.peds.spots = [{ x: -999, z: -999, back: 1e9 }]; },
    /** every voice of the street mutters and is greeted so many times */
    people(times) { T.alone(); const mutter = [], hello = [];
      for (const [who, sex] of PEOPLE) for (let actor = 0; actor < 3; actor++) for (let i = 0; i < times; i++) {
        const q = G.peds.make(p.x + 2, p.z, false, sex, who); q.actor = actor; q.walk = G.city.walks[0]; G.peds.list = [q];
        free(); G.peds.chatter = 0; G.peds.update(1 / 60); mutter.push(SAID[0]);
        free(); G.focus.talker = null; G.focus.near = q; G.focus.openTalk(); hello.push(SAID[0]); G.focus.reset();
      } return [mutter, hello]; },
    /** an officer and the man who needs a smoke are not in the mood */
    grumps(times) { T.alone(); const out = []; for (let i = 0; i < times; i++) for (const kind of ['cop', 'bum']) {
        if (kind === 'cop') G.peds.make(p.x + 2, p.z, true); else G.peds.settle({ x: p.x + 2, z: p.z });
        const q = G.peds.list.pop(); free(); G.focus.talker = null; G.focus.near = q; G.focus.openTalk(); out.push(SAID[0]); G.focus.reset(); } return out; },
    /** two of them stop for a word, again and again, each time somebody else */
    talks(kinds, times) { T.alone(); const out = []; for (let i = 0; i < times; i++) {
        const [a, b] = kinds.map((kind, j) => G.peds.make(p.x + 3 + j * 1.4, p.z, false, PEOPLE[kind][1], PEOPLE[kind][0])); a.state = b.state = 'chat'; a.mate = b; b.mate = a;
        G.peds.list = [a, b]; free(); G.street.meeting = null; G.street.nextMeeting = 0;
        for (let n = 0; n < 60 * 60 && a.state === 'chat'; n++) { G.time += 1 / 60; G.street.converse(1 / 60); } out.push(SAID.slice()); } return out; },
    /** in a car with the radio on and nothing to report */
    news(times) { T.alone(); G.enterNow(G.spawnVehicle('kuna', p.x, p.z, 0)); G.audio.station = 0; free(); for (let i = 0; i < times; i++) { G.ticker = null; G.newsQueue = []; G.newsTimer = 0; G.time++; G.updateNews(1 / 60); } p.exit(true); return SAID.slice(); },
    /** a crowd on the square, and how it is */
    square(seconds) { G.wanted.clear(); T.go(368, 384, 21); G.peds.reset(); G.peds.max = 40; G.peds.prewarm(); SCARED = 0; T.run(seconds);
      const all = G.peds.list; return { crowd: all.length, rockets: ROCKETS, scared: SCARED, upset: all.filter((q) => !['walk', 'idle', 'chat', 'beg', 'talk'].includes(q.state)).length, hurt: all.filter((q) => q.hp < q.maxHp).length, health: p.health, heat: G.wanted.heat, tonda: SAID.filter((s) => s[0] === 'tonda').map((s) => s[1]) }; },
    /** far from the square when the clock strikes */
    midnight() { T.alone(); T.go(236, 310, 23.98); T.run(3); const b = G.banner; const said = SAID.filter((s) => s[0] === 'narr').map((s) => s[1]); T.run(19); const salvo = ROCKETS; T.run(5); ROCKETS = 0; T.run(10);
      return { title: b && b.title, sub: b && b.sub, said, salvo, after: ROCKETS, lights: LIGHTS.length, most: Math.max(0, ...LIGHTS.map((t) => LIGHTS.filter((o) => o >= t && o < t + 1).length)), health: p.health, heat: G.wanted.heat }; },
    /** the clock strikes while he is in hospital */
    hospital() { T.alone(); T.go(236, 310, 23.98); G.die(); let early = false, rockets = 0;
      const title = () => G.banner && G.banner.title;
      while (G.over) { T.run(0.1); if (G.over) { early = early || title() === 'PŮLNOC!'; rockets = ROCKETS; } }
      const after = title(); T.run(20); return { early, rockets, after, said: SAID.filter((s) => s[1] === MIDNIGHT).length }; },
    menu() { ROCKETS = 0; SAID.length = 0; G.clock = 1439.9; T.run(12, 'attract'); return [G.party, ROCKETS, SAID.length, G.banner, G.fx.keep]; },
  };
}"""

failed = []


def check(name, ok, extra=''):
    if not ok:
        failed.append(name)
    print(('ok   ' if ok else 'FAIL ') + name, extra)


def ordinary(g, day):
    g.ev("() => T.go(236, 244, 21)")
    said = sum(g.ev("() => T.people(8)"), []) + sum(g.ev("() => [...T.talks([0, 1], 6), ...T.talks([2, 3], 6)]"), []) + g.ev("() => T.news(30)")
    r, m = g.ev("() => T.square(12)"), g.ev("() => T.midnight()")
    check(f"{day}: not a word about it", len(said) > 200 and not [s for s in said if s[1] in PARTY], len(said))
    check(f"{day}: not a single rocket, not even at midnight", r['rockets'] == m['salvo'] == m['lights'] == 0 and not r['tonda'] and not m['title'] and not m['said'], [r, m])


def party(g, day, which):
    g.ev("() => T.go(236, 244, 21)")
    mutter, hello = g.ev("() => T.people(34)")
    for name, said in ('mutter about it', mutter), ('answer the button with it', hello):
        about = [s for s in said if s[1] in PARTY]
        check(f"{day}: every other time people {name}", 0.35 < len(about) / len(said) < 0.65 and {s[1] for s in about} == CHAT[which], f'{len(about)}/{len(said)}')
    check(f"{day}: an officer and the beggar do not", not [s for s in g.ev("() => T.grumps(20)") if s[1] in PARTY])
    for k, kinds in enumerate([[0, 1], [2, 3]] if which == 'silvestr' else [[1, 0], [2, 3]]):
        talks = [[s[1] for s in talk] for talk in g.ev("(kinds) => T.talks(kinds, 150)", kinds)]
        at = [i for i, talk in enumerate(talks) if talk == TALKS[which][k]]
        gaps = [b - a for a, b in zip(at, at[1:])]
        check(f"{day}: the talk of the day comes first, all of it", at and at[0] == 0, talks[0])
        # (seven every time would mean that it keeps jumping the queue)
        check(f"{day}: and then it waits its turn like any other", gaps and min(gaps) >= 7 and max(gaps) > 7, gaps)
    news = [s[1] for s in g.ev("() => T.news(90)")]
    check(f"{day}: its news come first, each once, and later among the others", set(news[:3]) == set(TEXTS['news']) and not set(news[3:20]) & set(TEXTS['news']) and set(news[20:]) & set(TEXTS['news']), news[:4])
    r = g.ev("() => T.square(40)")
    check(f"{day}: rockets fly over the square", r['rockets'] > 12, r['rockets'])
    check(f"{day}: nobody runs, nobody is hurt, nobody calls the police", r['crowd'] > 10 and not (r['scared'] or r['upset'] or r['hurt'] or r['heat']) and r['health'] == 100, r)
    check(f"{day}: Tonda says one thing about it", len(r['tonda']) == 1 and r['tonda'][0] in TEXTS['tonda'], r['tonda'])
    r = g.ev("""() => { const tonda = () => { const n = SAID.filter((s) => s[0] === 'tonda').length; SAID.length = 0; return n; }; T.alone(); T.go(368, 384, 21); T.run(20); const soon = tonda();
      kseft.game.time += 180; T.go(236, 310, 21); T.run(20); const away = tonda(); T.go(368, 384, 21); T.run(20); return [soon, away, tonda()]; }""")
    check(f"{day}: and another one three minutes later, when he is back there", r == [0, 0, 1], r)
    r = g.ev("() => T.midnight()")
    check(f"{day}: midnight strikes and the whole town lets go", r['title'] == 'PŮLNOC!' and r['sub'] == TEXTS['midnight'] and r['said'] == [TEXTS['midnight']] and r['salvo'] > 40 and r['after'] == 0 and r['health'] == 100 and r['heat'] == 0, r)
    check(f"{day}: no more than three great lights a second", r['lights'] > 20 and r['most'] <= 3, [r['lights'], r['most']])
    r = g.ev("() => T.hospital()")
    check(f"{day}: in hospital the headline waits until he is out, and comes once", not r['early'] and r['rockets'] > 0 and r['after'] == 'PŮLNOC!' and r['said'] == 1, r)


def t(g):
    g.ev(SETUP, TEXTS['midnight'])
    r = g.ev("() => T.menu()")
    check("30. 12.: a quiet menu", r == [None, 0, 0, None, None], r)
    g.pg.tap("#new")
    ordinary(g, '30. 12.')

    # the phone sleeps, wakes up a day later, and nobody starts the app anew
    g.day('2026-12-31')
    g.ev("() => kseft.pause()")
    g.pg.tap("#quit")
    r = g.ev("() => T.menu()")
    check("31. 12.: opening the menu is enough; rockets there, but no words and no midnight", r[0] == 'silvestr' and r[1] > 3 and r[2:] == [0, None, None], r)
    g.pg.tap("#continue")
    party(g, '31. 12.', 'silvestr')
    g.shot('n1-square')
    g.day('2027-01-01')
    g.ev("() => document.dispatchEvent(new Event('visibilitychange'))")
    check("1. 1.: so is coming back to the game", g.ev("() => [kseft.state, kseft.game.party]") == ['play', 'novyrok'])
    g.ev("() => kseft.play(true)")
    party(g, '1. 1.', 'novyrok')
    g.ev("() => { T.go(368, 384, 21); T.run(5); }")
    g.day('2027-01-02')
    g.ev("() => document.dispatchEvent(new Event('visibilitychange'))")
    r = g.ev("() => [kseft.game.party, kseft.game.fx.keep, kseft.game.newYear.flying.length]")
    check("2. 1.: it is over even in the middle of a rocket", r == [None, None, 0], r)
    ordinary(g, '2. 1.')
    g.day('2027-12-31')
    g.ev("() => kseft.play(true)")
    check("starting the game looks at the calendar as well", g.ev("() => kseft.game.party") == 'silvestr')

    # sound: a weak phone has to bear it
    r = g.ev("""() => { const a = kseft.audio, ctx = a.context, count = (fn) => { let n = 0; const names = ['createGain', 'createOscillator', 'createBiquadFilter', 'createBufferSource'];
        for (const f of names) ctx[f] = (...x) => { n++; return AudioContext.prototype[f].apply(ctx, x); }; a.last = {}; for (let i = 0; i < 20; i++) fn(); for (const f of names) delete ctx[f]; return n; };
      return [count(() => a.pop(10)), count(() => a.whizz(10)), count(() => a.pop(200))]; }""")
    check("twenty bangs at once make one, out of a few nodes", 0 < r[0] <= 8 and 0 < r[1] <= 4 and r[2] == 0, r)

    said = {tuple(s) for s in g.ev("() => ALL")}
    mute = sorted(said - RECORDED)
    check("everything said in those days is in the list for recording, by the right voice", len(said) > 200 and not mute, [len(said), mute[:5]])
    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])


run(t, date='2026-12-30')
print('FAILED:' if failed else 'all passed', failed or '')
