"""Draws the extension icon (two light chevrons forming a diamond on a blue disc) into public/icons/
and the store artwork into store/.

Usage: py scripts/make-icons.py   (needs Pillow)
Draws at 1024 px and scales down, so every size stays sharp.
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

BLUE = (18, 90, 153)
SAND = (210, 195, 178)
SIZES = [16, 32, 48, 96, 128]
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'icons'


def draw(size: int = 1024) -> Image.Image:
    s = size / 1024
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(img).ellipse([0, 0, size - 1, size - 1], fill=BLUE)
    c, r, width, gap = 512 * s, 222 * s, 88 * s, 18 * s
    for side in (-1, 1):
        # One chevron along the diamond's left or right half, clipped at the vertical centre line.
        layer = Image.new('L', (size, size), 0)
        # Run each arm a little past the top and bottom points so the clip cuts it cleanly.
        ImageDraw.Draw(layer).line(
            [(c - side * width, c - r - width), (c + side * r, c), (c - side * width, c + r + width)],
            fill=255, width=round(width), joint='curve')
        clip = Image.new('L', (size, size), 0)
        x0, x1 = (c + gap / 2, size) if side == 1 else (0, c - gap / 2)
        ImageDraw.Draw(clip).rectangle([x0, 0, x1, size], fill=255)
        img.paste(SAND, mask=ImageChops.multiply(layer, clip))
    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (ROOT / 'store').mkdir(exist_ok=True)
    big = draw()
    for n in SIZES:
        big.resize((n, n), Image.LANCZOS).save(OUT / f'icon-{n}.png')
    # The 128 px icon is also the Chrome store tile: 96 px of artwork with 16 px of space around it.
    padded = Image.new('RGBA', (128, 128), (0, 0, 0, 0))
    padded.paste(big.resize((96, 96), Image.LANCZOS), (16, 16))
    padded.save(OUT / 'icon-128.png')
    # Edge Add-ons wants a 300 px logo.
    big.resize((300, 300), Image.LANCZOS).save(ROOT / 'store' / 'icon-300.png')
    print('icons written to', OUT)


if __name__ == '__main__':
    main()
