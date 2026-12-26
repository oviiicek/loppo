#!/usr/bin/env python3
"""Second round of the listening test: ZONOS3 again, but copying lively Czech voices instead of a flat one.

    vyslovnost2.py refs moss|xtts OUT     make lively reference clips (synthetic voices only)
    vyslovnost2.py say OUT JIRKA REFS     pick the liveliest references and speak the test lines
"""
import base64
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from vyslovnost import LINES, decode, log

# exclamatory and colloquial on purpose: a copying model takes the melody over together with the voice.
# None of the test lines is in it.
REF = ('No to snad neni možný! Ty vole, tos viděl?! Hele, poslouchej, tohle ti musím říct. '
       'Von tam přišel a úplně normálně mi sežral svačinu! Já se z toho picnu!')


def melody(path: Path) -> tuple[float, float]:
    """median pitch in Hz, and how far it moves (10th to 90th percentile, semitones)"""
    import numpy as np
    x, sr = decode(path), 16000
    hop, n, found = 160, 640, []
    for i in range(0, len(x) - n, hop):
        c = x[i:i + n]
        if np.sqrt(np.mean(c ** 2)) < 0.02:
            continue
        c = c - c.mean()
        r = np.correlate(c, c, 'full')[n - 1:]
        lo, hi = sr // 500, sr // 60
        k = lo + int(np.argmax(r[lo:hi]))
        if r[k] > 0.55 * r[0]:
            found.append(sr / k)
    if len(found) < 10:
        return 0.0, 0.0
    q = np.percentile(found, [10, 50, 90])
    return float(q[1]), float(12 * np.log2(q[2] / q[0]))


def refs(engine: str, out: Path):
    if engine == 'moss':
        cli, model = os.environ['MOSS_CLI'], os.environ['MOSS_MODEL']
        for seed in (41, 42, 43, 44, 45, 46):
            path = out / f'moss-{seed}.wav'
            t = time.time()
            r = subprocess.run([cli, '--model', model, '--text', REF, '--language', 'Czech', '--seed', str(seed),
                                '--output', str(path), '--max-new-tokens', '600'],
                               capture_output=True, text=True, timeout=1500)
            log('moss', seed, r.returncode, f'{time.time() - t:.0f}s')
    else:
        from TTS.api import TTS
        tts = TTS('tts_models/multilingual/multi-dataset/xtts_v2')
        for speaker in ('Damien Black', 'Sofia Hellen', 'Viktor Menelaos'):
            tts.tts_to_file(text=REF, language='cs', speaker=speaker,
                            file_path=str(out / f'xtts-{speaker.split()[0].lower()}.wav'))
            log('xtts', speaker)


def judge_refs(folder: Path) -> dict:
    import difflib
    import re

    from faster_whisper import WhisperModel

    def plain(t):
        return re.sub(r'\s+', ' ', re.sub(r'[^\w\s]', ' ', t.lower())).strip()

    ear = WhisperModel('medium', device='cpu', compute_type='int8')
    found = {}
    for path in sorted(folder.glob('*.wav')):
        x = decode(path)
        segs, _ = ear.transcribe(x, language='cs', beam_size=3, condition_on_previous_text=False)
        heard = ' '.join(s.text for s in segs).strip()
        _, _, every = ear.detect_language(audio=x)
        hz, moves = melody(path)
        r = {'score': difflib.SequenceMatcher(None, plain(REF), plain(heard), autojunk=False).ratio(),
             'cs': float(dict(every).get('cs', 0)), 'hz': hz, 'moves': moves, 'secs': len(x) / 16000, 'heard': heard}
        log(f'{path.stem:14} score {r["score"]:.2f} cs {r["cs"]:.2f} {hz:.0f} Hz moves {moves:.1f} st '
            f'{r["secs"]:.1f} s | {heard}')
        found[path] = r
    return found


def say(out: Path, jirka: Path, folder: Path):
    found = judge_refs(folder)

    def best(prefix: str, female: bool):
        pool = [(p, r) for p, r in found.items()
                if p.stem.startswith(prefix) and r['score'] >= 0.85 and (r['hz'] > 165) == female and r['secs'] < 25]
        if not pool:
            return None
        # lively, but not the wild jumps of a broken take, and clearly Czech
        return max(pool, key=lambda pr: min(pr[1]['moves'], 14) / 14 + 1.5 * pr[1]['score'] + pr[1]['cs'])[0]

    takes = [('5a-jirka-s-melodii', jirka, 'embedding',
              {'pitch.pitch_range': 1.5, 'expressive.expressive': 1.5, 'delivery.conversational': 1})]
    for name, path in (('5b-zivy-muz', best('moss', False)), ('5c-zivy-muz-2', best('xtts', False)),
                       ('5d-ziva-zena', best('moss', True) or best('xtts', True))):
        if path:
            takes.append((name, path, 'reference', {}))
            log(name, 'copies', path.stem)

    models = Path(os.environ['ZONOS3_MODELS'])
    args = [os.environ['ZONOS3_SERVER'], str(models / 'backbone-ptq.gguf'), '--zac', str(models / 'zac-keep2.gguf'),
            '--cpu', '--batch', '1', '--spk-encoder', str(models / 'spk-encoder.gguf'),
            '--zac-encoder', str(models / 'zac-encoder.gguf'), '--ssl-teacher', str(models / 'ssl-teacher.gguf'),
            '--steer', str(models / 'steer.gguf'), '--tts-default-voices-dir', '', '--port', '1919']
    heads = os.environ.get('ZONOS3_HEADS', '')
    if heads:
        args += ['--laci-heads', f'cs={heads}']
    with open('zonos3-server.log', 'w') as fh:
        server = subprocess.Popen(args, stdout=fh, stderr=subprocess.STDOUT)
    for _ in range(600):
        try:
            urllib.request.urlopen('http://127.0.0.1:1919/v2/health', timeout=2).read()
            break
        except OSError:
            if server.poll() is not None:
                log(Path('zonos3-server.log').read_text()[-3000:])
                sys.exit(f'server exited with {server.returncode}')
            time.sleep(0.5)

    for name, ref, mode, controls in takes:
        clip = base64.b64encode(ref.read_bytes()).decode()
        for i, text in enumerate(LINES):
            body = {'text': text, 'language': 'cs', 'stream': False, 'format': 'wav', 'seed': 7 + i,
                    'speaker_mode': mode, 'speaker_audio_base64': clip, 'speaker_audio_name': 'ref.wav'}
            if controls:
                body['controls'] = controls
            req = urllib.request.Request('http://127.0.0.1:1919/v2/generate', data=json.dumps(body).encode(),
                                         headers={'Content-Type': 'application/json'})
            t = time.time()
            try:
                with urllib.request.urlopen(req, timeout=900) as r:
                    (out / f'{name}-{i}.wav').write_bytes(r.read())
                log('zonos', name, i, f'{time.time() - t:.0f}s')
            except urllib.error.HTTPError as e:
                log('zonos', name, i, e.code, e.read()[:400])
    server.terminate()
    for path in out.glob('*-0.wav'):
        name = path.stem.rsplit('-', 1)[0]
        hz, moves = zip(*(melody(out / f'{name}-{i}.wav') for i in range(4) if (out / f'{name}-{i}.wav').exists()))
        log(f'{name}: {sum(hz) / len(hz):.0f} Hz, melody moves {sum(moves) / len(moves):.1f} st')


if __name__ == '__main__':
    out = Path(sys.argv[3] if sys.argv[1] == 'refs' else sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    if sys.argv[1] == 'refs':
        refs(sys.argv[2], out)
    else:
        say(out, Path(sys.argv[3]), Path(sys.argv[4]))
