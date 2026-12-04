#!/usr/bin/env python3
"""Build the Ember sprites and an anchor-aligned comparison on the game ground."""

import json
from pathlib import Path

from build_sprites import Image, build_strip, connected_components


ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
SHOTS = ROOT / "shots"
FRAMES = 4

SPECS = {
    "ember_flame": {
        "file": "ember_flame.png", "cell": [64, 64], "frames": FRAMES,
        "fps": 10, "anchor": [32, 56], "bodyRadius": 14,
    },
    "ember_flame_hot": {
        "file": "ember_flame_hot.png", "cell": [64, 64], "frames": FRAMES,
        "fps": 12, "anchor": [32, 56], "bodyRadius": 14,
    },
    "ember_coal": {
        "file": "ember_coal.png", "cell": [32, 32], "frames": FRAMES,
        "fps": 12, "anchor": [16, 16], "bodyRadius": 4,
    },
}

INK = (39, 13, 23)
HEAT = (
    INK, (62, 20, 29), (96, 25, 31), (148, 33, 29), (190, 45, 25),
    (222, 70, 20), (247, 122, 24), (255, 170, 39), (255, 202, 74),
)
WHITE_HEAT = HEAT + ((255, 225, 86), (255, 248, 222))


def prepare_frame(frame: Image, palette, ground_fire: bool) -> None:
    pixels = {}
    for y in range(frame.height):
        for x in range(frame.width):
            color = frame.pixel(x, y)
            if color[3]:
                pixels[x, y] = color[:3]
    remap = {
        color: min(palette, key=lambda rgb: sum((a - b) ** 2 for a, b in zip(rgb, color)))
        for color in set(pixels.values())
    }
    if ground_fire:
        # Sampling can detach a stray edge pixel. Keep the flame and visible sparks.
        components = connected_components(set(pixels))
        body = max(components, key=len)
        for component in components:
            if len(component) < 3:
                for x, y in component:
                    frame.set_pixel(x, y, (0, 0, 0, 0))
                    del pixels[x, y]
    else:
        # Keep the sampled tail sparks detached from the stone.
        stone_left = 13
        body = {(x, y) for x, y in pixels if x >= stone_left}
        for x, y in body:
            if x == stone_left and pixels.pop((x - 1, y), None) is not None:
                frame.set_pixel(x - 1, y, (0, 0, 0, 0))
    for (x, y), sampled in pixels.items():
        color = remap[sampled]
        if (x, y) in body and any(
            neighbor not in body for neighbor in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))
        ):
            color = INK
        frame.set_pixel(x, y, (*color, 255))


def build_ember(asset_id: str, padding: int, ground_fire: bool, palette) -> Image:
    spec = SPECS[asset_id]
    width, height = spec["cell"]
    # Fit with the shared nearest-neighbor sampler, then map to the fixed Ember ramp.
    fitted = build_strip(
        asset_id, FRAMES, (width, height), width * height * FRAMES, padding, ground_fire,
    )
    strip = Image.blank(fitted.width, fitted.height)
    if ground_fire:
        left, top = 0, spec["anchor"][1] + 1 - (height - padding)
    else:
        # Center the 10×7 coal itself on (16,16), with the trail extending left.
        left, top = -2, 1
    for index in range(FRAMES):
        frame = fitted.crop(index * width, 0, (index + 1) * width, height)
        prepare_frame(frame, palette, ground_fire)
        strip.paste(frame, index * width + left, top, alpha_blend=False)
    return strip


def make_check(manifest: dict, sheets: dict) -> Image:
    ground = Image.load(OUT / "ground.png")
    tile = 108
    check = Image.blank(tile * FRAMES, tile * 4)
    for y in range(0, check.height, ground.height):
        for x in range(0, check.width, ground.width):
            check.paste(ground, x, y, alpha_blend=False)

    for enemy_index, enemy in enumerate(("ghoul", "brute")):
        spec = manifest[enemy]
        base = Image.load(OUT / spec["file"])
        width, height = spec["cell"]
        anchor_x, anchor_y = spec["anchor"]
        for level, overlay in enumerate(("ember_flame", "ember_flame_hot")):
            fire = sheets[overlay]
            fire_spec = SPECS[overlay]
            fire_w, fire_h = fire_spec["cell"]
            scale = spec["bodyRadius"] / fire_spec["bodyRadius"]
            fire_x, fire_y = (round(value * scale) for value in fire_spec["anchor"])
            feet_y = (enemy_index * 2 + level + 1) * tile - 10
            for index in range(FRAMES):
                feet_x = index * tile + tile // 2
                body = base.crop(index * width, 0, (index + 1) * width, height)
                flame = fire.crop(index * fire_w, 0, (index + 1) * fire_w, fire_h)
                flame = flame.resize_nearest(round(fire_w * scale), round(fire_h * scale))
                check.paste(body, feet_x - anchor_x, feet_y - anchor_y)
                check.paste(flame, feet_x - fire_x, feet_y - fire_y)
    return check.resize_nearest(check.width * 3, check.height * 3)


def main() -> None:
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    sheets = {
        "ember_flame": build_ember("ember_flame", 10, True, HEAT),
        "ember_flame_hot": build_ember("ember_flame_hot", 4, True, WHITE_HEAT),
        "ember_coal": build_ember("ember_coal", 9, False, WHITE_HEAT),
    }
    check = make_check(manifest, sheets)
    for asset_id, sheet in sheets.items():
        sheet.save(OUT / SPECS[asset_id]["file"])
    manifest.update(SPECS)
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
    )
    SHOTS.mkdir(exist_ok=True)
    check.save(SHOTS / "ember-check.png")


if __name__ == "__main__":
    main()
