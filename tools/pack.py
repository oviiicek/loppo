"""dist/game.js + src/index.html -> one self-contained page (dist/kseft.html) and the installable app (dist/app/)"""
import base64, hashlib, json, os, pathlib, shutil

root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'src/index.html').read_text()
# KSEFT_TRIAL=prase,bal ./build.sh: a page to try single jobs on, straight from the menu
trial = os.environ.get('KSEFT_TRIAL')
if trial:
    assert html.count('<body>') == 1
    html = html.replace('<body>', f'<body data-trial="{trial}">')
js = (root / 'dist/game.js').read_text().replace('</script', '<\\/script').replace('<!--', '<\\!--')
script = '<script>\n' + js + '</script>'
assert html.count('<!--SCRIPT-->') == 1 and html.count('<!--HEAD-->') == 1

# the recorded lines travel inside the page, after the script that plays them
lines = json.loads((root / 'voice/lines.json').read_text())
clips, missing = {}, []
for line in lines:
    f = root / 'voice/clips' / (line['key'] + '.mp3')
    if f.exists():
        clips[line['key']] = base64.b64encode(f.read_bytes()).decode()
    else:
        missing.append(line['key'])
voices = '<script type="application/json" id="voices">' + json.dumps(clips, separators=(',', ':')) + '</script>'
script += '\n' + voices
print('voices', len(clips), 'of', len(lines), 'missing', len(missing))

# the radio songs: a list of what they are, then one block of audio for each, unpacked only when played
radio = json.loads((root / 'radio/songs.json').read_text())
songs, blocks = [], []
only = os.environ.get('KSEFT_SONGS')
for song in radio['songs']:
    if only and song['id'] not in only.split(','):
        continue
    mp3 = root / 'radio/songs' / (song['id'] + '.mp3')
    report = root / 'radio/report' / (song['id'] + '.json')
    if not (mp3.exists() and report.exists()):
        continue
    made = json.loads(report.read_text())
    songs.append({'id': song['id'], 'station': song['station'], 'title': song['title'],
                  'duration': made['duration'], 'lines': made['lines']})
    blocks.append('<script type="application/octet-stream" id="song-' + song['id'] + '">'
                  + base64.b64encode(mp3.read_bytes()).decode() + '</script>')
listing = json.dumps(songs, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
script += '\n<script type="application/json" id="radio">' + listing + '</script>' + ''.join('\n' + b for b in blocks)
print('songs', len(songs), 'of', len(radio['songs']))

(root / 'dist/kseft.html').write_text(html.replace('<!--HEAD-->\n', '').replace('<!--SCRIPT-->', script))

app = root / 'dist/app'
app.mkdir(parents=True, exist_ok=True)
head = ('<link rel="manifest" href="manifest.webmanifest">\n'
        '<link rel="icon" href="icon-192.png">\n'
        '<link rel="apple-touch-icon" href="icon-192.png">\n')
register = "<script>if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js'))</script>"
page = html.replace('<!--HEAD-->\n', head).replace('<!--SCRIPT-->', script + '\n' + register)
(app / 'index.html').write_text(page)
for f in ('manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'):
    shutil.copy(root / 'web' / f, app / f)
version = hashlib.sha1(page.encode()).hexdigest()[:10]
(app / 'sw.js').write_text((root / 'web/sw.js').read_text().replace('__VERSION__', version))
print('page', len(page) // 1024, 'KB, version', version)
