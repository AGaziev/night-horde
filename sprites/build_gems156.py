#!/usr/bin/env python3
"""Build the cooled XP gems, ember trail, metadata, and contact sheet."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_icons121 import GOLD, INK, LIGHT, draw_index, grayscale, nearest_color, swatches
from build_items123 import AMBER, BLUE, LEAF, PINK
from build_sprites import Image


ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
SOURCE = ROOT / "_generated"
SHOTS = ROOT / "shots"
GEM_CELL = 48
SPARK_CELL = 16
GROUND = (27, 36, 32, 255)

# The source art supplies the ember marks. Keep the original facet boundaries
# and contour underneath them so switching states never moves the gem.
FACETS = (
    dict(zip((*BLUE, LIGHT), swatches("433331 4f5356 795d4d 795d4d"))),
    dict(zip((*LEAF, LIGHT), swatches("433331 50564b 795d4d 795d4d"))),
    dict(zip((*PINK, LIGHT), swatches("433331 5e4d53 795d4d 795d4d"))),
    dict(zip((*AMBER, GOLD[1], LIGHT), swatches("55372d 725634 92734a 7d5837 92734a"))),
)
COPPER = swatches("60372f 9b452b c65a2d ff8f3a")
CRIMSON = swatches("653530 84332c a63b37 ed7042")
SOURCE_EMBER = swatches("231111 43241f a32e09 ce4202 e85301 ff9f03")
SPARK_PALETTES = (
    (INK, *swatches("472a29 9b452b d85e28 ff9c42 ffd05a")),
    (INK, *swatches("422827 723726 9b452b c65a2d dc7337")),
)


def cells(strip, size, count):
    if (strip.width, strip.height) != (size * count, size):
        raise ValueError(f"Expected {count} cells of {size}×{size} pixels")
    return [strip.crop(x, 0, x + size, size) for x in range(0, strip.width, size)]


def pack(frames, size):
    strip = Image.blank(size * len(frames), size)
    for index, frame in enumerate(frames):
        strip.paste(frame, index * size, 0)
    return strip


def center_sample(index, source_size, target_size):
    return (2 * index + 1) * source_size // (2 * target_size)


def coal_sources(sheet):
    width, height = sheet.width // 2, sheet.height // 2
    for row, column in ((0, 0), (0, 1), (1, 0), (1, 1)):
        region = sheet.crop(column * width, row * height,
                            (column + 1) * width, (row + 1) * height)
        yield region.crop(*region.alpha_bbox(159))


def heat_color(sample, gold, upper):
    red, green, blue, alpha = sample
    if alpha < 160:
        return None
    if red - green >= 40 and red - blue >= 50:
        ramp = CRIMSON if gold and not upper else COPPER
        shade = sum(red >= level for level in (120, 155, 210))
        return ramp[shade]
    if gold and not upper and red - green >= 20 and green - blue <= 12 and red > 48:
        return CRIMSON[0]
    return None


def cool_frames(hot, sources):
    frames = []
    for tier, source in enumerate(sources):
        original = hot[2 * tier]
        frame = original.copy()
        left, top, right, bottom = original.alpha_bbox()
        glint = next((x, y) for y in range(top, bottom) for x in range(left, right)
                     if original.pixel(x, y) == (*LIGHT, 255))
        sample_dy = source.height // (4 * (bottom - top))
        for y in range(top, bottom):
            sy = center_sample(y - top, source.height, bottom - top)
            source_row = [x for x in range(source.width) if source.pixel(x, sy)[3] >= 160]
            row = [x for x in range(left, right) if original.pixel(x, y)[3] == 255]
            upper = 2 * sy < source.height
            sample_dx = len(source_row) // (4 * len(row))
            for x in row:
                rgb = original.pixel(x, y)[:3]
                if rgb == INK:
                    continue
                sx = source_row[0] + center_sample(x - row[0], len(source_row), len(row))
                sample = source.pixel(sx, sy)
                if not upper:
                    # Preserve the thin fissure if it falls between pixel centers.
                    nearby = (source.pixel(px, py) for px, py in (
                        (sx - sample_dx, sy), (sx + sample_dx, sy),
                        (sx, sy - sample_dy), (sx, sy + sample_dy),
                    ))
                    sample = max((sample, *nearby), key=lambda pixel: pixel[0] - pixel[1])
                color = heat_color(sample, tier == 3, upper)
                frame.set_pixel(x, y, (*(color or FACETS[tier][rgb]), 255))

        flicker = frame.copy()
        x, y = glint
        # Keep the coal's brightest pixel visible at half the art resolution.
        x += x % 2
        y += y % 2
        for (dx, dy), color in zip(((0, 0), (1, 0), (0, 1)),
                                   (COPPER[3], COPPER[2], COPPER[1])):
            red, green, blue, alpha = frame.pixel(x + dx, y + dy)
            if alpha == 255 and (red, green, blue) != INK:
                flicker.set_pixel(x + dx, y + dy, (*color, 255))
        frames.extend((frame, flicker))
    return frames


def spark_frames(source):
    source = source.crop(*source.alpha_bbox(159))
    frames = []
    for size, colors in zip((6, 4), SPARK_PALETTES):
        samples = {
            (x, y): source.pixel(center_sample(x, source.width, size),
                                 center_sample(y, source.height, size))
            for y in range(size) for x in range(size)
        }
        shape = {point for point, pixel in samples.items() if pixel[3] >= 160}
        frame = Image.blank(SPARK_CELL, SPARK_CELL)
        offset = (SPARK_CELL - size) // 2
        for x, y in shape:
            edge = any(point not in shape for point in (
                (x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1),
            ))
            swatch = nearest_color(samples[x, y][:3], SOURCE_EMBER)
            color = INK if edge else colors[SOURCE_EMBER.index(swatch)]
            frame.set_pixel(offset + x, offset + y, (*color, 255))
        frames.append(frame)

    # Keep the orange core and two pixels of crust after the ember breaks up.
    point = Image.blank(SPARK_CELL, SPARK_CELL)
    for (x, y), color in zip(((8, 8), (9, 8), (8, 9)), swatches("bd6338 843f2b 472a29")):
        point.set_pixel(x, y, (*color, 255))
    frames.append(point)
    return frames


def crowd_tile(gem, sparks, enemies, tier):
    tile = Image.blank(192, 88, GROUND)
    positions = (
        (-5, -4), (20, 0), (43, -9), (67, -4), (93, -8), (114, -3),
        (140, -8), (166, 0), (9, 20), (35, 18), (62, 16), (119, 18),
        (145, 21), (169, 25), (-6, 48), (22, 43), (45, 54),
        (72, 60), (98, 53), (123, 43), (147, 53), (175, 51),
    )
    for index, (x, y) in enumerate(positions):
        tile.paste(enemies[(index * 5 + tier) % len(enemies)], x, y)

    anchor_x, anchor_y = 103, 44
    for step, spark in reversed(list(enumerate(sparks, start=1))):
        # A step of (6, 4) world pixels is about 7.2 px, or 14.4 art pixels.
        tile.paste(spark, anchor_x - 6 * step - 4, anchor_y + 4 * step - 4)
    tile.paste(gem, anchor_x - 12, anchor_y - 22)
    return tile


def make_check(hot, cool, sparks):
    board = Image.blank(832, 376, GROUND)
    for tier in range(4):
        x = 20 + 200 * tier
        draw_index(board, tier, x + 96, 7)
        for scale, top in ((1, 21), (2, 78)):
            size = GEM_CELL * scale
            for center, strip in ((48, hot), (144, cool)):
                frame = strip[2 * tier].resize_nearest(size, size)
                board.paste(frame, x + center - size // 2, top)

    enemies = [
        frame.resize_nearest(32, 32)
        for key in ("ghoul", "skel")
        for frame in cells(Image.load(OUT / f"{key}.png"), 64, 4)
    ]
    world_sparks = [spark.resize_nearest(8, 8) for spark in sparks]
    for tier in range(4):
        gem = cool[2 * tier + 1].resize_nearest(24, 24)
        tile = crowd_tile(gem, world_sparks, enemies, tier)
        x = 20 + 200 * tier
        board.paste(tile, x, 184)
        board.paste(grayscale(tile), x, 280)
    return board


def main():
    hot = cells(Image.load(OUT / "gems.png"), GEM_CELL, 8)
    coal = Image.load(SOURCE / "gems156_coal_src.png")
    ember = Image.load(SOURCE / "gems156_ember_src.png")
    cool = cool_frames(hot, coal_sources(coal))
    sparks = spark_frames(ember)
    board = make_check(hot, cool, sparks)
    entries = {}
    for key, frames, size, anchor in (
        ("gems_cool", cool, GEM_CELL, [24, 45]),
        ("gem_spark", sparks, SPARK_CELL, [8, 8]),
    ):
        file = f"{key}.png"
        pack(frames, size).save(OUT / file)
        entries[key] = {"file": file, "cell": [size, size], "frames": len(frames),
                        "fps": 0, "anchor": anchor}
    (OUT / "gems156.json").write_text(json.dumps(entries, indent=2) + "\n", encoding="utf-8")
    SHOTS.mkdir(exist_ok=True)
    board.save(SHOTS / "gems156-check.png")


if __name__ == "__main__":
    main()
