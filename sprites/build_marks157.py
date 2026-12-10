#!/usr/bin/env python3
"""Build the quick command marks for Issue #157 from their ImageGen sources."""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_sprites import Image, connected_components
from build_icons121 import (
    FIRE, GOLD, HUD, INK, LIGHT, NEIGHBORS, PALETTE, RED, STEEL,
    draw_index, grayscale, nearest_color, opaque_points,
)


ROOT = Path(__file__).resolve().parent
CELL = 32
GRASS = (28, 42, 28, 255)
RINGS = ("4fc3f7", "ff8a65", "81c784", "ffd54f")
# Target dimensions before replacing the generated rim with a one-pixel outline.
MARKS = (
    ("here", (28, 25), (*GOLD, LIGHT), 1),
    ("help", (27, 27), (*STEEL[1:], FIRE[0], RED, LIGHT), 1),
    ("gather", (26, 28), (*STEEL[1:], LIGHT), 4),
)


def fit_mark(source, size, ramp):
    # Crop away excess transparency and sample once on the final pixel grid.
    source = source.crop(*source.alpha_bbox(159)).resize_nearest(*size)
    fill = {}
    for x, y in opaque_points(source, 160):
        color = nearest_color(source.pixel(x, y)[:3], (INK, *ramp))
        if color != INK:
            fill[x, y] = color

    # Remove isolated pixels from the generation while keeping the center dot.
    fill = {point: fill[point] for part in connected_components(set(fill))
            if len(part) >= 3 for point in part}
    frame = Image.blank(CELL, CELL)
    xs, ys = zip(*fill)
    left = (CELL - 1 - min(xs) - max(xs)) // 2
    top = (CELL - 1 - min(ys) - max(ys)) // 2
    for x, y in fill:
        for dx, dy in NEIGHBORS:
            if (x + dx, y + dy) not in fill:
                frame.set_pixel(left + x + dx, top + y + dy, (*INK, 255))
        frame.set_pixel(left + x, top + y, (*fill[x, y], 255))
    return frame


def validate(marks):
    used = set()
    for (name, _, _, expected_parts), mark in zip(MARKS, marks):
        if set(mark.pixels[3::4]) != {0, 255}:
            raise ValueError(f"{name}: expected binary alpha")
        left, top, right, bottom = mark.alpha_bbox()
        width, height = right - left, bottom - top
        padding = min(left, top, CELL - right, CELL - bottom)
        if not (24 <= width <= 28 and 24 <= height <= 28 and padding >= 2):
            raise ValueError(f"{name}: invalid bounds {mark.alpha_bbox()}")
        solid = opaque_points(mark, 255)
        colors = {mark.pixel(x, y)[:3] for x, y in solid}
        if len(colors) > 8 or not colors <= set(PALETTE):
            raise ValueError(f"{name}: invalid colors {colors}")
        edge = {(x, y) for x, y in solid
                if any((x + dx, y + dy) not in solid for dx, dy in NEIGHBORS)}
        if any(mark.pixel(x, y)[:3] != INK for x, y in edge):
            raise ValueError(f"{name}: missing dark outline")
        for size in (16, CELL):
            scaled = mark.resize_nearest(size, size)
            solid = opaque_points(scaled, 255)
            fill = {point for point in solid if scaled.pixel(*point)[:3] != INK}
            if any(len(connected_components(points)) != expected_parts for points in (solid, fill)):
                raise ValueError(f"{name}: expected {expected_parts} visible parts at {size}px")
        used.update(colors)
        print(f"{name}: {width}×{height}, {len(colors)} colors, "
              f"min padding {padding}px, outlined edge {len(edge)}/{len(edge)}px")
    return used


def draw_ring(image, center_x, center_y, color):
    radius, thickness = 18, 3
    for y in range(-radius, radius + 1):
        for x in range(-radius, radius + 1):
            if (radius - thickness) ** 2 < x * x + y * y <= radius ** 2:
                image.set_pixel(center_x + x, center_y + y, color)


def make_check(marks):
    pitch, row_height, gap, header = 48, 59, 8, 17
    panel_width = pitch * len(marks)
    rows = [(GRASS, None), (HUD, None),
            *((GRASS, (*bytes.fromhex(color), 255)) for color in RINGS)]
    board = Image.blank(3 * panel_width + 4 * gap,
                        header + len(rows) * (row_height + 2) + gap, (*INK, 255))
    for panel, size in enumerate((16, CELL, 16)):
        left = gap + panel * (panel_width + gap)
        draw_index(board, size, left + (panel_width - 7) // 2, 6)
        for row, (background, ring) in enumerate(rows):
            tile = Image.blank(panel_width, row_height, background)
            for index, mark in enumerate(marks):
                center_x = index * pitch + pitch // 2
                center_y = row_height // 2
                if ring is not None:
                    draw_ring(tile, center_x, 20, ring)
                    center_y = 36
                tile.paste(mark.resize_nearest(size, size),
                           center_x - size // 2, center_y - size // 2)
            board.paste(grayscale(tile) if panel == 2 else tile,
                        left, header + row * (row_height + 2))
    return board


def main():
    marks = [fit_mark(Image.load(ROOT / "_generated" / f"marks157_{name}.png"), size, ramp)
             for name, size, ramp, _ in MARKS]
    colors = validate(marks)
    atlas = Image.blank(len(marks) * CELL, CELL)
    for index, mark in enumerate(marks):
        atlas.paste(mark, index * CELL, 0)
    atlas.save(ROOT / "out" / "marks.png")
    make_check(marks).save(ROOT / "shots" / "marks157-check.png")
    print(f"{atlas.width}×{atlas.height} | {len(marks)} marks | {len(colors)} colors | alpha 0/255")


if __name__ == "__main__":
    main()
