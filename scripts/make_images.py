"""Generate app icons and the link-preview image (run locally; Pillow is a dev-only dependency)."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

PUB = Path(__file__).resolve().parent.parent / "public"
BG, PURPLE, PINK, CYAN = (7, 6, 11), (124, 58, 237), (255, 43, 214), (0, 240, 255)


def ring_icon(size):
    img = Image.new("RGB", (size, size), BG)
    glow = Image.new("RGB", (size, size), BG)
    d = ImageDraw.Draw(glow)
    r = size * 0.34
    c = size / 2
    d.ellipse([c - r, c - r, c + r, c + r], outline=PURPLE, width=int(size * 0.11))
    img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(size * 0.04)), 0.9)
    d = ImageDraw.Draw(img)
    for i, col in enumerate([PURPLE, PINK]):
        d.arc([c - r, c - r, c + r, c + r], start=-90 + i * 180, end=90 + i * 180, fill=col, width=int(size * 0.1))
    k = size * 0.11
    d.ellipse([c - k, c - k, c + k, c + k], fill=CYAN)
    return img


def font(size):
    for path in ["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/Library/Fonts/Arial Bold.ttf",
                 "/System/Library/Fonts/Helvetica.ttc"]:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def og():
    w, h = 1200, 630
    img = Image.new("RGB", (w, h), BG)
    orbs = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(orbs)
    d.ellipse([-150, -200, 550, 400], fill=PURPLE)
    d.ellipse([800, 250, 1350, 800], fill=(160, 30, 140))
    img = Image.blend(img, orbs.filter(ImageFilter.GaussianBlur(120)), 0.8)
    img.paste(ring_icon(220), (90, 205))
    d = ImageDraw.Draw(img)
    x = 360
    for text, col in [("AQI", (246, 243, 255)), ("fy", PINK), ("Me", CYAN)]:
        d.text((x, 210), text, font=font(120), fill=col)
        x += d.textlength(text, font=font(120))
    d.text((362, 360), "Live, verified air quality for your place", font=font(40), fill=(200, 190, 230))
    img.save(PUB / "og.png", optimize=True)


if __name__ == "__main__":
    (PUB / "icons").mkdir(parents=True, exist_ok=True)
    for s in (192, 512):
        ring_icon(s).save(PUB / "icons" / f"icon-{s}.png", optimize=True)
    og()
    print("ok")
