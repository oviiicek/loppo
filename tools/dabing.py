#!/usr/bin/env python3
"""Voice clips for KŠEFT, made with Supertonic 3 (Supertone, open weights, OpenRAIL-M).

Reads voice/lines.json, writes voice/out/clips/<key>.mp3 and voice/out/report.json.
Clips already in voice/clips are kept. Every new take is played to a speech
recogniser (Whisper); a take it cannot follow is done again and the best one wins.

Runs in CI (.github/workflows/kseft-dabing.yml):
  pip install supertonic==1.3.1 faster-whisper==1.2.1
"""
import difflib
import json
import re
import shutil
import subprocess
import sys
import unicodedata
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel
from supertonic import TTS

ROOT = Path(__file__).resolve().parent.parent
LINES = ROOT / 'voice' / 'lines.json'
OLD = ROOT / 'voice' / 'clips'
OUT = ROOT / 'voice' / 'out'
RATE = 44100

# character: (preset voice, speed, pitch factor, extra ffmpeg filter)
CAST = {
    'tonda': ('M1', 1.10, 1.00, None),
    'babka': ('F5', 0.96, 0.92, 'vibrato=f=6.0:d=0.14'),
    'franta': ('M2', 1.08, 0.95, None),
    'ruda': ('M3', 1.08, 0.91, None),
    'boss': ('M3', 0.92, 1.00, None),
    'shop': ('M4', 1.05, 1.07, None),
    'priest': ('M5', 0.84, 0.95, None),
    'reza': ('M2', 1.00, 0.89, None),
    'cop': ('M2', 1.16, 1.06, None),
    'narr': ('M2', 0.96, 0.93, None),
    'news': ('F3', 1.08, 1.00, None),
    'dj': ('M1', 1.04, 0.93, None),
    'gnome': ('M4', 1.02, 1.42, None),
}
# the people in the street take turns between a few voices
PEDS = {
    'pedm': [('M4', 1.08, 1.00, None), ('M5', 1.10, 0.97, None), ('M1', 1.08, 0.89, None)],
    'pedf': [('F1', 1.10, 1.00, None), ('F2', 1.06, 1.00, None), ('F4', 1.08, 0.97, None)],
}
NUMBERS = {'1': 'jedna', '2': 'dva', '3': 'tri', '4': 'ctyri', '5': 'pet', '6': 'sest', '7': 'sedm'}


# The lines carry stage directions such as <angry>. The model reads most of them out loud in Czech
# ("angry", "surprise"), so none reaches it: a laugh becomes a Czech one, a sigh a pause, and the
# rest changes how fast and how high the take is.
#           speed, pitch, loudness
MOODS = {'<scream>': (1.12, 1.06, 1.3), '<angry>': (1.07, 0.98, 1.2), '<surprise>': (1.0, 1.05, 1.0)}
SAY_AS = [('<laugh>', 'Haha!'), ('<sigh>', '…'), ('<breath>', '…')]
# words the model trips over
RESPELL = [('diesel', 'dýzl')]


def words(text: str) -> str:
    """what should be heard"""
    for tag, instead in SAY_AS:
        text = text.replace(tag, instead)
    text = re.sub(r'<[a-z]+>', ' ', text)
    text = text.replace('„', '').replace('“', '').replace('’', '')
    return re.sub(r'\s+', ' ', text).strip().lstrip('… ')


def spoken(text: str) -> str:
    """what the voice gets"""
    text = words(text)
    for word, instead in RESPELL:
        text = text.replace(word, instead)
    return text


def plain(text: str) -> str:
    """for comparing what was meant with what was heard"""
    text = re.sub(r'<[a-z]+>', ' ', text.lower())
    text = unicodedata.normalize('NFKD', text)
    text = ''.join(c for c in text if not unicodedata.combining(c))
    words = re.findall(r'[a-z0-9]+', text)
    return ''.join(NUMBERS.get(w, w) for w in words)


def trim_and_level(wav: np.ndarray, loudness: float = 1.0) -> np.ndarray:
    """cut the silence off both ends and bring every line to the same loudness"""
    env = np.abs(wav)
    loud = np.where(env > max(0.012, env.max() * 0.03))[0]
    if len(loud):
        a = max(0, loud[0] - int(0.04 * RATE))
        b = min(len(wav), loud[-1] + int(0.10 * RATE))
        wav = wav[a:b]
    voiced = wav[np.abs(wav) > env.max() * 0.08]
    rms = float(np.sqrt(np.mean(voiced ** 2))) if len(voiced) else 0.1
    gain = min(0.14 * loudness / max(rms, 1e-4), 0.92 / max(float(np.abs(wav).max()), 1e-4))
    wav = wav * gain
    fade = int(0.008 * RATE)
    wav[:fade] *= np.linspace(0, 1, fade)
    wav[-fade:] *= np.linspace(1, 0, fade)
    return wav.astype(np.float32)


def for_the_ear(wav: np.ndarray) -> np.ndarray:
    """16 kHz for the recogniser (handing it samples keeps PyAV out of it)"""
    cmd = ['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0',
           '-ar', '16000', '-ac', '1', '-f', 'f32le', 'pipe:1']
    out = subprocess.run(cmd, input=wav.tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(out, dtype=np.float32).copy()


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
    cmd += ['-ar', '22050', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '32k', str(path)]
    subprocess.run(cmd, input=wav.tobytes(), check=True)


def main():
    lines = json.loads(LINES.read_text(encoding='utf-8'))
    (OUT / 'clips').mkdir(parents=True, exist_ok=True)
    old_report = {}
    if (ROOT / 'voice' / 'report.json').exists():
        old_report = {r['key']: r for r in json.loads((ROOT / 'voice' / 'report.json').read_text(encoding='utf-8'))}

    # voice/redo.json asks for another try: a "force" clip is replaced whatever the new score,
    # a "better" one only by a take the recogniser follows better
    redo_file = ROOT / 'voice' / 'redo.json'
    redo = json.loads(redo_file.read_text(encoding='utf-8')) if redo_file.exists() else {}
    force, better = set(redo.get('force', [])), set(redo.get('better', []))

    todo, report = [], []
    for i, line in enumerate(lines):
        old = OLD / f"{line['key']}.mp3"
        if old.exists():
            shutil.copy(old, OUT / 'clips' / old.name)
            if line['key'] not in force | better:
                report.append(old_report.get(line['key'], {'key': line['key'], 'text': line['text']}))
                continue
        todo.append((i, line))
    print(f'{len(lines)} lines, {len(todo)} to make', flush=True)

    if todo:
        tts = TTS(auto_download=True)
        ear = WhisperModel('small', device='cpu', compute_type='int8')
        styles = {}
        counts = {'pedm': 0, 'pedf': 0}
        for n, (i, line) in enumerate(todo):
            v = line['v']
            if v in PEDS:
                voice, speed, pitch, extra = PEDS[v][counts[v] % len(PEDS[v])]
                counts[v] += 1
            else:
                voice, speed, pitch, extra = CAST[v]
            if voice not in styles:
                styles[voice] = tts.get_voice_style(voice_name=voice)
            mood = [MOODS[t] for t in MOODS if t in line['text']]
            faster, higher, louder = mood[0] if mood else (1.0, 1.0, 1.0)
            speed, pitch = speed * faster, pitch * higher
            want = plain(words(line['text']))
            expect = max(0.6, len(want) / 13)
            best = None
            again = line['key'] in force | better
            tries = [1.0, 0.95, 1.06, 0.9, 1.0] + ([0.93, 1.03, 1.0] if again else [])
            for take, factor in enumerate(tries):
                np.random.seed((5000 if again else 1000) + i * 11 + take)
                wav, _ = tts.synthesize(spoken(line['text']), voice_style=styles[voice], lang='cs',
                                        total_steps=12, speed=float(np.clip(speed * factor, 0.7, 2.0)),
                                        silence_duration=0.15)
                wav = trim_and_level(np.asarray(wav, dtype=np.float32).reshape(-1), louder)
                segs, _ = ear.transcribe(for_the_ear(wav), language='cs', beam_size=3,
                                         condition_on_previous_text=False)
                heard = ' '.join(s.text for s in segs).strip()
                score = difflib.SequenceMatcher(None, want, plain(heard), autojunk=False).ratio()
                seconds = len(wav) / RATE
                # a take that drones on has usually repeated itself
                rank = score - (0.3 if seconds > expect * 2.6 + 1.0 else 0)
                if best is None or rank > best[0]:
                    best = (rank, score, heard, wav, seconds, take)
                if rank >= (0.96 if again else 0.9 if len(want) >= 12 else 0.75):
                    break
            rank, score, heard, wav, seconds, take = best
            before = old_report.get(line['key'])
            if line['key'] in better and before and before.get('score', 0) >= score and (OLD / f"{line['key']}.mp3").exists():
                report.append(before)
                continue
            encode(wav, pitch, extra, OUT / 'clips' / f"{line['key']}.mp3")
            report.append({'key': line['key'], 'voice': voice, 'text': line['text'], 'heard': heard,
                           'score': round(score, 3), 'seconds': round(seconds, 2), 'take': take})
            if n % 20 == 0 or score < 0.5:
                print(f'{n + 1}/{len(todo)} {v} {score:.2f} {seconds:.1f}s | {line["text"]} -> {heard}', flush=True)

    keys = {line['key'] for line in lines}
    report = [r for r in report if r['key'] in keys]
    (OUT / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    scores = [r['score'] for r in report if 'score' in r]
    if scores:
        print(f'checked {len(scores)}: median {np.median(scores):.2f}, under 0.6: {sum(s < 0.6 for s in scores)}')
    size = sum(f.stat().st_size for f in (OUT / 'clips').glob('*.mp3'))
    print(f'clips: {len(list((OUT / "clips").glob("*.mp3")))}, {size / 1e6:.1f} MB')
    if len(list((OUT / 'clips').glob('*.mp3'))) < len(keys):
        sys.exit('some clips are missing')


if __name__ == '__main__':
    main()
