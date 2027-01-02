"""drawing: a frame stays cheap, and what is left out of it is really out of sight"""
from h import run

SETUP = """() => {
  const k = window.kseft, G = k.game, R = k.renderer, p = G.player, gl = R.gl;
  let n = null;
  const count = (v, drawn) => { if (n) { n.calls++; n.verts += v; n.tris += drawn / 3; } };
  const one = gl.drawArrays.bind(gl), many = gl.drawArraysInstanced.bind(gl), shared = gl.drawElementsInstanced.bind(gl);
  gl.drawArrays = (mode, first, c) => { count(c, c); one(mode, first, c); };
  gl.drawArraysInstanced = (mode, first, c, i) => { count(c * i, c * i); many(mode, first, c, i); };
  // (people share their corners: each of them is worked out once, however many triangles meet there)
  gl.drawElementsInstanced = (mode, c, type, at, i) => { const it = R.instanced.find((q) => q.skin && [q.skin.picture, q.skin.shadow].some((s) => s.from * 2 === at && s.until[q.top] === c)), s = it.skin[at ? 'shadow' : 'picture']; count(s.corners[it.top] * i, c * i); shared(mode, c, type, at, i); };
  const picture = () => {
    const b = new Uint8Array(R.width * R.height * 4);
    gl.readPixels(0, 0, R.width, R.height, gl.RGBA, gl.UNSIGNED_BYTE, b);
    return new Uint32Array(b.buffer);
  };
  const was = R.chunks.map((c) => [c.box.slice(), c.can.slice()]), reach = R.instanced.map((i) => i.reach);
  // everything so big that nothing can be left out, and all of it able to open over the hero
  const all = (on) => {
    R.chunks.forEach((c, i) => {
      c.box.set(on ? was[i][0].map((_, j) => (j % 6 < 3 ? -1e6 : 1e6)) : was[i][0]);
      c.can.set(on ? was[i][1].map((v) => v | 2) : was[i][1]);
    });
    R.instanced.forEach((it, i) => (it.reach = on ? 1e6 : reach[i]));
  };
  window.T = {
    tick(n) { for (let i = 0; i < n; i++) { k.input.inCar = !!p.vehicle; k.input.poll(1/60); G.update(1/60); } },
    go(x, z, hour, car, span, moles) {
      if (p.vehicle) G.removeVehicle(p.vehicle);
      G.dialog = G.over = null; p.place(x, z); G.snapCamera(); G.clock = hour * 60;
      if (car) G.enterNow(G.spawnVehicle(car, x, z, 0));
      T.tick(20);
      if (moles) G.moles.holes.forEach((q, i) => Object.assign(q, { who: i ? 'miner' : 'neighbour', hat: i > 0, stay: 9, h: 1 }));
      G.span = span;
    },
    /** [calls, vertices, pixels that differ when nothing is left out, WebGL error, triangles] */
    frame() {
      const f = G.frame();
      n = { calls: 0, verts: 0, tris: 0 };
      R.render(f);
      const cost = n;
      n = null;
      const a = picture();
      all(true); R.render(f); all(false);
      const b = picture();
      let off = 0;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) off++;
      return [cost.calls, cost.verts, off, gl.getError(), Math.round(cost.tris)];
    },
  };
}"""

# what, where, hour, car, metres across the display (and all the moles looking out)
PLACES = [
    ('a street', 236, 318, 17, None, 24),
    ('the square at night', 368, 381, 23, None, 24),
    ('a fast car', 424, 320, 17, 'kuna', 50),
    ('the village at noon', 506, 50, 12, None, 24),
    ('long shadows of the church', 395, 262, 6.5, None, 24),
    ('behind a block of flats', 491, 105, 17, None, 24),
    ('a car in the woods', 60, 60, 8, 'kuna', 50),
    ('a bridge', 141, 318, 7, None, 30),
    ('the mole patch at night, nine helmets out', 54.6, 602.2, 23, None, 24, True),
]
# (now some 20 to 50 calls and 6 to 48 thousand vertices for the shadows and the picture together)
CALLS, VERTS = 60, 60000


def t(g):
    g.ev(SETUP)
    g.pg.tap("#new")
    g.step(0.5)
    failed = []

    def check(name, ok, extra=''):
        if not ok:
            failed.append(name)
        print(('ok   ' if ok else 'FAIL ') + name, extra)

    for name, *spot in PLACES:
        g.ev("(a) => T.go(...a)", spot)
        calls, verts, off, err, tris = g.ev("() => T.frame()")
        check(f"{name}: cheap", calls <= CALLS and verts <= VERTS, f'{calls} calls, {verts} vertices, {tris} triangles')
        check(f"{name}: nothing is missing", off == 0 and err == 0, [off, err])

    # a car with a door open is drawn by itself: six kinds of them in one street, with both doors wide open
    g.ev("""() => { T.go(236, 318, 23, null, 30); const G = kseft.game; G.vehicles = []; ['kuna', 'jezevec', 'policie', 'taxi', 'mravenec', 'bizon'].forEach((type, i) => { const v = G.spawnVehicle(type, 224 + (i % 3) * 12, 313 + Math.floor(i / 3) * 9, 0); for (const d of v.doors) d.stays = Infinity; }); T.tick(40); }""")
    calls, verts, off, err, tris = g.ev("() => T.frame()")
    wide = g.ev("() => kseft.game.vehicles.filter((v) => v.doors.every((d) => d.open > 0.9)).length")
    check("six cars with their doors open: cheap", wide == 6 and calls <= CALLS and verts <= VERTS, f'{calls} calls, {verts} vertices, {tris} triangles')
    check("six cars with their doors open: nothing is missing", off == 0 and err == 0, [off, err])

    # the other qualities draw through other buffers
    for clicks in (1, 2):
        g.ev("(n) => { for (let i = 0; i < n; i++) document.querySelector('[data-quality]').click(); }", clicks)
        name = g.ev("() => document.querySelector('[data-quality]').textContent")
        calls, verts, off, err, tris = g.ev("() => T.frame()")
        check(f"{name}: nothing is missing", off == 0 and err == 0, [off, err])

    print('FAILED:' if failed else 'all passed', failed or '')


run(t, w=390, h=844)
