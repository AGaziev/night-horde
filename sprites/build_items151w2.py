#!/usr/bin/env python3
"""Build the Issue #151 item sprites from the icon master and ImageGen sheets."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_icons121 import (
    CELL, FIRE, GOLD, HUD, INK, LIGHT, NEIGHBORS, STEEL, WOOD,
    draw_index, grayscale, nearest_color, opaque_points,
)
from build_sprites import Image, connected_components


ROOT = Path(__file__).resolve().parent
SRC = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
PREFIX = "items151w2"
BASE_COUNT = 36
ITEM_ICONS = ("item:salt", "item:camp", "item:bastion", "item:beacon")
RENAMED = {11: ("weapon:lantern", "item:lantern"), 14: ("weapon:ward", "item:ward")}

ALPHA_THRESHOLD = 128
# Row in each quadrant of items151w2_campfire_src.png where the fixed base starts.
CAMPFIRE_BASE_ROW = 331

SPECS = {
    "salt_pile": {"file": "salt_pile.png", "cell": [16, 16], "frames": 4,
                  "fps": 0, "anchor": [8, 12], "bodyRadius": 4},
    "campfire": {"file": "campfire.png", "cell": [48, 48], "frames": 4,
                 "fps": 10, "anchor": [24, 40], "bodyRadius": 12},
}


def cells(strip, width):
    return [strip.crop(x, 0, x + width, strip.height)
            for x in range(0, strip.width, width)]


def opaque_colors(image):
    return {pixel[:3] for pixel in zip(*[image.pixels[i::4] for i in range(4)]) if pixel[3]}


def validate_frame(frame, label, ink, margin):
    points = opaque_points(frame, 255)
    if set(frame.pixels[3::4]) != {0, 255} or len(connected_components(points)) != 1:
        raise ValueError(f"{label}: expected one opaque silhouette with transparent surroundings")
    left, top, right, bottom = frame.alpha_bbox()
    if min(left, top, frame.width - right, frame.height - bottom) < margin:
        raise ValueError(f"{label}: insufficient frame padding")
    for x, y in points:
        if any((x + dx, y + dy) not in points for dx, dy in NEIGHBORS):
            if frame.pixel(x, y)[:3] != ink:
                raise ValueError(f"{label}: missing contour at {(x, y)}")
    return right - left, bottom - top


def build_atlas():
    path = OUT / "icons.json"
    metadata = json.loads(path.read_text(encoding="utf-8"))
    order = metadata["order"]
    if len(order) < BASE_COUNT or tuple(order[BASE_COUNT:]) not in ((), ITEM_ICONS):
        raise ValueError("Unexpected atlas metadata for Issue #151")
    for index, (old_key, item_key) in RENAMED.items():
        if order[index] not in (old_key, item_key):
            raise ValueError(f"Unexpected atlas key at {index}: {order[index]}")
        order[index] = item_key
    metadata["order"] = order[:BASE_COUNT] + list(ITEM_ICONS)

    old_width = BASE_COUNT * CELL
    new_width = len(ITEM_ICONS) * CELL
    atlas = Image.load(OUT / "icons.png")
    if atlas.height != CELL or atlas.width not in (old_width, old_width + new_width):
        raise ValueError("Unexpected atlas dimensions for Issue #151")
    base = atlas.crop(0, 0, old_width, CELL)
    master = Image.load(SRC / f"{PREFIX}_icons.png")
    if (master.width, master.height) != (new_width, CELL):
        raise ValueError("Expected four 32×32 icon masters")

    palette = opaque_colors(base)
    if len(palette | opaque_colors(master)) > 24 or len(opaque_colors(master) - palette) > 1:
        raise ValueError("Atlas palette exceeds the Issue #151 budget")
    for key, frame in zip(ITEM_ICONS, cells(master, CELL)):
        width, height = validate_frame(frame, key, INK, 2)
        if not 24 <= max(width, height) <= 28 or len(opaque_colors(frame)) > 10:
            raise ValueError(f"{key}: icon dimensions or palette exceed the budget")

    # Copy all RGBA channels verbatim, including RGB under transparent pixels.
    pixels = bytearray()
    for y in range(CELL):
        pixels.extend(base.pixels[y * old_width * 4:(y + 1) * old_width * 4])
        pixels.extend(master.pixels[y * new_width * 4:(y + 1) * new_width * 4])
    return Image(old_width + new_width, CELL, pixels), metadata


def source_tiles(name):
    source = Image.load(SRC / f"{PREFIX}_{name}_src.png")
    width, height = source.width // 2, source.height // 2
    return [source.crop(x, y, x + width, y + height)
            for y in (0, height) for x in (0, width)]


def fit_world_tile(tile, box, cell, padding, palette):
    left, top, right, bottom = box
    width, height = cell
    source_width, source_height = right - left, bottom - top
    scale = min((width - 2 * padding) / source_width, (height - 2 * padding) / source_height)
    art_width, art_height = round(source_width * scale), round(source_height * scale)
    offset_x = (width - art_width) // 2
    offset_y = height - padding - art_height

    colors = {}
    for y in range(art_height):
        sy = top + (2 * y + 1) * source_height // (2 * art_height)
        for x in range(art_width):
            sx = left + (2 * x + 1) * source_width // (2 * art_width)
            *rgb, alpha = tile.pixel(sx, sy)
            if alpha >= ALPHA_THRESHOLD:
                colors[x, y] = nearest_color(rgb, palette)

    frame = Image.blank(width, height)
    for (x, y), color in colors.items():
        if any((x + dx, y + dy) not in colors for dx, dy in NEIGHBORS):
            color = INK
        frame.set_pixel(x + offset_x, y + offset_y, (*color, 255))
    return frame


def build_world_sheet(key, source_name, padding, palette):
    spec = SPECS[key]
    width, height = spec["cell"]
    tiles = source_tiles(source_name)

    if key == "campfire":
        # Reuse the upper-left base so small ImageGen variations do not move the logs.
        start = CAMPFIRE_BASE_ROW * tiles[0].width * 4
        base = tiles[0].pixels[start:]
        for tile in tiles[1:]:
            tile.pixels[start:] = base

    boxes = [tile.alpha_bbox(ALPHA_THRESHOLD - 1) for tile in tiles]
    if None in boxes:
        raise ValueError(f"{key}: empty source quadrant")

    if key == "campfire":
        # One sampling grid across the animation keeps the shared base aligned.
        left, top, right, bottom = zip(*boxes)
        boxes = [(min(left), min(top), max(right), max(bottom))] * len(tiles)

    frames = [fit_world_tile(tile, box, spec["cell"], padding, palette)
              for tile, box in zip(tiles, boxes)]
    if len({bytes(frame.pixels) for frame in frames}) != spec["frames"]:
        raise ValueError(f"{key}: duplicate frames")

    sheet = Image.blank(width * spec["frames"], height)
    for index, frame in enumerate(frames):
        validate_frame(frame, f"{key}[{index}]", INK, padding)
        sheet.paste(frame, index * width, 0)
    return sheet


def make_check(atlas, sheets):
    ground = Image.load(OUT / "ground.png")
    ground = ground.crop(0, 0, 240, 104)
    width = 512
    check = Image.blank(width, 480, HUD)

    indices = (11, 39, 14, 38, 33, 36, 12, 37)
    for col, index in enumerate(indices):
        center = 62 + col * 57
        draw_index(check, index, center - 3, 10)
        icon = atlas.crop(index * CELL, 0, (index + 1) * CELL, CELL)
        for y, size, gray in ((33, 16, False), (67, 32, False), (101, 16, True)):
            sample = icon.resize_nearest(size, size)
            check.paste(grayscale(sample) if gray else sample, center - size // 2, y - size // 2)

    for y, size in ((33, 16), (67, 32), (101, 16)):
        draw_index(check, size, 14, y - 2)

    for top, scale in ((126, 1), (250, 2)):
        left = (width - ground.width * scale) // 2
        check.paste(ground.resize_nearest(ground.width * scale, ground.height * scale), left, top)
        for key, baseline in (("salt_pile", 28), ("campfire", 86)):
            spec = SPECS[key]
            cell_width, cell_height = spec["cell"]
            ax, ay = spec["anchor"]
            for index, frame in enumerate(cells(sheets[key], cell_width)):
                stamp = frame.resize_nearest(cell_width * scale, cell_height * scale)
                check.paste(stamp, left + (30 + index * 60 - ax) * scale, top + (baseline - ay) * scale)
    return check


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    atlas, metadata = build_atlas()
    sheets = {
        "salt_pile": build_world_sheet("salt_pile", "salt", 2, (INK, *STEEL, LIGHT)),
        "campfire": build_world_sheet("campfire", "campfire", 4, (INK, *STEEL, *GOLD, *FIRE, *WOOD)),
    }
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    check = make_check(atlas, sheets)

    atlas.save(OUT / "icons.png")
    write_json(OUT / "icons.json", metadata)
    for key, sheet in sheets.items():
        sheet.save(OUT / SPECS[key]["file"])
    if any(manifest.get(key) != spec for key, spec in SPECS.items()):
        manifest.update(SPECS)
        write_json(manifest_path, manifest)
    SHOTS.mkdir(exist_ok=True)
    check.save(SHOTS / f"{PREFIX}-check.png")


if __name__ == "__main__":
    main()
