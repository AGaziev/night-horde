#!/usr/bin/env python3
"""Issue #503: redraw the frames that equal-width slicing cut, from whole figures.

The shipped sheets are exactly what build_strip made from sprites/_generated with equal-width slicing (checked
below), so the frames are re-sampled from the same sources, split into poses by split_poses. A frame that lost a
sliver of its neighbour keeps its old source → cell mapping, so the figure does not jump between walk frames and hat
points stay valid. A frame that gets back a piece of its own figure (the feet of a fallen hero, the pipes of the
gunner) is re-centred at its old scale, or fitted anew like build_strip does if it no longer fits; its hat points
move with the figure. Every cell is cleared before the new frame goes in. New pixels take the nearest colour of the
sheet's palette; hero masks are rebuilt from the sheet with make_hero_mask, as the build does.

Usage: python3 sprites/rebuild_frames503.py <folder with the Codex sources>
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import build_sprites as b

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT.parent / "app" / "public" / "sprites"
TARGETS = [PUBLIC, ROOT / "out"]

# id: (frames, cell, padding) as in build_sprites.main
SHEETS = {
    "knight": (5, 96, 4), "witch": (5, 96, 4), "ranger": (5, 96, 4), "herald": (5, 96, 4), "smith": (5, 96, 4),
    "stormcaller": (5, 96, 4), "alchemist": (5, 96, 4),
    "ghoul": (4, 64, 3), "brute": (4, 96, 4),
    "ram": (6, 192, 6), "gunner": (6, 192, 6),
}


def placement(frame: b.Image, offset: int, cell: int, padding: int):
    """fit_frame's mapping of a frame: source box (x, y, w, h) → cell box (left, top, w, h)."""
    frame = frame.copy()
    frame.clean_alpha()
    x0, y0, x1, y1 = frame.alpha_bbox()
    w, h = x1 - x0, y1 - y0
    scale = min((cell - padding * 2) / w, (cell - padding * 2) / h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    return (offset + x0, y0, w, h), ((cell - nw) // 2, cell - padding - nh, nw, nh)


def resample(pose: b.Image, src, dst, cell: int):
    """The cell drawn from `pose` through the mapping, extended past the old box; None if the pose spills out."""
    sx, sy, sw, sh = src
    left, top, dw, dh = dst
    x0, y0, x1, y1 = pose.alpha_bbox()
    if left + (x0 - sx) * dw / sw < 0 or left + (x1 - sx) * dw / sw > cell:
        return None
    if top + (y0 - sy) * dh / sh < 0 or top + (y1 - sy) * dh / sh > cell:
        return None
    out = b.Image.blank(cell, cell)
    for y in range(cell):
        py = sy + ((y - top) * sh) // dh
        if not 0 <= py < pose.height:
            continue
        for x in range(cell):
            px = sx + ((x - left) * sw) // dw
            if 0 <= px < pose.width:
                i = (py * pose.width + px) * 4
                out.pixels[(y * cell + x) * 4:(y * cell + x) * 4 + 4] = pose.pixels[i:i + 4]
    return out


def refit(pose: b.Image, src, dst, cell: int, padding: int):
    """The old scale, with the whole figure re-centred and grounded like fit_frame does."""
    sw, dw = src[2], dst[2]
    x0, y0, x1, y1 = pose.alpha_bbox()
    nw, nh = round((x1 - x0) * dw / sw), round((y1 - y0) * dw / sw)
    return (x0, y0, x1 - x0, y1 - y0), ((cell - nw) // 2, cell - padding - nh, nw, nh)


def remap(point, old, new):
    """Move a cell point from one source → cell mapping to another."""
    (osx, osy, osw, osh), (ol, ot, odw, odh) = old
    (nsx, nsy, nsw, nsh), (nl, nt, ndw, ndh) = new
    sx, sy = osx + (point[0] - ol) * osw / odw, osy + (point[1] - ot) * osh / odh
    return [round(nl + (sx - nsx) * ndw / nsw), round(nt + (sy - nsy) * ndh / nsh)]


def to_palette(cell_img: b.Image, palette) -> None:
    for i in range(0, len(cell_img.pixels), 4):
        if cell_img.pixels[i + 3] < 128:
            cell_img.pixels[i:i + 4] = b"\0\0\0\0"
            continue
        c = tuple(cell_img.pixels[i:i + 3])
        if c not in palette:
            c = min(palette, key=lambda p: sum((c[k] - p[k]) ** 2 for k in range(3)))
        cell_img.pixels[i:i + 4] = bytes(c) + b"\xff"


def main() -> None:
    b.SRC = Path(sys.argv[1]).resolve()
    manifest_path = PUBLIC / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    for sheet_id, (frames, cell, padding) in SHEETS.items():
        sheet = b.Image.load(PUBLIC / f"{sheet_id}.png")
        source = b.Image.load(b.SRC / f"{sheet_id}.png")
        slices = []
        check = b.Image.blank(cell * frames, cell)
        for index in range(frames):
            left = round(source.width * index / frames)
            right = round(source.width * (index + 1) / frames)
            slices.append((source.crop(left, 0, right, source.height), left))
            check.paste(b.fit_frame(slices[-1][0], cell, cell, padding, True), index * cell, 0, alpha_blend=False)
        if b.quantize(check, 24).pixels != sheet.pixels:
            raise SystemExit(f"{sheet_id}: the shipped sheet is not the equal-width build of this source")
        palette = {tuple(sheet.pixels[i:i + 3]) for i in range(0, len(sheet.pixels), 4) if sheet.pixels[i + 3]}
        poses = b.split_poses(source, frames)
        report = []
        for index, (old, left) in enumerate(slices):
            cleaned = old.copy()
            cleaned.clean_alpha()
            own = poses[index].crop(left, 0, left + old.width, old.height)
            if own.pixels == cleaned.pixels and poses[index].alpha_bbox() == (
                    lambda bb: (bb[0] + left, bb[1], bb[2] + left, bb[3]))(cleaned.alpha_bbox()):
                continue
            src, dst = placement(old, left, cell, padding)
            frame = resample(poses[index], src, dst, cell)
            how = "redrawn in place"
            if frame is None:
                src, dst = refit(poses[index], src, dst, cell, padding)
                frame = resample(poses[index], src, dst, cell)
                how = "re-centred at the old scale" if frame is not None else "fitted anew"
                if frame is None:
                    frame = b.fit_frame(poses[index], cell, cell, padding, True)
                    src, dst = placement(poses[index], 0, cell, padding)
                old_map = placement(old, left, cell, padding)
                for key in ("hat", "hatHalo"):
                    points = manifest.get(sheet_id, {}).get(key)
                    if points and index < len(points):
                        moved = remap(points[index], old_map, (src, dst))
                        points[index] = moved if key == "hat" else [moved[0], points[index][1]]
            to_palette(frame, palette)
            for y in range(cell):
                row = (y * sheet.width + index * cell) * 4
                sheet.pixels[row:row + cell * 4] = bytes(cell * 4)
            sheet.paste(frame, index * cell, 0, alpha_blend=False)
            report.append(f"{index} {how}")
        print(f"{sheet_id}: {', '.join(report)}")
        for folder in TARGETS:
            sheet.save(folder / f"{sheet_id}.png")
            if sheet_id in b.HEROES:
                b.make_hero_mask(sheet_id, sheet, frames, cell, cell).save(folder / f"{sheet_id}_mask.png")
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False))
    subprocess.run(["node", str(ROOT / "format-manifest.mjs")], check=True)


if __name__ == "__main__":
    main()
