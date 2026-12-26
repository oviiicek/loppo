"""Writes down every finished clip again, to catch words lost when the takes were cut."""
import difflib, importlib.util, json, sys
from pathlib import Path

game = Path(sys.argv[1]).resolve()
spec = importlib.util.spec_from_file_location('h', game / 'tools' / 'hlasy.py')
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)
shard, of, out = int(sys.argv[2]), int(sys.argv[3]), Path(sys.argv[4])

ear = h.Ear('small')
report = json.loads((game / 'voice' / 'report.json').read_text(encoding='utf-8'))[shard::of]
found = []
for r in report:
    wav = h.read(game / 'voice' / 'clips' / f"{r['key']}.mp3")
    cried = r['mood'] == 'pain'
    want = h.plain(h.words(r['text'], cried))
    got = ear(want, wav)
    heard = h.plain(got['heard'])
    if cried:
        # the cry in front is extra: compare from where the sentence starts
        blocks = difflib.SequenceMatcher(None, want, heard, autojunk=False).get_matching_blocks()
        first = next((b for b in blocks if b.size >= 3), None)
        if first:
            heard = heard[max(0, first.b - first.a):]
    matched = difflib.SequenceMatcher(None, want, heard, autojunk=False).get_matching_blocks()
    covered = [0] * len(want)
    for b in matched:
        for i in range(b.a, b.a + b.size):
            covered[i] = 1
    edge = max(4, len(want) // 6)
    found.append({'key': r['key'], 'v': r['v'], 'mood': r['mood'], 'text': r['text'], 'heard': got['heard'],
                  'score': round(difflib.SequenceMatcher(None, want, heard, autojunk=False).ratio(), 3),
                  'before': r['score'], 'start': round(sum(covered[:edge]) / max(1, len(covered[:edge])), 2),
                  'end': round(sum(covered[-edge:]) / max(1, len(covered[-edge:])), 2),
                  'seconds': round(len(wav) / h.RATE, 2)})
out.mkdir(parents=True, exist_ok=True)
(out / f'overeni-{shard}.json').write_text(json.dumps(found, ensure_ascii=False, indent=1), encoding='utf-8')
