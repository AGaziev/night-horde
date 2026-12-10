#!/usr/bin/env python3
"""Transfer ImageGen plates, signs and projectiles to the #426 sprite grid."""

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_bugler_shield import FONT
from build_sprites import Image, connected_components

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out" / "ogranka"
SHOT = ROOT / "shots" / "ogranka426-check.png"
ALPHA = 144
SLICE = 12
NEIGHBORS = ((-1, 0), (1, 0), (0, -1), (0, 1))


def swatches(codes):
    return tuple(tuple(bytes.fromhex(code)) for code in codes.split())


INK, = swatches("151320")
WAX = swatches("4a4640 7d776c b3ac9e e3ddd0")
BG = (21, 24, 39, 255)
WHITE = (255, 255, 255, 255)
CUTS = {
    "ASH": swatches("474c5c 6c7386 9aa1b3 c9cdd8"),
    "COPPER": swatches("5a3524 8c5533 bd7d4b e2ab78"),
    "MOON": swatches("5d6370 9ba1ae d3d7de f5f3ec"),
    "BLUED": swatches("1e232e 323949 4b5467 a7b6cc"),
    "DAWN": swatches("6d4a3b ad774d dca76a f6dcae"),
}
VIEWS = ("ORIGINAL", "MASK", *CUTS, "FLAT GRAY")

STEEL = swatches("353745 646b7d 8d92ad c7cbcf")
BONE = swatches("a8977a e8dcc0")
WOOD = swatches("302329 533b32 755139 96714d")
BRASS = swatches("866745 b08d57")
FIRE = swatches("835437 cf8a4d edb373 f9d79c")
NIGHT = swatches("20202c 292839 343648 42465a 616678 8d92ad")
PARCHMENT = swatches("2d2429 3e3030 564038 745945 967452 a8977a e8dcc0")

# Each group is an ImageGen atlas in row order, two columns per atlas.
SIGNS = {
    "sign_clip": STEEL + BRASS,
    "sign_inkwell": STEEL + BONE,
    "sign_horseshoe": STEEL + BONE,
    "sign_hourglass": WOOD + STEEL[1:3] + BONE[:1],
}
PLATES = {
    "plate_parchment": PARCHMENT,
    "plate_iron": NIGHT,
    "plate_stars": NIGHT,
    "plate_table": swatches("2d2429 392b2c 644232") + FIRE,
    "plate_board": swatches("2d2429 392b2c 564038 745945 967452 866745 e8dcc0"),
    "plate_dawn": NIGHT,
}
SKINS = {
    "skin_knife_feather": ("knife", STEEL[:3] + BONE),
    "skin_knife_office": ("knife", STEEL + BONE[:1]),
    "skin_bolt_candle": ("bolt", WOOD[:2] + FIRE),
    "skin_sickle_moon": ("sickle", WOOD[:2] + STEEL[1:3] + BONE),
    "skin_spear_quill": ("spear", WOOD[:2] + BRASS + BONE),
    "skin_orbit_mug": ("duo_iceblade", WOOD[:2] + STEEL[1:] + BONE),
}

# Row/column crops on the follow-up sheets, in source pixels.
SOURCE_OVERRIDES = {
    "sign_hourglass": ("sign-revision", (887, 0, 1774, 887)),
    "plate_iron": ("plate-metal", (0, 0, 1312, 600)),
    "skin_knife_feather": ("weapon-revision", (0, 0, 640, 443)),
    "skin_spear_quill": ("weapon-revision", (640, 0, 1774, 443)),
    "skin_bolt_candle": ("weapon-revision", (0, 443, 887, 887)),
    "skin_sickle_moon": ("sickle", (0, 0, 1254, 1254)),
}
REVISED_SOURCES = {
    "sign_horseshoe": "ogranka426rev2_horseshoe",
    "skin_knife_office": "ogranka426rev2_knife",
    "skin_orbit_mug": "ogranka426rev2_mug",
    "plate_stars": "ogranka426rev3_stars",
}
REVISED_ITEM = "plate_stars"
ANGLES = {
    "knife": (0, -14, 2, 8),
    "bolt": (0, 0, 3, -4),
    "sickle": (-8, 26, 92, 158),
    "spear": (0, -4, 2, 2),
    "duo_iceblade": (0, -5, 3, 5),
}


def points(image, threshold=ALPHA):
    return {(i % image.width, i // image.width) for i, alpha in enumerate(image.pixels[3::4])
            if alpha >= threshold}


def bounds(positions):
    return (min(x for x, _ in positions), min(y for _, y in positions),
            max(x for x, _ in positions) + 1, max(y for _, y in positions) + 1)


def edge(positions):
    return {(x, y) for x, y in positions
            if any((x + dx, y + dy) not in positions for dx, dy in NEIGHBORS)}


def nearest(pixel, palette):
    return min(palette, key=lambda color: sum((a - b) ** 2 for a, b in zip(pixel, color)))


def luminance(rgb):
    r, g, b = rgb
    return (3 * r + 6 * g + b) / 10


def zone_key(rgb):
    r, g, b = rgb
    return r > 64 and r - g >= 30 and b - g >= 25 and r >= b * 0.87


def transfer(image, palette, center_palette=(), candle=False):
    opaque = {point for part in connected_components(points(image)) if len(part) >= 2
              for point in part}
    rim = edge(opaque)
    colors = {p: image.pixel(*p)[:3] for p in opaque}
    tagged = {p for p, rgb in colors.items() if zone_key(rgb)
              and (not center_palette or (p not in rim and not in_center(*p)))}
    tagged = {p for part in connected_components(tagged) if len(part) >= 2 for p in part}
    ranks = sorted(tagged, key=lambda p: (luminance(colors[p]), p[1], p[0]))
    levels = {}
    if ranks:
        # Keep a small highlight even if the generator used broad pale areas.
        count = len(ranks)
        for i, p in enumerate(ranks):
            fraction = i / count
            levels[p] = int(fraction >= 0.25) + int(fraction >= 0.53) + int(fraction >= 0.92)

    art = Image.blank(image.width, image.height)
    zone = Image.blank(image.width, image.height)
    for p, rgb in colors.items():
        if p in levels:
            art.set_pixel(*p, (*WAX[levels[p]], 255))
            zone.set_pixel(*p, WHITE)
        elif center_palette and p in rim:
            art.set_pixel(*p, (*INK, 255))
        else:
            ramp = (INK, *palette)
            if center_palette:
                ramp = center_palette if in_center(*p) else palette
            if candle and (p[0] >= SLICE or p[1] >= SLICE):
                ramp = tuple(color for color in ramp if color not in FIRE)
            art.set_pixel(*p, (*nearest(rgb, ramp), 255))
    if not center_palette:
        for x, y in rim:
            for dx, dy in NEIGHBORS:
                p = (x + dx, y + dy)
                if (p not in opaque and 0 <= p[0] < image.width and 0 <= p[1] < image.height):
                    art.set_pixel(*p, (*INK, 255))
    return art, zone


def in_center(x, y):
    return SLICE <= x < 96 - SLICE and SLICE <= y < 48 - SLICE


def import_source(image):
    components = connected_components(points(image))
    largest = max(map(len, components))
    # Keep generated steam and trails, but skip stray specks from matting.
    useful = {p for part in components if len(part) >= largest * 0.008 for p in part}
    return image.crop(*bounds(useful))


def source_cell(atlas, index, rows):
    x, y = index % 2, index // 2
    return atlas.crop(x * atlas.width // 2, y * atlas.height // rows,
                      (x + 1) * atlas.width // 2, (y + 1) * atlas.height // rows)


def sign(source, palette):
    factor = 24 / max(source.width, source.height)
    size = (round(source.width * factor), round(source.height * factor))
    img = Image.blank(32, 32)
    img.paste(source.resize_nearest(*size), (32 - size[0]) // 2, (32 - size[1]) // 2)
    return [transfer(img, palette)]


def seamless(image):
    # Match the first and last sample of each repeated middle edge. Corners
    # and center retain their own ImageGen pixels.
    for y in (*range(SLICE), *range(48 - SLICE, 48)):
        image.set_pixel(95 - SLICE, y, image.pixel(SLICE, y))
    for x in (*range(SLICE), *range(96 - SLICE, 96)):
        image.set_pixel(x, 47 - SLICE, image.pixel(x, SLICE))
    return image


def plate_edges(art, mask, palette):
    seamless(art)
    seamless(mask)
    # Stamping the repeated seam can cut a one-pixel fleck off a detail.
    for part in connected_components(points(mask, 1)):
        if len(part) == 1:
            p, = part
            art.set_pixel(*p, (*nearest(art.pixel(*p)[:3], palette), 255))
            mask.set_pixel(*p, (0, 0, 0, 0))
    return art, mask


def fit_plate(source, item):
    if item != "plate_table":
        return source.resize_nearest(96, 48)

    # Register the complete drawn candle and saucer inside the top-left patch
    # before the middle edges are repeated by border-image.
    result = Image.blank(96, 48)
    xs = (0, 14 * source.width // 96, 84 * source.width // 96, source.width)
    ys = (0, 20 * source.height // 48, 36 * source.height // 48, source.height)
    for row, y in enumerate((0, 12, 36)):
        for col, x in enumerate((0, 12, 84)):
            patch = source.crop(xs[col], ys[row], xs[col + 1], ys[row + 1])
            result.paste(patch.resize_nearest((12, 72, 12)[col], (12, 24, 12)[row]), x, y)
    return result


def plate(source, item, palette, frames):
    sized = fit_plate(source, item)
    center_palette = palette[:2] if item == "plate_table" else palette[:1]
    art, zone = transfer(sized, palette, center_palette, candle=item == "plate_table")
    if frames == 1:
        return [plate_edges(art, zone, palette)]

    # Animate the existing bottom ribbon through its repeatable segment. The
    # native board and the two corner pieces are fixed in the whole strip.
    result = []
    span = 96 - 2 * SLICE
    for i in range(frames):
        frame, mask = art.copy(), zone.copy()
        for x in range(SLICE, 96 - SLICE):
            src_x = SLICE + (x - SLICE - i * span // frames) % span
            for y in range(48 - SLICE, 48):
                frame.set_pixel(x, y, art.pixel(src_x, y))
                mask.set_pixel(x, y, zone.pixel(src_x, y))
        result.append(plate_edges(frame, mask, palette))
    return result


def stars_plate(source, palette):
    backdrop = source.resize_nearest(96, 48)
    art = Image.blank(backdrop.width, backdrop.height)
    mask = Image.blank(96, 48)
    opaque = points(backdrop)
    rim = edge(opaque)
    for point in opaque:
        color = INK if point in rim else palette[0]
        art.set_pixel(*point, (*color, 255))

    # Transfer the drawn rail and its inner shadow at one pixel per tone.
    rail_patches = (
        ((380, 14, 555, 34), (1, 1), (94, 2)),
        ((380, 862, 555, 882), (1, 45), (94, 2)),
        ((14, 530, 34, 690), (1, 2), (2, 44)),
        ((1749, 530, 1769, 690), (93, 2), (2, 44)),
    )
    for rect, (left, top), size in rail_patches:
        patch = source.crop(*rect).resize_nearest(*size)
        for x, y in points(patch):
            tone = int(luminance(patch.pixel(x, y)[:3]) >= 90)
            art.set_pixel(left + x, top + y, (*WAX[tone], 255))
            mask.set_pixel(left + x, top + y, WHITE)

    # Sample at the centers of the generated pixel blocks. Keep each cross
    # within its own 9-slice patch so a repeat never cuts through a ray.
    large_stars = (
        ((121, 124), (6, 6)), ((1653, 124), (88, 6)),
        ((121, 762), (6, 40)), ((1653, 762), (88, 40)),
    )
    small_stars = (
        ((455, 95), (24, 6)), ((946, 95), (52, 6)), ((1371, 114), (74, 8)),
        ((90, 387), (6, 20)), ((1685, 457), (88, 26)),
        ((395, 782), (20, 42)), ((800, 777), (42, 42)), ((1310, 783), (70, 42)),
    )
    for stars, radius, step in ((large_stars, 3, 22), (small_stars, 2, 16)):
        offsets = range(-radius, radius + 1)
        for (src_x, src_y), (x, y) in stars:
            for dy in offsets:
                for dx in offsets:
                    rgb = source.pixel(src_x + dx * step, src_y + dy * step)[:3]
                    light = luminance(rgb)
                    if light >= 65:
                        tone = 1 + int(light >= 140) + int(light >= 225)
                        art.set_pixel(x + dx, y + dy, (*WAX[tone], 255))
                        mask.set_pixel(x + dx, y + dy, WHITE)

    # Register the generated pinpoints inside the frame and keep them native.
    for src, dst in (((331, 204), (18, 10)), ((1327, 252), (70, 10)),
                     ((340, 648), (18, 38)), ((1430, 620), (78, 36))):
        color = nearest(source.pixel(*src)[:3], (palette[0], palette[-1]))
        art.set_pixel(*dst, (*color, 255))
    return [plate_edges(art, mask, palette)]


def rotated(image, degrees):
    if not degrees:
        return image
    angle = math.radians(degrees)
    cos, sin = math.cos(angle), math.sin(angle)
    cx, cy = (image.width - 1) / 2, (image.height - 1) / 2
    rx, ry = math.ceil(abs(cx * cos) + abs(cy * sin)), math.ceil(abs(cx * sin) + abs(cy * cos))
    frame = Image.blank(2 * rx + 1, 2 * ry + 1)
    for y in range(frame.height):
        for x in range(frame.width):
            dx, dy = x - rx, y - ry
            sx, sy = round(cx + dx * cos + dy * sin), round(cy - dx * sin + dy * cos)
            if 0 <= sx < image.width and 0 <= sy < image.height:
                frame.set_pixel(x, y, image.pixel(sx, sy))
    return frame.crop(*frame.alpha_bbox(ALPHA - 1))


def cells(strip, width):
    return [strip.crop(x, 0, x + width, strip.height) for x in range(0, strip.width, width)]


def knife_source(source):
    # Strip the near-black source outline from the exterior before adding the
    # one-pixel grid outline. The enclosed dark slider recess stays opaque.
    width = 260
    source = source.resize_nearest(width, round(width * source.height / source.width))
    dark = set()
    for y in range(source.height):
        for x in range(source.width):
            pixel = source.pixel(x, y)
            if pixel[3] < ALPHA or luminance(pixel[:3]) <= 20:
                dark.add((x, y))
    for part in connected_components(dark):
        if any(x in (0, width - 1) or y in (0, source.height - 1) for x, y in part):
            for x, y in part:
                source.set_pixel(x, y, (0, 0, 0, 0))
    source = source.crop(*source.alpha_bbox(ALPHA - 1))

    # Register the generated handle and blade separately at their junction to
    # leave room for the snap-off marks on the fixed-width projectile grid.
    width, height = source.width, source.height
    junction = round(width * 0.55)
    split = round(width * 0.48)
    handle = source.crop(0, 0, junction, height).resize_nearest(split, height)
    blade = source.crop(junction, 0, width, height).resize_nearest(width - split, height)
    registered = Image.blank(width, height)
    registered.paste(handle, 0, 0, alpha_blend=False)
    registered.paste(blade, split, 0, alpha_blend=False)
    return registered


def weapon(source, item, base, palette, original):
    # Register every pose to the extents of the corresponding live frame,
    # including the rise/fall of the point. Keep the 32x32 coordinate origin.
    if base == "bolt":
        # Leave more of the small grid to the drawn wax drop. Compress the
        # drawn trail and flame, keeping them in their original order.
        source = register_wax_drop(source)
    if base == "sickle":
        source = source.resize_nearest(112, 112)
    if item == "skin_knife_office":
        source = knife_source(source)
    poses = ANGLES[base] if item != "skin_knife_office" else (0, -8, 2, 8)
    result = []
    for reference, angle in zip(cells(original, 32), poses):
        left, top, right, bottom = reference.alpha_bbox(0)
        pose = rotated(source, angle)
        fitted = register(pose, right - left - 2, bottom - top - 2)
        if base in ("knife", "spear"):
            fitted = aim_tip(fitted, reference, top + 1)
        frame = Image.blank(32, 32)
        frame.paste(fitted, left + 1, top + 1)
        result.append(transfer(frame, palette))
    return result


def mug_frames(atlas, palette):
    result = []
    for i, dy in enumerate((0, -1, 0, 1)):
        source = import_source(source_cell(atlas, i, 2))
        # Register at the lip of the cup. A taller curl changes only the
        # steam patch, leaving the handle, hoops and base at the same scale.
        lip = next(y for y in range(source.height)
                   if sum(zone_key(source.pixel(x, y)[:3]) for x in range(source.width)) >= source.width / 8)
        steam = source.crop(0, 0, source.width, lip).resize_nearest(18, 5)
        cup = source.crop(0, lip, source.width, source.height).resize_nearest(18, 13)
        frame = Image.blank(32, 32)
        frame.paste(steam, 7, 7 + dy)
        frame.paste(cup, 7, 12 + dy)
        result.append(transfer(frame, palette))
    return result


def register_wax_drop(source):
    a, b = round(source.width * 0.39), round(source.width * 0.68)
    left = source.crop(0, 0, a, source.height)
    drop = source.crop(a, 0, b, source.height)
    right = source.crop(b, 0, source.width, source.height)
    parts = (
        left.resize_nearest(round(source.width * 0.32), source.height),
        drop.resize_nearest(round(source.width * 0.40), source.height),
        right.resize_nearest(round(source.width * 0.28), source.height),
    )
    result = Image.blank(sum(part.width for part in parts), source.height)
    x = 0
    for part in parts:
        result.paste(part, x, 0)
        x += part.width
    return result


def register(pose, width, height):
    # Sample the original crop, then register its occupied bounds. A tip or
    # a trailing pixel can fall between samples on the first pass.
    probe = pose.resize_nearest(width, height)
    occupied = {p for part in connected_components(points(probe)) if len(part) >= 2 for p in part}
    return probe.crop(*bounds(occupied)).resize_nearest(width, height)


def aim_tip(pose, reference, top):
    # Match the leading point's height. Ease the correction into the right
    # half of the transfer so the base game's anchor and the rear stay fixed.
    ref_x = reference.alpha_bbox(0)[2] - 1
    target_y = [y - top for y in range(reference.height) if reference.pixel(ref_x, y)[3]]
    src_x = pose.width - 1
    source_y = [y for y in range(pose.height) if pose.pixel(src_x, y)[3] >= ALPHA]
    delta = round((min(target_y) + max(target_y) - min(source_y) - max(source_y)) / 2)
    shifted = Image.blank(pose.width, pose.height)
    halfway = src_x / 2
    for x in range(pose.width):
        column = pose.crop(x, 0, x + 1, pose.height)
        bbox = column.alpha_bbox(ALPHA - 1)
        if bbox:
            dy = round(delta * max(0, x - halfway) / halfway)
            dy = min(max(dy, -bbox[1]), pose.height - bbox[3])
            shifted.paste(column, x, dy)
    return shifted


def validate(item, pairs, size, kind, palette, base_frames=None):
    counts = []
    colors = set()
    for i, (art, mask) in enumerate(pairs):
        label = f"{item} кадр {i + 1}"
        if (art.width, art.height) != size or (mask.width, mask.height) != size:
            raise ValueError(f"{label}: неверная геометрия")
        opaque, masked = points(art, 1), points(mask, 1)
        border = edge(opaque)
        if any(alpha not in (0, 255) for img in (art, mask) for alpha in img.pixels[3::4]):
            raise ValueError(f"{label}: промежуточная альфа")
        if any(mask.pixel(*p) != WHITE for p in masked):
            raise ValueError(f"{label}: цвет маски должен быть белым")
        wax = {p for p in opaque if art.pixel(*p)[:3] in WAX}
        if wax != masked or masked & border:
            raise ValueError(f"{label}: маска расходится с шаблоном или касается контура")
        if any(art.pixel(*p)[:3] != INK for p in border):
            raise ValueError(f"{label}: разрыв контура")
        if kind == "plate":
            center = {(x, y) for y in range(12, 36) for x in range(12, 84)}
            if center & masked:
                raise ValueError(f"{label}: маска под именем")
            if not center <= opaque:
                raise ValueError(f"{label}: прозрачные пиксели под именем")
        body = {p for p in opaque if art.pixel(*p)[:3] != INK
                and (kind != "plate" or not in_center(*p))}
        frame_colors = {art.pixel(*p)[:3] for p in opaque}
        if (not frame_colors <= {INK, *palette, *WAX}
                or len(frame_colors - set(WAX)) > 8):
            raise ValueError(f"{label}: посторонний цвет или слишком много цветов")
        tones = {art.pixel(*p)[:3] for p in masked}
        if tones != set(WAX):
            raise ValueError(f"{label}: в зоне {len(tones)} из четырёх ступеней")
        if 5 * sum(art.pixel(*p)[:3] == WAX[-1] for p in masked) > len(masked):
            raise ValueError(f"{label}: блик занимает больше 20% зоны")
        if any(len(part) == 1 for part in connected_components(masked)):
            raise ValueError(f"{label}: одиночный пиксель зоны")
        share = len(masked) / len(body)
        minimum = 0.40 if item == "sign_horseshoe" else 0.25
        if not (len(masked) >= 12 and minimum <= share <= 0.60):
            raise ValueError(f"{label}: {len(masked)} px зоны на {len(body)} px тела ({share:.1%})")
        if kind == "sign":
            left, top, right, bottom = bounds(opaque)
            if not (24 <= max(right - left, bottom - top) <= 28
                    and 1 <= left < right <= 31 and 1 <= top < bottom <= 31):
                raise ValueError(f"{label}: габарит знака")
        if item == "skin_orbit_mug":
            left, top, right, bottom = bounds(opaque)
            if not (18 <= right - left <= 22 and 18 <= bottom - top <= 22
                    and abs(left + right - 32) <= 2 and abs(top + bottom - 32) <= 2
                    and len(connected_components(opaque)) == 1):
                raise ValueError(f"{label}: габарит, центрирование или разрыв силуэта кружки")
        if base_frames:
            base_box = base_frames[i].alpha_bbox(0)
            if bounds(opaque) != base_box:
                raise ValueError(f"{label}: габарит {bounds(opaque)} отличается от {base_box}")
        counts.append((len(masked), len(body), len(opaque)))
        colors.update(frame_colors)
    return counts, colors


def packed(frames):
    strip = Image.blank(sum(frame.width for frame in frames), frames[0].height)
    for i, frame in enumerate(frames):
        strip.paste(frame, i * frame.width, 0, alpha_blend=False)
    return strip


def recolor(art, palette):
    new = art.copy()
    rgb_map = dict(zip(WAX, palette))
    for x, y in points(art, 1):
        rgb = art.pixel(x, y)[:3]
        if rgb in rgb_map:
            new.set_pixel(x, y, (*rgb_map[rgb], 255))
    return new


def views(art, mask):
    return [art, mask, *(recolor(art, cut) for cut in CUTS.values()),
            recolor(art, [(145, 145, 145)] * 4)]


def nine_slice(art):
    """Render a 300×42 row, with the six-CSS-pixel edges tiled in round mode."""
    w, h = 300, 42
    result = Image.blank(w, h)
    for row, (top, bottom) in enumerate(zip((0, 12, 36), (12, 36, 48))):
        for col, (left, right) in enumerate(zip((0, 12, 84), (12, 84, 96))):
            patch = art.crop(left, top, right, bottom)
            x, y = (0, 6, w - 6)[col], (0, 6, h - 6)[row]
            width = w - 12 if col == 1 else 6
            height = h - 12 if row == 1 else 6
            nx = round(width / (patch.width / 2)) if col == 1 else 1
            ny = round(height / (patch.height / 2)) if row == 1 else 1
            for iy in range(ny):
                for ix in range(nx):
                    x0, x1 = round(ix * width / nx), round((ix + 1) * width / nx)
                    y0, y1 = round(iy * height / ny), round((iy + 1) * height / ny)
                    result.paste(patch.resize_nearest(x1 - x0, y1 - y0), x + x0, y + y0)
    return result


GLYPHS = {
    **FONT,
    "2": (7, 1, 7, 4, 7), "4": (5, 5, 7, 1, 1), "6": (7, 4, 7, 5, 7),
    "8": (7, 5, 7, 5, 7), "9": (7, 5, 7, 1, 7),
    "A": (2, 5, 7, 5, 5), "B": (6, 5, 6, 5, 6), "F": (7, 4, 6, 4, 4),
    "G": (7, 4, 5, 5, 7), "K": (5, 5, 6, 5, 5), "M": (5, 7, 7, 5, 5),
    "Q": (7, 5, 5, 7, 1),
    "T": (7, 2, 2, 2, 2), "U": (5, 5, 5, 5, 7), "V": (5, 5, 5, 5, 2),
    "Y": (5, 5, 2, 2, 2), "Z": (7, 1, 2, 4, 7), "-": (0, 0, 7, 0, 0),
}


def text_at(board, message, x, y, size=1):
    for i, char in enumerate(message.upper().replace("_", " ")):
        for dy, bits in enumerate(GLYPHS[char]):
            for dx in range(3):
                if bits & (4 >> dx):
                    block = Image.blank(size, size, (183, 183, 199, 255))
                    board.paste(block, x + (4 * i + dx) * size, y + dy * size)


def check_sheet(all_pairs, originals):
    board = Image.blank(1130, 4980, BG)
    text_at(board, "OGRANKA 426", 18, 19, 3)
    y = revision_preview(board, all_pairs, originals)
    text_at(board, "SIGNS - 32 AND 16 PX", 18, y, 2)
    y += 24
    for i, heading in enumerate(VIEWS):
        text_at(board, heading, 170 + 105 * i, y, 2)
    y += 18
    for item in SIGNS:
        text_at(board, item, 18, y + 13, 2)
        for i, img in enumerate(views(*all_pairs[item][0])):
            board.paste(img, 170 + i * 105, y)
            board.paste(img.resize_nearest(16, 16), 209 + i * 105, y + 8)
        y += 40

    y += 15
    text_at(board, "WEAPON SKINS - ALL FRAMES 32 AND 16 PX", 18, y, 2)
    y += 22
    for i, heading in enumerate(VIEWS):
        text_at(board, heading, 18 + i * 138, y, 2)
    y += 20
    for item, (base, _) in SKINS.items():
        text_at(board, item, 18, y, 2)
        y += 12
        for j, pair in enumerate(all_pairs[item]):
            for i, img in enumerate(views(*pair)):
                board.paste(img, 18 + i * 138 + j * 32, y)
                board.paste(img.resize_nearest(16, 16), 18 + i * 138 + j * 16, y + 32)
        y += 54
        for i, (heading, strip) in enumerate((
            ("SKIN", packed([art for art, _ in all_pairs[item]])),
            (base, originals[base]), ("HOSTILE", originals["hostile"]),
        )):
            x = 18 + i * 280
            text_at(board, heading + " 2X", x, y, 2)
            board.paste(strip.resize_nearest(strip.width * 2, 64), x, y + 11)
        y += 84

    y += 14
    text_at(board, "PLATES - 96 X 48 AND 300 X 42", 18, y, 2)
    y += 26
    for item in PLATES:
        text_at(board, item, 18, y, 2)
        y += 16
        pairs = all_pairs[item]
        for j, pair in enumerate(pairs):
            variant = views(*pair)
            for i, (heading, img) in enumerate(zip(VIEWS, variant)):
                x = 18 + i * 106
                if j == 0:
                    text_at(board, heading, x, y, 2)
                board.paste(img, x, y + 12)
            y += 64
        for i, (heading, img) in enumerate(zip(VIEWS, views(*pairs[0]))):
            x = 18 + (i % 3) * 317
            block_y = y + (i // 3) * 56
            text_at(board, heading, x, block_y, 2)
            board.paste(nine_slice(img), x, block_y + 10)
        y += 174
        if len(pairs) > 1:
            for j, (art, _) in enumerate(pairs[1:], 2):
                x = 18 + (j - 2) * 317
                text_at(board, f"ORIGINAL {j}", x, y, 2)
                board.paste(nine_slice(art), x, y + 10)
            y += 62
    return board.crop(0, 0, 1130, y + 12)


def revision_preview(board, all_pairs, originals):
    shoe, mask = all_pairs["sign_horseshoe"][0]
    for x, label, art in (
        (18, "HORSESHOE", shoe), (162, "MASK", mask),
        (306, "MOON", recolor(shoe, CUTS["MOON"])), (450, "LUCK", originals["luck"]),
    ):
        text_at(board, label, x, 52, 2)
        board.paste(art.resize_nearest(128, 128), x, 66)
        board.paste(art.resize_nearest(16, 16), x + 56, 194)
    for y, item, label in ((67, "plate_stars", "STARS"), (127, "plate_iron", "IRON")):
        text_at(board, label + " 300 X 42", 625, y, 2)
        board.paste(nine_slice(all_pairs[item][0][0]), 625, y + 12)
    stars_detail = all_pairs["plate_stars"][0][0].crop(0, 0, 44, 27)
    text_at(board, "STARS DETAIL 4X", 938, 67, 2)
    board.paste(stars_detail.resize_nearest(176, 108), 938, 79)
    for y, item, base in ((222, "skin_knife_office", "knife"), (356, "skin_orbit_mug", "duo_iceblade")):
        text_at(board, item + " 4X", 18, y, 2)
        text_at(board, base + " 4X", 570, y, 2)
        for x, strip in ((18, packed([art for art, _ in all_pairs[item]])), (570, originals[base])):
            board.paste(strip.resize_nearest(strip.width * 4, 128), x, y + 10)
    return 513


def collect():
    sources = {}
    originals = {name: Image.load(ROOT / "out" / f"{name}.png") for name in (*ANGLES, "hostile")}
    originals["luck"] = Image.load(ROOT / "out" / "icon_luck.png")
    figures, manifest, summaries = {}, {}, {}
    for kind, group, name, size in (
        ("sign", SIGNS, "signs", (32, 32)),
        ("plate", PLATES, "plates", (96, 48)),
        ("skin", SKINS, "weapons", (32, 32)),
    ):
        for index, (item, spec) in enumerate(group.items()):
            base, palette = spec if kind == "skin" else (None, spec)
            frames = 4 if base or item == "plate_dawn" else 1
            file, mask = f"{item}.png", f"{item}_mask.png"
            accepted = item != REVISED_ITEM and ((OUT / file).exists() or (OUT / mask).exists())
            if accepted:
                strips = [Image.load(OUT / path) for path in (file, mask)]
                if any((strip.width, strip.height) != (size[0] * frames, size[1]) for strip in strips):
                    raise ValueError(f"{item}: неверная геометрия принятой ленты или маски")
                pairs = list(zip(*(cells(strip, size[0]) for strip in strips)))
            else:
                if item in REVISED_SOURCES:
                    raw = Image.load(SOURCE / f"{REVISED_SOURCES[item]}.png")
                else:
                    source_name, rect = SOURCE_OVERRIDES.get(item, (name, None))
                    if source_name not in sources:
                        sources[source_name] = Image.load(SOURCE / f"ogranka426_{source_name}.png")
                    atlas = sources[source_name]
                    raw = atlas.crop(*rect) if rect else source_cell(atlas, index, len(group) // 2)
                if item == "skin_orbit_mug":
                    pairs = mug_frames(raw, palette)
                elif item == "plate_stars":
                    pairs = stars_plate(raw, palette)
                else:
                    source = import_source(raw)
                    if kind == "sign":
                        pairs = sign(source, palette)
                    elif kind == "plate":
                        pairs = plate(source, item, palette, frames)
                    else:
                        pairs = weapon(source, item, base, palette, originals[base])
            figures[item] = pairs
            reference = cells(originals[base], 32) if base and item != "skin_orbit_mug" else None
            counts, colors = validate(item, pairs, size, kind, palette, reference)
            summaries[item] = counts, colors
            manifest[item] = {
                "file": file,
                "mask": mask,
                "cell": list(size),
                "frames": frames,
                "fps": 12 if kind == "skin" else 4 if frames > 1 else 0,
                "kind": kind,
                "zoneShare": round(sum(c[0] for c in counts) / sum(c[1] for c in counts), 4),
            }
            if kind == "plate":
                manifest[item]["slice"] = SLICE
            if base:
                manifest[item]["base"] = base
    return figures, manifest, summaries, originals


def main():
    figures, manifest, summaries, originals = collect()
    sheet = check_sheet(figures, originals)
    OUT.mkdir(parents=True, exist_ok=True)
    SHOT.parent.mkdir(parents=True, exist_ok=True)
    for item, pairs in figures.items():
        file, mask = (OUT / manifest[item][key] for key in ("file", "mask"))
        if item == REVISED_ITEM or not (file.exists() and mask.exists()):
            art, masks = zip(*pairs)
            packed(art).save(file)
            packed(masks).save(mask)
        counts, colors = summaries[item]
        shares = ", ".join(f"{zone / body:.1%} ({zone}/{body})" for zone, body, _ in counts)
        swatch_list = " ".join("#" + bytes(color).hex() for color in sorted(colors - set(WAX)))
        print(f"{item}: {shares} | {swatch_list}")
    (OUT / "items426.json").write_text(json.dumps(manifest, indent=2) + "\n")
    sheet.save(SHOT)


if __name__ == "__main__":
    main()
