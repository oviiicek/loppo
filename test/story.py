"""plays every story job in the built game and fails on anything unfinished or any page error"""
import pathlib, sys
from h import run

JOBS = 12
bot = (pathlib.Path(__file__).parent / 'bot.js').read_text()
failed = []

def t(g):
    g.ev(bot + "; null")
    g.pg.tap("#new")
    g.step(0.5)
    log = g.ev("() => window.playStory()")
    for line in log:
        print(line)
    done = g.ev("window.kseft.game.missions.done.size")
    broken = [e for e in g.errors if e.startswith("PAGEERROR")]
    if done != JOBS or broken:
        failed.append((done, broken[:3]))

run(t)
if failed:
    sys.exit(f"story broke: {failed}")
print("story OK")
