"""the car radio and the song list: songs start, change, pause, resume and show their words"""
import pathlib, time
from h import run

SUNG = len(list((pathlib.Path(__file__).resolve().parent.parent / 'radio/songs').glob('*.mp3')))

SETUP = """() => {
  const k = window.kseft, G = k.game, p = G.player;
  window.T = {
    tick(n = 1) { for (let i = 0; i < n; i++) { k.input.inCar = !!p.vehicle; k.input.poll(1/60); G.update(1/60); } },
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

    def real(seconds):
        """let sound actually play"""
        time.sleep(seconds)

    songs = g.ev("() => kseft.audio.radio.songs.map((s) => [s.id, s.station, s.title, s.duration, s.lines.length])")
    check("every sung song is listed", len(songs) == SUNG, [len(songs), SUNG])

    g.ev("() => { const G = kseft.game, p = G.player; G.peds.reset(); p.place(236, 244); const v = G.spawnVehicle('kuna', 236, 246, 0); G.enterNow(v); G.snapCamera(); kseft.audio.station = 0; G.dialog = null; }")
    g.ev("() => T.tick(30)")
    real(1.5)
    g.ev("() => T.tick(5)")
    st = g.ev("() => { const r = kseft.audio.radio; return [r.busy, kseft.audio.context.state, r.caption()]; }")
    check("getting in a car starts a song of the station", st[0], st)
    real(2.5)
    g.ev("() => { T.tick(2); for (let i = 0; i < 3; i++) kseft.hud.update(0.1); }")
    lyric = g.ev("() => [!document.getElementById('lyric').hidden, document.getElementById('lyric-text').textContent]")
    check("words are printed while it plays", lyric[0] and lyric[1], lyric)
    g.shot("r1-incar")

    a = g.ev("() => kseft.audio.radio.now.song.id")
    g.ev("() => { kseft.game.player.vehicle = null; T.tick(3); }")
    check("getting out stops it", not g.ev("() => kseft.audio.radio.busy"))
    g.ev("() => { const G = kseft.game, v = G.vehicles.find((v) => Math.hypot(v.x - G.player.x, v.z - G.player.z) < 6); G.enterNow(v); T.tick(3); }")
    real(1.0)
    b = g.ev("() => [kseft.audio.radio.now?.song.id, kseft.audio.context.currentTime - kseft.audio.radio.now?.since]")
    check("getting back in carries on", b[0] == a and b[1] > 2.5, [a, b])

    g.ev("() => { kseft.input.pressed.add('radio'); T.tick(1); }")
    real(1.0)
    g.ev("() => T.tick(3)")
    c = g.ev("() => [kseft.audio.station, kseft.audio.radio.now?.song.station]")
    check("changing station changes the song", c[0] == 1 and c[1] in (1, None), c)

    # the end of a song leads to the next one of the station
    # (the announcer has his say first)
    g.ev("() => { kseft.audio.station = 0; }")
    for _ in range(12):
        real(1.0)
        g.ev("() => T.tick(3)")
        if g.ev("() => kseft.audio.radio.busy"):
            break
    real(1.0)
    first = g.ev("() => kseft.audio.radio.now?.song.id")
    d = g.ev("() => kseft.audio.radio.now?.song.duration")
    check("a song is on", first is not None, [first, d])
    g.ev("() => { const r = kseft.audio.radio; r.now.source.stop(); }")
    real(0.3)
    real(2.0)
    g.ev("() => T.tick(3)")
    real(0.8)
    nxt = g.ev("() => kseft.audio.radio.now?.song.id")
    check("then the next one", nxt and nxt != first, [first, nxt])

    # pause menu has the song list
    g.ev("() => { kseft.pause(); }")
    real(0.3)
    g.draw()
    g.pg.tap("#pausemenu [data-songs]")
    real(0.5)
    check("song list opens", g.ev("() => !document.getElementById('songs').hidden"))
    g.pg.tap(".song >> nth=2")
    real(3.5)
    st = g.ev("() => [kseft.audio.radio.playing && [kseft.audio.radio.playing.song.id, +kseft.audio.radio.playing.t.toFixed(1)], document.querySelectorAll('#song-lyrics p').length, document.querySelector('#song-lyrics p.now')?.textContent ?? null]")
    check("a song plays from the list", st[0] and st[0][1] > 1 and st[1] > 4, st)
    # let the game's own loop run again (some songs play a good while before anybody sings)
    g.pg.evaluate("() => { window.__hold = false; for (const cb of window.__queue.splice(0)) requestAnimationFrame(cb); }")
    for _ in range(60):
        real(0.5)
        st = g.ev("() => document.querySelector('#song-lyrics p.now')?.textContent ?? null")
        if st:
            break
    g.shot("r2-songs", draw=False)
    check("the sung line is marked", st, st)
    g.pg.evaluate("window.__hold = true")
    g.pg.tap("#songs-close")
    real(0.3)
    check("closing stops the song", g.ev("() => !kseft.audio.radio.playing && document.getElementById('songs').hidden"))
    check("back to the pause menu", g.ev("() => kseft.state === 'pause'"), g.ev("() => kseft.state"))
    g.ev("() => kseft.resume()")

    errs = [e for e in g.errors if e.startswith('PAGEERROR') or 'Uncaught' in e]
    check("no page errors", not errs, errs[:3])
    print('FAILED:' if failed else 'all passed', failed or '')


run(t)
