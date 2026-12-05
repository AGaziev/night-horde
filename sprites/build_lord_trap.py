#!/usr/bin/env python3
"""Build the Lord's trap, chain, icon, and ground comparison from generated art."""

import json
from math import atan2, cos, floor, hypot, sin, tau
from pathlib import Path

from build_sprites import Image, build_strip, connected_components


ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
SPECS = {
    "lord_trap": {
        "file": "lord_trap.png", "cell": [160, 160], "frames": 5,
        "fps": 10, "anchor": [80, 80], "bodyRadius": 70,
    },
    "lord_chain": {
        "file": "lord_chain.png", "cell": [24, 16], "frames": 3,
        "fps": 8, "anchor": [12, 8], "bodyRadius": 8,
    },
    "lord_chain_icon": {
        "file": "lord_chain_icon.png", "cell": [32, 32], "frames": 1,
        "fps": 1, "anchor": [16, 16], "bodyRadius": 12,
    },
}

INK = (18, 8, 24, 255)
VIOLET = (44, 22, 65, 255)
FRACTURE = (154, 173, 184, 255)
SPARK = (230, 165, 90, 255)
RUST = (180, 122, 68, 255)
STEEL_PALETTE = (INK, VIOLET, FRACTURE, SPARK, RUST) + tuple(
    (*bytes.fromhex(color), 255) for color in (
        "211030", "2e3643", "404c5e", "596a7d", "788ca0", "bcc9d4", "5c4030", "91613a",
    )
)
ICON_PALETTE = (INK,) + tuple((*bytes.fromhex(color), 255) for color in (
    "211030", "374157", "56637a", "78869e", "9baabe", "bfcede", "eef4f7",
))


def opaque_pixels(frame: Image) -> set[tuple[int, int]]:
    return {(x, y) for y in range(frame.height) for x in range(frame.width)
            if frame.pixel(x, y)[3]}


def finish(frame: Image, palette: tuple) -> Image:
    """Use a fixed palette and put a dark pixel on exposed metal edges."""
    result = Image.blank(frame.width, frame.height)
    body = {point for part in connected_components(opaque_pixels(frame)) if len(part) > 1 for point in part}
    nearest = {}
    for x, y in body:
        color = frame.pixel(x, y)
        if any(point not in body for point in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))):
            result.set_pixel(x, y, INK)
        else:
            if color not in nearest:
                nearest[color] = min(palette, key=lambda p: sum((a - b) ** 2 for a, b in zip(color, p)))
            result.set_pixel(x, y, nearest[color])
    return result


def key_art(asset: str, padding: int) -> Image:
    width, height = SPECS[asset]["cell"]
    # Fit the single generated pose. Palette mapping happens after the native-pixel edits.
    return build_strip(asset, 1, (width, height), width * height, padding, False)


def project_jaws(art: Image, inner: float, scale_x: float, scale_y: float, *, flat: bool = False) -> Image:
    """Compress the open tooth band radially, then foreshorten the jaws as they rise."""
    size = art.width
    center = size // 2
    frame = Image.blank(size, size)
    for y in range(size):
        dy = (y + 0.5 - center) / scale_y
        for x in range(size):
            dx = (x + 0.5 - center) / scale_x
            radius = hypot(dx, dy)
            if not inner <= radius <= 75.5 or hypot(x + 0.5 - center, y + 0.5 - center) < 16:
                continue
            # Give the exposed bevel more pixels on the narrow, fully open jaw band.
            depth = (radius - inner) / (75.5 - inner)
            source_radius = 39 + 37 * (depth ** 0.55 if flat else depth)
            sx = floor(center + dx * source_radius / radius)
            sy = floor(center + dy * source_radius / radius)
            frame.set_pixel(x, y, art.pixel(sx, sy))
    return frame


def stamp_rotated(target: Image, source: Image, origin: tuple, at: tuple, angle: float) -> None:
    """Paste at an anchor using inverse nearest-neighbor rotation in art pixels."""
    ox, oy = origin
    cx, cy = at
    cosine, sine = cos(angle), sin(angle)
    reach = max(hypot(x - ox, y - oy) for x in (0, source.width) for y in (0, source.height))
    for y in range(max(0, floor(cy - reach)), min(target.height, floor(cy + reach) + 1)):
        for x in range(max(0, floor(cx - reach)), min(target.width, floor(cx + reach) + 1)):
            dx, dy = x + 0.5 - cx, y + 0.5 - cy
            sx = floor(ox + dx * cosine + dy * sine)
            sy = floor(oy - dx * sine + dy * cosine)
            if 0 <= sx < source.width and 0 <= sy < source.height:
                color = source.pixel(sx, sy)
                if color[3]:
                    target.set_pixel(x, y, color)


def broken_trap(art: Image, link: Image) -> Image:
    base = project_jaws(art, 47, 0.77, 0.82)
    frame = Image.blank(base.width, base.height)
    # Split at the two hinges. Move and turn each half around its own center.
    for start, stop, pivot, at, angle in (
        (0, 77, 44, (28, 73), -0.22),
        (83, 160, 115, (131, 88), -0.27),
    ):
        half = base.crop(start, 0, stop, base.height)
        stamp_rotated(frame, half, (pivot - start, 80), at, angle)
    frame = finish(frame, STEEL_PALETTE)
    for at, angle in (((67, 45), -0.65), ((97, 112), 0.75), ((81, 120), -0.30)):
        stamp_rotated(frame, link, (12, 8), at, angle)
    for x, y, dx, dy in ((77, 31, 1, 1), (86, 45, 1, 0), (91, 63, 1, -1),
                         (72, 98, -1, 1), (87, 105, 0, 1), (70, 125, -1, 1),
                         (100, 133, 1, 1), (92, 142, 1, 1)):
        frame.set_pixel(x, y, SPARK)
        frame.set_pixel(x + dx, y + dy, RUST)
        if dx and dy:
            frame.set_pixel(x + dx, y, SPARK)
    return frame


def chain_frames() -> list[Image]:
    art = key_art("lord_chain", 1)
    link = Image.blank(24, 16)
    link.paste(art.crop(*art.alpha_bbox()).resize_nearest(22, 10), 1, 3)
    link = finish(link, STEEL_PALETTE)

    cracked = link.copy()
    for x, y, color in ((14, 3, VIOLET), (13, 4, INK), (14, 4, FRACTURE),
                        (12, 5, INK), (13, 5, VIOLET), (12, 6, VIOLET)):
        cracked.set_pixel(x, y, color)

    broken = Image.blank(24, 16)
    for y in range(3, 13):
        cut = 12 if y in (3, 4, 10) else 11
        for x in range(1, 23):
            color = link.pixel(x, y)
            if color[3] and x not in (cut, cut + 1):
                broken.set_pixel(x, y - 2 if x < cut else y + 2, color)
    broken = finish(broken, STEEL_PALETTE)
    for x, y in ((10, 4), (13, 8), (9, 8), (13, 12)):
        if broken.pixel(x, y) == INK:
            broken.set_pixel(x, y, FRACTURE)
    for x, y, color in ((13, 2, SPARK), (12, 3, RUST), (11, 12, SPARK), (10, 13, RUST)):
        broken.set_pixel(x, y, color)
    return [link, cracked, broken]


def make_sheets() -> dict[str, Image]:
    links = chain_frames()
    art = key_art("lord_trap", 6)
    poses = [project_jaws(art, 64, 1.00, 1.00, flat=True)]
    poses.extend(project_jaws(art, *pose) for pose in ((55, 0.87, 0.97), (44, 0.70, 0.91), (25, 0.49, 0.83)))
    jaws = [finish(pose, STEEL_PALETTE) for pose in poses]
    jaws.append(broken_trap(art, links[2]))
    icon = finish(key_art("lord_chain_icon", 2), ICON_PALETTE)
    sheets = {}
    for asset, frames in {"lord_trap": jaws, "lord_chain": links, "lord_chain_icon": [icon]}.items():
        width, height = SPECS[asset]["cell"]
        strip = Image.blank(width * len(frames), height)
        for index, frame in enumerate(frames):
            strip.paste(frame, index * width, 0)
        sheets[asset] = strip
    return sheets


def crop_frame(sheet: Image, spec: dict, index: int = 0) -> Image:
    width, height = spec["cell"]
    return sheet.crop(index * width, 0, (index + 1) * width, height)


def verify_sheets(sheets: dict[str, Image]) -> None:
    component_counts = {"lord_trap": (1, 1, 1, 1, 2), "lord_chain": (1, 1, 2), "lord_chain_icon": (1,)}
    for asset, sheet in sheets.items():
        spec = SPECS[asset]
        width, height = spec["cell"]
        if (sheet.width, sheet.height) != (width * spec["frames"], height):
            raise ValueError(f"{asset}: unexpected strip dimensions")
        colors = set(zip(*(sheet.pixels[channel::4] for channel in range(4))))
        if len(colors) > 14 or {color[3] for color in colors} != {0, 255}:
            raise ValueError(f"{asset}: expected at most 14 RGBA values and binary alpha")
        for index, count in enumerate(component_counts[asset]):
            frame = crop_frame(sheet, spec, index)
            bounds = frame.alpha_bbox()
            if bounds is None or min(bounds[0], bounds[1], width - bounds[2], height - bounds[3]) < 1:
                raise ValueError(f"{asset} frame {index}: missing image or dirty cell edge ({bounds})")
            points = opaque_pixels(frame)
            # On the broken trap, debris and links are smaller than the two jaws.
            components = connected_components(points)
            main_size = 150 if asset == "lord_trap" else 30
            if sum(len(component) >= main_size for component in components) != count:
                raise ValueError(f"{asset} frame {index}: wrong number of main pieces")
            if asset == "lord_trap":
                radii = [hypot(x + 0.5 - 80, y + 0.5 - 80) for x, y in points]
                if index == 0:
                    if min(radii) < 64 or max(radii) > 76:
                        raise ValueError("Open teeth lie outside r=70 ± 6")
                    print(f"Open ring: r={min(radii):.2f}–{max(radii):.2f} px")
                if index == 3:
                    if not 16 <= min(radii) <= 19:
                        raise ValueError("Closed trap must leave about 16 px clear around the anchor")
                    print(f"Closed center: r={min(radii):.2f} px clear to the nearest pixel center")
        print(f"{asset}: {sheet.width}×{sheet.height}, {spec['frames']} frames, "
              f"{len(colors) - 1} opaque colors, binary alpha, clean cell edges")


def make_check(manifest: dict, sheets: dict[str, Image]) -> Image:
    ground = Image.load(OUT / "ground.png")
    check = Image.blank(600, 460)
    for y in range(0, check.height, ground.height):
        for x in range(0, check.width, ground.width):
            check.paste(ground, x, y, alpha_blend=False)

    trap = sheets["lord_trap"]
    trap_spec = SPECS["lord_trap"]
    for index, (x, y) in enumerate(((100, 88), (300, 88), (500, 88), (338, 360), (502, 342))):
        check.paste(crop_frame(trap, trap_spec, index), x - 80, y - 80)

    # Dashes leave the tooth profiles visible beneath the r=70 comparison circle.
    for y in range(-71, 72):
        for x in range(-71, 72):
            dx, dy = x + 0.5, y + 0.5
            if abs(hypot(dx, dy) - 70) <= 0.55 and floor(atan2(dy, dx) * 72 / tau) % 4 < 2:
                check.set_pixel(100 + x, 88 + y, (61, 154, 244, 255))

    chain_spec = SPECS["lord_chain"]
    chain = crop_frame(sheets["lord_chain"], chain_spec)
    start, end = (122, 262), (338, 360)
    dx, dy = end[0] - start[0], end[1] - start[1]
    for index in range(12):
        progress = (index + 0.5) / 12
        at = (start[0] + dx * progress, start[1] + dy * progress)
        stamp_rotated(check, chain, chain_spec["anchor"], at, atan2(dy, dx))

    for actor, feet in (("boss", (98, 349)), ("knight", end)):
        spec = manifest[actor]
        frame = crop_frame(Image.load(OUT / spec["file"]), spec)
        check.paste(frame, feet[0] - spec["anchor"][0], feet[1] - spec["anchor"][1])
        if actor == "knight":
            check.paste(sheets["lord_chain_icon"], feet[0] - 16, feet[1] - spec["anchor"][1] - 32)

    for index in range(3):
        check.paste(crop_frame(sheets["lord_chain"], chain_spec, index), 449 + index * 36, 420)
    return check.resize_nearest(check.width * 3, check.height * 3)


def main() -> None:
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    sheets = make_sheets()
    verify_sheets(sheets)
    check = make_check(manifest, sheets)
    for asset, sheet in sheets.items():
        sheet.save(OUT / SPECS[asset]["file"])
    manifest.update(SPECS)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    SHOTS.mkdir(exist_ok=True)
    check.save(SHOTS / "lord-trap-check.png")


if __name__ == "__main__":
    main()
