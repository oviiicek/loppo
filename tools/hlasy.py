#!/usr/bin/env python3
"""Voices for KŠEFT: everybody gets a Czech voice of their own and acts every line.

Two models, both run by .github/workflows/kseft-dabing.yml:

  XTTS-v2 (Coqui) reads an audition text in its stock voices, none of which is meant to be
    anybody known. Its weights and what they make are for non-commercial use only.
  ZONOS3-Mini (Zyphra, Apache 2.0) then copies the take chosen for a part and speaks every
    line with it, turning the feeling up to suit the situation.

  python3 tools/hlasy.py plan                  what is still missing
  python3 tools/hlasy.py zkousky N OF OUT      auditions: every OF-th stock voice reads the text
  python3 tools/hlasy.py obsazeni IN OUT       who plays whom, out of the auditions
  python3 tools/hlasy.py predlohy N OF OUT     the clip each part is copied from, made and encoded
  python3 tools/hlasy.py namluv N OF OUT       speak every OF-th missing line of voice/lines.json
  python3 tools/hlasy.py hotovo IN             put the shards together into voice/

A part that already has voice/refs/<part>.npy keeps its voice; a line already spoken stays.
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
BUILD = Path(os.environ.get('ZONOS3_BUILD', '.'))
HEADS = os.environ.get('ZONOS3_HEADS', '')
ENGINE = 'zonos3-ref'
PORT = 1919
RATE = 44100
NUMBERS = {'1': 'jedna', '2': 'dva', '3': 'tri', '4': 'ctyri', '5': 'pet', '6': 'sest', '7': 'sedm'}

# lively and colloquial on purpose: a copying model takes the melody over together with the voice
AUDITION = ('No to snad neni možný! Ty vole, tos viděl?! Hele, poslouchej, tohle ti musím říct. '
            'Von tam přišel a úplně normálně mi sežral svačinu! Já se z toho picnu!')

STOCK_F = [
    'Claribel Dervla', 'Daisy Studious', 'Gracie Wise', 'Tammie Ema', 'Alison Dietlinde', 'Ana Florence',
    'Annmarie Nele', 'Asya Anara', 'Brenda Stern', 'Gitta Nikolina', 'Henriette Usha', 'Sofia Hellen',
    'Tammy Grit', 'Tanja Adelina', 'Vjollca Johnnie', 'Nova Hogarth', 'Maja Ruoho', 'Uta Obando',
    'Lidiya Szekeres', 'Chandra MacFarland', 'Szofi Granger', 'Camilla Holmström', 'Lilya Stainthorpe',
    'Zofija Kendrick', 'Narelle Moon', 'Barbora MacLean', 'Alexandra Hisakawa', 'Alma María',
    'Rosemary Okafor', 'Ige Behringer',
]
STOCK_M = [
    'Andrew Chipper', 'Badr Odhiambo', 'Dionisio Schuyler', 'Royston Min', 'Viktor Eka', 'Abrahan Mack',
    'Adde Michal', 'Baldur Sanjin', 'Craig Gutsy', 'Damien Black', 'Gilberto Mathias', 'Ilkin Urbano',
    'Kazuhiko Atallah', 'Ludvig Milivoj', 'Suad Qasim', 'Torcull Diarmuid', 'Viktor Menelaos',
    'Zacharie Aimilios', 'Filip Traverse', 'Damjan Chapman', 'Wulf Carlevaro', 'Aaron Dreschner',
    'Kumar Dahl', 'Eugenio Mataracı', 'Ferran Simen', 'Xavier Hayasaka', 'Luis Moray', 'Marcos Rudaski',
]

# part: (sex, speaking pitch wanted in Hz, how far the melody may move in semitones, what to change
# about the stock voice). Main parts first: they get the first choice.
PARTS = {
    'tonda': ('m', 125, 9, {}),
    'babka': ('f', 185, 7, {'identity.age': 2.5}),
    'franta': ('m', 120, 10, {}),
    'boss': ('m', 95, 6, {}),
    'ruda': ('m', 100, 7, {'texture.deep': 1}),
    'narr': ('m', 110, 8, {}),
    'cop': ('m', 120, 8, {'texture.authoritative': 1}),
    'bezdak': ('m', 110, 9, {'texture.raspy': 2, 'texture.husky': 1}),
    'reza': ('m', 105, 8, {'identity.age': 1.5, 'texture.husky': 1.5}),
    'news': ('f', 200, 6, {}),
    'priest': ('m', 105, 5, {'texture.soft': 1}),
    'shop': ('m', 135, 7, {}),
    'dj': ('m', 135, 11, {}),
    'gnome': ('m', 135, 11, {}),
    'cop2': ('m', 100, 8, {}),
    'strejc': ('m', 110, 10, {'identity.age': 1.5}),
    'strejc2': ('m', 95, 10, {'identity.age': 1.5}),
    'strejc3': ('m', 125, 10, {'identity.age': 1.5, 'texture.raspy': 1}),
    'brnak': ('m', 130, 11, {}),
    'brnak2': ('m', 115, 11, {}),
    'brnak3': ('m', 150, 11, {}),
    'tetka': ('f', 200, 11, {'identity.age': 1}),
    'tetka2': ('f', 175, 11, {'identity.age': 1}),
    'tetka3': ('f', 220, 11, {'identity.age': 1}),
    'mlada': ('f', 225, 11, {'identity.age': -0.5}),
    'mlada2': ('f', 200, 11, {'identity.age': -0.5}),
    'mlada3': ('f', 250, 11, {'identity.age': -0.5}),
}
# what the finished clip gets on top: (pitch factor, extra ffmpeg filter)
SHAPE = {'gnome': (1.38, None)}

# how each mood is acted: (controls, loudness). Found by trial: much more than this and the voice
# squeals an octave or two up, or wails without words.
MOODS = {
    'talk': ({'expressive.expressive': 2}, 1.0),
    'chat': ({'delivery.conversational': 1.5, 'expressive.expressive': 2}, 1.0),
    'happy': ({'emotions.happy': 1.5, 'expressive.expressive': 2}, 1.05),
    'sad': ({'emotions.sad': 4}, 0.9),
    'angry': ({'emotions.angry': 1, 'mood.arousal': 0.8, 'delivery.loud': 0.6}, 1.2),
    'upset': ({'emotions.angry': 0.7, 'emotions.disappointed': 2}, 1.05),
    'fear': ({'emotions.scared': 4, 'mood.arousal': 0.5}, 1.1),
    'panic': ({'emotions.scared': 4.5, 'mood.arousal': 0.8, 'delivery.loud': 0.8}, 1.3),
    'pain': ({'emotions.angry': 0.6, 'mood.arousal': 1, 'delivery.loud': 0.8}, 1.25),
    'dying': ({'emotions.sad': 3, 'delivery.whisper': 0.8, 'delivery.tempo': -1, 'mood.arousal': -3}, 0.7),
    'shout': ({'emotions.angry': 0.9, 'mood.arousal': 0.8, 'delivery.loud': 1.2}, 1.3),
    'surprise': ({'emotions.surprised': 1.5, 'mood.arousal': 0.5}, 1.1),
    'announce': ({'emotions.happy': 0.8, 'delivery.loud': 0.8, 'expressive.expressive': 2}, 1.1),
    'read': ({'delivery.conversational': -2}, 1.0),
    'dry': ({'delivery.conversational': 1}, 1.0),
    'beg': ({'emotions.sad': 2, 'delivery.conversational': 1.5}, 0.95),
}
# moods where a take that sounds worked up beats a calm one
HEATED = {'happy', 'angry', 'fear', 'panic', 'pain', 'shout', 'surprise'}
# a sentence after a blow easily comes out as plain talk: it is tried several ways and the most moving one wins
HURT = [
    {'emotions.sad': 3, 'mood.arousal': 1, 'delivery.loud': 1, 'expressive.expressive': 3},
    {'emotions.angry': 1.5, 'mood.arousal': 1.5, 'delivery.loud': 1, 'expressive.expressive': 3},
    {'emotions.distressed': 3, 'mood.arousal': 1, 'delivery.loud': 0.7, 'expressive.expressive': 2},
    {'emotions.sad': 2, 'emotions.angry': 1, 'mood.arousal': 1.5, 'delivery.loud': 1},
]
# a cry of its own goes in front of what hurts
CRIES = {
    'pain': ('Áááu!', {'emotions.pained': 4, 'mood.arousal': 3, 'delivery.loud': 2}),
    'scream': ('Ááááá!', {'emotions.scared': 10, 'mood.arousal': 3, 'delivery.loud': 1}),
}
SAY_AS = [('<laugh>', 'Haha!'), ('<sigh>', '…'), ('<breath>', '…')]
# lines to be recorded again from scratch
AGAIN = set(json.loads((VOICE / 'again.json').read_text())) if (VOICE / 'again.json').exists() else set()


# ------------------------------------------------------------ the words and the sound

def words(text: str, cried: bool = False) -> str:
    """what should be heard, and what the voice gets"""
    for tag, instead in SAY_AS:
        text = text.replace(tag, instead)
    text = re.sub(r'<[a-z]+>', ' ', text)
    text = text.replace('„', '').replace('“', '').replace('’', '')
    text = re.sub(r'\s+', ' ', text).strip().lstrip('… ')
    if cried:
        # the cry in front already says this part
        rest = re.sub(r'^(J?au)\b[!,.… ]*', '', text)
        text = rest[:1].upper() + rest[1:] if rest else text
    return text


def plain(text: str) -> str:
    """for comparing what was meant with what was heard"""
    text = re.sub(r'<[a-z]+>', ' ', text.lower())
    text = unicodedata.normalize('NFKD', text)
    text = ''.join(c for c in text if not unicodedata.combining(c))
    return ''.join(NUMBERS.get(w, w) for w in re.findall(r'[a-z0-9]+', text))


def ffmpeg(*args, data: bytes | None = None) -> bytes:
    return subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, args)], input=data, capture_output=True,
                          check=True).stdout


def resample(wav: np.ndarray, rate: int) -> np.ndarray:
    out = ffmpeg('-f', 'f32le', '-ar', RATE, '-ac', 1, '-i', 'pipe:0', '-ar', rate, '-ac', 1, '-f', 'f32le', 'pipe:1',
                 data=wav.astype(np.float32).tobytes())
    return np.frombuffer(out, dtype=np.float32).copy()


def read(path: Path) -> np.ndarray:
    return np.frombuffer(ffmpeg('-i', path, '-f', 'f32le', '-ar', RATE, '-ac', 1, 'pipe:1'), dtype=np.float32).copy()


def write_wav(path: Path, wav: np.ndarray):
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(wav, -1, 1) * 32767).astype(np.int16).tobytes())


def pitches(wav16: np.ndarray) -> list:
    """the fundamental of every voiced stretch, in Hz"""
    n, hop = 640, 160
    loud = np.sqrt(np.mean(wav16 ** 2)) * 0.6 if len(wav16) else 1
    found = []
    for i in range(0, len(wav16) - n, hop):
        x = wav16[i:i + n] - wav16[i:i + n].mean()
        if np.sqrt(np.mean(x ** 2)) < loud:
            continue
        r = np.correlate(x, x, 'full')[n - 1:]
        lo, hi = 16000 // 500, 16000 // 60
        k = lo + int(np.argmax(r[lo:hi]))
        if r[k] > 0.5 * r[0]:
            found.append(16000 / k)
    return found


def measure(wav: np.ndarray) -> dict:
    """median pitch, how far it moves (semitones) and how hard the voice is pushed (dB)"""
    f0 = pitches(resample(wav, 16000))
    loud = wav[np.abs(wav) > 0.02]
    level = float(20 * np.log10(np.sqrt(np.mean(loud ** 2)) + 1e-9)) if len(loud) else -60.0
    if len(f0) < 8:
        return {'f0': 0.0, 'spread': 0.0, 'level': round(level, 1)}
    q = np.percentile(f0, [10, 50, 90])
    return {'f0': round(float(q[1]), 1), 'spread': round(float(12 * np.log2(q[2] / q[0])), 1), 'level': round(level, 1)}


def loud_part(wav: np.ndarray, tail: float = 0.12) -> np.ndarray:
    env = np.abs(wav)
    loud = np.where(env > max(0.012, env.max() * 0.03))[0] if len(env) else []
    if not len(loud):
        return wav
    return wav[max(0, loud[0] - int(0.04 * RATE)):min(len(wav), loud[-1] + int(tail * RATE))]


def squeeze(wav: np.ndarray, keep: float = 0.35) -> np.ndarray:
    """pauses the model drags out, cut down to size"""
    n, limit = int(0.02 * RATE), int(keep / 0.02)
    frames = len(wav) // n
    if frames < 3:
        return wav
    rms = np.sqrt(np.mean(wav[:frames * n].reshape(frames, n) ** 2, axis=1))
    quiet = rms < max(0.006, rms.max() * 0.035)
    out, i = [], 0
    while i < frames:
        j = i
        while j < frames and quiet[j] == quiet[i]:
            j += 1
        if quiet[i] and j - i > limit:
            out += [wav[i * n:(i + limit // 2) * n], wav[(j - (limit - limit // 2)) * n:j * n]]
        else:
            out.append(wav[i * n:j * n])
        i = j
    return np.concatenate(out + [wav[frames * n:]])


def only_words(wav: np.ndarray, want: str, heard: list) -> np.ndarray:
    """without the tones and babble before the first word and after the last one"""
    heard = [h for h in heard if h[0]]
    if not heard:
        return wav
    like = lambda a, b: difflib.SequenceMatcher(None, a, b, autojunk=False).ratio() >= 0.5
    start, end = 0, len(wav)
    if like(heard[0][0], want[:len(heard[0][0])]):
        start = max(0, int((heard[0][1] - 0.15) * RATE))
    if like(heard[-1][0], want[-len(heard[-1][0]):]):
        end = min(len(wav), int((heard[-1][2] + 0.3) * RATE))
    return wav[start:end] if end - start > 0.25 * RATE else wav


def held(wav: np.ndarray) -> float:
    """the longest stretch of one unchanging tone, in seconds: a voice that got stuck"""
    x = resample(wav, 16000)
    n, hop = 640, 160
    loud = np.sqrt(np.mean(x ** 2)) * 0.3 if len(x) else 1
    best, run = 0, []
    for i in range(0, len(x) - n, hop):
        part = x[i:i + n] - x[i:i + n].mean()
        tone = 0
        if np.sqrt(np.mean(part ** 2)) > loud:
            r = np.correlate(part, part, 'full')[n - 1:]
            lo, hi = 16000 // 600, 16000 // 60
            k = lo + int(np.argmax(r[lo:hi]))
            if r[k] > 0.5 * r[0]:
                tone = 12 * np.log2(16000 / k)
        if tone and run and abs(tone - np.mean(run[-10:])) < 0.7:
            run.append(tone)
        else:
            run = [tone] if tone else []
        best = max(best, len(run))
    return best * hop / 16000


def trim_and_level(wav: np.ndarray, loudness: float = 1.0) -> np.ndarray:
    """cut the silence off both ends and bring the line to the loudness its mood asks for"""
    wav = loud_part(wav)
    env = np.abs(wav)
    voiced = wav[env > env.max() * 0.08]
    rms = float(np.sqrt(np.mean(voiced ** 2))) if len(voiced) else 0.1
    target = 0.14 * loudness
    # soft clipping lets a shout stay loud although its peaks would not fit
    wav = np.tanh(wav * (target / max(rms, 1e-4)) / 0.95) * 0.95
    fade = min(int(0.008 * RATE), len(wav) // 2)
    wav[:fade] *= np.linspace(0, 1, fade)
    wav[len(wav) - fade:] *= np.linspace(1, 0, fade)
    return wav.astype(np.float32)


def encode(wav: np.ndarray, pitch: float, extra: str | None, path: Path):
    filters = []
    if abs(pitch - 1) > 0.005:
        # shifts the voice and its size together, then puts the tempo back
        filters += [f'asetrate={int(RATE * pitch)}', f'aresample={RATE}', f'atempo={1 / pitch:.5f}']
    if extra:
        filters.append(extra)
    ffmpeg('-f', 'f32le', '-ar', RATE, '-ac', 1, '-i', 'pipe:0', *(['-af', ','.join(filters)] if filters else []),
           '-ar', 24000, '-ac', 1, '-c:a', 'libmp3lame', '-b:a', '32k', path, data=wav.astype(np.float32).tobytes())


class Ear:
    """writes down what it hears"""

    def __init__(self, size: str):
        from faster_whisper import WhisperModel
        self.model = WhisperModel(size, device='cpu', compute_type='int8')

    def __call__(self, want: str, wav: np.ndarray, words_too: bool = False) -> dict:
        segs, _ = self.model.transcribe(resample(wav, 16000), language='cs', beam_size=3,
                                        condition_on_previous_text=False, word_timestamps=words_too)
        segs = list(segs)
        heard = ' '.join(s.text for s in segs).strip()
        score = difflib.SequenceMatcher(None, want, plain(heard), autojunk=False).ratio()
        found = {'heard': heard, 'score': round(score, 3)}
        if words_too:
            found['words'] = [(plain(w.word), w.start, w.end) for s in segs for w in s.words or []]
        return found

    def czech(self, wav: np.ndarray) -> float:
        """how surely it sounds like Czech at all: a foreign accent pulls this down"""
        _, _, every = self.model.detect_language(resample(wav, 16000))
        return float(dict(every).get('cs', 0.0))


# ------------------------------------------------------------ auditions and casting

def auditions(shard: int, of: int, out: Path):
    from TTS.api import TTS

    out.mkdir(parents=True, exist_ok=True)
    tts = TTS('tts_models/multilingual/multi-dataset/xtts_v2')
    ear = Ear('medium')
    everybody = [(s, 'f') for s in STOCK_F] + [(s, 'm') for s in STOCK_M]
    found = []
    for speaker, sex in everybody[shard::of]:
        name = re.sub(r'[^a-z]+', '-', unicodedata.normalize('NFKD', speaker.lower()))
        path = out / f'{name}.wav'
        t = time.time()
        try:
            tts.tts_to_file(text=AUDITION, language='cs', speaker=speaker, file_path=str(path))
        except Exception as e:  # a voice this release does not have, or one that cannot read Czech
            print(speaker, 'failed:', repr(e)[:200], flush=True)
            continue
        wav = read(path)
        r = ear(plain(AUDITION), wav, words_too=True)
        # what the model babbles after the last word is cut off
        ends = [end for word, _, end in r.pop('words') if word == 'picnu']
        if ends:
            wav = wav[:int((ends[-1] + 0.25) * RATE)]
            write_wav(path, wav)
        r.update(measure(wav), speaker=speaker, sex=sex, file=path.name, cs=round(ear.czech(wav), 3),
                 seconds=round(len(wav) / RATE, 1))
        found.append(r)
        print(f"{speaker:20} score {r['score']:.2f} cs {r['cs']:.2f} f0 {r['f0']:.0f} moves {r['spread']:.1f} "
              f"{r['seconds']}s {time.time() - t:.0f}s | {r['heard'][:60]}", flush=True)
    (out / f'auditions-{shard}.json').write_text(json.dumps(found, ensure_ascii=False, indent=1), encoding='utf-8')


def parts() -> dict:
    path = VOICE / 'cast.json'
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}


def uncast() -> list:
    """parts without a voice yet"""
    have = parts()
    return [p for p in PARTS if p not in have or not (VOICE / 'refs' / f'{p}.npy').exists()]


def casting(folder: Path, out: Path):
    out.mkdir(parents=True, exist_ok=True)
    takes = [t for p in sorted(folder.rglob('auditions-*.json')) for t in json.loads(p.read_text(encoding='utf-8'))]
    files = {p.name: p for p in folder.rglob('*.wav')}
    cast = parts()
    taken = {c['speaker'] for c in cast.values()}
    for part, (sex, hz, moves, change) in PARTS.items():
        if part in cast and part not in uncast():
            continue

        def worth(t):
            fit = 2 * t['score'] + t['cs'] + 0.08 * min(t['spread'], moves)
            return fit - 1.6 * abs(np.log2(max(t['f0'], 50) / hz)) - (1.5 if t['score'] < 0.8 else 0)

        free = [t for t in takes if t['sex'] == sex and t['speaker'] not in taken and t['f0']]
        if not free:
            sys.exit(f'nobody left to play {part}')
        best = max(free, key=worth)
        taken.add(best['speaker'])
        cast[part] = {'speaker': best['speaker'], 'change': change, 'f0': best['f0']}
        shutil.copy(files[best['file']], out / f'{part}.wav')
        print(f"{part:8} {best['speaker']:20} score {best['score']:.2f} cs {best['cs']:.2f} f0 {best['f0']:.0f} "
              f"moves {best['spread']:.1f}", flush=True)
    (out / 'cast.json').write_text(json.dumps(cast, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


# ------------------------------------------------------------ the voice server

def start_server(*extra: str):
    args = [str(BUILD / 'zonos3-server'), str(MODELS / 'backbone-ptq.gguf'), '--zac', str(MODELS / 'zac-keep2.gguf'),
            '--cpu', '--batch', '1', '--steer', str(MODELS / 'steer.gguf'), '--tts-default-voices-dir', '',
            '--port', str(PORT), *extra]
    if HEADS:
        args += ['--laci-heads', f'cs={HEADS}']
    log = open('zonos3-server.log', 'w')
    proc = subprocess.Popen(args, stdout=log, stderr=subprocess.STDOUT)
    for _ in range(900):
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


def references(shard: int, of: int, folder: Path, out: Path):
    """make the clip each part is copied from (aged, roughened…) and turn it into codes"""
    out.mkdir(parents=True, exist_ok=True)
    cast = json.loads((folder / 'cast.json').read_text(encoding='utf-8'))
    todo = [p for p in PARTS if (folder / f'{p}.wav').exists()][shard::of]
    ear = Ear('small')
    server = start_server('--spk-encoder', str(MODELS / 'spk-encoder.gguf'))
    for part in todo:
        source = folder / f'{part}.wav'
        wav, change = read(source), cast[part]['change']
        if change:
            voice = base64.b64encode(source.read_bytes()).decode()
            best = None
            for seed in (11, 12, 13):
                try:
                    take = generate(AUDITION, seed=seed, speaker_mode='embedding', speaker_audio_base64=voice,
                                    speaker_audio_name='ref.wav', controls=change)
                except RuntimeError as e:
                    print(part, 'failed:', e, flush=True)
                    continue
                r = ear(plain(AUDITION), take, words_too=True)
                ends = [end for word, _, end in r.pop('words') if word == 'picnu']
                if ends:
                    take = take[:int((ends[-1] + 0.25) * RATE)]
                rank = r['score'] + 0.3 * ear.czech(take)
                print(part, seed, f"score {r['score']:.2f} rank {rank:.2f}", measure(take), flush=True)
                if best is None or rank > best[0]:
                    best = (rank, take, r['score'])
                if r['score'] >= 0.93:
                    break
            if best and best[2] >= 0.75:
                wav = best[1]
            else:
                print(part, 'keeps the stock voice as it is', flush=True)
        wav = trim_and_level(wav[:int(11 * RATE)])
        clip = out / f'{part}.wav'
        write_wav(clip, wav)
        t = time.time()
        subprocess.run([str(BUILD / 'zac-encoder-cli'), str(MODELS / 'zac-encoder.gguf'),
                        str(MODELS / 'ssl-teacher.gguf'), '--audio', str(clip), str(out / f'{part}.npy')], check=True)
        ffmpeg('-i', clip, '-b:a', '64k', out / f'{part}.mp3')
        clip.unlink()
        (out / f'{part}.json').write_text(json.dumps(measure(wav)), encoding='utf-8')
        print(part, f'encoded in {time.time() - t:.0f}s', flush=True)
    server.terminate()


# ------------------------------------------------------------ speaking the lines

def known() -> dict:
    """clips already made this way"""
    path = VOICE / 'report.json'
    if not path.exists():
        return {}
    return {r['key']: r for r in json.loads(path.read_text(encoding='utf-8')) if r.get('engine') == ENGINE}


def missing(lines: list) -> list:
    done = known()
    return [x for x in lines if not (x['key'] in done and (VOICE / 'clips' / f"{x['key']}.mp3").exists())]


class Studio:
    def __init__(self):
        import torch

        self.torch = torch
        self.ear = Ear('small')
        self.mos = torch.hub.load('tarepan/SpeechMOS:v1.2.0', 'utmos22_strong', trust_repo=True)
        self.cast = parts()
        self.codes, self.usual = {}, {}
        for p in self.cast:
            self.codes[p] = np.load(VOICE / 'refs' / f'{p}.npy', allow_pickle=False).astype(int).tolist()
            # how high this voice normally is: what counts as worked up is measured against it
            own = VOICE / 'refs' / f'{p}.json'
            self.usual[p] = (json.loads(own.read_text())['f0'] if own.exists() else 0) or self.cast[p]['f0'] or 130
        self.server = start_server()

    def take(self, part: str, text: str, seed: int, controls: dict, seconds: float) -> np.ndarray:
        # 15 codec frames a second; the limit stops a take that would wail on and on
        return generate(text, seed=seed, speaker_mode='reference', speaker_reference_codes=self.codes[part],
                        controls={k: round(v, 2) for k, v in controls.items() if v}, max_tokens=int(seconds * 15))

    def judge(self, want: str, wav: np.ndarray) -> dict:
        r = self.ear(want, wav, words_too=True)
        with self.torch.no_grad():
            r['mos'] = round(float(self.mos(self.torch.from_numpy(resample(wav, 16000))[None], 16000)), 2)
        return r

    def cry(self, part: str, kind: str, seed: int) -> np.ndarray | None:
        text, controls = CRIES[kind]
        best = None
        for n in range(2):
            try:
                wav = loud_part(self.take(part, text, seed + n * 53, controls, 3.0), 0.02)
            except RuntimeError as e:
                print(part, 'cry failed:', e, flush=True)
                continue
            m = measure(wav)
            # high, loud and short is a cry
            rank = m['level'] + 12 * np.log2(max(m['f0'], 60) / 120) - 4 * max(0, len(wav) / RATE - 1.4)
            if best is None or rank > best[0]:
                best = (rank, wav)
        if best is None:
            return None
        wav = best[1][:int(0.8 * RATE)].copy()
        fade = min(int(0.18 * RATE), len(wav))
        wav[len(wav) - fade:] *= np.linspace(1, 0, fade)
        return wav

    def line(self, line: dict) -> tuple | None:
        """the best of a few takes, with a cry in front of it where one belongs"""
        part, mood = line['v'], line['mood']
        controls, loudness = MOODS[mood]
        kind = 'pain' if mood == 'pain' else 'scream' if '<scream>' in line['text'] else None
        seed = int(line['key'].rsplit('-', 1)[1], 16) % 100000
        text = words(line['text'], kind == 'pain')
        want = plain(text)
        expect = len(want) / 12 + 0.6
        heated = mood in HEATED
        need = 0.85 if len(want) >= 12 else 0.7
        doses = (1, 1, 0.75, 0.75, 0.5, 0.25) if heated else (1, 1, 0.5, 0)
        # lines that came out badly get new seeds, more takes and a higher bar
        if line['key'] in AGAIN:
            seed += 7919
            need = 0.92
            doses = doses + doses
        usual = self.usual[part]
        hurt = mood == 'pain'
        ways = [(c, 1) for c in HURT] + [(c, 0.7) for c in HURT] if hurt else [(controls, d) for d in doses]
        best = None
        for n, (way, dose) in enumerate(ways):
            try:
                wav = self.take(part, text, seed + n * 101, {k: v * dose for k, v in way.items()},
                                expect * (2.6 if mood == 'dying' else 1.9) + 1.5)
            except RuntimeError as e:
                print(line['key'], 'failed:', e, flush=True)
                continue
            wav = loud_part(wav)
            r = self.judge(want, wav)
            pause = 0.7 if mood == 'dying' else 0.35
            cut = squeeze(only_words(wav, want, r.pop('words')), pause)
            if len(wav) - len(cut) > 0.15 * RATE:
                again = self.ear(want, cut)
                if again['score'] < r['score'] - 0.05:
                    cut = squeeze(wav, pause)  # the cut took words with it
                else:
                    r.update(score=again['score'], heard=again['heard'])
            wav = cut
            m = measure(wav)
            stuck = mood != 'dying' and held(wav) > 0.65
            seconds = len(wav) / RATE
            # a take that drones on has usually repeated itself
            drones = seconds > expect * 2.2 + 1.0
            # how worked up it sounds: higher and louder than the voice usually is, but no squealing
            ratio = m['f0'] / usual if m['f0'] else 1
            heat = 0.6 * np.clip((ratio - 1) / 0.45, 0, 1) + 0.4 * np.clip((m['level'] + 14) / 5, 0, 1)
            squeal = max(0, ratio - (1.9 if heated else 1.5))
            rank = r['score'] + 0.15 * (min(r['mos'], 4.0) - 3) - (0.4 if drones else 0) - (1 if r['score'] < 0.6 else 0)
            rank -= 0.8 * squeal + (0.4 if stuck else 0)
            # how much feeling there is: a voice that moves, goes up and pushes
            feeling = 0.5 * np.clip(m['spread'] / 9, 0, 1) + 0.3 * np.clip((ratio - 1) / 0.45, 0, 1) \
                + 0.2 * np.clip((m['level'] + 14) / 5, 0, 1)
            if hurt:
                rank += 0.9 * feeling - (0.5 if r['score'] < 0.8 else 0)
            elif heated:
                rank += 0.45 * heat
            if best is None or rank > best[0]:
                best = (rank, wav, {**r, 'seconds': round(seconds, 2), 'take': n, 'dose': dose,
                                    'heat': round(float(heat), 2), 'ratio': round(float(ratio), 2),
                                    'spread': m['spread'], 'feeling': round(float(feeling), 2)})
            good = r['score'] >= need and not drones and not stuck and not squeal
            if hurt:
                if good and n >= 3 and best[2]['feeling'] >= 0.7:
                    break
            elif good and (heat >= 0.45 if heated else r['mos'] >= 3.0 or mood == 'dying'):
                break
        if best is None:
            return None
        _, wav, r = best
        wav = trim_and_level(wav, loudness)
        if kind:
            cry = self.cry(part, kind, seed)
            if cry is not None:
                wav = np.concatenate([trim_and_level(cry, loudness * 1.05), np.zeros(int(0.04 * RATE), np.float32), wav])
        return wav, r


def speak(shard: int, of: int, out: Path):
    (out / 'clips').mkdir(parents=True, exist_ok=True)
    lines = json.loads((VOICE / 'lines.json').read_text(encoding='utf-8'))
    # what is missing is shared out, so every shard gets the same amount of work
    todo = missing(lines)[shard::of]
    print(f'shard {shard + 1}/{of}: {len(todo)} lines to make', flush=True)
    report = []
    if todo:
        studio = Studio()
        for n, line in enumerate(todo):
            t = time.time()
            made = studio.line(line)
            if made is None:
                continue
            wav, r = made
            pitch, extra = SHAPE.get(line['v'], (1.0, None))
            encode(wav, pitch, extra, out / 'clips' / f"{line['key']}.mp3")
            report.append({'key': line['key'], 'v': line['v'], 'mood': line['mood'], 'text': line['text'], **r,
                           'engine': ENGINE})
            print(f"{n + 1}/{len(todo)} {line['v']} {line['mood']} {r['score']:.2f} t{r['take']} heat {r['heat']} "
                  f"{time.time() - t:.0f}s | {r['heard']}", flush=True)
        studio.server.terminate()
    (out / f'report-{shard}.json').write_text(json.dumps(report, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


def assemble(folder: Path):
    """the shards' clips replace the old ones; lines nobody uses any more are dropped"""
    lines = json.loads((VOICE / 'lines.json').read_text(encoding='utf-8'))
    report = known()
    for path in sorted(folder.rglob('report-*.json')):
        report.update({r['key']: r for r in json.loads(path.read_text(encoding='utf-8'))})
    new = {p.stem: p for p in folder.rglob('clips/*.mp3')}
    # voices cast in this run
    for path in folder.rglob('cast.json'):
        shutil.copy(path, VOICE / 'cast.json')
    (VOICE / 'refs').mkdir(exist_ok=True)
    for path in folder.glob('refs-*/*'):
        shutil.copy(path, VOICE / 'refs' / path.name)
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
    low = [r for r in kept if r['score'] < 0.75]
    print(f'{len(have)} of {len(lines)} lines spoken, mean score {np.mean([r["score"] for r in kept] or [0]):.3f}, '
          f'{len(low)} hard to follow')
    for r in low[:60]:
        print('  ', r['v'], r['mood'], r['score'], r['text'], '| heard:', r['heard'])


if __name__ == '__main__':
    args = sys.argv[1:]
    if args == ['plan']:
        print(f"todo={len(missing(json.loads((VOICE / 'lines.json').read_text(encoding='utf-8'))))}")
        print(f"cast={'true' if uncast() else 'false'}")
    elif len(args) == 4 and args[0] == 'zkousky':
        auditions(int(args[1]), int(args[2]), Path(args[3]))
    elif len(args) == 3 and args[0] == 'obsazeni':
        casting(Path(args[1]), Path(args[2]))
    elif len(args) == 4 and args[0] == 'predlohy':
        folder = Path(os.environ.get('CAST_DIR', 'cast'))
        references(int(args[1]), int(args[2]), folder, Path(args[3]))
    elif len(args) == 4 and args[0] == 'namluv':
        speak(int(args[1]), int(args[2]), Path(args[3]))
    elif len(args) == 2 and args[0] == 'hotovo':
        assemble(Path(args[1]))
    else:
        sys.exit(__doc__)
