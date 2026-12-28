#!/usr/bin/env python3
"""Ogranka (#139, #426): palette variants of the shop items, painted only inside the semantic zone mask of each item.

Inputs
  * the 7 signs of PR #382 (`ogranka/shop139.png`): their zones are rules over the cell, written below in words and as
    a condition (design: pm/design/ogranka-zones.md); this script draws their masks;
  * the 16 items Codex drew together with their masks (`out/ogranka/<id>.png`, `<id>_mask.png`, `items426.json`,
    brief BRIEF-ogranka426.md): the zone is painted in the neutral wax template of 4 steps.

Outputs
  * `out/ogranka/<id>.png` + `<id>_mask.png` for the 7 signs (the 16 items are already there);
  * `../app/public/sprites/ogranka/<id>.png` — one sheet per item: frames across, one row per look (native first, then
    every ogranka this item gets; Рассветная takes two rows, the shimmer frames) and `ogranka.json` describing them;
  * `../pm/design/ogranka-preview.html` — every item in every ogranka, large, in the lobby row and in battle size.

An ogranka whose colours coincide with the item's native look is not issued to that item (#426: the native look is the
sixth «ogranka»). The game itself does not draw anything: a look is a ready sheet row.
Run from the repository root:  python3 sprites/build_ogranka.py
"""
import base64
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from build_sprites import Image  # noqa: E402

SIGNS_SRC = HERE / "ogranka" / "shop139.png"  # sign ribbon of PR #382 (branch claude/issue-139-cosmetics-shop-57321c)
OUT = HERE / "out" / "ogranka"
GAME = ROOT / "app" / "public" / "sprites" / "ogranka"
PREVIEW_TEMPLATE = HERE / "ogranka" / "preview.template.html"
PREVIEW = ROOT / "pm" / "design" / "ogranka-preview.html"

CELL = 32
SIGN_ORDER = ["coin:0", "coin:1", "coin:2", "sign:candle", "sign:key", "sign:owl", "sign:moon", "sign:mug",
              "sign:lantern", "sign:raven0", "sign:raven1"]
OUTLINE = {"151320"}
WAX = ["4a4640", "7d776c", "b3ac9e", "e3ddd0"]  # neutral template of the Codex items: shadow, mid, light, highlight

# 4 tones each: shadow, mid, light, highlight. No player colours, no red, no bright gold (shop-longevity.md §7).
# Воронёная: its shadow is #2a3040, not #1e232e — the darker one melted into the outline #151320 (#426).
PALETTES = [
    {"id": "ashen", "name": "Пепельная", "tones": ["474c5c", "6c7386", "9aa1b3", "c9cdd8"]},
    {"id": "copper", "name": "Медная", "tones": ["5a3524", "8c5533", "bd7d4b", "e2ab78"]},
    {"id": "lunar", "name": "Лунная", "tones": ["5d6370", "9ba1ae", "d3d7de", "f5f3ec"]},
    {"id": "blued", "name": "Воронёная", "tones": ["2a3040", "323949", "4b5467", "a7b6cc"]},
    {"id": "dawn", "name": "Рассветная", "tones": ["6d4a3b", "ad774d", "dca76a", "f6dcae"], "shimmer": True},
]
PAL = {p["id"]: p for p in PALETTES}
# Mean CIE76 ΔE between the native zone and the ogranka below which the two read as the same thing on 16 px. Set by eye
# on the preview (#426): 14.4 (Воронёный ворон), 14.8 (Рассветный ключ), 12.4 (Медная кружка) look like the native one;
# 16.2 (Медный ключ) and 17.2 (Пепельная over the wax template) read as another colour.
SAME_DE = 15.5

RARITY = {"kopot": "Копоть", "svecha": "Свеча", "plamya": "Пламя", "zvezda": "Звезда"}


def hexes(*values):
    return set(values)


def moon_rule(x, y, c, at):
    """Body of the crescent inside its 1 px bone rim: the rim and the shaded inner edge stay bone and keep the shape."""
    if c != "e8dcc0" or (21 <= x <= 27 and 13 <= y <= 19):  # the star stays native
        return False
    return all(at(x + dx, y + dy) not in (None, "151320") for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))


def raven_rule(frame):
    if frame == 0:  # folded wing: the lighter feather block on the back
        return lambda x, y, c, at: 12 <= y <= 19 and 10 <= x <= 21 and not (x >= 20 and y <= 13)
    # raised wing: everything above the body line and left of the head
    return lambda x, y, c, at: (y <= 10 and x <= 18) or (11 <= y <= 15 and x <= 14)


# The 7 signs that already have art. Rule: (x, y, hex, at) -> bool inside the 32×32 cell; outline is dropped before it.
SIGNS = [
    {"id": "sign_candle", "name": "Свеча", "rarity": "kopot", "cells": ["sign:candle"],
     "zone": "воск свечи — столбик от фитиля до подсвечника",
     "why": "свеча — это воск; пламя и латунный подсвечник с ручкой родные, знак не путается с огарком-валютой",
     "rule": lambda x, y, c, at: 7 <= y <= 21 and c in hexes("e8dcc0", "a8977a")},
    {"id": "sign_key", "name": "Ключ", "rarity": "kopot", "cells": ["sign:key"],
     "zone": "ушко ключа (кольцо-головка)",
     "why": "ушко держат и гравируют; стержень и бородка латунные, по ним ключ узнаётся на 16 px",
     "rule": lambda x, y, c, at: (y <= 13 and x <= 12) or (y == 14 and x <= 10)},
    {"id": "sign_owl", "name": "Сова", "rarity": "svecha", "cells": ["sign:owl"],
     "zone": "оперение груди и крыльев ниже лицевого диска",
     "why": "сову узнают по лицевому диску и глазам, они костяные; огранка даёт породу птицы",
     "rule": lambda x, y, c, at: y >= 18 and c in hexes("8d92ad", "3a3d52", "5b5f78")},
    {"id": "sign_moon", "name": "Месяц", "rarity": "svecha", "cells": ["sign:moon"],
     "zone": "тело серпа внутри светлого ободка",
     "why": "цвет месяца — его суть; ободок света в 1 px, теневая кромка и звёздочка родные и держат форму серпа. "
            "Прежняя зона (вся светлая сторона) давала 74 % тела — «перекрашен целиком»",
     "rule": moon_rule},
    {"id": "sign_mug", "name": "Кружка", "rarity": "svecha", "cells": ["sign:mug"],
     "zone": "глазурь: светлые полосы корпуса и венчик",
     "why": "кружки в офисе различают по глазури; тёмные обручи, ручка и пар родные",
     "rule": lambda x, y, c, at: 12 <= y <= 25 and x <= 19 and c in hexes("b28c6b", "82583f")},
    {"id": "sign_lantern", "name": "Фонарь-череп", "rarity": "svecha", "cells": ["sign:lantern"],
     "zone": "купол черепа над глазницами — «крышка» фонаря под дужкой",
     "why": "череп-фонарь узнаётся по глазницам с огнём и зубам, они родные; купол читается как крышка фонаря",
     "rule": lambda x, y, c, at: 11 <= y <= 16 and c in hexes("e8dcc0", "a8977a")},
    {"id": "sign_raven", "name": "Ворон", "rarity": "zvezda", "cells": ["sign:raven0", "sign:raven1"], "fps": 2,
     "zone": "крыло — сложенное в кадре 1 и поднятое в кадре 2",
     "why": "взмах крыла — вся анимация знака; голова с глазом-искрой, клюв, хвост и лапы родные",
     "rule": None},
]

# The 16 Codex items: names, rarity and the zone in words (the zone itself is the Codex mask).
CODEX = {
    "sign_clip": ("Скрепка-оберег", "kopot", "бусина и узелок нити на скрепке"),
    "sign_inkwell": ("Чернильница", "kopot", "опахало пера"),
    "sign_horseshoe": ("Подкова-гвоздь", "kopot", "подкова без гвоздя"),
    "sign_hourglass": ("Песочные часики", "kopot", "песок в колбах"),
    "plate_parchment": ("Пергамент", "kopot", "кант и уголки"),
    "plate_iron": ("Кованое железо", "svecha", "заклёпки и кант"),
    "plate_stars": ("Звёздная ночь", "svecha", "звёзды и кант"),
    "plate_table": ("Стол при свече", "svecha", "воск свечи в углу и кайма скатерти"),
    "plate_board": ("Доска объявлений", "svecha", "приколотые записки"),
    "plate_dawn": ("Рассветная", "zvezda", "полоса восхода"),
    "skin_knife_feather": ("Ножи-перья", "plamya", "опахало пера"),
    "skin_knife_office": ("Канцелярские ножи", "plamya", "корпус-скоба"),
    "skin_bolt_candle": ("Свечные искры", "plamya", "капля воска"),
    "skin_sickle_moon": ("Серп-полумесяц", "plamya", "тело клинка без кромки"),
    "skin_spear_quill": ("Копьё-перо", "plamya", "опахало пера"),
    "skin_orbit_mug": ("Хоровод кружек", "plamya", "глазурь кружки"),
}
# Legendary plate: its native look is the dawn band itself, so the template is shown in Рассветная (and that ogranka
# is the native one, not issued again).
NATIVE_PALETTE = {"plate_dawn": "dawn"}


def hx(rgb):
    return "%02x%02x%02x" % tuple(rgb[:3])


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def lab(h):
    def lin(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(v) for v in rgb(h))
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    f = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116  # noqa: E731
    fx, fy, fz = f(x), f(y), f(z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def delta_e(a, b):
    return math.dist(lab(a), lab(b))


def lum(h):
    r, g, b = rgb(h)
    return 0.299 * r + 0.587 * g + 0.114 * b


def png_b64(img):
    tmp = OUT / ".tmp.png"
    img.save(tmp)
    data = base64.b64encode(tmp.read_bytes()).decode()
    tmp.unlink()
    return "data:image/png;base64," + data


def sign_items():
    """Cut the 7 signs from the PR #382 ribbon and draw their masks by rule."""
    sheet = Image.load(SIGNS_SRC)
    items = []
    for s in SIGNS:
        frames = len(s["cells"])
        strip = Image.blank(CELL * frames, CELL)
        mask = Image.blank(CELL * frames, CELL)
        for f, key in enumerate(s["cells"]):
            ox = SIGN_ORDER.index(key) * CELL

            def at(x, y, ox=ox):
                if not (0 <= x < CELL and 0 <= y < CELL):
                    return None
                p = sheet.pixel(ox + x, y)
                return hx(p) if p[3] else None

            rule = s["rule"] or raven_rule(f)
            for y in range(CELL):
                for x in range(CELL):
                    p = sheet.pixel(ox + x, y)
                    strip.set_pixel(f * CELL + x, y, p)
                    c = at(x, y)
                    if c and c not in OUTLINE and rule(x, y, c, at):
                        mask.set_pixel(f * CELL + x, y, (255, 255, 255, 255))
        strip.save(OUT / f"{s['id']}.png")
        mask.save(OUT / f"{s['id']}_mask.png")
        items.append({"id": s["id"], "name": s["name"], "rarity": s["rarity"], "kind": "sign", "zone": s["zone"],
                      "why": s["why"], "cell": [CELL, CELL], "frames": frames, "fps": s.get("fps", 0),
                      "strip": strip, "mask": mask, "template": False})
    return items


def codex_items():
    src = OUT / "items426.json"
    if not src.exists():
        sys.exit(f"{src} is missing: the Codex items (BRIEF-ogranka426.md) are not built yet")
    meta = json.loads(src.read_text())
    items = []
    for iid, (name, rarity, zone) in CODEX.items():
        m = meta[iid]
        it = {"id": iid, "name": name, "rarity": rarity, "kind": m["kind"], "zone": zone, "why": "",
              "cell": m["cell"], "frames": m["frames"], "fps": m.get("fps", 0),
              "strip": Image.load(OUT / m["file"]), "mask": Image.load(OUT / m["mask"]), "template": True}
        for k in ("slice", "base"):
            if k in m:
                it[k] = m[k]
        items.append(it)
    return items


def check(it):
    """Mask matches the strip pixel for pixel: same size, never on the outline or outside the silhouette, 25–60 %."""
    strip, mask = it["strip"], it["mask"]
    assert (strip.width, strip.height) == (mask.width, mask.height), f"{it['id']}: mask size differs"
    cw, ch = it["cell"]
    assert strip.width == cw * it["frames"] and strip.height == ch, f"{it['id']}: strip is not {it['frames']} cells"
    zone = body = 0
    for y in range(strip.height):
        for x in range(strip.width):
            p, m = strip.pixel(x, y), mask.pixel(x, y)
            assert p[3] in (0, 255) and m[3] in (0, 255), f"{it['id']}: alpha not 0/255 at {x},{y}"
            if m[3]:
                assert p[3] and hx(p) not in OUTLINE, f"{it['id']}: mask on outline/outside at {x},{y}"
                if it["template"]:
                    assert hx(p) in WAX, f"{it['id']}: mask pixel {x},{y} is not a template colour"
            elif p[3] and it["template"]:
                assert hx(p) not in WAX, f"{it['id']}: template colour outside the mask at {x},{y}"
            if not p[3] or hx(p) in OUTLINE:
                continue
            if it["kind"] == "plate":
                s = it["slice"]
                lx = x % cw
                if s <= lx < cw - s and s <= y < ch - s:
                    assert not m[3], f"{it['id']}: mask in the plate centre at {x},{y}"
                    continue  # the centre under the name is not the plate's body
            body += 1
            zone += bool(m[3])
    share = zone / body
    it["share"], it["zonePx"] = round(share, 2), zone
    assert 0.25 <= share <= 0.60, f"{it['id']}: zone {share:.0%} of the body, must be 25–60 %"
    assert zone // it["frames"] >= 12, f"{it['id']}: zone under 12 px a frame"


def tone_map(it):
    """Zone colour → tone index 0..3. Template items map step to step. The PR #382 signs rank their zone colours by
    brightness: the brightest gets «light»; «highlight» only for a small accent (3+ colours, < 20 % of the zone)."""
    if it["template"]:
        return {h: i for i, h in enumerate(WAX)}
    count = {}
    strip, mask = it["strip"], it["mask"]
    for y in range(strip.height):
        for x in range(strip.width):
            if mask.pixel(x, y)[3]:
                h = hx(strip.pixel(x, y))
                count[h] = count.get(h, 0) + 1
    keys = sorted(count, key=lum, reverse=True)
    top = 3 if len(keys) >= 3 and count[keys[0]] / sum(count.values()) < 0.2 else 2
    return {h: max(0, top - n) for n, h in enumerate(keys)}


def paint(it, tones, palette, step=0):
    out = it["strip"].copy()
    mask = it["mask"]
    for y in range(out.height):
        for x in range(out.width):
            if mask.pixel(x, y)[3]:
                t = min(3, tones[hx(out.pixel(x, y))] + step)
                out.set_pixel(x, y, rgb(palette["tones"][t]) + (255,))
    return out


def zone_de(a, b, mask):
    """Mean ΔE over the zone pixels between two renders of the same item."""
    total = n = 0
    for y in range(a.height):
        for x in range(a.width):
            if mask.pixel(x, y)[3]:
                total += delta_e(hx(a.pixel(x, y)), hx(b.pixel(x, y)))
                n += 1
    return total / n


def build(it):
    tones = tone_map(it)
    native = it["strip"]
    if it["id"] in NATIVE_PALETTE:
        native = paint(it, tones, PAL[NATIVE_PALETTE[it["id"]]])
    rows = [("native", native)]
    skip = {}
    for p in PALETTES:
        img = paint(it, tones, p)
        de = zone_de(native, img, it["mask"])
        if de < SAME_DE:
            skip[p["id"]] = round(de, 1)
            continue
        rows.append((p["id"], img))
        if p.get("shimmer"):
            rows.append((p["id"] + "2", paint(it, tones, p, 1)))
    cw, ch = it["cell"]
    sheet = Image.blank(native.width, ch * len(rows))
    for r, (_, img) in enumerate(rows):
        sheet.paste(img, 0, r * ch, alpha_blend=False)
    sheet.save(GAME / f"{it['id']}.png")
    it["rows"], it["skip"], it["sheet"], it["tones"] = [r for r, _ in rows], skip, sheet, tones
    it["native"] = native


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    GAME.mkdir(parents=True, exist_ok=True)
    items = sign_items() + codex_items()
    for it in items:
        check(it)
        build(it)
    manifest = {
        "palettes": [{"id": p["id"], "name": p["name"], "tones": ["#" + t for t in p["tones"]],
                      **({"shimmer": True} if p.get("shimmer") else {})} for p in PALETTES],
        "items": {it["id"]: {k: v for k, v in {
            "name": it["name"], "rarity": RARITY[it["rarity"]], "kind": it["kind"], "file": f"{it['id']}.png",
            "cell": it["cell"], "frames": it["frames"], "fps": it["fps"], "slice": it.get("slice"),
            "base": it.get("base"), "rows": it["rows"], "zone": it["zone"], "zoneShare": it["share"],
            "notIssued": it["skip"] or None}.items() if v is not None} for it in items},
    }
    (GAME / "ogranka.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n")
    data = [{"id": it["id"], "name": it["name"], "rarity": RARITY[it["rarity"]], "kind": it["kind"], "zone": it["zone"],
             "why": it["why"], "cell": it["cell"], "frames": it["frames"], "fps": it["fps"], "slice": it.get("slice"),
             "base": it.get("base"), "share": it["share"], "rows": it["rows"], "skip": it["skip"],
             "sheet": png_b64(it["sheet"]), "mask": png_b64(it["mask"])} for it in items]
    bases = {}
    for it in items:
        if it.get("base") and it["base"] not in bases and (HERE / "out" / f"{it['base']}.png").exists():
            bases[it["base"]] = png_b64(Image.load(HERE / "out" / f"{it['base']}.png"))
    page = PREVIEW_TEMPLATE.read_text()
    page = page.replace("/*DATA*/[]", json.dumps(data, ensure_ascii=False))
    page = page.replace("/*PALETTES*/[]", json.dumps(manifest["palettes"], ensure_ascii=False))
    page = page.replace("/*BASES*/{}", json.dumps(bases))
    PREVIEW.write_text(page)
    for it in items:
        skip = ", ".join(f"{PAL[k]['name']} ΔE {v}" for k, v in it["skip"].items())
        print(f"{it['id']:20} zone {it['zonePx']:4} px  {it['share']:.0%}  rows {len(it['rows'])}"
              + (f"  not issued: {skip}" if skip else ""))


if __name__ == "__main__":
    main()
