"""the Android app updates itself: what the main menu offers in every state of the app, and that a browser knows nothing about it

The app is played here by a small window.kseftApp; its real side is android/java/cz/kseft/app/Updates.java.
"""
import json
from h import run

APP = """(() => {
  window.ASKED = 0; window.DONE = []; window.BROKEN = false; window.NOW = { state: 'none', version: 0, news: '', percent: 0, size: 0 };
  const may = (fn) => (...a) => { if (window.BROKEN) throw new Error('Java exception was raised during method invocation'); return fn(...a); };
  window.kseftApp = {
    version: may(() => 20),
    state: may(() => { ASKED++; return typeof NOW === 'string' ? NOW : JSON.stringify(NOW); }),
    update: may(() => { DONE.push('update'); NOW = { ...NOW, state: 'loading', percent: 0 }; }),
    browser: may(() => { DONE.push('browser'); }),
  };
})()"""
LOOK = """() => { const text = (id) => { const e = document.getElementById(id); return e.offsetParent ? e.textContent : null; };
  return { row: !!document.getElementById('update').offsetParent, go: text('update-go'), web: text('update-web'), say: text('update-say'), off: document.getElementById('update-go').disabled }; }"""
# nothing may stick out of the display, and playing stays the main thing to do
FITS = """() => { const box = (id) => document.getElementById(id).getBoundingClientRect(), menu = document.getElementById('menu'), up = box('update'), big = box('new');
  const small = document.querySelector('#menu [data-quality]').getBoundingClientRect(), mine = [...document.querySelectorAll('#update button')].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect());
  return { over: menu.scrollHeight - menu.clientHeight, wide: up.left >= 0 && up.right <= innerWidth, order: big.bottom <= up.top && up.bottom <= small.top,
    thumb: mine.every((b) => b.height >= 44), main: mine.every((b) => b.height < big.height || b.height * b.width < big.height * big.width) && box('continue').height === big.height }; }"""

TITLE = 'KŠEFT: směna hotová, hra se načítá rychleji a kreslí jen to, co je vidět'
READY = {'state': 'ready', 'version': 21, 'news': TITLE, 'percent': 0, 'size': 36568037}
LONG = 'KŠEFT: ' + 'tramvaj už nejezdí skrz hospodu, babka má novou nákupní tašku a policajti se bojí kapra, ' * 6
STATES = {
    'ready': READY,
    'permit': {**READY, 'state': 'permit'},
    'loading': {**READY, 'state': 'loading', 'percent': 42},
    'installing': {**READY, 'state': 'installing', 'percent': 100},
    'failed': {**READY, 'state': 'failed'},
    'long': {**READY, 'news': LONG},
}
SIZES = [(640, 360), (844, 390), (390, 844)]
SMALL = [(320, 568), (568, 320)]
# the words are whole, and at worst a swipe away
WHOLE = """() => { const say = document.getElementById('update-say'), menu = document.getElementById('menu'), b = say.getBoundingClientRect();
  return { cut: say.scrollHeight > say.clientHeight + 1 || say.scrollWidth > say.clientWidth + 1 || getComputedStyle(say).webkitLineClamp !== 'none', wide: b.left >= 0 && b.right <= innerWidth,
    reach: b.bottom + menu.scrollTop <= menu.scrollHeight && b.top + menu.scrollTop >= 0 }; }"""


def t(g):
    failed, abroad = [], []

    def check(name, ok, extra=''):
        if not ok:
            failed.append(name)
        print(('ok   ' if ok else 'FAIL ') + name, extra)

    def wait(seconds):
        g.pg.wait_for_timeout(seconds * 1000)

    def tell(state):
        """the app says this; what does the menu look like a moment later?"""
        g.ev("(s) => { NOW = s; }", state)
        wait(1.15)
        ripe()
        return g.ev(LOOK)

    def ripe():
        """a row that has just come up takes no taps for a moment"""
        g.pg.wait_for_function("!document.getElementById('update').classList.contains('fresh')", polling=50, timeout=5000)  # (the frames are held, so it cannot poll with them)

    def come_up(state):
        """from no row to this one, and no later than it takes to see it"""
        tell({'state': 'none'})
        g.ev("(s) => { NOW = s; }", state)
        g.pg.wait_for_function("!document.getElementById('update').hidden", polling=50, timeout=5000)  # (the frames are held, so it cannot poll with them)

    def again():
        g.pg.reload()
        g.pg.wait_for_function("window.kseft !== undefined", timeout=60000)
        g.ev("() => { window.__hold = true; }")

    g.pg.on('request', lambda r: r.url.startswith(('http://127.0.0.1', 'data:', 'blob:')) or abroad.append(r.url))
    small_print = "() => document.querySelector('#menu .credit').textContent"

    # ---- a browser ----
    again()
    wait(1.2)
    check("in a browser there is no offer and no version", not g.ev(LOOK)['row'] and 'Verze' not in g.ev(small_print), g.ev(LOOK))

    # ---- the app ----
    g.pg.context.add_init_script(APP)
    again()
    check("the app has its version in the small print", g.ev(small_print).endswith('(18+). Verze 20.'))
    r = tell({'state': 'none', 'version': 20, 'news': TITLE, 'percent': 0, 'size': 0})
    check("nothing new, nothing to see", not r['row'], r)
    r = tell(READY)
    check("a newer version is offered, with its size and what is new", r == {'row': True, 'go': 'AKTUALIZOVAT · 35 MB', 'web': None, 'say': 'Nového: hra se načítá rychleji a kreslí jen to, co je vidět', 'off': False}, r)
    r = tell({**READY, 'size': 0, 'news': 'KŠEFT: policajti už nestřílí skrz zeď'})
    check("an unknown size is left out", r['go'] == 'AKTUALIZOVAT' and r['say'] == 'Nového: policajti už nestřílí skrz zeď', r)
    r = tell({**READY, 'news': ''})
    check("so is an unknown title", r['say'] == 'Je venku nová verze.', r)

    g.pg.tap('#update-go')
    r = g.ev(LOOK)
    check("a tap starts it and is answered at once", g.ev("() => DONE") == ['update'] and r['go'] == 'STAHUJU 0 %' and r['off'], r)
    r = tell(STATES['loading'])
    g.pg.touchscreen.tap(*g.ev("() => { const b = document.getElementById('update-go').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }"))
    check("the percents go up and more taps do nothing", r['go'] == 'STAHUJU 42 %' and r['off'] and g.ev("() => DONE") == ['update'], r)
    r = tell(STATES['permit'])
    check("Android wants a permission: how to give it, or the browser", r['go'] == 'POVOLIT INSTALACI' and not r['off'] and 'Povolit z tohoto zdroje' in r['say'] and r['web'], r)
    r = tell(STATES['installing'])
    check("installing: what comes now, and no button", r['row'] and r['go'] is None and r['web'] is None and 'zase otevři' in r['say'] and 'Android' in r['say'], r)
    r = tell(STATES['failed'])
    check("it failed: once more, or the browser", r['go'] == 'ZKUSIT ZNOVU' and r['web'] == 'STÁHNOUT V PROHLÍŽEČI' and r['say'], r)
    g.pg.tap('#update-web')
    check("and that is what the button opens", g.ev("() => DONE") == ['update', 'browser'], g.ev("() => DONE"))
    r = tell(READY)
    check("whoever says no to Android has the button back", r['go'] == 'AKTUALIZOVAT · 35 MB' and not r['off'], r)

    # ---- a finger that was on its way to something else ----
    for button, state, what in (('#update-go', READY, 'update'), ('#update-web', STATES['failed'], 'browser')):
        g.ev("() => { DONE = []; }")
        come_up(state)
        g.pg.tap(button)
        faint = g.ev("() => +getComputedStyle(document.getElementById('update')).opacity")
        check(f"{button}: a tap right as the row comes up does nothing, while it is still lighting up", g.ev("() => DONE") == [] and faint < 1, (g.ev("() => DONE"), faint))
        wait(1.3)
        lit = g.ev("() => +getComputedStyle(document.getElementById('update')).opacity")
        g.pg.tap(button)
        check(f"{button}: 1.3 s later it does", g.ev("() => DONE") == [what] and lit == 1, (g.ev("() => DONE"), lit))
    tell(READY)
    g.ev("() => { DONE = []; NOW = %s; }" % json.dumps(STATES['failed']))
    g.pg.wait_for_function("document.getElementById('update-go').textContent === 'ZKUSIT ZNOVU'", polling=50, timeout=5000)  # (the frames are held, so it cannot poll with them)
    g.pg.tap('#update-go')
    check("a row that only changes takes taps all along", g.ev("() => DONE") == ['update'], g.ev("() => DONE"))

    # ---- titles nobody has thought of ----
    evil = 'KŠEFT: <img src=x onerror="window.EVIL=1"><b>tučně</b> & "uvozovky" \\ \u2028 </script>'
    r = tell({**READY, 'news': evil})
    check("a title is only text", r['say'] == 'Nového: ' + evil[7:] and not g.ev("() => window.EVIL || document.querySelectorAll('#update-say *').length"), r)

    # ---- it fits ----
    g.ev("() => { document.getElementById('continue').hidden = false; }")
    for name, state in STATES.items():
        tell(state)
        for w, h in SIZES:
            g.pg.set_viewport_size({'width': w, 'height': h})
            r = g.ev(FITS)
            check(f"{name}, {w}x{h}: it fits, and playing stays the main thing", r == {'over': 0, 'wide': True, 'order': True, 'thumb': True, 'main': True}, r)
            g.shot(f'update-{name}-{w}x{h}')
    # what the player is to do is never cut short, not even on the smallest phones
    for name in ('permit', 'loading', 'installing', 'failed'):
        tell(STATES[name])
        for w, h in SMALL:
            g.pg.set_viewport_size({'width': w, 'height': h})
            r = g.ev(WHOLE)
            check(f"{name}, {w}x{h}: all of the words are there", r == {'cut': False, 'wide': True, 'reach': True}, r)
            g.shot(f'update-{name}-{w}x{h}')
    tell(READY)
    for w, h in SMALL:
        g.pg.set_viewport_size({'width': w, 'height': h})
        g.shot(f'update-ready-{w}x{h}')
    g.pg.set_viewport_size({'width': 844, 'height': 390})

    # ---- how often it asks ----
    n = g.ev("() => ASKED")
    wait(4)
    n = g.ev("() => ASKED") - n
    check("it asks once a second", 3 <= n <= 5, n)
    g.pg.tap('#menu [data-songs]')
    g.ev("() => { ASKED = 0; }")
    wait(2.5)
    check("not at all under the list of songs, where nobody would see it", g.ev("() => ASKED") == 0, g.ev("() => ASKED"))
    g.pg.tap('#songs-close')
    g.ev("() => { kseft.play(false); ASKED = 0; }")
    wait(2.5)
    check("and not during the game", g.ev("() => ASKED") == 0, g.ev("() => ASKED"))
    g.ev("() => { NOW = %s; kseft.pause(); document.getElementById('quit').click(); }" % json.dumps(READY))
    wait(1.2)
    check("back in the menu it does again", g.ev(LOOK)['go'] == 'AKTUALIZOVAT · 35 MB', g.ev(LOOK))

    # ---- an app that has lost its mind ----
    for what in ('', 'null', '7', '{}', '{"state":7}', '{"state":"dancing"}', 'Android'):
        check(f"nonsense is no offer: {what!r}", not tell(what)['row'])
    r = tell({'state': 'ready'})
    check("half an answer is enough", r['go'] == 'AKTUALIZOVAT' and r['say'], r)
    ripe()
    g.ev("() => { BROKEN = true; }")
    g.pg.tap('#update-go')
    check("an app that throws offers nothing", not g.ev(LOOK)['row'])
    g.pg.context.add_init_script("window.BROKEN = true;")
    again()
    wait(1.2)
    check("not even at the start", not g.ev(LOOK)['row'] and 'Verze' not in g.ev(small_print))
    g.pg.tap('#new')
    if g.ev("() => kseft.state") == 'menu':
        g.pg.tap('#new')  # (there is a saved game, so it asks twice)
    g.step(1)
    check("and the game is played all the same", g.ev("() => kseft.state") == 'play')

    check("the page itself never asks the internet", not abroad, abroad[:3])
    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])
    print('FAILED:' if failed else 'all passed', failed or '')


run(t)
