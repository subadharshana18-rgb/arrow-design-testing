"""Make Dual Dart icons use a white background (keeps orange arrow + dark path)."""
from PIL import Image
import os

assets = os.path.join(os.path.dirname(__file__), '..', 'assets')

# Circle fill in the brand mark (not pure black).
FILL = (17, 17, 34)


def whiten(src_path, dst_path):
    im = Image.open(src_path).convert('RGBA')
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if (r, g, b) == (0, 0, 0) or (r, g, b) == FILL or (r <= 5 and g <= 5 and b <= 5):
                px[x, y] = (255, 255, 255, 255)
            elif r <= 20 and g <= 20 and 30 <= b <= 40:
                px[x, y] = (255, 255, 255, 255)
    im.save(dst_path, 'PNG')
    print('whitened', dst_path)


def to_transparent_fg(white_icon_path, dst_path):
    im = Image.open(white_icon_path).convert('RGBA')
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if r >= 248 and g >= 248 and b >= 248:
                px[x, y] = (0, 0, 0, 0)
    im.save(dst_path, 'PNG')
    print('foreground', dst_path)


def main():
    icon = os.path.join(assets, 'icon.png')
    fav = os.path.join(assets, 'favicon.png')
    whiten(icon, icon)
    Image.open(icon).save(fav)
    to_transparent_fg(icon, os.path.join(assets, 'android-icon-foreground.png'))
    to_transparent_fg(icon, os.path.join(assets, 'android-icon-monochrome.png'))
    Image.new('RGBA', (1024, 1024), (255, 255, 255, 255)).save(
        os.path.join(assets, 'android-icon-background.png'), 'PNG'
    )
    print('background white')


if __name__ == '__main__':
    main()
