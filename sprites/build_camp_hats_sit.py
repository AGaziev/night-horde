#!/usr/bin/env python3
"""Build the seated hat strips, per-pose attachment points and fitting proof."""

import argparse
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
from build_camp_ui_key import sample
from build_hats138 import FONT, INK, SPECS, label
from build_sprites import Image


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
CELL = 32
HERO_CELL = 96
FRAMES = 4
ANCHOR = (16, 30)
HOOD_ANCHOR = (16, 11)
HATS = ("banner", "crown", "feather", "halo", "hood", "horns")
FONT["8"] = (7, 5, 7, 5, 7)

RULES = {
    # Order is the same as HATS.
    "head": ("full", "full", "full", "float", "full", "full"),
    "hood": ("cover", "part", "full", "float", "cover", "part"),
    "helm": ("no", "part", "full", "float", "no", "part"),
    "hat": ("no", "part", "no", "float", "no", "part"),
}

# Pixels redrawn from the six _generated/camp_hat_sit_*.png studies.
# "." is transparent, "#" is ink, and a–d use the standing hat's swatches.
# Each pose is bottom-aligned; art and registration stay on the native grid.
BANNER_MAST = ("...#a",) * 7
BANNER_HELM = ("...###", "..#aab#", ".#aabbb#", "#aabbbba##", "#bb####b#.", ".##....#..")
HORN_HELM = ("..a....a..", ".a#....#a.", "#aa.##.aa#", "#bb#cc#bb#",
             ".##ccdc##.", "..#ccdc#..", "..######..")
HORN_MOUNT = (
    "....a......a....",
    "...aa......aa...",
    "..aa........aa..",
    ".#aa........aa#.",
    "#aab........baa#",
    "#abb#......#bba#",
    ".#bbc#....#cbb#.",
    "..####....####..",
)
BERET = ("....#dbc#.", "...#bbbbb#", "..#bbaaab#", "..#aaa##a#", "...######.")

# Sizes for transferring the new ImageGen hoods to the logical grid.
HOOD_SIZES = {
    "ranger": {0: (23, 21), 1: (24, 22), 3: (25, 20)},
    "stormcaller": {0: (24, 20), 1: (22, 22), 3: (23, 19)},
}

# Width, height and position for registering the generated trim to Herald's cutout.
HERALD_TRIM_FIT = {0: (26, 23, 3, 7), 1: (23, 25, 5, 6), 3: (24, 24, 4, 6)}

# Top-left of each sampled alpha relative to the measured pose top.
HOOD_ALPHA_OFFSETS = {
    "ranger": ((-9, 0), (-12, -1), (-12, -1), (-11, -1)),
    "herald": ((-11, -1), (-13, -3), (-13, -3), (-15, -1)),
    "smith": ((-14, -1), (-15, -1), (-15, -1), (-15, -1)),
    "stormcaller": ((-13, 0), (-12, 0), (-12, 0), (-15, 0)),
    "spearmaiden": ((-17, 1), (-18, -1), (-18, -1), (-16, -4)),
}
HOOD_VARIANTS = ("ranger", "herald", "base", "stormcaller", "spearmaiden")
HOOD_PHASES = (0, 1, 1, 3)
SMITH_HOOD_SIZE = {0: (24, 24), 1: (23, 20), 3: (23, 19)}
# Width and height before registration, then the front panel's horizontal nudge.
SPEAR_HOOD_FIT = {0: (26, 19, 1), 1: (26, 20, 2), 3: (26, 20, 2)}

ART = {
    ("banner", "base"): tuple(flag + BANNER_MAST + BANNER_HELM for flag in (
        ("...##.....", "...#a####.", "...#adddd#", "...#acdc#.", "...#ac##.."),
        ("...##...##", "...#a##dd#", "...#addc#.", "...#acc#..", "...#a##..."),
        ("...##.....", "...#a#....", "...#add###", "...#accdd#", "...#a#####"),
        ("...##.....", "...#a###..", "...#addd##", "...#acddc#", "...#ac###."),
    )),
    ("crown", "base"): (
        (".....#....", "...#.d.#..", ".#.a#d#a#.", "#daadaaa#a", "#baacaadb#", ".########."),
        (".....#....", "...#.d.#..", ".#.d#a#a#.", "#aaadaaada", "#baacaaab#", ".########."),
        (".....#....", "...#.d.#..", ".#.a#d#d#.", "#aaadaaa#a", "#baacaadb#", ".########."),
        (".....#....", "...#.d.#..", ".#.a#a#a#.", "#aaadaaada", "#baacaaab#", ".########."),
    ),
    ("crown", "mount"): (
        (".d.........d.", "#aa...d...aa#", "#baadacadaab#", ".#abbacabba#.", "..##bbbb##..."),
        (".d.........a.", "#aa...d...aa#", "#badaacadaab#", ".#abbacabba#.", "..##bbbb##..."),
        (".a.........d.", "#aa...d...aa#", "#baadacaadab#", ".#abbacabba#.", "..##bbbb##..."),
        (".d.........d.", "#aa...a...aa#", "#baadacadaab#", ".#abbdcabba#.", "..##bbbb##..."),
    ),
    ("feather", "base"): tuple(tip + BERET for tip in (
        ("cc#.......", ".dcc......", "..#dc.....", "...#d#...."),
        (".cc#......", "..cc......", "..#dc.....", "...#d#...."),
        ("cc#.......", ".dcc......", "..#dc.....", "...#c#...."),
        ("..........", "cc#.......", ".dcc......", "..#dd#...."),
    )),
    ("halo", "base"): (
        ("..#bbbb#..", ".bc....cb.", "#c......d#", ".ba....bb.", "..#aabb#.."),
        ("..#bbbb#..", ".bc....cb.", "#c......d#", ".bb....ab.", "..#bbaa#.."),
        ("..#bbaa#..", ".bc....ab.", "#c......d#", ".bb....bb.", "..#bbbb#.."),
        ("..#aabb#..", ".ba....cb.", "#c......d#", ".bb....bb.", "..#bbbb#.."),
    ),
    ("horns", "base"): (HORN_HELM,) * 3 + (
        HORN_HELM[:4] + (".##ccec##.", "..#ccec#..", HORN_HELM[-1]),
    ),
    ("horns", "mount"): (HORN_MOUNT,) * 3 + (
        HORN_MOUNT[:6] + (".#bbc#....#ebb#.", HORN_MOUNT[-1]),
    ),
}


def draw_cell(rows, swatches):
    width = max(map(len, rows))
    left = ANCHOR[0] - width // 2
    top = ANCHOR[1] + 1 - len(rows)
    palette = dict(zip("#abcde", (INK, *swatches)))
    cell = Image.blank(CELL, CELL)
    for y, row in enumerate(rows, top):
        for x, pixel in enumerate(row, left):
            if pixel != ".":
                if not (0 < x < CELL - 1 and 0 < y < CELL - 1):
                    raise ValueError(f"Art exceeds its cell margin at {(x, y)}")
                cell.set_pixel(x, y, palette[pixel])
    if cell.alpha_bbox()[3] != ANCHOR[1] + 1:
        raise ValueError("Art must touch the attachment line")
    return cell


def hood_tile(source, phase):
    row, col = divmod(phase, 2)
    return source.crop(col * source.width // 2, row * source.height // 2,
                       (col + 1) * source.width // 2, (row + 1) * source.height // 2)


def hood_cloth(shape, texture, width, height, palette):
    """Keep approved coverage and edge ink, registering the new cloth within it."""
    mask = sample(shape, width, height, palette=palette)
    cloth = sample(texture, width, height, palette=palette)
    fabric = palette[1:4]
    for y in range(height):
        for x in range(width):
            original = mask.pixel(x, y)
            if not original[3]:
                continue
            if original == INK and any(
                not alpha(mask, x + dx, y + dy) for dx, dy in ((0, -1), (-1, 0), (1, 0), (0, 1))
            ):
                continue
            color = cloth.pixel(x, y)
            mask.set_pixel(x, y, color if color in fabric else palette[2])
    return mask


def herald_hood(source, palette):
    shape = Image.load(SOURCE / "camp_hat_sit_hood_herald.png")
    texture = Image.load(SOURCE / "camp_hat_sit_hood_herald_rev3.png")
    frames = {}
    rim = palette[3]
    for phase, (width, height, left, top) in HERALD_TRIM_FIT.items():
        cloth = hood_cloth(hood_tile(shape, phase), hood_tile(texture, phase), 25, 25, palette)
        cell = Image.blank(CELL, CELL)
        cell.paste(cloth, 3, 6)
        trim = sample(hood_tile(source, phase), width, height, palette=palette)
        for y in range(height):
            for x in range(width):
                if trim.pixel(x, y) == rim and alpha(cell, left + x, top + y):
                    cell.set_pixel(left + x, top + y, rim)
        frames[phase] = cell
    return frames


def clean_hood_sample(art, palette):
    """Drop isolated alpha samples and re-quantize single-pixel color artifacts."""
    clean = art.copy()
    for y in range(art.height):
        for x in range(art.width):
            if not alpha(art, x, y):
                continue
            neighbors = [
                art.pixel(x + dx, y + dy)
                for dy in (-1, 0, 1) for dx in (-1, 0, 1)
                if (dx or dy) and alpha(art, x + dx, y + dy)
            ]
            color = art.pixel(x, y)
            if not neighbors:
                clean.set_pixel(x, y, (0, 0, 0, 0))
            elif color in (palette[1], palette[3]) and color not in neighbors:
                clean.set_pixel(x, y, max((INK, palette[2]), key=neighbors.count))
    return clean


def spear_panels(art):
    remaining = {(x, y) for y in range(art.height) for x in range(art.width) if alpha(art, x, y)}
    panels = []
    while remaining:
        panel = [remaining.pop()]
        for x, y in panel:
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    neighbor = (x + dx, y + dy)
                    if neighbor in remaining:
                        remaining.remove(neighbor)
                        panel.append(neighbor)
        if len(panel) > 1:
            panels.append(panel)
    if len(panels) != 2:
        raise ValueError("Spearmaiden's hood needs two cloth panels divided by alpha")
    return sorted(panels, key=lambda panel: min(x for x, _ in panel))


def spearmaiden_hood(source, palette):
    ready = Image.load(SOURCE / "camp_hat_sit_hood_spearmaiden_ready_rev3.png")
    frames = {}
    for phase, (width, height, front_nudge) in SPEAR_HOOD_FIT.items():
        tile = ready if phase == 3 else hood_tile(source, phase)
        art = sample(tile, width, height, palette=palette)
        rear, front = spear_panels(art)
        cell = Image.blank(CELL, CELL)
        # Both edges come from ImageGen. Register the panels across the pose's shaft.
        for panel, left in ((rear, 1), (front, 1 + front_nudge)):
            for x, y in panel:
                cell.set_pixel(left + x, 8 + y, art.pixel(x, y))
        frames[phase] = cell
    return frames


def load_hood(variant, palette):
    frames = {}
    if variant == "herald":
        source = Image.load(SOURCE / "camp_hat_sit_hood_herald_rev4.png")
        frames = herald_hood(source, palette)
    elif variant in HOOD_SIZES:
        source = Image.load(SOURCE / f"camp_hat_sit_hood_{variant}_rev4.png")
        ready = Image.load(SOURCE / "camp_hat_sit_hood_ranger_ready_rev4.png") if variant == "ranger" else source
        for phase, (width, height) in HOOD_SIZES[variant].items():
            tile = hood_tile(ready if phase == 3 else source, phase)
            art = clean_hood_sample(sample(tile, width, height, palette=palette), palette)
            cell = Image.blank(CELL, CELL)
            cell.paste(art, (CELL - width) // 2, 8)
            frames[phase] = cell
    elif variant == "base":
        source = Image.load(SOURCE / "camp_hat_sit_hood_base_rev3.png")
        for phase, (width, height) in SMITH_HOOD_SIZE.items():
            art = sample(hood_tile(source, phase), width, height, palette=palette)
            cell = Image.blank(CELL, CELL)
            cell.paste(art, 1, 6)
            frames[phase] = cell
    else:
        source = Image.load(SOURCE / "camp_hat_sit_hood_spearmaiden_rev3.png")
        frames = spearmaiden_hood(source, palette)
        for x, y in ((5, 14), (22, 10)):
            if frames[1].pixel(x, y) != palette[1]:
                raise ValueError(f"spearmaiden/1: stale cloth pixel fix at {(x, y)}")
            frames[1].set_pixel(x, y, palette[2])
    # Breathing translates the same artwork by one pixel via the attachment point.
    return [frames[phase] for phase in HOOD_PHASES]


def save_strip(file, frames):
    if len(frames) != FRAMES or len({bytes(f.pixels) for f in frames}) < 2:
        raise ValueError(f"{file} needs four animated frames")
    strip = Image.blank(CELL * FRAMES, CELL)
    for phase, frame in enumerate(frames):
        left, top, right, bottom = frame.alpha_bbox()
        if min(left, top, CELL - right, CELL - bottom) < 1:
            raise ValueError(f"{file} exceeds its cell margin")
        strip.paste(frame, phase * CELL, 0)
    path = OUT / file
    if not path.exists() or Image.load(path).pixels != strip.pixels:
        strip.save(path)
    if path.stat().st_size > 20_000:
        raise ValueError(f"{file} exceeds 20 KB")


def make_hats():
    hats = {}
    files = {}
    for name in HATS:
        filename = f"hat_{name}_sit"
        files[name] = {"file": f"{filename}.png", "mount": None}
        swatches = tuple(tuple(bytes.fromhex(value)) + (255,)
                         for value in SPECS[name][2].split())
        if name == "hood":
            files[name].update(anchor=HOOD_ANCHOR, variants={})
            for variant in HOOD_VARIANTS:
                file = files[name]["file"] if variant == "base" else f"{filename}_{variant}.png"
                frames = load_hood(variant, (INK, *swatches))
                save_strip(file, frames)
                hats[name, variant] = frames
                if variant != "base":
                    files[name]["variants"][variant] = file
            continue
        for variant in ("base", "mount"):
            poses = ART.get((name, variant))
            if poses is None:
                continue
            frames = [draw_cell(rows, swatches) for rows in poses]
            hats[name, variant] = frames
            suffix = "_mount" if variant == "mount" else ""
            file = f"{filename}{suffix}.png"
            save_strip(file, frames)
            if variant == "mount":
                files[name]["mount"] = file
    return hats, files


def alpha(frame, x, y):
    return 0 <= x < frame.width and 0 <= y < frame.height and frame.pixel(x, y)[3] != 0


def load_heroes(fit, source=OUT):
    heroes = {}
    for hero, entry in fit.items():
        strip = Image.load(source / f"{hero}_sit.png")
        if (strip.width, strip.height) != (HERO_CELL * FRAMES, HERO_CELL):
            raise ValueError(f"Unexpected seated strip size for {hero}")
        frames = [strip.crop(i * HERO_CELL, 0, (i + 1) * HERO_CELL, HERO_CELL)
                  for i in range(FRAMES)]
        if len(entry["frames"]) != FRAMES:
            raise ValueError(f"{hero} needs four sets of head measurements")
        for frame, marks in zip(frames, entry["frames"]):
            left, right, y = marks["row"]
            if not (alpha(frame, *marks["top"]) and
                    all(alpha(frame, x, y) for x in range(left, right + 1))):
                raise ValueError(f"Stale head measurements for {hero}: {marks}")
        heroes[hero] = frames
    return heroes


def hat_crown_point(hero, frame, marks):
    top_x, top_y = marks["top"]
    row_y = marks["row"][2]
    if hero == "witch":
        # Two rows above the first brim pixels, the cone and bent tip are apart.
        section_y, contact_y = row_y - 2, row_y + 2
    else:
        # Measure the alchemist's crown before the tail and brim join its run.
        section_y, contact_y = top_y + 1, top_y + 2
    center = min((x for x in range(frame.width) if alpha(frame, x, section_y)),
                 key=lambda x: abs(x - top_x))
    left = right = center
    while alpha(frame, left - 1, section_y):
        left -= 1
    while alpha(frame, right + 1, section_y):
        right += 1
    x = (left + right) // 2
    if not alpha(frame, x, contact_y):
        raise ValueError(f"{hero}/crown: ring misses the hat below its alpha section")
    return x, contact_y


def fit_point(hero, frame, marks, hat, rule, art):
    top_x, top_y = marks["top"]
    left, right, row_y = marks["row"]
    crown_x, crown_y = marks["crown"]
    middle = (left + right + 1) // 2
    if rule == "no":
        return crown_x, crown_y
    if rule == "float":
        if hero == "spearmaiden":
            # The measured top is the hair, but the foreground spear is higher.
            top_x = max(top_x, right - 2)
        return top_x, top_y - 3

    bottom = [x - ANCHOR[0] for x in range(CELL) if alpha(art, x, ANCHOR[1])]
    if rule == "part":
        y = row_y
        preferred = middle
        if hat == "crown" and hero == "knight":
            preferred = right - 4  # Clear the plume.
    elif rule == "cover":
        y = row_y
        preferred = (top_x + middle + 1) // 2
    else:
        # The supplied crown locates the skull. Use its upper rows so the
        # lower brim does not descend to the eye line on the small sprite.
        y = min(crown_y, top_y + 4)
        preferred = crown_x
        if hero == "spearmaiden":
            preferred = max(preferred, right - 2)
        if hero == "knight":  # Plume is left of the usable steel crown.
            y = crown_y
            preferred = max(x for x in range(left, min(HERO_CELL, right + 16))
                            if alpha(frame, x, y)) - 3

    def contact(x):
        return sum(alpha(frame, x + dx, y) and
                   (rule != "part" or left <= x + dx <= right)
                   for dx in bottom)

    x = max(range(preferred - 2, preferred + 3),
            key=lambda x: (contact(x), -abs(x - preferred)))
    if not contact(x):
        raise ValueError(f"{hero}/{hat}: bottom rim misses the silhouette")
    if hat == "horns" and rule == "part":
        for side in (-1, 1):
            overlap = sum(left <= x + dx <= right and alpha(frame, x + dx, y)
                          for dx in bottom if dx * side > 0)
            if overlap < 2:
                raise ValueError(f"{hero}/{hat}: horn foot misses the mounting row")
    return x, y


def make_placements(fit, heroes, hats):
    place = {}
    for hero, entry in fit.items():
        place[hero] = {}
        for name, rule in zip(HATS, RULES[entry["class"]]):
            variant = "mount" if rule == "part" else "base"
            if name == "hood" and rule != "no":
                variant = hero if hero != "smith" else "base"
                points = []
                for marks, (dx, dy), art in zip(entry["frames"], HOOD_ALPHA_OFFSETS[hero], hats[name, variant]):
                    x, y = marks["top"]
                    left, top, _, _ = art.alpha_bbox()
                    points.append((x + dx - left + HOOD_ANCHOR[0],
                                   y + dy - top + HOOD_ANCHOR[1]))
                place[hero][name] = {"rule": rule, "sheet": variant, "points": points}
                continue
            points = []
            for frame, marks, art in zip(heroes[hero], entry["frames"],
                                         hats[name, variant]):
                x0, _, x1, _ = art.alpha_bbox()
                left, right, _ = marks["row"]
                if rule != "no" and x1 - x0 > right - left + 3:
                    raise ValueError(f"{hero}/{name}: hat exceeds the head width by more than 2 px")
                if name == "crown" and entry["class"] == "hat":
                    points.append(hat_crown_point(hero, frame, marks))
                else:
                    points.append(fit_point(hero, frame, marks, name, rule, art))
            place[hero][name] = {"rule": rule, "sheet": variant, "points": points}
    return place


BASE = (12, 15, 13, 255)
NO_HAT = (134, 139, 136, 255)
VIEW = (27, 24, 83, 94)
VIEW_W = VIEW[2] - VIEW[0]
VIEW_H = VIEW[3] - VIEW[1]
GUTTER = 10
HEADER = 48
CAPTION = 90
LINEUP = {
    "knight": "feather",
    "witch": "crown",
    "ranger": "hood",
    "herald": "hood",
    "smith": "hood",
    "stormcaller": "hood",
    "alchemist": "crown",
    "spearmaiden": "hood",
}


def pose_tile(hero, art, placement, phase, ground, anchor):
    pane = Image.blank(VIEW_W, VIEW_H, BASE)
    pane.paste(ground, 0, 0)
    offset_x, offset_y = -VIEW[0], -VIEW[1]
    rule = placement["rule"]
    x, y = placement["points"][phase]
    ax, ay = x - anchor[0] + offset_x, y - anchor[1] + offset_y
    if rule == "float":
        # The spear remains in front of the ring.
        pane.paste(art, ax, ay)
    pane.paste(hero, offset_x, offset_y)
    if rule not in {"float", "no"}:
        pane.paste(art, ax, ay)
    if rule == "no":
        for step in range(-2, 3):
            pane.set_pixel(50 + step, 39 + step, NO_HAT)
            pane.set_pixel(50 + step, 39 - step, NO_HAT)
    return pane


def section_size(scale):
    return (2 * (CAPTION + FRAMES * VIEW_W * scale) + 3 * GUTTER,
            4 * (HEADER + len(HATS) * VIEW_H * scale) + 5 * GUTTER)


def draw_section(proof, y_start, scale, heroes, tiles):
    block_w = CAPTION + FRAMES * VIEW_W * scale
    block_h = HEADER + len(HATS) * VIEW_H * scale
    for index, name in enumerate(heroes):
        row, col = divmod(index, 2)
        left = GUTTER + col * (block_w + GUTTER)
        top = y_start + GUTTER + row * (block_h + GUTTER)
        label(proof, name.upper(), left, top)
        for phase in range(FRAMES):
            x = left + CAPTION + phase * VIEW_W * scale
            label(proof, str(phase), x + (VIEW_W * scale - 9) // 2, top + 23)
            for rank, hat in enumerate(HATS):
                y = top + HEADER + rank * VIEW_H * scale
                if phase == 0:
                    label(proof, hat.upper(), left, y + VIEW_H * scale // 2 - 7)
                tile = tiles[name, hat, phase]
                proof.paste(tile.resize_nearest(VIEW_W * scale, VIEW_H * scale), x, y)


def make_tiles(heroes, hats, metadata, pairs, source=OUT):
    ground = Image.load(source / "ground.png").crop(0, 0, VIEW_W, VIEW_H)
    tiles = {}
    for hero, hat in pairs:
        placement = metadata["place"][hero][hat]
        anchor = metadata["hats"][hat].get("anchor", metadata["anchor"])
        arts = hats[hat, placement["sheet"]]
        for phase, (frame, art) in enumerate(zip(heroes[hero], arts)):
            tiles[hero, hat, phase] = pose_tile(frame, art, placement, phase, ground, anchor)
    return tiles


def make_proof(heroes, tiles):
    width, large_h = section_size(4)
    _, small_h = section_size(2)
    proof = Image.blank(width, large_h + small_h + 2 * VIEW_H + 115, BASE)
    label(proof, "CAMP HATS 4X", GUTTER, GUTTER)
    draw_section(proof, 27, 4, heroes, tiles)
    label(proof, "CAMP HATS 2X", GUTTER, large_h + 30)
    draw_section(proof, large_h + 52, 2, heroes, tiles)
    lineup = Image.blank(len(heroes) * 138 + GUTTER, 2 * VIEW_H + 56, BASE)
    label(lineup, "FRAME 1   2X", GUTTER, GUTTER)
    for index, hero in enumerate(heroes):
        x = GUTTER + index * 138
        label(lineup, hero.upper(), x, 32)
        tile = tiles[hero, LINEUP[hero], 1]
        lineup.paste(tile.resize_nearest(2 * VIEW_W, 2 * VIEW_H), x, 54)
    proof.paste(lineup, 0, large_h + small_h + 48)
    SHOTS.mkdir(exist_ok=True)
    proof.save(SHOTS / "camp-hats-sit.png", compress_level=6)
    lineup.save(SHOTS / "camp-hats-sit-row.png", compress_level=6)


def baseline_tiles(revision, pairs):
    def read_blob(file):
        return subprocess.check_output(["git", "show", f"{revision}:./out/{file}"], cwd=ROOT)

    metadata = json.loads(read_blob("hats-sit.json"))
    fit = json.loads(read_blob("hat-fit-sit.json"))
    with TemporaryDirectory() as directory:
        source = Path(directory)
        for file in ("ground.png", *(f"{hero}_sit.png" for hero in fit)):
            (source / file).write_bytes(read_blob(file))
        heroes = load_heroes(fit, source)
        hats = {}
        for hero, hat in pairs:
            sheet = metadata["place"][hero][hat]["sheet"]
            if (hat, sheet) in hats:
                continue
            entry = metadata["hats"][hat]
            file = {"base": entry["file"], "mount": entry["mount"], **entry.get("variants", {})}[sheet]
            path = source / file
            path.write_bytes(read_blob(file))
            strip = Image.load(path)
            hats[hat, sheet] = [strip.crop(i * CELL, 0, (i + 1) * CELL, CELL) for i in range(FRAMES)]
        return make_tiles(heroes, hats, metadata, pairs, source)


def make_comparison(heroes, hats, metadata, revision):
    pairs = [(hero, "hood") for hero in ("smith", "ranger", "herald", "stormcaller", "spearmaiden")]
    before = baseline_tiles(revision, pairs)
    after = make_tiles(heroes, hats, metadata, pairs)
    crop = (0, 6, 48, 57)
    crop_width, crop_height = crop[2] - crop[0], crop[3] - crop[1]
    caption = 146
    scales = (4, 8)
    section_heights = [HEADER + len(pairs) * (crop_height * scale + GUTTER) for scale in scales]
    canvas_width = caption + 2 * FRAMES * crop_width * max(scales) + 2 * GUTTER
    comparison = Image.blank(canvas_width, sum(section_heights), BASE)
    top = 0
    for scale, section_height in zip(scales, section_heights):
        width, height = crop_width * scale, crop_height * scale
        group = FRAMES * width + GUTTER
        label(comparison, f"{scale}X", GUTTER, top + GUTTER)
        for index, (title, tiles) in enumerate((("BEFORE", before), ("AFTER", after))):
            start = caption + index * group
            label(comparison, title, start, top + GUTTER)
            for phase in range(FRAMES):
                x = start + phase * width
                label(comparison, str(phase), x + width // 2, top + 30)
                for row, (hero, hat) in enumerate(pairs):
                    y = top + HEADER + row * (height + GUTTER)
                    if index == phase == 0:
                        label(comparison, hero.upper(), GUTTER, y + 24)
                    tile = tiles[hero, hat, phase].crop(*crop)
                    comparison.paste(tile.resize_nearest(width, height), x, y)
        top += section_height
    comparison.save(SHOTS / "camp-hats-sit-fix.png", compress_level=6)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compare", metavar="REVISION", help="compare hoods at 4x and 8x against a Git revision")
    args = parser.parse_args()
    fit = json.loads((OUT / "hat-fit-sit.json").read_text())
    heroes = load_heroes(fit)
    hats, files = make_hats()
    place = make_placements(fit, heroes, hats)
    metadata = {"cell": [CELL, CELL], "frames": FRAMES, "anchor": ANCHOR,
                "hats": files, "place": place}
    (OUT / "hats-sit.json").write_text(json.dumps(metadata, indent=2) + "\n")
    pairs = [(hero, hat) for hero in heroes for hat in HATS]
    make_proof(heroes, make_tiles(heroes, hats, metadata, pairs))
    if args.compare:
        make_comparison(heroes, hats, metadata, args.compare)
    print(f"{len(hats)} strips, {len(heroes) * len(HATS) * FRAMES} fittings")


if __name__ == "__main__":
    main()
