"""dist/game.js + src/index.html -> the page (dist/kseft.html), its recordings next to it (dist/voice/, dist/radio/) and the installable app (dist/app/)"""
import base64, hashlib, json, pathlib, shutil

root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'src/index.html').read_text()
js = (root / 'dist/game.js').read_text().replace('</script', '<\\/script').replace('<!--', '<\\!--')
script = '<script>\n' + js + '</script>'
assert html.count('<!--SCRIPT-->') == 1 and html.count('<!--HEAD-->') == 1

# Big recordings do not travel inside the page. They lie next to it as little scripts and the page carries only the list
# of them. A script tag loads from anywhere the page can sit: a web server, the files inside the Android app or a plain
# folder on disk. Some of the places that host the game take few files, so all of them and the page must stay within 40.

# the recorded lines: a file per voice (voice/<name>.js), in the order the player meets them, which is the order they are
# fetched in. Small parts share one, called by the first of them. A voice that is not here gets a file of its own at the end.
CASTS = ('tonda', 'babka narr shop', 'brnak', 'mlada', 'brnak2', 'mlada2', 'brnak3', 'mlada3', 'bezdak', 'cop cop2', 'news dj',
         'franta ruda reza boss priest gnome', 'strejc', 'tetka', 'strejc2 tetka2', 'strejc3 tetka3')
file_of = {voice: cast.split()[0] for cast in CASTS for voice in cast.split()}
clips, missing = {cast.split()[0]: {} for cast in CASTS}, []
lines = json.loads((root / 'voice/lines.json').read_text())
for line in lines:
    f = root / 'voice/clips' / (line['key'] + '.mp3')
    if f.exists():
        clips.setdefault(file_of.get(line['v'], line['v']), {})[line['key']] = f.read_bytes()
    else:
        missing.append(line['key'])
clips = {name: made for name, made in clips.items() if made}
voices = {name: "(window.kseftVoices=window.kseftVoices||{})['" + name + "']="
          + json.dumps({key: base64.b64encode(mp3).decode() for key, mp3 in made.items()}, separators=(',', ':')) + ';\n'
          for name, made in clips.items()}
# the page knows how many bytes each clip has, which tells how long it is; it goes before the script that reads it
sizes = {name: {key: len(mp3) for key, mp3 in made.items()} for name, made in clips.items()}
script = '<script type="application/json" id="voices">' + json.dumps(sizes, separators=(',', ':')) + '</script>\n' + script
print('voices', len(lines) - len(missing), 'of', len(lines), 'missing', len(missing))

# the radio songs: a file each (radio/<id>.js), fetched when the song's turn comes
radio = json.loads((root / 'radio/songs.json').read_text())
songs, audio = [], {}
for song in radio['songs']:
    mp3 = root / 'radio/songs' / (song['id'] + '.mp3')
    report = root / 'radio/report' / (song['id'] + '.json')
    if not (mp3.exists() and report.exists()):
        continue
    made = json.loads(report.read_text())
    songs.append({'id': song['id'], 'station': song['station'], 'title': song['title'],
                  'duration': made['duration'], 'lines': made['lines']})
    audio[song['id']] = ("(window.kseftSongs=window.kseftSongs||{})['" + song['id'] + "']='"
                         + base64.b64encode(mp3.read_bytes()).decode() + "';\n")
listing = json.dumps(songs, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
script += '\n<script type="application/json" id="radio">' + listing + '</script>'
print('songs', len(songs), 'of', len(radio['songs']))

def write_recordings(home):
    for folder, files in (('radio', audio), ('voice', voices)):
        shutil.rmtree(home / folder, ignore_errors=True)
        (home / folder).mkdir(parents=True)
        for name, body in files.items():
            (home / folder / (name + '.js')).write_text(body)

write_recordings(root / 'dist')
(root / 'dist/kseft.html').write_text(html.replace('<!--HEAD-->\n', '').replace('<!--SCRIPT-->', script))

app = root / 'dist/app'
app.mkdir(parents=True, exist_ok=True)
write_recordings(app)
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
