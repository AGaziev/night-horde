#!/usr/bin/env python3
"""Build the Lord's darkness sheet and its native-scale comparison on the ground."""

import json
from bisect import bisect_right
from math import atan2, cos, hypot, sin, tau
from pathlib import Path

from build_sprites import Image, build_strip, connected_components


ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
SOURCE = ROOT / "_generated" / "lord_dark.png"
SHOTS = ROOT / "shots"
CELL = 208
CENTER = 104
RADIUS = 100
FRAMES = 4
PADDING = (CELL - 2 * RADIUS) // 2
OUTLINE_WIDTH = 2
SPEC = {
    "file": "lord_dark.png", "cell": [CELL, CELL], "frames": FRAMES,
    "fps": 6, "anchor": [CENTER, CENTER], "bodyRadius": RADIUS,
}

PALETTE = tuple((*bytes.fromhex(color), 255) for color in (
    "120818", "180b23", "211030", "2c1641", "392054", "462966",
    "56347d", "6b459d", "8a5cc8", "a478e1", "c9a6ff",
))
INK = PALETTE[0]
TONES = (12, 19, 26, 34, 43, 53, 65, 82, 102, 127)

# Position, maximum radius, and phase offset. Two sites can rupture together.
BUBBLES = (
    (75, 58, 5, 0), (122, 74, 6, 1), (152, 108, 5, 2),
    (117, 153, 5, 3), (64, 132, 6, 1), (81, 102, 4, 2),
)


def load_texture() -> Image:
    raw = Image.load(SOURCE.with_name("lord_dark_texture.png"))
    bounds = raw.alpha_bbox(127)
    if bounds is None:
        raise ValueError("The darkness texture has no visible pixels")
    return raw.crop(*bounds).resize_nearest(CELL, CELL)


def silhouette() -> list[tuple[int, int, float, float, float]]:
    pixels = []
    for y in range(CELL):
        for x in range(CELL):
            dx, dy = x + 0.5 - CENTER, y + 0.5 - CENTER
            distance = hypot(dx, dy)
            angle = atan2(dy, dx)
            edge = RADIUS - sin(2 * angle) ** 2 * (1.3 + 0.8 * sin(13 * angle + 0.4))
            if distance <= edge:
                pixels.append((x, y, distance, angle, edge - distance))
    return pixels


def draw_bubble(frame: Image, x: int, y: int, size: int, phase: int) -> None:
    if phase == 0:
        return
    radius = size - 2 if phase == 1 else size
    if phase == 3:
        # A broken rim flies apart into two uneven clusters before it goes dark.
        for dx, dy, shade in (
            (-radius - 1, -3, 5), (-radius, -4, 7), (-radius + 1, -4, 6),
            (-radius + 2, -3, 4), (2, -radius, 5), (3, -radius - 1, 7),
            (radius, 2, 6), (radius + 1, 3, 5), (radius, 4, 4),
            (-1, radius - 1, 4),
        ):
            frame.set_pixel(x + dx, y + dy, PALETTE[shade])
        return

    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            distance = hypot(dx + 0.22 * dy, dy * 1.16)
            if distance > radius:
                continue
            shade = 0
            if distance >= radius - 1.35 and dy < dx + 1:
                shade = 5 if phase == 1 else 6
                if dy <= -radius + 2 and -2 <= dx <= 0:
                    shade += 2
            elif distance < radius - 1.35:
                shade = 2 if dx - dy > 0 else 1
            frame.set_pixel(x + dx, y + dy, PALETTE[shade])


def generate_source() -> None:
    texture = load_texture()
    source = Image.blank(CELL * FRAMES, CELL)
    shape = silhouette()
    for index in range(FRAMES):
        phase = tau * index / FRAMES
        frame = Image.blank(CELL, CELL)
        for x, y, distance, angle, depth in shape:
            if depth < OUTLINE_WIDTH:
                frame.set_pixel(x, y, INK)
                continue
            # Move the folds by a few pixels over the loop. The strike boundary stays fixed.
            sx = round(CENTER + (x - CENTER) * 0.96 + 2.2 * sin(phase + 2 * angle + distance / 27))
            sy = round(CENTER + (y - CENTER) * 0.96 + 1.8 * cos(phase + 3 * angle - distance / 31))
            red, green, blue, alpha = texture.pixel(sx, sy)
            tone = (red + 2 * green + blue) // 4 if alpha >= 128 else 14
            shade = bisect_right(TONES, tone)
            if depth < 5:
                shade = min(shade, 4)
            frame.set_pixel(x, y, PALETTE[shade])
        for x, y, size, offset in BUBBLES:
            draw_bubble(frame, x, y, size, (index + offset) % FRAMES)
        source.paste(frame, index * CELL, 0, alpha_blend=False)
    source.save(SOURCE)


def crop_frame(strip: Image, index: int) -> Image:
    return strip.crop(index * CELL, 0, (index + 1) * CELL, CELL)


def verify_strip(strip: Image) -> None:
    if (strip.width, strip.height) != (CELL * FRAMES, CELL):
        raise ValueError("The darkness strip has unexpected dimensions")
    rgba = set(zip(*(strip.pixels[channel::4] for channel in range(4))))
    if not rgba <= {*PALETTE, (0, 0, 0, 0)}:
        raise ValueError("The strip contains colors outside the opaque palette")

    shape = silhouette()
    expected_body = {(x, y) for x, y, *_ in shape}
    expected_outline = {(x, y) for x, y, _, _, depth in shape if depth < OUTLINE_WIDTH}
    for index in range(FRAMES):
        frame = crop_frame(strip, index)
        body = {(x, y) for y in range(CELL) for x in range(CELL) if frame.pixel(x, y)[3]}
        if body != expected_body or len(connected_components(body)) != 1:
            raise ValueError(f"Frame {index + 1} has a clipped, hollow, or split silhouette")
        if any(frame.pixel(x, y) != INK for x, y in expected_outline):
            raise ValueError(f"Frame {index + 1} has an incomplete outline")


def make_check(manifest: dict, strip: Image) -> Image:
    ground = Image.load(OUT / "ground.png")
    panel = 224
    check = Image.blank(panel * FRAMES, 488)
    for y in range(0, check.height, ground.height):
        for x in range(0, check.width, ground.width):
            check.paste(ground, x, y, alpha_blend=False)

    first = crop_frame(strip, 0)
    left = (222 - CENTER, 130 - CENTER)
    marked = (672 - CENTER, 130 - CENTER)
    check.paste(first, *left)
    check.paste(first, *marked)
    for y in range(CELL):
        for x in range(CELL):
            if abs(hypot(x + 0.5 - CENTER, y + 0.5 - CENTER) - RADIUS) <= 0.55:
                check.set_pixel(marked[0] + x, marked[1] + y, (239, 63, 76, 255))

    # One art pixel per screen pixel at DPR 2 and zoom 1, for all assets.
    for actor, feet_x, feet_y in (("boss", 105, 235), ("knight", 312, 183)):
        spec = manifest[actor]
        width, height = spec["cell"]
        anchor_x, anchor_y = spec["anchor"]
        sheet = Image.load(OUT / spec["file"])
        frame = sheet.crop(0, 0, width, height)
        check.paste(frame, feet_x - anchor_x, feet_y - anchor_y)

    for index in range(FRAMES):
        check.paste(crop_frame(strip, index), index * panel + (panel - CELL) // 2, 266)
    return check


def main() -> None:
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    generate_source()
    strip = build_strip("lord_dark", FRAMES, (CELL, CELL), len(PALETTE), PADDING, False)
    verify_strip(strip)
    check = make_check(manifest, strip)
    strip.save(OUT / SPEC["file"])
    manifest["lord_dark"] = SPEC
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    SHOTS.mkdir(exist_ok=True)
    check.save(SHOTS / "lord-dark-check.png")


if __name__ == "__main__":
    main()
