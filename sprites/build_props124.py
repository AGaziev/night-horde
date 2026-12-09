#!/usr/bin/env python3
"""Assemble the generated prop, outpost and caravan sprites for Issue #124."""

import json
from argparse import ArgumentParser
from functools import lru_cache
from math import cos, radians, sin, tau
from pathlib import Path

from build_bugler_shield import FONT, label
from build_sprites import Image, OUT, connected_components, make_preview


ROOT = Path(__file__).resolve().parent
SOURCES = ROOT / "_generated"
SHOTS = ROOT / "shots"
INK = (17, 15, 20, 255)
TRANSPARENT = (0, 0, 0, 0)
NEIGHBORS = ((-1, 0), (1, 0), (0, -1), (0, 1))


def spec(name, width, height, count, fps, x, y, radius=0):
    return {"file": name + ".png", "cell": [width, height], "frames": count,
            "fps": fps, "anchor": [x, y], "bodyRadius": radius}


SPECS = {
    "prop_tomb": spec("prop_tomb", 64, 64, 2, 0, 32, 60, 16),
    "prop_barrel": spec("prop_barrel", 64, 64, 2, 0, 32, 60, 16),
    "prop_lamp": spec("prop_lamp", 64, 96, 4, 6, 32, 92, 16),
    "outpost_post": spec("outpost_post", 32, 64, 3, 0, 16, 60),
    "outpost_flag": spec("outpost_flag", 96, 224, 9, 4, 16, 220),
    "outpost_chest": spec("outpost_chest", 96, 112, 4, 0, 48, 108),
    "caravan": spec("caravan", 224, 160, 4, 4, 112, 156),
}

# Each ramp includes its materials and state accents. Ink and transparency are shared.
PALETTES = {
    "prop_tomb": "17151d 28252f 403b48 514d5d 625e70 757182 8c8797 a29cab b8b0bc "
                 "d2c4b8 3f2a23 73482d a56629 d89037 efb45f ffe082",
    "prop_barrel": "17151d 292126 392b2c 4b3838 5a4848 716064 8c7980 422921 5c382c "
                   "744837 8d5941 a46d4b b58054 c89462 d4a878 431d2c 682638 842e46",
    "prop_lamp": "3d4958 4b5767 5c6879 6d7b8b 828fa0 98a4b4 aeb8c4",
    "outpost_post": "1b1720 292128 3b2b2c 4a3531 594035 6d4d3e 816050 98735b b08b6e "
                    "63564e 826d58 a98c69",
    "outpost_flag": "1b1720 2b2228 42302e 58413a 745341 a17b55 4d2730 723239 "
                    "bd493f d36a5b 313d35 425648 557658 679967 81c784 313841 424b56 "
                    "54616b 667984 8c9ca3 c7bbad e3d9c8",
    "outpost_chest": "19161d 2b2227 3b2c2d 4d3834 62463b 7d5847 9a6e53 "
                     "38353e 4b4954 65636d 81808a a3a1a8 b8b9b9 505760 69737a 889198 "
                     "62502e 9a682e bd8b37 d6a743 ecc255 ffe082",
    "caravan": "19161c 291e21 3b2a28 4b342e 623f32 7f5038 9c6544 ba7d51 "
               "443e2d 62543b 7d6a49 9a8358 ad986c 43404a 6b6168 94838a 74272e "
               "bd493f 39603e 81c784 e5b34b ffe082",
}


def opaque_points(image, threshold=0):
    return {(i % image.width, i // image.width)
            for i, alpha in enumerate(image.pixels[3::4]) if alpha > threshold}


def trim(image):
    bounds = image.alpha_bbox()
    if bounds is None:
        raise ValueError("Empty sprite")
    return image.crop(*bounds)


def cleanup(image, threshold, min_area):
    for component in connected_components(opaque_points(image, threshold)):
        if len(component) >= min_area:
            continue
        for x, y in component:
            image.set_pixel(x, y, TRANSPARENT)
    for i, alpha in enumerate(image.pixels[3::4]):
        start = i * 4
        if alpha <= threshold:
            image.pixels[start:start + 4] = b"\0\0\0\0"
        else:
            image.pixels[start + 3] = 255
    return image


@lru_cache(maxsize=None)
def load_source(name):
    return Image.load(SOURCES / f"props124_{name}.png")


def sample(name, box, step, threshold=127, min_area=3):
    """Take one source pixel at each crossing of a fixed integer grid."""
    image = load_source(name).crop(*box)
    bounds = image.alpha_bbox(threshold)
    if bounds is None:
        raise ValueError(f"{name}: empty source crop {box}")
    left, top, right, bottom = bounds
    step_x, step_y = (step, step) if isinstance(step, int) else step
    xs = range(left + step_x // 2, right, step_x)
    ys = range(top + step_y // 2, bottom, step_y)
    return trim(cleanup(sample_grid(image, xs, ys), threshold, min_area))


def sample_grid(image, xs, ys):
    result = Image.blank(len(xs), len(ys))
    for y, source_y in enumerate(ys):
        for x, source_x in enumerate(xs):
            result.set_pixel(x, y, image.pixel(source_x, source_y))
    return result


@lru_cache(maxsize=None)
def nearest_color(rgb, palette):
    r, g, b = rgb
    return min(palette, key=lambda p: 3 * (p[0] - r)**2 + 5 * (p[1] - g)**2 + 2 * (p[2] - b)**2)


def swatches(hex_colors):
    return tuple(tuple(bytes.fromhex(value)) for value in hex_colors.split())


def outline(image):
    body = opaque_points(image)
    for x, y in body:
        if any((x + dx, y + dy) not in body for dx, dy in NEIGHBORS):
            image.set_pixel(x, y, INK)
    return image


def recolor(image, palette, gain=1.0):
    for x, y in opaque_points(image):
        rgb = image.pixel(x, y)[:3]
        target = tuple(min(255, round(value * gain)) for value in rgb)
        image.set_pixel(x, y, (*nearest_color(target, palette), 255))
    return image


def paint(name, image, gain=1.0):
    return recolor(image, swatches(PALETTES[name]), gain)


def place(name, art, left=None):
    width, height = SPECS[name]["cell"]
    anchor_x, anchor_y = SPECS[name]["anchor"]
    left = anchor_x - art.width // 2 if left is None else left
    top = anchor_y + 1 - art.height
    if min(left, width - left - art.width, top) < 2:
        raise ValueError(f"{name}: {art.width}×{art.height} at ({left}, {top}) exceeds its cell")
    frame = Image.blank(width, height)
    frame.paste(outline(art), left, top)
    return frame


def props_and_posts():
    pieces = {}
    for kind, good_step, debris_step in (
        ("tomb", (7, 10), (11, 10)), ("barrel", (9, 10), (12, 11)),
    ):
        name = f"prop_{kind}"
        pieces[name] = [place(name, paint(name, sample(kind, box, step, threshold=194, min_area=2)))
                        for box, step in [((0, 0, 768, 1024), good_step),
                                          ((768, 0, 1536, 1024), debris_step)]]

    name = "outpost_post"
    pieces[name] = [place(name, paint(name, sample("post", (left, 0, left + 724, 724),
                                                  (step, 12)), 0.94))
                    for left, step in [(0, 7), (724, 8), (1448, 8)]]
    return pieces


def lamp_frames():
    name = "prop_lamp"
    lamp = sample("lamp_v2", (0, 0, 887, 887), 10, threshold=160, min_area=2)
    debris = sample("lamp_v2", (887, 0, 1774, 887), (17, 12), threshold=160, min_area=2)
    panes = []
    for x, y in opaque_points(lamp):
        red, green, blue, _ = lamp.pixel(x, y)
        if 12 <= y <= 21 and red - blue > 48:
            panes.append((x, y, green))
    paint(name, lamp, 1.14)
    paint(name, debris, 1.12)

    # Levels for the front pane (x=4–11, y=12–21). The side pane reflects each phase.
    glass = swatches("e08a2c f5af42 ffda78 fff3c0")
    phases = (
        ("00001100 00111210 01122310 01123210 01233210 "
         "12333210 12333321 12333321 01233210 00111100", 6),
        ("00000000 00000000 00110000 01211000 01221000 "
         "12322100 12332210 12333210 01222100 00111000", -28),
        ("00000012 00000123 00001233 00112233 01123332 "
         "12333332 12333332 12333331 12333210 01111100", 28),
    )
    poses = []
    for flame, reflection in phases:
        rows = flame.split()
        pose = lamp.copy()
        for x, y, green in panes:
            if 4 <= x <= 11:
                level = int(rows[y - 12][x - 4])
            else:
                level = max(0, min(2, (green + reflection - 120) // 38))
            pose.set_pixel(x, y, (*glass[level], 255))
        poses.append(place(name, pose))

    # Give the sampled glass splinters enough backing to keep color inside the ink.
    dark_glass, light_glass = swatches("a47d36 dabb64")
    for x, y, color in ((16, 14, light_glass), (16, 15, light_glass), (17, 15, dark_glass),
                        (24, 11, dark_glass), (24, 12, light_glass)):
        for dx, dy in NEIGHBORS:
            if debris.pixel(x + dx, y + dy) == TRANSPARENT:
                debris.set_pixel(x + dx, y + dy, INK)
        debris.set_pixel(x, y, (*color, 255))
    return poses + [place(name, debris)]


def chest_frames():
    name = "outpost_chest"
    return [place(name, paint(name, sample("chest", box, step, min_area=2), gain))
            for box, step, gain in (
                ((0, 0, 656, 557), (7, 6), 0.96),
                ((656, 0, 1312, 575), (7, 5), 1.03),
                ((0, 557, 656, 1199), (7, 6), 0.96),
                ((656, 615, 1312, 1199), (7, 7), 0.91),
            )]


def flag_frames():
    name = "outpost_flag"
    source = load_source("flag")
    palette = swatches(PALETTES[name])
    cloths = (palette[6:10], palette[10:15], palette[15:20])
    poses = []
    for state, offset in enumerate((0, 678, 1358)):
        # Sample the head and cloth more tightly along y than the long bare shaft.
        # The three source poles share the same design and line up on the same grid.
        xs = range(243 + offset, 680 + offset, 5)
        ys = (*range(10, 322, 4), *range(323, 716, 3))
        art = cleanup(sample_grid(source, xs, ys), 127, 2)
        for x, y in opaque_points(art):
            rgb = art.pixel(x, y)[:3]
            if x < 13 or y < 16 or y > 141:
                colors = palette[:6]
                color = nearest_color(rgb, colors)
            elif state < 2 and max(rgb) - min(rgb) < 70 and min(rgb) >= 92:
                color = nearest_color(rgb, palette[-2:])
            else:
                r, g, b = rgb
                cloth = cloths[state]
                light = (r + 2 * g + b) / 4
                stops = ((44, 71, 109), (44, 65, 87, 117), (36, 57, 78, 105))[state]
                color = cloth[sum(light >= stop for stop in stops)]
            art.set_pixel(x, y, (*color, 255))

        for phase in range(3):
            pose = Image.blank(art.width, art.height)
            for x, y in opaque_points(art):
                shift = 0
                if 16 <= y <= 141 and x >= 13:
                    extent = 70 if state < 2 else 24
                    part = (x - 13) / extent
                    shift = round(3 * part * sin(tau * (phase / 3 + part / 2)))
                pose.set_pixel(x, y + shift, art.pixel(x, y))
            poses.append(place(name, trim(pose), left=6))
    return poses


def rotate_wheel(wagon, rolled, cx, cy):
    # Rotate the generated pixels inside the tires. Keep the hub centers and rims fixed.
    rx, ry = 21, 23
    angle = radians(23)
    c, s = cos(angle), sin(angle)
    for y in range(round(cy - ry), round(cy + ry) + 1):
        for x in range(round(cx - rx), round(cx + rx) + 1):
            u, v = (x - cx) / rx, (y - cy) / ry
            if 0.06 < u * u + v * v <= 1:
                source_x = round(cx + rx * (u * c - v * s))
                source_y = round(cy + ry * (u * s + v * c))
                rolled.set_pixel(x, y, wagon.pixel(source_x, source_y))


def caravan_frames():
    name = "caravan"
    xs, ys = range(45, 1473, 7), range(51, 979, 7)
    chassis = cleanup(sample_grid(load_source("caravan_open"), xs, ys), 150, 2)
    palette = swatches(PALETTES[name])
    materials = (*palette[:16], *palette[-2:])
    red = (palette[1], *palette[16:18])
    green = (palette[1], *palette[18:20])
    poses = []
    for state in ("caravan_guarded", "caravan_open"):
        cargo = cleanup(sample_grid(load_source(state), xs, ys), 150, 2)
        wagon = chassis.copy()
        for x in range(wagon.width):
            # The join follows the top rail, then turns up along the far sideboard.
            end = 74 - max(0, min(36, x - 125))
            for y in range(end):
                wagon.set_pixel(x, y, cargo.pixel(x, y))
        if state == "caravan_open":
            # Keep the generated glints legible on the half-size scene.
            for box, x, y in (((611, 226, 652, 260), 80, 25),
                              ((657, 179, 712, 244), 87, 18),
                              ((710, 224, 754, 259), 95, 25)):
                glint = sample(state, box, 5, threshold=150, min_area=2)
                wagon.paste(glint, x, y)
        for x, y in opaque_points(wagon):
            rgb = wagon.pixel(x, y)[:3]
            r, g, b = rgb
            colors = materials
            if x > 152 and y < 24:
                if r > 1.24 * g and r > 1.24 * b:
                    colors = red
                elif g > 1.22 * b and g >= r * 0.9:
                    colors = green
            wagon.set_pixel(x, y, (*nearest_color(rgb, colors), 255))
        rolled = wagon.copy()
        rotate_wheel(wagon, rolled, 31, 106.5)
        rotate_wheel(wagon, rolled, 109.5, 107.5)
        for image in (wagon, rolled):
            bounds = image.alpha_bbox()
            poses.append(place(name, image.crop(*bounds), left=10 + bounds[0]))
    return poses


def make_frames():
    frames = props_and_posts()
    frames.update(prop_lamp=lamp_frames(), outpost_flag=flag_frames(),
                  outpost_chest=chest_frames(), caravan=caravan_frames())
    return {name: frames[name] for name in SPECS}


def tile(ground, width, height):
    canvas = Image.blank(width, height)
    stride = ground.width * 4
    for y in range(height):
        start = (y % ground.height) * stride
        stripe = ground.pixels[start:start + stride]
        stripe = (stripe * ((width + ground.width - 1) // ground.width))[:width * 4]
        canvas.pixels[y * width * 4:(y + 1) * width * 4] = stripe
    return canvas


def frame_at(strip, entry, index):
    width, height = entry["cell"]
    return strip.crop(index * width, 0, (index + 1) * width, height)


def make_strips(frames):
    strips = {}
    for name, poses in frames.items():
        width, height = SPECS[name]["cell"]
        sheet = Image.blank(width * len(poses), height)
        for i, pose in enumerate(poses):
            sheet.paste(pose, i * width, 0)
        strips[name] = sheet
    return strips


def verify(strips):
    for name, entry in SPECS.items():
        sheet = strips[name]
        width, height = entry["cell"]
        if (sheet.width, sheet.height) != (width * entry["frames"], height):
            raise ValueError(f"{name}: wrong strip dimensions")
        colors = set(zip(*(sheet.pixels[channel::4] for channel in range(4))))
        if len(colors) > 24 or {value[3] for value in colors} != {0, 255}:
            raise ValueError(f"{name}: wrong palette or alpha")
        poses = set()
        for index in range(entry["frames"]):
            frame = frame_at(sheet, entry, index)
            poses.add(bytes(frame.pixels))
            left, top, right, bottom = frame.alpha_bbox()
            if min(left, width - right, top) < 2 or bottom - 1 != entry["anchor"][1]:
                raise ValueError(f"{name} {index}: wrong anchor or padding")
            points = opaque_points(frame)
            if any(frame.pixel(x, y) != INK for x, y in points
                   if any((x + dx, y + dy) not in points for dx, dy in NEIGHBORS)):
                raise ValueError(f"{name} {index}: incomplete contour")
            print(f"{name:14} {index}  {right - left:3}×{bottom - top:<3}"
                  f"  {left:3}/{width - right:<3}/{top:<3}  y={bottom - 1}")
        if len(poses) != entry["frames"]:
            raise ValueError(f"{name}: duplicate frames")
        print(f"{sheet.width}×{sheet.height}, {len(colors)} colors including transparent, alpha 0/255")


# Additional glyphs for the existing dependency-free comparison labels.
FONT.update({
    "2": (7, 1, 7, 4, 7), "4": (5, 5, 7, 1, 1), "6": (7, 4, 7, 5, 7),
    "7": (7, 1, 2, 2, 2), "8": (7, 5, 7, 5, 7), "9": (7, 5, 7, 1, 7),
    "A": (2, 5, 7, 5, 5), "B": (6, 5, 6, 5, 6), "F": (7, 4, 6, 4, 4),
    "G": (7, 4, 5, 5, 7), "K": (5, 5, 6, 5, 5), "M": (5, 7, 7, 5, 5),
    "T": (7, 2, 2, 2, 2), "U": (5, 5, 5, 5, 7), "V": (5, 5, 5, 5, 2),
    "Y": (5, 5, 2, 2, 2), "Z": (7, 1, 2, 4, 7), "-": (0, 0, 7, 0, 0),
})


def scene(ground, strips, manifest, scale):
    canvas = tile(ground, 1400 * scale, 421 * scale)
    placements = []
    states = (("GUARDED", 0), ("CLEARED", 3), ("EMPTY", 3), ("CLOSED", 6))
    for chest, (title, flag) in enumerate(states):
        center = 175 + chest * 350
        label(canvas, title, center * scale - len(title) * 6, 60 * scale)
        for post in range(15):
            # Screen y grows downward. Leave a 56° opening in the lower-right quadrant.
            angle = radians(64 + post * 304 / 14)
            placements.append(("outpost_post", post % 3,
                               round(center + 165 * cos(angle)), round(164 + 125 * sin(angle))))
        placements.extend([("outpost_flag", flag, center - 110, 165),
                           ("outpost_flag", flag + 1, center + 110, 165),
                           ("outpost_chest", chest, center, 164)])

    label(canvas, "PROPS", 44 * scale, 309 * scale)
    label(canvas, "DEBRIS", 220 * scale, 309 * scale)
    label(canvas, "DECOR", 386 * scale, 309 * scale)
    label(canvas, "CARAVAN", 946 * scale, 309 * scale)
    placements.extend([
        ("prop_tomb", 0, 59, 385), ("prop_barrel", 0, 109, 385), ("prop_lamp", 0, 159, 385),
        ("prop_tomb", 1, 235, 385), ("prop_barrel", 1, 285, 385), ("prop_lamp", 3, 335, 385),
        ("prop_gravestone", 0, 402, 385), ("prop_stump", 0, 462, 385),
        ("skel", 0, 532, 366), ("skel", 1, 577, 387), ("skel", 2, 622, 373), ("skel", 3, 668, 393),
        ("caravan", 0, 962, 407), ("caravan", 2, 1230, 407),
        ("brute", 0, 852, 396), ("brute", 1, 1061, 389), ("brute", 2, 1127, 411),
    ])
    for name, index, x, y in sorted(placements, key=lambda entry: entry[3]):
        entry = manifest[name]
        anchor_x, anchor_y = entry["anchor"]
        sprite = frame_at(strips[name], entry, index)
        if scale == 1:
            sprite = sprite.resize_nearest(sprite.width // 2, sprite.height // 2)
        canvas.paste(sprite, (x * 2 - anchor_x) * scale // 2, (y * 2 - anchor_y) * scale // 2)
    return canvas


def make_check(ground, strips, manifest):
    complete = {**strips, **{name: Image.load(OUT / manifest[name]["file"])
                            for name in ("skel", "brute", "prop_gravestone", "prop_stump")}}
    mini = scene(ground, complete, manifest, 1)
    full = scene(ground, complete, manifest, 2)
    canvas = tile(ground, 2848, 2542)
    for name, left, top, title in (
        ("prop_tomb", 24, 42, "TOMB"), ("prop_barrel", 318, 42, "BARREL"),
        ("prop_lamp", 612, 42, "LAMP"), ("outpost_post", 1162, 42, "POST"),
        ("outpost_chest", 1392, 42, "CHEST"), ("outpost_flag", 24, 312, "FLAG"),
        ("caravan", 24, 806, "CARAVAN"),
    ):
        strip = strips[name]
        label(canvas, title + " 2X", left, top - 23)
        canvas.paste(strip.resize_nearest(strip.width * 2, strip.height * 2), left, top)
    label(canvas, "SCENE 0.5X DPR 1", 24, 1160)
    canvas.paste(mini, 24, 1182)
    label(canvas, "SCENE 1X", 24, 1650)
    canvas.paste(full, 24, 1672)
    return canvas


def make_lamp_check(ground, strips):
    canvas = tile(ground, 410, 218)
    lineup = (("prop_tomb", 0, "TOMB"), ("prop_barrel", 0, "BARREL"),
              ("prop_lamp", 0, "0"), ("prop_lamp", 1, "1"),
              ("prop_lamp", 2, "2"), ("prop_lamp", 3, "DEBRIS"))
    label(canvas, "0.5X DPR 1", 12, 8)
    label(canvas, "1X", 12, 81)
    for index, (name, pose, title) in enumerate(lineup):
        center = 43 + index * 64
        entry = SPECS[name]
        frame = frame_at(strips[name], entry, pose)
        anchor_x, anchor_y = entry["anchor"]
        half = frame.resize_nearest(frame.width // 2, frame.height // 2)
        canvas.paste(half, center - anchor_x // 2, 65 - anchor_y // 2)
        canvas.paste(frame, center - anchor_x, 182 - anchor_y)
        label(canvas, title, center - len(title) * 6, 195)
    return canvas


def gallery(ground, manifest, strips):
    old = make_preview(manifest, ground)
    box_height = 244
    canvas = tile(ground, old.width, old.height + 2 * box_height)
    canvas.paste(old, 0, 0, alpha_blend=False)
    for index, (name, strip) in enumerate(strips.items()):
        row, col = divmod(index, 5)
        pose = frame_at(strip, SPECS[name], 0)
        canvas.paste(pose, col * 240 + (240 - pose.width) // 2,
                     old.height + row * box_height + (box_height - pose.height) // 2)
    return canvas


def update_manifest(path, original):
    entries = json.loads(original)
    if all(entries.get(name) == entry for name, entry in SPECS.items()):
        return
    updated = {**entries, **SPECS}
    if not entries.keys() & SPECS.keys():
        records = json.dumps(SPECS, ensure_ascii=False, indent=2)[1:]
        path.write_text(original.rstrip()[:-1].rstrip() + "," + records + "\n", encoding="utf-8")
    else:
        path.write_text(json.dumps(updated, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    frames = make_frames()
    strips = make_strips(frames)
    verify(strips)
    manifest_path = OUT / "manifest.json"
    original = manifest_path.read_text(encoding="utf-8")
    manifest = {**json.loads(original), **SPECS}
    ground = Image.load(OUT / "ground.png")
    check = make_check(ground, strips, manifest)
    preview = gallery(ground, manifest, strips)
    for name, strip in strips.items():
        path = OUT / SPECS[name]["file"]
        strip.save(path)
        size = path.stat().st_size
        if size > (120_000 if name == "caravan" else 80_000):
            raise ValueError(f"{name}: file too large ({size} bytes)")
        print(f"{path.name}: {size} bytes")
    update_manifest(manifest_path, original)
    SHOTS.mkdir(exist_ok=True)
    check.save(SHOTS / "props124-check.png")
    make_lamp_check(ground, strips).save(SHOTS / "lamp-check.png")
    preview.save(OUT / "preview.png")


def build_lamp_only():
    name = "prop_lamp"
    strips = make_strips({name: lamp_frames()})
    for other, entry in SPECS.items():
        if other != name:
            strips[other] = Image.load(OUT / entry["file"])
    verify(strips)

    ground = Image.load(OUT / "ground.png")
    manifest = json.loads((OUT / "manifest.json").read_text(encoding="utf-8"))
    check = make_check(ground, strips, manifest)
    lamp_check = make_lamp_check(ground, strips)
    SHOTS.mkdir(exist_ok=True)
    strips[name].save(OUT / SPECS[name]["file"])
    check.save(SHOTS / "props124-check.png")
    lamp_check.save(SHOTS / "lamp-check.png")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--lamp-only", action="store_true", help="rebuild only the lamp and check sheets")
    if parser.parse_args().lamp_only:
        build_lamp_only()
    else:
        main()
