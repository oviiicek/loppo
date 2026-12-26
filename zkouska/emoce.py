#!/usr/bin/env python3
"""Does the voice model really act? One reference voice, a few lines, emotion turned up in several ways.

    emoce.py OUT REF.wav     (ZONOS3_* point at the server and models)
"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np

from vyslovnost import decode, log

OUCH = 'Au, ty vole! To bolelo jak sviňa!'
YELL = 'Áu! Ty vole!! To bolelo jak sviňa!'
TAKES = [
    ('a-pained2', OUCH, {'emotions.pained': 2}),
    ('b-pained4', OUCH, {'emotions.pained': 4}),
    ('c-arousal2', OUCH, {'mood.arousal': 2}),
    ('d-loud1', OUCH, {'delivery.loud': 1}),
    ('e-mix-light', OUCH, {'emotions.pained': 1.5, 'mood.arousal': 1.5, 'delivery.loud': 0.7}),
    ('f-mix-mid', OUCH, {'emotions.pained': 2.5, 'mood.arousal': 2, 'delivery.loud': 1}),
    ('g-yell-light', YELL, {'emotions.pained': 1.5, 'mood.arousal': 1.5, 'delivery.loud': 0.7}),
    ('h-angry-light', 'Kam čumíš, vole?! Seš normální?!', {'emotions.angry': 2, 'mood.arousal': 1, 'delivery.loud': 0.7}),
    ('i-angry-mid', 'Kam čumíš, vole?! Seš normální?!', {'emotions.angry': 3, 'mood.arousal': 2, 'delivery.loud': 1}),
    ('j-scared-light', 'Nestřílejte, su enom komparz!', {'emotions.scared': 4, 'mood.arousal': 1}),
    ('k-scared-mid', 'Nestřílejte, su enom komparz!', {'emotions.scared': 7, 'mood.arousal': 1.5}),
    ('l-happy', 'No konečně! Ty seš zlatej ogar!', {'emotions.happy': 2.5, 'expressive.expressive': 3}),
]


def acoustics(path: Path) -> dict:
    x = decode(path)
    loud = x[np.abs(x) > 0.02]
    spec = np.abs(np.fft.rfft(loud)) ** 2
    freq = np.fft.rfftfreq(len(loud), 1 / 16000)
    hop, n, f0 = 160, 640, []
    for i in range(0, len(x) - n, hop):
        c = x[i:i + n]
        if np.sqrt(np.mean(c ** 2)) < 0.02:
            continue
        c = c - c.mean()
        r = np.correlate(c, c, 'full')[n - 1:]
        k = 32 + int(np.argmax(r[32:266]))
        if r[k] > 0.55 * r[0]:
            f0.append(16000 / k)
    q = np.percentile(f0, [50, 90]) if len(f0) > 5 else [0, 0]
    return {'secs': round(len(x) / 16000, 1), 'level': round(float(20 * np.log10(np.sqrt(np.mean(loud ** 2)) + 1e-9)), 1),
            'f0': round(float(q[0])), 'f0_hi': round(float(q[1])),
            # share of energy above 1 kHz: a raised, pushed voice has much more of it
            'bright': round(float(spec[freq > 1000].sum() / spec.sum()), 3)}


def main(out: Path, ref: Path):
    out.mkdir(parents=True, exist_ok=True)
    models = Path(os.environ['ZONOS3_MODELS'])
    build = Path(os.environ['ZONOS3_SERVER']).parent
    codes = out / 'ref.codes.npy'
    t = time.time()
    subprocess.run([str(build / 'zac-encoder-cli'), str(models / 'zac-encoder.gguf'), str(models / 'ssl-teacher.gguf'),
                    '--audio', str(ref), str(codes)], check=True)
    rows = np.load(codes).astype(int)
    log(f'reference encoded once in {time.time() - t:.0f}s, codes {rows.shape}')
    args = [os.environ['ZONOS3_SERVER'], str(models / 'backbone-ptq.gguf'), '--zac', str(models / 'zac-keep2.gguf'),
            '--cpu', '--batch', '1', '--steer', str(models / 'steer.gguf'), '--tts-default-voices-dir', '',
            '--port', '1919']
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
    listing = json.loads(urllib.request.urlopen('http://127.0.0.1:1919/v2/controls', timeout=20).read())
    log('controls:', json.dumps(listing)[:3000])
    report = {}
    for name, text, controls in TAKES:
        for seed in (7, 8, 9):
            body = {'text': text, 'language': 'cs', 'stream': False, 'format': 'wav', 'seed': seed,
                    'speaker_mode': 'reference', 'speaker_reference_codes': rows.tolist()}
            if controls:
                body['controls'] = controls
            req = urllib.request.Request('http://127.0.0.1:1919/v2/generate', data=json.dumps(body).encode(),
                                         headers={'Content-Type': 'application/json'})
            path = out / f'{name}-{seed}.wav'
            t = time.time()
            try:
                with urllib.request.urlopen(req, timeout=900) as r:
                    path.write_bytes(r.read())
            except urllib.error.HTTPError as e:
                log(name, seed, e.code, e.read()[:600])
                continue
            report[f'{name}-{seed}'] = a = acoustics(path)
            a['took'] = round(time.time() - t)
            log(name, seed, a)
    server.terminate()

    from faster_whisper import WhisperModel
    ear = WhisperModel('small', device='cpu', compute_type='int8')
    for key, a in report.items():
        segs, _ = ear.transcribe(decode(out / f'{key}.wav'), language='cs', beam_size=3,
                                 condition_on_previous_text=False)
        a['heard'] = ' '.join(s.text for s in segs).strip()
        log(key, a['heard'])
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(out / f'{key}.wav'), '-b:a', '96k',
                        str(out / f'{key}.mp3')], check=True)
    (out / 'emoce.json').write_text(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
