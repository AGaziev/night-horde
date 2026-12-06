#!/usr/bin/env python3
"""Build the first-wave duo sheets and their ground comparison."""

import json
from math import hypot
from pathlib import Path

from build_sprites import Image, build_strip, connected_components


ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
SPECS = {
    key: {"file": f"{key}.png", "cell": list(cell), "frames": frames,
          "fps": fps, "anchor": list(anchor), "bodyRadius": radius}
    for key, cell, frames, fps, anchor, radius in (
        ("duo_rod", (32, 64), 4, 8, (16, 60), 8),
        ("duo_arc", (32, 16), 4, 12, (0, 8), 8),
        ("duo_hook", (32, 32), 4, 12, (16, 16), 8),
        ("duo_hookchain", (16, 8), 2, 8, (8, 4), 4),
        ("duo_hooked", (16, 16), 1, 1, (8, 8), 6),
        ("duo_iceblade", (32, 32), 4, 12, (16, 16), 10),
        ("duo_statue", (64, 64), 2, 1, (32, 52), 16),
        ("duo_statue_big", (96, 96), 2, 1, (48, 80), 22),
        ("duo_iceshards", (64, 64), 4, 12, (32, 32), 26),
        ("duo_dashcut", (48, 48), 4, 12, (0, 24), 22),
        ("duo_furrow", (32, 32), 4, 8, (16, 16), 16),
        *((f"icon_duo_{name}", (32, 32), 1, 1, (16, 16), 12)
          for name in ("rods", "hunter", "fortress", "firedash")),
    )
}
TILED = {
    "duo_arc": (7, 9),
    "duo_hookchain": (3, 4),
    "duo_dashcut": (17, 31),
    "duo_furrow": (14, 18),
}


def palette(colors: str) -> tuple:
    return tuple((*bytes.fromhex(color), 255) for color in colors.split())


ICE = palette("101a32 1b3257 294b77 386790 5384ab 73a7cb 97c9e2 bde7f2 e8f8fc")
NAVY, BLUE, CYAN, WHITE = ICE[0], ICE[3], ICE[-2], ICE[-1]
STEEL = palette("151321 2b2b3c 45445a 61647b 81879c a3adbf c3ccda e5eef3 644331 a46c49 d69564")
IRON = palette("151321 2b2b3c 45445a 61647b 81879c 644331 a46c49")
WOOD = palette("17111f 341f27 563038 744534 99603c bd7b4c dbab74 40455b 737f97 a7b6c8") + (BLUE, CYAN, WHITE)
FIRE = palette("260f1b 431620 6b2020 942d1d b74920 d47325 e99f30 f8c344 ffe186 fff2cc")
COALS = palette("170e1b 251b28 3b2932 553132 712c22 a53e21 d46121 f59b2e ffd86b")
TRANSPARENT = (0, 0, 0, 0)


def pixels(frame: Image) -> set[tuple[int, int]]:
    return {(x, y) for y in range(frame.height) for x in range(frame.width) if frame.pixel(x, y)[3]}


def source(asset: str, width: int, height: int, colors: tuple, *, min_area: int = 2) -> Image:
    # Fit the cropped generated pose with the shared nearest-neighbor sampler.
    fit = build_strip(asset, 1, (width, height), width * height, 0, False)
    art = Image.blank(width, height)
    remap = {}
    for part in connected_components(pixels(fit)):
        if len(part) < min_area:
            continue
        for x, y in part:
            rgb = fit.pixel(x, y)[:3]
            if rgb not in remap:
                remap[rgb] = min(colors, key=lambda swatch: sum(
                    (a - b) ** 2 for a, b in zip(rgb, swatch)
                ))
            art.set_pixel(x, y, remap[rgb])
    return art.crop(*art.alpha_bbox())


def centered(art: Image, width: int, height: int) -> Image:
    frame = Image.blank(width, height)
    frame.paste(art, (width - art.width) // 2, (height - art.height) // 2)
    return frame


def path_pixels(points: tuple) -> set[tuple[int, int]]:
    """Trace a pixel path including its endpoints."""
    result = set()
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        steps = max(abs(x1 - x0), abs(y1 - y0), 1)
        for step in range(steps + 1):
            result.add((round(x0 + (x1 - x0) * step / steps),
                        round(y0 + (y1 - y0) * step / steps)))
    return result


def trace(frame: Image, points: tuple, color: tuple) -> None:
    for x, y in path_pixels(points):
        if 0 <= x < frame.width and 0 <= y < frame.height:
            frame.set_pixel(x, y, color)


def electric(frame: Image, core: tuple, branches: tuple, ink: tuple) -> None:
    points = path_pixels(core)
    for x, y in points:
        for xx, yy in ((x - 1, y), (x, y - 1), (x + 1, y), (x, y + 1)):
            if 0 <= xx < frame.width and 0 <= yy < frame.height:
                frame.set_pixel(xx, yy, ink)
    for branch in branches:
        trace(frame, branch, BLUE)
    trace(frame, core, CYAN)
    trace(frame, core[1:-1], WHITE)


def rod_frames() -> list[Image]:
    pose = source("duo_rod", 32, 64, WOOD)
    # The generated corona supplies the placement. Keep its silhouette out of the shaft frames.
    spear = pose.crop(0, 9, pose.width, pose.height).resize_nearest(pose.width, 51)
    base = Image.blank(32, 64)
    base.paste(spear, 16 - spear.width // 2, 10)
    # Restore the very tip and the glint on the tightly wrapped copper.
    trace(base, ((16, 10), (16, 13)), WOOD[8])
    for y in (17, 19, 21):
        trace(base, ((14, y + 1), (18, y)), WOOD[5])
        base.set_pixel(17, y, WOOD[6])

    sparks = (
        (((12, 4), (14, 5), (16, 8), (16, 10)), (((16, 8), (19, 6), (19, 4)),)),
        (((18, 2), (18, 5), (15, 7), (16, 10)), (((15, 7), (12, 7), (10, 5)),)),
        (((21, 4), (19, 5), (17, 6), (16, 10)), (((17, 6), (15, 5), (14, 3)),)),
        (((13, 3), (15, 4), (15, 7), (16, 10)), (((15, 7), (18, 8), (21, 7)),)),
    )
    frames = []
    for core, branches in sparks:
        frame = base.copy()
        electric(frame, core, branches, WOOD[0])
        frames.append(frame)
    return frames


def arc_frames() -> list[Image]:
    generated = source("duo_arc", 34, 16, ICE)
    arc = centered(generated, 34, 16)
    bright = set(ICE[-3:])
    columns = (5, 9, 12, 17, 21, 26)
    heights = []
    for x in columns:
        sample = [y for y in range(16) if arc.pixel(x + 1, y) in bright]
        heights.append(round(sum(sample) / len(sample)) if sample else 8)
    offsets = ((-2, 2, -2, 2, -2, 1), (1, -3, 2, -3, 2, -1),
               (-2, 0, 2, -2, 2, -1), (2, -2, 0, 2, -3, 1))
    frames = []
    for index, variation in enumerate(offsets):
        middle = tuple((x, min(12, max(3, y + dy)))
                       for x, y, dy in zip(columns, heights, variation))
        joint_x, joint_y = middle[2 + index % 2]
        fork = ((joint_x, joint_y), (joint_x + 2, joint_y - 2), (joint_x + 5, joint_y - 3))
        frame = Image.blank(32, 16)
        electric(frame, ((0, 8), (2, 8), *middle, (29, 8), (31, 8)), (fork,), NAVY)
        for x in (0, 1, 30, 31):
            frame.set_pixel(x, 8, WHITE)
        frames.append(frame)
    return frames


def glint_frames(art: Image, ramp: tuple) -> list[Image]:
    """Move a narrow specular band across the generated bevel, preserving its silhouette."""
    frames = []
    bevel = set(ramp[-3:])
    for index in range(4):
        frame = art.copy()
        for x, y in pixels(art):
            if art.pixel(x, y) in bevel and abs(x + y // 4 - (8 + 6 * index)) <= 1:
                frame.set_pixel(x, y, ramp[-1])
        frames.append(frame)
    return frames


def chain_frames() -> list[Image]:
    art = source("duo_hookchain", 27, 11, IRON).resize_nearest(16, 6)
    base = centered(art, 16, 8)
    # Shared end caps are the connecting pin of the next link.
    for x in (0, 15):
        for y in range(8):
            base.set_pixel(x, y, TRANSPARENT)
        base.set_pixel(x, 3, IRON[1])
        base.set_pixel(x, 4, IRON[2])
    for y in range(3, 6):
        base.set_pixel(14, y, IRON[2 if y == 4 else 1])
    frames = []
    for glint in (5, 10):
        frame = base.copy()
        for x in range(glint, glint + 2):
            for y in (2, 5):
                if base.pixel(x, y)[3]:
                    frame.set_pixel(x, y, IRON[4] if y == 2 else IRON[-1])
        frames.append(frame)
    return frames


def statue_frames(size: int, feet: int) -> list[Image]:
    art = source("duo_statue", size * 2, size * 2, ICE, min_area=30)
    width = size - (8 if size == 64 else 10)
    shell = centered(art.resize_nearest(width, feet + 1), size, feet + 7)
    intact = Image.blank(size, size)
    intact.paste(shell, 0, 0)
    # Leave clear panes in the crown so the shoulders and face can show through.
    for pane in (
        ((18, 19), (23, 10), (34, 6), (31, 14), (26, 17)),
        ((35, 7), (45, 11), (53, 20), (46, 23), (41, 17), (35, 14)),
    ):
        border = path_pixels(tuple((round(x * size / 64), round(y * size / 64))
                                   for x, y in (*pane, pane[0])))
        for y in range(min(y for _, y in border), max(y for _, y in border) + 1):
            row = [x for x, row_y in border if row_y == y]
            for x in range(min(row), max(row) + 1):
                if all(shell.pixel(xx, yy)[3] for xx, yy in
                       ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))):
                    intact.set_pixel(x, y, TRANSPARENT)
    cracked = intact.copy()
    # The cracks branch in the shell's cap and side facets, leaving the central opening clear.
    cracks = (
        ((31, 5), (34, 13), (31, 18), (34, 22)),
        ((34, 13), (41, 12), (47, 17)),
        ((49, 26), (45, 28), (50, 34), (45, 39), (46, 46), (39, 51)),
        ((50, 34), (55, 37), (55, 43)),
        ((13, 33), (17, 36), (13, 42), (16, 47)),
    )
    for fracture in cracks:
        scaled = tuple((round(x * size / 64), round(y * size / 64)) for x, y in fracture)
        for x, y in path_pixels(scaled):
            if intact.pixel(x, y)[3]:
                cracked.set_pixel(x, y, NAVY)
                if intact.pixel(x + 1, y)[3]:
                    cracked.set_pixel(x + 1, y, CYAN)
    return [intact, cracked]


def shard_frames() -> list[Image]:
    art = centered(source("duo_iceshards", 56, 56, ICE), 60, 60)
    parts = sorted(connected_components(pixels(art)), key=len, reverse=True)[:6]
    shards = []
    for part in parts:
        left, right = min(x for x, _ in part), max(x for x, _ in part) + 1
        top, bottom = min(y for _, y in part), max(y for _, y in part) + 1
        chip = Image.blank(right - left, bottom - top)
        for x, y in part:
            chip.set_pixel(x - left, y - top, art.pixel(x, y))
        dx, dy = (left + right) / 2 - 30, (top + bottom) / 2 - 30
        radius = hypot(dx, dy)
        shards.append((chip, dx / radius, dy / radius))

    flash = Image.blank(64, 64)
    electric(flash, ((25, 23), (28, 29), (34, 30), (32, 34), (38, 41)),
             (((28, 29), (21, 32)), ((34, 30), (42, 26)), ((32, 34), (24, 39))), NAVY)
    frames = [flash]
    for count, reach, length in ((6, 11, 12), (6, 18, 9), (4, 23, 6)):
        frame = Image.blank(64, 64)
        for chip, dx, dy in shards[:count]:
            scale = length / max(chip.width, chip.height)
            width, height = max(2, round(chip.width * scale)), max(2, round(chip.height * scale))
            piece = chip.resize_nearest(width, height)
            frame.paste(piece, round(32 + dx * reach - width / 2),
                        round(32 + dy * reach - height / 2))
        frames.append(frame)
    return frames


def fire_tiles(asset: str, width: int, height: int, colors: tuple) -> list[Image]:
    ground_fire = asset == "duo_furrow"
    band = 19 if ground_fire else 44
    generated = source(asset, width * 2, height * 2, colors)
    art = generated.crop(5, 0, generated.width - 8, generated.height).resize_nearest(width + 8, band)
    start, stop = TILED[asset]
    center = height // 2
    # Match the section through the embers exactly at both ends and across every frame.
    ramp = (1, 2, 5, 3, 1) if ground_fire else (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 7, 6, 3, 0)
    seam = list(zip(range(start, stop + 1), ramp))
    frames = []
    for index, phase in enumerate((2, 5, 3, 0)):
        frame = Image.blank(width, height)
        for x in range(width):
            edge_distance = min(x, width - x - 1)
            for y in range(height):
                dy = y - center
                if edge_distance >= 2 and abs(dy) <= (stop - center) + 3 * edge_distance:
                    # Shift the flame textures a few pixels while preserving the vertical footprint.
                    sy = y - (height - band) // 2
                    if 0 <= sy < band:
                        color = art.pixel(x + phase, sy)
                        if color[3]:
                            frame.set_pixel(x, y, color)
            if edge_distance < 5:
                for y, shade in seam:
                    sampled = frame.pixel(x, y)
                    if edge_distance < 2 or not sampled[3]:
                        frame.set_pixel(x, y, colors[shade])
                    elif not ground_fire:
                        weight = (edge_distance - 1) / 4
                        mixed = round(shade * (1 - weight) + colors.index(sampled) * weight)
                        frame.set_pixel(x, y, colors[mixed])
            elif ground_fire:
                # The narrow line is the floor fissure beneath the moving tongues.
                y = center + (x // 5 % 3) - 1
                color = frame.pixel(x, y)
                if color in (*COALS[:4], TRANSPARENT):
                    frame.set_pixel(x, y, COALS[5 + (x + index) % 2])
        if not ground_fire:
            parts = connected_components(pixels(frame))
            for part in parts:
                if len(part) <= 2:
                    for x, y in part:
                        frame.set_pixel(x, y, TRANSPARENT)
        frames.append(frame)
    return frames


def make_frames() -> dict[str, list[Image]]:
    frames = {
        "duo_rod": rod_frames(),
        "duo_arc": arc_frames(),
        "duo_hook": glint_frames(centered(source("duo_hook", 28, 28, STEEL), 32, 32), STEEL[:8]),
        "duo_hookchain": chain_frames(),
        "duo_hooked": [centered(source("duo_hooked", 14, 14, STEEL[:8]), 16, 16)],
        "duo_iceblade": glint_frames(centered(source("duo_iceblade", 28, 28, ICE), 32, 32), ICE),
        "duo_statue": statue_frames(64, 52),
        "duo_statue_big": statue_frames(96, 80),
        "duo_iceshards": shard_frames(),
        "duo_dashcut": fire_tiles("duo_dashcut", 48, 48, FIRE),
        "duo_furrow": fire_tiles("duo_furrow", 32, 32, COALS),
    }
    for name, colors in (
        ("rods", (NAVY, BLUE, CYAN, WHITE) + STEEL[3:]),
        ("hunter", STEEL),
        ("fortress", ICE),
        ("firedash", FIRE + (STEEL[2], STEEL[4], STEEL[6])),
    ):
        icon = centered(source(f"duo_icon_{name}", 28, 28, colors), 32, 32)
        if name == "rods":
            # Keep the copper shaft visible on the 16 px HUD sample.
            trace(icon, ((12, 12), (12, 26)), STEEL[-2])
            for y in (14, 18, 22, 26):
                icon.set_pixel(12, y, STEEL[-1])
            trace(icon, ((12, 5), (11, 9)), STEEL[6])
        frames[f"icon_duo_{name}"] = [icon]
    return frames


def make_strip(key: str, frames: list[Image]) -> Image:
    width, height = SPECS[key]["cell"]
    strip = Image.blank(width * len(frames), height)
    for index, frame in enumerate(frames):
        strip.paste(frame, index * width, 0)
    return strip


def crop_frame(sheet: Image, spec: dict, index: int = 0) -> Image:
    width, height = spec["cell"]
    return sheet.crop(index * width, 0, (index + 1) * width, height)


def verify_sheets(sheets: dict[str, Image]) -> None:
    for key, sheet in sheets.items():
        spec = SPECS[key]
        width, height = spec["cell"]
        frames = [crop_frame(sheet, spec, index) for index in range(spec["frames"])]
        if (sheet.width, sheet.height) != (width * len(frames), height):
            raise ValueError(f"{key}: wrong strip dimensions")
        if len({bytes(frame.pixels) for frame in frames}) != len(frames):
            raise ValueError(f"{key}: duplicate frames")
        colors = set(zip(*(sheet.pixels[channel::4] for channel in range(4))))
        if len(colors) > 14 or {color[3] for color in colors} != {0, 255}:
            raise ValueError(f"{key}: palette or alpha out of bounds")
        if any(color[3] == 0 and color != TRANSPARENT for color in colors):
            raise ValueError(f"{key}: hidden RGB at transparent pixels")

        seam = None
        notes = []
        for frame in frames:
            left, top, right, bottom = frame.alpha_bbox()
            if top == 0 or bottom == height or (key not in TILED and (left == 0 or right == width)):
                raise ValueError(f"{key}: art touches the cell edge")
            if key in TILED:
                for x in (0, width - 1):
                    edge = tuple(frame.pixel(x, y) for y in range(height))
                    seam = edge if seam is None else seam
                    if edge != seam or tuple(y for y, color in enumerate(edge) if color[3]) != tuple(
                        range(TILED[key][0], TILED[key][1] + 1)
                    ):
                        raise ValueError(f"{key}: tile edge mismatch")
                if not any((0, TILED[key][0]) in part and (width - 1, TILED[key][0]) in part
                           for part in connected_components(pixels(frame))):
                    raise ValueError(f"{key}: no connected path across the tile")
            if key.startswith("duo_statue"):
                coverage = len(pixels(frame)) / (width * height)
                if coverage > 0.4:
                    raise ValueError(f"{key}: ice obscures too much of the enemy")
                notes.append(f"{coverage:.1%} covered")
            if key == "duo_dashcut" and not 42 <= bottom - top <= 44:
                raise ValueError(f"{key}: expected a band about 44 px tall")

        print(f"{key}: {sheet.width}×{sheet.height}, {len(frames)} frames, "
              f"{len(colors) - 1} opaque colors, binary alpha"
              + (", " + ", ".join(notes) if notes else ""))


def make_check(manifest: dict, frames: dict[str, list[Image]]) -> Image:
    ground = Image.load(OUT / "ground.png")
    check = Image.blank(624, 632)
    for y in range(0, check.height, ground.height):
        for x in range(0, check.width, ground.width):
            check.paste(ground, x, y, alpha_blend=False)

    def stamp(key: str, x: int, y: int, index: int = 0, scale: int = 1) -> None:
        art = frames[key][index]
        if scale != 1:
            art = art.resize_nearest(art.width * scale, art.height * scale)
        ox, oy = SPECS[key]["anchor"]
        check.paste(art, x - ox * scale, y - oy * scale)

    def actor(key: str, x: int, y: int, *, alternate: bool = False) -> int:
        directory = ROOT.parent / "app" / "public" / "sprites" if alternate else OUT
        spec = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))[key] if alternate else manifest[key]
        art = crop_frame(Image.load(directory / spec["file"]), spec)
        ox, oy = spec["anchor"]
        check.paste(art, x - ox, y - oy)
        return y - oy + art.alpha_bbox()[1]

    for index in range(4):
        stamp("duo_rod", 41 + 49 * index, 87, index)
    for index in range(8):
        stamp("duo_arc", 292 + 32 * index, 37, index % 4)
    for x in (292, 548):
        stamp("duo_rod", x, 87, 2)

    for index in range(10):
        stamp("duo_hookchain", 88 + 16 * index, 154, index % 2)
    actor("sickle", 68, 155)
    stamp("duo_hook", 254, 154, 1)
    head = actor("sniper", 502, 202, alternate=True)
    stamp("duo_hooked", 502, head - 10)

    for index, x in enumerate((65, 157, 249)):
        actor("ghoul", x, 320)
        if index:
            stamp("duo_statue", x, 320, index - 1)
    for index, x in enumerate((334, 446, 558)):
        actor("brute", x, 320)
        if index:
            stamp("duo_statue_big", x, 320, index - 1)

    for index in range(4):
        x = 70 + 152 * index
        stamp("duo_iceblade", x - 31, 374, index)
        stamp("duo_iceshards", x + 24, 374, index)

    for index in range(4):
        stamp("duo_dashcut", 72 + 96 * index, 470, index, 2)
    actor("knight", 482, 485)
    for index in range(6):
        stamp("duo_furrow", 280 + 32 * index, 546, index % 4)
    actor("knight", 482, 568)

    for index, name in enumerate(("rods", "hunter", "fortress", "firedash")):
        x = 66 + 152 * index
        key = f"icon_duo_{name}"
        stamp(key, x, 599)
        check.paste(frames[key][0].resize_nearest(16, 16), x + 25, 591)

    return check.resize_nearest(check.width * 3, check.height * 3)


def main() -> None:
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    frames = make_frames()
    sheets = {key: make_strip(key, cells) for key, cells in frames.items()}
    verify_sheets(sheets)
    check = make_check(manifest, frames)
    for key, sheet in sheets.items():
        sheet.save(OUT / SPECS[key]["file"])
    manifest.update(SPECS)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    SHOTS.mkdir(exist_ok=True)
    check.save(SHOTS / "duos231-check.png")


if __name__ == "__main__":
    main()
