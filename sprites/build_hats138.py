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
CELL = 64
ANCHOR = (32, 60)
FRAMES = 4
HERO_CELL = 96
GROUND = (27, 36, 32, 255)
INK = (27, 20, 36, 255)
CARDINAL = ((-1, 0), (1, 0), (0, -1), (0, 1))

# Target sampling grid and swatches for the four poses in each ImageGen sheet.
SPECS = {
    "crown": (38, 17, "c99a3b 7a5520 3a2a5c ffe8a0", (34, 40, 14, 18)),
    "horns": (50, 22, "e8dcc0 a8946c 5a5a68 521f27 d0342c", (44, 54, 18, 24)),
    "feather": (40, 27, "2c3a6e 4a5c9e f4f4f0 b8c4d0", (36, 42, 22, 30)),
    "banner": (34, 52, "8a92a0 4c525e b8562e e08a50", (30, 36, 44, 56)),
    "halo": (38, 15, "fff4c0 ffd66a b08a2a a8946c", (34, 40, 12, 16)),
    "hood": (38, 35, "3a3440 5c5466 9a8fb0 c8c8d0", (34, 40, 30, 38)),
}

# Local cell coordinates. The final point is on the ground beside the fallen hero.
HERO_ANCHORS = {
    "knight": [(55, 22), (54, 22), (53, 19), (52, 25), (91, 90)],
    "witch": [(47, 21), (48, 21), (49, 21), (46, 21), (91, 90)],
    "ranger": [(53, 20), (53, 20), (53, 21), (49, 20), (4, 90)],
    "herald": [(45, 17), (45, 17), (45, 17), (43, 17), (4, 90)],
    "smith": [(49, 16), (52, 16), (49, 16), (49, 16), (91, 90)],
    "stormcaller": [(58, 19), (58, 19), (57, 19), (55, 19), (91, 90)],
    "alchemist": [(48, 18), (49, 18), (44, 18), (43, 18), (91, 90)],
    "spearmaiden": [(62, 29), (63, 29), (62, 28), (66, 29), (4, 90)],
}

# Top of the head or worn headgear in each walk pose. Ground placement is shared.
HEAD_TOPS = {
    "knight": (4, 4, 4, 10),
    "witch": (4, 4, 4, 4),
    "ranger": (4, 4, 4, 4),
    "herald": (4, 4, 4, 4),
    "smith": (4, 4, 4, 4),
    "stormcaller": (4, 4, 4, 4),
    "alchemist": (4, 4, 4, 4),
    "spearmaiden": (12, 12, 12, 12),
}
FITTING_HATS = ("crown", "horns", "hood", "banner", "halo", "feather", "crown", "horns")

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


def transfer(source, component, box, width, height, palette, warm_swatches=()):
    left, top, right, bottom = box
    neutral = tuple(color for color in palette if color not in warm_swatches)
    sampled = Image.blank(width, height)
    for y in range(height):
        sy = top + (2 * y + 1) * (bottom - top) // (2 * height)
        for x in range(width):
            sx = left + (2 * x + 1) * (right - left) // (2 * width)
            if (sx, sy) in component:
                pixel = source.pixel(sx, sy)
                red, green, blue, _ = pixel
                swatches = palette if red - max(green, blue) >= 12 else neutral
                sampled.set_pixel(x, y, nearest_color(pixel, swatches))

    points = main_component(opaque_points(sampled))
    edge = boundary(points)
    bottom = max(y for _, y in points)
    brim = [x for x, y in points if y == bottom]
    center = (min(brim) + max(brim) + 1) // 2

    cell = Image.blank(CELL, CELL)
    for x, y in points:
        dx = x + ANCHOR[0] - center
        dy = y + ANCHOR[1] - bottom
        if not (1 <= dx < CELL - 1 and 1 <= dy < CELL - 1):
            raise ValueError(f"Sprite contacts the cell edge at {dx}, {dy}")
        cell.set_pixel(dx, dy, INK if (x, y) in edge else sampled.pixel(x, y))
    return cell


def source_poses(hat):
    sheet = Image.load(SOURCE / f"hats138v2_{hat}.png")
    for phase in range(FRAMES):
        row, column = divmod(phase, 2)
        source = sheet.crop(column * sheet.width // 2, row * sheet.height // 2,
                            (column + 1) * sheet.width // 2, (row + 1) * sheet.height // 2)
        yield source, main_component(opaque_points(source))


def make_frames(hat):
    width, height, swatches, _ = SPECS[hat]
    palette = (INK, *(tuple(bytes.fromhex(value)) + (255,) for value in swatches.split()))
    poses = list(source_poses(hat))
    boxes = [bounds(points) for _, points in poses]
    if hat in ("feather", "banner", "hood"):
        # A common scale lets the animated tip move against a registered lower edge.
        span_x = max(right - left for left, _, right, _ in boxes)
        span_y = max(bottom - top for _, top, _, bottom in boxes)
        boxes = [(right - span_x, bottom - span_y, right, bottom)
                 for _, _, right, bottom in boxes]
    warm_swatches = palette[-2:] if hat == "horns" else ()
    frames = [transfer(source, points, box, width, height, palette, warm_swatches)
              for (source, points), box in zip(poses, boxes)]
    if hat == "horns":
        unlit = frames[0]
        lit = unlit.copy()
        points = opaque_points(unlit)
        for x, y in points - boundary(points):
            if frames[3].pixel(x, y) == palette[-1]:
                lit.set_pixel(x, y, palette[-1])
        return [unlit, unlit, unlit, lit]
    if hat == "halo":
        return register_halo(frames, palette[1], palette[2])
    if hat == "banner":
        return [frames[0], frames[1], frames[3], frames[2]]
    return frames


def register_halo(frames, highlight, gold):
    # Keep one ring and carry only the glints sampled from the four source poses.
    base = frames[0].copy()
    points = opaque_points(base)
    interior = points - boundary(points)
    left = min(x for x, _ in points)
    for x, y in interior:
        if base.pixel(x, y) == highlight:
            base.set_pixel(x, y, gold)

    poses = []
    for frame in frames:
        source_points = opaque_points(frame)
        dx = left - min(x for x, _ in source_points)
        pose = base.copy()
        for x, y in source_points:
            if frame.pixel(x, y) == highlight:
                target = min(interior, key=lambda point: (
                    abs(point[0] - x - dx) + abs(point[1] - y), point))
                pose.set_pixel(*target, highlight)
        poses.append(pose)
    return poses


def pack(frames):
    strip = Image.blank(CELL * FRAMES, CELL)
    for phase, frame in enumerate(frames):
        strip.paste(frame, phase * CELL, 0, alpha_blend=False)
    return strip


def fit_hat(board, hero, frame, hat, hero_image, hat_image, left, top):
    x, y = HERO_ANCHORS[hero][frame]
    if hat == "halo" and frame < FRAMES:
        # Three transparent rows between the ring's bottom and the head.
        y = HEAD_TOPS[hero][frame] - 4
    hat_left = left + x - ANCHOR[0]
    hat_top = top + y - ANCHOR[1]
    if frame == FRAMES or hat == "halo":
        board.paste(hat_image, hat_left, hat_top)
        board.paste(hero_image, left, top)
    else:
        board.paste(hero_image, left, top)
        board.paste(hat_image, hat_left, hat_top)


def draw_pair(board, heroes, hats, hero, frame, hat, left, top, box, scale):
    x, y, width, height = box
    pane = Image.blank(width, height, GROUND)
    fit_hat(pane, hero, frame, hat, heroes[hero][frame], hats[hat][frame % FRAMES], -x, -y)
    board.paste(pane.resize_nearest(int(width * scale), int(height * scale)), left, top)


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
    width, height = 1640, 7380
    board = Image(width, height, bytearray(GROUND) * (width * height))

    label(board, "A   HATS 1X", 160, 20)
    label(board, "HATS 3X", 464, 20)
    for phase in range(FRAMES):
        label(board, str(phase), 186 + phase * 70, 53)
        label(board, str(phase), 554 + phase * 196, 53)
    for row, (hat, frames) in enumerate(hats.items()):
        top = 80 + row * 199
        label(board, hat.upper(), 16, top + 86)
        for phase, frame in enumerate(frames):
            board.paste(frame, 160 + phase * 70, top + 64)
            board.paste(frame.resize_nearest(CELL * 3, CELL * 3), 464 + phase * 196, top)

    label(board, "C   SILHOUETTES", 20, 3540)
    silhouettes = Image.blank(700, 100, (220, 220, 208, 255))
    for index, poses in enumerate(hats.values()):
        left = 25 + index * 116
        for x, y in opaque_points(poses[0]):
            silhouettes.set_pixel(left + x, y + 15, (0, 0, 0, 255))
    board.paste(silhouettes, 20, 3570)
    for index, hat in enumerate(hats):
        label(board, hat.upper(), 45 + index * 116, 3680)

    label(board, "D   CROWD 1X", 780, 3540)
    crowd_order = (
        ("knight", "crown", 0, 782, 3600), ("stormcaller", "feather", 1, 853, 3596),
        ("smith", "horns", 2, 918, 3600), ("witch", "halo", 0, 982, 3594),
        ("herald", "banner", 3, 808, 3652), ("ranger", "hood", 2, 876, 3646),
        ("alchemist", "crown", 1, 946, 3654), ("spearmaiden", "feather", 3, 1003, 3660),
    )
    for hero, hat, phase, x, y in crowd_order:
        fit_hat(board, hero, phase, hat, heroes[hero][phase], hats[hat][phase], x, y)

    label(board, "B   HERO FIT 2X", 20, 1310)
    for phase, caption in enumerate(("STEP 0", "STEP 1", "STEP 2", "STEP 3", "FALL")):
        label(board, caption, 296 + phase * 260, 1310)
    for row, (hero, hat) in enumerate(zip(heroes, FITTING_HATS)):
        top = 1340 + row * 272
        label(board, hero.upper(), 20, top + 86)
        label(board, hat.upper(), 20, top + 110)
        for phase in range(5):
            box = (-26, 0, 148, 96) if phase == 4 else (0, -37, 96, 133)
            draw_pair(board, heroes, hats, hero, phase, hat, 260 + phase * 260, top, box, 2)

    label(board, "E   GAME SCALE 0.5X", 20, 3775)
    label(board, "SAME POSE 2X", 454, 3775)
    for column, hat in enumerate(hats):
        label(board, hat.upper(), 454 + column * 194, 3804)
    for row, hero in enumerate(heroes):
        top = 3830 + row * 268
        label(board, hero.upper(), 20, top)
        for column, hat in enumerate(hats):
            box = (0, -36, 96, 132)
            draw_pair(board, heroes, hats, hero, 0, hat, 20 + column * 53, top + 26, box, 0.5)
            draw_pair(board, heroes, hats, hero, 0, hat, 454 + column * 194, top, box, 2)

    label(board, "F   HEAD FIT 4X", 20, 5990)
    for index, hero in enumerate(heroes):
        row, column = divmod(index, 2)
        # Show a brim on every hero in this section.
        hat = "crown" if FITTING_HATS[index] == "halo" else FITTING_HATS[index]
        left = 20 + column * 793
        top = 6028 + row * 335
        label(board, f"{hero.upper()}   {hat.upper()}", left, top)
        for phase, offset in ((0, 0), (3, 345)):
            x, y = HERO_ANCHORS[hero][phase]
            label(board, f"STEP {phase}", left + offset, top + 24)
            draw_pair(board, heroes, hats, hero, phase, hat, left + offset, top + 47,
                      (x - 30, y - 52, 60, 68), 4)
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
            if not 59 <= bottom - 1 <= 61 or center != ANCHOR[0] or margin < 1:
                raise ValueError(f"{hat}: invalid baseline, center or margin")
            min_w, max_w, min_h, max_h = SPECS[hat][3]
            if not (min_w <= width <= max_w and min_h <= height <= max_h):
                raise ValueError(f"{hat}: invalid silhouette size {width}×{height}")
            if any(frame.pixel(x, y) != INK for x, y in boundary(points)):
                raise ValueError(f"{hat}: incomplete outline")
            for hero, poses in HERO_ANCHORS.items():
                x, _ = poses[-1]
                dx = x - ANCHOR[0]
                overhang = max(0, -left - dx, right + dx - HERO_CELL)
                if 2 * overhang > width:
                    raise ValueError(f"{hero}: fallen {hat} extends by more than half its width")
            bottoms.append(bottom - 1)
            margins.append(margin)
            sizes.append(f"{width}×{height}")
        if not 5 <= len(strip_colors) <= 7:
            raise ValueError(f"{hat}: invalid palette with {len(strip_colors)} colors")
        poses = {bytes(frame.pixels) for frame in frames}
        if len(poses) != (2 if hat == "horns" else FRAMES):
            raise ValueError(f"{hat}: unexpected number of distinct poses")
        rows.append((hat, len(strip_colors), bottoms, min(margins), sizes))
    if len(colors) > 30:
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

    print("ImageGen:", ", ".join(f"_generated/hats138v2_{hat}.png" for hat in hats))
    print("build_hats138.py, out/hats138.json, out/hat-anchors.json, shots/hats138-check.png")
    print(f"Всего {len(colors)} непрозрачных цветов, альфа 0/255, контур 1 px.")
    print("Лента | Размер | Цвета | Нижние строки | Поле | Силуэты")
    for hat, count, bottoms, margin, sizes in rows:
        print(f"out/hat_{hat}.png | 256×64 | {count} | {bottoms} | {margin} px | {', '.join(sizes)}")
    print("Герой | Кадр 0 | Кадр 1 | Кадр 2 | Кадр 3 | Пал")
    for hero, points in HERO_ANCHORS.items():
        print(f"{hero} | " + " | ".join(f"{x},{y}" for x, y in points))


if __name__ == "__main__":
    main()
