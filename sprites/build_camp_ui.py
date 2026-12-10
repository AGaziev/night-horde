#!/usr/bin/env python3
"""Build camp UI art and proofs without Pillow."""

import argparse
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_sprites import Image
from build_camp_ui_key import ARRIVE_ANCHOR, ARRIVE_WIDTH

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
HEROES = ("knight", "witch", "ranger", "herald", "smith", "stormcaller",
          "alchemist", "spearmaiden")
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
    write_json("hat-anchors-sit.json", anchors)
    metadata["sit"] = {"cell": [CELL, CELL], "frames": 4, "fps": 2, "loop": [1, 2],
                       "anchor": list(ANCHOR), "heroes": list(HEROES), "scale": LOBBY_SCALE}
    return seated, standing, anchors, measurements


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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--arrival-only", action="store_true",
                        help="refresh the camp proof using the existing seated sprites")
    parser.add_argument("--previous-arrival", type=Path, help="32×16 × 4 strip for the comparison proof")
    parser.add_argument("--previous-seated", type=Path, help="directory with the prior seated sheets for measurements")
    args = parser.parse_args()
    SHOTS.mkdir(exist_ok=True)
    if args.arrival_only:
        seated = {hero: split(Image.load(OUT / f"{hero}_sit.png"), CELL) for hero in HEROES}
        anchors = read_json("hat-anchors-sit.json")
    else:
        metadata = read_json("ui.json") if (OUT / "ui.json").exists() else {}
        seated, standing, anchors, measurements = build_seated(metadata)
        print_measurements(measurements, args.previous_seated)
        write_json("ui.json", metadata)
    world = read_json("manifest.json")
    ground = ground_tile()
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
