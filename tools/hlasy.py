#!/usr/bin/env python3
"""Voices for KŠEFT, made with ZONOS3-Mini (Zyphra, Apache 2.0) on its C++/ggml server.

  python3 tools/hlasy.py zkouska OUT      try voices out: a few lines in many voices, scored

The server and the models are prepared by the workflow (ZONOS3_SERVER, ZONOS3_SPK,
ZONOS3_MODELS, ZONOS3_HEADS in the environment). Every take is checked by a speech
recogniser (Whisper, was it said?) and by UTMOS (does it sound like a person?).

  pip install faster-whisper==1.2.1 numpy torch==2.8.0 torchaudio==2.8.0
"""
import base64
import difflib
import io
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.request
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
MODELS = Path(os.environ.get('ZONOS3_MODELS', 'models'))
SERVER = os.environ.get('ZONOS3_SERVER', 'zonos3-server')
SPK = os.environ.get('ZONOS3_SPK', 'spk-encoder-cli')
HEADS = os.environ.get('ZONOS3_HEADS', '')
PORT = 1919
NUMBERS = {'1': 'jedna', '2': 'dva', '3': 'tri', '4': 'ctyri', '5': 'pet', '6': 'sest', '7': 'sedm'}


# ------------------------------------------------------------ the voice server

def start_server():
    args = [SERVER, str(MODELS / 'backbone-ptq.gguf'), '--zac', str(MODELS / 'zac-keep2.gguf'), '--cpu',
            '--batch', '1', '--spk-encoder', str(MODELS / 'spk-encoder.gguf'),
            '--steer', str(MODELS / 'steer.gguf'), '--tts-default-voices-dir', '', '--port', str(PORT)]
    if (MODELS / 'zac.gguf').exists():
        args += ['--zac', str(MODELS / 'zac.gguf')]
    if HEADS:
        args += ['--laci-heads', f'cs={HEADS}']
    log = open('zonos3-server.log', 'w')
    proc = subprocess.Popen(args, stdout=log, stderr=subprocess.STDOUT)
    for _ in range(600):
        if proc.poll() is not None:
            break
        try:
            urllib.request.urlopen(f'http://127.0.0.1:{PORT}/v2/health', timeout=2).read()
            return proc
        except OSError:
            time.sleep(0.5)
    print(Path('zonos3-server.log').read_text()[-3000:])
    sys.exit('the voice server did not start')


def generate(text: str, **request) -> np.ndarray:
    """one line, as float samples at 44.1 kHz"""
    body = {'text': text, 'language': 'cs', 'stream': False, 'format': 'wav'}
    body.update({k: v for k, v in request.items() if v is not None})
    req = urllib.request.Request(f'http://127.0.0.1:{PORT}/v2/generate', data=json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=900) as r:
            data = r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f'{e.code} {e.read()[:400]!r}') from None
    with wave.open(io.BytesIO(data)) as w:
        assert w.getframerate() == 44100 and w.getnchannels() == 1 and w.getsampwidth() == 2
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    return pcm.astype(np.float32) / 32768


def embedding_of(path: Path) -> str:
    """the 192 numbers that make a voice sound like itself"""
    out = path.with_suffix('.npy')
    subprocess.run([SPK, str(MODELS / 'spk-encoder.gguf'), '--audio', str(path), str(out), '--cpu'],
                   check=True, capture_output=True)
    return base64.b64encode(out.read_bytes()).decode()


# ------------------------------------------------------------ listening

def plain(text: str) -> str:
    text = re.sub(r'<[a-z]+>', ' ', text.lower())
    text = unicodedata.normalize('NFKD', text)
    text = ''.join(c for c in text if not unicodedata.combining(c))
    return ''.join(NUMBERS.get(w, w) for w in re.findall(r'[a-z0-9]+', text))


def resample(wav: np.ndarray, rate: int) -> np.ndarray:
    cmd = ['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', '44100', '-ac', '1', '-i', 'pipe:0',
           '-ar', str(rate), '-ac', '1', '-f', 'f32le', 'pipe:1']
    out = subprocess.run(cmd, input=wav.astype(np.float32).tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(out, dtype=np.float32).copy()


def mp3(wav: np.ndarray, path: Path, bitrate='96k', rate=44100, filters=''):
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', '44100', '-ac', '1', '-i', 'pipe:0']
    if filters:
        cmd += ['-af', filters]
    cmd += ['-ar', str(rate), '-ac', '1', '-c:a', 'libmp3lame', '-b:a', bitrate, str(path)]
    subprocess.run(cmd, input=wav.astype(np.float32).tobytes(), check=True)


def pitch_of(wav16: np.ndarray) -> float:
    """median fundamental in Hz: tells the men from the women"""
    n, hop = 640, 160
    loud = np.sqrt(np.mean(wav16 ** 2)) * 0.6
    found = []
    for i in range(0, len(wav16) - n, hop):
        x = wav16[i:i + n] - wav16[i:i + n].mean()
        if np.sqrt(np.mean(x ** 2)) < loud:
            continue
        r = np.correlate(x, x, 'full')[n - 1:]
        lo, hi = 16000 // 400, 16000 // 60
        k = lo + int(np.argmax(r[lo:hi]))
        if r[k] > 0.45 * r[0]:
            found.append(16000 / k)
    return float(np.median(found)) if found else 0.0


class Judge:
    def __init__(self):
        import torch
        from faster_whisper import WhisperModel
        self.torch = torch
        self.ear = WhisperModel('large-v3', device='cpu', compute_type='int8')
        self.mos = torch.hub.load('tarepan/SpeechMOS:v1.2.0', 'utmos22_strong', trust_repo=True)

    def __call__(self, text: str, wav: np.ndarray) -> dict:
        wav16 = resample(wav, 16000)
        segs, _ = self.ear.transcribe(wav16, language='cs', beam_size=3, condition_on_previous_text=False)
        heard = ' '.join(s.text for s in segs).strip()
        score = difflib.SequenceMatcher(None, plain(text), plain(heard), autojunk=False).ratio()
        with self.torch.no_grad():
            natural = float(self.mos(self.torch.from_numpy(wav16)[None], 16000))
        return {'heard': heard, 'score': round(score, 3), 'mos': round(natural, 2),
                'pitch': round(pitch_of(wav16)), 'seconds': round(len(wav) / 44100, 2)}


# ------------------------------------------------------------ trying voices out

SAY_ANY = ('Tak jsem šel ráno na náměstí a tam stál Franta. Povídá, že mu slepice snesla vejce '
           'se dvěma žloutkama. Já na to, že to patří do novin.')
SAY_M = 'Šéfe, nemáš chálku? Od rána jsem nic neměl. Jenom jednu slivovicu, a ta se nepočítá.'
SAY_F = 'Tož to sedlo jak prdel na hrnec! Ogare, skoč mi do večerky, ať ti ten mozek nezplesniví.'
SAY_COP = 'Stát! Občanku! A tvař se u toho, jako by tě to bavilo, kámo.'

PRESETS_M = ['German/Wolfgang_de_M_1', 'French/Gaspard_fr_M_1', 'Italian/Lorenzo_it_M_1',
             'English/Rupert_en-British_M_1', 'English/Wyatt_en-American_M_1', 'English/Cillian_en-Irish_M_1',
             'Hindi/Arjun_hi_M_1', 'Portuguese/Thiago_pt_M_1', 'Spanish/Rodrigo_es_M_1']
PRESETS_F = ['German/Liesel_de_F_1', 'Italian/Ginevra_it_F_1', 'English/Morgana_en-witch_F_1',
             'English/Imogen_en-British_F_1', 'Portuguese/Leonor_pt_F_1', 'Spanish/Ximena_es_F_1']
VARIANTS = [
    ('var-deda', 'German/Wolfgang_de_M_1', SAY_M, {'identity.age': 2, 'texture.raspy': 3}),
    ('var-babka', 'German/Liesel_de_F_1', SAY_F, {'identity.age': 2}),
    ('var-bezdak', 'Italian/Lorenzo_it_M_1', SAY_M, {'texture.husky': 3, 'texture.raspy': 2, 'identity.age': 1}),
    ('var-polda', 'German/Wolfgang_de_M_1', SAY_COP, {'emotions.angry': 2, 'delivery.loud': 1}),
    ('var-vesela', 'German/Liesel_de_F_1', SAY_F, {'emotions.happy': 2, 'expressive.expressive': 3}),
]


def fetch_preset(rev: str, name: str, folder: Path) -> str:
    path = folder / (name.split('/')[-1] + '.embedding.npy')
    if not path.exists():
        url = f'https://huggingface.co/Zyphra/ZONOS3-Mini/resolve/{rev}/gguf/voices/{name}.embedding.npy'
        path.write_bytes(urllib.request.urlopen(url, timeout=120).read())
    return base64.b64encode(path.read_bytes()).decode()


def audition(out: Path):
    out.mkdir(parents=True, exist_ok=True)
    rev = os.environ['ZONOS3_REV']
    judge = Judge()
    server = start_server()
    report = []

    def take(name, text, **request):
        t = time.time()
        try:
            wav = generate(text, **request)
        except RuntimeError as e:
            print(name, 'failed:', e, flush=True)
            report.append({'name': name, 'error': str(e)[:300]})
            return
        took = time.time() - t
        mp3(wav, out / f'{name}.mp3')
        r = {'name': name, 'text': text, **judge(text, wav), 'took': round(took, 1),
             'controls': request.get('controls'), 'seed': request.get('seed')}
        report.append(r)
        print(f"{name}: score {r['score']} mos {r['mos']} pitch {r['pitch']} {r['seconds']}s "
              f"(made in {r['took']}s) | {r['heard']}", flush=True)

    # voices the model invents by itself, speaking Czech
    for seed in range(1, 17):
        take(f'own-{seed:02d}', SAY_ANY, seed=seed, decoder=None)
    # the model's ready voices reading Czech
    folder = out / 'presets'
    folder.mkdir(exist_ok=True)
    for name, text in [(n, SAY_M) for n in PRESETS_M] + [(n, SAY_F) for n in PRESETS_F]:
        emb = fetch_preset(rev, name, folder)
        take('pre-' + name.split('/')[-1].split('_')[0].lower(), text, seed=7,
             speaker_embedding_base64=emb, speaker_mode='embedding')
    for label, base, text, controls in VARIANTS:
        emb = fetch_preset(rev, base, folder)
        take(label, text, seed=7, speaker_embedding_base64=emb, speaker_mode='embedding', controls=controls)
    # the full decoder, for comparison
    take('own-03-full', SAY_ANY, seed=3, decoder='full_mr')
    # the voices made up by itself, used again for another sentence
    best = sorted((r for r in report if r['name'].startswith('own-') and r.get('score', 0) > 0.8
                   and not r['name'].endswith('full')), key=lambda r: -r['mos'])
    men = [r for r in best if r['pitch'] < 155][:3]
    women = [r for r in best if r['pitch'] > 165][:3]
    for r, text in [(r, SAY_M) for r in men] + [(r, SAY_F) for r in women] + [(r, SAY_COP) for r in men[:1]]:
        emb = embedding_of(out / f"{r['name']}.mp3")
        tag = 'cop' if text == SAY_COP else 'again'
        take(f"{r['name']}-{tag}", text, seed=11, speaker_embedding_base64=emb, speaker_mode='embedding')
    # the old voices, to compare against
    for clip in sorted((ROOT / 'voice' / 'clips').glob('pedm-*.mp3'))[:3] + sorted((ROOT / 'voice' / 'clips').glob('pedf-*.mp3'))[:3]:
        wav = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(clip), '-ar', '44100', '-ac', '1',
                                            '-f', 'f32le', 'pipe:1'], capture_output=True, check=True).stdout,
                            dtype=np.float32)
        wav16 = resample(wav, 16000)
        with judge.torch.no_grad():
            natural = float(judge.mos(judge.torch.from_numpy(wav16)[None], 16000))
        report.append({'name': f'old-{clip.stem}', 'mos': round(natural, 2), 'pitch': round(pitch_of(wav16))})
        print(f'old {clip.stem}: mos {natural:.2f}', flush=True)

    server.terminate()
    (out / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == 'zkouska':
        audition(Path(sys.argv[2]))
    else:
        sys.exit(__doc__)
