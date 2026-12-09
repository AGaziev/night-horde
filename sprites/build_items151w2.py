#!/usr/bin/env python3
"""Build the Issue #151 item sprites from pixel-aligned PNG masters."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_icons121 import CELL, HUD, INK, NEIGHBORS, draw_index, grayscale, opaque_points
from build_sprites import Image, build_strip, connected_components


ROOT = Path(__file__).resolve().parent
SRC = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
PREFIX = "items151w2"
BASE_COUNT = 36
ITEM_ICONS = ("item:salt", "item:camp", "item:bastion", "item:beacon")
RENAMED = {11: ("weapon:lantern", "item:lantern"), 14: ("weapon:ward", "item:ward")}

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


def build_world_sheet(key, padding, palette, ink):
    spec = SPECS[key]
    width, height = spec["cell"]
    num_frames = spec["frames"]
    asset_id = f"{PREFIX}_{key}"
    master = Image.load(SRC / f"{asset_id}.png")
    if (master.width, master.height) != (width * num_frames, height):
        raise ValueError(f"{key}: wrong master dimensions")
    if len(opaque_colors(master)) > palette:
        raise ValueError(f"{key}: palette exceeds the budget")

    frames = cells(master, width)
    if len({bytes(frame.pixels) for frame in frames}) != num_frames:
        raise ValueError(f"{key}: duplicate frames")
    for index, frame in enumerate(frames):
        validate_frame(frame, f"{key}[{index}]", ink, padding)

    sheet = build_strip(asset_id, num_frames, spec["cell"], palette, padding, grounded=True)
    if sheet.pixels != master.pixels:
        raise ValueError(f"{key}: strip builder changed the art grid or the grounding")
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
        "salt_pile": build_world_sheet("salt_pile", 2, 5, (23, 26, 34)),
        "campfire": build_world_sheet("campfire", 4, 12, (23, 19, 29)),
    }
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest.update(SPECS)
    check = make_check(atlas, sheets)

    atlas.save(OUT / "icons.png")
    write_json(OUT / "icons.json", metadata)
    for key, sheet in sheets.items():
        sheet.save(OUT / SPECS[key]["file"])
    write_json(manifest_path, manifest)
    SHOTS.mkdir(exist_ok=True)
    check.save(SHOTS / f"{PREFIX}-check.png")


if __name__ == "__main__":
    main()
