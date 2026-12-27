#!/usr/bin/env python3
"""The radio songs of KŠEFT: radio/songs.json -> sung mp3s (ACE-Step 1.5 through acestep.cpp, in CI).

  plan            print the ids of the songs that are new or changed (JSON list)
  models DIR      download the model files at a pinned revision
  sing ID         make the takes of one song, keep the best, write radio/out/ID.mp3 and ID.json
  keep DIR        move what the singing jobs made into radio/songs and radio/report
"""
import difflib, hashlib, json, os, pathlib, shutil, subprocess, sys, time, unicodedata, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
RADIO = ROOT / 'radio'
REPO = 'Serveurperso/ACE-Step-1.5-GGUF'
REVISION = '666ac70204440867d8c01ba4b119cc79c95b370a'


def book():
    return json.loads((RADIO / 'songs.json').read_text())


def lyrics_text(song):
    out = []
    for tag, lines in song['sections']:
        out.append('[' + tag + ']')
        out.extend(lines)
        out.append('')
    return '\n'.join(out).strip()


def lines_of(song):
    return [line for _, lines in song['sections'] for line in lines]


def fingerprint(song, engine):
    parts = [song[k] for k in ('caption', 'bpm', 'keyscale', 'timesignature', 'duration')]
    parts += [lyrics_text(song), engine['lm'], engine['dit'], song.get('rev', 0)]
    return hashlib.sha1(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()[:12]


def plan():
    b = book()
    todo = []
    for s in b['songs']:
        report = RADIO / 'report' / (s['id'] + '.json')
        done = (RADIO / 'songs' / (s['id'] + '.mp3')).exists() and report.exists() \
            and json.loads(report.read_text()).get('hash') == fingerprint(s, b['engine'])
        if not done:
            todo.append(s['id'])
    print(json.dumps(todo))


def models(folder):
    folder = pathlib.Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    engine = book()['engine']
    for name in (engine['text'], engine['lm'], engine['dit'], engine['vae']):
        url = f'https://huggingface.co/{REPO}/resolve/{REVISION}/{name}'
        for attempt in range(4):
            r = subprocess.run(['curl', '-fsSL', '-C', '-', '-o', str(folder / name), url])
            if r.returncode == 0:
                break
            time.sleep(15 * (attempt + 1))
        else:
            sys.exit('could not download ' + name)
        print(name, (folder / name).stat().st_size // 2**20, 'MB', flush=True)


# ---------------------------------------------------------------- listening

def plain(word):
    w = unicodedata.normalize('NFD', word.lower())
    return ''.join(c for c in w if c.isalnum() and not unicodedata.combining(c))


def align(lines, heard):
    """lines of lyrics, heard = [(start, end, word)] -> (share of the words found, [[start, end], ...] per line)"""
    words = [(i, plain(w)) for i, line in enumerate(lines) for w in line.split() if plain(w)]
    got = [(s, e, plain(w)) for s, e, w in heard if plain(w)]
    n, m = len(words), len(got)
    best = [[0.0] * (m + 1) for _ in range(n + 1)]
    sim = {}
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            a, b = words[i - 1][1], got[j - 1][2]
            r = sim.get((a, b))
            if r is None:
                r = sim[(a, b)] = difflib.SequenceMatcher(None, a, b).ratio()
            v = max(best[i - 1][j], best[i][j - 1])
            if r >= 0.55:
                v = max(v, best[i - 1][j - 1] + r - 0.45)
            best[i][j] = v
    spans = [None] * len(lines)
    found = 0.0
    i, j = n, m
    while i and j:
        a, b = words[i - 1][1], got[j - 1][2]
        r = sim[(a, b)]
        if r >= 0.55 and best[i][j] == best[i - 1][j - 1] + r - 0.45:
            line = words[i - 1][0]
            s, e = got[j - 1][0], got[j - 1][1]
            spans[line] = [s, e] if spans[line] is None else [min(s, spans[line][0]), max(e, spans[line][1])]
            found += r
            i, j = i - 1, j - 1
        elif best[i][j] == best[i - 1][j]:
            i -= 1
        else:
            j -= 1
    return found / max(1, n), spans


def fill(spans, lines, total):
    """give the lines nobody was heard singing a place between their neighbours"""
    out = [list(s) if s else None for s in spans]
    i = 0
    while i < len(out):
        if out[i]:
            i += 1
            continue
        j = i
        while j < len(out) and not out[j]:
            j += 1
        start = out[i - 1][1] if i else max(0.0, (out[j][0] if j < len(out) else total) - 3.5 * (j - i))
        end = out[j][0] if j < len(out) else min(total, start + 3.5 * (j - i))
        weights = [len(lines[k].split()) for k in range(i, j)]
        t = start
        for k, w in zip(range(i, j), weights):
            d = max(0.0, end - start) * w / sum(weights)
            out[k] = [t, t + d]
            t += d
        i = j
    return [[round(a, 2), round(b, 2)] for a, b in out]


class Ears:
    """separates the voice from the band, then writes down what it hears"""

    def __init__(self):
        import torch
        from demucs.apply import apply_model
        from demucs.pretrained import get_model
        from faster_whisper import WhisperModel
        self.torch, self.apply = torch, apply_model
        self.split = get_model('htdemucs')
        self.split.eval()
        self.asr = WhisperModel('large-v3', device='cpu', compute_type='int8', cpu_threads=os.cpu_count() or 4)

    def words(self, wav_path):
        import numpy as np
        import soundfile as sf
        audio, rate = sf.read(wav_path, dtype='float32', always_2d=True)
        x = self.torch.from_numpy(audio.T.copy())[None]
        ref = x.mean(1)
        mean, std = ref.mean(), ref.std() + 1e-8
        with self.torch.no_grad():
            parts = self.apply(self.split, (x - mean) / std, shifts=0, split=True, overlap=0.1)[0]
        voice = (parts[self.split.sources.index('vocals')] * std + mean).numpy().T
        voice_path = str(wav_path) + '.voice.wav'
        sf.write(voice_path, voice, rate)
        # hand the recogniser samples, not a file: its own file reader breaks on newer PyAV
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', voice_path, '-ar', '16000', '-ac', '1', '-f', 'f32le',
                              'pipe:1'], capture_output=True, check=True).stdout
        samples = np.frombuffer(raw, dtype=np.float32).copy()
        segments, _ = self.asr.transcribe(samples, language='cs', beam_size=5, word_timestamps=True,
                                          condition_on_previous_text=False, hallucination_silence_threshold=2)
        return [(w.start, w.end, w.word) for s in segments for w in s.words]


# ---------------------------------------------------------------- singing

def run(*cmd):
    t = time.time()
    subprocess.run([str(c) for c in cmd], check=True)
    print(f'== {pathlib.Path(str(cmd[0])).name} took {time.time() - t:.0f} s', flush=True)


def duration_of(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(path)],
                       check=True, capture_output=True, text=True)
    return float(r.stdout)


def sing(song_id):
    b = book()
    engine = b['engine']
    song = next(s for s in b['songs'] if s['id'] == song_id)
    work = ROOT / 'radio' / 'work' / song_id
    out = ROOT / 'radio' / 'out'
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    out.mkdir(parents=True, exist_ok=True)

    request = {
        'lm_model': engine['lm'], 'synth_model': engine['dit'],
        'caption': song['caption'], 'lyrics': lyrics_text(song), 'vocal_language': 'cs',
        'bpm': song['bpm'], 'keyscale': song['keyscale'], 'timesignature': song['timesignature'],
        'duration': song['duration'], 'lm_batch_size': engine['takes'],
        'inference_steps': 8, 'shift': 3.0, 'output_format': 'wav16',
    }
    (work / 'take.json').write_text(json.dumps(request, ensure_ascii=False, indent=1))
    build = ROOT / 'ace' / 'build'
    run(build / 'ace-lm', '--models', ROOT / 'models', '--request', work / 'take.json')
    plans = [work / f'take{i}.json' for i in range(engine['takes'])]
    run(build / 'ace-synth', '--models', ROOT / 'models', '--request', *plans)

    raw = sorted(work.glob('*.wav'))
    if not raw:
        sys.exit('no audio came out')
    ears = Ears()
    lines = lines_of(song)
    takes = []
    for i, path in enumerate(raw):
        clean = work / f'clean{i}.wav'
        run('ffmpeg', '-v', 'error', '-y', '-i', path, '-af',
            'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.3,areverse,'
            'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=1.0,areverse,'
            'loudnorm=I=-15:TP=-1.5:LRA=12', '-ar', '44100', '-ac', '2', clean)
        t = time.time()
        try:
            heard = ears.words(clean)
        except Exception as e:  # half an hour of singing is not thrown away because the checker broke
            print(f'take {i}: the checker failed: {e!r}', flush=True)
            heard = []
        score, spans = align(lines, heard)
        print(f'take {i}: {score:.2f} of the words heard ({time.time() - t:.0f} s)', flush=True)
        print('   heard:', ' '.join(w.strip() for _, _, w in heard), flush=True)
        takes.append({'i': i, 'score': round(score, 3), 'path': clean, 'spans': spans})

    best = max(takes, key=lambda t: t['score'])
    total = duration_of(best['path'])
    run('ffmpeg', '-v', 'error', '-y', '-i', best['path'], '-c:a', 'libmp3lame', '-b:a', '96k', out / f'{song_id}.mp3')
    times = fill(best['spans'], lines, total)
    report = {
        'id': song_id, 'hash': fingerprint(song, engine), 'duration': round(total, 2), 'score': best['score'],
        'takes': [t['score'] for t in takes],
        'lines': [[a, z, line] for (a, z), line in zip(times, lines)],
    }
    (out / f'{song_id}.json').write_text(json.dumps(report, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(json.dumps({k: report[k] for k in ('id', 'duration', 'score', 'takes')}), flush=True)


def keep(folder):
    """only the two files a song is allowed to bring, under names taken from songs.json"""
    folder = pathlib.Path(folder)
    for s in book()['songs']:
        got = folder / ('radio-' + s['id'])
        if not got.is_dir():
            got = folder  # a run that sang only one song leaves its two files right in the folder
        mp3, report = got / (s['id'] + '.mp3'), got / (s['id'] + '.json')
        if not (mp3.is_file() and report.is_file()):
            continue
        if not 100_000 < mp3.stat().st_size < 2_500_000 or report.stat().st_size > 20_000:
            sys.exit('unexpected size for ' + s['id'])
        json.loads(report.read_text())
        for src, dst in ((mp3, RADIO / 'songs' / mp3.name), (report, RADIO / 'report' / report.name)):
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dst)
        print('kept', s['id'])


if __name__ == '__main__':
    cmd, *rest = sys.argv[1:]
    {'plan': plan, 'models': models, 'sing': sing, 'keep': keep}[cmd](*rest)
