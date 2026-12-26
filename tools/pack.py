"""dist/game.js + src/index.html -> one self-contained page (dist/kseft.html) and the installable app (dist/app/)"""
import hashlib, pathlib, shutil

root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'src/index.html').read_text()
js = (root / 'dist/game.js').read_text().replace('</script', '<\\/script').replace('<!--', '<\\!--')
script = '<script>\n' + js + '</script>'
assert html.count('<!--SCRIPT-->') == 1 and html.count('<!--HEAD-->') == 1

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
