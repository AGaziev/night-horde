#!/usr/bin/env python3
"""Rebuild the Candlekeeper's Shop atlas and visual check from ImageGen PNGs."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_icons121 import draw_index, grayscale, nearest_color, opaque_points, swatches
from build_sprites import Image, connected_components


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_generated"
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
CELL = 32
BOARD_SIZE = (96, 32)
HUD = (21, 24, 39, 255)
PANEL = (42, 46, 68, 255)
NEIGHBORS = ((-1, 0), (1, 0), (0, -1), (0, 1))

INK, = swatches("151320")
BONE = swatches("a8977a e8dcc0")
FIRE = swatches("a96432 d78a45 f0c175")
BRASS = swatches("745840 b08d57")
WOOD = swatches("4b342e 82583f b28c6b")
ASH = swatches("3a3d52 5b5f78 8d92ad c7c5c6")
BOARD_WOOD = swatches("3a2220 4c2f27 825036 b28c6b")
PALETTE = (INK, *BONE, *FIRE, *BRASS, *WOOD, *ASH)

SIGNS = {
    "candle": (INK, *BONE, *BRASS, *FIRE),
    "key": (INK, *BRASS, *BONE),
    "owl": (INK, *ASH[:3], *BONE),
    "moon": (INK, *BONE),
    "mug": (INK, *WOOD, *ASH[1:]),
    "lantern": (INK, *BONE, *BRASS, *FIRE),
}
ORDER = (
    "coin:0", "coin:1", "coin:2",
    *(f"sign:{name}" for name in SIGNS),
    "sign:raven0", "sign:raven1",
)


def sample(name, palette, box, position=None, canvas=(CELL, CELL)):
    source = Image.load(SOURCE / f"shop139_{name}.png")
    bounds = source.alpha_bbox(159)
    if not bounds or all(alpha >= 160 for alpha in source.pixels[3::4]):
        raise ValueError(f"{name} must have a subject on a transparent background")
    left, top, right, bottom = bounds
    scale = min(box[0] / (right - left), box[1] / (bottom - top))
    width = max(1, round((right - left) * scale))
    height = max(1, round((bottom - top) * scale))
    if name == "candle":
        width += 3  # Give the chamberstick loop enough room on the 16px grid.
    offset_x, offset_y = position or ((canvas[0] - width) // 2, (canvas[1] - height) // 2)

    pixels = {}
    for y in range(height):
        sy = top + (2 * y + 1) * (bottom - top) // (2 * height)
        for x in range(width):
            sx = left + (2 * x + 1) * (right - left) // (2 * width)
            *rgb, alpha = source.pixel(sx, sy)
            if alpha >= 160:
                ramp = palette
                # The stub has no brass, so saturation isolates its flame from the wax.
                if name == "coin" and rgb[0] - rgb[1] >= 32:
                    ramp = FIRE
                elif name == "candle":
                    ramp = (INK, *FIRE) if y < height // 6 else (INK, *BONE, *BRASS)
                elif name == "board" and y < 11 and max(rgb) - min(rgb) <= 15:
                    # Preserve the highlights of the chain links against the dark UI.
                    ramp = (INK, *ASH[1:3])
                    rgb = [channel + 24 for channel in rgb]
                pixels[x + offset_x, y + offset_y] = nearest_color(rgb, ramp)
    return {point: pixels[point] for part in connected_components(set(pixels))
            if len(part) >= 2 for point in part}


def outlined(pixels, size=(CELL, CELL)):
    frame = Image.blank(*size)
    for (x, y), color in pixels.items():
        if color != INK:
            for dx, dy in NEIGHBORS:
                neighbor = x + dx, y + dy
                if neighbor not in pixels:
                    frame.set_pixel(*neighbor, (*INK, 255))
        frame.set_pixel(x, y, (*color, 255))
    return frame


def build_coins():
    pixels = sample("coin", (INK, *BONE), (26, 26))
    flame = {point: color for point, color in pixels.items() if color in FIRE}
    body = {point: color for point, color in pixels.items() if point not in flame}
    tip = min(y for _, y in flame)
    base = max(y for _, y in flame)
    leaning = {(x - 1, min(y + 1, base)): color
               for (x, y), color in sorted(flame.items(), key=lambda pixel: pixel[0][1])
               if y < base}
    leaning.update({(x, y): color for (x, y), color in flame.items() if y == base})
    tall = flame | {(x, y - 1): color for (x, y), color in flame.items() if y == tip}
    fixed_body = outlined(body)
    frames = []
    for shape in (flame, leaning, tall):
        frame = outlined(shape)
        frame.paste(fixed_body, 0, 0)
        frames.append(frame)
    return frames, fixed_body


def build_ravens():
    palette = (INK, *ASH, BONE[1])
    # The generated eye lands on an even pixel in both axes for the 16px HUD.
    bird = outlined(sample("raven", palette, (25, 23), (5, 6)))
    raised = outlined(sample("wing", palette[:-1], (19, 17), (3, 2)))
    raised.paste(bird, 0, 0)
    return [bird, raised]


def build_signs():
    signs = []
    for name, palette in SIGNS.items():
        pixels = sample(name, palette, (26, 26))
        if name == "moon":
            # Align the bright center of the star with the 16px sampling grid.
            pixels = {(x + 1, y + 1): color for (x, y), color in pixels.items()}
        signs.append(outlined(pixels))
    return signs


def make_board(coin):
    pixels = sample("board", (INK, *BOARD_WOOD), (92, 28), canvas=BOARD_SIZE)
    board = outlined(pixels, BOARD_SIZE)
    emblem = coin.crop(*coin.alpha_bbox())
    emblem = emblem.resize_nearest(20, round(20 * emblem.height / emblem.width))
    board.paste(emblem, 11, 12)
    return board


def make_check(icons, board):
    pitch = 40
    shot = Image.blank(len(ORDER) * pitch + 16, 236, HUD)
    for top, size, gray, backdrop in (
        (8, 16, False, HUD), (42, 32, False, HUD),
        (92, 16, True, HUD), (126, 16, False, PANEL),
    ):
        row = Image.blank(shot.width, size + 14, backdrop)
        for index, icon in enumerate(icons):
            sprite = icon.resize_nearest(size, size)
            center = 8 + (index * pitch) + pitch // 2
            row.paste(grayscale(sprite) if gray else sprite, center - size // 2, 2)
            draw_index(row, index, center - 3, size + 6)
        shot.paste(row, 0, top)

    shot.paste(board, 24, 179)
    draw_index(shot, 1, 69, 220)
    shot.paste(board.resize_nearest(192, 64), 152, 163)
    draw_index(shot, 2, 245, 230)
    return shot


def sprite_metrics(sprite):
    if set(sprite.pixels[3::4]) != {0, 255}:
        raise ValueError("Expected binary alpha and transparent padding")
    left, top, right, bottom = sprite.alpha_bbox()
    padding = min(left, top, sprite.width - right, sprite.height - bottom)
    if padding < 1:
        raise ValueError("Sprite touches its cell border")
    points = opaque_points(sprite, 255)
    for x, y in points:
        if sprite.pixel(x, y)[:3] != INK and any(
            (x + dx, y + dy) not in points for dx, dy in NEIGHBORS
        ):
            raise ValueError(f"Missing contour at {(x, y)}")
    return (right - left, bottom - top), padding, {sprite.pixel(*p)[:3] for p in points}


def validate(icons, body, board):
    if len(icons) != len(ORDER):
        raise ValueError(f"Expected {len(ORDER)} atlas cells")
    used = set()
    max_colors = 0
    min_padding = CELL
    for key, icon in zip(ORDER, icons):
        bounds, padding, colors = sprite_metrics(icon)
        if not 24 <= max(bounds) <= 28 or len(colors) > 8 or not colors <= set(PALETTE):
            raise ValueError(f"{key}: bounds={bounds}, colors={len(colors)}")
        used.update(colors)
        max_colors = max(max_colors, len(colors))
        min_padding = min(min_padding, padding)
        print(f"{key:12} {bounds[0]}×{bounds[1]}  colors={len(colors)}  padding={padding}")
    if len(used) > 20:
        raise ValueError("Atlas uses more than 20 colors")
    for frame in icons[:3]:
        if any(frame.pixel(*p) != body.pixel(*p) for p in opaque_points(body, 255)):
            raise ValueError("The stub or wick moved between frames")
    first, lowered, raised = (
        min(y for x, y in opaque_points(frame, 255) if frame.pixel(x, y)[:3] in FIRE)
        for frame in icons[:3]
    )
    if (lowered, raised) != (first + 1, first - 1):
        raise ValueError("The flame tips must be one pixel lower and higher")
    folded, raised = icons[-2:]
    if any(folded.pixel(*p) != raised.pixel(*p) for p in opaque_points(folded, 255)):
        raise ValueError("The raven's body moved between frames")
    if folded.pixels == raised.pixels:
        raise ValueError("The raven's wing did not move")
    if (board.width, board.height) != BOARD_SIZE:
        raise ValueError("Invalid signboard dimensions")
    board_bounds, board_padding, board_colors = sprite_metrics(board)
    print(f"atlas: {len(used)} colors, max {max_colors}/cell, min {min_padding}px padding")
    print(f"board: {board_bounds[0]}×{board_bounds[1]} opaque bounds, "
          f"{len(board_colors)} colors, min {board_padding}px padding")


def main():
    coins, body = build_coins()
    icons = [*coins, *build_signs(), *build_ravens()]
    board = make_board(coins[0])
    validate(icons, body, board)

    atlas = Image.blank(CELL * len(ORDER), CELL)
    for index, icon in enumerate(icons):
        atlas.paste(icon, CELL * index, 0)
    atlas.save(OUT / "shop139.png")
    metadata = {"file": "shop139.png", "cell": [CELL, CELL], "order": list(ORDER)}
    (OUT / "shop139.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    board.save(OUT / "shop139_board.png")
    make_check(icons, board).save(SHOTS / "shop139-check.png")


if __name__ == "__main__":
    main()
