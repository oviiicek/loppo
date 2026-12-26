#!/usr/bin/env python3
"""The same few lines from several voice models, so a person can pick the pronunciation by ear.

    vyslovnost.py say ENGINE OUT [REF]   speak the lines (each engine needs its own packages)
    vyslovnost.py pack OUT               check them with Whisper and make one mp3 per voice
"""
import base64
import json
import os
import subprocess
import sys
import time
import wave
from pathlib import Path

LINES = [
    'No to sedlo jak prdel na hrnec!',
    'Šéfe! Nemáš chálku? Od rána sem neměl nic. Enom jednu slivovicu, a ta sa nepočítá.',
    'Tondo! Ogare! Tož už sem myslela, že tě zavřeli.',
    'Au, ty vole! To bolelo jak sviňa!',
]
# what the cloning models copy the voice from: spoken by a freely licensed Czech voice, not by a person we picked
REF = ('Dobrý den, pane sousede! Tak co, jak se vám daří? Já vám řeknu, včera sem byl v hospodě '
       'a to bylo něco. Chlapi, to byste nevěřili, co se tam všechno dělo!')

XTTS_SPEAKERS = ['Damien Black', 'Viktor Menelaos', 'Luis Moray', 'Baldur Sanjin', 'Kumar Dahl',
                 'Claribel Dervla', 'Sofia Hellen', 'Barbora MacLean']


def log(*a):
    print(*a, flush=True)


def piper(out: Path, ref: Path | None):
    from piper import PiperVoice
    voice = PiperVoice.load(os.environ['PIPER_MODEL'])
    for name, text in [(f'jirka-{i}', t) for i, t in enumerate(LINES)] + [('ref', REF)]:
        with wave.open(str(out / f'{name}.wav'), 'wb') as w:
            voice.synthesize_wav(text, w)
        log('piper', name)


def xtts(out: Path, ref: Path):
    from TTS.api import TTS
    tts = TTS('tts_models/multilingual/multi-dataset/xtts_v2')
    known = list(tts.speakers or [])
    log('speakers:', known)
    jobs = [(s.replace(' ', '_'), {'speaker': s}) for s in XTTS_SPEAKERS if s in known]
    jobs.append(('podle-jirky', {'speaker_wav': str(ref)}))
    for name, who in jobs:
        for i, text in enumerate(LINES):
            t = time.time()
            try:
                tts.tts_to_file(text=text, language='cs', file_path=str(out / f'{name}-{i}.wav'), **who)
            except Exception as e:  # one speaker failing must not lose the others
                log(name, i, 'failed:', repr(e)[:300])
                continue
            log('xtts', name, i, f'{time.time() - t:.0f}s')


def nano(out: Path, ref: Path):
    repo = Path(os.environ['NANO_REPO'])
    for i, text in enumerate(LINES):
        cmd = [sys.executable, 'infer_onnx.py', '--prompt-audio-path', str(ref.resolve()), '--text', text,
               '--output-audio-path', str((out / f'jirka-{i}.wav').resolve()), '--disable-wetext-processing',
               '--cpu-threads', '4', '--seed', str(5 + i)]
        t = time.time()
        r = subprocess.run(cmd, cwd=repo, capture_output=True, text=True)
        log('nano', i, r.returncode, f'{time.time() - t:.0f}s')
        if r.returncode:
            log(r.stdout[-1500:], r.stderr[-3000:])


def moss(out: Path, ref: Path):
    cli, model = os.environ['MOSS_CLI'], os.environ['MOSS_MODEL']

    def run(name: str, text: str, seed: int, reference: Path | None = None) -> bool:
        cmd = [cli, '--model', model, '--text', text, '--language', 'Czech', '--seed', str(seed),
               '--output', str(out / f'{name}.wav'), '--max-new-tokens', '600']
        if reference:
            cmd += ['--reference', str(reference)]
        t = time.time()
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=1500)
        log('moss', name, r.returncode, f'{time.time() - t:.0f}s')
        if r.returncode:
            log(r.stdout[-1500:], r.stderr[-3000:])
        return r.returncode == 0

    # two voices of the model's own, each made once and then copied for every line
    for voice, seed in (('vlastni-a', 3), ('vlastni-b', 11)):
        if not run(f'{voice}-vzor', REF, seed):
            continue
        for i, text in enumerate(LINES):
            run(f'{voice}-{i}', text, 20 + i, out / f'{voice}-vzor.wav')
    for i, text in enumerate(LINES):
        run(f'podle-jirky-{i}', text, 30 + i, ref)
    for extra in out.glob('*-vzor.wav'):
        extra.rename(extra.with_suffix('.keep'))


def zonos(out: Path, ref: Path):
    import urllib.request

    models = Path(os.environ['ZONOS3_MODELS'])
    args = [os.environ['ZONOS3_SERVER'], str(models / 'backbone-ptq.gguf'), '--zac', str(models / 'zac-keep2.gguf'),
            '--cpu', '--batch', '1', '--spk-encoder', str(models / 'spk-encoder.gguf'),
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
    clip = base64.b64encode(ref.read_bytes()).decode()
    for voice, controls in (('podle-jirky', {}), ('podle-jirky-zive', {'expressive.expressive': 1.5})):
        for i, text in enumerate(LINES):
            body = {'text': text, 'language': 'cs', 'stream': False, 'format': 'wav', 'seed': 7 + i,
                    'speaker_mode': 'embedding', 'speaker_audio_base64': clip, 'speaker_audio_name': 'ref.wav'}
            if controls:
                body['controls'] = controls
            req = urllib.request.Request('http://127.0.0.1:1919/v2/generate', data=json.dumps(body).encode(),
                                         headers={'Content-Type': 'application/json'})
            try:
                with urllib.request.urlopen(req, timeout=900) as r:
                    (out / f'{voice}-{i}.wav').write_bytes(r.read())
                log('zonos', voice, i)
            except urllib.error.HTTPError as e:
                log('zonos', voice, i, e.code, e.read()[:400])
    server.terminate()


# ------------------------------------------------------------ check and pack

def pack(out: Path):
    import difflib
    import re

    from faster_whisper import WhisperModel

    def plain(t):
        return re.sub(r'\s+', ' ', re.sub(r'[^\w\s]', ' ', t.lower())).strip()

    ear = WhisperModel('medium', device='cpu', compute_type='int8')
    voices = {}
    for path in sorted(out.glob('*-[0-9].wav')):
        voices.setdefault(path.stem.rsplit('-', 1)[0], []).append(path)
    report = {}
    packed = out / 'pack'
    packed.mkdir(exist_ok=True)
    for voice, files in voices.items():
        rows = []
        for path in files:
            i = int(path.stem.rsplit('-', 1)[1])
            segs, _ = ear.transcribe(decode(path), language='cs', beam_size=3, condition_on_previous_text=False)
            heard = ' '.join(s.text for s in segs).strip()
            _, _, every = ear.detect_language(audio=decode(path))
            rows.append({'line': i, 'score': round(difflib.SequenceMatcher(None, plain(LINES[i]), plain(heard),
                                                                          autojunk=False).ratio(), 3),
                         'cs': round(float(dict(every).get('cs', 0.0)), 3), 'heard': heard})
        mean = lambda k: round(sum(r[k] for r in rows) / len(rows), 3)
        report[voice] = {'score': mean('score'), 'cs': mean('cs'), 'lines': rows, 'made': len(rows)}
        log(f'{voice:24} lines {len(rows)} score {mean("score"):.2f} cs {mean("cs"):.2f}')
        for r in rows:
            log(f'      {r["score"]:.2f} {r["heard"]}')
        inputs, joins = [], []
        for n, path in enumerate(files):
            inputs += ['-i', str(path)]
            joins.append(f'[{n}:a]aresample=44100,aformat=channel_layouts=mono,apad=pad_dur=0.45[a{n}]')
        graph = ';'.join(joins) + ';' + ''.join(f'[a{n}]' for n in range(len(files)))
        graph += f'concat=n={len(files)}:v=0:a=1,loudnorm=I=-16:TP=-1.5[out]'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', graph, '-map', '[out]',
                        '-ar', '44100', '-b:a', '96k', str(packed / f'{os.environ["ENGINE"]}--{voice}.mp3')],
                       check=True)
    (packed / f'{os.environ["ENGINE"]}.json').write_text(json.dumps(report, ensure_ascii=False, indent=1))


def decode(path: Path):
    import numpy as np
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(pcm, dtype=np.float32).copy()


if __name__ == '__main__':
    if sys.argv[1] == 'say':
        out = Path(sys.argv[3])
        out.mkdir(parents=True, exist_ok=True)
        {'piper': piper, 'xtts': xtts, 'nano': nano, 'moss': moss, 'zonos': zonos}[sys.argv[2]](
            out, Path(sys.argv[4]) if len(sys.argv) > 4 else None)
    else:
        pack(Path(sys.argv[2]))
