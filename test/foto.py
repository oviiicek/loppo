"""photos of the built game, to look at what a change did

  python3 test/foto.py hospoda 236,244 scene:pub:franta [--cas 22:30] [--dest] [--auto kuna] [--rozsah 80] [--vyska]

what: a place (hospoda), a spot (x,z), or a story picture (scene:PICTURE:HEAD); anything unknown lists what there is
--cas time of day, --dest rain, --auto sit in a car, --rozsah how many metres fit on the screen, --vyska phone upright
Pictures go to /tmp/shots/foto-*.jpg, the options are part of the name. Run ./build.sh first.
"""
import argparse, pathlib, re, sys
from h import run

SRC = pathlib.Path(__file__).resolve().parent.parent / 'src'


def names(file, kind):
    """the words of a union type such as  export type PlaceId = 'pub' | 'garage';"""
    return re.findall(r"'(\w+)'", re.search(rf'export type {kind} =([^;]*);', (SRC / file).read_text()).group(1))


SCENES, HEADS = names('ui/places.ts', 'PlaceId'), names('ui/cast.ts', 'Who')
CARS = re.findall(r'^  (\w+): \{ name:', (SRC / 'game/vehicle.ts').read_text(), re.M)

a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
a.add_argument('what', nargs='+')
a.add_argument('--cas', default='17:05')
a.add_argument('--dest', action='store_true')
a.add_argument('--auto', choices=CARS)
a.add_argument('--rozsah', type=float)
a.add_argument('--vyska', action='store_true')
o = a.parse_args()
time = re.fullmatch(r'([01]?\d|2[0-3]):([0-5]\d)', o.cas)
if not time:
    a.error('--cas wants a time such as 22:30')
CLOCK = int(time[1]) * 60 + int(time[2])
TAIL = ''.join('-' + x for x in (
    'vyska' if o.vyska else '', o.cas.replace(':', '') if o.cas != '17:05' else '', 'dest' if o.dest else '',
    o.auto or '', f'{o.rozsah:g}m' if o.rozsah else '') if x)
bad = []

GO = """([x, z, clock, wet, car]) => { const G = kseft.game, p = G.player;
  if (p.vehicle) G.removeVehicle(p.vehicle);
  p.place(x, z); G.clock = clock; G.wet = wet ? 1 : 0; G.rain = wet; G.snapCamera();
  if (car) G.enterNow(G.spawnVehicle(car, x, z, 0)); }"""
SCENE = """([place, voice]) => { const G = kseft.game;
  G.talk([{ who: voice, voice, text: 'Tady stojím a takhle vypadám.' }], undefined, place);
  for (let i = 0; i < 25; i++) kseft.hud.update(0.1);
  kseft.panels.update(); }"""


def t(g):
    g.pg.tap("#new")
    g.step(0.5)
    places = g.ev("() => Object.fromEntries(Object.values(kseft.game.city.places).map((q) => [q.id, [q.x, q.z]]))")
    for what in o.what:
        name = 'foto-' + re.sub(r'[:,]', '-', what) + TAIL
        spot = re.fullmatch(r'(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)', what)
        if what.startswith('scene:'):
            _, place, voice = (what + ':tonda').split(':')[:3]
            if place not in SCENES or voice not in HEADS:
                bad.append(f"{what}: pictures are {', '.join(SCENES)}; heads are {', '.join(HEADS)}")
                continue
            g.ev(SCENE, [place, voice])
            g.pg.wait_for_timeout(300)
            g.shot(name, draw=False)
            g.ev("() => { kseft.game.dialog = null; kseft.hud.update(0.1); kseft.panels.update(); }")
        else:
            at = [float(v) for v in spot.groups()] if spot else places.get(what)
            if not at or max(at) > 800:
                bad.append(f"{what}: places are {', '.join(sorted(places))}; a spot is x,z between 0 and 800")
                continue
            g.ev(GO, [*at, CLOCK, o.dest, o.auto])
            g.step(1)
            g.ev("() => { kseft.game.dialog = null; kseft.game.toasts = []; kseft.game.banner = null; }")
            if o.rozsah:
                g.ev("(m) => { kseft.game.span = m; }", o.rozsah)
            g.shot(name)
        print(f'/tmp/shots/{name}.jpg')


run(t, **({'w': 390, 'h': 844} if o.vyska else {}))
if bad:
    sys.exit('unknown ' + '\nunknown '.join(bad))
