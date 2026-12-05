#!/usr/bin/env python3
"""Build the two artifact icons and their HUD comparison."""

import json
from pathlib import Path

from build_sprites import Image


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
CELL = 32
SIZES = (16, 24, 32, 64)
ASSETS = ("icon_luck", "icon_clover")
HUD = (27, 29, 38, 255)
NEIGHBORS = ((-1, 0), (1, 0), (0, -1), (0, 1))

BRASS = (
    (39, 24, 29), (85, 49, 28), (122, 79, 26), (163, 106, 44),
    (201, 150, 63), (222, 174, 85), (240, 207, 122), (252, 227, 157),
)
GREEN = (
    (17, 33, 28), (27, 73, 42), (27, 94, 32), (46, 128, 62),
    (76, 175, 80), (100, 189, 103), (129, 199, 132),
)

# Inclusive spans, in local coordinates. The raised ends flare out from the arms.
SHOE_SPANS = (
    ((1, 5),),
    ((0, 6), (20, 24)),
    ((0, 7), (19, 25)),
    ((0, 7), (18, 25)),
    ((0, 7), (18, 25)),
    ((1, 7), (18, 24)),
    ((1, 7), (18, 24)),
    ((1, 7), (18, 24)),
    ((1, 7), (18, 24)),
    ((1, 7), (18, 24)),
    ((1, 7), (18, 24)),
    ((1, 8), (18, 24)),
    ((2, 8), (17, 24)),
    ((2, 9), (17, 23)),
    ((2, 10), (16, 23)),
    ((3, 12), (14, 23)),
    ((3, 22),),
    ((4, 21),),
    ((5, 21),),
    ((6, 20),),
    ((8, 18),),
    ((10, 16),),
)
NAIL_HOLES = ((3, 5), (3, 9), (5, 13), (21, 5), (21, 9), (19, 13))

# Each digit is a shade of green. The heart notch faces out of the rosette.
LEAF = (
    ".....4564..",
    "....456554.",
    ".44..564444",
    "45544565443",
    "46555465443",
    "45665565443",
    "34566554332",
    "34445554432",
    ".3444454431",
    "..234444431",
    "....2334432",
)


def draw_sprite(shades: dict, palette: tuple, offset: tuple[int, int]) -> Image:
    sprite = Image.blank(CELL, CELL)
    left, top = offset
    for (x, y), shade in shades.items():
        if any((x + dx, y + dy) not in shades for dx, dy in NEIGHBORS):
            shade = 0
        sprite.set_pixel(left + x, top + y, (*palette[shade], 255))
    return sprite


def draw_horseshoe() -> Image:
    shades = {
        (x, y): 4
        for y, spans in enumerate(SHOE_SPANS)
        for start, end in spans
        for x in range(start, end + 1)
    }
    for x, y in shades:
        if (x + 2, y) not in shades or (x, y + 2) not in shades:
            shades[x, y] = 2 if y > 3 else 3
        elif (x, y - 2) not in shades:
            shades[x, y] = 6
        elif (x - 2, y) not in shades:
            shades[x, y] = 5 if x > 14 else 6

    # Flat facets, a bright rim and a few small hammer marks.
    for shade, points in (
        (7, ((2, 1), (3, 1), (4, 1), (20, 2), (21, 2), (22, 2),
             (10, 16), (11, 16), (12, 16), (15, 16))),
        (5, ((2, 3), (3, 3), (4, 3), (20, 4), (21, 4), (22, 4),
             (6, 16), (7, 17), (8, 17), (9, 18), (10, 18),
             (11, 18), (12, 18), (13, 18), (16, 17), (17, 17))),
        (3, ((5, 8), (6, 12), (7, 15), (9, 19), (10, 19),
             (15, 19), (16, 19), (19, 16), (20, 12), (22, 8))),
    ):
        for point in points:
            shades[point] = shade

    left, top = 3, 5
    sprite = draw_sprite(shades, BRASS, (left, top))
    for x, y in NAIL_HOLES:
        for dx in (0, 1):
            for dy in (0, 1):
                sprite.set_pixel(left + x + dx, top + y + dy, (0, 0, 0, 0))
            sprite.set_pixel(left + x + dx, top + y - 1, (*BRASS[1], 255))
            sprite.set_pixel(left + x + dx, top + y + 2, (*BRASS[5], 255))
    return sprite


def draw_clover() -> Image:
    shades = {}
    for left, top, direction_x, direction_y, darken in (
        (4, 4, 1, 1, 0),
        (27, 5, -1, 1, 0),
        (5, 26, 1, -1, 1),
        (27, 26, -1, -1, 1),
    ):
        for y, row in enumerate(LEAF):
            for x, shade in enumerate(row):
                if shade != ".":
                    shades[left + direction_x * x, top + direction_y * y] = max(1, int(shade) - darken)

    # The upper-left leaf is fuller. Turn the veins into the center
    # and keep a two-pixel channel between the leaves away from the join.
    shades.update({
        (4, 7): 4, (4, 8): 4, (4, 9): 3, (4, 10): 3, (4, 11): 2,
        (14, 14): 4, (15, 14): 4, (16, 14): 3, (17, 14): 3,
        (14, 15): 3, (15, 15): 5, (16, 15): 4, (17, 15): 3,
        (14, 16): 3, (15, 16): 4, (16, 16): 4, (17, 16): 2,
        (15, 17): 3, (16, 17): 4, (17, 17): 2,
    })
    for y, x in enumerate((16, 16, 16, 16, 16, 15, 15, 15, 14, 13, 12, 12), start=18):
        shades[x - 1, y] = 1
        shades[x, y] = 4
        shades[x + 1, y] = 2
    return draw_sprite(shades, GREEN, (0, 0))


def grayscale(sprite: Image) -> Image:
    gray = Image.blank(sprite.width, sprite.height)
    for y in range(sprite.height):
        for x in range(sprite.width):
            red, green, blue, alpha = sprite.pixel(x, y)
            level = (299 * red + 587 * green + 114 * blue + 500) // 1000
            gray.set_pixel(x, y, (level, level, level, alpha))
    return gray


def make_check(icons: dict[str, Image]) -> Image:
    gap = 12
    row_height = max(SIZES)
    width = gap + sum(2 * size + 2 * gap for size in SIZES)
    board = Image.blank(width, 2 * row_height + 3 * gap, HUD)
    for row in range(2):
        left = gap
        for size in SIZES:
            top = gap + row * (row_height + gap) + (row_height - size) // 2
            for asset in ASSETS:
                sprite = icons[asset].resize_nearest(size, size)
                board.paste(grayscale(sprite) if row else sprite, left, top)
                left += size + gap
    return board


def main() -> None:
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    SOURCE.mkdir(exist_ok=True)
    SHOTS.mkdir(exist_ok=True)

    icons = {"icon_luck": draw_horseshoe(), "icon_clover": draw_clover()}
    for asset, icon in icons.items():
        filename = f"{asset}.png"
        icon.save(SOURCE / filename)
        icon.save(OUT / filename)
        manifest[asset] = {
            "file": filename, "cell": [CELL, CELL], "frames": 1,
            "fps": 1, "anchor": [16, 16], "bodyRadius": 8,
        }

    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
    )
    make_check(icons).save(SHOTS / "luck-icons-check.png")


if __name__ == "__main__":
    main()
