#!/usr/bin/env python3
"""Creates every image the Android app needs, straight into android/app/src/main/res.

Inputs  : adhkar-icon-512.png (launcher icon) and index.html (notification pictures are inside it).
Outputs : launcher icons (normal + adaptive), small status-bar icon, two large notification pictures.
Needs   : Pillow only (python -m pip install pillow). Safe to run many times.
"""
import base64
import io
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent
RES = ROOT / "android" / "app" / "src" / "main" / "res"
ICON = ROOT / "adhkar-icon-512.png"
HTML = ROOT / "index.html"

DENSITIES = {  # name: (legacy launcher px, adaptive layer px, status-bar icon px)
    "mdpi": (48, 108, 24),
    "hdpi": (72, 162, 36),
    "xhdpi": (96, 216, 48),
    "xxhdpi": (144, 324, 72),
    "xxxhdpi": (192, 432, 96),
}
SAFE = 0.60  # the drawing takes 60% of the adaptive layer (the safe zone is about 61%)


def fail(msg):
    print("x " + msg)
    sys.exit(1)


def ok(msg):
    print("v " + msg)


def load_icon():
    im = Image.open(ICON).convert("RGBA")
    base = Image.new("RGBA", im.size, (0, 0, 0, 255))
    base.alpha_composite(im)
    return base.convert("RGB")


def drawing_box(img):
    """Square box around the drawing (ignores a thin border and isolated dots)."""
    w, h = img.size
    mask = img.convert("L").point(lambda v: 255 if v > 20 else 0)
    ImageDraw.Draw(mask).rectangle((0, 0, w - 1, h - 1), outline=0, width=6)  # stray edge pixels
    mask = mask.filter(ImageFilter.MinFilter(3))  # removes isolated dots
    box = mask.getbbox()
    if not box:
        fail("could not find the drawing inside adhkar-icon-512.png")
    l, t, r, b = box
    side = max(r - l, b - t)
    cx, cy = (l + r) / 2, (t + b) / 2
    half = side / 2 + 4
    return (round(cx - half), round(cy - half), round(cx + half), round(cy + half))


def png(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "PNG", optimize=True)


def clear(pattern_dir, names):
    for d in RES.glob(pattern_dir):
        for n in names:
            for f in d.glob(n + ".*"):
                f.unlink()


def circle(img):
    s = img.size[0]
    big = Image.new("L", (s * 4, s * 4), 0)
    ImageDraw.Draw(big).ellipse((0, 0, s * 4 - 1, s * 4 - 1), fill=255)
    mask = big.resize((s, s), Image.LANCZOS)
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out


def main():
    if not (RES.is_dir()):
        fail("android project not found - run 'npx cap add android' first")
    if not ICON.is_file():
        fail("adhkar-icon-512.png is missing")
    if not HTML.is_file():
        fail("index.html is missing")

    icon = load_icon()
    box = drawing_box(icon)
    drawing = icon.crop(box)

    # remove old launcher pictures so no duplicate resources can appear
    clear("mipmap-*", ["ic_launcher", "ic_launcher_round", "ic_launcher_foreground", "adhkar_fg"])

    for dens, (legacy, layer, status) in DENSITIES.items():
        # 1) legacy launcher icons (Android 7 and older, and some launchers)
        sq = icon.resize((legacy, legacy), Image.LANCZOS).convert("RGBA")
        png(sq, RES / f"mipmap-{dens}" / "ic_launcher.png")
        png(circle(sq), RES / f"mipmap-{dens}" / "ic_launcher_round.png")

        # 2) adaptive icon foreground: black layer, drawing inside the safe zone
        canvas = Image.new("RGBA", (layer, layer), (0, 0, 0, 255))
        size = round(layer * SAFE)
        d = drawing.resize((size, size), Image.LANCZOS).convert("RGBA")
        canvas.alpha_composite(d, ((layer - size) // 2, (layer - size) // 2))
        png(canvas, RES / f"mipmap-{dens}" / "adhkar_fg.png")

        # 3) small status-bar icon: white shape on transparent
        gray = drawing.convert("L").point(lambda v: 0 if v < 45 else (255 if v > 110 else int((v - 45) * 255 / 65)))
        gray = gray.filter(ImageFilter.MaxFilter(9))  # thicker thin rays so they survive shrinking
        alpha = gray.resize((status, status), Image.LANCZOS)
        white = Image.new("RGBA", (status, status), (255, 255, 255, 0))
        white.putalpha(alpha)
        png(white, RES / f"drawable-{dens}" / "ic_stat_adhkar.png")

    # adaptive icon definitions + background colour (own names, so nothing can clash)
    any26 = RES / "mipmap-anydpi-v26"
    any26.mkdir(parents=True, exist_ok=True)
    xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/adhkar_icon_bg"/>\n'
        '    <foreground android:drawable="@mipmap/adhkar_fg"/>\n'
        "</adaptive-icon>\n"
    )
    (any26 / "ic_launcher.xml").write_text(xml, encoding="utf-8")
    (any26 / "ic_launcher_round.xml").write_text(xml, encoding="utf-8")
    values = RES / "values"
    values.mkdir(parents=True, exist_ok=True)
    (values / "adhkar_icon_bg.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="adhkar_icon_bg">#000000</color>\n</resources>\n',
        encoding="utf-8",
    )
    ok("launcher icons (normal, round, adaptive) written for 5 densities")
    ok("status-bar icon ic_stat_adhkar written for 5 densities")

    # 4) large notification pictures live inside index.html
    html = HTML.read_text(encoding="utf-8")
    m = re.search(r"const IC=\{m:'data:image/[a-z]+;base64,([A-Za-z0-9+/=]+)',e:'data:image/[a-z]+;base64,([A-Za-z0-9+/=]+)'\}", html)
    if not m:
        fail("could not find the notification pictures (IC) inside index.html")
    nodpi = RES / "drawable-nodpi"
    for name, data in (("notif_morning", m.group(1)), ("notif_evening", m.group(2))):
        pic = Image.open(io.BytesIO(base64.b64decode(data))).convert("RGBA")
        if min(pic.size) < 64:
            fail(f"{name} picture looks wrong: {pic.size}")
        for old in nodpi.glob(name + ".*"):
            old.unlink()
        png(pic, nodpi / f"{name}.png")
    ok("notification pictures notif_morning / notif_evening written")


if __name__ == "__main__":
    main()
