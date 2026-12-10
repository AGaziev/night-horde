#!/usr/bin/env python3
"""Ogranka zones (#139, design only): semantic paint-zone masks for the shop items that already have sprites,
and the preview page pm/design/ogranka-zones.html.

The zone of each item is chosen by meaning (what part of the thing a player wants in another colour), then written down
as a rule over the cell: which source colours inside which rows/columns belong to the zone. The dark outline never
enters a mask. Run from the repository root:  python3 pm/design/ogranka/build_ogranka.py
"""
import base64
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "sprites"))
from build_sprites import Image  # noqa: E402

HERE = Path(__file__).resolve().parent
SRC = HERE / "src" / "shop139.png"  # sign ribbon of PR #382 (branch claude/issue-139-cosmetics-shop-57321c, 1feaa95)
CELL = 32
ORDER = ["coin:0", "coin:1", "coin:2", "sign:candle", "sign:key", "sign:owl", "sign:moon", "sign:mug",
         "sign:lantern", "sign:raven0", "sign:raven1"]
OUTLINE = {"151320"}


def hexes(*values):
    return set(values)


# Each zone: (x, y, hex) -> bool, coordinates inside the 32x32 cell. Outline pixels are dropped before the rule.
ITEMS = [
    {
        "id": "sign_candle", "name": "Знак «Свеча»", "rarity": "Копоть", "cells": ["sign:candle"],
        "zone": "воск свечи — столбик от фитиля до подсвечника",
        "why": "свеча — это воск: «медная» или «воронёная» свеча читается сразу; пламя и латунный подсвечник "
               "с ручкой остаются родными, чтобы знак не путался с огарком-валютой",
        "rule": lambda x, y, c: 7 <= y <= 21 and c in hexes("e8dcc0", "a8977a"),
    },
    {
        "id": "sign_key", "name": "Знак «Ключ»", "rarity": "Копоть", "cells": ["sign:key"],
        "zone": "ушко ключа (кольцо-головка)",
        "why": "ушко — то, за что держат и что гравируют; стержень и бородка остаются латунными, по ним ключ "
               "узнаётся на 16 px",
        "rule": lambda x, y, c: (y <= 13 and x <= 12) or (y == 14 and x <= 10),
    },
    {
        "id": "sign_owl", "name": "Знак «Сова»", "rarity": "Свеча", "cells": ["sign:owl"],
        "zone": "оперение груди и крыльев (ниже лицевого диска)",
        "why": "сова узнаётся по лицевому диску и глазам — они остаются костяными; огранка даёт породу птицы: "
               "медная, лунная, воронёная сова",
        "rule": lambda x, y, c: y >= 18 and c in hexes("8d92ad", "3a3d52", "5b5f78"),
    },
    {
        "id": "sign_moon", "name": "Знак «Месяц»", "rarity": "Свеча", "cells": ["sign:moon"],
        "zone": "светлая сторона серпа (свет месяца)",
        "why": "цвет месяца — его суть (медный, лунный, рассветный месяц); теневая кромка серпа и звёздочка-крест "
               "остаются костяными и держат форму. Спорная зона: ≈ 3/4 тела, потому что у знака нет второй "
               "смысловой части — меньше уже не читается на 16 px",
        "rule": lambda x, y, c: c == "e8dcc0" and not (21 <= x <= 27 and 13 <= y <= 19),
    },
    {
        "id": "sign_mug", "name": "Знак «Кружка»", "rarity": "Свеча", "cells": ["sign:mug"],
        "zone": "глазурь кружки — светлые полосы корпуса и венчик",
        "why": "кружка своя у каждого в офисе — отличается глазурью; тёмные обручи, ручка и пар остаются, "
               "форма кружки не меняется",
        "rule": lambda x, y, c: 12 <= y <= 25 and x <= 19 and c in hexes("b28c6b", "82583f"),
    },
    {
        "id": "sign_lantern", "name": "Знак «Фонарь-череп»", "rarity": "Свеча", "cells": ["sign:lantern"],
        "zone": "купол черепа над глазницами — «крышка» фонаря под дужкой",
        "why": "череп-фонарь узнаётся по глазницам с огнём и зубам — они остаются костяными и тёплыми; купол под "
               "дужкой читается как крышка фонаря, и медная или воронёная крышка меняет вещь, не перекрашивая её "
               "целиком. Весь череп в зоне давал ≈ 75 % тела — «перекрашен целиком»",
        "rule": lambda x, y, c: 11 <= y <= 16 and c in hexes("e8dcc0", "a8977a"),
    },
    {
        "id": "sign_raven", "name": "Знак «Ворон» (2 кадра)", "rarity": "Звезда", "cells": ["sign:raven0", "sign:raven1"],
        "zone": "крыло — сложенное в кадре 1 и поднятое в кадре 2",
        "why": "у ворона взмах крыла — вся анимация, огранка подсвечивает именно его; голова с глазом-искрой, "
               "клюв, хвост и лапы остаются чёрно-серыми, ворон не перестаёт быть вороном",
        "rule": None,  # per frame below
    },
]


def raven_rule(frame):
    if frame == 0:
        # folded wing: the lighter feather block on the back
        return lambda x, y, c: 12 <= y <= 19 and 10 <= x <= 21 and not (x >= 20 and y <= 13)
    # raised wing: everything above the body line and left of the head
    return lambda x, y, c: (y <= 10 and x <= 18) or (11 <= y <= 15 and x <= 14)


def cell(sheet, key):
    i = ORDER.index(key)
    out = Image.blank(CELL, CELL)
    for y in range(CELL):
        for x in range(CELL):
            out.set_pixel(x, y, sheet.pixel(i * CELL + x, y))
    return out


def hx(rgb):
    return "%02x%02x%02x" % rgb[:3]


def png_b64(img):
    tmp = HERE / ".tmp.png"
    img.save(tmp)
    data = base64.b64encode(tmp.read_bytes()).decode()
    tmp.unlink()
    return "data:image/png;base64," + data


def main():
    sheet = Image.load(SRC)
    report = []
    for item in ITEMS:
        frames = item["cells"]
        strip = Image.blank(CELL * len(frames), CELL)
        mask = Image.blank(CELL * len(frames), CELL)
        zone_px = body_px = 0
        for f, key in enumerate(frames):
            src = cell(sheet, key)
            rule = item["rule"] or raven_rule(f)
            for y in range(CELL):
                for x in range(CELL):
                    p = src.pixel(x, y)
                    strip.set_pixel(f * CELL + x, y, p)
                    if not p[3]:
                        continue
                    if hx(p) in OUTLINE:
                        continue
                    body_px += 1
                    if rule(x, y, hx(p)):
                        zone_px += 1
                        mask.set_pixel(f * CELL + x, y, (255, 255, 255, 255))
        mask.save(HERE / "masks" / f"{item['id']}_mask.png")
        report.append({
            "id": item["id"], "name": item["name"], "rarity": item["rarity"], "zone": item["zone"],
            "why": item["why"], "frames": len(frames), "cell": CELL,
            "share": round(zone_px / body_px, 2), "zonePx": zone_px,
            "sprite": png_b64(strip), "mask": png_b64(mask),
            "maskFile": f"ogranka/masks/{item['id']}_mask.png",
        })
    (HERE / "zones.json").write_text(json.dumps(
        [{k: v for k, v in r.items() if k not in ("sprite", "mask")} for r in report], ensure_ascii=False, indent=1) + "\n")
    page = (HERE / "preview.template.html").read_text()
    page = page.replace("/*DATA*/[]", json.dumps(report, ensure_ascii=False))
    (HERE.parent / "ogranka-zones.html").write_text(page)
    for r in report:
        print(f"{r['id']:14} zone {r['zonePx']:4} px  share {r['share']:.2f}")


if __name__ == "__main__":
    main()
