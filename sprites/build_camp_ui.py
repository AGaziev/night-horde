#!/usr/bin/env python3
"""Build camp UI art and proofs without Pillow."""

import argparse
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_sprites import Image
from build_camp_ui_key import ARRIVE_ANCHOR, ARRIVE_WIDTH
from build_hats138 import ANCHOR as HAT_ANCHOR, CELL as HAT_CELL, FONT, INK as HAT_INK, label

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
HEROES = ("knight", "witch", "ranger", "herald", "smith", "stormcaller",
          "alchemist", "spearmaiden")
HEAD_CLASSES = dict(zip(HEROES, ("helm", "hat", "hood", "hood", "head", "head", "hat", "head")))
CELL = 96
ANCHOR = (48, 90)
LOBBY_SCALE = 2
LOBBY_REFERENCE = ROOT.parent / "pm/design/system/frames/A-Lobby.png"
CLEAR = (0, 0, 0, 0)
WHITE = (255, 255, 255, 255)
INK = (11, 9, 8, 255)
SEAT = (22, 18, 15, 255)
EMBER = (168, 100, 44, 255)
HOT = (255, 154, 60, 255)
HAT_TOP_COLOR = (255, 208, 138, 255)
HAT_CROWN_COLOR = (123, 224, 232, 255)
WARM = (90, 58, 36, 255)
BASE = (12, 15, 13, 255)
PLAYER_COLORS = ("4fc3f7", "ff8a65", "ffd54f", "ba68c8", "4db6ac", "f06292",
                 "aed581", "90a4ae")


def read_json(name):
    return json.loads((OUT / name).read_text(encoding="utf-8"))


def write_json(name, data):
    (OUT / name).write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def split(strip, width):
    assert strip.width % width == 0
    return [strip.crop(x, 0, x + width, strip.height) for x in range(0, strip.width, width)]


def pack(frames):
    width, height = frames[0].width, frames[0].height
    strip = Image.blank(width * len(frames), height)
    for index, frame in enumerate(frames):
        strip.paste(frame, index * width, 0, alpha_blend=False)
    return strip


def colors(image):
    return {tuple(image.pixels[i:i + 4]) for i in range(0, len(image.pixels), 4)} - {CLEAR}


def save_strip(name, frames):
    for frame in frames:
        left, top, right, bottom = frame.alpha_bbox()
        assert 1 <= left < right < frame.width and 1 <= top < bottom < frame.height, name
        assert set(frame.pixels[3::4]) == {0, 255}, name
    strip = pack(frames)
    path = OUT / f"{name}.png"
    strip.save(path)
    assert path.stat().st_size <= 40000, name
    print(f"{name}: {strip.width}×{strip.height}, {len(colors(strip))} colors, {path.stat().st_size} B")


# Section 1 — seated heroes.

# The native masters use the upper strip for art and the lower strip for parts.
# Parts tag occupied pixels, including the crown beneath built-in hats.
BODY = (129, 87, 67, 255)
HEAD = (234, 173, 120, 255)
CROWN = (255, 0, 255, 255)
GEAR = (64, 121, 186, 255)
SUPPORT = (92, 130, 73, 255)
PARTS = {BODY, HEAD, CROWN, GEAR, SUPPORT, WHITE}
MASS = {BODY, HEAD, CROWN, SUPPORT, WHITE}


def read_master(hero):
    source = Image.load(SOURCE / f"camp_ui_sit_native_{hero}.png")
    assert (source.width, source.height) == (4 * CELL, 2 * CELL), hero
    frames = split(source.crop(0, 0, source.width, CELL), CELL)
    parts = split(source.crop(0, CELL, source.width, source.height), CELL)
    return frames, parts


def seated_frame(frame, parts, hero, index, palette):
    mask = Image.blank(CELL, CELL)
    head, crown, mass, seat = [], [], [], []
    for y in range(CELL):
        for x in range(CELL):
            pixel = frame.pixel(x, y)
            part = parts.pixel(x, y)
            assert (part in PARTS if pixel[3] else part == CLEAR), (hero, index, x, y)
            if part == WHITE:
                mask.set_pixel(x, y, WHITE)
            if part in {HEAD, CROWN}:
                head.append(y)
            if part == CROWN:
                crown.append((x, y))
            if part in MASS:
                mass.append(x)
            if part == SUPPORT:
                assert pixel == SEAT, (hero, index, "support color")
                seat.append(y)

    assert len(crown) == 1 and head, (hero, index, "crown")
    assert min(seat) == ANCHOR[1] - 4 and max(seat) == ANCHOR[1], (hero, index, "support height")
    assert frame.alpha_bbox()[3] == ANCHOR[1] + 1, (hero, index, "baseline")
    assert colors(frame) <= palette, (hero, index, "palette")
    assert colors(mask) == {WHITE}, (hero, index, "cape")
    height, width = ANCHOR[1] - min(head), max(mass) - min(mass) + 1
    assert 30 <= width <= 40, (hero, index, "body width", width)
    if index in (1, 2):
        assert 39 <= height <= 41, (hero, index, "head height", height)
    return mask, crown[0], (height, width)


def build_seated(metadata):
    seated, standing, cape_masks, anchors, measurements = {}, {}, {}, {}, {}
    for hero in HEROES:
        standing[hero] = split(Image.load(OUT / f"{hero}.png"), CELL)[0]
        palette = colors(standing[hero]) | {INK, SEAT, EMBER, HOT, WARM}
        frames, parts = read_master(hero)
        masks, crowns, measures = zip(*(seated_frame(frame, tags, hero, index, palette)
                                        for index, (frame, tags) in enumerate(zip(frames, parts))))
        assert crowns[1][0] == crowns[2][0] and abs(crowns[1][1] - crowns[2][1]) == 1, hero
        seated[hero] = frames
        cape_masks[hero] = masks
        anchors[hero] = crowns
        measurements[hero] = measures

    for hero in HEROES:
        save_strip(f"{hero}_sit", seated[hero])
        save_strip(f"{hero}_sit_mask", cape_masks[hero])
    metadata["sit"] = {"cell": [CELL, CELL], "frames": 4, "fps": 2, "loop": [1, 2],
                       "anchor": list(ANCHOR), "heroes": list(HEROES), "scale": LOBBY_SCALE}
    return seated, standing, anchors, measurements


def measure_hat_fit(frame, crown, head_class, *, cone=False, spear_parts=None):
    cx, cy = crown
    alpha = {(x, y) for y in range(frame.height) for x in range(frame.width)
             if frame.pixel(x, y)[3]}
    # The spear overlaps the hair, so alpha alone cannot distinguish the two.
    if spear_parts is not None:
        alpha = {(x, y) for x, y in alpha if spear_parts.pixel(x, y) in {HEAD, CROWN}}

    if crown not in alpha:
        crown = min(alpha, key=lambda p: ((p[0] - cx) ** 2 + (p[1] - cy) ** 2, p[1], p[0]))
        cx, cy = crown
    top_y = min(y for _, y in alpha)
    top_x = min((x for x, y in alpha if y == top_y), key=lambda x: (abs(x - cx), x))

    def span(y):
        center = min((x for x, py in alpha if py == y), key=lambda x: (abs(x - cx), x))
        left = right = center
        while (left - 1, y) in alpha:
            left -= 1
        while (right + 1, y) in alpha:
            right += 1
        return left, right, y

    if cone:
        # The brim is the widest central run before the skull anchor, where
        # the cone flares out. Use the first row when the width plateaus.
        row = max(map(span, range(top_y, cy + 1)), key=lambda run: run[1] - run[0])
    else:
        row = span(top_y + (3 if head_class == "hat" else 4))
    return {"top": (top_x, top_y), "row": row, "crown": crown}


SEATED_HAT_DEPTH = {"knight": 8, "witch": 6, "ranger": 7, "herald": 6,
                    "smith": 5, "stormcaller": 7, "alchemist": 6, "spearmaiden": 5}


def build_hat_fit(seated, anchors, metadata, ground):
    _, spear_parts = read_master("spearmaiden")
    fit = {}
    for hero in HEROES:
        head_class = HEAD_CLASSES[hero]
        frames = [measure_hat_fit(frame, tuple(anchors[hero][index]), head_class, cone=hero == "witch",
                                  spear_parts=spear_parts[index] if hero == "spearmaiden" else None)
                  for index, frame in enumerate(seated[hero])]
        fit[hero] = {"class": head_class, "frames": frames}

    # Standing hat anchors sit 11–18 px below the silhouette top; seated heroes
    # are 40/88 as tall, so the crown point goes this many px below the top.
    for hero, entry in fit.items():
        for frame in entry["frames"]:
            x, y = frame["crown"]
            frame["crown"] = (x, max(y, frame["top"][1] + SEATED_HAT_DEPTH[hero]))

    crowns = {hero: [frame["crown"] for frame in entry["frames"]] for hero, entry in fit.items()}
    metadata["sit"]["hatFit"] = "hat-fit-sit.json"
    write_json("hat-fit-sit.json", fit)
    write_json("hat-anchors-sit.json", crowns)
    seated_hat_proof(seated, fit, ground)
    return crowns


# One-time annotations of frame 1 in the pre-normalization sheets, in cell
# coordinates. The head bounds isolate the visible crown (or locate the skull
# beneath a built-in hat). Rectangles exclude gear from the width measurement.
PREVIOUS_PARTS = {
    "knight": ((43, 42, 55, 55), ((0, 0, 96, 42), (58, 39, 68, 51), (61, 55, 96, 74))),
    "witch": ((38, 50, 49, 56), ((0, 0, 96, 54), (54, 60, 96, 74))),
    "ranger": ((37, 34, 58, 48), ()),
    "herald": ((35, 33, 54, 44), ((62, 50, 96, 73),)),
    "smith": ((40, 35, 54, 45), ((46, 67, 59, 83),)),
    "stormcaller": ((46, 35, 56, 46), ((66, 60, 96, 68),)),
    "alchemist": ((42, 46, 53, 55), ((0, 0, 96, 54),)),
    "spearmaiden": ((33, 40, 49, 51), ((51, 0, 60, 90), (63, 64, 96, 80))),
}


def prior_measurement(path, hero):
    frame = split(Image.load(path / f"{hero}_sit.png"), CELL)[1]
    head_box, equipment = PREVIOUS_PARTS[hero]
    head_top = head_box[1] + frame.crop(*head_box).alpha_bbox()[1]
    for left, top, right, bottom in equipment:
        for y in range(top, bottom):
            for x in range(left, right):
                frame.set_pixel(x, y, CLEAR)
    left, _, right, _ = frame.alpha_bbox()
    return ANCHOR[1] - head_top, right - left


def print_measurements(measurements, previous):
    print("hero        | height before → after (1 / 2) | mass before → after (1 / 2)")
    for hero, poses in measurements.items():
        before = prior_measurement(previous, hero) if previous else ("–", "–")
        stats = [f"{old} → {first} / {second}" for old, first, second in zip(before, poses[1], poses[2])]
        print(f"{hero:12}| {stats[0]:29}| {stats[1]}")


# Sections 2–4 — shelves, cloth, icons and backgrounds (stage 2).


def flip(image):
    result = Image.blank(image.width, image.height)
    for y in range(image.height):
        for x in range(image.width):
            result.set_pixel(image.width - x - 1, y, image.pixel(x, y))
    return result


def gray(image):
    result = image.copy()
    for i in range(0, len(result.pixels), 4):
        r, g, b = result.pixels[i:i + 3]
        value = (2126 * r + 7152 * g + 722 * b + 5000) // 10000
        result.pixels[i:i + 3] = bytes((value, value, value))
    return result


def ground_tile():
    tile = Image.load(OUT / "ground.png")
    for i in range(3, len(tile.pixels), 4):
        tile.pixels[i] = tile.pixels[i] * 100 // 255
    ground = Image.blank(tile.width, tile.height, BASE)
    ground.paste(tile, 0, 0)
    return ground


def scenery(width, height, ground, scale=1):
    scene = Image.blank(width, height, BASE)
    tile = ground.resize_nearest(ground.width * scale, ground.height * scale) if scale != 1 else ground
    for y in range(0, height, tile.height):
        for x in range(0, width, tile.width):
            scene.paste(tile, x, y)
    return scene


def draw(scene, frame, anchor, x, y, size):
    width = frame.width * size // CELL
    height = frame.height * size // CELL
    if (width, height) != (frame.width, frame.height):
        frame = frame.resize_nearest(width, height)
    scene.paste(frame, x - anchor[0] * size // CELL, y - anchor[1] * size // CELL)


def ring(scene, x, y, size, color):
    # Rasterize a flattened circle centered on the same pixel as the sprite anchor.
    rx, ry = size * 31 // CELL, size * 5 // CELL
    for dy in range(-ry, ry + 1):
        for dx in range(-rx, rx + 1):
            outer = dx * dx * ry * ry + dy * dy * rx * rx <= (rx * ry) ** 2
            inner = dx * dx * (ry - 1) ** 2 + dy * dy * (rx - 2) ** 2 < ((rx - 2) * (ry - 1)) ** 2
            if outer and not inner:
                scene.set_pixel(x + dx, y + dy, color)


def wear_hat(frame, hat, crown, hat_spec):
    fitted = frame.copy()
    ax, ay = hat_spec["anchor"]
    x, y = crown
    if hat_spec["file"] == "hat_halo.png":
        # Float the halo three full pixels above the highest brim/hair pixel.
        y = frame.alpha_bbox()[1] - 4
    fitted.paste(hat, x - ax, y - ay)
    return fitted


def horn_piece(hat, box, left_side):
    # Take the ivory pixels at one end of the existing helmet and their ink
    # border. The inner gray helmet and its gold trim are outside these cuts.
    ivory = {(232, 220, 192, 255), (168, 148, 108, 255)}
    left, top, right, bottom = box
    horn = Image.blank(hat.width, hat.height)
    for y in range(top, bottom):
        for x in range(left, right):
            pixel = hat.pixel(x, y)
            if pixel in ivory or (pixel == HAT_INK and any(
                    hat.pixel(x + dx, y + dy) in ivory
                    for dx in (-1, 0, 1) for dy in (-1, 0, 1))):
                horn.set_pixel(x, y, pixel)

    # Find the lowest row with at least three contiguous pixels at the base.
    for y in range(horn.alpha_bbox()[3] - 1, top - 1, -1):
        xs = [x for x in range(left, right - 2) if all(horn.pixel(x + dx, y)[3] for dx in range(3))]
        if xs:
            return horn, (max(xs) + 2 if left_side else min(xs), y)
    raise ValueError("Missing horn base in hat_horns.png")


def mark_hat_fit(pose, points):
    left, right, y = points["row"]
    for x in range(left, right + 1):
        pose.set_pixel(x, y, HOT)
    pose.set_pixel(*points["top"], HAT_TOP_COLOR)
    # Open center so that a crown on top or row leaves both measurements visible.
    cx, cy = points["crown"]
    dy = 2 if abs(y - cy) == 1 else 1
    for x, py in ((cx - 1, cy - dy), (cx - 1, cy + dy), (cx + 1, cy - dy), (cx + 1, cy + dy)):
        pose.set_pixel(x, py, HAT_CROWN_COLOR)


def seated_hat_pose(frame, points, head_class, name, hat, horn_pair):
    ax, ay = HAT_ANCHOR
    if name == "halo":
        tx, ty = points["top"]
        pose = Image.blank(CELL, CELL)
        pose.paste(hat, tx - ax, ty - 4 - ay)
        pose.paste(frame, 0, 0)
        mark_hat_fit(pose, points)
        return pose

    pose = frame.copy()
    left, right, y = points["row"]
    cx, cy = points["crown"]
    if name == "feather" and head_class == "hat":
        for d in range(-2, 3):
            pose.set_pixel(78 + d, 62 + d, (128, 128, 128, 255))
            pose.set_pixel(78 + d, 62 - d, (128, 128, 128, 255))
    elif name == "feather" or head_class == "head":
        pose.paste(hat, cx - ax, cy - ay)
    elif name == "crown":
        pose.paste(hat, (left + right) // 2 - ax, y - (hat.alpha_bbox()[3] - 1))
    else:
        for (piece, (px, py)), x in zip(horn_pair, (left + 2, right - 2)):
            pose.paste(piece, x - px, y - py)
    return pose


def seated_hat_proof(seated, fit, ground):
    rows = (("halo", "MARKS"), ("crown", "CROWN"), ("horns", "HORNS"), ("feather", "FEATHER"))
    hats = {name: split(Image.load(OUT / f"hat_{name}.png"), HAT_CELL) for name, _ in rows}
    horns = [(horn_piece(hat, (6, 39, 23, 56), True), horn_piece(hat, (40, 39, 56, 54), False))
             for hat in hats["horns"]]
    scale = LOBBY_SCALE
    width, height = 76, 90
    label_width, heading_height = 90, 42
    block_width = label_width + 4 * width * scale
    block_height = heading_height + 4 * height * scale
    panel = scenery(width, height, ground)
    proof = Image.blank(2 * block_width + 24, 4 * block_height + 58, BASE)
    for x, name, color in ((8, "TOP", HAT_TOP_COLOR), (76, "ROW", HOT), (144, "CROWN", HAT_CROWN_COLOR)):
        proof.paste(Image.blank(6, 6, color), x, 12)
        label(proof, name, x + 12, 8)
    label(proof, "HALO", 238, 8)

    for index, (hero, entry) in enumerate(fit.items()):
        block_x = 8 + index % 2 * (block_width + 8)
        block_y = 32 + index // 2 * (block_height + 6)
        label(proof, f"{hero.upper()}    {entry['class'].upper()}", block_x, block_y)
        for row, (_, caption) in enumerate(rows):
            y = block_y + heading_height + row * height * scale
            label(proof, caption, block_x, y + 72)
        for phase, (frame, points) in enumerate(zip(seated[hero], entry["frames"])):
            tile_x = block_x + label_width + phase * width * scale
            label(proof, str(phase), tile_x + width - 4, block_y + 22)
            for row, (name, _) in enumerate(rows):
                pose = seated_hat_pose(frame, points, entry["class"], name, hats[name][phase], horns[phase])
                tile = panel.copy()
                tile.paste(pose, width // 2 - ANCHOR[0], height - 6 - ANCHOR[1])
                proof.paste(tile.resize_nearest(width * scale, height * scale), tile_x,
                            block_y + heading_height + row * height * scale)
    proof.save(SHOTS / "camp-ui-hats-seated.png")


def check_scene(seated, anchors, world, ground, arrival):
    width = 1280
    size = LOBBY_SCALE * CELL
    top_margin = 24
    lobby = scenery(width, 506 + top_margin, ground, scale=LOBBY_SCALE)
    fire, fire_anchor = campfire(world)
    draw(lobby, fire, fire_anchor, 640, 355 + top_margin, size)
    # A-Lobby's ring centers, translated so the fire is centered in this proof.
    seats = ((401, 215), (541, 126), (351, 412), (881, 215),
             (531, 460), (751, 460), (741, 126), (931, 412))
    hats = read_json("hats138.json")
    costumes = {"knight": "hat_crown", "witch": "hat_halo", "herald": "hat_feather"}
    players = []
    for index, (hero, (x, y)) in enumerate(zip(HEROES, seats)):
        y += top_margin
        color = tuple(bytes.fromhex(PLAYER_COLORS[index])) + (255,)
        ring(lobby, x, y, CELL, color)
        pose = seated[hero][1]
        if hero in costumes:
            spec = hats[costumes[hero]]
            hat = split(Image.load(OUT / spec["file"]), spec["cell"][0])[1]
            pose = wear_hat(pose, hat, anchors[hero][1], spec)
        if x > 640:
            pose = flip(pose)
        anchor = (CELL - 1 - ANCHOR[0], ANCHOR[1]) if x > 640 else ANCHOR
        draw(lobby, pose, anchor, x, y, size)
        players.append((pose, anchor, color))

    phone = scenery(width, 84, ground)
    for index, (pose, anchor, color) in enumerate(players):
        x = 304 + index * 96
        ring(phone, x, 70, CELL, color)
        draw(phone, pose, anchor, x, 70, CELL)

    poses = scenery(width, 208, ground)
    for row, hero in enumerate(("knight", "witch")):
        for index, pose in enumerate(seated[hero]):
            draw(poses, pose, ANCHOR, 418 + index * 148, 88 + row * 104, CELL)

    sparks = scenery(width, 202, ground, scale=2)
    for index, flash in enumerate(arrival):
        x, y = 192 + index * 224, 172
        draw(sparks, seated["witch"][1], ANCHOR, x, y, 192)
        draw(sparks, flash, ARRIVE_ANCHOR, x, y, 192)

    panels = (lobby, phone, gray(phone), poses, sparks, gray(sparks))
    proof = Image.blank(width, sum(panel.height for panel in panels) + 8 * (len(panels) - 1), BASE)
    y = 0
    for panel in panels:
        proof.paste(panel, 0, y)
        y += panel.height + 8
    proof.save(SHOTS / "camp-ui-check.png")


def campfire(world):
    spec = world["campfire"]
    # Frame 0 is 35 art pixels high and leans left like the fire in A-Lobby.
    return split(Image.load(OUT / spec["file"]), spec["cell"][0])[0], spec["anchor"]


def lineup(seated, world, ground):
    reference = Image.load(LOBBY_REFERENCE).crop(44, 104, 749, 616)
    spacing = 118
    width = spacing * (len(HEROES) + 1)
    row_height = reference.height // 2
    row = scenery(width, row_height, ground, scale=LOBBY_SCALE)
    baseline = 188
    ruler_y = baseline - 40 * LOBBY_SCALE
    for x in range(width):
        row.set_pixel(x, baseline, (83, 73, 62, 255))
        row.set_pixel(x, ruler_y, (69, 64, 54, 255))
    for index in range(len(HEROES) + 1):
        x = spacing // 2 + index * spacing
        for dy in range(-3, 4):
            row.set_pixel(x, ruler_y + dy, (110, 97, 77, 255))
    size = CELL * LOBBY_SCALE
    for index, hero in enumerate(HEROES):
        draw(row, seated[hero][1], ANCHOR, spacing // 2 + index * spacing, baseline, size)
    fire, fire_anchor = campfire(world)
    # Use the bottom of the visible firewood for the common ground line.
    draw(row, fire, (fire_anchor[0], fire.alpha_bbox()[3] - 1),
         width - spacing // 2, baseline, size)

    proof = Image.blank(width + 8 + reference.width, reference.height, BASE)
    proof.paste(row, 0, 0)
    proof.paste(gray(row), 0, row_height)
    proof.paste(reference, width + 8, 0)
    proof.save(SHOTS / "camp-ui-lineup.png")


def comparison(seated, standing, ground):
    width = 1600
    panels = []
    for size in (96, 192):
        # Four pairs per row. Within each pair, the first is seated and the second stands.
        panel = scenery(width, 2 * (size + 16), ground, scale=size // CELL)
        for index, hero in enumerate(HEROES):
            row, col = divmod(index, 4)
            x = col * (width // 4) + (width // 4 - 2 * size) // 2 + size // 2
            y = (row + 1) * (size + 16) - 16
            draw(panel, seated[hero][1], ANCHOR, x, y, size)
            draw(panel, standing[hero], ANCHOR, x + size, y, size)
        panels.extend((panel, gray(panel)))

    proof = Image.blank(width, sum(panel.height for panel in panels) + 8 * (len(panels) - 1), BASE)
    y = 0
    for panel in panels:
        proof.paste(panel, 0, y)
        y += panel.height + 8
    proof.save(SHOTS / "camp-ui-sit-1x2x.png")


def compare_arrival(old_path, new, witch, ground, world):
    proof = scenery(1280, 800, ground, scale=2)
    spec = world["campfire"]
    fire = split(Image.load(OUT / spec["file"]), spec["cell"][0])[1]
    for base, frames, anchor in ((0, split(Image.load(old_path), 32), (16, 15)), (640, new, (32, 31))):
        draw(proof, fire, spec["anchor"], base + 320, 320, 192)
        for index, flash in enumerate(frames):
            x = base + (2 * index + 1) * 320 // len(frames)
            draw(proof, witch, ANCHOR, x, 540, 192)
            draw(proof, flash, anchor, x, 540, 192)
    proof.save(SHOTS / "camp-ui-arrive-compare.png")


def arrival_lobby(old_path, arrival, seated, ground, world):
    proof = scenery(1280, 800, ground, scale=2)
    spec = world["campfire"]
    fire = split(Image.load(OUT / spec["file"]), spec["cell"][0])[1]
    draw(proof, fire, spec["anchor"], 640, 355, 192)

    previous = split(Image.load(old_path), 32)
    heroes = (("knight", 460), ("witch", 640), ("ranger", 820))
    for (hero, x), new_flash, old_flash in zip(heroes, arrival, previous):
        pose = seated[hero][1]
        if x > 640:
            pose = flip(pose)
            anchor = (CELL - 1 - ANCHOR[0], ANCHOR[1])
        else:
            anchor = ANCHOR
        draw(proof, pose, anchor, x, 455, CELL)
        draw(proof, new_flash, ARRIVE_ANCHOR, x, 455, 192)
        draw(proof, pose, anchor, x, 617, CELL)
        draw(proof, old_flash, (16, 15), x, 617, 192)
    proof.save(SHOTS / "camp-ui-arrive-1280.png")


# Sections 2–4 — inventory, interface and results.

ICON_KEYS = (
    "fight", "map", "link", "chat", "sound", "settings", "share", "download",
    "back", "time", "kills", "fall", "revive", "lock", "book", "shop", "crown", "close",
)
ASH = (184, 171, 144, 255)
WAX = (255, 208, 138, 255)
PAPER = (241, 230, 207, 255)
GEM_COLORS = (
    ((154, 161, 179, 255), (71, 76, 92, 255)),
    ((189, 125, 75, 255), (90, 53, 36, 255)),
    ((211, 215, 222, 255), (93, 99, 112, 255)),
    ((75, 84, 103, 255), (42, 48, 64, 255)),
    ((220, 167, 106, 255), (109, 74, 59, 255)),
)
UI_PALETTE = {INK, SEAT, WARM, WAX, ASH, PAPER} | {color for pair in GEM_COLORS for color in pair}
DAWN_SWATCHES = (
    "535b6e", "5a5e71", "626376", "6a6677", "726975", "7c6d73", "8b7270",
    "99786e", "b1816a", "c38a67", "d59261", "e5a059",
    "16141a", "212028", "414350", "2d1e1e", "372424", "463239", "3c3241",
    "504758", "302d38", "5c4141", "704e3c", "a04d31", "e57d37", "ffc273",
)
DUSK_SWATCHES = (
    "101420", "1a2433", "222e3d", "283747", "334456",
    "080b11", "101622", "1e2835", "20191d", "2a2022", "191c25",
    "262d3b", "343c47", "434852", "302b32", "241c1c",
)


def art_cells(name, columns=1, rows=1):
    source = Image.load(SOURCE / f"camp_ui_{name}.png")
    for row in range(rows):
        for col in range(columns):
            tile = source.crop(source.width * col // columns, source.height * row // rows,
                               source.width * (col + 1) // columns, source.height * (row + 1) // rows)
            yield tile


def art_sample(image, width, height):
    frame = Image.blank(width, height)
    for y in range(height):
        for x in range(width):
            pixel = image.pixel((2 * x + 1) * image.width // (2 * width),
                                (2 * y + 1) * image.height // (2 * height))
            if pixel[3] >= 150:
                frame.set_pixel(x, y, (*pixel[:3], 255))
    return frame


def build_sockets():
    frames = []
    for index, tile in enumerate(art_cells("socket", columns=3)):
        drawing = art_sample(tile.crop(*tile.alpha_bbox(150)), 18, 18)
        frame = Image.blank(20, 20)
        frame.paste(Image.blank(18, 18, INK), 1, 1)
        frame.paste(Image.blank(18, 1, WARM), 1, 18)
        for y in range(17):
            for x in range(18):
                r, g, b, a = drawing.pixel(x, y)
                if index == 0 and a and g >= 74:
                    frame.set_pixel(x + 1, y + 1, ASH)
                if index == 2 and a and r >= 105:
                    frame.set_pixel(x + 1, y + 1, WAX)
        frames.append(frame)
    return frames


def build_gems():
    frames = []
    for tile, (light, shadow) in zip(art_cells("gem", columns=5), GEM_COLORS):
        drawing = art_sample(tile.crop(*tile.alpha_bbox(150)), 5, 5)
        frame = Image.blank(7, 7)
        for y in range(5):
            for x in range(5):
                if not drawing.pixel(x, y)[3]:
                    continue
                # The dark facets keep a visible rim even on an ink socket.
                if (x, y) in ((0, 2), (4, 2), (2, 4)):
                    facet = INK
                else:
                    facet = light if y < 2 or (y == 2 and x in (1, 2)) else shadow
                frame.set_pixel(x + 1, y + 1, facet)
        frames.append(frame)
    return frames


def build_torches():
    tiles = list(art_cells("torch", columns=4))
    boxes = [tile.alpha_bbox(150) for tile in tiles]
    top = min(box[1] for box in boxes)
    bottom = max(box[3] for box in boxes)
    # Keep one origin for the heads and stems across the four animation cels.
    frames = []
    for index, (tile, (left, _, right, _)) in enumerate(zip(tiles, boxes)):
        center = (left + right) // 2
        drawing = art_sample(tile.crop(center - 117, top, center + 117, bottom), 6, 10)
        frame = Image.blank(8, 12)
        for y in range(drawing.height):
            for x in range(drawing.width):
                r, g, b, a = drawing.pixel(x, y)
                if not a:
                    continue
                if index < 3 and r >= 125:
                    color = WAX
                elif index == 3 and y < 5 and abs(r - b) < 15:
                    color = ASH
                else:
                    color = WARM if r >= 40 else INK
                frame.set_pixel(x + 1, y + 1, color)
        if index == 3:
            frame.set_pixel(5, 2, ASH)
            frame.set_pixel(4, 6, INK)
            for y in range(8, 11):
                frame.set_pixel(4, y, CLEAR)
        frames.append(frame)
    return frames


def panel_art(tile, size, inset, fill):
    drawing = art_sample(tile.crop(*tile.alpha_bbox(150)), size, size)
    panel = Image.blank(size, size)
    for y in range(size):
        sy = size // 2 if inset <= y < size - inset else y
        for x in range(size):
            sx = size // 2 if inset <= x < size - inset else x
            if drawing.pixel(sx, sy)[3]:
                panel.set_pixel(x, y, fill)
    return panel


def build_scraps():
    # Each profile is an 8 px corner, a 16 px repeat, then another 8 px corner.
    # Depths run left to right on horizontal edges and top to bottom on vertical ones.
    top = (3, 3, 1, 1, 2, 0, 0, 1,
           1, 1, 0, 0, 0, 2, 1, 1, 1, 1, 1, 3, 3, 1, 1, 1,
           1, 0, 0, 2, 3, 2, 2, 3)
    right = (2, 1, 0, 0, 2, 3, 1, 1,
             1, 1, 3, 3, 0, 1, 1, 0, 0, 0, 1, 1, 1, 2, 1, 1,
             1, 2, 3, 3, 0, 0, 1, 2)
    bottom = (2, 0, 0, 2, 2, 3, 1, 1,
              1, 1, 1, 3, 3, 2, 1, 1, 1, 1, 0, 0, 0, 1, 2, 1,
              1, 3, 2, 2, 0, 0, 2, 2)
    left = (3, 2, 2, 0, 0, 1, 2, 1,
            1, 1, 0, 0, 1, 1, 1, 1, 1, 3, 3, 1, 2, 2, 1, 1,
            1, 0, 0, 2, 3, 1, 1, 2)
    size = 32
    last = size - 1
    frames = []
    for edge in (WARM, EMBER):
        frame = Image.blank(size, size)
        for y in range(frame.height):
            right_x = last - right[y]
            for x in range(left[y], right_x + 1):
                bottom_y = last - bottom[x]
                if y < top[x] or y > bottom_y:
                    continue
                color = INK if y == top[x] or x == right_x else SEAT
                # Light also catches the faces of the tears aimed down or left.
                faces_down = y == bottom_y or (y < last and x < left[y + 1])
                faces_left = x == left[y] or (x > 0 and y > last - bottom[x - 1])
                if faces_down or faces_left:
                    color = edge
                # The accents stay in the corners so each panel has just two.
                if edge == EMBER and y == bottom_y and x in (4, 28, 29):
                    color = HOT
                frame.set_pixel(x, y, color)
        frames.append(frame)
    return frames


def build_note():
    paper, = art_cells("note")
    for i in range(0, len(paper.pixels), 4):
        red, green, blue, _ = paper.pixels[i:i + 4]
        if green < blue or red < 160:
            paper.pixels[i:i + 4] = bytes(CLEAR)
    return panel_art(paper, 16, 5, PAPER)


def build_icons():
    frames = []
    for tile in art_cells("icons", columns=6, rows=3):
        glyph = tile.crop(*tile.alpha_bbox(150))
        scale = 14 / max(glyph.width, glyph.height)
        width, height = round(glyph.width * scale), round(glyph.height * scale)
        sample = art_sample(glyph, width, height)
        frame = Image.blank(16, 16)
        for y in range(height):
            for x in range(width):
                if sample.pixel(x, y)[3]:
                    frame.set_pixel(x + (16 - width) // 2, y + (16 - height) // 2, ASH)
        frames.append(frame)
    # Keep the raven's beak joined and restore small details lost in downsampling.
    frames[6].set_pixel(13, 3, ASH)
    frames[9].set_pixel(7, 7, ASH)
    frames[9].set_pixel(8, 8, ASH)
    frames[14].set_pixel(1, 4, ASH)
    frames[14].set_pixel(1, 9, ASH)
    frames[15].set_pixel(7, 7, ASH)
    frames[15].set_pixel(9, 7, CLEAR)
    return frames


def build_backdrop(name, swatches, replacements=None):
    source, = art_cells(name)
    sample = art_sample(source, 640, 400)
    palette = [tuple(bytes.fromhex(color)) for color in swatches]
    replacements = replacements or {}
    if name == "bg_dusk":
        # The generated upper sky is a solid field with compression-sized variations.
        sample.paste(Image.blank(640, 190, (*palette[0], 255)), 0, 0)
    cache = {}
    for i in range(0, len(sample.pixels), 4):
        rgb = tuple(sample.pixels[i:i + 3])
        if rgb not in cache:
            nearest = min(palette, key=lambda swatch: sum((a - b) ** 2 for a, b in zip(rgb, swatch)))
            rgb_key = bytes(nearest).hex()
            cache[rgb] = bytes.fromhex(replacements.get(rgb_key, rgb_key)) + b"\xff"
        sample.pixels[i:i + 4] = cache[rgb]
    return sample


def build_camp_interface(metadata):
    sheets = {
        "ui_socket": build_sockets(),
        "ui_gem": build_gems(),
        "ui_torch": build_torches(),
        "ui_scrap": build_scraps(),
        "ui_note": [build_note()],
        "ui_icons": build_icons(),
        "bg_dawn": [build_backdrop("bg_dawn", DAWN_SWATCHES, {"535b6e": "5d6370", "5a5e71": "5d6370",
                                                             "e5a059": "dca76a"})],
        "bg_dusk": [build_backdrop("bg_dusk", DUSK_SWATCHES)],
    }
    extras = {
        "ui_torch": {"fps": 8, "loop": [0, 1, 2]},
        "ui_scrap": {"slice": [8, 8, 8, 8]},
        "ui_note": {"slice": [5, 5, 5, 5]},
        "ui_icons": {"keys": list(ICON_KEYS)},
    }
    for name, frames in sheets.items():
        spec = {"file": f"{name}.png", "cell": [frames[0].width, frames[0].height],
                "frames": len(frames), **extras.get(name, {})}
        metadata[name] = spec
        if name.startswith("bg_") or "slice" in spec:
            strip = pack(frames)
            path = OUT / spec["file"]
            scene = name.startswith("bg_")
            palette = UI_PALETTE | {EMBER, HOT} if name == "ui_scrap" else UI_PALETTE
            assert set(strip.pixels[3::4]) == ({255} if scene else {0, 255}), name
            assert len(colors(strip)) <= 32 if scene else colors(strip) <= palette, name
            strip.save(path)
            assert path.stat().st_size <= (160000 if scene else 40000), name
            print(f"{name}: {strip.width}×{strip.height}, {len(colors(strip))} colors, {path.stat().st_size} B")
        else:
            assert all(colors(frame) <= UI_PALETTE for frame in frames), name
            save_strip(name, frames)
    assert len(ICON_KEYS) == len(sheets["ui_icons"])
    write_json("ui.json", metadata)
    check_camp_ui(sheets, ground_tile())


def zoom(image, scale):
    return image.resize_nearest(image.width * scale, image.height * scale)


def stretch_panel(frame, width, height, inset, *, repeat_edges=False):
    """Keep corners at double scale and optionally tile the four edges at that scale."""
    source_x = (0, inset, frame.width - inset, frame.width)
    source_y = (0, inset, frame.height - inset, frame.height)
    target_x = (0, inset * 2, width - inset * 2, width)
    target_y = (0, inset * 2, height - inset * 2, height)
    panel = Image.blank(width, height)
    for row in range(3):
        for col in range(3):
            part = frame.crop(source_x[col], source_y[row], source_x[col + 1], source_y[row + 1])
            left, right = target_x[col:col + 2]
            top, bottom = target_y[row:row + 2]
            if repeat_edges and ((row == 1) != (col == 1)):
                tile = zoom(part, 2)
                for y in range(top, bottom, tile.height):
                    for x in range(left, right, tile.width):
                        panel.paste(tile.crop(0, 0, right - x, bottom - y), x, y)
            else:
                panel.paste(part.resize_nearest(right - left, bottom - top), left, top)
    return panel


def check_camp_ui(sheets, ground):
    FONT.update({"6": (7, 4, 7, 5, 7), "7": (7, 1, 2, 2, 2),
                 "8": (7, 5, 7, 5, 7), "9": (7, 5, 7, 1, 7)})
    width = 1280
    shelf = scenery(width, 256, ground, scale=2)
    label(shelf, "3. SHELF", 28, 16)
    label(shelf, "SOCKET X2", 406, 42)
    label(shelf, "GEM X2", 406, 124)
    label(shelf, "TORCH X2", 798, 42)
    shelf.paste(gray(shelf.crop(778, 112, 1060, 150)), 778, 112)
    for row, socket in enumerate(sheets["ui_socket"]):
        for col, gem in enumerate(sheets["ui_gem"]):
            example = socket.copy()
            example.paste(gem, 12, 12)
            shelf.paste(zoom(example, 3), 28 + col * 68, 43 + row * 68)
        shelf.paste(zoom(socket, 2), 406 + row * 52, 66)
    gem_row = Image.blank(174, 28, INK)
    for index, gem in enumerate(sheets["ui_gem"]):
        gem_row.paste(zoom(gem, 2), 10 + index * 35, 7)
    shelf.paste(gem_row, 406, 149)
    for index, torch in enumerate(sheets["ui_torch"]):
        x = 798 + index * 50
        shelf.paste(zoom(torch, 2), x, 72)
        shelf.paste(zoom(gray(torch), 2), x, 123)
        label(shelf, str(index), x + 3, 154)

    panels = scenery(width, 368, ground, scale=2)
    label(panels, "4. SCRAP AND NOTE", 28, 16)
    for index, scrap in enumerate(sheets["ui_scrap"]):
        x = 28 + index * 446
        panels.paste(stretch_panel(scrap, 430, 300, 8, repeat_edges=True), x, 50)
        label(panels, f"{index}  430 X 300", x + 20, 72)
        panels.paste(stretch_panel(scrap, 340, 120, 8, repeat_edges=True), 920, 50 + index * 130)
        label(panels, f"{index}  340 X 120", 940, 72 + index * 130)
    panels.paste(stretch_panel(sheets["ui_note"][0], 340, 40, 5), 920, 310)
    message = Image.blank(214, 15)
    label(message, "STAY BY THE FIRE.", 0, 0)
    for i, alpha in enumerate(message.pixels[3::4]):
        if alpha:
            message.pixels[i * 4:i * 4 + 4] = bytes(SEAT)
    panels.paste(message, 936, 323)

    icons = scenery(width, 147, ground, scale=2)
    label(icons, "5. ICONS X2", 28, 16)
    icons.paste(gray(icons.crop(16, 79, width - 16, 116)), 16, 79)
    for index, icon in enumerate(sheets["ui_icons"]):
        x = 28 + index * 66
        icons.paste(zoom(icon, 2), x, 43)
        icons.paste(zoom(gray(icon), 2), x, 81)
        label(icons, f"{index:02}", x + 4, 119)

    results = scenery(width, 623, ground, scale=2)
    label(results, "6. DAWN AND DUSK", 28, 16)
    dawn, dusk = (sheets[key][0] for key in ("bg_dawn", "bg_dusk"))
    for index, scene in enumerate((dawn, dusk)):
        results.paste(scene.resize_nearest(320, 200), 28, 42 + index * 216)
        phone = scene.crop(240, 58, 400, 342)
        results.paste(zoom(phone, 2), 384 + index * 340, 42)

    sections = (shelf, panels, icons, results)
    proof = Image.blank(width, sum(section.height for section in sections) + 24, BASE)
    y = 0
    for section in sections:
        proof.paste(section, 0, y)
        y += section.height + 8
    proof.save(SHOTS / "camp-ui-check-2.png")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--arrival-only", action="store_true",
                      help="refresh the camp proof using the existing seated sprites")
    mode.add_argument("--hats-only", action="store_true",
                      help="refresh hat fit data and proof using the existing seated sprites")
    mode.add_argument("--ui-only", action="store_true",
                      help="build sections 2–4 and their proof using the ImageGen sources")
    parser.add_argument("--previous-arrival", type=Path, help="32×16 × 4 strip for the comparison proof")
    parser.add_argument("--previous-seated", type=Path, help="directory with the prior seated sheets for measurements")
    args = parser.parse_args()
    SHOTS.mkdir(exist_ok=True)
    metadata = read_json("ui.json") if (OUT / "ui.json").exists() else {}
    if args.ui_only:
        build_camp_interface(metadata)
        return
    if args.arrival_only or args.hats_only:
        seated = {hero: split(Image.load(OUT / f"{hero}_sit.png"), CELL) for hero in HEROES}
        anchors = read_json("hat-anchors-sit.json")
    else:
        seated, standing, anchors, measurements = build_seated(metadata)
        print_measurements(measurements, args.previous_seated)
    ground = ground_tile()
    if not args.arrival_only:
        anchors = build_hat_fit(seated, anchors, metadata, ground)
        write_json("ui.json", metadata)
    if args.hats_only:
        return
    world = read_json("manifest.json")
    arrival_spec = read_json("ui_key.json")["ui_arrive"]
    assert arrival_spec["cell"] == [64, 32] and arrival_spec["frames"] == 5
    arrival = split(Image.load(OUT / arrival_spec["file"]), ARRIVE_WIDTH)
    check_scene(seated, anchors, world, ground, arrival)
    if args.arrival_only:
        if args.previous_arrival:
            arrival_lobby(args.previous_arrival, arrival, seated, ground, world)
    else:
        comparison(seated, standing, ground)
        lineup(seated, world, ground)
        if args.previous_arrival:
            compare_arrival(args.previous_arrival, arrival, seated["witch"][1], ground, world)


if __name__ == "__main__":
    main()
