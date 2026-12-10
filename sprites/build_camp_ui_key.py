#!/usr/bin/env python3
"""Build ImageGen UI sheets and a two-panel lobby proof without Pillow."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_sprites import Image


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"

INK, CLOTH, ROOTS, WARM, EMBER, HOT, BRIGHT, ASH, NAIL = (
    tuple(bytes.fromhex(code)) + (255,)
    for code in "0b0908 16120f 211a15 5a3a24 a8642c ff9a3c ffd08a 6b6258 b8ab90".split()
)
PALETTE = (INK, CLOTH, ROOTS, WARM, EMBER, HOT, BRIGHT, ASH, NAIL)
ARRIVE_PALETTE = (EMBER, HOT, BRIGHT, ASH)
CLEAR = (0, 0, 0, 0)
SLICES = {
    "ui_nameplate": (4, 8, 4, 8),
    "ui_closeup": (20, 20, 20, 20),
    "ui_night": (6, 12, 6, 12),
}


def source_tiles(name, columns, rows=1):
    source = Image.load(SOURCE / f"camp_ui_key_{name}.png")
    return [
        source.crop(x * source.width // columns, y * source.height // rows,
                    (x + 1) * source.width // columns, (y + 1) * source.height // rows)
        for y in range(rows) for x in range(columns)
    ]


def sample(source, width, height, *, bounds=None, palette=PALETTE):
    """Vote on coverage within each logical pixel, then snap its color to a swatch."""
    left, top, right, bottom = bounds if bounds is not None else source.alpha_bbox(127)
    grid = Image.blank(width, height)
    offsets = ((3, 3), (1, 3), (5, 3), (3, 1), (3, 5), (1, 1), (5, 1), (1, 5), (5, 5))
    for y in range(height):
        for x in range(width):
            samples = [
                source.pixel(left + (6 * x + dx) * (right - left) // (6 * width),
                             top + (6 * y + dy) * (bottom - top) // (6 * height))
                for dx, dy in offsets
            ]
            opaque = [pixel for pixel in samples if pixel[3] >= 128]
            if len(opaque) >= 4:
                nearest = min(palette, key=lambda swatch: sum(
                    (a - b) ** 2 for a, b in zip(swatch[:3], opaque[0][:3])
                ))
                grid.set_pixel(x, y, nearest)
    return grid


def line(image, y, start, end, color):
    for x in range(start, end):
        image.set_pixel(x, y, color)


def nameplates():
    ordinary, selected = source_tiles("nameplate", 2)
    scrap = sample(ordinary, 46, 12)
    chosen = sample(selected, 46, 12)
    base = Image.blank(48, 16)
    for y in range(scrap.height):
        for x in range(scrap.width):
            if scrap.pixel(x, y)[3]:
                base.set_pixel(x + 1, y + 2, CLOTH)
    for y in range(3, 14):
        line(base, y, 8, 40, CLOTH)
    base.set_pixel(4, 3, NAIL)
    base.set_pixel(4, 4, ASH)

    # Register both states to the same scrap and keep the firelight on its bottom pixel.
    frames = []
    for source in (scrap, chosen):
        frame = base.copy()
        rim = BRIGHT if source.pixel(23, 11) in (HOT, BRIGHT) else WARM
        line(frame, 13, 5, 43, rim)
        frames.append(frame)
    return frames


def closeup():
    tiles = source_tiles("closeup", 2, 2)
    frame = Image.blank(64, 64)
    line(frame, 62, 15, 46, ROOTS)
    sizes = ((18, 19), (19, 15), (19, 18), (19, 14))
    positions = ((1, 1), (44, 1), (1, 45), (44, 50))
    # Reconnect thin twigs interrupted by sampling and pick out the fire-facing tips.
    repairs = (
        ((8, 2, ROOTS), (9, 8, ROOTS), (5, 7, ROOTS), (11, 3, ROOTS),
         (12, 3, ROOTS), (13, 3, ROOTS), (14, 3, ROOTS),
         (3, 10, WARM), (2, 11, WARM), (1, 13, WARM)),
        ((15, 1, ROOTS), (4, 5, WARM), (5, 5, WARM)),
        ((3, 3, ROOTS), (3, 4, ROOTS), (6, 4, ROOTS), (13, 16, ROOTS),
         (1, 8, WARM), (1, 9, WARM), (0, 13, WARM), (5, 15, WARM),
         (7, 16, WARM), (8, 16, WARM), (14, 16, ROOTS)),
        ((4, 12, ROOTS), (16, 5, ROOTS), (8, 11, ROOTS), (1, 12, WARM), (2, 12, WARM)),
    )
    for tile, size, (left, top), edits in zip(tiles, sizes, positions, repairs):
        branch = sample(tile, *size)
        for y in range(branch.height):
            for x in range(branch.width):
                pixel = branch.pixel(x, y)
                if pixel[3]:
                    branch.set_pixel(x, y, INK if pixel == INK else ROOTS)
        for x, y, color in edits:
            branch.set_pixel(x, y, color)
        frame.paste(branch, left, top)
    return [frame]


def night_buttons():
    ordinary, hovered, depressed = source_tiles("night", 3)
    coal = sample(ordinary, 64, 18)
    live = sample(hovered, 64, 22)
    dim = sample(depressed, 64, 18)
    body = Image.blank(64, 24)
    for y in range(coal.height):
        for x in range(coal.width):
            pixel = coal.pixel(x, y)
            if pixel[3]:
                body.set_pixel(x, y + 3, EMBER if pixel in (EMBER, HOT, BRIGHT) else INK)

    # The long edges and the text field must agree across the horizontal slice seams.
    for y in range(body.height):
        color = CLEAR
        if 7 <= y <= 18:
            color = EMBER
        elif y in (6, 19):
            color = INK
        line(body, y, 12, 52, color)
    for x, y, color in ((11, 6, INK), (52, 6, INK), (11, 7, EMBER), (52, 7, EMBER),
                        (10, 18, EMBER), (11, 18, EMBER), (52, 18, EMBER), (53, 18, EMBER),
                        (52, 19, INK), (53, 19, INK), (52, 20, CLEAR), (53, 20, CLEAR)):
        body.set_pixel(x, y, color)

    # Hand-register the sampled coal accents to the bottom-left tip of the shared body.
    rim = ((4, 15), (3, 16), (4, 16), (5, 16), (5, 17), (6, 17),
           (7, 17), (7, 18), (8, 18), (9, 18), (10, 18), (11, 18))
    highlights = {(5, 17), (7, 18)}
    normal, hover = body.copy(), body.copy()
    pressed = Image.blank(64, 24)
    pressed.paste(body, 0, 1)
    for x, y in rim:
        normal.set_pixel(x, y, BRIGHT if (x, y) in highlights else HOT)
        hover.set_pixel(x, y, BRIGHT if (x, y) in highlights else HOT)
        pressed.set_pixel(x, y + 1, WARM if dim.pixel(x, y - 3) in (WARM, EMBER) else CLOTH)
    for x, y in ((5, 15), (6, 16), (7, 16), (8, 17), (9, 17), (10, 17), (11, 17)):
        hover.set_pixel(x, y, HOT)
    # Each source spark is reduced to one logical pixel outside the button outline.
    for x, y, sx, sy in ((2, 3, 2, 4), (6, 1, 6, 0), (9, 2, 9, 1)):
        hover.set_pixel(x, y, BRIGHT if live.pixel(sx, sy) == BRIGHT else HOT)
    return [normal, hover, pressed]


def arrival_flashes():
    # All four quadrants use the same origin (308, 550), at 16 source pixels per art pixel.
    # Tight per-frame crops would inflate the fading embers and move the ground line.
    edits = (
        ((15, 11, CLEAR), (12, 13, CLEAR), (21, 13, CLEAR), (13, 15, ASH)),
        ((8, 2, CLEAR), (9, 3, CLEAR), (20, 2, CLEAR), (24, 5, CLEAR),
         (25, 6, CLEAR), (7, 6, CLEAR), (4, 9, CLEAR), (13, 14, ASH),
         (15, 13, ASH), (17, 14, ASH), (2, 15, CLEAR), (27, 15, CLEAR)),
        ((9, 2, CLEAR), (16, 0, HOT)),
        ((24, 3, EMBER), (15, 9, EMBER)),
    )
    frames = []
    for tile, repairs in zip(source_tiles("arrive", 2, 2), edits):
        frame = sample(tile, 32, 16, bounds=(52, 294, 564, 550), palette=ARRIVE_PALETTE)
        for x, y, color in repairs:
            frame.set_pixel(x, y, color)
        frames.append(frame)
    return frames


def nine_slice(cell, margins, width, height):
    top, right, bottom, left = margins
    xs = (0, left, cell.width - right, cell.width)
    ys = (0, top, cell.height - bottom, cell.height)
    dx = (0, left, width - right, width)
    dy = (0, top, height - bottom, height)
    scaled = Image.blank(width, height)
    for row in range(3):
        for column in range(3):
            part = cell.crop(xs[column], ys[row], xs[column + 1], ys[row + 1])
            part_width = dx[column + 1] - dx[column]
            part_height = dy[row + 1] - dy[row]
            scaled.paste(part.resize_nearest(part_width, part_height), dx[column], dy[row])
    return scaled.resize_nearest(width * 2, height * 2)


def paste_world(scene, world, name, pose, scale, x, y):
    spec = world[name]
    width, height = spec["cell"]
    ax, ay = spec["anchor"]
    cell = Image.load(OUT / spec["file"]).crop(pose * width, 0, (pose + 1) * width, height)
    scene.paste(cell.resize_nearest(width * scale, height * scale), x - ax * scale, y - ay * scale)


def make_check(sheets):
    width, height = 1280, 1040
    scene = Image.blank(width, height, (12, 15, 13, 255))
    ground = Image.load(OUT / "ground.png")
    # Dim the ground uniformly against the night base so the thin roots read over grass.
    subdued = Image.blank(ground.width, ground.height, (12, 15, 13, 255))
    for i, alpha in enumerate(ground.pixels[3::4]):
        ground.pixels[4 * i + 3] = 100 * alpha // 255
    subdued.paste(ground, 0, 0)
    tile = subdued.resize_nearest(subdued.width * 2, subdued.height * 2)
    for y in range(0, height, tile.height):
        for x in range(0, width, tile.width):
            scene.paste(tile, x, y)

    world = json.loads((OUT / "manifest.json").read_text(encoding="utf-8"))
    paste_world(scene, world, "campfire", 1, 2, 370, 439)
    # name, pose, anchor x/y, plate state, width/height in art pixels
    group = (
        ("herald", 0, 166, 220, 0, 60, 16),
        ("ranger", 2, 374, 207, 0, 60, 16),
        ("stormcaller", 0, 580, 218, 1, 60, 16),
        ("spearmaiden", 1, 108, 432, 0, 60, 16),
        ("alchemist", 1, 636, 435, 0, 60, 16),
        ("smith", 0, 152, 662, 0, 120, 20),
        ("knight", 1, 369, 664, 0, 60, 16),
        ("witch", 0, 584, 651, 1, 120, 20),
    )
    for name, pose, x, y, state, art_width, art_height in group:
        paste_world(scene, world, name, pose, 2, x, y)
        plate = nine_slice(sheets["ui_nameplate"][state], SLICES["ui_nameplate"], art_width, art_height)
        scene.paste(plate, x - art_width, y + 8)

    frame = nine_slice(sheets["ui_closeup"][0], SLICES["ui_closeup"], 215, 245)
    scene.paste(frame, 802, 48)
    paste_world(scene, world, "witch", 0, 3, 1017, 526)
    for index, cell in enumerate(sheets["ui_night"]):
        button = nine_slice(cell, SLICES["ui_night"], 120, 28)
        scene.paste(button, 897, 560 + 70 * index)

    # Four successive exposures at the same ground anchor beneath the witch.
    ground_y = 1016
    for x, cell in zip((244, 508, 772, 1036), sheets["ui_arrive"]):
        paste_world(scene, world, "witch", 0, 2, x, ground_y)
        flash = cell.resize_nearest(cell.width * 2, cell.height * 2)
        scene.paste(flash, x - flash.width // 2, ground_y - flash.height)

    check = Image.blank(width, 2 * height)
    check.paste(scene, 0, 0)
    gray = scene.copy()
    for offset in range(0, len(gray.pixels), 4):
        r, g, b = gray.pixels[offset:offset + 3]
        value = (2126 * r + 7152 * g + 722 * b + 5000) // 10000
        gray.pixels[offset:offset + 3] = bytes((value, value, value))
    check.paste(gray, 0, height)
    return check


def main():
    builders = (
        ("ui_nameplate", 48, nameplates),
        ("ui_closeup", 64, closeup),
        ("ui_night", 64, night_buttons),
        ("ui_arrive", 32, arrival_flashes),
    )
    sheets = {}
    metadata = {}
    colors = set()
    for name, width, build in builders:
        filename = f"{name}.png"
        path = OUT / filename
        reuse = name in SLICES and path.is_file()
        if reuse:
            strip = Image.load(path)
            if strip.width % width:
                raise ValueError(f"{name}: strip width must be a multiple of {width}")
            cells = [strip.crop(x, 0, x + width, strip.height) for x in range(0, strip.width, width)]
        else:
            cells = build()
            strip = Image.blank(width * len(cells), cells[0].height)
            for i, cell in enumerate(cells):
                strip.paste(cell, i * width, 0)

        palette = PALETTE if name in SLICES else ARRIVE_PALETTE
        used = {tuple(strip.pixels[i:i + 4]) for i in range(0, len(strip.pixels), 4)}
        if CLEAR not in used or not used - {CLEAR} or used - {CLEAR, *palette}:
            raise ValueError(f"{name}: invalid palette or alpha")
        used.remove(CLEAR)
        colors.update(used)

        if not reuse:
            strip.save(path)
        sheets[name] = cells
        print(f"{filename}: {strip.width}×{strip.height}, {len(used)} colors, {path.stat().st_size} bytes")
        metadata[name] = {"file": filename, "cell": [width, strip.height], "frames": len(cells)}
        if name in SLICES:
            metadata[name]["slice"] = list(SLICES[name])
    print(f"Shared palette: {len(colors)} opaque colors. Alpha: 0/255")
    (OUT / "ui_key.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    SHOTS.mkdir(exist_ok=True)
    make_check(sheets).save(SHOTS / "camp-ui-key-check.png")


if __name__ == "__main__":
    main()
