#!/usr/bin/env python3
"""Issue #503: erase slivers of neighbouring frames left in shipped sheets by the equal-width slicing.

Only the listed frames are touched. In each, a detached piece smaller than a quarter of the figure whose centre lies
in the outer quarter of the cell is removed from the sheet and, for heroes, from the mask at the same pixels.
Everything else stays byte-for-byte the same pixel data. Run from any folder; prints what it removed.
"""

from __future__ import annotations

import json
from pathlib import Path

from build_sprites import Image

ROOT = Path(__file__).resolve().parent
TARGETS = [ROOT.parent / "app" / "public" / "sprites", ROOT / "out"]

SLIVERS = {
    "knight": [3], "witch": [3], "ranger": [3], "herald": [3], "stormcaller": [3], "alchemist": [3],
    "smith": [0, 2, 3],
    "ram": [3],
    "gunner": [1, 2, 3, 4],
    "brute": [1],
    "ghoul": [1, 3],
}


def pieces(sheet: Image, left: int, cw: int, ch: int):
    seen = set()
    found = []
    for y in range(ch):
        for x in range(cw):
            if (x, y) in seen or sheet.pixel(left + x, y)[3] == 0:
                continue
            stack = [(x, y)]
            seen.add((x, y))
            piece = []
            while stack:
                px, py = stack.pop()
                piece.append((px, py))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        nx, ny = px + dx, py + dy
                        if 0 <= nx < cw and 0 <= ny < ch and (nx, ny) not in seen and sheet.pixel(left + nx, ny)[3]:
                            seen.add((nx, ny))
                            stack.append((nx, ny))
            found.append(piece)
    return found


def slivers(sheet: Image, frame: int, cw: int, ch: int):
    found = pieces(sheet, frame * cw, cw, ch)
    main = max(len(p) for p in found)
    out = []
    for p in found:
        xs = [x for x, _ in p]
        centre = (min(xs) + max(xs)) / 2
        if len(p) < main * 0.25 and (centre < cw * 0.25 or centre > cw * 0.75):
            out.append(p)
    return out


def main() -> None:
    for folder in TARGETS:
        manifest = json.loads((ROOT.parent / "app" / "public" / "sprites" / "manifest.json").read_text())
        for sheet_id, frames in SLIVERS.items():
            spec = manifest[sheet_id]
            cw, ch = spec["cell"]
            path = folder / spec["file"]
            if not path.exists():
                continue
            sheet = Image.load(path)
            mask_path = folder / spec["mask"] if spec.get("mask") else None
            mask = Image.load(mask_path) if mask_path and mask_path.exists() else None
            for frame in frames:
                for p in slivers(sheet, frame, cw, ch):
                    xs = [x for x, _ in p]
                    ys = [y for _, y in p]
                    where = f"x[{min(xs)},{max(xs)}] y[{min(ys)},{max(ys)}]"
                    print(f"{folder.name}/{spec['file']} frame {frame}: {len(p)} px {where}")
                    for x, y in p:
                        sheet.set_pixel(frame * cw + x, y, (0, 0, 0, 0))
                        if mask:
                            mask.set_pixel(frame * cw + x, y, (0, 0, 0, 0))
            sheet.save(path)
            if mask:
                mask.save(mask_path)


if __name__ == "__main__":
    main()
