#!/usr/bin/env python3
"""Сборка ленты лобби и сравнение с ui_icons.png, задача #486."""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
from build_sprites import Image

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out" / "ui_icons_lobby.png"
SHOT = ROOT / "shots" / "lobby_icons486.png"
ASH = (184, 171, 144, 255)
GROUND = (12, 15, 13, 255)
CELL = 16

# Маски после уменьшения _generated/lobby_icons486_src.png и ручной правки.
# Храним чистовые пиксели здесь, чтобы сборка работала и без каталога _generated.
DAILY = (
    "..##....##..",
    "..##....##..",
    "#.##.##.##.#",
    "############",
    "............",
    "############",
    "#####.######",
    "#####..#####",
    "####....####",
    "###.....#.##",
    "##........##",
    "##...#....##",
    "###.###..###",
    ".##########.",
)

HORN = (
    "......#",
    ".....##",
    "....###",
    "...####",
    "#######",
    "#######",
    "#######",
    "#######",
    "...####",
    "....###",
    ".....##",
    "......#",
)

WAVES = (
    "..##..",
    "...##.",
    "...##.",
    "##..##",
    ".##.##",
    ".##.##",
    ".##.##",
    ".##.##",
    "##..##",
    "...##.",
    "...##.",
    "..##..",
)

MUTE = (
    "##..##",
    ".####.",
    "..##..",
    "..##..",
    ".####.",
    "##..##",
)

SEND = (
    ".............#",
    "..........####",
    ".......######.",
    ".....#####.##.",
    "..######..###.",
    "######..#####.",
    ".####..#####..",
    "...#..######..",
    ".....#######..",
    "....#######...",
    "....##..###...",
    "....#....##...",
    "..........#...",
)


def draw(strip, index, left, rows):
    top = (CELL - len(rows)) // 2
    for y, row in enumerate(rows):
        assert len(row) == len(rows[0]) and set(row) <= {"#", "."}
        for x, pixel in enumerate(row):
            if pixel == "#":
                strip.set_pixel(index * CELL + left + x, top + y, ASH)


def check(strip):
    assert (strip.width, strip.height) == (64, 16)
    assert set(strip.pixels[3::4]) == {0, 255}
    for i, key in enumerate(("daily", "sound_on", "sound_off", "send")):
        frame = strip.crop(i * CELL, 0, (i + 1) * CELL, CELL)
        assert {frame.pixel(x, y) for y in range(CELL) for x in range(CELL)} == {
            (0, 0, 0, 0), ASH
        }, key
        left, top, right, bottom = frame.alpha_bbox()
        assert min(left, top, CELL - right, CELL - bottom) >= 1, key
        assert 12 <= max(right - left, bottom - top) <= 14, key
        print(f"{key}  {right - left}×{bottom - top}  {frame.pixels[3::4].count(255)} px")
    # Включая прозрачный зазор в колонке 8 перед дугами и крестиком.
    assert strip.crop(16, 0, 25, 16).pixels == strip.crop(32, 0, 41, 16).pixels
    assert strip.crop(25, 0, 32, 16).pixels != strip.crop(41, 0, 48, 16).pixels


def proof(strip):
    icons = Image.load(OUT.with_name("ui_icons.png"))
    row = Image.blank(icons.width + 4 + strip.width, CELL, GROUND)
    row.paste(icons, 0, 0)
    row.paste(strip, icons.width + 4, 0)
    sheet = Image.blank(row.width * 6 + 48, 200, GROUND)
    for scale, top in ((2, 24), (6, 80)):
        zoom = row.resize_nearest(row.width * scale, CELL * scale)
        sheet.paste(zoom, (sheet.width - zoom.width) // 2, top)
    SHOT.parent.mkdir(exist_ok=True)
    sheet.save(SHOT)


def main():
    strip = Image.blank(64, 16)
    draw(strip, 0, 2, DAILY)
    for index, mark in ((1, WAVES), (2, MUTE)):
        draw(strip, index, 1, HORN)
        draw(strip, index, 9, mark)
    draw(strip, 3, 1, SEND)
    strip.save(OUT)
    saved = Image.load(OUT)
    check(saved)
    proof(saved)


if __name__ == "__main__":
    main()
