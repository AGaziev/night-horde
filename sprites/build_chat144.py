#!/usr/bin/env python3
"""Build the Issue #144 chat atlas, recolor mask and 9-slice check."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_sprites import Image


ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
CELL, SLICE = 24, 6
ORDER = (
    "say", "shout", "chorus_a", "chorus_b", "tail", "tail_gold",
    "dot_a", "dot_b", "speech_icon",
)
METADATA = {
    "file": "chat_bubble.png", "cell": [CELL, CELL], "frames": len(ORDER),
    "anchor": [0, 0], "mask": "chat_bubble_mask.png", "slice": SLICE,
    "order": list(ORDER),
}

CLEAR = (0, 0, 0, 0)
WHITE = (255, 255, 255, 255)
INK = (5, 6, 10, 255)
FILL = (20, 26, 32, 255)
RIM = (230, 230, 230, 255)
RIM_SHADE = (168, 168, 168, 255)
GOLD_DARK = (128, 82, 31, 255)
GOLD = (201, 150, 67, 255)
GOLD_LIGHT = (245, 214, 138, 255)
LIGHT = (246, 242, 231, 255)
DOT_SHADE = (139, 149, 165, 255)
GROUND = (27, 36, 32, 255)
PLAYER_COLORS = ((220, 91, 95), (111, 199, 241), (136, 205, 105), (184, 140, 230))

# Indent of the top and bottom edges. Both ends meet the corners at y=1.
TEETH = (1, 0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1)
TAIL = (
    "##FFFFFFFF##",
    "ss#FFFFFF#ss",
    "LLs#FFFF#sLL",
    "##Ls#FF#sL##",
    "..#Ls##sL#..",
    "...#LssL#...",
    "....#LL#....",
    ".....##.....",
)
TAIL_OVERLAP = 4
SPEECH_ICON = (
    "..########..",
    ".#LLLLLLLL#.",
    "#LFFFFFFFFL#",
    "#LFFFFFFFFL#",
    "#LFWFWFWFFL#",
    "#LFwFwFwFFL#",
    "#LFFFFFFFFL#",
    "#LLFFFFFFLL#",
    ".#LLssssLL#.",
    "..#Ls#####..",
    ".#L##.......",
    ".##.........",
)


def rounded_frame(width, height, *, shout=False, gold=False):
    image = Image.blank(width, height)
    for y in range(height):
        dy = min(y, height - 1 - y)
        for x in range(width):
            dx = min(x, width - 1 - x)
            # Each nested contour takes one extra step in the diagonal corners.
            indent = 0
            if shout:
                indent = TEETH[x - SLICE] if SLICE <= x < width - SLICE else 1
            layer = min(dx, dy - max(indent, 3 - dx))
            if layer < 0:
                continue
            rim = (RIM, RIM_SHADE)
            if gold:
                lit_edge = (dy <= dx and y < height // 2) or (dx < dy and x < width // 2)
                rim = (GOLD_LIGHT if lit_edge else GOLD_DARK, GOLD)
            colors = (INK, *rim, INK, FILL)
            image.set_pixel(x, y, colors[min(layer, 4)])
    return image


def chorus_frame(twinkle):
    frame = rounded_frame(CELL, CELL, gold=True)
    # All accents sit inside the fixed corners or the constant left edge.
    upper_glint = ((2, 2), (3, 1)) if twinkle == 0 else ((1, 3), (2, 2))
    lower_glint = (3, 1) if twinkle == 0 else (1, 3)
    for x, y in upper_glint:
        frame.set_pixel(x, y, LIGHT)
        frame.set_pixel(CELL - 1 - x, y, LIGHT)
    x, y = lower_glint
    frame.set_pixel(x, CELL - 1 - y, LIGHT)
    frame.set_pixel(CELL - 1 - x, CELL - 1 - y, LIGHT)
    for y in range(5, CELL - 5):
        frame.set_pixel(4, y, RIM_SHADE)
    return frame


def draw_pattern(rows, left, top, rim=(RIM, RIM_SHADE)):
    image = Image.blank(CELL, CELL)
    colors = {".": CLEAR, "#": INK, "F": FILL, "L": rim[0], "s": rim[1],
              "W": LIGHT, "w": DOT_SHADE}
    for y, row in enumerate(rows, top):
        for x, symbol in enumerate(row, left):
            image.set_pixel(x, y, colors[symbol])
    return image


def speech_dot(bounce):
    bubble = rounded_frame(22, 14)
    for index, left in enumerate((6, 10, 14)):
        top = 6 - (bounce if index == 1 else 0)
        bubble.paste(Image.blank(2, 2, LIGHT), left, top)
    cell = Image.blank(CELL, CELL)
    cell.paste(bubble, 1, 5)
    return cell


def make_atlas():
    frames = (
        rounded_frame(CELL, CELL), rounded_frame(CELL, CELL, shout=True),
        chorus_frame(0), chorus_frame(1), draw_pattern(TAIL, 6, 0),
        draw_pattern(TAIL, 6, 0, (GOLD_DARK, GOLD)), speech_dot(0), speech_dot(1),
        draw_pattern(SPEECH_ICON, 6, 6),
    )
    atlas = Image.blank(CELL * len(ORDER), CELL)
    for index, frame in enumerate(frames):
        atlas.paste(frame, CELL * index, 0)
    mask = Image.blank(atlas.width, atlas.height)
    for y in range(atlas.height):
        for x in range(atlas.width):
            if atlas.pixel(x, y) in (RIM, RIM_SHADE):
                mask.set_pixel(x, y, WHITE)
    return atlas, mask


def split_cells(atlas):
    return {name: atlas.crop(x, 0, x + CELL, CELL)
            for name, x in zip(ORDER, range(0, atlas.width, CELL))}


def tint(atlas, mask, player_color):
    tinted = atlas.copy()
    for y in range(mask.height):
        for x in range(mask.width):
            if mask.pixel(x, y)[3]:
                rgb = [channel * tint_channel // 255
                       for channel, tint_channel in zip(atlas.pixel(x, y), player_color)]
                tinted.set_pixel(x, y, (*rgb, 255))
    return tinted


def slice_axis(length, tiled):
    span = length - 2 * SLICE
    period = CELL - 2 * SLICE
    middle = [index % period if tiled else index * period // span for index in range(span)]
    return [*range(SLICE), *(SLICE + index for index in middle), *range(CELL - SLICE, CELL)]


def assemble(frames, style, width, height):
    tiled = style == "shout"
    art = frames[style]
    x_map = slice_axis(width, tiled)
    y_map = slice_axis(height, tiled)
    gold = style.startswith("chorus_")
    tail = frames["tail_gold" if gold else "tail"].crop(6, 0, 18, len(TAIL))
    bubble = Image.blank(width, height + tail.height - TAIL_OVERLAP)
    for y, sy in enumerate(y_map):
        for x, sx in enumerate(x_map):
            bubble.set_pixel(x, y, art.pixel(sx, sy))

    tail_left = (width - tail.width) // 2
    if tiled:
        # The tail replaces a flat section of the rim. Step down by at most
        # one pixel at either end of that section to meet the tiled teeth.
        for x in range(tail_left - 1, tail_left + tail.width + 1):
            edge = x in (tail_left - 1, tail_left + tail.width)
            indent = min(1, TEETH[x_map[x] - SLICE]) if edge else 0
            for offset in range(SLICE):
                color = CLEAR if offset < indent else frames["say"].pixel(
                    CELL // 2, CELL - 1 - offset + indent
                )
                bubble.set_pixel(x, height - 1 - offset, color)

    bubble.paste(tail, tail_left, height - TAIL_OVERLAP)
    return bubble


def make_check(atlas, mask):
    widths = (60, 140, 220)
    heights = (24, 40)
    margin, gap = 16, 12
    board_width = 2 * (sum(widths) + 2 * gap) + gap + 2 * margin
    row_height = max(heights) + len(TAIL) - TAIL_OVERLAP + 8
    board_height = 2 * margin + 3 * (len(PLAYER_COLORS) * row_height + gap) + CELL
    board = Image.blank(board_width, board_height, GROUND)
    samples = [split_cells(tint(atlas, mask, color)) for color in PLAYER_COLORS]
    y = margin
    for styles in (("say", "say"), ("shout", "shout"), ("chorus_a", "chorus_b")):
        for frames in samples:
            x = margin
            for style, height in zip(styles, heights):
                for width in widths:
                    board.paste(assemble(frames, style, width, height), x, y)
                    x += width + gap
            y += row_height
        y += gap

    group_width = CELL * 3 + gap
    x = (board.width - (len(samples) * group_width - gap)) // 2
    for frames in samples:
        for index, name in enumerate(("dot_a", "dot_b", "speech_icon")):
            board.paste(frames[name], x + index * CELL, y)
        x += group_width

    result = Image.blank(board.width * 2, board.height * 3 + gap, GROUND)
    result.paste(board, board.width // 2, 0)
    result.paste(board.resize_nearest(board.width * 2, board.height * 2), 0, board.height + gap)
    return result


def make_preview(atlas):
    preview = Image.load(OUT / "preview.png")
    ground = Image.load(OUT / "ground.png")
    size, gap = CELL * 3, 7
    width = len(ORDER) * (size + gap) - gap
    # The last gallery row uses only its first two of five columns.
    free_left = preview.width * 2 // 5
    left = free_left + (preview.width - free_left - width) // 2
    top = preview.height - (244 + size) // 2
    for y in range(top, top + size):
        for x in range(left, left + width):
            preview.set_pixel(x, y, ground.pixel(x % ground.width, y % ground.height))
    for index, cell in enumerate(split_cells(atlas).values()):
        preview.paste(cell.resize_nearest(size, size), left + index * (size + gap), top)
    return preview


def updated_manifest(original):
    entries = json.loads(original)
    if "chat_bubble" in entries:
        if entries["chat_bubble"] != METADATA:
            raise ValueError("Existing chat_bubble metadata differs from the atlas contract")
        return original
    entries_prefix = original.rstrip()[:-1].rstrip()
    entry = json.dumps({"chat_bubble": METADATA}, indent=2)[1:]
    return entries_prefix + "," + entry + "\n"


def main():
    manifest = OUT / "manifest.json"
    original = manifest.read_text(encoding="utf-8")
    updated = updated_manifest(original)
    atlas, mask = make_atlas()
    check = make_check(atlas, mask)
    preview = make_preview(atlas)
    atlas.save(OUT / METADATA["file"])
    mask.save(OUT / METADATA["mask"])
    if updated != original:
        manifest.write_text(updated, encoding="utf-8")
    check.save(ROOT / "shots" / "chat144-check.png")
    preview.save(OUT / "preview.png")


if __name__ == "__main__":
    main()
