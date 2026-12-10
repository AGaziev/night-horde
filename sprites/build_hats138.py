#!/usr/bin/env python3
"""Transfer the ImageGen animation sheets for Issue #138 to the sprite atlas."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_bugler_shield import FONT, label
from build_sprites import Image, connected_components


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
CELL = 32
ANCHOR = (16, 30)
FRAMES = 4
HERO_CELL = 96
GROUND = (27, 36, 32, 255)
INK = (27, 20, 36, 255)
CARDINAL = ((-1, 0), (1, 0), (0, -1), (0, 1))

# Native dimensions and target swatches of the four poses in each ImageGen sheet.
SPECS = {
    "crown": (24, 10, "c99a3b 7a5520 3a2a5c ffe8a0"),
    "horns": (29, 13, "e8dcc0 a8946c 5a5a68 d0342c"),
    "feather": (24, 15, "2c3a6e 4a5c9e f4f4f0 b8c4d0"),
    "banner": (22, 26, "8a92a0 4c525e b8562e e08a50"),
    "halo": (24, 12, "fff4c0 ffd66a b08a2a"),
    "hood": (24, 20, "3a3440 5c5466 9a8fb0 c8c8d0"),
}

# Local cell coordinates. The final point is on the ground beside the fallen hero.
HERO_ANCHORS = {
    "knight": [(53, 4), (53, 4), (51, 7), (49, 11), (95, 90)],
    "witch": [(42, 4), (41, 4), (42, 4), (40, 5), (95, 87)],
    "ranger": [(52, 4), (53, 4), (52, 4), (46, 4), (0, 90)],
    "herald": [(43, 4), (44, 4), (43, 4), (41, 4), (94, 90)],
    "smith": [(49, 4), (53, 4), (48, 4), (48, 4), (2, 90)],
    "stormcaller": [(56, 4), (55, 4), (56, 4), (55, 5), (95, 90)],
    "alchemist": [(45, 4), (46, 4), (42, 5), (42, 5), (95, 86)],
    "spearmaiden": [(64, 17), (65, 17), (64, 16), (68, 17), (95, 86)],
}
FITTING_HATS = ("crown", "halo", "hood", "banner", "horns", "feather", "crown", "banner")

# Extend the existing pixel labels for the headings and hero IDs on the check sheet.
FONT.update({
    "2": (7, 1, 7, 4, 7), "4": (5, 5, 7, 1, 1),
    "A": (2, 5, 7, 5, 5), "B": (6, 5, 6, 5, 6), "F": (7, 4, 6, 4, 4),
    "G": (7, 4, 5, 5, 7), "K": (5, 5, 6, 5, 5), "M": (5, 7, 7, 5, 5),
    "T": (7, 2, 2, 2, 2), "U": (5, 5, 5, 5, 7),
    "V": (5, 5, 5, 5, 2), "Y": (5, 5, 2, 2, 2),
})


def opaque_points(image, threshold=127):
    return {(i % image.width, i // image.width)
            for i, alpha in enumerate(image.pixels[3::4]) if alpha > threshold}


def bounds(points):
    xs, ys = zip(*points)
    return min(xs), min(ys), max(xs) + 1, max(ys) + 1


def main_component(points):
    return max(connected_components(points), key=lambda group: (len(group), min(group)))


def boundary(points):
    return {(x, y) for x, y in points
            if any((x + dx, y + dy) not in points for dx, dy in CARDINAL)}


def nearest_color(pixel, palette):
    return min(palette, key=lambda color: sum((a - b) ** 2 for a, b in zip(pixel[:3], color)))


def transfer(source, component, box, width, height, palette, baseline):
    left, top, right, bottom = box
    sampled = Image.blank(width, height)
    for y in range(height):
        sy = top + (2 * y + 1) * (bottom - top) // (2 * height)
        for x in range(width):
            sx = left + (2 * x + 1) * (right - left) // (2 * width)
            if (sx, sy) in component:
                sampled.set_pixel(x, y, nearest_color(source.pixel(sx, sy), palette))

    points = main_component(opaque_points(sampled))
    edge = boundary(points)
    bottom = max(y for _, y in points)
    brim = [x for x, y in points if y == bottom]
    center = (min(brim) + max(brim) + 1) // 2

    cell = Image.blank(CELL, CELL)
    for x, y in points:
        dx = x + ANCHOR[0] - center
        dy = y + baseline - bottom
        if not (1 <= dx < CELL - 1 and 1 <= dy < CELL - 1):
            raise ValueError(f"Sprite contacts the cell edge at {dx}, {dy}")
        cell.set_pixel(dx, dy, INK if (x, y) in edge else sampled.pixel(x, y))
    return cell


def source_poses(hat):
    sheet = Image.load(SOURCE / f"hats138_{hat}.png")
    for phase in range(FRAMES):
        row, column = divmod(phase, 2)
        source = sheet.crop(column * sheet.width // 2, row * sheet.height // 2,
                            (column + 1) * sheet.width // 2, (row + 1) * sheet.height // 2)
        yield source, main_component(opaque_points(source))


def swatches_for(hat):
    return (INK, *(tuple(bytes.fromhex(value)) + (255,) for value in SPECS[hat][2].split()))


def make_frames(hat):
    width, height, _ = SPECS[hat]
    palette = swatches_for(hat)
    frames = []
    for source, component in source_poses(hat):
        box = bounds(component)
        if hat == "feather":
            # One registration box keeps the beret stationary as the feather moves.
            box = (37, 138, 569, 467)
        if hat == "hood":
            left, _, _, bottom = box
            box = (left, bottom - 472, left + 522, bottom)
        frames.append(transfer(source, component, box, width, height, palette,
                               29 if hat == "halo" else 30))
    if hat == "banner":
        # The source puts the up and down extremes next to each other.
        frames[2], frames[3] = frames[3], frames[2]
    return frames


def pack(frames):
    strip = Image.blank(CELL * FRAMES, CELL)
    for phase, frame in enumerate(frames):
        strip.paste(frame, phase * CELL, 0, alpha_blend=False)
    return strip


def fit_hat(board, hero, anchor, hat, left, top, scale=1):
    board.paste(hero.resize_nearest(HERO_CELL * scale, HERO_CELL * scale) if scale > 1 else hero,
                left, top)
    board.paste(hat.resize_nearest(CELL * scale, CELL * scale) if scale > 1 else hat,
                left + (anchor[0] - ANCHOR[0]) * scale, top + (anchor[1] - ANCHOR[1]) * scale)


def load_heroes():
    heroes = {}
    for hero in HERO_ANCHORS:
        sheet = Image.load(OUT / f"{hero}.png")
        if (sheet.width, sheet.height) != (5 * HERO_CELL, HERO_CELL):
            raise ValueError(f"Unexpected dimensions of {hero}.png")
        heroes[hero] = [sheet.crop(i * HERO_CELL, 0, (i + 1) * HERO_CELL, HERO_CELL)
                        for i in range(5)]
    return heroes


def make_check(hats, heroes):
    board = Image.blank(1200, 3400, GROUND)

    label(board, "HATS 1X", 130, 20)
    label(board, "HATS 3X", 300, 20)
    for phase in range(FRAMES):
        label(board, str(phase), 142 + phase * 39, 43)
        label(board, str(phase), 342 + phase * 100, 43)
    for row, (hat, frames) in enumerate(hats.items()):
        top = 65 + row * 104
        label(board, hat.upper(), 16, top + 39)
        for phase, frame in enumerate(frames):
            board.paste(frame, 130 + phase * 39, top + 32)
            board.paste(frame.resize_nearest(96, 96), 300 + phase * 100, top)

    label(board, "SILHOUETTES", 738, 20)
    silhouettes = Image.blank(424, 92, (220, 220, 208, 255))
    for index, poses in enumerate(hats.values()):
        silhouette = Image.blank(CELL, CELL)
        for x, y in opaque_points(poses[0]):
            silhouette.set_pixel(x, y, (0, 0, 0, 255))
        silhouettes.paste(silhouette.resize_nearest(64, 64), 8 + index * 69, 13)
    board.paste(silhouettes, 738, 55)
    for index, hat in enumerate(hats):
        caption = Image.blank(len(hat) * 12, 15)
        label(caption, hat.upper(), 0, 0)
        board.paste(caption.resize_nearest(len(hat) * 8, 10), 743 + index * 69, 155)

    label(board, "CROWD 1X", 738, 203)
    crowd_order = (
        ("knight", "crown", 0, 732, 248), ("stormcaller", "feather", 1, 838, 244),
        ("smith", "horns", 2, 944, 248), ("witch", "halo", 0, 1047, 252),
        ("herald", "banner", 3, 770, 298), ("ranger", "hood", 2, 874, 301),
        ("alchemist", "crown", 1, 980, 297), ("spearmaiden", "feather", 3, 1066, 310),
    )
    for hero, hat, phase, x, y in crowd_order:
        fit_hat(board, heroes[hero][phase], HERO_ANCHORS[hero][phase], hats[hat][phase], x, y)

    label(board, "HERO FIT 2X", 20, 714)
    for phase, caption in enumerate(("STEP 0", "STEP 1", "STEP 2", "STEP 3", "FALL")):
        label(board, caption, 39 + phase * 235, 741)
    for row, ((hero, poses), hat) in enumerate(zip(heroes.items(), FITTING_HATS)):
        top = 814 + row * 246
        label(board, f"{hero.upper()}  {hat.upper()}", 930, top - 48)
        for phase, pose in enumerate(poses):
            fit_hat(board, pose, HERO_ANCHORS[hero][phase], hats[hat][phase % FRAMES],
                    32 + phase * 235, top, scale=2)

    label(board, "ALL PAIRS 1X", 20, 2802)
    for column, hat in enumerate(hats):
        label(board, hat.upper(), 20 + column * 195, 2830)
    for index, (hero, poses) in enumerate(heroes.items()):
        phase = index % FRAMES
        row, group = divmod(index, 2)
        for column, frames in enumerate(hats.values()):
            fit_hat(board, poses[phase], HERO_ANCHORS[hero][phase], frames[phase],
                    10 + column * 195 + group * 96, 2890 + row * 120)
    return board


def validate(hats):
    colors = set()
    rows = []
    for hat, frames in hats.items():
        strip = pack(frames)
        strip_colors = {tuple(strip.pixels[i:i + 3]) for i in range(0, len(strip.pixels), 4)
                        if strip.pixels[i + 3]}
        colors |= strip_colors
        bottoms = []
        margins = []
        sizes = []
        for frame in frames:
            if set(frame.pixels[3::4]) != {0, 255}:
                raise ValueError(f"{hat}: invalid alpha")
            points = opaque_points(frame)
            left, top, right, bottom = bounds(points)
            width, height = right - left, bottom - top
            margin = min(left, top, CELL - right, CELL - bottom)
            brim = [x for x, y in points if y == bottom - 1]
            center = (min(brim) + max(brim) + 1) // 2
            if bottom - 1 not in (29, 30) or center != ANCHOR[0] or margin < 1:
                raise ValueError(f"{hat}: invalid baseline, center or margin")
            if not (18 <= width <= (30 if hat == "horns" else 26)
                    and 10 <= height <= (28 if hat == "banner" else 20)):
                raise ValueError(f"{hat}: invalid silhouette size {width}×{height}")
            if any(frame.pixel(x, y) != INK for x, y in boundary(points)):
                raise ValueError(f"{hat}: incomplete outline")
            bottoms.append(bottom - 1)
            margins.append(margin)
            sizes.append(f"{width}×{height}")
        if not 4 <= len(strip_colors) <= 6:
            raise ValueError(f"{hat}: invalid palette")
        poses = {bytes(frame.pixels) for frame in frames}
        if len(poses) != (2 if hat == "horns" else FRAMES):
            raise ValueError(f"{hat}: unexpected number of distinct poses")
        rows.append((hat, len(strip_colors), bottoms, min(margins), sizes))
    if len(colors) > 24:
        raise ValueError("Hat sheets exceed the shared palette budget")
    return rows, colors


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def main():
    hats = {hat: make_frames(hat) for hat in SPECS}
    rows, colors = validate(hats)
    metadata = {}
    for hat, frames in hats.items():
        key = f"hat_{hat}"
        filename = f"{key}.png"
        pack(frames).save(OUT / filename)
        metadata[key] = {"file": filename, "cell": [CELL, CELL], "frames": FRAMES,
                         "fps": 6, "anchor": ANCHOR}
    write_json(OUT / "hats138.json", metadata)
    write_json(OUT / "hat-anchors.json", HERO_ANCHORS)
    make_check(hats, load_heroes()).save(SHOTS / "hats138-check.png")

    print("ImageGen:", ", ".join(f"_generated/hats138_{hat}.png" for hat in hats))
    print("build_hats138.py, out/hats138.json, out/hat-anchors.json, shots/hats138-check.png")
    print(f"Всего {len(colors)} непрозрачных цветов, альфа 0/255, контур 1 px.")
    print("Лента | Размер | Цвета | Нижние строки | Поле | Силуэты")
    for hat, count, bottoms, margin, sizes in rows:
        print(f"out/hat_{hat}.png | 128×32 | {count} | {bottoms} | {margin} px | {', '.join(sizes)}")
    print("Герой | Кадр 0 | Кадр 1 | Кадр 2 | Кадр 3 | Пал")
    for hero, points in HERO_ANCHORS.items():
        print(f"{hero} | " + " | ".join(f"{x},{y}" for x, y in points))


if __name__ == "__main__":
    main()
