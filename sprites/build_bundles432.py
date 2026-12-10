#!/usr/bin/env python3
"""Build the Candlekeeper's bundle atlas and check sheet from ImageGen PNGs."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_icons121 import draw_index, grayscale, nearest_color, opaque_points, swatches
from build_shop139 import HUD, INK, NEIGHBORS, PANEL, outlined, sprite_metrics
from build_sprites import Image, connected_components


ROOT = Path(__file__).resolve().parent
CELL = 32
RARITIES = ("soot", "candle", "flame", "star")
ORDER = (
    "bundle:0", "bundle:1", "bundle:2", "bundle:3",
    *(f"seal:{name}" for name in RARITIES),
    *(f"flame:{name}" for name in RARITIES),
    "tablet:open", "tablet:done", "candle:off", "candle:on",
)

PAPER = swatches("6e6250 a8977a cdbf9f")
BONE = swatches("a8977a e8dcc0")
SOOT = swatches("5f6378 8d92ad")
FIRE = swatches("b85a1f ff8a3d ffc27a")
STAR = swatches("d9c9a8 fff4e0")
WOOD = swatches("322820 4a3b2c 6b5640")
IRON = swatches("3a3d52")
TWINE, = swatches("7a6a52")
PALETTE = {INK, *PAPER, *BONE, *SOOT, *FIRE, *STAR, *WOOD, *IRON, TWINE}
PARCEL_SEAL = (11, 12)
TABLET_SEAL = (10, 12)
CORD_BREAK = {(x, y) for x in range(8, 12) for y in range(16, 22)}
EMBERS = {(9, 18), (10, 18), (9, 19)}


def load_sheet(name, rows):
    sheet = Image.load(ROOT / "_generated" / f"bundles432_{name}.png")
    return [
        sheet.crop(column * sheet.width // 2, row * sheet.height // rows,
                   (column + 1) * sheet.width // 2, (row + 1) * sheet.height // rows)
        for row in range(rows) for column in range(2)
    ]


def sample(source, size, ramp, *, keep_detached=False):
    """Sample the middle of each destination pixel, keeping only opaque artwork."""
    left, top, right, bottom = source.alpha_bbox(159)
    width, height = size
    pixels = {}
    for y in range(height):
        sy = top + (2 * y + 1) * (bottom - top) // (2 * height)
        for x in range(width):
            sx = left + (2 * x + 1) * (right - left) // (2 * width)
            *rgb, alpha = source.pixel(sx, sy)
            if alpha >= 160:
                pixels[x, y] = nearest_color(rgb, (INK, *ramp))
    if keep_detached:
        return pixels
    main = max(connected_components(set(pixels)), key=len)
    left = min(x for x, _ in main)
    top = min(y for _, y in main)
    return {(x - left, y - top): pixels[x, y] for x, y in main}


def wax_disk(source):
    """Separate the disc from the generated spark or flame above it."""
    # The disc intersects the middle of its quadrant. Scan vertically until
    # a gap separates the disc from any detached mark outside its bounds.
    left, top, right, bottom = source.alpha_bbox(159)
    middle = (top + bottom) // 2
    center = (left + right) // 2
    band = source.crop(center - 18, top, center + 18, middle)
    rows = [any(band.pixel(x, y)[3] >= 160 for x in range(band.width))
            for y in range(band.height)]
    disc_top = top + max((y + 1 for y, occupied in enumerate(rows) if not occupied), default=0)
    return source.crop(left, disc_top, right, bottom)


def sprite(pixels, origin=(0, 0), silhouette=None):
    """Place palette pixels and keyline the four-connected transparent edge."""
    frame = Image.blank(CELL, CELL)
    shape = pixels if silhouette is None else silhouette
    for x, y in shape:
        edge = any((x + dx, y + dy) not in shape for dx, dy in NEIGHBORS)
        color = INK if edge else pixels.get((x, y), shape[x, y])
        frame.set_pixel(x + origin[0], y + origin[1], (*color, 255))
    return frame


def effect(pixels, origin):
    """Extend the contour where the entire generated detail is only a few pixels."""
    return outlined({(x + origin[0], y + origin[1]): color for (x, y), color in pixels.items()})


def cross(x, y, radius=1):
    return {(x + offset, y) for offset in range(-radius, radius + 1)} | {
        (x, y + offset) for offset in range(-radius, radius + 1)
    }


def build_seals(sources):
    soot = sample(sources[0], (19, 19), SOOT)
    bone = sample(sources[1], (19, 19), BONE)
    orange = sample(wax_disk(sources[2]), (19, 19), FIRE)
    # The right-hand sparks in the generated image sit apart from the disc.
    white_source = sources[3]
    left, top, right, bottom = white_source.alpha_bbox(159)
    white_disk = white_source.crop(left + 15, top + 16, right - 16, bottom)
    white = sample(white_disk, (19, 19), STAR)

    # Work on the actual 32px grid so the 3×3 centre survives 16px sampling.
    for y in range(6, 15):
        for x in range(6, 15):
            if white.get((x, y)) == INK:
                white[x, y] = STAR[1]
    white.update(dict.fromkeys(cross(10, 10, 2), BONE[0]))
    white.update(dict.fromkeys(cross(10, 10), INK))

    origin = (6, 6)
    seals = [
        sprite(soot, origin),
        sprite(bone, origin, {point: BONE[0] for point in soot}),
        sprite(orange, origin),
        sprite(white, origin),
    ]
    tip = {(0, 0): FIRE[0], (0, 1): FIRE[1], (1, 1): FIRE[2]}
    seals[2].paste(effect(tip, (15, 3)), 0, 0)
    sparks = {(0, 4): STAR[0], (20, 0): STAR[1], (21, 17): STAR[1]}
    seals[3].paste(effect(sparks, (5, 5)), 0, 0)
    return seals


def resized_seal(seal, size):
    scaled = seal.crop(*seal.alpha_bbox()).resize_nearest(size, size)
    colors = {point: scaled.pixel(*point)[:3] for point in opaque_points(scaled, 255)}
    return sprite(colors).crop(0, 0, size, size)


def build_bundles(sources, overlays, seal):
    paper = sprite(sample(sources[0], (28, 17), (*PAPER, WOOD[1])), (2, 8))
    opened = sprite(sample(sources[1], (28, 17), (*PAPER, *WOOD)), (2, 8))

    cord = Image.blank(CELL, CELL)
    twine = sample(overlays[0], (24, 12), (TWINE, PAPER[0]))
    strands = {point for point, color in twine.items() if color != INK}
    for x, y in strands:
        point = (x + 4, y + 10)
        if paper.pixel(*point)[:3] != INK and paper.pixel(*point)[3] == 255:
            color = TWINE if (x, y + 1) in strands else WOOD[1]
            cord.set_pixel(*point, (*color, 255))

    stamp = resized_seal(seal, 9)
    closed = paper.copy()
    closed.paste(cord, 0, 0)
    closed.paste(stamp, *PARCEL_SEAL)

    burning = cord.copy()
    for x, y in CORD_BREAK:
        burning.set_pixel(x, y, (0, 0, 0, 0))
    for x, y in EMBERS:
        burning.set_pixel(x, y, (*FIRE[1], 255))
    torn = paper.copy()
    torn.paste(burning, 0, 0)
    torn.paste(stamp, *PARCEL_SEAL)

    melted = paper.copy()
    wax = sprite(sample(overlays[1], (8, 11), BONE), (12, 12))
    melted.paste(wax, 0, 0)
    return [closed, torn, melted, opened], paper, cord, burning, stamp, wax


def build_flames(sources):
    sizes = ((15, 11), (9, 15), (14, 19), (15, 23))
    ramps = (SOOT, BONE, FIRE, (*STAR, BONE[0], BONE[1]))
    frames = []
    for index, (source, (width, height), ramp) in enumerate(zip(sources, sizes, ramps)):
        pixels = sample(source, (width, height), ramp, keep_detached=index == 3)
        origin = ((CELL - width) // 2, 30 - height)
        if index == 3:
            # Keep the generated flame and align the separate spark to a crisp cross.
            main = max(connected_components(set(pixels)), key=len)
            frame = sprite({point: pixels[point] for point in main}, origin)
            frame.paste(effect(dict.fromkeys(cross(0, 0), STAR[1]), (22, 10)), 0, 0)
        else:
            frame = sprite(pixels, origin)
        frames.append(frame)
    return frames


def build_board(sources, overlays, seal):
    opened = sprite(sample(sources[0], (26, 22), (*WOOD, *SOOT)), (3, 5))
    mark = resized_seal(seal, 12)
    done = opened.copy()
    done.paste(mark, *TABLET_SEAL)

    body = sprite(sample(sources[1], (16, 23), (*BONE, *SOOT, *IRON)), (8, 6))
    # The generated wick is at x=14. The same wax, wick and iron layer sits
    # in front of both effects so the compared pixels stay fixed.
    smoke = sample(overlays[3], (2, 3), SOOT, keep_detached=True)
    smoke = {point: SOOT[0] if color == INK else color for point, color in smoke.items()}
    unlit = effect(smoke, (13, 3))
    flame = sample(overlays[2], (5, 7), FIRE)
    lit = sprite(flame, (12, 1))
    unlit.paste(body, 0, 0)
    lit.paste(body, 0, 0)
    return [opened, done, unlit, lit], mark, body


def validate(frames, paper, cords, stamp, wax, mark, body):
    if len(frames) != len(ORDER):
        raise ValueError(f"Expected {len(ORDER)} cells")
    palette = set()
    max_colors = 0
    min_padding = CELL
    for index, (key, frame) in enumerate(zip(ORDER, frames)):
        bounds, padding, colors = sprite_metrics(frame)
        if len(colors) > 8 or not colors <= PALETTE:
            raise ValueError(f"{key}: invalid palette")
        if index in (0, 1, 2, 3, 12, 13, 14, 15) and not 24 <= max(bounds) <= 28:
            raise ValueError(f"{key}: invalid bounds {bounds}")
        palette.update(colors)
        max_colors = max(max_colors, len(colors))
        min_padding = min(min_padding, padding)
        print(f"{index:02} {key:12} {bounds[0]}×{bounds[1]}  colors={len(colors)}  padding={padding}")

    if len(palette) > 24:
        raise ValueError("Atlas uses more than 24 colors")
    if len({frames[i].alpha_bbox() for i in range(4)}) != 1:
        raise ValueError("The parcel changed its anchor or overall bounds")
    if opaque_points(frames[4], 255) != opaque_points(frames[5], 255):
        raise ValueError("Soot and Candle do not have the same seal silhouette")
    if [frame.alpha_bbox()[3] for frame in frames[8:12]] != [30] * 4:
        raise ValueError("Rarity flames must share their bottom row")
    if [frame.alpha_bbox()[3] - frame.alpha_bbox()[1] for frame in frames[8:12]] != [11, 15, 19, 23]:
        raise ValueError("Invalid rarity flame heights")

    def changed(before, after):
        return {(x, y) for y in range(CELL) for x in range(CELL)
                if before.pixel(x, y) != after.pixel(x, y)}

    stamp_mask = {(x + PARCEL_SEAL[0], y + PARCEL_SEAL[1]) for x, y in opaque_points(stamp, 255)}
    cord_changes = changed(*frames[:2])
    if not cord_changes <= CORD_BREAK or cord_changes & stamp_mask or not EMBERS <= cord_changes:
        raise ValueError("The closed parcel changed outside the break in the cord")
    for frame, overlay in zip(frames[:3], (*cords, wax)):
        mask = opaque_points(overlay, 255)
        if overlay is not wax:
            mask |= stamp_mask
        if changed(paper, frame) - mask:
            raise ValueError("Paper moved between closed parcel frames")
    tablet_changes = changed(frames[12], frames[13])
    mark_mask = {(x + TABLET_SEAL[0], y + TABLET_SEAL[1]) for x, y in opaque_points(mark, 255)}
    if not tablet_changes or not tablet_changes <= mark_mask:
        raise ValueError("The tag changed outside the recessed seal")
    flame_changes = changed(frames[14], frames[15])
    if not flame_changes or flame_changes & opaque_points(body, 255):
        raise ValueError("The candle body changed")
    print(f"atlas: {len(palette)} colors, max {max_colors}/cell, min {min_padding}px padding")


def make_check(frames):
    rows = (
        (16, False, HUD), (32, False, HUD), (64, False, HUD),
        (32, True, HUD), (32, False, PANEL), (16, True, HUD),
        (64, False, HUD),
    )
    pitch = 70
    shot = Image.blank(16 * pitch + 16, sum(size + 20 for size, *_ in rows) + 10, HUD)
    top = 5
    for row_index, (size, gray, backdrop) in enumerate(rows):
        row = Image.blank(shot.width, size + 17, backdrop)
        items = frames[:4] if row_index == len(rows) - 1 else frames
        left = (row.width - len(items) * pitch) // 2
        for index, frame in enumerate(items):
            icon = frame.resize_nearest(size, size)
            center = left + index * pitch + pitch // 2
            row.paste(grayscale(icon) if gray else icon, center - size // 2, 3)
            draw_index(row, index, center - 3, size + 6)
        shot.paste(row, 0, top)
        top += size + 20
    return shot


def main():
    overlays = load_sheet("overlay", 2)
    seals = build_seals(load_sheet("wax", 2))
    bundles, paper, cord, burning, stamp, wax = build_bundles(load_sheet("paper", 1), overlays, seals[1])
    flames = build_flames(load_sheet("flames", 2))
    board, mark, body = build_board(load_sheet("board", 1), overlays, seals[1])
    frames = [*bundles, *seals, *flames, *board]
    validate(frames, paper, (cord, burning), stamp, wax, mark, body)

    atlas = Image.blank(CELL * len(ORDER), CELL)
    for index, frame in enumerate(frames):
        atlas.paste(frame, index * CELL, 0)
    name = "bundles432.png"
    atlas.save(ROOT / "out" / name)
    metadata = {"file": name, "cell": [CELL, CELL], "order": list(ORDER)}
    (ROOT / "out" / "bundles432.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    make_check(frames).save(ROOT / "shots" / "bundles432-check.png")


if __name__ == "__main__":
    main()
