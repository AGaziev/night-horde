#!/usr/bin/env python3
"""Build camp UI art and proofs without Pillow."""

import argparse
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_sprites import Image
from build_camp_ui_key import ARRIVE_ANCHOR, ARRIVE_WIDTH, sample

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
HEROES = ("knight", "witch", "ranger", "herald", "smith", "stormcaller",
          "alchemist", "spearmaiden")
CELL = 96
ANCHOR = (48, 90)
CLEAR = (0, 0, 0, 0)
WHITE = (255, 255, 255, 255)
INK = (11, 9, 8, 255)
SEAT = (22, 18, 15, 255)
EMBER = (168, 100, 44, 255)
HOT = (255, 154, 60, 255)
BASE = (12, 15, 13, 255)
STORM_SKIN_SHADE = (162, 116, 115, 255)
STORM_CLOTH_SHADE = (99, 101, 126, 255)
PLAYER_COLORS = ("4fc3f7", "ff8a65", "aed581", "ba68c8", "ffd54f", "4db6ac",
                 "f06292", "90a4ae")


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

# ImageGen supplies three poses. Width, height and left edge register their
# silhouettes on the 96-pixel cell. The fourth pose is built from the seated one.
POSES = {
    "knight": ((63, 67, 16), (62, 55, 18), (67, 55, 17)),
    "witch": ((54, 68, 16), (49, 55, 17), (58, 55, 17)),
    "ranger": ((43, 66, 23), (45, 54, 23), (55, 54, 22)),
    "herald": ((56, 68, 17), (58, 55, 17), (63, 55, 17)),
    "smith": ((65, 66, 14), (65, 55, 14), (70, 55, 14)),
    "stormcaller": ((64, 68, 14), (62, 55, 16), (68, 55, 14)),
    "alchemist": ((53, 68, 19), (52, 55, 20), (59, 55, 19)),
    "spearmaiden": ((60, 70, 16), (64, 58, 16), (86, 55, 7)),
}

# Cape regions follow the cloth in the sampled cells. In particular, keep the
# knight's silver armor, spear and shield and the alchemist's beak out of masks.
CAPE = {
    "knight": (((16, 58, 33, 83), (51, 73, 60, 84)),
               ((18, 70, 34, 85), (54, 76, 66, 86)),
               ((17, 64, 36, 85), (44, 75, 55, 86))),
    "witch": (((16, 55, 47, 79),), ((17, 64, 44, 85),), ((17, 64, 48, 85),)),
    "ranger": (((23, 47, 48, 67),), ((24, 58, 47, 79),), ((24, 57, 49, 78),)),
    "herald": (((17, 41, 43, 77),), ((17, 53, 43, 83),), ((17, 50, 45, 82),)),
    "smith": (((15, 41, 57, 64),), ((15, 45, 52, 75),), ((16, 44, 52, 75),)),
    "stormcaller": (((14, 45, 56, 84),), ((16, 53, 57, 90),), ((14, 53, 56, 90),)),
    "alchemist": (((28, 47, 51, 64),), ((29, 58, 49, 71),), ((32, 56, 51, 70),)),
    "spearmaiden": (((17, 46, 52, 85),), ((16, 59, 49, 90),), ((7, 57, 42, 90),)),
}

# Right edge and first row of the visible log. The remaining heroes sit on the ground.
SUPPORT = {
    "knight": ((42, 84), (40, 84)),
    "witch": ((42, 84), (41, 84)),
    "ranger": ((39, 81), (39, 81)),
    "herald": ((41, 83), (41, 83)),
    "smith": ((42, 81), (42, 81)),
    "alchemist": ((42, 83), (40, 83)),
}

# Crown positions are fitted to the head beneath the original hat or plume.
CROWNS = {
    "knight": ((51, 38), (54, 48), (54, 48)),
    "witch": ((43, 41), (42, 50), (47, 50)),
    "ranger": ((47, 31), (49, 43), (53, 43)),
    "herald": ((39, 29), (45, 43), (50, 43)),
    "smith": ((57, 29), (49, 39), (52, 39)),
    "stormcaller": ((59, 31), (55, 44), (57, 44)),
    "alchemist": ((46, 35), (46, 46), (49, 46)),
    "spearmaiden": ((58, 42), (60, 50), (44, 49)),
}

# Each (right edge, bottom row) pair traces a seam below the head and shoulders,
# clear of held props. The same seam is used in the visible frame and the mask.
SHOULDERS = {
    "knight": ((51, 66), (63, 59), (80, 53)),
    "witch": ((45, 66), (53, 64), (68, 53)),
    "ranger": ((48, 64), (69, 60)),
    "herald": ((56, 63), (62, 56)),
    "smith": ((49, 63), (65, 61)),
    "stormcaller": ((49, 65), (62, 61)),
    "alchemist": ((49, 64), (73, 61)),
    "spearmaiden": ((44, 63), (80, 59)),
}


def cape_mask(frame, hero, regions, cape_palette):
    mask = Image.blank(CELL, CELL)
    for region, (left, top, right, bottom) in enumerate(regions):
        # The knight's back cloth is silver, while the other region is the tabard.
        swatches = ((180, 181, 184, 255),) if hero == "knight" and region == 0 else cape_palette
        for y in range(top, bottom):
            for x in range(left, right):
                pixel = frame.pixel(x, y)
                # The stormcaller's cape shadows use slate; this warm swatch belongs to skin.
                if hero == "stormcaller" and pixel == STORM_SKIN_SHADE:
                    frame.set_pixel(x, y, STORM_CLOTH_SHADE)
                    continue
                r, g, b, alpha = pixel
                if alpha and max(r, g, b) - min(r, g, b) <= 55 and r + g + b >= 290:
                    shade = min(swatches, key=lambda swatch:
                                (r - swatch[0]) ** 2 + (g - swatch[1]) ** 2 + (b - swatch[2]) ** 2)
                    frame.set_pixel(x, y, shade)
                    mask.set_pixel(x, y, WHITE)
    return mask


def flatten_support(frame, mask, right, top):
    # Mute the source's end grain. Keep the outline and one flat dark fill.
    for y in range(top, ANCHOR[1] + 1):
        for x in range(right):
            if frame.pixel(x, y)[3] and not mask.pixel(x, y)[3]:
                edge = any(not frame.pixel(x + dx, y + dy)[3] for dx, dy in ((-1, 0), (0, 1)))
                frame.set_pixel(x, y, INK if edge else SEAT)


def rim_light(frame, mask):
    # Short interruptions leave the original outline and equipment visible.
    for y in (54, 55, 56, 64, 65, 66, 73, 74, 75, 76, 82, 83, 84, 87, 88):
        x = next((x for x in range(CELL - 2, 45, -1) if frame.pixel(x, y)[3]), None)
        if x is None:
            continue
        r, g, b, _ = frame.pixel(x, y)
        if max(r, g, b) < 120 and not mask.pixel(x, y)[3]:
            frame.set_pixel(x, y, HOT if y in (65, 74) else EMBER)


def breathing(frame, hero):
    result = frame.copy()
    left = 0
    for right, bottom in SHOULDERS[hero]:
        for y in range(1, bottom + 1):
            for x in range(left, right):
                # The upright spear has its own stationary silhouette.
                if hero == "spearmaiden" and 51 <= x <= 59:
                    continue
                result.set_pixel(x, y, frame.pixel(x, y - 1))
        left = right
    return result


def pose_tiles(source, hero):
    # The spear's ready pose starts left of the nominal third-cell boundary.
    final_cut = source.width * 61 // 100 if hero == "spearmaiden" else source.width * 2 // 3
    bounds = (0, source.width // 3, final_cut, source.width)
    return [source.crop(left, 0, right, source.height) for left, right in zip(bounds, bounds[1:])]


def build_seated(metadata):
    seated, standing, anchors = {}, {}, {}
    for hero in HEROES:
        standing[hero] = split(Image.load(OUT / f"{hero}.png"), CELL)[0]
        original_mask = split(Image.load(OUT / f"{hero}_mask.png"), CELL)[0]
        cape_palette = {
            standing[hero].pixel(x, y)
            for x in range(CELL) for y in range(CELL) if original_mask.pixel(x, y)[3]
        }
        if hero == "stormcaller":
            cape_palette.discard(STORM_SKIN_SHADE)
        cape_palette = tuple(sorted(cape_palette))
        source = Image.load(SOURCE / f"camp_ui_sit_{hero}.png")
        tiles = pose_tiles(source, hero)
        frames, masks = [], []
        palette = tuple(sorted(colors(standing[hero])))
        for index, (tile, (width, height, left)) in enumerate(zip(tiles, POSES[hero])):
            pose = sample(tile, width, height, palette=palette)
            frame = Image.blank(CELL, CELL)
            frame.paste(pose, left, ANCHOR[1] + 1 - height)
            mask = cape_mask(frame, hero, CAPE[hero][index], cape_palette)
            if index and hero in SUPPORT:
                flatten_support(frame, mask, *SUPPORT[hero][index - 1])
            rim_light(frame, mask)
            frames.append(frame)
            masks.append(mask)

        frames.insert(2, breathing(frames[1], hero))
        masks.insert(2, breathing(masks[1], hero))
        first, rest, ready = CROWNS[hero]
        anchors[hero] = [first, rest, (rest[0], rest[1] + 1), ready]
        for index, (frame, mask) in enumerate(zip(frames, masks)):
            assert frame.alpha_bbox()[3] == ANCHOR[1] + 1, (hero, index)
            assert colors(frame) <= set(palette) | {INK, SEAT, EMBER, HOT}, hero
            assert colors(mask) == {WHITE}, hero
            assert all(not m or a for m, a in zip(mask.pixels[3::4], frame.pixels[3::4])), hero
            x, y = anchors[hero][index]
            assert frame.pixel(x, y)[3], (hero, index, "crown outside silhouette")
        save_strip(f"{hero}_sit", frames)
        save_strip(f"{hero}_sit_mask", masks)
        seated[hero] = frames

    write_json("hat-anchors-sit.json", anchors)
    metadata["sit"] = {"cell": [CELL, CELL], "frames": 4, "fps": 2, "loop": [1, 2],
                       "anchor": list(ANCHOR), "heroes": list(HEROES)}
    return seated, standing, anchors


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
    lobby = scenery(width, 420, ground)
    fire_spec = world["campfire"]
    fire = split(Image.load(OUT / fire_spec["file"]), fire_spec["cell"][0])[1]
    draw(lobby, fire, fire_spec["anchor"], 640, 239, 192)
    seats = ((390, 142), (515, 104), (765, 104), (890, 142),
             (365, 312), (505, 358), (775, 358), (915, 312))
    hats = read_json("hats138.json")
    costumes = {"knight": "hat_crown", "witch": "hat_halo", "herald": "hat_feather"}
    players = []
    for index, (hero, (x, y)) in enumerate(zip(HEROES, seats)):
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
        draw(lobby, pose, anchor, x, y, CELL)
        players.append((pose, anchor, color))

    phone = scenery(width, 84, ground)
    for index, (pose, anchor, color) in enumerate(players):
        x = 304 + index * 96
        ring(phone, x, 70, 72, color)
        draw(phone, pose, anchor, x, 70, 72)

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
    args = parser.parse_args()
    SHOTS.mkdir(exist_ok=True)
    if args.arrival_only:
        seated = {hero: split(Image.load(OUT / f"{hero}_sit.png"), CELL) for hero in HEROES}
        anchors = read_json("hat-anchors-sit.json")
    else:
        metadata = read_json("ui.json") if (OUT / "ui.json").exists() else {}
        seated, standing, anchors = build_seated(metadata)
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
        if args.previous_arrival:
            compare_arrival(args.previous_arrival, arrival, seated["witch"][1], ground, world)


if __name__ == "__main__":
    main()
