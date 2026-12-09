#!/usr/bin/env python3
"""Build the Issue #121 icon atlas and HUD check from the ImageGen sheets."""

import json
import sys
from pathlib import Path

# Running this builder should only create the atlas and its check image.
sys.dont_write_bytecode = True
from build_sprites import Image, connected_components


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
CELL = 32
HUD = (27, 29, 38, 255)
NEIGHBORS = ((-1, 0), (1, 0), (0, -1), (0, 1))


def swatches(hex_codes):
    return tuple(tuple(bytes.fromhex(code)) for code in hex_codes.split())


INK, = swatches("151320")
STEEL = swatches("4e4b62 81879d c5cfdb")
GOLD = swatches("80521f c99643 f5d68a")
FIRE = swatches("942d27 d85e28 ff9c42")
ICE = swatches("34638c 66a6cd b8e5f1")
GREEN = swatches("244e34 2f8548 76be74")
MAGIC = swatches("45305a 825bac be95db")
WOOD = swatches("472a29 9b6244")
RED, LIGHT = swatches("d33b4d f6f2e7")
PALETTE = (INK, *STEEL, *GOLD, *FIRE, *ICE, *GREEN, *MAGIC, *WOOD, RED, LIGHT)

ORDER = (
    "weapon:bolt", "weapon:whip", "weapon:knives", "weapon:orbit",
    "weapon:aura", "weapon:lightning", "weapon:flask", "weapon:sickle",
    "weapon:bomb", "weapon:frost", "weapon:traps", "weapon:lantern",
    "weapon:trail", "weapon:spear", "weapon:ward", "weapon:prism",
    "passive:might", "passive:haste", "passive:vigor", "passive:swift",
    "passive:magnet", "passive:area", "passive:regen", "passive:crit",
    "passive:echo", "passive:hourglass", "passive:mail", "passive:ember",
    "passive:frostcore", "passive:luck", "passive:clover", "passive:lens",
    "passive:coil", "passive:counterweight", "passive:ashseal", "passive:bond",
)

# Row-major icon indexes in each original generation. All sheets have two rows.
SHEETS = {
    "weapons_a": (0, 1, 2, 3, 4, 5),
    "weapons_b": (6, 7, 8, 9, 10, 11),
    "weapons_c": (12, 13, 14, 15),
    "passives_a": (16, 17, 18, 19, 20, 21),
    "passives_b": (22, 23, 24, 25, 26, 27),
    "passives_c": (28, 31, 32, 33, 34, 35),
}
EXISTING = {29: "icon_luck.png", 30: "icon_clover.png"}

# Keep the straight shaft on the sampled grid when the cell is shown at 16 px.
ALIGNMENT = {13: (1, 0)}

# Each ramp uses only the atlas swatches. Restrict materials so, for example,
# dark steel remains steel even when the generated shadows have a purple cast.
RAMPS = (
    ICE + (LIGHT,),                                     # 00 spark
    STEEL + WOOD + GOLD[:2] + (LIGHT,),                  # 01 saber
    STEEL + WOOD + (LIGHT,),                            # 02 knives
    STEEL + WOOD + (LIGHT,),                            # 03 orbit
    FIRE + GOLD[1:] + (LIGHT,),                         # 04 halo
    STEEL + (MAGIC[0],) + GOLD[1:] + (LIGHT,),           # 05 cloud
    GREEN + WOOD + (ICE[2], LIGHT),                      # 06 poison
    STEEL + WOOD + (GOLD[1], LIGHT),                    # 07 sickle
    STEEL + FIRE + (WOOD[1], GOLD[2], LIGHT),            # 08 bomb
    ICE + (LIGHT,),                                     # 09 snowflake
    STEEL + (WOOD[1], LIGHT),                           # 10 trap
    STEEL + GOLD + (FIRE[1], LIGHT),                    # 11 lantern
    FIRE + GOLD[1:] + (WOOD[0], LIGHT),                 # 12 flame trail
    STEEL + WOOD + (GOLD[1], LIGHT),                    # 13 spear
    STEEL + MAGIC + (GOLD[1], LIGHT),                   # 14 shield
    ICE + MAGIC[1:] + (FIRE[1], GOLD[2], LIGHT),          # 15 prism
    STEEL + (LIGHT,),                                   # 16 gauntlet
    STEEL + GOLD + (WOOD[0], LIGHT),                    # 17 stopwatch
    (WOOD[0], FIRE[0], RED, LIGHT),                     # 18 red heart
    WOOD + GOLD + (FIRE[0], LIGHT),                     # 19 winged boot
    STEEL + (FIRE[0], RED) + ICE + (LIGHT,),             # 20 magnet
    MAGIC + (LIGHT,),                                   # 21 shockwaves
    GREEN + (LIGHT,),                                   # 22 green cross
    STEEL + (MAGIC[0], WOOD[1], GOLD[2], LIGHT),          # 23 whetstone
    GOLD + WOOD + (LIGHT,),                             # 24 bell
    WOOD + GOLD + ICE + (LIGHT,),                       # 25 hourglass
    STEEL + (LIGHT,),                                   # 26 chainmail
    STEEL[:2] + FIRE + (MAGIC[0], GOLD[2], LIGHT),        # 27 coal
    ICE + (LIGHT,),                                     # 28 ice heart
    (),                                                 # 29 imported horseshoe
    (),                                                 # 30 imported clover
    MAGIC + (ICE[2], LIGHT),                            # 31 lens
    WOOD + FIRE[1:] + GOLD[1:] + (STEEL[1], ICE[1], LIGHT),  # 32 coil
    STEEL + (LIGHT,),                                   # 33 weight
    WOOD + FIRE + (RED, GOLD[1], GOLD[2]),                # 34 wax seal
    GOLD + WOOD + (LIGHT,),                             # 35 links
)

# 3×5 bitmap digits, used only underneath the cells in the check image.
DIGITS = (
    (7, 5, 5, 5, 7), (2, 6, 2, 2, 7), (7, 1, 7, 4, 7), (7, 1, 7, 1, 7),
    (5, 5, 7, 1, 1), (7, 4, 7, 1, 7), (7, 4, 7, 5, 7), (7, 1, 2, 2, 2),
    (7, 5, 7, 5, 7), (7, 5, 7, 1, 7),
)


def nearest_color(rgb, ramp):
    return min(ramp, key=lambda swatch: sum(
        (sample - target) ** 2 for sample, target in zip(rgb, swatch)
    ))


def opaque_points(image, threshold):
    return {(x, y) for y in range(image.height) for x in range(image.width)
            if image.pixels[(y * image.width + x) * 4 + 3] >= threshold}


def fit_icon(source, ramp, alignment=(0, 0)):
    left, top, right, bottom = source.alpha_bbox(159)
    source_width, source_height = right - left, bottom - top
    scale = 26 / max(source_width, source_height)  # Leave room for a 1px contour.
    width = max(1, round(source_width * scale))
    height = max(1, round(source_height * scale))
    colors = {}
    for y in range(height):
        sy = top + (2 * y + 1) * source_height // (2 * height)
        for x in range(width):
            sx = left + (2 * x + 1) * source_width // (2 * width)
            *rgb, alpha = source.pixel(sx, sy)
            if alpha >= 160:
                colors[x, y] = nearest_color(rgb, (INK, *ramp))
    points = {point for part in connected_components(set(colors)) if len(part) >= 2
              for point in part}
    frame = Image.blank(CELL, CELL)
    offset_x = (CELL - width) // 2 + alignment[0]
    offset_y = (CELL - height) // 2 + alignment[1]
    for x, y in points:
        color = colors[x, y]
        # Keep the generated rim and extend it only where a colored pixel is exposed.
        # Replacing edge pixels would erase thin details such as the prism's rays.
        if color != INK:
            for dx, dy in NEIGHBORS:
                if (x + dx, y + dy) not in points:
                    frame.set_pixel(x + offset_x + dx, y + offset_y + dy, (*INK, 255))
        frame.set_pixel(x + offset_x, y + offset_y, (*color, 255))
    return frame


def import_icon(path):
    source = Image.load(path)
    image = source.copy()
    for x, y in opaque_points(source, 1):
        *rgb, alpha = source.pixel(x, y)
        image.set_pixel(x, y, (*nearest_color(rgb, PALETTE), alpha))
    return image


def build_icons():
    icons = {index: import_icon(OUT / path) for index, path in EXISTING.items()}
    # The standalone prism has wider rays that survive the 16px HUD downsample.
    icons[15] = fit_icon(Image.load(SOURCE / "icon121_prism.png"), RAMPS[15])
    for sheet_name, indexes in SHEETS.items():
        sheet = Image.load(SOURCE / f"icon121_{sheet_name}.png")
        columns = len(indexes) // 2
        for position, index in enumerate(indexes):
            if index in icons:
                continue
            row, column = divmod(position, columns)
            source = sheet.crop(column * sheet.width // columns, row * sheet.height // 2,
                                (column + 1) * sheet.width // columns, (row + 1) * sheet.height // 2)
            icons[index] = fit_icon(source, RAMPS[index], ALIGNMENT.get(index, (0, 0)))
    return [icons[index] for index in range(len(ORDER))]


def grayscale(image):
    gray = image.copy()
    for x, y in opaque_points(image, 1):
        red, green, blue, alpha = image.pixel(x, y)
        luminance = (299 * red + 587 * green + 114 * blue + 500) // 1000
        gray.set_pixel(x, y, (luminance, luminance, luminance, alpha))
    return gray


def draw_index(image, index, left, top):
    for digit in f"{index:02}":
        for y, row in enumerate(DIGITS[int(digit)]):
            for x in range(3):
                if row & (4 >> x):
                    image.set_pixel(left + x, top + y, (178, 181, 196, 255))
        left += 4


def make_check(icons):
    columns, pitch = 12, 42
    panel_height, gap = 3 * pitch, 12
    board = Image.blank(columns * pitch, 3 * panel_height + 2 * gap, HUD)
    for panel, size in enumerate((16, 32, 16)):
        for index, icon in enumerate(icons):
            row, column = divmod(index, columns)
            sprite = icon.resize_nearest(size, size)
            sprite = grayscale(sprite) if panel == 2 else sprite
            left = column * pitch + (pitch - size) // 2
            top = panel * (panel_height + gap) + row * pitch + (CELL - size) // 2
            board.paste(sprite, left, top)
            draw_index(board, index, column * pitch + (pitch - 7) // 2,
                       top + size + 2)
    return board


def validate(icons):
    used = set()
    min_padding = CELL
    max_colors = 0
    for index, icon in enumerate(icons):
        if (icon.width, icon.height) != (CELL, CELL) or set(icon.pixels[3::4]) != {0, 255}:
            raise ValueError(f"{ORDER[index]} must be a 32×32 icon with binary alpha")
        left, top, right, bottom = icon.alpha_bbox()
        padding = min(left, top, CELL - right, CELL - bottom)
        colors = {icon.pixel(x, y)[:3] for x, y in opaque_points(icon, 255)}
        if not 24 <= max(right - left, bottom - top) <= 28 or padding < 1:
            raise ValueError(f"{ORDER[index]} has invalid dimensions or margins: {icon.alpha_bbox()}")
        if len(colors) > 10 or not colors <= set(PALETTE):
            raise ValueError(f"{ORDER[index]} has too many colors or uses colors outside the atlas palette")
        used.update(colors)
        max_colors = max(max_colors, len(colors))
        min_padding = min(min_padding, padding)
    if len(used) > 24:
        raise ValueError("The atlas uses more than 24 colors")
    return len(used), max_colors, min_padding


def main():
    icons = build_icons()
    colors, max_colors, min_padding = validate(icons)
    atlas = Image.blank(len(ORDER) * CELL, CELL)
    for index, icon in enumerate(icons):
        atlas.paste(icon, index * CELL, 0)
    atlas.save(OUT / "icons.png")
    metadata = {"file": "icons.png", "cell": [CELL, CELL], "order": list(ORDER)}
    (OUT / "icons.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    SHOTS.mkdir(exist_ok=True)
    make_check(icons).save(SHOTS / "icons121-check.png")
    print(f"{atlas.width}×{atlas.height} | {len(icons)} icons | {colors} colors, "
          f"max {max_colors} per icon | alpha 0/255 | min padding {min_padding}px")


if __name__ == "__main__":
    main()
