#!/usr/bin/env python3
"""Build two-pose enemy silhouettes from the local atlas without Pillow."""

import json
import struct
import sys
from bisect import bisect_right
from collections import Counter
from pathlib import Path

sys.dont_write_bytecode = True

from build_bugler_shield import label
from build_props124 import frame_at, tile
from build_sprites import Image, OUT, connected_components
from build_v18 import gold_color, recolor


FALLBACK = OUT / "fallback"
CHECK = Path(__file__).resolve().parent / "shots" / "fallback125-check.png"
INK = (21, 19, 32, 255)
FRAMES = (0, 2)
BUDGET = 80_000
FLYERS = {"bat", "wisp", "goldshade"}

# Cut points in atlas luminance, followed by dark, midtone, light and face accent.
PALETTES = {
    "bat":       ((19, 42, 76),   "332151 69469d 9270cc e7baff"),
    "ghoul":     ((25, 55, 110),  "293d2a 4f7750 80ab7a dcffa6"),
    "wisp":      ((23, 92, 155),  "743e23 bc701e ffb74d fff1c1"),
    "skel":      ((29, 88, 155),  "493e47 877975 d7cec0 ffbd83"),
    "brute":     ((23, 64, 100),  "452b29 825f52 b68774 ffd0a0"),
    "spitter":   ((19, 41, 70),   "343b28 586d39 91a957 dafa7a"),
    "bloater":   ((34, 90, 135),  "55323b 9e636d e59aa1 e9f089"),
    "sniper":    ((20, 46, 80),   "34434a 51716e 80afa7 b6fff0"),
    "shield":    ((27, 62, 111),  "353e49 657683 9eafb8 e1f4f4"),
    "goldshade": ((29, 60, 110),  "543018 9f6619 e9b53c fff0a3"),
    "boss":      ((19, 39, 85),   "4b2938 833a49 c76162 ffb797"),
    "brood":     ((17, 57, 125),  "45294c 784081 b578af ffbae8"),
    "ram":       ((15, 40, 80),   "3d302e 775d52 b29582 ffd097"),
    "gunner":    ((24, 72, 140),  "3d3b49 707981 c0c6c7 f5a9ff"),
    "twin":      ((14, 38, 78),   "23383d 416e6b 6ea394 bcf9dc"),
    "twinhalf":  ((18, 50, 108),  "23363e 437672 80bfb4 c3fff2"),
}

# The atlas doesn't encode these eyes in a distinct color. Positions are in
# the original cells, before baseline correction, for poses 0 and 2.
EYES = {
    "bat": ((42, 39), (48, 21)),
    "ghoul": ((50, 14), (48, 21)),
    "skel": ((44, 16), (45, 16)),
    "brute": ((67, 21), (77, 25)),
    "goldshade": ((42, 39), (48, 21)),
    "boss": ((136, 57), (141, 54)),
    "brood": ((168, 117), (166, 102)),
    "ram": ((158, 89), (158, 90)),
    "twin": ((122, 57), (126, 54)),
    "twinhalf": ((94, 42), (90, 43)),
}


def neighbors(x, y):
    return ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))


def subject(frame):
    opaque = {
        (index % frame.width, index // frame.width)
        for index, alpha in enumerate(frame.pixels[3::4]) if alpha >= 128
    }
    # Loose pixels include the wisp's sparks and a slice of the next gunner.
    return max(connected_components(opaque), key=len)


def lit_detail(name, x, y, rgb, luminance):
    red, green, blue, _ = rgb
    if name == "wisp":
        return luminance >= 218
    if name == "spitter":
        return x >= 36 and green >= 120 and blue < 60
    if name == "bloater":
        return y < 22 and green - red >= 8 and green >= 180
    if name == "sniper":
        return min(green, blue) - red >= 35 and green >= 128
    if name == "shield":
        return x >= 62 and y <= 24 and luminance >= 153
    if name == "gunner":
        return red - green >= 100 and blue - green >= 100
    return False


def paint_frame(name, pose, source, body, anchor_y, shift_x):
    cuts, colors = PALETTES[name]
    ramp = [INK, *(tuple(bytes.fromhex(color)) + (255,) for color in colors.split())]
    edge = {point for point in body if not all(p in body for p in neighbors(*point))}
    grades = {}
    for x, y in body:
        pixel = source.pixel(x, y)
        r, g, b, _ = pixel
        luminance = (3 * r + 6 * g + b) // 10
        grades[x, y] = 4 if lit_detail(name, x, y, pixel, luminance) else bisect_right(cuts, luminance)

    # Remove single-pixel color flecks while keeping the main planes and edges.
    fill = grades.copy()
    for point in body - edge:
        if grades[point] == 4:
            continue
        tone, count = Counter(grades[p] for p in neighbors(*point)).most_common(1)[0]
        if count >= 3 and tone != 4:
            fill[point] = tone

    if name in EYES:
        eye_x, eye_y = EYES[name][pose]
        width = 4 if source.width >= 128 else 3
        for y in range(eye_y, eye_y + width - 1):
            for x in range(eye_x - (y == eye_y), eye_x + width - 1):
                if (x, y) in body:
                    fill[x, y] = 4

    # The flying atlas poses float around their anchor. Use a shared bottom
    # registration for the fallback while retaining the two silhouettes.
    bottom = max(y for _, y in body)
    shift_y = 0
    if name in FLYERS:
        shift_y = anchor_y + (2 if name == "wisp" else 1) - bottom
    frame = Image.blank(source.width, source.height)
    for x, y in body:
        dx, dy = x + shift_x, y + shift_y
        if not (0 <= dx < frame.width and 0 <= dy < frame.height):
            raise ValueError(f"{name} pose {pose}: silhouette exceeds its cell")
        frame.set_pixel(dx, dy, INK if (x, y) in edge else ramp[fill[x, y]])
    if ramp[-1] not in {frame.pixel(x + shift_x, y + shift_y) for x, y in body}:
        raise ValueError(f"{name} pose {pose}: missing face accent")
    return frame


def build_strip(name, atlas, spec):
    width, height = spec["cell"]
    strip = Image.blank(width * len(FRAMES), height)
    center_x = None
    # Frame 2 cuts the left side of the gunner's cloak. Use the intact step
    # from frame 1 and correct the offset caused by its detached fragments.
    poses = (0, 1) if name == "gunner" else FRAMES
    for pose, index in enumerate(poses):
        source = frame_at(atlas, spec, index)
        body = subject(source)
        shift_x = 0
        if name == "wisp":
            # Fit the tall flame to the top margin and bottom anchor with
            # vertical nearest-neighbor sampling before drawing the contour.
            top = min(y for _, y in body)
            bottom = max(y for _, y in body)
            flame = Image.blank(width, bottom - top + 1)
            for x, y in body:
                flame.set_pixel(x, y - top, source.pixel(x, y))
            fitted = flame.resize_nearest(width, min(flame.height, spec["anchor"][1] + 1))
            source = Image.blank(width, height)
            source.paste(fitted, 0, 2, alpha_blend=False)
            body = subject(source)
        if name == "gunner":
            xs = [x for x, _ in body]
            midpoint = (min(xs) + max(xs)) // 2
            if center_x is None:
                center_x = midpoint
            shift_x = center_x - midpoint
        frame = paint_frame(name, pose, source, body, spec["anchor"][1], shift_x)
        strip.paste(frame, width * pose, 0, alpha_blend=False)
    return strip


def verify(name, strip, spec):
    width, height = spec["cell"]
    pixels = set(struct.iter_unpack("4B", strip.pixels))
    alphas = {pixel[3] for pixel in pixels}
    if (strip.width, strip.height) != (width * 2, height) or len(pixels) > 6 or alphas != {0, 255}:
        raise ValueError(f"{name}: invalid dimensions, palette or alpha")

    frames = [frame_at(strip, spec, index) for index in range(2)]
    if frames[0].pixels == frames[1].pixels:
        raise ValueError(f"{name}: identical poses")
    sizes, margins, bottoms = [], [], []
    for index, frame in enumerate(frames):
        x0, y0, x1, y1 = frame.alpha_bbox()
        margin = min(x0, y0, width - x1)
        bottom = y1 - 1
        if margin < 2 or abs(bottom - spec["anchor"][1]) > 2:
            raise ValueError(f"{name} frame {index}: margin {margin}, bottom {bottom}")
        for x, y in subject(frame):
            if any(not frame.pixel(px, py)[3] for px, py in neighbors(x, y)) and frame.pixel(x, y) != INK:
                raise ValueError(f"{name} frame {index}: gap in outline at {x},{y}")
        sizes.append(f"{x1 - x0}×{y1 - y0}")
        margins.append(str(margin))
        bottoms.append(str(bottom))
    return len(pixels), " / ".join(sizes), " / ".join(margins), " / ".join(bottoms)


# Compare three neighboring cells at 2× and group similar cell sizes together.
CHECK_ROWS = (
    ("bat", "goldshade", "wisp"), ("ghoul", "skel", "spitter"), ("bloater", "shield"),
    ("brute", "sniper"), ("twinhalf",),
    ("boss",), ("brood",), ("ram",), ("gunner",), ("twin",),
)
CROWD_ROWS = (
    ("boss", "brood", "ram", "gunner", "twin", "twinhalf"),
    ("shield", "skel", "bat", "brute", "sniper", "bloater", "spitter", "shield"),
    ("ghoul", "wisp", "spitter", "sniper", "goldshade", "skel", "bat", "brute", "bloater", "ghoul"),
    ("bat", "goldshade", "ghoul", "shield", "bloater", "wisp", "spitter", "sniper", "wisp", "skel", "goldshade"),
)


def make_check(ground, atlases, strips, manifest):
    width = 1216
    heights = [max(manifest[name]["cell"][1] for name in row) * 2 + 54 for row in CHECK_ROWS]
    canvas = tile(ground, width, sum(heights) + 312)
    top = 10
    for row, row_height in zip(CHECK_ROWS, heights):
        cells = [manifest[name]["cell"][0] * 2 for name in row]
        row_width = 3 * sum(cells) + 16 * (len(row) - 1)
        left = (width - row_width) // 2
        baseline = max(manifest[name]["anchor"][1] for name in row) * 2
        for name, cell in zip(row, cells):
            spec = manifest[name]
            label(canvas, name.upper(), left + 6, top)
            label(canvas, "ATLAS 0", left + 6, top + 21)
            label(canvas, "FALLBACK 0", left + cell + 6, top + 21)
            label(canvas, "FALLBACK 1", left + cell * 2 + 6, top + 21)
            frames = (frame_at(atlases[name], spec, 0), frame_at(strips[name], spec, 0), frame_at(strips[name], spec, 1))
            # Place the cell baselines together even on the mixed-size row.
            y = top + 44 + baseline - spec["anchor"][1] * 2
            for index, frame in enumerate(frames):
                canvas.paste(frame.resize_nearest(cell, frame.height * 2), left + cell * index, y)
            left += cell * 3 + 16
        top += row_height

    label(canvas, "CROWD 0.5X", 24, top + 4)
    placements = []
    for row_index, row in enumerate(CROWD_ROWS):
        for index, name in enumerate(row):
            x = width // 2 + (2 * index - len(row) + 1) * 31 + (index * 17 % 23) - 11
            y = top + 123 + 48 * row_index + (index * 19 % 23) - 11
            placements.append((y, x, name, (row_index + index) % 2))
    for y, x, name, index in sorted(placements):
        spec = manifest[name]
        frame = frame_at(strips[name], spec, index)
        anchor_x, anchor_y = spec["anchor"]
        canvas.paste(frame.resize_nearest(frame.width // 2, frame.height // 2), x - anchor_x // 2, y - anchor_y // 2)
    return canvas


def main():
    atlas_manifest = json.loads((OUT / "manifest.json").read_text())
    atlases, strips, manifest, metrics = {}, {}, {}, {}
    for name in PALETTES:
        if name == "goldshade" and name not in atlas_manifest:
            # sprites/out omits the v18 variant. Restore it in memory from the
            # same base sheet and metadata that build_v18 uses for the game.
            spec = {**atlas_manifest["bat"], "bodyRadius": 13, "fps": 12}
            atlas = recolor(atlases["bat"], gold_color)
        else:
            spec = atlas_manifest[name]
            atlas = Image.load(OUT / spec["file"])
        strip = build_strip(name, atlas, spec)
        manifest[name] = {"file": f"{name}.png", "cell": spec["cell"], "frames": len(FRAMES),
                          "fps": spec["fps"], "anchor": spec["anchor"], "bodyRadius": spec["bodyRadius"]}
        atlases[name], strips[name] = atlas, strip
        metrics[name] = verify(name, strip, spec)

    FALLBACK.mkdir(exist_ok=True)
    total = 0
    for name, strip in strips.items():
        path = FALLBACK / manifest[name]["file"]
        strip.save(path)
        size = path.stat().st_size
        total += size
        colors, bounds, margins, bottoms = metrics[name]
        print(f"| `{name}` | {strip.width}×{strip.height} | {size} | {colors} | {bounds} | {margins} | {bottoms} |")
    if total > BUDGET:
        raise ValueError(f"Fallback PNGs: {total} bytes exceeds {BUDGET}")
    (FALLBACK / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    make_check(Image.load(OUT / "ground.png"), atlases, strips, manifest).save(CHECK, compress_level=5)
    print(f"{len(strips)} PNGs, {total} bytes total, alpha 0/255")


if __name__ == "__main__":
    main()
