"""helpers for driving the built game in headless Chrome with its own draw loop held still"""
import functools, http.server, pathlib, threading, time
from playwright.sync_api import sync_playwright

ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"]
DIST = str(pathlib.Path(__file__).resolve().parent.parent / "dist")
HOLD = """
(() => {
  const real = window.requestAnimationFrame.bind(window);
  window.__hold = false;
  window.__queue = [];
  window.requestAnimationFrame = (cb) => { if (window.__hold) { window.__queue.push(cb); return 0; } return real(cb); };
})();
"""

# the calendar of the phone: the clock runs on, but from the noon of the given day
DATE = """
((day) => {
  const Real = Date;
  let shift = 0;
  window.__date = (iso) => { const [y, m, d] = iso.split('-'); shift = new Real(y, m - 1, d, 12).getTime() - Real.now(); };
  window.__date(day);
  const now = () => Real.now() + shift;
  window.Date = new Proxy(Real, {
    construct: (T, args) => new T(...(args.length ? args : [now()])),
    apply: () => new Real(now()).toString(),
    get: (T, key) => (key === 'now' ? now : Reflect.get(T, key)),
  });
})(%r);
"""

# for the tests of the dubbing: somebody says something in an empty town, and which recordings really began to play
SPEECH = """() => {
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

# takes recordings off the shelf of the game, [folder, [[id, seconds or null], ...]]: how many can be played, and which are not there or not as long as the game thinks
LISTEN = """async ([folder, list]) => { const S = kseft.voices.shelf, ctx = new OfflineAudioContext(1, 1, 24000), bad = []; let good = 0;
  const one = async ([id, seconds]) => { const mp3 = await S.take(folder, id), said = seconds ?? S.size(id) / 4000; if (!mp3) return bad.push([id, 'missing']);
    const buffer = await ctx.decodeAudioData(mp3).catch(() => null);
    if (!buffer || buffer.duration < 0.2 || Math.abs(buffer.duration - said) > 0.25) bad.push([id, buffer ? [buffer.duration, said] : 'broken']); else good++; };
  const many = folder === 'voice' ? 40 : 3;
  for (let i = 0; i < list.length; i += many) await Promise.all(list.slice(i, i + many).map(one));
  return [good, bad]; }"""

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

def serve(directory=DIST):
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=directory))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

class Game:
    # (an ordinary day whatever the real one is, or New Year's Eve would come into every test)
    def __init__(self, p, w=844, h=390, dpr=1.5, touch=True, path="kseft.html", storage=None, date='2026-12-15'):
        self.srv = serve(DIST)
        self.b = p.chromium.launch(channel="chrome", args=ARGS)
        ctx = self.b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, has_touch=touch, is_mobile=touch)
        ctx.add_init_script(HOLD)
        ctx.add_init_script(DATE % date)
        if storage:
            ctx.add_init_script("".join(f"localStorage.setItem({k!r}, {v!r});" for k, v in storage.items()))
        self.pg = ctx.new_page()
        self.errors = []
        self.pg.on("console", lambda m: (m.type in ("error", "warning")) and self.errors.append(m.text))
        self.pg.on("pageerror", lambda e: self.errors.append("PAGEERROR " + str(e)))
        t = time.time()
        self.pg.goto(f"http://127.0.0.1:{self.srv.server_port}/{path}")
        self.pg.wait_for_function("window.kseft !== undefined", timeout=180000)
        self.pg.evaluate("window.__hold = true")
        self.boot_time = round(time.time() - t, 1)

    def ev(self, js, arg=None):
        return self.pg.evaluate(js, arg)

    def day(self, date):
        """the phone slept until this day; the game finds out when it next looks"""
        self.ev("(date) => __date(date)", date)

    def step(self, seconds, menu=False):
        """run the simulation without drawing"""
        fn = "attract" if menu else "update"
        return self.ev("""([n, fn]) => { const k = window.kseft; for (let i = 0; i < n; i++) { if (fn === 'update') { k.input.inCar = !!k.game.player.vehicle; k.input.poll(1/60); } k.game[fn](1/60); } }""", [int(seconds * 60), fn])

    def draw(self, hud=True):
        self.ev("""(hud) => { const k = window.kseft; k.renderer.render(k.game.frame()); if (hud && k.state === 'play') { for (let i = 0; i < 3; i++) k.hud.update(0.1); k.panels?.update(); } }""", hud)

    def shot(self, name, draw=True):
        if draw:
            self.draw()
        pathlib.Path("/tmp/shots").mkdir(exist_ok=True)
        self.pg.screenshot(path=f"/tmp/shots/{name}.jpg", type="jpeg", quality=82)

    def close(self):
        self.b.close()
        self.srv.shutdown()

def run(fn, **kw):
    with sync_playwright() as p:
        g = Game(p, **kw)
        try:
            print("boot", g.boot_time, "s")
            fn(g)
        finally:
            for e in g.errors[:25]:
                print("  !", e[:300])
            g.close()
