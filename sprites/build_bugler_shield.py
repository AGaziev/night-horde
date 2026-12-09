#!/usr/bin/env python3
"""Build the two original enemy strips and render a comparison with the old art."""

import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import build_sprites
from build_spearmaiden import tiled_ground
from build_sprites import Image, build_strip, connected_components


ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
SOURCES = ROOT / "_generated"
SHOTS = ROOT / "shots"
LEGACY_REV = "012f74f0808fe29de59cc7fc78b38c68520ac48c"
CELL = 96
PADDING = 5
OUTLINE = (16, 15, 21, 255)
NEIGHBORS = ((-1, 0), (1, 0), (0, -1), (0, 1))

SPECS = {
    "sniper": {
        "file": "sniper.png",
        "cell": [CELL, CELL],
        "frames": 6,
        "fps": 8,
        "anchor": [48, 90],
        "bodyRadius": 17,
        "attackFrames": [4, 5],
    },
    "shield": {
        "file": "shield.png",
        "cell": [CELL, CELL],
        "frames": 4,
        "fps": 6,
        "anchor": [48, 90],
        "bodyRadius": 21,
    },
}

# Grid width, final silhouette height, and horizontal adjustment to keep the
# body near the anchor as its equipment changes the silhouette's center.
FRAMING = {
    "sniper": (3, 76, (1, 1, 1, 1, 3, 6)),
    "shield": (2, 84, (4, 4, 4, 4)),
}

PALETTES = {
    "sniper": (
        "16131a 222027 322935 423442 5b4454 765c6b "
        "414249 5e6057 7e7b6f 9b9788 b6b1a0 "
        "423530 624c3e 81684b a48961 c1a474 d7c69a"
    ),
    "shield": (
        "100f15 1a1920 23232b 2d2e36 383842 41424c 4d4e5a 5a5d69 "
        "6a707e 7b8392 90a4ae abbbc7 c4d1d8 "
        "362b2d 473739 58484a 6c5450 816b60"
    ),
}
TEAL = ("102e33", "17474d", "2a6a72", "488b8a", "80cbc4")
EYES = ((35, 10), (32, 10), (35, 10), (34, 10), (29, 10), (22, 11))


def recolor(frame: Image, asset_id: str, index: int) -> None:
    palette = [tuple(bytes.fromhex(value)) for value in PALETTES[asset_id].split()]
    teal = [tuple(bytes.fromhex(value)) for value in TEAL]
    for y in range(frame.height):
        for x in range(frame.width):
            r, g, b, alpha = frame.pixel(x, y)
            if not alpha:
                continue
            rgb = (r, g, b)
            if asset_id == "sniper" and min(g, b) - r >= 12:
                # The inside stays dark. Light catches the upper rim in the two attack poses.
                brightness = g + (12 if index == 5 else 0)
                stops = (44, 64, 98, 118 if index >= 4 else 160)
                color = teal[sum(brightness >= stop for stop in stops)]
            else:
                color = min(
                    palette,
                    key=lambda rgb_color: sum((a - b) ** 2 for a, b in zip(rgb, rgb_color)),
                )
            frame.set_pixel(x, y, (*color, 255))
    if asset_id == "sniper":
        x, y = EYES[index]
        frame.set_pixel(x - 1, y, (*teal[-2], 255))
        frame.set_pixel(x, y, (*teal[-1], 255))


def flatten_grid(source: Image, asset_id: str, columns: int, frames: int, height: int) -> Image:
    sheet = Image.blank(CELL * frames, height)
    rows = frames // columns
    for index in range(frames):
        row, column = divmod(index, columns)
        frame = source.crop(
            source.width * column // columns,
            source.height * row // rows,
            source.width * (column + 1) // columns,
            source.height * (row + 1) // rows,
        )
        bounds = frame.alpha_bbox(127)
        if bounds is None:
            raise ValueError(f"Empty source frame {index}")
        frame = frame.crop(*bounds)
        width = round(frame.width * height / frame.height)
        if width > CELL - 2 * PADDING:
            raise ValueError(f"Source frame {index} is too wide at {height}px tall")
        # Threshold both the visible body and any faint backlight in the source.
        for i in range(0, len(frame.pixels), 4):
            if frame.pixels[i + 3] < 128:
                frame.pixels[i:i + 4] = b"\0\0\0\0"
            else:
                frame.pixels[i + 3] = 255
        frame = frame.resize_nearest(width, height)
        recolor(frame, asset_id, index)
        sheet.paste(frame, index * CELL, 0, alpha_blend=False)
    return sheet


def clean_silhouette(frame: Image) -> Image:
    opaque = {
        (x, y)
        for y in range(frame.height)
        for x in range(frame.width)
        if frame.pixel(x, y)[3]
    }
    if not opaque:
        raise ValueError("Empty frame after resizing")
    body = max(connected_components(opaque), key=len)
    for x, y in opaque - body:
        frame.set_pixel(x, y, (0, 0, 0, 0))
    for x, y in body:
        if any((x + dx, y + dy) not in body for dx, dy in NEIGHBORS):
            frame.set_pixel(x, y, OUTLINE)
    return frame


def make_strip(asset_id: str, scratch: Path) -> Image:
    spec = SPECS[asset_id]
    frames = spec["frames"]
    columns, height, shifts = FRAMING[asset_id]
    source = Image.load(SOURCES / spec["file"])
    flatten_grid(source, asset_id, columns, frames, height).save(scratch / spec["file"])
    # build_strip reads horizontal source sheets from SRC. Stage only these two.
    original_source = build_sprites.SRC
    try:
        build_sprites.SRC = scratch
        fitted = build_strip(asset_id, frames, (CELL, height + 2 * PADDING), 22, PADDING, True)
    finally:
        build_sprites.SRC = original_source

    strip = Image.blank(CELL * frames, CELL)
    for index, shift in enumerate(shifts):
        left = index * CELL
        frame = clean_silhouette(fitted.crop(left, 0, left + CELL, fitted.height))
        x0, y0, x1, y1 = frame.alpha_bbox()
        top = spec["anchor"][1] - (y1 - 1)
        if not (x0 + shift >= 2 and x1 + shift <= CELL - 2 and y0 + top >= 2):
            raise ValueError(f"{asset_id} frame {index} exceeds its cell")
        strip.paste(frame, left + shift, top, alpha_blend=False)
    return strip


# The same positions and animation phases are used for each crowd comparison.
# Each tuple gives the asset, the frame index, and its foot position at DPR 1.
CROWD = (
    ("skel", 0, 25, 50), ("ghoul", 1, 74, 47), ("sniper", 0, 128, 57),
    ("skel", 2, 181, 50), ("ghoul", 3, 235, 46), ("skel", 1, 284, 54),
    ("ghoul", 0, 37, 95), ("shield", 1, 94, 103), ("skel", 2, 148, 97),
    ("ghoul", 2, 199, 98), ("ghoul", 1, 248, 96), ("skel", 0, 302, 99),
    ("skel", 3, 22, 145), ("ghoul", 3, 71, 145), ("skel", 1, 124, 148),
    ("shield", 2, 175, 151), ("ghoul", 0, 232, 146), ("skel", 2, 282, 145),
    ("ghoul", 1, 38, 193), ("skel", 0, 87, 190), ("ghoul", 3, 144, 197),
    ("skel", 3, 198, 196), ("sniper", 5, 245, 196), ("ghoul", 0, 300, 193),
)

# Small bitmap labels keep the comparison script dependency-free.
FONT = {
    " ": (0, 0, 0, 0, 0), ".": (0, 0, 0, 0, 2),
    "0": (7, 5, 5, 5, 7), "1": (2, 6, 2, 2, 7),
    "3": (7, 1, 3, 1, 7), "5": (7, 4, 7, 1, 7),
    "C": (7, 4, 4, 4, 7), "D": (6, 5, 5, 5, 6),
    "E": (7, 4, 6, 4, 7), "H": (5, 5, 7, 5, 5),
    "I": (7, 2, 2, 2, 7), "L": (4, 4, 4, 4, 7),
    "N": (5, 7, 7, 7, 5), "O": (7, 5, 5, 5, 7),
    "P": (7, 5, 7, 4, 4), "R": (6, 5, 6, 5, 5),
    "S": (7, 4, 7, 1, 7), "W": (5, 5, 7, 7, 5),
    "X": (5, 5, 2, 5, 5),
}


def label(canvas: Image, message: str, x: int, y: int) -> None:
    for letter, char in enumerate(message):
        for row, bits in enumerate(FONT[char]):
            for col in range(3):
                if bits & (4 >> col):
                    for dy in range(3):
                        for dx in range(3):
                            canvas.set_pixel(x + letter * 12 + col * 3 + dx, y + row * 3 + dy, (185, 198, 189, 255))


def draw_crowd(canvas: Image, sheets: dict, specs: dict) -> None:
    for asset_id, index, foot_x, foot_y in sorted(CROWD, key=lambda placement: placement[3]):
        spec = specs[asset_id]
        width, height = spec["cell"]
        anchor_x, anchor_y = spec["anchor"]
        frame = sheets[asset_id].crop(width * index, 0, width * (index + 1), height)
        frame = frame.resize_nearest(width // 2, height // 2)
        canvas.paste(frame, foot_x - anchor_x // 2, foot_y - anchor_y // 2)


def git_asset(file: str) -> bytes:
    return subprocess.check_output(
        ["git", "show", f"{LEGACY_REV}:app/public/sprites/{file}"], cwd=ROOT,
    )


def make_check(new: dict, manifest: dict, scratch: Path) -> Image:
    legacy = {}
    legacy_specs = json.loads(git_asset("manifest.json"))
    for asset_id, spec in SPECS.items():
        path = scratch / f"old-{spec['file']}"
        path.write_bytes(git_asset(spec["file"]))
        legacy[asset_id] = Image.load(path)
    common = {name: Image.load(OUT / manifest[name]["file"]) for name in ("skel", "ghoul")}

    canvas = tiled_ground(2040, 1128)
    crowd_ground = canvas.crop(0, 0, 320, 212)
    for name, top in (("sniper", 38), ("shield", 350)):
        sheet = new[name]
        label(canvas, f"{name.upper()} 3X", 24, top - 22)
        canvas.paste(sheet.resize_nearest(sheet.width * 3, sheet.height * 3), 24, top)
    label(canvas, "OLD SNIPER 3X", 1176, 328)
    label(canvas, "OLD SHIELD 3X", 1752, 328)
    for name, index, left in (("sniper", 0, 1176), ("sniper", 5, 1464), ("shield", 0, 1752)):
        pose = legacy[name].crop(index * CELL, 0, (index + 1) * CELL, CELL)
        canvas.paste(pose.resize_nearest(CELL * 3, CELL * 3), left, 350)

    for title, x, sheets, specs in (
        ("NEW", 24, new, manifest),
        ("OLD", 1032, legacy, legacy_specs),
    ):
        crowd = crowd_ground.copy()
        draw_crowd(crowd, {**common, **sheets}, specs)
        label(canvas, f"{title} 0.5X", x, 660)
        label(canvas, f"{title} 1X", x + 344, 660)
        canvas.paste(crowd, x, 688)
        canvas.paste(crowd.resize_nearest(640, 424), x + 344, 688)
    return canvas


def main() -> None:
    with TemporaryDirectory(prefix="bugler-shield-") as directory:
        scratch = Path(directory)
        strips = {name: make_strip(name, scratch) for name in SPECS}
        manifest_path = OUT / "manifest.json"
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest.update(SPECS)
        check = make_check(strips, manifest, scratch)
        for key, strip in strips.items():
            strip.save(OUT / SPECS[key]["file"])
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        SHOTS.mkdir(exist_ok=True)
        check.save(SHOTS / "bugler-shield-check.png")


if __name__ == "__main__":
    main()
