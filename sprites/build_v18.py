#!/usr/bin/env python3
"""v18 enemy sheet derived from the existing pack (same palette family, same cell layout).

goldshade «Золотая тень» — the bat recoloured to gold.
«Трубач» (sniper) and «Щитоносец» (shield) have their own sheets since #122 (build_bugler_shield.py); this script no
longer touches them.

Writes PNGs and manifest entries straight into app/public/sprites.
"""

import colorsys
import json
from pathlib import Path

from build_sprites import Image

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / "app" / "public" / "sprites"


def recolor(img: Image, fn) -> Image:
    out = img.copy()
    px = out.pixels
    for i in range(0, len(px), 4):
        if px[i + 3] == 0:
            continue
        r, g, b = px[i] / 255, px[i + 1] / 255, px[i + 2] / 255
        h, s, v = colorsys.rgb_to_hsv(r, g, b)
        h, s, v = fn(h, s, v)
        r, g, b = colorsys.hsv_to_rgb(h % 1, max(0, min(1, s)), max(0, min(1, v)))
        px[i], px[i + 1], px[i + 2] = round(r * 255), round(g * 255), round(b * 255)
    return out


def gold_color(h, s, v):
    return 0.12 + (h - 0.75) * 0.05, min(1, s * 0.9 + 0.35), min(1, v * 1.35 + 0.08)


def main():
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text())

    bat = Image.load(OUT / "bat.png")
    recolor(bat, gold_color).save(OUT / "goldshade.png")
    manifest["goldshade"] = {**manifest["bat"], "file": "goldshade.png", "bodyRadius": 13, "fps": 12}

    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
