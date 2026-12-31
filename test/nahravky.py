"""the Android app: every recording is a plain file, read when it is to be heard and no sooner; a song is the same in pieces; what is missing or never comes silences nobody

The app is played here by a route that hands over what lies in dist/assets/. (Playwright adds the CORS header by itself, so this does not prove that the real one sends it.)
"""
import filecmp, json, pathlib, re
import h

ROOT = pathlib.Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'dist/assets'
APP = 'https://appassets.androidplatform.net/'
LINES = [l for l in json.loads((ROOT / 'voice/lines.json').read_text()) if (ROOT / 'voice/clips' / (l['key'] + '.mp3')).exists()]
KEY = {(l['v'], l['text']): l['key'] for l in LINES}
line = {}
for l in LINES:
    line.setdefault(l['v'], []).append(l['text'])

# what the page asked the app for, in that order; what the app says it does not have, and what it never answers
ASKED, GONE, MUTE, UNANSWERED = [], set(), set(), []


def app(route):
    name = route.request.url[len(APP):]
    ASKED.append(name)
    if name in MUTE or 'everything' in MUTE:
        return UNANSWERED.append(route)
    f = ASSETS / name
    if name in GONE or not f.is_file():
        return route.fulfill(status=404, headers={'Access-Control-Allow-Origin': '*'})
    route.fulfill(status=200, body=f.read_bytes(), headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'audio/mpeg'})


# writes down everybody who is given the word and every song that is on
DIARY = """() => { const k = kseft, V = k.voices, say = V.say.bind(V), R = k.audio.radio;
  window.SAID = []; window.SUNG = new Set();
  V.say = (v, text, o) => { const s = say(v, text, o); if (s) SAID.push([v, text, s]); return s; };
  window.GO = (speed) => { window.GOING = setInterval(() => { if (k.game.dialog) k.game.dialog = null; k.game.player.health = 100; T.tick(speed * 3); if (R.now) SUNG.add(R.now.song.id); }, 50); };
}"""
# when each sound begins and how long it is to last, by the clock of the sound, and the decoded sounds themselves
TIMES = """() => { const k = kseft, start = AudioBufferSourceNode.prototype.start; window.TIMES = []; window.SOUNDS = [];
  AudioBufferSourceNode.prototype.start = function (when = 0, skip = 0, length = this.buffer.duration - skip) { if (this.buffer !== k.audio.noiseBuf) { SOUNDS.push(this.buffer); TIMES.push({ at: Math.max(when, this.context.currentTime), length, whole: this.buffer.duration }); } return start.apply(this, arguments); };
  const decode = BaseAudioContext.prototype.decodeAudioData; window.DECODED = 0;
  BaseAudioContext.prototype.decodeAudioData = function (...a) { DECODED++; return decode.apply(this, a); };
}"""
# a dialogue in real time until it is over: was a voice heard, how loud was it and how wide was the mouth open meanwhile?
TALK = """async (seconds) => { const G = kseft.game, hud = kseft.hud, from = performance.now(); let last = from, open = 0, loud = 0, heard = false;
  while (G.dialog && performance.now() - from < seconds * 1000) { await new Promise((r) => setTimeout(r, 16)); const n = performance.now(); hud.update((n - last) / 1000); last = n;
    if (hud.said?.heard) { heard = true; loud = Math.max(loud, hud.said.level()); if (!hud.said.done) open = Math.max(open, hud.stage.open); } }
  return { heard, loud, open, closed: !G.dialog }; }"""
# is a song the same in pieces as it is whole, at this rate? How far apart they ever get, how many pieces there are, and that they lie one right after another
PIECES = """async ([id, rate]) => { const R = kseft.audio.radio, mp3 = await kseft.voices.shelf.take('radio', id), ctx = new OfflineAudioContext(2, 1, rate);
  const Reel = (await R.reels.values().next().value).constructor, reel = new Reel(ctx, mp3, 10), n = reel.frames.length - 1;
  const whole = await ctx.decodeAudioData(mp3.slice(reel.frames[0], reel.frames[n])); let far = 0, at = 0, room = 0;
  for (let k = 0; k < reel.count; k++) { const { buffer, skip, length } = await reel.piece(k); if (at !== k * reel.long) return 'a gap before ' + k; room = Math.max(room, buffer.length * buffer.numberOfChannels * 4 / 1e6);
    for (let c = 0; c < 2; c++) { const p = buffer.getChannelData(c), w = whole.getChannelData(c); for (let i = 0; i < length; i++) far = Math.max(far, Math.abs(p[skip + i] - (w[at + i] ?? 0))); } at += length; }
  return { far, pieces: reel.count, seconds: at / rate, whole: whole.duration, room }; }"""


def t(g):
    failed, seen = [], []

    def check(name, ok, extra=''):
        if not ok:
            failed.append(name)
        print(('ok   ' if ok else 'FAIL ') + name, extra)

    wait = lambda seconds: g.pg.wait_for_timeout(seconds * 1000)
    look = lambda name: g.ev("(name) => T.look(window[name])", name)
    clip = lambda v, i: 'voice/' + KEY[v, line[v][i]] + '.mp3'

    def hears(name, seconds=1.8):
        """does it begin to sound within that time, and is it more than silence?"""
        for _ in range(int(seconds * 20)):
            s = look(name)
            if s['heard'] and s['level'] > 0.05:
                return True
            wait(0.05)
        return False

    def until(js, seconds):
        """waits for it while the game goes on, or gives up"""
        for _ in range(int(seconds * 10)):
            g.ev("() => T.tick(6)")
            r = g.ev(js)
            if r:
                return r
            wait(0.1)
        return None

    # ---- what is packed ----
    songs = [p.stem for p in (ROOT / 'radio/songs').glob('*.mp3') if (ROOT / 'radio/report' / (p.stem + '.json')).exists()]
    source = {**{f"voice/{l['key']}.mp3": ROOT / 'voice/clips' / (l['key'] + '.mp3') for l in LINES}, **{f'radio/{s}.mp3': ROOT / 'radio/songs' / (s + '.mp3') for s in songs}}
    have, want = {p.relative_to(ASSETS).as_posix() for p in ASSETS.rglob('*') if p.is_file()}, {'index.html', *source}
    check("the app gets the page, every line and every song, and nothing else", have == want and len(LINES) > 1000 and len(songs) > 9, [len(LINES), len(songs), sorted(want - have)[:3], sorted(have - want)[:3]])
    check("as they were recorded", all(filecmp.cmp(ASSETS / name, f, shallow=False) for name, f in source.items() if name in have))
    page, web = (ROOT / 'dist/kseft.html').read_text(), (ROOT / 'dist/app/index.html').read_text()
    check("its page is the one for a browser, only it says where the files are", (ASSETS / 'index.html').read_text() == page.replace('id="voices">', f'id="voices" data-files="{APP}">') and 'data-files' not in re.sub(r'<script>.*?</script>', '', page + web, flags=re.S))
    scripts = {d: {p.suffix for f in ('voice', 'radio') for p in (ROOT / d / f).iterdir()} for d in ('dist', 'dist/app')}
    check("the pages for a browser have theirs in scripts", all(kinds == {'.js'} for kinds in scripts.values()), scripts)
    r = g.pg.wait_for_function("() => { const r = performance.getEntriesByType('resource').map((e) => e.name.replace(location.origin, '')).filter((n) => /voice|mp3/.test(n)); return r.length > 1 && r; }", polling=100, timeout=20000).json_value()
    check("and ask for those", all(re.fullmatch(r'/voice/\w+\.js', n) for n in r), r[:3])

    # ---- the menu ----
    g.pg.context.route(APP + '**', app)
    home = (ASSETS / 'index.html').as_uri()
    # (the page before this one is still at it when this one comes, and only that one knows the address it came from)
    g.pg.on('request', lambda r: r.url.startswith(f'http://127.0.0.1:{g.srv.server_port}/') or seen.append((r.method, r.url)))
    g.pg.goto(home)
    g.pg.wait_for_function("window.kseft !== undefined", timeout=60000)
    wait(6)
    for _ in range(2):
        g.pg.tap("#menu [data-sound]")
        g.pg.tap("#menu [data-voice]")
    g.ev("() => { dispatchEvent(new Event('online')); }")
    wait(4)
    check("ten seconds in the menu: nothing is fetched ahead", ASKED == [], ASKED[:3])

    # ---- the list of songs in the menu ----
    playing = "() => { const p = kseft.audio.radio.playing; return p && [p.song.id, p.t]; }"
    g.pg.tap("#menu [data-songs]")
    g.pg.tap(".song >> nth=4")
    wait(2.5)
    r = g.ev(playing)
    check("a song plays from the list", r and r[1] > 1 and ASKED == [f'radio/{r[0]}.mp3'], [r, ASKED])
    g.pg.tap(".song >> nth=5")
    wait(1.5)
    r = g.ev(playing)
    check("then another", r and r[1] > 0.3 and ASKED[1:] == [f'radio/{r[0]}.mp3'], [r, ASKED])
    lost = g.ev("() => document.querySelectorAll('.song')[6].dataset.song")
    MUTE.add(f'radio/{lost}.mp3')
    g.pg.tap(".song >> nth=6")
    wait(1)
    r = g.ev(playing)
    wait(5)
    check("one that never comes is let go after five seconds", r == [lost, 0] and g.ev(playing) is None, [r, g.ev(playing)])
    MUTE.clear()
    g.pg.tap(".song >> nth=6")
    wait(1.5)
    r = g.ev(playing)
    check("and the next time it plays", r and r[0] == lost and r[1] > 0.3, r)
    g.pg.tap("#songs-close")
    ASKED.clear()

    # ---- a minute of the game: people in the street, and then a car with the radio on ----
    g.ev("() => { window.__hold = true; }")
    g.ev(h.SPEECH)
    g.ev(TIMES)
    g.ev(DIARY)
    g.pg.tap("#new")
    g.ev("() => { const G = kseft.game; G.player.place(368, 330); G.snapCamera(); G.peds.reset(); G.peds.prewarm(); GO(2); }")
    for _ in range(5):
        g.ev("() => { const G = kseft.game, p = G.player; G.focus.closeTalk(); G.peds.make(p.x + 2, p.z, false, 'm', 'strejc'); G.focus.openTalk(); }")
        wait(3)
    g.ev("() => { const G = kseft.game; G.enterNow(G.spawnVehicle('kuna', 236, 246, 0)); G.carEntered(G.player.vehicle); G.snapCamera(); kseft.audio.station = 0; }")
    wait(8)
    g.ev("() => { kseft.input.pressed.add('radio'); }")
    for _ in range(30):
        wait(0.5)
        if g.ev("() => SUNG.size") == 2:
            break
    g.ev("() => { clearInterval(GOING); kseft.voices.stop(); kseft.game.player.exit(true); T.tick(3); }")
    said, sung = g.ev("() => [SAID.map(([v, text, s]) => [v, text, s.heard]), [...SUNG]]")
    files = {f'voice/{KEY[v, text]}.mp3' for v, text, _ in said} | {f'radio/{s}.mp3' for s in sung}
    heard = sum(1 for s in said if s[2])
    check("a minute of the game: it asks for those who speak and for the songs that are on, and for nothing else", set(ASKED) == files and heard > 2 and len(sung) == 2, [len(ASKED), sorted(set(ASKED) ^ files)[:3], sung])
    check("and who was given the word was heard", heard >= len(said) - 2, [heard, len(said)])
    r = g.ev("() => [kseft.voices.cache.size, kseft.audio.radio.reels.size]")
    check("of all that only the last few are kept", r[0] <= 8 and r[1] == 1, r)

    # ---- somebody in the street ----
    def quiet():
        g.ev("() => { T.alone(); TIMES.length = SOUNDS.length = 0; DECODED = 0; }")
        ASKED.clear()

    quiet()
    g.ev("(text) => { T.bark('S', 'babka', text); }", line['babka'][3])
    check("a line in the street is read and heard", hears('S') and ASKED == [clip('babka', 3)], [look('S'), ASKED])
    g.ev("(text) => { T.alone(); T.bark('S', 'babka', text); }", line['babka'][3])
    check("said again, it is not read again", hears('S') and len(ASKED) == 1 and g.ev("() => DECODED") == 1, [ASKED, g.ev("() => DECODED")])
    ASKED.clear()
    r = g.ev("(text) => { T.alone(); kseft.voices.enabled = false; T.bark('S', 'babka', text); const said = S; kseft.voices.enabled = true; return [said, kseft.game.fx.bubbles.length]; }", line['babka'][4])
    wait(0.3)
    check("with the dubbing off there are only the words, and nothing is read", r == [True, 1] and ASKED == [], [r, ASKED])

    # ---- the narrator after somebody else ----
    quiet()
    g.ev("([a, b]) => { T.say('S', 'tonda', a, { ch: 'narr' }); T.say('N', 'narr', b, { ch: 'narr', after: S }); }", [line['tonda'][5], line['narr'][0]])
    hears('S')
    r = [look('S'), look('N'), g.ev("() => DECODED")]
    check("who is to speak next is ready while the one before them still speaks", not r[0]['done'] and not r[1]['heard'] and r[2] == 2 and ASKED == [clip('tonda', 5), clip('narr', 0)], [r, ASKED])
    wait(look('S')['seconds'])
    r = g.ev("() => TIMES.map((x) => [x.at, x.length])")
    check("and speaks right after them", look('N')['heard'] and len(r) == 2 and -0.05 < r[1][0] - r[0][0] - r[0][1] < 0.2, round(r[-1][0] - r[0][0] - r[0][1], 3))

    # ---- a dialogue ----
    quiet()
    g.ev("([a, b]) => { window.OVER = 0; kseft.game.talk([{ who: 'Tonda', voice: 'tonda', text: a }, { who: 'Hospodský Franta', voice: 'franta', text: b }], () => { OVER++; }, 'pub'); }", [line['tonda'][4], line['franta'][5]])
    r = g.ev(TALK, 25)
    check("in a dialogue the mouth goes with the voice and one line follows the other", r == {**r, 'heard': True, 'open': 2, 'closed': True} and r['loud'] > 0.5 and g.ev("() => OVER") == 1 and ASKED == [clip('tonda', 4), clip('franta', 5)], [r, ASKED])

    # ---- the radio in the car ----
    quiet()
    g.ev("""() => { const G = kseft.game, R = kseft.audio.radio; R.rewind(); R.turn = [0, 0, 0]; R.reels.clear(); kseft.audio.station = 1; G.newsTimer = 999; G.newsQueue = []; T.tick(1);
      G.enterNow(G.spawnVehicle('kuna', 236, 246, 0)); window.EAR = kseft.audio.context.createAnalyser(); EAR.fftSize = 2048;
      window.LOUD = () => { const d = new Float32Array(2048); EAR.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); }; }""")
    on = until("() => kseft.audio.radio.now?.song.id", 6)
    g.ev("() => kseft.audio.radio.gain.connect(EAR)")
    check("a song comes on in the car, and only that one is read", on and ASKED == [f'radio/{on}.mp3'], [on, ASKED])
    wait(1.2)
    r = g.ev("() => { T.tick(1); for (let i = 0; i < 3; i++) kseft.hud.update(0.1); return [LOUD(), document.getElementById('lyric-text').textContent, TIMES]; }")
    check("it can be heard, and its name is there to be read", r[0] > 0.01 and r[1], r[:2])
    a, b = (r[2] + [None, None])[:2]
    check("ten seconds of it are decoded, and the next ten are to begin right when they end", b and len(r[2]) == 2 and a['whole'] < 13 and abs(a['at'] + a['length'] - b['at']) < 1e-6, r[2])
    g.ev("() => { kseft.game.player.exit(true); T.tick(2); }")
    wait(0.5)
    off = g.ev("() => [kseft.audio.radio.busy, LOUD()]")
    g.ev("() => { const G = kseft.game; G.enterNow(G.vehicles[0]); T.tick(2); }")
    back = until("() => kseft.audio.radio.now && [kseft.audio.radio.now.song.id, kseft.audio.context.currentTime - kseft.audio.radio.now.since]", 4)
    check("out of the car it stops, back in it carries on and nothing is read again", off == [False, 0] and back and back[0] == on and back[1] > 1 and len(ASKED) == 1, [off, back, ASKED])
    # tuned over: the announcer first
    ASKED.clear()
    g.ev("() => { kseft.input.pressed.add('radio'); T.tick(1); }")
    other = until("() => { const n = kseft.audio.radio.now; return n?.song.station === 2 && n.song.id; }", 14)
    check("another station: the announcer and its own song", other and [n.split('-')[0] for n in ASKED] == ['voice/dj', f'radio/{other}.mp3'], [other, ASKED])
    # to the end of a piece and over it (the song is let go from just before that, or the test would wait for ten seconds)
    r = g.ev("""async () => { const R = kseft.audio.radio, { song } = R.now, end = (await R.reels.get(song.id)).long / kseft.audio.context.sampleRate; R.halt(); SOUNDS.length = 0; R.left = { id: song.id, at: end - 1.5, when: kseft.audio.context.currentTime }; T.tick(2); return [song.id, end]; }""")
    until("() => kseft.audio.radio.now", 4)
    low = g.ev("""async () => { const R = kseft.audio.radio, ctx = kseft.audio.context, out = []; await new Promise((r) => setTimeout(r, 400));
      for (let i = 0; i < 120; i++) { await new Promise((r) => setTimeout(r, 20)); out.push([R.now ? +(ctx.currentTime - R.now.since).toFixed(2) : 0, LOUD()]); } return out; }""")
    check("and it goes on over the end of a piece", low[0][0] < r[1] < low[-1][0] and min(x[1] for x in low) > 0.001, [r, low[0][0], low[-1][0], round(min(x[1] for x in low), 4)])
    r = g.ev("() => SOUNDS.map((s) => s.getChannelData(0).length > 0)")
    g.ev("() => { kseft.game.player.exit(true); T.tick(2); }")
    wait(0.4)
    r.append(g.ev("() => SOUNDS.map((s) => s.getChannelData(0).length > 0)"))
    check("the memory of a piece that is over is given back at once, and of all of them once he is out of the car", r == [False, True, True, [False] * 3], r)

    # ---- a song sounds the same in pieces ----
    for rate in (48000, 44100):
        r = g.ev(PIECES, [other, rate])
        check(f"in pieces it is the very same song, at {rate} Hz", isinstance(r, dict) and r['far'] < 1e-6 and r['pieces'] > 8 and r['room'] < 5 and abs(r['seconds'] - r['whole']) < 0.01, r)
    r = g.ev("async (ids) => { const S = kseft.voices.shelf, Reel = (await kseft.audio.radio.reels.values().next().value).constructor, out = []; for (const id of ids) out.push([id, new Reel(new OfflineAudioContext(2, 1, 48000), await S.take('radio', id), 10).count]); return out; }", songs)
    check("and every song can be cut", all(n > 8 for _, n in r), [x for x in r if x[1] < 9] or min(n for _, n in r))

    # ---- the app does not have it ----
    quiet()
    GONE.add(clip('strejc', 0))
    g.ev("(text) => { T.bark('S', 'strejc', text); }", line['strejc'][0])
    wait(0.5)
    r = [look('S'), g.ev("() => { const G = kseft.game, words = G.fx.bubbles.length, now = G.street.may(1); T.tick(60 * 12); return [words, now, G.street.may(1)]; }")]
    check("a missing line leaves the words, and they take their time", r[0]['done'] and not r[0]['heard'] and r[1] == [1, False, True], r)
    GONE.clear()
    g.ev("(text) => { T.alone(); T.bark('S', 'strejc', text); }", line['strejc'][0])
    check("once it is there it is heard", hears('S') and ASKED == [clip('strejc', 0)] * 2, ASKED)

    # ---- the app does not answer at all ----
    quiet()
    MUTE.add('everything')
    g.ev("([a, b]) => { T.say('N', 'narr', b, { ch: 'narr' }); T.bark('S', 'tetka', a); }", [line['tetka'][0], line['narr'][3]])
    wait(1)
    check("a line waits for the app in silence", not look('N')['done'] and not look('N')['heard'], look('N'))
    wait(1.4)
    check("and is given up after two seconds", look('N')['done'] and not look('N')['heard'] and not g.ev("() => kseft.voices.speaking('narr') || kseft.voices.speaking('street')"), look('N'))
    r = g.ev("async (text) => { T.alone(); kseft.game.talk([{ who: 'Hospodský Franta', voice: 'franta', text }], undefined, 'pub'); const mouth = await T.roll(60); await T.roll(900); return [mouth, T.line(), !!kseft.game.dialog]; }", line['franta'][1])
    check("in a dialogue the mouth moves all the same and the line waits for a tap", r[0] > 0 and r[1] == line['franta'][1] and r[2], r)
    # (the song that was on last is still here and would play)
    r = g.ev("() => { const G = kseft.game; T.alone(); kseft.audio.radio.reels.clear(); G.enterNow(G.spawnVehicle('kuna', 236, 246, 0)); const at = G.time; T.tick(300); return [G.time - at, kseft.audio.radio.busy, kseft.audio.radio.caption(), kseft.state]; }")
    check("the game goes on, with a silent radio", r[0] > 4.9 and r[1:] == [True, '', 'play'], r)
    wait(5.2)
    MUTE.clear()
    ASKED.clear()
    # (it tries another song five seconds after the one that never came)
    on = until("() => kseft.audio.radio.now?.song.id", 9)
    check("when it comes to itself, so does the radio", on and f'radio/{on}.mp3' in ASKED, [on, ASKED])
    g.ev("(text) => { T.alone(); kseft.game.player.vehicle = null; T.tick(2); T.say('N', 'narr', text, { ch: 'narr' }); }", line['narr'][3])
    check("and the same line is heard this time", hears('N') and ASKED.count(clip('narr', 3)) == 1, [look('N'), ASKED])

    # ---- every recording there is ----
    good, bad = g.ev(h.LISTEN, ['voice', [[l['key'], None] for l in LINES]])
    check("every line can be played and is as long as the game thinks", good == len(LINES) and not bad, [good, len(LINES), bad[:4]])
    good, bad = g.ev(h.LISTEN, ['radio', g.ev("() => kseft.audio.radio.songs.map((s) => [s.id, s.duration])")])
    check("so can every song", good == len(songs) and not bad, [good, len(songs), bad[:4]])

    # ---- and nobody else was asked ----
    strange = [x for x in seen if x[1] != home and not re.fullmatch(re.escape(APP) + r'(voice|radio)/[\w-]+\.mp3', x[1]) and not x[1].startswith(('data:', 'blob:'))]
    check("the page asks nobody but the app, and only for recordings", len(seen) > 1000 and not strange and {m for m, _ in seen} == {'GET'}, [len(seen), strange[:3]])
    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])
    for route in UNANSWERED:
        try:
            route.abort()
        except Exception:
            pass  # the page had stopped waiting for it
    print('FAILED:' if failed else 'all passed', failed or '')


h.run(t)
