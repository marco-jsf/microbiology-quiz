"""App icons for the PWA (icons/*.png): a pixel-art brain on the app background.
Run from the repo root: python3 tools/make_icons.py"""
from PIL import Image, ImageDraw
# pixel brain, side view (frontal lobe left, cerebellum bottom right)
ART = """
..........oooooooooo..........
.......oooppplllllppooo.......
.....ooppplllllllllpppoo......
....oppplllddddlllppddppo.....
...oppllldpppppdllpdpppppo....
..opplllddpplllpdppdpllpppo...
..opplldpplllllppdpppllldppo..
.opppldpplllddppppdddpppdpppo.
.oppppdpplldppdddpppppdpppppo.
.opppppdpppdpppppdpppdpppdpppo
.oppddppdddpppdpppdppdpppdpppo
opppppdpppppppdppppddpppdppppo
oppllppddppdddpppppppdddpppppo
oplllpppppdpppddppdddpppppdppo
opppllddpppppppdddpppppddppppo
.opppppdddpppppppppddpppppppo.
.oopppppppddppdddppppdddppppo.
..oopppppppppppppddppppppooo..
...oooppppppppppppppooccccco..
......ooooooooppppooccbccbcco.
.............osssooccbccbccco.
.............osssoocbccbccbco.
.............osssooocccccccoo.
..............osso..ooooooo...
..............osso............
...............oo.............
"""
PAL = {
 'o': (92, 28, 62, 255),    # outline
 'p': (240, 128, 170, 255), # base pink
 'l': (255, 190, 214, 255), # highlight
 'd': (190, 76, 124, 255),  # sulci
 'c': (214, 98, 146, 255),  # cerebellum
 'b': (150, 52, 96, 255),   # cerebellum folds
 's': (200, 92, 136, 255),  # brainstem
}
rows = [r for r in ART.strip('\n').split('\n')]
w = max(len(r) for r in rows); h = len(rows)
spr = Image.new('RGBA', (w, h), (0,0,0,0))
for y, r in enumerate(rows):
    for x, ch in enumerate(r):
        if ch in PAL: spr.putpixel((x, y), PAL[ch])
def icon(size, pad_frac, radius_frac, bg=(15,20,25,255)):
    im = Image.new('RGBA', (size, size), (0,0,0,0))
    d = ImageDraw.Draw(im)
    if radius_frac is None:
        d.rectangle([0,0,size,size], fill=bg)
    else:
        d.rounded_rectangle([0,0,size-1,size-1], radius=int(size*radius_frac), fill=bg)
    avail = int(size*(1-2*pad_frac))
    scale = max(1, avail // max(w,h))
    s = spr.resize((w*scale, h*scale), Image.NEAREST)
    im.alpha_composite(s, ((size - w*scale)//2, (size - h*scale)//2 + scale//2))
    return im

if __name__ == '__main__':
    import os
    os.makedirs('icons', exist_ok=True)
    icon(192, .12, .22).save('icons/icon-192.png', optimize=True)
    icon(512, .12, .22).save('icons/icon-512.png', optimize=True)
    icon(512, .22, None).save('icons/maskable-512.png', optimize=True)      # Android crops to a circle/squircle
    icon(180, .12, None).convert('RGB').save('icons/apple-touch-icon.png', optimize=True)  # iOS rounds it itself
    icon(64, .04, .2).save('icons/favicon-64.png', optimize=True)
