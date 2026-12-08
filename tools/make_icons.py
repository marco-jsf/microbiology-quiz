"""App icons for the PWA (icons/*.png): Tori with a mortarboard, drawn in tools/tori-icon.svg.
Needs Pillow and Google Chrome (renders the SVG; set CHROME if it lives elsewhere).
Run from the repo root: python3 tools/make_icons.py"""
import os
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

SVG = Path(__file__).with_name('tori-icon.svg')
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
SIZE = 1024
VIEW = 'viewBox="31 -13 178 178"'
# Android crops "maskable" icons to a circle: show more around Tori there
SAFE_VIEW = 'viewBox="9 -35 222 222"'


def render(svg):
    """The SVG text as a square SIZE×SIZE picture."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        (tmp / 'icon.svg').write_text(svg)
        (tmp / 'page.html').write_text(
            f'<body style="margin:0"><img src="icon.svg" width="{SIZE}" height="{SIZE}" style="display:block">')
        # the window is taller than the icon: headless Chrome's viewport can be shorter than its window
        subprocess.run([CHROME, '--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1',
                        '--no-first-run', f'--user-data-dir={tmp / "profile"}',
                        f'--window-size={SIZE},{SIZE + 200}', f'--screenshot={tmp / "shot.png"}',
                        (tmp / 'page.html').as_uri()], check=True, capture_output=True, timeout=90)
        return Image.open(tmp / 'shot.png').convert('RGB').crop((0, 0, SIZE, SIZE))


def square(im, size):
    return im.resize((size, size), Image.LANCZOS)


def rounded(im, size, radius_frac):
    big = size * 4
    mask = Image.new('L', (big, big), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, big - 1, big - 1], radius=int(big * radius_frac), fill=255)
    out = square(im, size).convert('RGBA')
    out.putalpha(mask.resize((size, size), Image.LANCZOS))
    return out


def main():
    svg = SVG.read_text()
    assert VIEW in svg, 'tori-icon.svg no longer has the expected viewBox'
    full = render(svg)
    safe = render(svg.replace(VIEW, SAFE_VIEW))
    os.makedirs('icons', exist_ok=True)
    rounded(full, 192, .22).save('icons/icon-192.png', optimize=True)
    rounded(full, 512, .22).save('icons/icon-512.png', optimize=True)
    square(safe, 512).save('icons/maskable-512.png', optimize=True)
    square(full, 180).save('icons/apple-touch-icon.png', optimize=True)    # iOS rounds it itself
    rounded(full, 64, .2).save('icons/favicon-64.png', optimize=True)


if __name__ == '__main__':
    main()
