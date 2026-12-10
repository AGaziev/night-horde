#!/usr/bin/env python3
"""Build the seated hat strips, per-pose attachment points and fitting proof."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_hats138 import INK, SPECS, label
from build_sprites import Image


ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
CELL = 32
HERO_CELL = 96
FRAMES = 4
ANCHOR = (16, 30)
HATS = ("banner", "crown", "feather", "halo", "hood", "horns")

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
COWL = ("...#aab##.", "...#aabb#.", "..#aabbd##", "..#aabc##.",
        ".#aabc##..", ".#bcc#b#..", "###..###..")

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
        ("......d...", "..d...a.a.", "#dadaaaada", "#daaaacaab", ".##bbbb##."),
        ("......d...", "..d...a.a.", "#aadaaaada", "#aadaacaab", ".##bbbb##."),
        ("......d...", "..a...d.a.", "#aadaaaada", "#aaaaacaab", ".##bbbb##."),
        ("......d...", "..a...a.d.", "#aadaaaada", "#aaaaacdab", ".##bbbb##."),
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
    ("hood", "base"): tuple(tip + COWL for tip in (
        ("..####....", ".#bcbb##..", "#a##abb##."),
        (".#####....", "#bbcbb##..", "#..#abb##."),
        ("..####....", ".#bcbb##..", "#aa#abb##."),
        ("..........", ".#####....", "#a#cbbb##."),
    )),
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


def make_hats():
    hats = {}
    files = {}
    for name in HATS:
        filename = f"hat_{name}_sit"
        files[name] = {"file": f"{filename}.png", "mount": None}
        swatches = tuple(tuple(bytes.fromhex(value)) + (255,)
                         for value in SPECS[name][2].split())
        for variant in ("base", "mount"):
            poses = ART.get((name, variant))
            if poses is None:
                continue
            frames = [draw_cell(rows, swatches) for rows in poses]
            if len(frames) != FRAMES or len({bytes(f.pixels) for f in frames}) < 2:
                raise ValueError(f"{name}/{variant} needs four animated frames")
            hats[name, variant] = frames
            suffix = "_mount" if variant == "mount" else ""
            file = f"{filename}{suffix}.png"
            strip = Image.blank(CELL * FRAMES, CELL)
            for phase, frame in enumerate(frames):
                strip.paste(frame, phase * CELL, 0)
            path = OUT / file
            strip.save(path)
            if path.stat().st_size > 20_000:
                raise ValueError(f"{file} exceeds 20 KB")
            if variant == "mount":
                files[name]["mount"] = file
    return hats, files


def alpha(frame, x, y):
    return 0 <= x < frame.width and 0 <= y < frame.height and frame.pixel(x, y)[3] != 0


def load_heroes(fit):
    heroes = {}
    for hero, entry in fit.items():
        strip = Image.load(OUT / f"{hero}_sit.png")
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
        if hat == "crown":
            # Stay to the right of the witch's cone and the knight's plume.
            if hero == "witch":
                preferred = right - 5
            elif hero == "alchemist":
                preferred = right - 6  # Save the two square goggle lenses.
            elif hero == "knight":
                preferred = right - 4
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
            points = []
            for frame, marks, art in zip(heroes[hero], entry["frames"],
                                         hats[name, variant]):
                x0, _, x1, _ = art.alpha_bbox()
                left, right, _ = marks["row"]
                if rule != "no" and x1 - x0 > right - left + 3:
                    raise ValueError(f"{hero}/{name}: hat exceeds the head width by more than 2 px")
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
    "ranger": "horns",
    "herald": "hood",
    "smith": "banner",
    "stormcaller": "feather",
    "alchemist": "crown",
    "spearmaiden": "halo",
}


def pose_tile(hero, art, placement, phase, ground):
    pane = Image.blank(VIEW_W, VIEW_H, BASE)
    pane.paste(ground, 0, 0)
    offset_x, offset_y = -VIEW[0], -VIEW[1]
    rule = placement["rule"]
    x, y = placement["points"][phase]
    ax, ay = x - ANCHOR[0] + offset_x, y - ANCHOR[1] + offset_y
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


def make_proof(heroes, hats, placements):
    ground = Image.load(OUT / "ground.png").crop(0, 0, VIEW_W, VIEW_H)
    tiles = {
        (hero, hat, phase): pose_tile(frame, hats[hat, placement["sheet"]][phase],
                                      placement, phase, ground)
        for hero, frames in heroes.items()
        for hat, placement in placements[hero].items()
        for phase, frame in enumerate(frames)
    }
    width, large_h = section_size(4)
    _, small_h = section_size(2)
    proof = Image.blank(width, large_h + small_h + 2 * VIEW_H + 115, BASE)
    label(proof, "CAMP HATS 4X", GUTTER, GUTTER)
    draw_section(proof, 27, 4, heroes, tiles)
    label(proof, "CAMP HATS 2X", GUTTER, large_h + 30)
    draw_section(proof, large_h + 52, 2, heroes, tiles)
    top = large_h + small_h + 58
    label(proof, "FRAME 1   2X", GUTTER, top)
    for index, hero in enumerate(heroes):
        hat = LINEUP[hero]
        if placements[hero][hat]["rule"] == "no":
            raise ValueError(f"{hero}/{hat}: lineup needs a visible hat")
        x = GUTTER + index * 138
        label(proof, hero.upper(), x, top + 22)
        tile = tiles[hero, hat, 1]
        proof.paste(tile.resize_nearest(2 * VIEW_W, 2 * VIEW_H), x, top + 44)
    SHOTS.mkdir(exist_ok=True)
    proof.save(SHOTS / "camp-hats-sit.png", compress_level=6)


def main():
    fit = json.loads((OUT / "hat-fit-sit.json").read_text())
    heroes = load_heroes(fit)
    hats, files = make_hats()
    place = make_placements(fit, heroes, hats)
    metadata = {"cell": [CELL, CELL], "frames": FRAMES, "anchor": ANCHOR,
                "hats": files, "place": place}
    (OUT / "hats-sit.json").write_text(json.dumps(metadata, indent=2) + "\n")
    make_proof(heroes, hats, place)
    print(f"{len(hats)} strips, {len(heroes) * len(HATS) * FRAMES} fittings")


if __name__ == "__main__":
    main()
