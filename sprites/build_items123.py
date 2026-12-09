#!/usr/bin/env python3
"""Build the Issue #123 pickup and gem strips, metadata, and contact sheet."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_icons121 import (
    FIRE, GOLD, GREEN, ICE, INK, LIGHT, RED, STEEL, WOOD,
    draw_index, grayscale, nearest_color, opaque_points, swatches,
)
from build_sprites import Image, connected_components


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
CELL = 48
GROUND = (27, 36, 32, 255)
EDGE_NEIGHBORS = tuple(
    (dx, dy) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dx or dy
)

# Use the icon atlas shades for materials and preserve the exact reward hues.
BLUE = (ICE[0], swatches("4fc3f7")[0], ICE[2])
LEAF = (GREEN[1], *swatches("81c784 b6eca1"))
PINK = swatches("873055 f06292 ffb6cc")
AMBER = (GOLD[0], swatches("ffd54f")[0], GOLD[2])

# In source order, four items per sheet, row by row.
ITEMS = {
    "dew": (42, STEEL + BLUE + (LIGHT,)),
    "magnet": (42, STEEL + FIRE + (RED, AMBER[1], LIGHT)),
    "rage": (40, STEEL + WOOD + (FIRE[0], RED, FIRE[2], AMBER[1], LIGHT)),
    "cracker": (43, GOLD + (FIRE[0], FIRE[2], RED, AMBER[1], LIGHT)),
    "slowtime": (42, WOOD + GOLD + BLUE + (STEEL[1], LIGHT)),
    "feather": (41, STEEL + (BLUE[0], BLUE[2], LIGHT)),
    "chest": (43, WOOD + GOLD + (AMBER[1], LIGHT)),
    "star": (43, GOLD + (AMBER[1], LIGHT)),
}
GEMS = ((24, BLUE), (30, LEAF), (38, PINK), (42, AMBER))


def edge_points(points):
    return {point for point in points
            if any((point[0] + dx, point[1] + dy) not in points
                   for dx, dy in EDGE_NEIGHBORS)}


def fit_item(source, size, ramp):
    left, top, right, bottom = source.alpha_bbox(159)
    source_width, source_height = right - left, bottom - top
    scale = size / max(source_width, source_height)
    width, height = round(scale * source_width), round(scale * source_height)
    origin_x, origin_y = (CELL - width) // 2, 46 - height
    colors = {}
    for y in range(height):
        sy = top + (2 * y + 1) * source_height // (2 * height)
        for x in range(width):
            sx = left + (2 * x + 1) * source_width // (2 * width)
            *rgb, alpha = source.pixel(sx, sy)
            if alpha >= 160:
                colors[origin_x + x, origin_y + y] = nearest_color(rgb, (INK, *ramp))
    # Drop stray source pixels, keeping meaningful disconnected parts like the coal.
    points = {point for part in connected_components(set(colors))
              if len(part) >= 5 for point in part}
    outline = edge_points(points)
    frame = Image.blank(CELL, CELL)
    for x, y in points:
        color = INK if (x, y) in outline else colors[x, y]
        frame.set_pixel(x, y, (*color, 255))
    return frame


def build_item_bases():
    bases = {}
    for page, keys in zip(("a", "b"), (list(ITEMS)[:4], list(ITEMS)[4:])):
        sheet = Image.load(SOURCE / f"items123_{page}.png")
        for index, key in enumerate(keys):
            row, column = divmod(index, 2)
            cell = sheet.crop(column * sheet.width // 2, row * sheet.height // 2,
                              (column + 1) * sheet.width // 2, (row + 1) * sheet.height // 2)
            bases[key] = fit_item(cell, *ITEMS[key])
    return bases


def polygon(image, points, color):
    """Fill at pixel centers, with no antialiasing between facets."""
    for y in range(min(y for _, y in points), max(y for _, y in points) + 1):
        for x in range(min(x for x, _ in points), max(x for x, _ in points) + 1):
            inside = False
            for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
                if (ay > y + 0.5) != (by > y + 0.5):
                    if x + 0.5 < ax + (y + 0.5 - ay) * (bx - ax) / (by - ay):
                        inside = not inside
            if inside:
                image.set_pixel(x, y, (*color, 255))


def gem_frames(tier, height, ramp):
    dark, base, light = ramp
    width = round(height / 1.3)
    top, waist = 46 - height, 46 - height // 2
    left = (CELL - width) // 2
    right = left + width
    north, west, east, south = (24, top - 1), (left - 1, waist), (right + 1, waist), (24, 47)
    ridge_top, ridge_bottom = (22, waist - height // 5), (26, waist + height // 8)
    silhouette = Image.blank(CELL, CELL)
    polygon(silhouette, (north, east, south, west), dark)
    # Keep the extreme pixels on the requested bounding box with a stepped tip.
    for y in range(CELL):
        for x in range(CELL):
            if y < top or y > 45 or x < left or x >= right:
                silhouette.set_pixel(x, y, (0, 0, 0, 0))

    facets = silhouette.copy()
    polygon(facets, (north, west, ridge_top, ridge_bottom), light)
    polygon(facets, (north, ridge_top, ridge_bottom, south, east), base)
    if tier == 3:
        shoulder = (right - 5, waist - 5)
        polygon(facets, (north, ridge_top, shoulder), light)
        polygon(facets, (ridge_bottom, shoulder, east, south), dark)
        polygon(facets, (ridge_top, ridge_bottom, east, shoulder), base)

    points = opaque_points(silhouette, 255)
    rim = edge_points(points)
    normal = Image.blank(CELL, CELL)
    for x, y in points:
        color = INK if (x, y) in rim else facets.pixel(x, y)[:3]
        normal.set_pixel(x, y, (*color, 255))
    peak_x, peak_y = 21, waist - height // 5 + 1
    normal.set_pixel(peak_x, peak_y, (*LIGHT, 255))
    bright = normal.copy()
    for dx, dy in ((0, -2), (0, -1), (-1, 0), (1, 0), (0, 1), (0, 2)):
        bright.set_pixel(peak_x + dx, peak_y + dy, (*LIGHT, 255))
    return normal, bright


def pack(frames):
    strip = Image.blank(CELL * len(frames), CELL)
    for index, frame in enumerate(frames):
        strip.paste(frame, index * CELL, 0)
    return strip


def make_metadata(strips):
    metadata = {}
    for key, frames in strips.items():
        is_gem = key == "gems"
        entry = {
            "file": f"{key}.png",
            "cell": [CELL, CELL],
            "frames": len(frames),
            "fps": 0 if is_gem else 8,
            "anchor": [24, 45 if is_gem else 46],
        }
        if not is_gem:
            entry["bodyRadius"] = 12
        metadata[key] = entry
    return metadata


def numbered_row(board, frames, size, left, top, pitch, label_y):
    for index, frame in enumerate(frames):
        x = left + index * pitch
        board.paste(frame.resize_nearest(size, size), x, top)
        draw_index(board, index, x + (size - 7) // 2, label_y)


def crowd_tile(frame, enemies, index):
    tile = Image.blank(96, 78, GROUND)
    positions = ((0, -3), (21, -1), (44, -3), (63, 1), (2, 20),
                 (62, 24), (-2, 46), (19, 47), (42, 48), (64, 46))
    for slot, (x, y) in enumerate(positions):
        enemy = enemies[(slot * 5 + index) % len(enemies)]
        tile.paste(enemy, x, y)
    tile.paste(frame.resize_nearest(24, 24), 36, 24)
    return tile


def make_check(items, gems):
    board = Image.blank(848, 1316, GROUND)
    scales = (24, 48, 96)
    offsets = (42, 170, 404)
    for left, size in zip(offsets, scales):
        draw_index(board, size, left, 7)
    for index, frames in enumerate(items):
        top = 20 + index * 110
        draw_index(board, index, 11, top + 44)
        for size, left in zip(scales, offsets):
            numbered_row(board, frames, size, left, top + (96 - size) // 2,
                         size + 5, top + 98)

    gem_top = 908
    for size in scales:
        offset = (board.width - 8 * (size + 5)) // 2
        draw_index(board, size, 11, gem_top + (size - 5) // 2)
        numbered_row(board, gems, size, offset, gem_top, size + 5, gem_top + size + 2)
        gem_top += size + 13

    enemies = []
    for key in ("ghoul", "skel", "bat"):
        strip = Image.load(OUT / f"{key}.png")
        for index in range(4):
            cell = strip.crop(index * 64, 0, (index + 1) * 64, 64)
            enemies.append(cell.resize_nearest(32, 32))
    for index, frames in enumerate(items):
        tile = crowd_tile(frames[0], enemies, index)
        x = index * 102 + 3
        board.paste(tile, x, 1118)
        board.paste(grayscale(tile), x, 1214)
        draw_index(board, index, x + 44, 1198)
        draw_index(board, index, x + 44, 1294)
    return board


def validate(strips):
    combined_colors = set()
    min_margin = CELL
    min_outline = 1.0
    frame_count = 0
    rows = []
    for key, frames in strips.items():
        expected_count = 8 if key == "gems" else 4
        if len(frames) != expected_count:
            raise ValueError(f"{key}: expected {expected_count} frames")
        colors = set()
        boxes = []
        silhouettes = []
        for index, frame in enumerate(frames):
            label = f"{key}[{index}]"
            if (frame.width, frame.height) != (CELL, CELL) or set(frame.pixels[3::4]) != {0, 255}:
                raise ValueError(f"{label}: expected a 48×48 cell with binary alpha")
            points = opaque_points(frame, 255)
            silhouettes.append(points)
            left, top, right, bottom = frame.alpha_bbox()
            width, height = right - left, bottom - top
            margin = min(left, top, CELL - right, CELL - bottom)
            if margin < 2 or abs(left + right - CELL) > 2:
                raise ValueError(f"{label}: bad margins or horizontal center")
            if key == "gems":
                expected_height, ramp = GEMS[index // 2]
                if (width, height) != (round(expected_height / 1.3), expected_height) or bottom != 46:
                    raise ValueError(f"{label}: incorrect tier dimensions or anchor ({width}×{height}, {bottom - 1})")
            elif not 38 <= max(width, height) <= 44 or bottom != 46:
                raise ValueError(f"{label}: incorrect dimensions or anchor")
            frame_colors = {frame.pixel(x, y)[:3] for x, y in points}
            if key == "gems" and not set((*ramp, LIGHT)) <= frame_colors:
                raise ValueError(f"{label}: missing tier colors")
            outline = edge_points(points)
            coverage = sum(frame.pixel(x, y)[:3] == INK for x, y in outline) / len(outline)
            if coverage < 0.9:
                raise ValueError(f"{label}: outline covers only {coverage:.1%} of the edge")
            boxes.append((width, height, bottom - 1))
            colors.update(frame_colors)
            min_margin = min(min_margin, margin)
            min_outline = min(min_outline, coverage)
        if len({bytes(frame.pixels) for frame in frames}) != len(frames):
            raise ValueError(f"{key}: duplicate frames")
        offsets = [(dx, dy) for dx in range(-2, 3) for dy in range(-2, 3)]
        pairs = (zip(silhouettes[::2], silhouettes[1::2]) if key == "gems" else
                 zip(silhouettes, silhouettes[1:] + silhouettes[:1]))
        for first, second in pairs:
            if key == "gems" and first != second:
                raise ValueError("A gem highlight changes its silhouette")
            for origin, target in ((first, second), (second, first)):
                if any(not any((x + dx, y + dy) in target for dx, dy in offsets)
                       for x, y in origin - target):
                    raise ValueError(f"{key}: silhouette moves by more than 2 px")
        frame_count += len(frames)
        combined_colors.update(colors)
        color_list = " ".join("#" + bytes(color).hex() for color in sorted(colors))
        size_list = ", ".join(f"{w}×{h}@{y}" for w, h, y in boxes)
        rows.append(f"{key:<13} {len(colors):2} colors | {size_list} | {color_list}")
    if len(combined_colors) > 24:
        raise ValueError(f"Expected up to 24 combined colors, got {len(combined_colors)}")
    return frame_count, len(combined_colors), min_margin, min_outline, rows


def remap(frame, box, tones):
    left, top, right, bottom = box
    for y in range(top, bottom):
        for x in range(left, right):
            *rgb, alpha = frame.pixel(x, y)
            replacement = tones.get(tuple(rgb))
            if alpha and replacement is not None:
                frame.set_pixel(x, y, (*replacement, 255))


def paint(frame, color, points):
    for x, y in points:
        rgb = frame.pixel(x, y)
        if rgb[3] == 255 and rgb[:3] != INK:
            frame.set_pixel(x, y, (*color, 255))


def animate_dew(frame, phase):
    remap(frame, (14, 12, 24, 16), {LIGHT: BLUE[1], BLUE[2]: BLUE[1]})
    x, y = ((17, 15), (22, 14), (26, 15), (22, 16))[phase]
    paint(frame, BLUE[2], ((x - 2, y + 1), (x - 1, y + 1), (x + 2, y), (x + 3, y)))
    paint(frame, LIGHT, ((x - 1, y), (x, y), (x + 1, y), (x, y + 1)))
    if phase in (1, 2):
        paint(frame, BLUE[2], ((37, 17), (37, 18), (36, 18), (38, 18), (37, 19)))
        paint(frame, LIGHT if phase == 1 else BLUE[2], ((37, 18),))


def animate_magnet(frame, phase):
    coal = (16, 33, 32, 45)
    pulse = (
        {AMBER[1]: FIRE[2], FIRE[2]: FIRE[1]},
        {FIRE[2]: AMBER[1]},
        {AMBER[1]: LIGHT, FIRE[2]: AMBER[1], FIRE[1]: FIRE[2]},
        {},
    )
    remap(frame, coal, pulse[phase])
    spark_x = (10, 11, 37, 36)[phase]
    paint(frame, BLUE[2], ((spark_x, 34), (spark_x - 1, 35),
                           (spark_x + 1, 35), (spark_x, 36)))
    paint(frame, LIGHT, ((spark_x, 35),))


def animate_rage(frame, phase):
    remap(frame, (17, 29, 34, 41), {
        FIRE[2]: FIRE[0], AMBER[1]: FIRE[0], LIGHT: FIRE[0],
    })
    for x, origin_y, offset in ((22, 38, 0), (28, 31, 2), (31, 38, 1)):
        age = (phase + offset) % 4
        y = origin_y - age
        if age in (1, 2):
            paint(frame, RED, ((x - 1, y), (x + 1, y), (x, y + 1)))
            paint(frame, FIRE[2], ((x, y - 1),))
        paint(frame, (RED, FIRE[2], AMBER[1], RED)[age], ((x, y),))
    paint(frame, STEEL[2] if phase == 3 else LIGHT, ((14, 28), (15, 27), (16, 26)))
    if phase == 1:
        paint(frame, LIGHT, ((15, 29), (16, 28), (17, 27)))


def animate_cracker(frame, phase):
    remap(frame, (0, 15, CELL, CELL), {FIRE[2]: AMBER[1]})
    remap(frame, (35, 3, 44, 11), {LIGHT: FIRE[2], AMBER[1]: FIRE[2]})
    x, y = ((38, 9), (39, 8), (40, 8), (39, 9))[phase]
    paint(frame, AMBER[1], ((x - 1, y), (x + 1, y), (x, y + 1), (x, y - 1)))
    paint(frame, LIGHT if phase in (1, 2) else AMBER[1], ((x, y),))


def animate_slowtime(frame, phase):
    dark, blue, pale = BLUE
    remap(frame, (18, 19, 30, 25), {dark: STEEL[1], blue: pale})
    remap(frame, (18, 28, 30, 38), {dark: STEEL[1], blue: pale})
    # The upper sand is a tapering band. Only the area inside the glass is filled.
    upper = ((19, 27), (19, 27), (20, 26), (21, 26), (22, 25), (23, 24))
    for y, (left, right) in enumerate(upper[phase:], 19 + phase):
        paint(frame, blue, ((x, y) for x in range(left, right + 1)))
        paint(frame, dark, ((right, y),))
    # The lower sand grows from the floor into a shallow mound.
    piles = (
        ((35, 22, 25), (36, 21, 26), (37, 19, 28)),
        ((34, 22, 25), (35, 21, 26), (36, 20, 27), (37, 19, 28)),
        ((33, 22, 25), (34, 21, 26), (35, 20, 27), (36, 19, 28), (37, 18, 29)),
        ((32, 23, 25), (33, 22, 26), (34, 21, 27), (35, 20, 28),
         (36, 19, 29), (37, 18, 29)),
    )
    for y, left, right in piles[phase]:
        paint(frame, blue, ((x, y) for x in range(left, right + 1)))
        paint(frame, dark, ((right, y),))
    paint(frame, dark, ((23, y) for y in range(24, 33)))
    paint(frame, blue, ((23, y) for y in range(24 + phase, 33, 4)))
    paint(frame, LIGHT, ((23, 24 + phase),))


def animate_feather(frame, phase):
    x, y = ((18, 31), (23, 26), (29, 21), (24, 25))[phase]
    paint(frame, BLUE[2], ((x, y + 1), (x + 1, y), (x + 2, y - 1)))
    paint(frame, LIGHT, ((x, y), (x + 1, y - 1), (x + 2, y - 2)))
    # Displace the free end while the shaft at the bottom stays planted.
    displacement, limit = ((0, 0), (1, 12), (1, 18), (1, 12))[phase]
    result = Image.blank(CELL, CELL)
    for x, y in opaque_points(frame, 255):
        result.set_pixel(x + (displacement if y < limit else 0), y, frame.pixel(x, y))
    for x, y in edge_points(opaque_points(result, 255)):
        result.set_pixel(x, y, (*INK, 255))
    return result


def animate_chest(frame, phase):
    center = (20, 24, 27, 23)[phase]
    for y in range(24, 29):
        for x in range(12, 32):
            if frame.pixel(x, y) == (*LIGHT, 255):
                bright = abs(x - center) <= (2 if phase == 0 else 4)
                frame.set_pixel(x, y, (*(LIGHT if bright else AMBER[1]), 255))


def animate_star(frame, phase):
    pale = GOLD[2]
    facet_shimmer = (
        ((18, 7, 28, 22), {pale: AMBER[1]}),
        ((21, 7, 32, 18), {pale: LIGHT}),
        ((26, 19, 44, 25), {AMBER[1]: pale, GOLD[1]: AMBER[1]}),
        ((12, 29, 23, 41), {AMBER[1]: pale, pale: LIGHT}),
    )
    remap(frame, *facet_shimmer[phase])


ANIMATORS = (
    animate_dew, animate_magnet, animate_rage, animate_cracker,
    animate_slowtime, animate_feather, animate_chest, animate_star,
)


def main():
    strips = {}
    bases = build_item_bases()
    for (key, base), animate in zip(bases.items(), ANIMATORS):
        frames = []
        for phase in range(4):
            frame = base.copy()
            result = animate(frame, phase)
            frames.append(frame if result is None else result)
        strips[f"item_{key}"] = frames
    gems = [frame for tier, (height, ramp) in enumerate(GEMS)
            for frame in gem_frames(tier, height, ramp)]
    strips["gems"] = gems
    frame_count, colors, padding, outline, rows = validate(strips)
    metadata = make_metadata(strips)
    for key, frames in strips.items():
        pack(frames).save(OUT / metadata[key]["file"])
    (OUT / "items123.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    SHOTS.mkdir(exist_ok=True)
    make_check(list(strips.values())[:-1], gems).save(SHOTS / "items123-check.png")
    print("out/item_*.png: 8 × 192×48 | out/gems.png: 384×48 | out/items123.json")
    print("Source sheets: _generated/items123_a.png, _generated/items123_b.png")
    print("Contact sheet: shots/items123-check.png")
    print("Report: REPORT-items123.md")
    print(f"{frame_count} cells | {colors} combined colors | alpha 0/255 | "
          f"min padding {padding}px | min outline {outline:.0%}")
    for row in rows:
        print(row)


if __name__ == "__main__":
    main()
