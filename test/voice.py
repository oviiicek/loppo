"""the dubbing: every line can be played, the voices come by themselves, and one that is late or missing silences nobody for good"""
import json, pathlib, threading
import h

ROOT = pathlib.Path(__file__).resolve().parent.parent
LINES = json.loads((ROOT / 'voice/lines.json').read_text())
line = {}
for l in LINES:
    line.setdefault(l['v'], []).append(l['text'])

# the server writes down who was asked for, can hold a file back until it is let go, or have none
ASKED, HELD, GONE = [], {}, set()


class Server(h.Q):
    def do_GET(self):
        name = pathlib.PurePosixPath(self.path).stem if self.path.startswith('/voice/') else None
        if name:
            ASKED.append(name)
            if name in HELD:
                HELD[name].wait(30)
            if name in GONE:
                return self.send_error(404)
        try:
            super().do_GET()
        except ConnectionError:
            pass  # the page went away in the middle of it

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


h.Q = Server

SETUP = """() => {
  const k = window.kseft, G = k.game, p = G.player, V = k.voices;
  // the recordings that really began to play, by their length (the noise of the town is made of a buffer too)
  window.PLAYED = [];
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer !== k.audio.noiseBuf) PLAYED.push(this.buffer.duration); return start.apply(this, a); };
  const mouth = () => ({ x: p.x + 2, y: 2.6, z: p.z });
  window.T = {
    tick(n = 1) { for (let i = 0; i < n; i++) { k.input.inCar = !!p.vehicle; k.input.poll(1/60); G.update(1/60); } },
    alone() { G.peds.list = []; G.peds.max = 0; G.vehicles = []; G.traffic.update = () => {}; G.wanted.clear(); G.dialog = null; G.fx.bubbles = []; G.street.reset(); V.stop(); T.tick(1); },
    say(name, v, text, o) { return window[name] = V.say(v, text, o); },
    bark(name, v, text) { return window[name] = G.bark(v, text, mouth, { prio: 1 }); },
    look(s) { return { done: s.done, heard: s.heard, level: s.level(), seconds: s.duration }; },
    line: () => document.getElementById('line').textContent,
    /** a dialogue goes on for so many frames; how wide did the mouth open? */
    async roll(n) { let mouth = 0; for (let i = 0; i < n; i++) { k.hud.update(1/60); mouth = Math.max(mouth, k.hud.stage.open); if (i % 10 === 0) await new Promise((r) => setTimeout(r, 1)); } return mouth; },
  };
}"""


def t(g):
    failed = []

    def check(name, ok, extra=''):
        if not ok:
            failed.append(name)
        print(('ok   ' if ok else 'FAIL ') + name, extra)

    wait = lambda seconds: g.pg.wait_for_timeout(seconds * 1000)
    look = lambda name: g.ev("(name) => T.look(window[name])", name)

    def hears(name, seconds=1.8):
        """does it begin to sound within that time, and is it more than silence?"""
        for _ in range(int(seconds * 20)):
            s = look(name)
            if s['heard'] and s['level'] > 0.05:
                return True
            wait(0.05)
        return False

    # ---- what is packed ----
    page, files = (ROOT / 'dist/kseft.html').stat().st_size, [f for d in ('radio', 'voice') for f in (ROOT / 'dist' / d).iterdir()]
    check("the page is under a megabyte", page < 1_000_000, f'{page // 1024} KB')
    check("with its songs and voices no more than 40 files", len(files) < 40, len(files) + 1)

    # ---- the dubbing is off, and then the sound ----
    g.ev(SETUP)
    wait(1.2)
    g.pg.tap("#new")
    g.ev("(text) => { T.alone(); T.bark('S', 'tonda', text); T.tick(60); }", line['tonda'][0])
    wait(0.3)
    check("nothing is fetched with the dubbing and the sound off", ASKED == [] and g.ev("() => S === true"), ASKED)
    HELD['tonda'] = threading.Event()
    g.ev("() => { kseft.pause(); }")
    g.pg.tap("#pausemenu [data-voice]")
    wait(0.3)
    check("nor with only the sound off", ASKED == [], ASKED)
    g.pg.tap("#pausemenu [data-sound]")
    wait(0.5)
    check("switched on, they come one at a time, the hero first", ASKED == ['tonda'], ASKED)
    g.ev("() => { kseft.resume(); }")

    # ---- somebody speaks before their voice is here (and the hero's is stuck on the way) ----
    g.ev("(text) => { T.alone(); T.say('S', 'babka', text, { ch: 'narr' }); }", line['babka'][2])
    first = look('S')
    check("who is to speak does not wait for the others", hears('S') and ASKED == ['tonda', 'babka'] and not first['heard'], [first, ASKED])
    wait(first['seconds'])
    check("and has an end", look('S')['done'] and not g.ev("() => kseft.voices.speaking('narr')"), look('S'))

    # ---- too late for the street ----
    g.ev("([a, b]) => { PLAYED.length = 0; T.say('S', 'tonda', a, { ch: 'narr' }); T.say('N', 'narr', b, { ch: 'narr', after: S }); }", [line['tonda'][0], line['narr'][0]])
    wait(1)
    s = look('S')
    check("a line waits for its voice in silence", not s['done'] and s['level'] == 0 and s['seconds'] > 1 and not look('N')['heard'], s)
    wait(1.3)
    check("two seconds later it is given up and the next one has its turn", look('S')['done'] and hears('N') and not look('S')['heard'], [look('S'), look('N')])
    g.ev("(text) => { kseft.voices.stop(); T.bark('S', 'tonda', text); kseft.voices.stop('street'); PLAYED.length = 0; }", line['tonda'][0])
    check("one that is still waiting can be stopped", look('S')['done'] and not g.ev("() => kseft.voices.speaking('street')"))

    # ---- in a dialogue the words go on, and the voice joins in when it comes ----
    a, b = line['tonda'][0], line['tonda'][7]
    r = g.ev("""async ([a, b]) => { const G = kseft.game, hud = kseft.hud; T.alone(); window.OVER = 0;
      G.talk([a, b].map((text) => ({ who: 'Tonda', voice: 'tonda', text })), () => { OVER++; }, 'pub');
      const moved = await T.roll(90), half = T.line(); await T.roll(600); const whole = T.line(), still = G.dialog.i;
      hud.tapDialog(); await T.roll(400); return { half, moved, whole, still, next: G.dialog.i, second: T.line() }; }""", [a, b])
    check("the words are typed and the mouth moves without it", 0 < len(r['half']) < len(r['whole']) and r['whole'] == a and r['moved'] > 0, r)
    check("nobody is hurried on, a tap moves to the next line", r['still'] == 0 and r['next'] == 1 and r['second'] == b, [r['still'], r['next']])
    GONE.update(['franta', 'strejc'])
    HELD.pop('tonda').set()
    r = g.ev("""async () => { const G = kseft.game, hud = kseft.hud; const t = performance.now(); let level = 0, last = t;
      while (G.dialog && performance.now() - t < 9000) { await new Promise((r) => setTimeout(r, 16)); const n = performance.now(); level = Math.max(level, hud.said?.level() ?? 0); hud.update((n - last) / 1000); last = n; }
      return { played: PLAYED.length, level, closed: !G.dialog, over: OVER, text: T.line() }; }""")
    check("the voice joins the line on the screen and only that one, then the talk goes on", r == {**r, 'played': 1, 'closed': True, 'over': 1} and r['level'] > 0.3, r)

    # ---- some of them cannot be had ----
    # (polling: without it the wait hangs on the draw loop, which is held still)
    fetched = "() => { const V = kseft.voices; return V.warming ? null : Object.keys(V.files).filter((f) => !V.fetched.has(f)); }"
    r = g.pg.wait_for_function(fetched, polling=100, timeout=60000).json_value()
    check("a missing file does not stop the rest", sorted(r) == ['franta', 'strejc'], r)
    tried = ASKED.count('strejc')
    g.ev("(text) => { T.alone(); T.bark('S', 'strejc', text); }", line['strejc'][0])
    wait(0.5)
    s = look('S')
    r = g.ev("""() => { const G = kseft.game; const words = G.fx.bubbles.length, now = G.street.may(1); T.tick(60 * 12); return [words, now, G.street.may(1)]; }""")
    check("a voice that is not there leaves the words, and they take their time", s['done'] and not s['heard'] and r == [1, False, True], [s, r])
    r = g.ev("(text) => { T.alone(); kseft.game.talk([{ who: 'Hospodský Franta', voice: 'franta', text }], undefined, 'pub'); return T.roll(60).then(async (first) => [first, await T.roll(900), T.line()]); }", line['franta'][1])
    check("in a dialogue too: the mouth moves and the line waits for a tap", r[0] > 0 and r[2] == line['franta'][1] and g.ev("() => !!kseft.game.dialog"), r)
    g.ev("(text) => { T.alone(); T.bark('S', 'bezdak', text); }", line['bezdak'][0])
    check("then somebody else is heard", hears('S'))
    GONE.discard('strejc')
    g.ev("(text) => { T.alone(); T.bark('S', 'strejc', text); }", line['strejc'][0])
    check("and he is too, once his voice can be had", hears('S') and ASKED.count('strejc') == tried + 2, [tried, ASKED.count('strejc')])
    GONE.clear()
    g.ev("() => { dispatchEvent(new Event('online')); }")
    r = g.pg.wait_for_function(fetched, polling=100, timeout=60000).json_value()
    check("the last one comes when the internet is back", r == [], r)

    # ---- every line there is ----
    r = g.ev("""async (lines) => { const V = kseft.voices, here = Object.assign({}, ...(await Promise.all(V.fetched.values()))), ctx = new OfflineAudioContext(1, 1, 24000), bad = [];
      const one = async ({ key, v, text }) => { if (!V.has(v, text) || !here[key]) return bad.push([key, 'missing']);
        const buffer = await ctx.decodeAudioData(Uint8Array.from(atob(here[key]), (c) => c.charCodeAt(0)).buffer).catch(() => null), said = V.files[V.fileOf(key)][key] / 4000;
        if (!buffer || buffer.duration < 0.2 || Math.abs(buffer.duration - said) > 0.25) bad.push([key, buffer ? [buffer.duration, said] : 'broken']); };
      for (let i = 0; i < lines.length; i += 40) await Promise.all(lines.slice(i, i + 40).map(one));
      return [V.fetched.size, Object.keys(here).length, bad]; }""", LINES)
    check("every line has a recording that can be played and is as long as the game thinks", r[1] == len(LINES) and not r[2], [r[0], r[1], len(LINES), r[2][:4]])

    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])

    # ---- from a folder on disk, as inside the Android app ----
    g.pg.goto((ROOT / 'dist/kseft.html').as_uri())
    g.pg.wait_for_function("window.kseft !== undefined", timeout=60000)
    g.ev("() => { window.__hold = true; }")
    g.ev(SETUP)
    g.pg.tap("#menu [data-voice]")
    g.pg.tap("#menu [data-sound]")
    g.pg.tap("#new")
    g.ev("(text) => { T.alone(); T.say('S', 'priest', text, { ch: 'narr' }); }", line['priest'][0])
    check("from a folder on disk they are heard as well", hears('S'), look('S'))
    print('FAILED:' if failed else 'all passed', failed or '')


h.run(t, storage={'kseft.settings': '{"voice":false,"sound":false}'})
