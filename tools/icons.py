"""app icons: a small red car with uncle Lojza strapped to the roof"""
import pathlib
from PIL import Image, ImageDraw, ImageFont

root = pathlib.Path(__file__).resolve().parent.parent
FONT = '/usr/share/fonts/truetype/google-fonts/ofl/montserrat/Montserrat-Italic[wght].ttf'
S = 1536  # draw large, scale down for smooth edges

def car():
    im = Image.new('RGBA', (900, 620), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for x in (150, 610):
        for y in (50, 470):
            d.rounded_rectangle((x, y, x + 140, y + 100), 34, fill=(18, 16, 22))
    d.rounded_rectangle((60, 90, 840, 530), 150, fill=(226, 52, 42), outline=(12, 10, 14), width=18)
    d.rounded_rectangle((250, 140, 660, 480), 80, fill=(178, 32, 28))
    d.polygon([(600, 150), (700, 130), (700, 490), (600, 470)], fill=(120, 190, 230))
    d.polygon([(250, 165), (185, 145), (185, 475), (250, 455)], fill=(120, 190, 230))
    for y in (135, 405):
        d.rounded_rectangle((784, y, 832, y + 80), 20, fill=(255, 240, 180))
    # the coffin and its two cheap straps
    d.polygon([(190, 260), (330, 200), (720, 250), (720, 370), (330, 420), (190, 360)], fill=(120, 74, 40), outline=(20, 12, 8))
    d.line([(190, 260), (330, 200), (720, 250), (720, 370), (330, 420), (190, 360), (190, 260)], fill=(34, 20, 12), width=16, joint='curve')
    d.rectangle((460, 270, 496, 350), fill=(250, 214, 90))
    d.rectangle((436, 292, 560, 326), fill=(250, 214, 90))
    for x in (300, 610):
        d.line([(x, 120), (x + 10, 500)], fill=(255, 140, 20), width=30)
    return im

def icon(scale=1.0):
    im = Image.new('RGB', (S, S), (30, 24, 44))
    d = ImageDraw.Draw(im)
    for i in range(60, 0, -1):
        r = S * 0.75 * i / 60
        t = i / 60
        col = (int(84 - 56 * t), int(62 - 40 * t), int(104 - 64 * t))
        d.ellipse((S / 2 - r, S * 0.42 - r, S / 2 + r, S * 0.42 + r), fill=col)
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.polygon([(-200, S * 0.66), (S + 200, S * 0.14), (S + 200, S * 0.5), (-200, S * 1.02)], fill=(58, 60, 70, 255))
    for k in range(-1, 9):
        x = k * S * 0.17
        y = S * 0.82 - (x / S) * S * 0.44
        ld.line([(x, y), (x + S * 0.09, y - S * 0.038)], fill=(255, 236, 160, 255), width=26)
    c = car().resize((int(900 * 1.18), int(620 * 1.18)), Image.LANCZOS).rotate(17, expand=True, resample=Image.BICUBIC)
    layer.alpha_composite(c, (int(S / 2 - c.width / 2), int(S * 0.38 - c.height / 2)))
    font = ImageFont.truetype(FONT, int(S * 0.215))
    font.set_variation_by_axes([900])
    text = 'KŠEFT'
    box = ld.textbbox((0, 0), text, font=font)
    x, y = (S - (box[2] - box[0])) / 2 - box[0], S * 0.705 - box[1]
    for off, col in ((30, (0, 0, 0)), (17, (230, 61, 46))):
        ld.text((x + off, y + off), text, font=font, fill=col, stroke_width=8, stroke_fill=col)
    ld.text((x, y), text, font=font, fill=(255, 210, 58), stroke_width=9, stroke_fill=(0, 0, 0))
    if scale != 1.0:
        n = int(S * scale)
        small = layer.resize((n, n), Image.LANCZOS)
        layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        layer.alpha_composite(small, ((S - n) // 2, (S - n) // 2))
    im.paste(layer, (0, 0), layer)
    return im

web = root / 'web'
full = icon()
full.resize((512, 512), Image.LANCZOS).save(web / 'icon-512.png')
full.resize((192, 192), Image.LANCZOS).save(web / 'icon-192.png')
icon(0.8).resize((512, 512), Image.LANCZOS).save(web / 'icon-maskable-512.png')
