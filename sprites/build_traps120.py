#!/usr/bin/env python3
"""Assemble the five Issue #120 strips from native-size PNG frames."""

import json
from math import atan2, floor, hypot, tau
from pathlib import Path

from build_sprites import Image, build_strip, connected_components

ROOT = Path(__file__).resolve().parent
SOURCES = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
SPECS = {
    "trap_jaw": {
        "file": "trap_jaw.png", "cell": [160, 160], "frames": 3,
        "fps": 12, "anchor": [80, 80], "bodyRadius": 68,
    },
    "trap_mine": {
        "file": "trap_mine.png", "cell": [128, 128], "frames": 3,
        "fps": 4, "anchor": [64, 64], "bodyRadius": 56,
    },
    "trap_spike": {
        "file": "trap_spike.png", "cell": [64, 64], "frames": 2,
        "fps": 3, "anchor": [32, 32], "bodyRadius": 28,
    },
    "trap_pit": {
        "file": "trap_pit.png", "cell": [160, 160], "frames": 2,
        "fps": 2, "anchor": [80, 80], "bodyRadius": 60,
    },
    "trap_root": {
        "file": "trap_root.png", "cell": [64, 64], "frames": 2,
        "fps": 6, "anchor": [32, 40], "bodyRadius": 14,
    },
}
GUIDE = (95, 188, 233, 255)


def crop_frame(sheet, spec, index=0):
    width, height = spec["cell"]
    return sheet.crop(index * width, 0, (index + 1) * width, height)


def make_strip(key, spec):
    width, height = spec["cell"]
    strip = Image.blank(width * spec["frames"], height)
    cells = []
    palette = set()
    margins = []
    for index in range(spec["frames"]):
        source_id = f"traps120_{key.removeprefix('trap_')}_{index}"
        source = Image.load(SOURCES / f"{source_id}.png")
        bounds = source.alpha_bbox()
        if (source.width, source.height) != (width, height) or bounds is None:
            raise ValueError(f"{source_id}: expected a nonempty {width}×{height} cell")
        left, top, right, bottom = bounds
        margin = min(left, top, width - right, height - bottom)
        if margin < 2:
            raise ValueError(f"{source_id}: art is too close to the edge")
        margins.append(margin)

        colors = set(zip(*(source.pixels[channel::4] for channel in range(4))))
        if {color for color in colors if color[3] < 255} != {(0, 0, 0, 0)}:
            raise ValueError(f"{source_id}: expected clean binary alpha")
        palette.update(color[:3] for color in colors if color[3] == 255)
        # Fit to the existing bounds so the shared builder neither scales nor recenters the art.
        body = build_strip(source_id, 1, (right - left, bottom - top), 20, 0, False)
        strip.paste(body, index * width + left, top, alpha_blend=False)
        frame = crop_frame(strip, spec, index)
        if frame.pixels != source.pixels:
            raise ValueError(f"{source_id}: assembly altered the source pixels")
        cells.append(frame)
    if len(palette) > 20 or len({bytes(cell.pixels) for cell in cells}) != len(cells):
        raise ValueError(f"{key}: palette exceeds 20 colors or frames are duplicated")
    print(f"{key}: {strip.width}×{strip.height}, {len(cells)} frames, "
          f"{len(palette)} colors, alpha 0/255, padding {margins}")
    return strip, cells


def verify_geometry(frames):
    def opaque_pixels(frame):
        return {(x, y) for y in range(frame.height) for x in range(frame.width)
                if frame.pixel(x, y)[3]}

    spikes, glints = map(opaque_pixels, frames["trap_spike"])
    if spikes != glints:
        raise ValueError("trap_spike: the glint changed the silhouette")
    caltrops = connected_components(spikes)
    if len(caltrops) not in (4, 5):
        raise ValueError("trap_spike: expected four or five separate caltrops")
    spike_spec = SPECS["trap_spike"]
    cx, cy = spike_spec["anchor"]
    radius = spike_spec["bodyRadius"]
    for caltrop in caltrops:
        tip = max(hypot(x + 0.5 - cx, y + 0.5 - cy) for x, y in caltrop)
        if abs(tip - radius) > 2:
            raise ValueError(f"trap_spike: outer tip at {tip:.2f} px from anchor")

    root, tug = frames["trap_root"]
    x, y = SPECS["trap_root"]["anchor"]
    # Teeth border a clear channel through the middle of the opening.
    if any(root.pixel(px, py)[3] for px in range(x - 9, x + 10) for py in range(y - 1, y + 1)):
        raise ValueError("trap_root: opening obscures the feet")
    shifted = Image.blank(root.width, root.height)
    shifted.paste(root, 0, 1, alpha_blend=False)
    if shifted.pixels != tug.pixels:
        raise ValueError("trap_root: frame 1 must move down by one pixel")


def tile_ground(width, height):
    ground = Image.load(OUT / "ground.png")
    scene = Image.blank(width, height)
    for y in range(0, height, ground.height):
        for x in range(0, width, ground.width):
            scene.paste(ground, x, y, alpha_blend=False)
    return scene


def draw_radius(scene, center, radius):
    cx, cy = center
    for dy in range(-radius - 1, radius + 1):
        for dx in range(-radius - 1, radius + 1):
            x, y = dx + 0.5, dy + 0.5
            # Leave gaps so the art at exactly the nominal radius stays visible.
            if abs(hypot(x, y) - radius) <= 0.53 and floor(atan2(y, x) * 96 / tau) % 4 < 2:
                scene.set_pixel(cx + dx, cy + dy, GUIDE)


def make_check(manifest, frames):
    scene = tile_ground(704, 464)
    positions = {
        "trap_jaw": ((80, 80), (246, 80), (405, 80)),
        "trap_mine": ((72, 222), (208, 222), (344, 222)),
        "trap_spike": ((424, 345), (498, 345)),
        "trap_pit": ((82, 376), (236, 376)),
        "trap_root": ((424, 420), (498, 420)),
    }

    def stamp(key, center, index=0, guide=False):
        x, y = center
        anchor_x, anchor_y = SPECS[key]["anchor"]
        scene.paste(frames[key][index], x - anchor_x, y - anchor_y)
        if guide:
            draw_radius(scene, center, SPECS[key]["bodyRadius"])

    for key, centers in positions.items():
        for index, center in enumerate(centers):
            show_guide = index == 0 and key in ("trap_mine", "trap_spike", "trap_pit")
            stamp(key, center, index, guide=show_guide)

    ghoul_spec = manifest["ghoul"]
    ghoul = crop_frame(Image.load(OUT / ghoul_spec["file"]), ghoul_spec)
    anchor_x, anchor_y = ghoul_spec["anchor"]

    center = (566, 104)
    stamp("trap_jaw", center, guide=True)
    ghoul_edge = (center[0] + SPECS["trap_jaw"]["bodyRadius"], center[1])
    scene.paste(ghoul, ghoul_edge[0] - anchor_x, ghoul_edge[1] - anchor_y)

    for index, (x, y) in enumerate(((596, 244), (596, 351))):
        scene.paste(ghoul, x - anchor_x, y - anchor_y)
        stamp("trap_root", (x, y), index)

    large = scene.resize_nearest(scene.width * 2, scene.height * 2)
    small = scene.resize_nearest(scene.width // 2, scene.height // 2)
    gray = small.copy()
    for i in range(0, len(gray.pixels), 4):
        r, g, b = gray.pixels[i:i + 3]
        value = (2126 * r + 7152 * g + 722 * b + 5000) // 10000
        gray.pixels[i:i + 3] = bytes((value, value, value))

    gutter = 8
    check = Image.blank(large.width, large.height + gutter + small.height, (16, 20, 20, 255))
    check.paste(large, 0, 0)
    check.paste(small, large.width // 2 - small.width - gutter // 2, large.height + gutter)
    check.paste(gray, large.width // 2 + gutter // 2, large.height + gutter)
    return check


def main():
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    built = {key: make_strip(key, spec) for key, spec in SPECS.items()}
    frames = {key: cells for key, (_, cells) in built.items()}
    verify_geometry(frames)
    check = make_check(manifest, frames)

    for key, (strip, _) in built.items():
        path = OUT / SPECS[key]["file"]
        if key == "trap_pit" and path.is_file() and Image.load(path).pixels == strip.pixels:
            continue
        strip.save(path)
    manifest.update(SPECS)
    updated_manifest = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    if manifest_path.read_text(encoding="utf-8") != updated_manifest:
        manifest_path.write_text(updated_manifest, encoding="utf-8")
    SHOTS.mkdir(exist_ok=True)
    check.save(SHOTS / "traps120-check.png")


if __name__ == "__main__":
    main()
