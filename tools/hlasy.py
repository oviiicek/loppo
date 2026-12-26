#!/usr/bin/env python3
"""Voices for KŠEFT, made with ZONOS3-Mini (Zyphra, Apache 2.0) on its C++/ggml server.

  python3 tools/hlasy.py plan                  how many lines still have to be spoken
  python3 tools/hlasy.py obsazeni OUT          cast the characters: try voices, keep the best
  python3 tools/hlasy.py namluv SHARD OF OUT   speak every OF-th line of voice/lines.json
  python3 tools/hlasy.py hotovo IN             put the spoken shards together into voice/

The server and the models are prepared by the workflow (ZONOS3_SERVER, ZONOS3_SPK,
ZONOS3_MODELS, ZONOS3_HEADS, ZONOS3_REV in the environment). The voices are the model's
own ready-made ones (none is a recording of anybody Czech or famous), some mixed two by
two. Every take is checked by a speech recogniser (was it said?) and by UTMOS (does it
sound like a person?); a weak one is done again and the best one wins.

  pip install faster-whisper==1.2.1 numpy torch==2.8.0 torchaudio==2.8.0
"""
import base64
import difflib
import io
import json
import os
import re
import shutil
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
VOICE = ROOT / 'voice'
MODELS = Path(os.environ.get('ZONOS3_MODELS', 'models'))
SERVER = os.environ.get('ZONOS3_SERVER', 'zonos3-server')
HEADS = os.environ.get('ZONOS3_HEADS', '')
REV = os.environ.get('ZONOS3_REV', 'main')
ENGINE = 'zonos3'
PORT = 1919
RATE = 44100
NUMBERS = {'1': 'jedna', '2': 'dva', '3': 'tri', '4': 'ctyri', '5': 'pet', '6': 'sest', '7': 'sedm'}

PRESETS = {
    'wolfgang': 'German/Wolfgang_de_M_1', 'gaspard': 'French/Gaspard_fr_M_1', 'lorenzo': 'Italian/Lorenzo_it_M_1',
    'rupert': 'English/Rupert_en-British_M_1', 'wyatt': 'English/Wyatt_en-American_M_1',
    'cillian': 'English/Cillian_en-Irish_M_1', 'arjun': 'Hindi/Arjun_hi_M_1',
    'thiago': 'Portuguese/Thiago_pt_M_1', 'rodrigo': 'Spanish/Rodrigo_es_M_1',
    'liesel': 'German/Liesel_de_F_1', 'ginevra': 'Italian/Ginevra_it_F_1', 'imogen': 'English/Imogen_en-British_F_1',
    'leonor': 'Portuguese/Leonor_pt_F_1', 'ximena': 'Spanish/Ximena_es_F_1',
}

# who may play whom: (voices to mix, how to steer it). Main parts are cast first.
AGED, YOUNG, CHAT = {'identity.age': 2}, {'identity.age': -1}, {'delivery.conversational': 1}
MEN, WOMEN = 'm', 'f'
CASTING = [
    ('tonda', MEN, [('arjun', {}), ('thiago', YOUNG), ('arjun+rupert', CHAT)]),
    ('babka', WOMEN, [('liesel', AGED), ('imogen', AGED), ('liesel+ximena', AGED)]),
    ('strejc', MEN, [('wolfgang', AGED), ('rupert', AGED), ('wolfgang+gaspard', AGED)]),
    ('brnak', MEN, [('lorenzo', CHAT), ('rodrigo', CHAT), ('lorenzo+cillian', CHAT)]),
    ('tetka', WOMEN, [('ginevra', {'identity.age': 1}), ('liesel', CHAT), ('imogen+ginevra', {'identity.age': 1})]),
    ('mlada', WOMEN, [('leonor', CHAT), ('ximena', {}), ('leonor+imogen', {})]),
    ('cop', MEN, [('wolfgang', {'texture.authoritative': 1}), ('thiago', {'texture.authoritative': 1}), ('rupert+wolfgang', {})]),
    ('bezdak', MEN, [('lorenzo', {'texture.husky': 2, 'texture.raspy': 1}), ('gaspard', {'texture.raspy': 2}), ('lorenzo+wolfgang', {'texture.husky': 2})]),
    ('franta', MEN, [('cillian', CHAT), ('gaspard', {}), ('wolfgang+rodrigo', CHAT)]),
    ('ruda', MEN, [('wyatt', {'texture.deep': 1}), ('gaspard', {'texture.deep': 1}), ('wyatt+thiago', {})]),
    ('boss', MEN, [('wyatt', {}), ('rupert', {'texture.deep': 1}), ('wyatt+rupert', {})]),
    ('narr', MEN, [('rupert', {}), ('thiago', {}), ('cillian+wolfgang', {})]),
    ('dj', MEN, [('rodrigo', {'expressive.expressive': 1.5}), ('arjun', {'emotions.happy': 1}), ('cillian+arjun', {'expressive.expressive': 1})]),
    ('news', WOMEN, [('imogen', {}), ('ximena', {}), ('leonor+liesel', {})]),
    ('shop', MEN, [('cillian', {}), ('rupert+thiago', CHAT), ('lorenzo+rodrigo', {})]),
    ('priest', MEN, [('rupert', {'texture.soft': 1}), ('gaspard', {'texture.soft': 1}), ('rupert+gaspard', {})]),
    ('reza', MEN, [('wyatt', {'texture.husky': 2}), ('gaspard', {'texture.husky': 2}), ('wyatt+lorenzo', {'texture.husky': 1})]),
    ('gnome', MEN, [('arjun', {}), ('cillian', {'expressive.expressive': 1}), ('rodrigo+arjun', {})]),
]
# what the finished clip gets on top: (pitch factor, extra ffmpeg filter)
SHAPE = {'gnome': (1.38, None)}

# The lines carry stage directions such as <angry>. The text model reads none of them; the
# mood steers the take instead: (controls added, loudness)
MOODS = {
    '<scream>': ({'emotions.angry': 1, 'delivery.loud': 1}, 1.25),
    '<angry>': ({'emotions.angry': 1}, 1.15),
    '<surprise>': ({'expressive.expressive': 1.5}, 1.05),
    '<laugh>': ({'emotions.happy': 1}, 1.0),
}
SAY_AS = [('<laugh>', 'Haha!'), ('<sigh>', '…'), ('<breath>', '…')]
TRY_SAY = ['Tož to sedlo jak prdel na hrnec! Skoč mi do večerky, ogare, a nezapomeň rohlíky.',
           'Řekni mi, kde je tady nejbližší hospoda. Mám žízeň jak trám a čtyři křížky v kapse.']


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
    body.update({k: v for k, v in request.items() if v not in (None, {})})
    req = urllib.request.Request(f'http://127.0.0.1:{PORT}/v2/generate', data=json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=900) as r:
            data = r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f'{e.code} {e.read()[:400]!r}') from None
    with wave.open(io.BytesIO(data)) as w:
        assert w.getframerate() == RATE and w.getnchannels() == 1 and w.getsampwidth() == 2
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    return pcm.astype(np.float32) / 32768


def preset(name: str, folder: Path) -> np.ndarray:
    path = folder / f'{name}.embedding.npy'
    if not path.exists():
        url = f'https://huggingface.co/Zyphra/ZONOS3-Mini/resolve/{REV}/gguf/voices/{PRESETS[name]}.embedding.npy'
        part = path.with_suffix('.part')
        part.write_bytes(urllib.request.urlopen(url, timeout=120).read())
        part.rename(path)
    return np.load(path, allow_pickle=False)


def embedding(voices: str, folder: Path) -> str:
    """one ready voice, or two mixed half and half"""
    parts = [preset(name, folder) for name in voices.split('+')]
    mix = np.mean(parts, axis=0)
    # a mix comes out shorter than what went in: give it their length back
    mix *= np.mean([np.linalg.norm(p) for p in parts]) / np.linalg.norm(mix)
    out = io.BytesIO()
    np.save(out, mix.astype(parts[0].dtype))
    return base64.b64encode(out.getvalue()).decode()


# ------------------------------------------------------------ the words and the sound

def words(text: str) -> str:
    """what should be heard, and what the voice gets"""
    for tag, instead in SAY_AS:
        text = text.replace(tag, instead)
    text = re.sub(r'<[a-z]+>', ' ', text)
    text = text.replace('„', '').replace('“', '').replace('’', '')
    return re.sub(r'\s+', ' ', text).strip().lstrip('… ')


def plain(text: str) -> str:
    """for comparing what was meant with what was heard"""
    text = re.sub(r'<[a-z]+>', ' ', text.lower())
    text = unicodedata.normalize('NFKD', text)
    text = ''.join(c for c in text if not unicodedata.combining(c))
    return ''.join(NUMBERS.get(w, w) for w in re.findall(r'[a-z0-9]+', text))


def resample(wav: np.ndarray, rate: int) -> np.ndarray:
    cmd = ['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0',
           '-ar', str(rate), '-ac', '1', '-f', 'f32le', 'pipe:1']
    out = subprocess.run(cmd, input=wav.astype(np.float32).tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(out, dtype=np.float32).copy()


def trim_and_level(wav: np.ndarray, loudness: float = 1.0) -> np.ndarray:
    """cut the silence off both ends and bring every line to the same loudness"""
    env = np.abs(wav)
    loud = np.where(env > max(0.012, env.max() * 0.03))[0]
    if len(loud):
        a = max(0, loud[0] - int(0.04 * RATE))
        b = min(len(wav), loud[-1] + int(0.12 * RATE))
        wav = wav[a:b]
    voiced = wav[np.abs(wav) > env.max() * 0.08]
    rms = float(np.sqrt(np.mean(voiced ** 2))) if len(voiced) else 0.1
    gain = min(0.14 * loudness / max(rms, 1e-4), 0.92 / max(float(np.abs(wav).max()), 1e-4))
    wav = wav * gain
    fade = int(0.008 * RATE)
    wav[:fade] *= np.linspace(0, 1, fade)
    wav[-fade:] *= np.linspace(1, 0, fade)
    return wav.astype(np.float32)


def encode(wav: np.ndarray, pitch: float, extra: str | None, path: Path):
    filters = []
    if abs(pitch - 1) > 0.005:
        # shifts the voice and its size together, then puts the tempo back
        filters += [f'asetrate={int(RATE * pitch)}', f'aresample={RATE}', f'atempo={1 / pitch:.5f}']
    if extra:
        filters.append(extra)
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0']
    if filters:
        cmd += ['-af', ','.join(filters)]
    cmd += ['-ar', '24000', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '40k', str(path)]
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
    def __init__(self, size: str):
        import torch
        from faster_whisper import WhisperModel
        self.torch = torch
        self.ear = WhisperModel(size, device='cpu', compute_type='int8')
        self.mos = torch.hub.load('tarepan/SpeechMOS:v1.2.0', 'utmos22_strong', trust_repo=True)

    def __call__(self, want: str, wav: np.ndarray) -> dict:
        wav16 = resample(wav, 16000)
        segs, _ = self.ear.transcribe(wav16, language='cs', beam_size=3, condition_on_previous_text=False)
        heard = ' '.join(s.text for s in segs).strip()
        score = difflib.SequenceMatcher(None, want, plain(heard), autojunk=False).ratio()
        with self.torch.no_grad():
            natural = float(self.mos(self.torch.from_numpy(wav16)[None], 16000))
        return {'heard': heard, 'score': round(score, 3), 'mos': round(natural, 2)}

    def czech(self, wav: np.ndarray) -> float:
        """how surely it sounds like Czech at all: a foreign accent pulls this down"""
        _, _, every = self.ear.detect_language(resample(wav, 16000))
        return float(dict(every).get('cs', 0.0))


# ------------------------------------------------------------ casting

def audition(out: Path):
    out.mkdir(parents=True, exist_ok=True)
    folder = out / 'presets'
    folder.mkdir(exist_ok=True)
    path = VOICE / 'cast.json'
    cast = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    missing = [c for c in CASTING if c[0] not in cast]
    if missing:
        judge = Judge('medium')
        server = start_server()
        used = {}
        for r in cast.values():
            for name in r['voices'].split('+'):
                used[name] = used.get(name, 0) + 1
        for who, gender, candidates in missing:
            best = None
            for voices, controls in candidates:
                try:
                    emb = embedding(voices, folder)
                    takes = []
                    for n, text in enumerate(TRY_SAY):
                        wav = generate(text, seed=7 + n, speaker_embedding_base64=emb, speaker_mode='embedding',
                                       controls=controls)
                        wav = trim_and_level(wav)
                        r = judge(plain(text), wav)
                        r['cs'] = round(judge.czech(wav), 3)
                        r['pitch'] = round(pitch_of(resample(wav, 16000)))
                        takes.append(r)
                except RuntimeError as e:
                    print(who, voices, 'failed:', e, flush=True)
                    continue
                score = np.mean([t['score'] for t in takes])
                mos = np.mean([t['mos'] for t in takes])
                cs = np.mean([t['cs'] for t in takes])
                pitch = np.median([t['pitch'] for t in takes])
                wrong = (pitch > 185) if gender == MEN else (pitch < 150)
                taken = sum(used.get(n, 0) / len(voices.split('+')) for n in voices.split('+'))
                rank = 2 * score + 0.6 * (min(mos, 4.3) - 3) + cs - 0.15 * taken - (1.0 if wrong else 0)
                print(f'{who:7} {voices:18} score {score:.2f} mos {mos:.2f} cs {cs:.2f} pitch {pitch:.0f} rank {rank:.2f}', flush=True)
                if best is None or rank > best['rank']:
                    best = {'voices': voices, 'controls': controls, 'rank': round(float(rank), 3),
                            'score': round(float(score), 3), 'mos': round(float(mos), 2), 'cs': round(float(cs), 3)}
            if best is None:
                sys.exit(f'nobody can play {who}')
            cast[who] = best
            for name in best['voices'].split('+'):
                used[name] = used.get(name, 0) + 1
            print(f'>> {who}: {best["voices"]} {best["controls"]}', flush=True)
        server.terminate()
    (out / 'cast.json').write_text(json.dumps(cast, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


# ------------------------------------------------------------ speaking the lines

def known() -> dict:
    """clips already made by this engine"""
    path = VOICE / 'report.json'
    if not path.exists():
        return {}
    return {r['key']: r for r in json.loads(path.read_text(encoding='utf-8')) if r.get('engine') == ENGINE}


def missing(lines: list) -> list:
    done = known()
    return [x for x in lines if not (x['key'] in done and (VOICE / 'clips' / f"{x['key']}.mp3").exists())]


def speak(shard: int, of: int, out: Path):
    (out / 'clips').mkdir(parents=True, exist_ok=True)
    folder = out / 'presets'
    folder.mkdir(exist_ok=True)
    lines = json.loads((VOICE / 'lines.json').read_text(encoding='utf-8'))
    cast = json.loads((out / 'cast.json').read_text(encoding='utf-8'))
    # what is missing is shared out, so every shard gets the same amount of work
    todo = missing(lines)[shard::of]
    print(f'shard {shard + 1}/{of}: {len(todo)} lines to make', flush=True)
    report = []
    if todo:
        judge = Judge('small')
        server = start_server()
        embeddings = {}
        for n, line in enumerate(todo):
            who = line['v']
            part = cast[who]
            if who not in embeddings:
                embeddings[who] = embedding(part['voices'], folder)
            mood, loud = next((MOODS[t] for t in MOODS if t in line['text']), ({}, 1.0))
            text = words(line['text'])
            want = plain(text)
            expect = len(want) / 12 + 0.6
            seed = int(line['key'].rsplit('-', 1)[1], 16) % 100000
            best = None
            for take in range(6):
                controls = dict(part['controls'])
                if take < 3:
                    for k, v in mood.items():
                        controls[k] = controls.get(k, 0) + v
                if take >= 4:
                    controls = {}
                try:
                    wav = generate(text, seed=seed + take * 101, speaker_embedding_base64=embeddings[who],
                                   speaker_mode='embedding', controls=controls)
                except RuntimeError as e:
                    print(line['key'], 'failed:', e, flush=True)
                    continue
                wav = trim_and_level(wav, loud)
                r = judge(want, wav)
                seconds = len(wav) / RATE
                # a take that drones on has usually repeated itself
                drones = seconds > expect * 2.2 + 1.0
                rank = r['score'] + 0.2 * (min(r['mos'], 4.2) - 3) - (0.3 if drones else 0)
                if best is None or rank > best[0]:
                    best = (rank, wav, {**r, 'seconds': round(seconds, 2), 'take': take})
                if r['score'] >= (0.9 if len(want) >= 12 else 0.75) and r['mos'] >= 3.2 and not drones:
                    break
            if best is None:
                continue
            _, wav, r = best
            pitch, extra = SHAPE.get(who, (1.0, None))
            encode(wav, pitch, extra, out / 'clips' / f"{line['key']}.mp3")
            report.append({'key': line['key'], 'v': who, 'text': line['text'], **r, 'engine': ENGINE})
            print(f"{n + 1}/{len(todo)} {who} {r['score']:.2f} {r['mos']:.2f} t{r['take']} | {r['heard']}", flush=True)
        server.terminate()
    (out / f'report-{shard}.json').write_text(json.dumps(report, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


def assemble(folder: Path):
    """the shards' clips replace the old ones; lines nobody uses any more are dropped"""
    lines = json.loads((VOICE / 'lines.json').read_text(encoding='utf-8'))
    report = known()
    for path in sorted(folder.rglob('report-*.json')):
        report.update({r['key']: r for r in json.loads(path.read_text(encoding='utf-8'))})
    new = {p.stem: p for p in folder.rglob('clips/*.mp3')}
    clips = VOICE / 'clips'
    fresh = VOICE / 'clips.new'
    fresh.mkdir()
    for line in lines:
        key = line['key']
        source = new.get(key) or (clips / f'{key}.mp3' if key in report else None)
        if source and source.exists():
            shutil.copy(source, fresh / f'{key}.mp3')
    shutil.rmtree(clips, ignore_errors=True)
    fresh.rename(clips)
    have = {p.stem for p in clips.glob('*.mp3')}
    kept = [report[x['key']] for x in lines if x['key'] in have]
    (VOICE / 'report.json').write_text(json.dumps(kept, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    for path in folder.rglob('cast.json'):
        shutil.copy(path, VOICE / 'cast.json')
    low = [r for r in kept if r['score'] < 0.8]
    print(f'{len(have)} of {len(lines)} lines spoken, mean score {np.mean([r["score"] for r in kept]):.3f}, '
          f'mean mos {np.mean([r["mos"] for r in kept]):.2f}, {len(low)} hard to follow')
    for r in low[:40]:
        print('  ', r['v'], r['score'], r['text'], '| heard:', r['heard'])


if __name__ == '__main__':
    args = sys.argv[1:]
    if args == ['plan']:
        print(len(missing(json.loads((VOICE / 'lines.json').read_text(encoding='utf-8')))))
    elif len(args) == 2 and args[0] == 'obsazeni':
        audition(Path(args[1]))
    elif len(args) == 4 and args[0] == 'namluv':
        speak(int(args[1]), int(args[2]), Path(args[3]))
    elif len(args) == 2 and args[0] == 'hotovo':
        assemble(Path(args[1]))
    else:
        sys.exit(__doc__)
