"""what the player has got to and how he set the game up: the Android app keeps it, localStorage is the second copy and in a browser the only one

The app is played here by a small window.kseftProgress; its real side is android/java/cz/kseft/app/Progress.java.
"""
import json, pathlib
from h import run

BOT = (pathlib.Path(__file__).parent / 'bot.js').read_text()

# what the app keeps, and what is wrong with it, outlives the page: a new one finds it as it was
APP = """(() => {
  const phone = sessionStorage, bad = () => phone.getItem('bad');
  if (!phone.getItem('app')) return;
  // Java answers only when a method is called on its object, with as many texts as it takes
  const java = (n, fn) => function (...a) {
    if (this !== window.kseftProgress || a.length !== n || a.some((x) => typeof x !== 'string')) throw new TypeError('no such method in Java');
    if (bad() === 'throws') throw new Error('Java exception was raised during method invocation');
    return fn(...a);
  };
  window.kseftProgress = {
    // (what is null in Java is undefined here)
    load: java(1, (key) => (bad() === null ? phone.getItem('app:' + key) ?? undefined : bad() === 'undefined' ? undefined : bad())),
    save: java(2, (key, text) => { phone.setItem('app:' + key, text); }),
  };
})()"""
# a phone that is too old for the game
BLIND = """(() => { const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return kind === 'webgl2' && sessionStorage.getItem('blind') ? null : real.call(this, kind, ...a); }; })()"""

GAME = """() => { const G = kseft.game, on = (q) => document.querySelector('#menu ' + q).textContent.endsWith('zapnutý');
  return { money: G.player.money, done: [...G.missions.done], gnomes: [...G.missions.gnomes], arms: G.arms.list, hand: G.arms.current, pistol: G.arms.has('pistol') ? G.arms.ammoOf('pistol') : 0,
    armor: Math.round(G.player.armor), moles: [G.moles.best, G.moles.got], stolen: G.stats.stolen, sound: on('[data-sound]'), voice: on('[data-voice]') }; }"""

SAVE = {'money': 43210, 'done': ['nakup', 'pivo', 'pohreb'], 'gnomes': [0, 4, 11], 'stats': {'knocked': 7, 'stolen': 3, 'wrecked': 1, 'painted': 0, 'km': 12.5, 'busted': 1, 'wasted': 2, 'fines': 900, 'killed': 1},
        'arms': {'have': [['fists', 0], ['paint', 0], ['shovel', 0], ['pistol', 24]], 'current': 'pistol', 'car': 'pistol'}, 'armor': 60, 'moles': {'best': 14, 'got': 1}}
PLAYED = {'money': 43210, 'done': ['nakup', 'pivo', 'pohreb'], 'gnomes': [0, 4, 11], 'arms': ['fists', 'shovel', 'pistol', 'paint'], 'hand': 'pistol', 'pistol': 24, 'armor': 60, 'moles': [14, 1], 'stolen': 3}
# the first version of the game kept no more than this
OLD = {'money': 1234, 'done': ['nakup'], 'gnomes': [1], 'stats': {'knocked': 3, 'stolen': 2, 'wrecked': 0, 'painted': 0, 'km': 0, 'busted': 0, 'wasted': 0, 'fines': 0}}
OLD_PLAYED = {'money': 1234, 'done': ['nakup'], 'gnomes': [1], 'arms': ['fists', 'paint'], 'hand': 'fists', 'pistol': 0, 'armor': 0, 'moles': [0, 0], 'stolen': 2}
OTHER = {**SAVE, 'money': 50, 'done': ['nakup'], 'gnomes': []}
OTHER_PLAYED = {**PLAYED, 'money': 50, 'done': ['nakup'], 'gnomes': []}
QUIET = {'quality': 'nizka', 'sound': False, 'voice': False}
LOUD = {'quality': 'auto', 'sound': True, 'voice': True}
BOTH = ('kseft.save', 'kseft.settings')


def t(g):
    failed = []

    def check(name, ok, extra=''):
        if not ok:
            failed.append(name)
        print(('ok   ' if ok else 'FAIL ') + name, extra)

    def again(ready="window.kseft !== undefined"):
        """the app is thrown away and opened again; the page gets no last chance to save anything"""
        g.ev("() => { if (window.kseft) kseft.game.save = () => {}; }")
        g.pg.reload()
        g.pg.wait_for_function(ready, timeout=60000)
        g.ev("() => { window.__hold = true; }")

    def phone(page=None, app=None, bad=None, here=True):
        """what localStorage and the app have before the game starts, what is wrong with the app, and is there one at all?"""
        g.ev("() => { if (window.kseft) kseft.game.save = () => {}; }")
        g.ev("([page, app, bad, here]) => { localStorage.clear(); sessionStorage.clear(); if (here) sessionStorage.setItem('app', '1'); if (bad !== null) sessionStorage.setItem('bad', bad);"
             " for (const k in page) localStorage.setItem(k, page[k]); for (const k in app) sessionStorage.setItem('app:' + k, app[k]); }", [texts(page), texts(app), bad, here])
        again()

    def texts(what):
        """(the progress, the settings) -> the way they are kept"""
        return {key: v if isinstance(v, str) else json.dumps(v, separators=(',', ':')) for key, v in zip(BOTH, what or ()) if v is not None}

    page = lambda: g.ev("(keys) => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)]).filter(([, v]) => v !== null))", BOTH)
    app = lambda: g.ev("(keys) => Object.fromEntries(keys.map((k) => [k, sessionStorage.getItem('app:' + k)]).filter(([, v]) => v !== null))", BOTH)
    offers = lambda: g.ev("() => ['continue', 'new'].map((id) => !!document.getElementById(id).offsetParent)")

    def goes_on():
        """a tap on POKRAČOVAT, a second of the game, and what the player has there"""
        g.pg.tap('#continue')
        g.step(1)
        return g.ev(GAME)

    same = lambda got, wanted: all(got[k] == v for k, v in wanted.items())

    g.pg.context.add_init_script(APP)
    g.pg.context.add_init_script(BLIND)

    # ---- a browser: there is no app and nothing is any different ----
    phone(here=False)
    check("a browser: no app, and a player who is here for the first time can only begin", g.ev("() => window.kseftProgress === undefined") and offers() == [False, True] and page() == {}, [offers(), page()])
    g.pg.tap('#menu [data-voice]')
    g.pg.tap('#new')
    r = page()
    check("his new game and his settings are in localStorage", json.loads(r['kseft.save'])['money'] == 0 and json.loads(r['kseft.settings']) == {**LOUD, 'voice': False}, r)
    check("and they look as they always have", list(json.loads(r['kseft.save'])) == list(SAVE), list(json.loads(r['kseft.save'])))
    phone((SAVE, QUIET), here=False)
    r = goes_on()
    check("the next day he goes on from there", same(r, {**PLAYED, 'sound': False, 'voice': False}), r)
    phone(('{"money": 5, "moles": {"best": 3', '{"sound": fal'), here=False)
    check("a scrap of a save is still offered and starts over", offers() == [True, True] and goes_on()['done'] == [] and g.ev("() => kseft.state") == 'play')

    # ---- the first start after the update: the app is new to this and has nothing ----
    for name, save, played in (("today's", SAVE, PLAYED), ('the oldest', OLD, OLD_PLAYED)):
        phone((save, QUIET))
        check(f"{name} save, only in localStorage: the menu offers to go on", offers() == [True, True], offers())
        check(f"{name} save: the app has all of it before anybody touches anything", app() == texts((save, QUIET)) and page() == app(), app())
        r = goes_on()
        check(f"{name} save: he goes on with what he had", same(r, {**played, 'sound': False, 'voice': False}), r)
        g.ev("() => { kseft.game.player.money += 1000; kseft.pause(); }")
        r = json.loads(app()['kseft.save'])
        check(f"{name} save: from then on both have the same", r['money'] == save['money'] + 1000 and app()['kseft.save'] == page()['kseft.save'] and list(r) == list(SAVE), [app(), page()])

    # ---- localStorage is lost ----
    phone(None, (SAVE, QUIET))
    check("localStorage is empty: the menu offers to go on all the same", offers() == [True, True], offers())
    r = goes_on()
    check("from what the app has, and the sound and the dubbing stay off", same(r, {**PLAYED, 'sound': False, 'voice': False}) and g.ev("() => kseft.audio.muted && !kseft.voices.enabled"), r)
    g.ev("() => { kseft.pause(); }")
    check("with the next save the second copy is back", json.loads(app()['kseft.save'])['money'] == SAVE['money'] and page().get('kseft.save') == app()['kseft.save'], page())

    # ---- they do not agree ----
    phone((OTHER, LOUD), (SAVE, QUIET))
    r = goes_on()
    check("two different saves: the app is right", same(r, {**PLAYED, 'sound': False, 'voice': False}), r)
    phone((SAVE, QUIET), (OTHER, LOUD))
    r = goes_on()
    check("even when it has less", same(r, {**OTHER_PLAYED, 'sound': True, 'voice': True}), r)
    phone((SAVE, QUIET), (OTHER, None))
    r = goes_on()
    check("each of the two is on its own: the settings it does not have come from localStorage", same(r, {**OTHER_PLAYED, 'sound': False, 'voice': False}) and json.loads(app()['kseft.settings']) == QUIET, r)

    # ---- the switches in the menu ----
    phone((SAVE, LOUD), (SAVE, LOUD))
    g.pg.tap('#menu [data-sound]')
    check("a switch is with the app at once, and in localStorage", all(json.loads(x['kseft.settings']) == {**LOUD, 'sound': False} for x in (app(), page())), [app(), page()])
    again()
    check("and stays as it was left", not g.ev(GAME)['sound'] and g.ev(GAME)['voice'])

    # ---- an app that has lost its mind ----
    for bad in ('throws', 'undefined', '', 'null', '7', '{}', '[1,2]', '"done"', 'Android', '{"state":"dancing"}', '{"money":999,"done":["nak'):
        phone((SAVE, QUIET), (OTHER, LOUD), bad)
        r = [offers(), page() == texts((SAVE, QUIET)), app()]
        if bad in ('undefined', ''):  # (what it says is that it has nothing)
            check(f"the app says {bad!r}: the menu is there, localStorage is as it was and the app is given the same", r == [[True, True], True, texts((SAVE, QUIET))], r)
        else:
            check(f"the app says {bad!r}: the menu is there and both copies are as they were", r == [[True, True], True, texts((OTHER, LOUD))], r)
        r = goes_on()
        check(f"the app says {bad!r}: he goes on from localStorage", same(r, {**PLAYED, 'sound': False, 'voice': False}) and g.ev("() => kseft.state") == 'play', r)
        g.ev("() => { kseft.game.player.money = 77; kseft.pause(); }")
        again()
        r = goes_on()
        check(f"the app says {bad!r}: and saves there, too", same(r, {**PLAYED, 'money': 77}), r)
    phone(None, None, 'throws')
    g.pg.tap('#new')
    g.step(1)
    check("nothing anywhere and an app that throws: he begins and plays", g.ev("() => kseft.state") == 'play' and 'kseft.save' in page() and app() == {}, [page(), app()])
    phone((SAVE, QUIET), (SAVE, QUIET))
    g.ev("() => { Storage.prototype.setItem = ((real) => function (k, v) { if (this === localStorage) throw new DOMException('full', 'QuotaExceededError'); real.call(this, k, v); })(Storage.prototype.setItem); }")
    goes_on()
    g.ev("() => { kseft.game.player.money = 88; kseft.pause(); }")
    check("the other way round, localStorage is full: the app has it", json.loads(app()['kseft.save'])['money'] == 88 and json.loads(page()['kseft.save'])['money'] == SAVE['money'])

    # ---- a job done is a job done ----
    phone()
    check("the app is there and nobody has played yet", offers() == [False, True] and app() == {}, [offers(), app()])
    g.ev(BOT + "; null")
    g.pg.tap('#new')
    r = json.loads(app()['kseft.save'])
    check("a new game is with the app from its first moment", r['money'] == 0 and r['done'] == [], r)
    r = g.ev("""() => { const G = kseft.game, out = [], step = G.update; const kept = () => JSON.parse(sessionStorage.getItem('app:kseft.save'));
      // what the app has in the very step in which the job is done, or a gnome found
      G.update = function (dt) { const jobs = G.missions.done.size, gnomes = G.missions.gnomes.size; step.call(G, dt); if (G.missions.done.size > jobs || G.missions.gnomes.size > gnomes) { const s = kept(); out.push([s.done, s.gnomes.length, s.money, G.player.money]); } };
      playStory(['nakup']); G.missions.done.clear(); G.missions.done.add('nakup');
      const n = G.city.gnomes[2]; if (G.player.vehicle) G.player.exit(true); G.player.place(n.x, n.z); G.update(1 / 60); delete G.update; return out; }""")
    check("a job is with the app in the moment it is done, not twenty seconds later", len(r) == 2 and r[0][0] == ['nakup'] and r[0][2] == r[0][3] >= 500, r)
    check("so is a gnome", r[-1][:2] == [['nakup'], 1] and r[-1][2] == r[-1][3] >= 1000, r)
    again()
    r = goes_on()
    check("thrown away right after that, he goes on with both", r['done'] == ['nakup'] and r['gnomes'] == [2] and r['money'] >= 1000, r)

    # ---- a new game ----
    phone((SAVE, QUIET), (SAVE, QUIET))
    g.pg.tap('#new')
    check("there is something to lose, so it asks", g.ev("() => kseft.state") == 'menu' and app() == page() == texts((SAVE, QUIET)), app())
    g.pg.tap('#new')
    r = [json.loads(x['kseft.save']) for x in (app(), page())]
    check("a new game takes the place of the old one in both", r[0] == r[1] and r[0]['money'] == 0 and r[0]['done'] == r[0]['gnomes'] == [] and r[0]['moles'] == {'best': 0, 'got': 0}, r[0])
    check("but not of the settings", json.loads(app()['kseft.settings']) == QUIET)
    again()
    r = goes_on()
    check("and the old one does not come back", r['money'] == 0 and r['done'] == r['gnomes'] == [] and r['arms'] == ['fists', 'paint'], r)

    # ---- a phone that cannot draw the game: what helps in the app is not what helps in a browser ----
    for here, words in ((False, ['Chromu', 'Safari']), (True, ['Obchodě Play', 'Android System WebView', 'Chrome'])):
        g.ev("(here) => { sessionStorage.clear(); sessionStorage.setItem('blind', '1'); if (here) sessionStorage.setItem('app', '1'); }", here)
        again("document.querySelector('#loading .spin') === null")
        r = g.ev("() => [document.querySelector('#loading h2').textContent, document.getElementById('tip').textContent, !!document.getElementById('tip').offsetParent]")
        check(f"no WebGL2 in {'the app' if here else 'a browser'}: it says what to do", r[2] and all(w in r[1] for w in words) and ('prohlížeč' in r[0].lower()) != here and ('Safari' in r[1]) != here, r)
        g.shot(f"postup-webgl2-{'app' if here else 'web'}", draw=False)

    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])
    print('FAILED:' if failed else 'all passed', failed or '')


run(t)
